# Resonance Sensus

A local-first, AI-native Catholic Bible study application (formerly Lectio, then Sensus).
Repository: [github.com/zacnickens/resonance-sensus](https://github.com/zacnickens/resonance-sensus).

Read Scripture in parallel
traditions (Douay-Rheims, Clementine Vulgate, LXX, Greek NT) and explore every verse's
context graph: quotations, allusions, prophecy/fulfillment, patristic commentary, and
lexical links — each edge carrying explicit provenance and confidence.

## Architecture

- **Canon frame** — translation-independent verse anchors (`cf:Book.chapter:verse`,
  Vulgate enumeration) so cross-references survive translation differences.
- **Graph** — Kuzu embedded (Cypher), single file, no server. Schema in `graph/schema.cypher`.
- **Pipeline** — stdlib-only Python ingestion (`pipeline/`). Manifest-driven, content-addressed
  raw store, license-tagged per source. Ship only public-domain/open-license texts.
- **AI** — Ollama for local chat + embeddings. Retrieval over the graph; the model cites
  node IDs that the server validates before rendering. Hallucinated references are
  structurally impossible, not merely discouraged.
- **App** — Tauri 2 desktop shell (React + TypeScript) in `app/`.

## Phases

- **P0** Corpus foundation: manifest, canon + versification tables, seed adapters.
- **P1** Reader + seeded graph explorer (TSK/OpenBible cross-refs). No AI.
- **P2** AI layer: embeddings, `/ask` with constrained citation, Catena Aurea ingestion.
- **P3** Enrichment: lexical links (Vulgate↔LXX↔GNT), embedding allusion candidates,
  verified LLM-extracted patristic citations, Biblindex import.
- **P4** Evals and hardening (gold-set CI).
- **P5** Optional QLoRA fine-tune — only if P4 evals show gaps retrieval cannot close.
  See `decisions/0001-foundation.md`.

## Quickstart

```bash
# Ingest corpus (stdlib only, Python ≥3.11)
cd pipeline
python -m sensus_pipeline.adapters.openbible_xrefs
python -m sensus_pipeline.adapters.vulgate
python -m sensus_pipeline.adapters.douay_rheims
python -m sensus_pipeline.adapters.douay_rheims_patch   # fills documented gaps (drbo.org)
python -m sensus_pipeline.adapters.sblgnt
python -m sensus_pipeline.adapters.catena_aurea
python -m sensus_pipeline.adapters.enoch                # 1 Enoch (Charles 1917)
python -m sensus_pipeline.validate                       # gate: all checks must pass

# App snapshot for the P1 explorer
python -m sensus_pipeline.export_snapshot

# Optional: Kuzu graph DB (P2 query layer) — needs the project venv
uv venv --python 3.13 .venv && uv pip install --python .venv/bin/python kuzu
.venv/bin/python -m sensus_pipeline.graph_load

# Desktop app (P1) — native window, macOS/Linux/Windows via Tauri
cd app && npm install && npm run tauri dev

# Native release bundle
cd app && npm run tauri build
```

## Container (run anywhere)

The same React UI + snapshot runs as a plain web app behind nginx:

```bash
# 1. Build and run (snapshot in app/public/snapshot is baked into the image)
docker compose up -d --build        # → http://localhost:8080

# 2. (optional) Rebuild the snapshot inside a container first
docker compose --profile corpus run --rm pipeline
docker compose up -d --build

# 3. (optional) Local Ollama service for the P2 AI layer
docker compose --profile ai up -d   # → http://localhost:11434
```

Without compose:

```bash
docker build -t resonance-sensus .
docker run --rm -p 8080:80 resonance-sensus
```

To serve a snapshot generated after the image was built, mount it over the
baked one:

```bash
docker run --rm -p 8080:80 \
  -v "$PWD/app/public/snapshot:/usr/share/nginx/html/snapshot:ro" resonance-sensus
```

## AI sidecar (P2)

The Ask pane in the reading pane talks to a local sidecar (Python stdlib HTTP
server over Kuzu + Ollama). It enforces constrained citation: the model may only
cite numbered context entries, and the server validates every citation index.

```bash
# run locally (project venv has kuzu; graph/sensus.kuzu must exist)
cd pipeline && ../.venv/bin/python -m sensus_pipeline.sidecar --port 8765
# optional flags: --model qwen3.6:27b --ollama http://localhost:11434 --db ../graph/sensus.kuzu

# check
curl http://localhost:8765/api/health
curl "http://localhost:8765/api/neighbors/cf:Matt.1:23?limit=5"
```

Endpoints: `/api/health`, `/api/verse/<anchor>`, `/api/neighbors/<node>`,
`/api/search?q=...`, `POST /api/ask {"question": "...", "focus": "cf:Matt.1:23"}`.

In containers: `docker compose --profile ai up -d` starts the sidecar (mounted
`graph/` volume) and Ollama; pull a model with
`docker compose exec ollama ollama pull qwen3.6:27b`.

Notes:
- Snapshot payloads are gzip-compressed on the wire by nginx; the image is
  roughly 150 MB (the snapshot dominates).
- The desktop app (Tauri) is the native alternative and does not run inside
  the container.
- Multi-arch: the Dockerfile uses `node:22-alpine` and `nginx:1.27-alpine`,
  both available for linux/amd64 and linux/arm64 (`docker buildx build
  --platform linux/amd64,linux/arm64`).

## License and attribution

- **Code**: MIT-NC — MIT terms plus a non-commercial restriction — see `LICENSE`.
  Commercial licensing requires written permission of the copyright holder (Zac Nickens).
- **Corpus texts** keep their own terms (full audit: `corpus/LICENSES.md`, registry: `corpus/manifest.json`):
  - Douay-Rheims (Challoner) — public domain
  - Clementine Vulgate — public domain
  - SBLGNT (SBL Greek New Testament) — free use with attribution
  - Catena Aurea, tr. J. H. Newman (1841–45) — public domain; dataset packaging MIT (AlvaroBalbin/catena)
  - 1 Enoch, tr. R. H. Charles (1917) — public domain (Project Gutenberg #77935)
  - ANF, NPNF Series I/II, Summa Theologiae — public-domain translations (CCEL ThML)
  - OpenBible.info cross-references — CC BY 4.0 (derived from the public-domain Treasury of Scripture Knowledge)
- **Not included**: copyrighted translations (NABRE, RSV-CE, CCC, modern DSS translations) are never redistributed;
  the manifest reserves a personal-import path for them.

## Security

See `SECURITY.md`. To report a vulnerability, use GitHub Security Advisories on this repository.

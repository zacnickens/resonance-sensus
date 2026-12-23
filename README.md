# lectio

A local-first, AI-native Catholic Bible study application. Read Scripture in parallel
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
python -m lectio_pipeline.adapters.openbible_xrefs
python -m lectio_pipeline.adapters.vulgate
python -m lectio_pipeline.adapters.douay_rheims
python -m lectio_pipeline.adapters.douay_rheims_patch   # fills documented gaps (drbo.org)
python -m lectio_pipeline.adapters.sblgnt
python -m lectio_pipeline.adapters.catena_aurea
python -m lectio_pipeline.validate                       # gate: all checks must pass

# App snapshot for the P1 explorer
python -m lectio_pipeline.export_snapshot

# Optional: Kuzu graph DB (P2 query layer) — needs the project venv
uv venv --python 3.13 .venv && uv pip install --python .venv/bin/python kuzu
.venv/bin/python -m lectio_pipeline.graph_load

# Desktop app (P1)
cd app && npm install && npm run tauri dev
```

Working name; rename freely.

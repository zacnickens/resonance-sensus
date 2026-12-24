# Resonance Sensus: Engineering Briefing and Handoff

**To:** Gemini (Antigravity agent)
**From:** Outgoing engineering team
**Date:** 2026-12-24
**Repository:** https://github.com/zacnickens/resonance-sensus
**Local checkout:** `/Users/zacnickens/Projects/resonance-sensus`

This document uses ASD-STE100 (Simplified Technical English). Terms that are not common English words are defined in section 12.

## 0. Read this first

Resonance Sensus is a Catholic Bible study application. It is local-first. It runs on a desktop computer. It also runs in a container.

The application has four parts:

1. The **corpus pipeline** in Python. It downloads public-domain texts. It writes normalized JSONL files.
2. The **graph database** in Kuzu. It stores verse anchors, verse texts, and typed relations.
3. The **app** in Tauri 2 and React. It shows the reader and the context graph in 2D and in 3D.
4. The **AI sidecar** in Python. It answers questions with Kuzu and Ollama.

The project is at the end of phase P2. The corpus, the graph, the reader, the graph explorer, and the AI assistant work. Your work starts at phase P3. Section 11 gives the priority order.

**Do not use cloud AI services.** The application must work fully offline.

## 1. Objective

The user reads Scripture in parallel translations: Douay-Rheims, Clementine Vulgate, and SBLGNT. The user selects one verse. The app then shows the **context graph** of that verse:

- Cross-references to other verses.
- Commentary from the Church Fathers (Catena Aurea).
- Scripture citations in patristic and scholastic works (ANF, NPNF, Summa).

Every relation must show its source. The user can also ask a question in the **Ask** pane. The AI must answer only from the corpus. Every claim must have a citation.

## 2. Key facts

| Item | Value |
|---|---|
| Repository | `github.com/zacnickens/resonance-sensus` |
| Code license | MIT-NC (see `LICENSE`) |
| Corpus license | public domain or open; see `corpus/LICENSES.md` and `NOTICE.md` |
| Frontend | Tauri 2, React 18, TypeScript, Vite 8, Cytoscape.js (2D), 3d-force-graph (3D) |
| Graph database | Kuzu 0.11.3, embedded, one file: `graph/sensus.kuzu` |
| AI runtime | Ollama, model `qwen3.6:27b` (18 GB, already pulled on this machine) |
| Pipeline | Python 3.11+, standard library only (kuzu is needed only for `graph_load.py`) |
| Sidecar Python | Python 3.13 venv in `.venv` (kuzu has no wheels for Python 3.14/3.15) |
| Web container | `Dockerfile` (node build → nginx), port 8080 via compose |
| Sidecar container | `deploy/sidecar.Dockerfile`, port 8765 |
| Pipeline container | `deploy/pipeline.Dockerfile` |

## 3. Current data state

These are the counts at handoff. The validation gate confirms them.

| Item | Count |
|---|---|
| Anchors (canon-frame verse slots) | 36,978 |
| Translation verses | 79,540 |
| — `drb` Douay-Rheims | 35,804 |
| — `vulg` Clementine Vulgate | 35,809 |
| — `sblgnt` SBL Greek New Testament | 7,927 |
| Works | 40 |
| Fragments | 34,906 |
| Edges (total) | 789,663 |
| — `CROSS_REFERENCES` | 581,615 |
| — `WORK_QUOTES` | 136,317 |
| — `COMMENTS_ON` | 71,731 |

The 40 works are:

- `work:1enoch` — The Book of Enoch (1 Enoch), tr. R. H. Charles, 1917. 108 chapter fragments. Group = chapter number.
- `work:catena-aurea` — Catena Aurea, tr. J. H. Newman, 1841-45. 12,692 father fragments. Group = `Matthew 1` … `John 21` (89 groups).
- 38 CCEL volumes: `work:anf-01` … `work:anf-09`, `work:npnf1-01` … `work:npnf1-14`, `work:npnf2-01` … `work:npnf2-14`, `work:summa`. Group = the top-level div title in the ThML file (for example `First Part` for the Summa).

Note: `anf10` is excluded. It is the CCEL "Bibliographic Synopsis; General Index" volume. CCEL stores it as 280 PNG images only. It has no machine-readable text.

## 4. Repository map

```
canon/
  books.json                 73-book Catholic canon: osis, name, testament, deuterocanon, chapters
  versification/
    README.md                versification mapping contract
    mt_vulg_psalms.json      MT → Vulgate psalm mapping (classical table)
    test_cases.json          17 regression pairs, run by validate.py
corpus/
  manifest.json              source registry + license tags + status per source
  ccel_sources.json         38 CCEL ThML volumes (id, work_id, url) + 1 documented exclusion
  LICENSES.md                per-source licensing audit
  CCEL_PLAN.md              the CCEL fan-out workflow plan (already executed)
decisions/
  0001-foundation.md         ADR: graph + local models now, training deferred (P5)
graph/
  schema.cypher              Kuzu DDL: node tables + 12 relation tables
  sensus.kuzu                GENERATED, gitignored: the Kuzu database
pipeline/
  pyproject.toml             name: sensus-pipeline (no runtime dependencies)
  sensus_pipeline/
    models.py                 Canon, Versification, AnchorRef, VerseRecord, EdgeRecord, Provenance
    validate.py              THE validation gate (must print "all checks passed")
    export_snapshot.py       build app/public/snapshot/* from corpus/normalized
    graph_load.py            bulk-load corpus/normalized into Kuzu (needs kuzu)
    sidecar.py               local HTTP API over Kuzu + Ollama (constrained citation)
    adapters/
      base.py                  fetch → corpus/raw/<source>/<sha256>.<ext>
      openbible_xrefs.py      OpenBible/TSK cross-references → CROSS_REFERENCES edges
      vulgate.py               Clementine Vulgate (BibleGet, 73 .lat files)
      douay_rheims.py          Douay-Rheims (yoarikso JSON) + Psalms renumber
      douay_rheims_patch.py    fills Esth 11-16 and Mal 4 from drbo.org
      sblgnt.py                SBL Greek New Testament
      catena_aurea.py         Catena Aurea → Work + Fragments + COMMENTS_ON/WORK_QUOTES
      enoch.py                 1 Enoch (Gutenberg #77935) → Work + 108 chapter Fragments
      ccel_thml.py             generic CCEL ThML adapter, 38 volumes via ccel_sources.json
  tests/test_sidecar.py      unittest suite (fake Ollama server for citation checks)
app/
  index.html, vite.config.ts, tsconfig.json, package.json
  public/favicon.svg
  public/snapshot/            GENERATED, gitignored: anchors/verses/edges/works/fragments/meta
  src/
    main.tsx                  entry
    snapshot.ts              snapshot loader + in-memory index + types (the data contract)
    App.tsx                   reader, Ask pane, 2D graph (Cytoscape), toolbar, history
    Graph3D.tsx              3D topological mesh (3d-force-graph + three-spritetext, lazy-loaded)
    styles.css                theme tokens + all styles
    react-cytoscapejs.d.ts   type shim
    cytoscape-plugins.d.ts   type shim
  src-tauri/
    tauri.conf.json          productName "Resonance Sensus"; CSP + devCsp; bundle icons
    Cargo.toml              package "resonance-sensus"; license-file ../../LICENSE
    src/main.rs              stock Tauri entry (no custom commands yet)
Dockerfile                    web app: node build → nginx (snapshot baked in)
docker-compose.yml           services: app (8080), pipeline (profile corpus), sidecar + ollama (profile ai)
deploy/
  nginx.conf                  gzip for /snapshot/, immutable /assets/, SPA fallback
  sidecar.Dockerfile        sidecar container (kuzu + pipeline code, graph mounted read-only)
  pipeline.Dockerfile       corpus rebuild container
  run-pipeline.sh            adapter sequence inside the pipeline container
AGENTS.md                     project contract and invariants
HANDOFF.md                    this file
NOTICE.md                     corpus attribution notice
SECURITY.md                  security policy and security model
LICENSE                       MIT-NC
```

## 5. How the system works

Data flow, in order:

1. An adapter downloads a source file into `corpus/raw/<source>/<sha256>.<ext>`. The file name is the SHA-256 of the content. The download is idempotent.
2. The adapter writes normalized files into `corpus/normalized/`:
   - `<source>.verses.jsonl` — Bible translations (fields: translation, book, chapter, verse, text)
   - `<source>.works.jsonl` — works (fields: id, short, title, author, era, lang, license)
   - `<source>.fragments.jsonl` — readable units of works (fields: id, work, label, group, order, father?, text)
   - `<source>.edges.jsonl` — relations (fields: src, dst, type, provenance)
   - `<source>.report.json` — counts, sha256, unresolved references, documented gaps
3. `validate.py` checks the canon, the versification cases, every verse file, every edge file, and spot-checks known verses. It must print `all checks passed`.
4. `export_snapshot.py` merges the normalized files into `app/public/snapshot/`: `anchors.jsonl`, `verses.jsonl`, `edges.jsonl`, `works.jsonl`, `fragments.jsonl`, `meta.json`. The app loads these files directly (P1 data path).
5. `graph_load.py` copies the same data into Kuzu (`graph/sensus.kuzu`) with `COPY ... FROM` on temporary JSON files (P2 query layer).
6. `sidecar.py` reads Kuzu and calls Ollama for `POST /api/ask` (P2 AI layer).
7. The app talks to the sidecar at `http://localhost:8765` (see `API_BASE` in `app/src/App.tsx`).

## 6. Graph model

Node tables (`graph/schema.cypher`):

- `Anchor(id, book, chapter, verse)` — translation-independent canon-frame anchor. Cross-references connect anchors.
- `Verse(id, translation, book, chapter, verse, text)` — a verse in one translation. It connects to its anchor with `RENDERS`.
- `Work(id, title, author, era, lang, license)` — an extrabiblical work.
- `Fragment(id, work, label, text)` — a citable unit of a work (chapter, patristic fragment, ThML section).
- `Person`, `Place`, `Concept`, `Event` — declared for future use. No data yet.

Relation tables (every relation has `source, method, confidence, evidence`):

- Anchor → Anchor: `QUOTES`, `FULFILLS`, `ALLUDES_TO`, `CROSS_REFERENCES`, `PARALLEL`
- Fragment → Anchor: `COMMENTS_ON`, `WORK_QUOTES`
- Verse → Anchor: `RENDERS`
- Verse → Verse: `LEXICAL_LINK` (future, P3)
- Anchor → Person/Place: `MENTIONS_PERSON`, `MENTIONS_PLACE` (future, P3)

**Provenance invariant:** every edge has `{source, method, confidence, evidence}`. `method` is one of:

- `curated` — taken from a curated dataset (for example OpenBible votes, Catena fragments, CCEL `scripRef` tags)
- `computed` — calculated by the system (for example embeddings, lemma matching)
- `inferred` — extracted by an LLM, and then checked

The UI draws `curated` edges solid, `computed` edges dashed, and `inferred` edges dotted. Edge opacity and width scale with `confidence`.

## 7. ID formats

- Canon-frame anchor: `cf:<OSIS book>.<chapter>:<verse>` — for example `cf:Matt.1:23`
- Translation verse: `<translation>:<OSIS book>.<chapter>:<verse>` — for example `drb:Matt.1:23`
- Work: `work:<slug>` — for example `work:1enoch`, `work:summa`
- Fragment: `<source>.<number>` or catena pattern — for example `enoch.001`, `anf01.0003`, `catena.matthew.1.1.s0`

The validator regex for fragment ids is `^[a-z0-9]+(\.[A-Za-z0-9]+)+$`. Do not use `:` in fragment ids.

## 8. Procedures

### 8.1 Ingest the corpus from zero

1. Go to the pipeline directory.

```bash
cd ~/Projects/resonance-sensus/pipeline
```

2. Run the adapters in this order.

```bash
python3 -m sensus_pipeline.adapters.openbible_xrefs
python3 -m sensus_pipeline.adapters.vulgate
python3 -m sensus_pipeline.adapters.douay_rheims
python3 -m sensus_pipeline.adapters.douay_rheims_patch
python3 -m sensus_pipeline.adapters.sblgnt
python3 -m sensus_pipeline.adapters.catena_aurea
python3 -m sensus_pipeline.adapters.enoch
python3 -m sensus_pipeline.adapters.ccel_thml
```

Note: `douay_rheims_patch` must run after `douay_rheims`. It reads the normalized file and patches Esth 11-16 and Mal 4 from drbo.org.

Note: `ccel_thml` without `--source` runs all 38 volumes from `corpus/ccel_sources.json`. To run one volume, add `--source anf01`.

3. Run the validation gate.

```bash
python3 -m sensus_pipeline.validate
```

Expected last line: `all checks passed`.

4. Export the app snapshot.

```bash
python3 -m sensus_pipeline.export_snapshot
```

Expected counts: anchors 36978, verses 79540, edges 789663, works 40, fragments 34906.

### 8.2 Build and load the Kuzu graph

1. Create the venv on Python 3.13 and install kuzu. Do this from the repository root.

```bash
cd ~/Projects/resonance-sensus
uv venv --python 3.13 --clear .venv
uv pip install --python .venv/bin/python kuzu
```

2. Load the graph.

```bash
cd pipeline
../.venv/bin/python -m sensus_pipeline.graph_load
```

Result: `graph/sensus.kuzu` with the counts in section 3.

Important: Kuzu holds a file lock while the sidecar is open. Stop the sidecar before you reload the graph. Then start the sidecar again.

### 8.3 Run the tests

```bash
cd ~/Projects/resonance-sensus/pipeline
../.venv/bin/python -m unittest discover -s tests -v
```

Expected: `Ran 4 tests ... OK`. The system `python3` (3.15) skips the graph test because kuzu is not installed there.

### 8.4 Start the AI sidecar

1. Make sure Ollama runs and the model exists.

```bash
ollama list          # must show qwen3.6:27b
```

2. Start the sidecar.

```bash
cd ~/Projects/resonance-sensus/pipeline
../.venv/bin/python -m sensus_pipeline.sidecar --port 8765
```

3. Check the health endpoint.

```bash
curl http://127.0.0.1:8765/api/health
```

Options: `--host` (default 127.0.0.1), `--port` (default 8765), `--db` (default `graph/sensus.kuzu`), `--ollama` (default `http://localhost:11434`), `--model` (default `qwen3.6:27b`). Environment variables `SENSUS_DB`, `SENSUS_API_PORT`, `OLLAMA_HOST`, `OLLAMA_MODEL` set the same defaults.

4. Test a question.

```bash
curl -s -X POST http://127.0.0.1:8765/api/ask \
  -H 'Content-Type: application/json' \
  -d '{"question":"Who does Matthew 1:23 quote?","focus":"cf:Matt.1:23"}'
```

The response contains `answer`, `citations` (validated against the supplied context), `invalid_citations`, `model`, and `context_entries`.

### 8.5 Start the desktop app

```bash
cd ~/Projects/resonance-sensus/app
npm install
npm run tauri dev
```

The first build compiles 333 crates. Later builds take about 2 seconds.

To make a release bundle:

```bash
cd ~/Projects/resonance-sensus/app
npm run tauri build
```

### 8.6 Build and run the container

1. Build and start the web app.

```bash
cd ~/Projects/resonance-sensus
docker compose up -d --build
```

Open `http://localhost:8080`.

2. To start the sidecar and Ollama containers too:

```bash
docker compose --profile ai up -d
```

3. To rebuild the corpus snapshot inside a container:

```bash
docker compose --profile corpus run --rm pipeline
docker compose up -d --build
```

Notes:
- The snapshot in `app/public/snapshot/` is baked into the image at build time. You can mount a newer snapshot over `/usr/share/nginx/html/snapshot`.
- The container image is about 150 MB plus the snapshot.

### 8.7 Check the UI with Playwright (optional)

In a DEV build, `Graph3D.tsx` sets `window.__sensusGraph3D` to the 3d-force-graph instance. A test can read node positions with `fg.graph2ScreenCoords(n.x, n.y, n.z)` and click a node at exact coordinates. This hook is absent in production builds.

## 9. Invariants (must not break)

1. **Provenance on every edge.** Never write an edge without `source`, `method`, `confidence`, `evidence`.
2. **Constrained citation.** The LLM may cite only numbered context entries. The sidecar must validate every `[n]` index against the context it supplied. Never trust model output as a reference.
3. **License hygiene.** Ship only public-domain or openly licensed texts. Never redistribute NABRE, RSV-CE, CCC, or modern Dead Sea Scrolls translations. They are personal-import only.
4. **Deterministic builds.** Every raw file is content-addressed by SHA-256. Every report records the source URL and SHA-256.
5. **Canon frame.** Cross-references use the Vulgate/Douay-Rheims enumeration through `canon/versification/`. Do not hard-code MT numbering in adapters.
6. **Validation gate.** `python3 -m sensus_pipeline.validate` must pass before you commit corpus changes.
7. **Do not commit generated data.** `corpus/raw/`, `corpus/normalized/`, `app/public/snapshot/`, `graph/sensus.kuzu`, `.venv/`, `node_modules/`, and `.env*` are gitignored.

## 10. Known issues and limits

- **Initial load time.** The static snapshot is ~295 MB of JSONL (edges 148 MB, fragments 122 MB, verses 20 MB). The app fetches all of it on startup. Expect several seconds of load time and high memory use. The sidecar can serve this data lazily in a future phase.
- **2D label density on high-degree verses.** Many CCEL fragments cite popular verses (for example Isa 7:14). The default `max` relations is 24. The user can change it to 12, 48, or 120. The graph pane has a `Labels` toggle only in 3D.
- **3D view.**
  - The 3D engine uses `three-forcegraph` 1.44.6. Its `d3ReheatSimulation()` is broken (`state.resetCountdown is not a function`). `Graph3D.tsx` re-seeds the layout by calling `graphData()` with fresh node copies instead.
  - The 3D engine is created once per 3D session. Do not remount it with `key={selected}`: the library does not call `forceContextLoss()` and leaks WebGL contexts.
  - `App.tsx` has an error boundary around `Graph3D`. On failure it offers "Back to 2D".
- **Unresolved source references.** 814 CCEL `scripRef` entries across 38 volumes have no usable `osisRef` (empty attribute or out-of-range reference). Each report counts them. They are not errors in the adapter.
- **No LXX yet.** The Septuagint is a candidate in `corpus/manifest.json`. It needs license verification and an adapter.
- **No computed or inferred edges yet.** All 789,663 edges are `curated`. `QUOTES`, `FULFILLS`, `ALLUDES_TO`, `PARALLEL`, `LEXICAL_LINK`, `MENTIONS_*` have zero rows.
- **Sidecar requires Python 3.13.** kuzu 0.11.3 has no wheels for Python 3.14 or 3.15.
- **No authentication on the sidecar.** It binds 127.0.0.1 and uses a CORS allowlist (localhost, 127.0.0.1, tauri origins). It caps request bodies at 64 KB and questions at 4,000 characters.
- **Workflow scripts are not in the repository.** The `ccel-tier2-ingest` workflow script was saved in the OpenChamber session directory, not in this repo. Its result is already merged into `corpus/normalized` and the manifest.
- **Tauri has no custom commands yet.** `src-tauri/src/main.rs` is the stock entry. All logic runs in the webview plus the local sidecar.

## 11. Next work (priority order)

1. **P3 lexical links.** Build `LEXICAL_LINK` edges between verses of different translations that share a lemma. The adapter needs lemma/morphology data (for example MACULA or CATSS morphology). Add `LEMMA` to the edge provenance. Update `validate.py` for the new edge type (its table is `ANCHOR_ANCHOR`/`FRAG_ANCHOR` in `validate.py`).
2. **P3 allusion candidates.** Compute embeddings for verses and fragments (for example with `bge-m3` through Ollama or a local embedding model). Write `ALLUDES_TO` with `method="computed"` and a numeric confidence. Do not present them as certain. The UI will show them dashed.
3. **P3 patristic extraction and verification.** Derive `QUOTES`/`FULFILLS` from explicit citation formulas in the Fathers (for example "as it is written", "the prophet says"). Use `method="inferred"` until a human or a check confirms them. The Summa and CCEL volumes already give `WORK_QUOTES` edges: 136,317 in total.
4. **LXX ingestion.** Verify the Greek text license (see `corpus/manifest.json` candidate `lxx`). Add an adapter, then add the translation to `validate.py`'s `TRANSLATION_SCOPE` (it is OT+NT, so `None`). Remember the LXX psalm numbering uses the canon frame, same as Vulgate.
5. **P4 evaluation harness.** Write a gold set of about 50 verse-to-reference questions (for example Mt 1:23 → Is 7:14; Mt 2:15 → Hos 11:1; Jn 19:36 → Ex 12:46; Mt 22:44 → Ps 109:1 in the canon frame). Measure retrieval recall@5 and citation validity. Add it to CI-style checks.
6. **Performance.** Load snapshot data in stages, or fetch it from the sidecar, to reduce the ~295 MB startup load.
7. **P5 (optional, gated).** A QLoRA fine-tune is allowed only if P4 evals show a gap that retrieval cannot close. See `decisions/0001-foundation.md`. From-scratch pretraining is permanently out of scope.

## 12. Glossary

- **Anchor** — a verse slot in the canon frame. It has an id like `cf:Matt.1:23`. Cross-references connect anchors, so they survive translation differences.
- **Canon frame** — the Vulgate/Douay-Rheims verse numbering. All cross-references use it.
- **Canon** — the 73 books listed in `canon/books.json`.
- **Fragment** — a readable unit of a non-biblical work: a Catena father's comment, one chapter of 1 Enoch, one ThML section of a CCEL volume. A fragment belongs to one `Work`.
- **Work** — an extrabiblical text or corpus: 1 Enoch, Catena Aurea, one ANF volume, the Summa.
- **Provenance** — the four fields on every edge: `source`, `method`, `confidence`, `evidence`.
- **Method** — how an edge was made: `curated`, `computed`, or `inferred`.
- **Snapshot** — the generated JSONL files in `app/public/snapshot/` that the UI loads.
- **Sidecar** — the local Python HTTP service that serves graph queries and AI answers (`pipeline/sensus_pipeline/sidecar.py`).
- **Constrained citation** — the rule that the model can only cite the numbered context entries that the server gave it, and the server checks every citation index.
- **Versification** — the mapping of verse numbering between traditions (for example MT Psalms → Vulgate Psalms).
- **ThML** — Theological Markup Language, the XML format used by CCEL.

## 13. Final checklist before your first commit

1. Run `python3 -m sensus_pipeline.validate` in `pipeline/`. Confirm `all checks passed`.
2. Run `../.venv/bin/python -m unittest discover -s tests -v` in `pipeline/`. Confirm `OK`.
3. Run `npm run build` in `app/`. Confirm `✓ built`.
4. Start the app with `npm run tauri dev`. Confirm that the window opens.
5. In the app, select Matt 1:23. Confirm that Isa 7:14 appears as the strongest edge.
6. Switch to the `3D` view. Click a related verse. Confirm that the reader changes to that verse and that the app does not freeze.
7. Open the `Ask` tab. Ask "Who does Matthew 1:23 quote?" Confirm that the answer cites `[1]`-style entries and that the citations are listed below.

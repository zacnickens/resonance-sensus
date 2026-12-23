# Tier-2 ingestion plan: CCEL Fathers + Summa (workflow candidate)

Status: **plan only, not dispatched.** Runs on explicit approval.

Scope: 38 ANF/NPNF volumes + Summa Theologiae (Benziger) from CCEL ThML.
Each source is an independent adapter with the same contract:

1. fetch ThML → corpus/raw (content-addressed, license-tagged)
2. parse into Work + Fragment records with citation keys
3. extract scripture citations → WORK_QUOTES edges (canon-frame resolved)
4. report: parse coverage, unresolved citations, spot-verse checks
5. validate: every emitted edge has provenance; no silent drops

A fan-out workflow fits: ~40 independent sources, same acceptance shape.

## Proposed fan-out (models from this machine's catalog)

| Phase | Agent model | Work |
|---|---|---|
| A — adapters | `mistral/mistral-5-flash` | one agent per source: write adapter, run it, produce report |
| B — verification | `moonshot/kimi-k3` | per-source review: license check, parse coverage, spot verses, edge provenance completeness |
| C — bulk parse fallback | `ollama/qwen3.6:27b` (local) | OCR-ish cleanup / citation triage at zero API cost |
| escalation | `openai/gpt-6.1-sol` | only sources failing B twice |

Acceptance per source: adapter runs idempotently; report committed; validate passes;
license row present in corpus/LICENSES.md; no copyrighted text shipped.

## Risks

- CCEL markup variance across 38 volumes (each has its own ThML structure).
- Redistribution terms: verify CCEL terms per text; PD translations are safe,
  markup terms may impose attribution.
- Citation extraction precision: sample-review 50 edges per source in phase B.

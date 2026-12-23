# Versification mapping layer

Cross-references anchor to the **canon frame**: `cf:Book.chapter:verse` in
Vulgate/Douay-Rheims enumeration. Any source that numbers verses differently
(MT-based tools, LXX editions, Protestant datasets) must be mapped at ingest time
by this layer — never ad hoc inside adapters.

## Known divergences (must be covered by tables + tests)

| Region | Canon frame (Vulgate/DR) | Divergent tradition |
|---|---|---|
| Psalms 9–10 | one psalm (Ps 9) | MT/LXX split/merge boundary; MT Ps 10–147 ≈ Vulgate/LXX 9–146 offset by one |
| Psalms 113–114 | split | MT/LXX merge/split variants (113 = MT 114–115 region) |
| Joel 2:28–32 | cf:Joel.2:28-32 | MT 3:1–5 |
| Malachi 3:19–24 | cf:Mal.4:1-6 | MT 3:19–24 |
| Esther 11–16 | additions as chapters | Protestant sources omit; Greek Esther interleaves |
| Daniel 3:24–90, 13, 14 | Prayer of Azariah, Susanna, Bel | Protestant sources omit |

## Contract

- Mapping tables are JSONL: `{"tradition": "mt", "book": "Ps", "chapter": 23,
  "verse": 1, "cf": "cf:Ps.22:1"}` (one row per source-tradition verse).
- `resolve(tradition, ref) -> cf-id` is total over the source's coverage; unmapped
  rows are logged to the ingest report, never silently dropped.
- Table sources (candidates, verify license at ingest): ParaText `.vrs` files,
  SWORD av11n data (Catholic/Catholic2 versifications), jsword.

## Status

Stub. P0 ships canon-frame identity mapping for MT-neutral books and explicit
divergence tests for the table above. OpenBible xrefs are MT-enumerated: Psalms
rows are mapped through this layer, and unmapped rows are counted in the ingest
report.

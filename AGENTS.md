# Resonance Sensus — project contract

Operative contract for all work in this repository. Inherits the global engineering
doctrine; narrows it where stated.

## Invariants

1. **Provenance on every edge.** Every graph edge carries `{source, method, confidence,
   evidence}` where method ∈ {curated, computed, inferred}. No edge without provenance.
2. **Constrained citation.** The LLM may only emit references as node IDs that exist in
   the store. The server validates before render. Never trust model-generated citations.
3. **License hygiene.** Only public-domain or permissively licensed texts ship with the
   app. Copyrighted texts (NABRE, RSV-CE, CCC, Vermes DSS, most modern translations)
   enter only via a personal-import path. Every manifest entry carries a license tag.
4. **Deterministic builds.** The corpus manifest pins source URL + SHA-256. Any graph
   state is reproducible from manifest + adapters. No hidden state.
5. **Canon frame.** Cross-references anchor to the translation-independent canon frame
   (Vulgate enumeration). Translation-specific versification differences are resolved
   by the mapping layer in `canon/versification/`, never ad hoc in adapters.

## Stack (pinned by ADR-0001)

- Graph: Kuzu (embedded Cypher). No graph server.
- LLM/embeddings: Ollama, local only.
- Shell: Tauri 2 + React + TypeScript.
- Pipeline: Python ≥3.11, stdlib only for P0–P1. New dependencies need a reason.

## Gates

- P0→P1: verse counts match canon tables; all ingested refs validate against canon;
  manifest checksums verified.
- P1→P2: gold spot-checks render in explorer (Mt 1:23→Is 7:14, Mt 2:15→Hos 11:1,
  Jn 19:36→Ex 12:46).
- P2→P3: 50-item gold set; citation validity 100% (enforced); recall@5 measured.
- P4→P5 (training): explicit eval evidence that retrieval cannot close the gap.
  From-scratch pretraining is permanently out of scope.

## Non-goals for v1

Multi-user sync, mobile, cloud hosting, liturgical calendar, note-taking/social features.

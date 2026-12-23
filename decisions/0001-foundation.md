# ADR-0001: Foundation — graph + local models, training deferred

**Status:** Accepted (2026-12-22)
**Deciders:** Zac, with engineering analysis

## Context

The application is AI-native: a Bible reader where every verse exposes a context graph
(quotations, allusions, fulfillment, patristic commentary) plus conversational retrieval.
The open question was whether intelligence should live in custom-trained weights from
day one, or in a typed knowledge graph with retrieval over existing local models.

The full corpus (Douay-Rheims, Vulgate, LXX, GNT, ANF/NPNF Fathers, Summa, Charles'
Pseudepigrapha, DSS) cleans to roughly 40–80M tokens — ~300× below the Chinchilla floor
for a competent 1B-parameter model. General open-weight models already encode scripture
deeply; their gaps (Catholic canon precision, citation fidelity, Vulgate/LXX alignment,
patristic cross-references) are retrieval and grounding problems, not weight problems.

## Decision

1. v1 intelligence = **typed, provenance-carrying knowledge graph + retrieval + local
   open-weight models** (Ollama; Qwen/Llama class). No training at the jump.
2. Citation is **constrained**: models emit node IDs validated server-side.
3. A **QLoRA fine-tune may be reconsidered only at P5**, gated on P4 eval evidence that
   retrieval cannot close a measured gap.
4. **From-scratch pretraining is a permanent non-goal.**

## Stack ratified at the same time

Kuzu (embedded graph) · Ollama (LLM runtime) · Tauri 2 + React (desktop shell).

## Consequences

- Fastest path to a working, inspectable product; every claim in the UI is cited.
- The moat is the graph and its provenance layer — durable engineering, not weights.
- Corpus ingestion must be eval-driven from P2 onward so a future fine-tune decision
  is made on evidence, not intuition.

## Revisit triggers

- Gold-set evals show grounding/style gaps retrieval demonstrably cannot fix.
- A strong open base model fine-tuned on a comparable Catholic corpus appears and
  outperforms the retrieval stack on the gold set.

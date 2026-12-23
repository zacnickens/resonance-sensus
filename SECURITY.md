# Security policy

Resonance Sensus is a local-first desktop application. It makes no outbound
network connections of its own and collects no telemetry. The optional AI
sidecar binds `127.0.0.1` only and speaks to a local Ollama instance.

## Reporting a vulnerability

Please report security issues through GitHub Security Advisories on this
repository (Security → Report a vulnerability) rather than in a public issue.

Include: affected file/endpoint, reproduction, impact, and the version or
commit you tested. You can expect an acknowledgement within a few days.

## Security model (what to attack)

- **Sidecar HTTP API** (`pipeline/sensus_pipeline/sidecar.py`): local JSON
  API. CORS only allows local origins (localhost/127.0.0.1, tauri://localhost).
  Request bodies are capped (64 KB), questions capped at 4,000 chars.
- **Constrained citation**: LLM output is treated as untrusted text; citation
  indices are validated against the supplied context and never rendered as HTML.
- **Tauri shell** (`app/src-tauri`): no plugins, no filesystem/shell expose;
  CSP is set in `tauri.conf.json`.
- **Corpus ingestion**: only public-domain/open texts ship; manifest-driven and
  content-addressed (`corpus/manifest.json`, `corpus/LICENSES.md`).

## Out of scope

- Attacks requiring local code execution as the user.
- DoS against your own local process.
- Prompt-injection via corpus texts (corpus is curated public-domain text and
  is not editable by third parties at runtime).

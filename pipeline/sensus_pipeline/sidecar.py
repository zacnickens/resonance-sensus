"""Resonance Sensus local AI sidecar: typed HTTP API over Kuzu + Ollama.

Stdlib ThreadingHTTPServer + kuzu (project venv) + Ollama /api/chat. No web
framework. CORS open for the local app origins.

Endpoints (JSON):
  GET  /api/health
  GET  /api/verse/<anchor_id>              e.g. /api/verse/cf:Matt.1:23
  GET  /api/neighbors/<node_id>?limit=30
  GET  /api/search?q=<text>&limit=10
  POST /api/ask   {"question": "...", "focus": "cf:Matt.1:23" | null}
    → {"answer", "citations":[{"n","id","anchor","kind","label","text"}],
       "invalid_citations":[n...], "model", "context_entries"}

Constained citation: the model sees numbered CONTEXT entries and must cite with [n].
The server validates every [n] against the context actually supplied and reports
invalid indices; the model cannot introduce a reference that was not retrieved.

Run (from pipeline/, with the project venv):
  ../.venv/bin/python -m sensus_pipeline.sidecar --port 8765 \
      --db ../graph/sensus.kuzu --model qwen3.6:27b
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import threading
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

from .models import ROOT

DEFAULT_DB = Path(os.environ.get("SENSUS_DB", str(ROOT / "graph" / "sensus.kuzu")))
DEFAULT_PORT = int(os.environ.get("SENSUS_API_PORT", "8765"))
DEFAULT_OLLAMA = os.environ.get("OLLAMA_HOST", "http://localhost:11434")
DEFAULT_MODEL = os.environ.get("OLLAMA_MODEL", "qwen3.6:27b")

ANCHOR_EDGE_TABLES = ["QUOTES", "FULFILLS", "ALLUDES_TO", "CROSS_REFERENCES", "PARALLEL"]
FRAG_EDGE_TABLES = ["COMMENTS_ON", "WORK_QUOTES"]
MAX_CONTEXT_ENTRIES = 12
MAX_ENTRY_CHARS = 700

# Input limits (defensive: the sidecar is local-only but may be reachable from
# any web page if CORS were open, so everything is bounded and origin-checked).
MAX_BODY_BYTES = 64 * 1024
MAX_QUESTION_CHARS = 4000
MAX_QUERY_CHARS = 200
MAX_LIMIT = 100
ALLOWED_ORIGIN_RE = re.compile(
    r"^(http://(localhost|127\.0\.0\.1)(:\d+)?|https?://tauri\.localhost|tauri://localhost)$"
)

TRANSLATION_LABEL = {"drb": "Douay-Rheims", "vulg": "Vulgate", "sblgnt": "Greek NT"}

STOPWORDS = {
    "the", "and", "for", "that", "with", "this", "from", "what", "which", "who", "whom",
    "whose", "how", "why", "when", "where", "does", "did", "was", "were", "are", "is",
    "in", "of", "to", "a", "an", "on", "by", "as", "at", "be", "it", "its", "his", "her",
    "their", "they", "them", "he", "she", "we", "you", "your", "me", "my", "i", "not",
    "but", "or", "if", "then", "than", "so", "such", "into", "about", "verse", "verses",
    "chapter", "book", "bible", "scripture", "says", "said", "mean", "means", "meaning",
    "explain", "relation", "relate", "relates", "connection", "context", "there", "these",
    "those", "have", "has", "had", "will", "shall", "can", "could", "would", "should",
}


def tokenize(text: str) -> list[str]:
    seen, out = set(), []
    for tok in re.findall(r"[a-z]+", text.lower()):
        if len(tok) < 3 or tok in STOPWORDS or tok in seen:
            continue
        seen.add(tok)
        out.append(tok)
    return out[:10]


class Graph:
    """Thread-safe read wrapper around the Kuzu database."""

    def __init__(self, db_path: Path) -> None:
        import kuzu

        self.db_path = str(db_path)
        try:
            self.db = kuzu.Database(self.db_path, read_only=True)
        except TypeError:
            self.db = kuzu.Database(self.db_path)
        self.conn = kuzu.Connection(self.db)
        self.lock = threading.Lock()
        self.use_regex = False
        try:
            self._rows("MATCH (v:Verse) WHERE CONTAINS(LOWER(v.text), $q) RETURN count(v)", {"q": "zzzznotfound"})
        except Exception:
            self.use_regex = True

    def _rows(self, query: str, params: dict | None = None) -> list:
        with self.lock:
            res = self.conn.execute(query, params or {})
            out = []
            while res.has_next():
                out.append(res.get_next())
            return out

    # ── queries ──────────────────────────────────────────────────────────

    def anchor(self, anchor_id: str) -> dict | None:
        rows = self._rows("MATCH (a:Anchor {id: $id}) RETURN a.book, a.chapter, a.verse", {"id": anchor_id})
        if not rows:
            return None
        b, c, v = rows[0]
        return {"id": anchor_id, "book": b, "chapter": c, "verse": v, "label": f"{b} {c}:{v}"}

    def verses_for_anchor(self, anchor_id: str) -> list[dict]:
        rows = self._rows(
            "MATCH (v:Verse)-[:RENDERS]->(a:Anchor {id: $id}) RETURN v.id, v.translation, v.text ORDER BY v.translation",
            {"id": anchor_id})
        return [{"id": r[0], "translation": r[1], "text": r[2]} for r in rows]

    def fragment(self, fragment_id: str) -> dict | None:
        rows = self._rows("MATCH (f:Fragment {id: $id}) RETURN f.work, f.label, f.text", {"id": fragment_id})
        if not rows:
            return None
        return {"id": fragment_id, "work": rows[0][0], "label": rows[0][1], "text": rows[0][2]}

    def fragments_for_anchor(self, anchor_id: str, limit: int = 4) -> list[dict]:
        """Patristic/scholastic fragments directly commenting on an anchor."""
        rows = self._rows(
            "MATCH (f:Fragment)-[:COMMENTS_ON]->(a:Anchor {id: $id}) RETURN f.id, f.label, f.text "
            f"LIMIT {int(limit)}", {"id": anchor_id})
        return [{"id": r[0], "label": r[1], "text": r[2]} for r in rows]

    def neighbors(self, node_id: str, limit: int = 30) -> list[dict]:
        edges: list[dict] = []

        def collect(cypher: str, etype: str, src: str, dst: str) -> None:
            try:
                rows = self._rows(cypher, {"id": node_id})
            except Exception:
                return
            for r in rows:
                edges.append({
                    "src": r[0] if src is None else src,
                    "dst": r[0] if dst is None else dst,
                    "type": etype,
                    "provenance": {
                        "source": r[1], "method": r[2], "confidence": r[3], "evidence": r[4],
                    },
                })

        if node_id.startswith("cf:"):
            for t in ANCHOR_EDGE_TABLES:
                collect(
                    f"MATCH (a:Anchor {{id: $id}})-[e:{t}]->(b:Anchor) RETURN b.id, e.source, e.method, e.confidence, e.evidence",
                    t, node_id, None)
            for t in ANCHOR_EDGE_TABLES:
                collect(
                    f"MATCH (a:Anchor {{id: $id}})<-[e:{t}]-(b:Anchor) RETURN b.id, e.source, e.method, e.confidence, e.evidence",
                    t, None, node_id)
            for t in FRAG_EDGE_TABLES:
                collect(
                    f"MATCH (f:Fragment)-[e:{t}]->(a:Anchor {{id: $id}}) RETURN f.id, e.source, e.method, e.confidence, e.evidence",
                    t, None, node_id)
        else:
            for t in FRAG_EDGE_TABLES:
                collect(
                    f"MATCH (f:Fragment {{id: $id}})-[e:{t}]->(a:Anchor) RETURN a.id, e.source, e.method, e.confidence, e.evidence",
                    t, node_id, None)

        edges.sort(key=lambda e: -e["provenance"]["confidence"])
        return edges[:limit]

    def search(self, query: str, limit: int = 10) -> dict:
        tokens = tokenize(query)
        verse_hits: dict[str, dict] = {}
        frag_hits: dict[str, dict] = {}
        for tok in tokens:
            param = {"pat": f".*{re.escape(tok)}.*"} if self.use_regex else {"q": tok}
            pred_v = "LOWER(v.text) =~ $pat" if self.use_regex else "CONTAINS(LOWER(v.text), $q)"
            pred_f = "LOWER(f.text) =~ $pat" if self.use_regex else "CONTAINS(LOWER(f.text), $q)"
            try:
                rows = self._rows(
                    f"MATCH (v:Verse)-[:RENDERS]->(a:Anchor) WHERE v.translation = 'drb' AND {pred_v} "
                    f"RETURN a.id, v.translation, v.text LIMIT 80", param)
            except Exception:
                rows = []
            for aid, tr, txt in rows:
                hit = verse_hits.setdefault(aid, {"anchor": aid, "translation": tr, "text": txt, "score": 0})
                hit["score"] += 1
            try:
                rows = self._rows(
                    f"MATCH (f:Fragment) WHERE {pred_f} RETURN f.id, f.label, f.text LIMIT 80", param)
            except Exception:
                rows = []
            for fid, label, txt in rows:
                hit = frag_hits.setdefault(fid, {"id": fid, "label": label, "text": txt, "score": 0})
                hit["score"] += 1
        verses = sorted(verse_hits.values(), key=lambda x: (-x["score"], x["anchor"]))[:limit]
        frags = sorted(frag_hits.values(), key=lambda x: (-x["score"], x["id"]))[:limit]
        return {"tokens": tokens, "verses": verses, "fragments": frags}


# ── Ollama ─────────────────────────────────────────────────────────────


def ollama_tags(host: str) -> list[str] | None:
    try:
        with urllib.request.urlopen(host.rstrip("/") + "/api/tags", timeout=5) as resp:
            data = json.load(resp)
        return [m.get("name", "") for m in data.get("models", []) if m.get("name")]
    except Exception:
        return None


def resolve_model(host: str, preferred: str) -> str | None:
    names = ollama_tags(host)
    if names is None:
        return None
    if preferred in names:
        return preferred
    if preferred + ":latest" in names:
        return preferred + ":latest"
    base = preferred.split(":")[0]
    for n in names:
        if n.split(":")[0] == base:
            return n
    return names[0] if names else None


def ollama_chat(host: str, model: str, messages: list[dict], temperature: float = 0.2) -> str:
    body = json.dumps({
        "model": model,
        "messages": messages,
        "stream": False,
        "options": {"temperature": temperature, "num_ctx": 8192},
    }).encode("utf-8")
    req = urllib.request.Request(
        host.rstrip("/") + "/api/chat", data=body,
        headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=900) as resp:
        data = json.load(resp)
    return (data.get("message") or {}).get("content", "")


SYSTEM_PROMPT = (
    "You are the study assistant inside Resonance Sensus, a Catholic Bible study application.\n"
    "Answer the user's question using ONLY the numbered CONTEXT entries supplied below.\n"
    "Cite every claim with the entry's bracketed number exactly as given, for example [3].\n"
    "Do not invent Bible references, verse numbers, quotations, or Church Fathers that are not in the CONTEXT.\n"
    "If the CONTEXT is insufficient, say so plainly and name the passage or topic the user should open next.\n"
    "Be concise, reverent, and Catholic in doctrine. Distinguish Scripture from patristic commentary when citing both."
)


class Service:
    def __init__(self, graph: Graph, ollama_host: str, model: str) -> None:
        self.graph = graph
        self.ollama_host = ollama_host
        self.model = model

    def build_context(self, question: str, focus: str | None) -> list[dict]:
        entries: list[dict] = []

        def add(entry_id: str, anchor: str | None, kind: str, label: str, text: str) -> None:
            if len(entries) >= MAX_CONTEXT_ENTRIES:
                return
            if any(e["id"] == entry_id for e in entries):
                return
            entries.append({
                "n": len(entries) + 1, "id": entry_id, "anchor": anchor, "kind": kind,
                "label": label, "text": text[:MAX_ENTRY_CHARS],
            })

        if focus and focus.startswith("cf:"):
            anchor = self.graph.anchor(focus)
            if anchor:
                for v in self.graph.verses_for_anchor(focus):
                    add(v["id"], focus, "verse",
                        f"{anchor['label']} · {TRANSLATION_LABEL.get(v['translation'], v['translation'])}",
                        v["text"])
                # direct commentary from the graph (Catena Aurea, etc.)
                for frag in self.graph.fragments_for_anchor(focus, limit=4):
                    add(frag["id"], focus, "fragment", frag["label"], frag["text"])
                # direct neighbors (cross-references first by confidence)
                for e in self.graph.neighbors(focus, limit=40):
                    other = e["dst"] if e["src"] == focus else e["src"]
                    if not other.startswith("cf:") or any(x["anchor"] == other for x in entries):
                        continue
                    oa = self.graph.anchor(other)
                    if not oa:
                        continue
                    for v in self.graph.verses_for_anchor(other):
                        if v["translation"] == "drb":
                            add(v["id"], other, "verse",
                                f"{oa['label']} · Douay-Rheims ({e['type'].lower().replace('_', ' ')} link)",
                                v["text"])
                            break
                    if len(entries) >= MAX_CONTEXT_ENTRIES - 4:
                        break

        found = self.graph.search(question, limit=8)
        for v in found["verses"]:
            a = self.graph.anchor(v["anchor"])
            add(f"{v['translation']}:{v['anchor']}", v["anchor"], "verse",
                f"{a['label'] if a else v['anchor']} · Douay-Rheims (search hit)", v["text"])
        for f in found["fragments"]:
            add(f["id"], None, "fragment", f["label"], f["text"])
        return entries

    def ask(self, question: str, focus: str | None) -> dict:
        model = resolve_model(self.ollama_host, self.model)
        if model is None:
            names = ollama_tags(self.ollama_host)
            if names is None:
                return {"error": f"Ollama is not reachable at {self.ollama_host}. "
                                 "Start it with: ollama serve"}
            return {"error": f"Ollama is running at {self.ollama_host} but has no models. "
                             f"Pull one: ollama pull {self.model}"}
        entries = self.build_context(question, focus)
        if not entries:
            return {"answer": "I could not find anything in the corpus relevant to that question.",
                    "citations": [], "invalid_citations": [], "model": model,
                    "context_entries": 0}
        ctx_lines = []
        for e in entries:
            ctx_lines.append(f"[{e['n']}] {e['label']}: {e['text']}")
        messages = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": "CONTEXT:\n" + "\n\n".join(ctx_lines) + "\n\nQUESTION: " + question},
        ]
        answer = ollama_chat(self.ollama_host, model, messages)
        cited = [int(m) for m in re.findall(r"\[(\d+)\]", answer)]
        valid_ns = {e["n"] for e in entries}
        used = sorted({n for n in cited if n in valid_ns})
        invalid = sorted({n for n in cited if n not in valid_ns})
        by_n = {e["n"]: e for e in entries}
        citations = [by_n[n] for n in used]
        return {
            "answer": answer,
            "citations": citations,
            "invalid_citations": invalid,
            "model": model,
            "context_entries": len(entries),
        }


# ── HTTP ───────────────────────────────────────────────────────────────


class Handler(BaseHTTPRequestHandler):
    service: Service
    server_version = "SensusSidecar/0.2"

    def log_message(self, fmt: str, *args) -> None:
        sys.stderr.write("[sidecar] " + (fmt % args) + "\n")

    def _cors_origin(self) -> str | None:
        origin = self.headers.get("Origin")
        if origin and ALLOWED_ORIGIN_RE.match(origin):
            return origin
        return None

    def _send(self, code: int, payload) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        origin = self._cors_origin()
        if origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()
        if code != 204:
            self.wfile.write(body)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self._send(204, None)

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        path, qs = parsed.path, parse_qs(parsed.query)
        svc = self.service
        try:
            if path == "/api/health":
                models = ollama_tags(svc.ollama_host)
                self._send(200, {
                    "ok": True, "service": "resonance-sensus-sidecar",
                    "db": svc.graph.db_path,
                    "ollama_host": svc.ollama_host,
                    "ollama_reachable": models is not None,
                    "model_preferred": svc.model,
                    "model_resolved": resolve_model(svc.ollama_host, svc.model) if models is not None else None,
                })
                return
            if path.startswith("/api/verse/"):
                anchor_id = unquote(path[len("/api/verse/"):])
                anchor = svc.graph.anchor(anchor_id)
                if not anchor:
                    self._send(404, {"error": f"unknown anchor: {anchor_id}"})
                    return
                self._send(200, {"anchor": anchor, "verses": svc.graph.verses_for_anchor(anchor_id)})
                return
            if path.startswith("/api/neighbors/"):
                node_id = unquote(path[len("/api/neighbors/"):])
                if len(node_id) > 200:
                    self._send(400, {"error": "node id too long"})
                    return
                try:
                    limit = int((qs.get("limit") or ["30"])[0])
                except ValueError:
                    self._send(400, {"error": "limit must be an integer"})
                    return
                limit = max(1, min(MAX_LIMIT, limit))
                self._send(200, {"node": node_id, "edges": svc.graph.neighbors(node_id, limit=limit)})
                return
            if path == "/api/search":
                q = (qs.get("q") or [""])[0]
                if len(q) > MAX_QUERY_CHARS:
                    self._send(400, {"error": f"query too long (max {MAX_QUERY_CHARS} chars)"})
                    return
                try:
                    limit = int((qs.get("limit") or ["10"])[0])
                except ValueError:
                    self._send(400, {"error": "limit must be an integer"})
                    return
                limit = max(1, min(MAX_LIMIT, limit))
                self._send(200, svc.graph.search(q, limit=limit))
                return
            self._send(404, {"error": "not found", "path": path})
        except Exception as exc:  # noqa: BLE001
            self._send(500, {"error": f"{type(exc).__name__}: {exc}"})

    def do_POST(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        if parsed.path != "/api/ask":
            self._send(404, {"error": "not found", "path": parsed.path})
            return
        try:
            length = int(self.headers.get("Content-Length") or 0)
            if length > MAX_BODY_BYTES:
                self._send(413, {"error": f"request body too large (max {MAX_BODY_BYTES} bytes)"})
                return
            payload = json.loads(self.rfile.read(length) or b"{}")
            if not isinstance(payload, dict):
                self._send(400, {"error": "JSON object expected"})
                return
            question = (payload.get("question") or "").strip()
            focus = payload.get("focus") or None
            if not question:
                self._send(400, {"error": "question is required"})
                return
            if len(question) > MAX_QUESTION_CHARS:
                self._send(400, {"error": f"question too long (max {MAX_QUESTION_CHARS} chars)"})
                return
            if focus is not None and not isinstance(focus, str):
                self._send(400, {"error": "focus must be a string or null"})
                return
            self._send(200, self.service.ask(question, focus))
        except Exception as exc:  # noqa: BLE001
            self._send(500, {"error": f"{type(exc).__name__}: {exc}"})


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description="Resonance Sensus local AI sidecar")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=DEFAULT_PORT)
    ap.add_argument("--db", default=str(DEFAULT_DB))
    ap.add_argument("--ollama", default=DEFAULT_OLLAMA)
    ap.add_argument("--model", default=DEFAULT_MODEL)
    args = ap.parse_args(argv)

    graph = Graph(Path(args.db))
    Handler.service = Service(graph, args.ollama, args.model)
    httpd = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"[sidecar] Resonance Sensus sidecar on http://{args.host}:{args.port} "
          f"(db={args.db}, ollama={args.ollama}, model={args.model})", flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()

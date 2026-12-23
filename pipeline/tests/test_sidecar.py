"""Deterministic tests for the Resonance Sensus sidecar (no real LLM needed).

Run from pipeline/:  python3 -m unittest discover -s tests -v
Graph tests need kuzu + graph/sensus.kuzu; they skip when unavailable.
"""
from __future__ import annotations

import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer

from sensus_pipeline.models import Canon, ROOT
from sensus_pipeline.sidecar import Graph, Service, resolve_model, tokenize
from sensus_pipeline.adapters.ccel_thml import osis_to_anchors


class FakeOllama(BaseHTTPRequestHandler):
    reply = "Matthew 1:23 quotes Isaiah 7:14 [1]. Ignore this fake [99]."
    seen_payloads: list = []

    def log_message(self, *args):  # silence
        pass

    def do_GET(self):  # noqa: N802
        body = json.dumps({"models": [{"name": "qwen3.6:27b"}]}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):  # noqa: N802
        length = int(self.headers.get("Content-Length") or 0)
        FakeOllama.seen_payloads.append(json.loads(self.rfile.read(length)))
        body = json.dumps({"message": {"role": "assistant", "content": FakeOllama.reply}}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


class TestOsis(unittest.TestCase):
    def test_osis_variants(self):
        canon = Canon()
        self.assertEqual([a.id for a in osis_to_anchors(canon, "Bible:3John.1.9")], ["cf:3John.1:9"])
        self.assertEqual([a.id for a in osis_to_anchors(canon, "Bible.vul:Sir.3.22")], ["cf:Sir.3:22"])
        self.assertEqual([a.id for a in osis_to_anchors(canon, "Bible:1Pet.5.1-1Pet.5.5")], ["cf:1Pet.5:1"])
        self.assertEqual([a.id for a in osis_to_anchors(canon, "Bible:Gen.37")], ["cf:Gen.37:1"])
        self.assertEqual(
            [a.id for a in osis_to_anchors(canon, "Bible:1Cor.10.26 Bible:1Cor.10.28")],
            ["cf:1Cor.10:26", "cf:1Cor.10:28"],
        )
        self.assertEqual([a.id for a in osis_to_anchors(canon, "Bible:Sus.1.52")], ["cf:Dan.13:52"])
        self.assertEqual(osis_to_anchors(canon, "Bible:1Pet.100"), [])

    def test_tokenize(self):
        self.assertEqual(tokenize("Who does Matt 1:23 quote?"), ["matt", "quote"])


class TestAsk(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ollama = HTTPServer(("127.0.0.1", 0), FakeOllama)
        cls.port = cls.ollama.server_address[1]
        cls.thread = threading.Thread(target=cls.ollama.serve_forever, daemon=True)
        cls.thread.start()
        try:
            cls.graph = Graph(ROOT / "graph" / "sensus.kuzu")
            cls.graph_ok = True
        except Exception:
            cls.graph = None
            cls.graph_ok = False

    @classmethod
    def tearDownClass(cls):
        cls.ollama.shutdown()

    def test_resolve_model(self):
        self.assertEqual(resolve_model(f"http://127.0.0.1:{self.port}", "qwen3.6:27b"), "qwen3.6:27b")
        self.assertEqual(resolve_model(f"http://127.0.0.1:{self.port}", "nope:1b"), "qwen3.6:27b")

    def test_ask_validates_citations(self):
        if not self.graph_ok:
            self.skipTest("kuzu / graph dash unavailable")
        svc = Service(self.graph, f"http://127.0.0.1:{self.port}", "qwen3.6:27b")
        result = svc.ask("Who does Matt 1:23 quote?", "cf:Matt.1:23")
        self.assertEqual(result["model"], "qwen3.6:27b")
        self.assertGreaterEqual(result["context_entries"], 1)
        # The stub cites [1] and the non-existent [99]; only [1] survives as a citation.
        self.assertEqual([c["n"] for c in result["citations"]], [1])
        self.assertEqual(result["invalid_citations"], [99])
        # The model was given numbered CONTEXT entries and the constrained system prompt.
        payload = FakeOllama.seen_payloads[-1]
        self.assertIn("ONLY the numbered CONTEXT entries", payload["messages"][0]["content"])
        self.assertIn("[1]", payload["messages"][1]["content"])


if __name__ == "__main__":
    unittest.main()

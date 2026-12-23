"""Catena Aurea (Aquinas; Newman/Oxford translation 1841-45, public domain)
→ Work + Fragments + COMMENTS_ON / WORK_QUOTES edges.

Source dataset: https://github.com/AlvaroBalbin/catena (MIT code license;
corpus texts public domain with attribution — see their data/SOURCES.md).
Upstream records are pericopes with father-attributed `segments`, structured
`commented_verse_keys` ("matthew/1/1"), and outbound `citations_out`
({"raw": "Ezekiel 1:5", "kind": "scripture"}).

Provenance: method=curated; confidence 1.0 for verse keys, 0.9 for
auto-resolved citation strings. Unresolved citations are counted, never dropped.

Run:  python -m sensus_pipeline.adapters.catena_aurea
"""
from __future__ import annotations

import json
import re

from ..models import Canon, EdgeRecord, Provenance, NORMALIZED_DIR, write_jsonl
from .base import fetch
from .douay_rheims import NAME_TO_OSIS

BASE = "https://raw.githubusercontent.com/AlvaroBalbin/catena/main/data/catena"
SOURCE_ID = "catena-aurea"
GOSPELS = {"matthew": "Matt", "mark": "Mark", "luke": "Luke", "john": "John"}
_CITE_RE = re.compile(r"^([0-9]?\s*[A-Za-z]+(?:\s+of\s+[A-Za-z]+)?)\s+(\d+):(\d+)")

WORK = {
    "id": "work:catena-aurea",
    "short": "Catena Aurea",
    "title": "Catena Aurea",
    "author": "Thomas Aquinas",
    "era": "1263",
    "lang": "en",
    "license": "public domain (Newman/Oxford translation 1841-45)",
}


def resolve_citation(canon: Canon, raw: str):
    m = _CITE_RE.match(raw.strip())
    if not m:
        return None
    name = m.group(1).lower().replace(" ", "")
    name = {"psalm": "psalms", "ps": "psalms"}.get(name, name)
    osis = NAME_TO_OSIS.get(name)
    if not osis:
        return None
    return canon.parse_ref(f"{osis}.{m.group(2)}:{m.group(3)}")


def main() -> None:
    canon = Canon()
    fragments: list[dict] = []
    edges: list[EdgeRecord] = []
    unresolved: list[str] = []
    digests = {}

    for slug, osis in GOSPELS.items():
        path, digest = fetch(f"{BASE}/{slug}.jsonl", SOURCE_ID)
        digests[slug] = digest
        with path.open() as fh:
            for line in fh:
                rec = json.loads(line)
                segs = [(i, s) for i, s in enumerate(rec.get("segments", []))
                        if s.get("role") == "father"]
                path = rec.get("path") or []
                gospel = path[1].replace("Gospel of ", "") if len(path) > 1 else osis
                chapter = path[2].replace("Chapter ", "") if len(path) > 2 else ""
                group = f"{gospel} {chapter}".strip() or osis
                for i, seg in segs:
                    fid = f'{rec["id"]}.s{i}'
                    fragments.append({
                        "id": fid, "work": WORK["id"],
                        "label": f'{seg.get("father", "?")} on {rec["citation"]}',
                        "group": group,
                        "father": seg.get("father"),
                        "text": seg["text"],
                    })
                    for key in rec.get("commented_verse_keys", []):
                        _, ch, v = key.split("/")
                        anchor = canon.parse_ref(f"{osis}.{ch}:{v}")
                        if anchor is None:
                            unresolved.append(f"verse_key {key}")
                            continue
                        edges.append(EdgeRecord(
                            src=fid, dst=anchor.id, type="COMMENTS_ON",
                            provenance=Provenance(SOURCE_ID, "curated", 1.0, rec["citation"])))
                    for cite in rec.get("citations_out", []):
                        if cite.get("kind") != "scripture":
                            continue
                        target = resolve_citation(canon, cite["raw"])
                        if target is None:
                            unresolved.append(cite["raw"])
                            continue
                        edges.append(EdgeRecord(
                            src=fid, dst=target.id, type="WORK_QUOTES",
                            provenance=Provenance(SOURCE_ID, "curated", 0.9, cite["raw"])))

    wf = write_jsonl([WORK], NORMALIZED_DIR / f"{SOURCE_ID}.works.jsonl")
    nf = write_jsonl(fragments, NORMALIZED_DIR / f"{SOURCE_ID}.fragments.jsonl")
    ne = write_jsonl(edges, NORMALIZED_DIR / f"{SOURCE_ID}.edges.jsonl")
    report = {
        "source": SOURCE_ID, "digests": digests,
        "works": wf, "fragments": nf, "edges": ne,
        "comments_on": sum(1 for e in edges if e.type == "COMMENTS_ON"),
        "work_quotes": sum(1 for e in edges if e.type == "WORK_QUOTES"),
        "unresolved_citations": len(unresolved),
    }
    (NORMALIZED_DIR / f"{SOURCE_ID}.report.json").write_text(json.dumps(report, indent=2))
    if unresolved:
        (NORMALIZED_DIR / f"{SOURCE_ID}.unresolved.txt").write_text("\n".join(unresolved) + "\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()

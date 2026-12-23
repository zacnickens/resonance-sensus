"""Load the normalized corpus into Kuzu → graph/lectio.kuzu.

Uses kuzu COPY for bulk load (fast at 700k edges) via projected temp files.
Requires the project venv:  .venv/bin/python -m lectio_pipeline.graph_load
The stdlib snapshot exporter remains the P1 app data path; Kuzu serves the
P2 sidecar query layer.
"""
from __future__ import annotations

import json
import shutil
import sys

from .models import NORMALIZED_DIR, ROOT

DB = ROOT / "graph" / "lectio.kuzu"
SCHEMA = ROOT / "graph" / "schema.cypher"
TMP = NORMALIZED_DIR / "_load"

ANCHOR_TYPES = {"CROSS_REFERENCES", "QUOTES", "FULFILLS", "ALLUDES_TO", "PARALLEL"}
FRAG_TYPES = {"COMMENTS_ON", "WORK_QUOTES"}
PROV = ("source", "method", "confidence", "evidence")


def schema_statements() -> list[str]:
    lines = [l for l in SCHEMA.read_text().splitlines() if not l.strip().startswith("//")]
    return [s.strip() for s in "\n".join(lines).split(";") if s.strip()]


def write_jsonl(rows, path) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    n = 0
    with path.open("w") as fh:
        for r in rows:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
            n += 1
    return n


def main() -> None:
    try:
        import kuzu
    except ImportError:
        sys.exit("kuzu not installed — run: uv pip install --python .venv/bin/python kuzu")

    if DB.exists():
        if DB.is_dir():
            shutil.rmtree(DB)
        else:
            DB.unlink()
    shutil.rmtree(TMP, ignore_errors=True)

    # ── project normalized data into per-table temp files ────────────────
    anchors: dict[str, dict] = {}

    def ensure(ref: str) -> None:
        if ref.startswith("cf:") and ref not in anchors:
            book, rest = ref[3:].split(".", 1)
            ch, v = rest.split(":")
            anchors[ref] = {"id": ref, "book": book, "chapter": int(ch), "verse": int(v)}

    verses = []
    renders = []
    for vf in sorted(NORMALIZED_DIR.glob("*.verses.jsonl")):
        for line in vf.open():
            r = json.loads(line)
            vid = f"{r['translation']}:{r['book']}.{r['chapter']}:{r['verse']}"
            aid = f"cf:{r['book']}.{r['chapter']}:{r['verse']}"
            ensure(aid)
            verses.append({"id": vid, "translation": r["translation"], "book": r["book"],
                           "chapter": r["chapter"], "verse": r["verse"], "text": r["text"]})
            renders.append({"from": vid, "to": aid})

    works, fragments = [], []
    for f in sorted(NORMALIZED_DIR.glob("*.works.jsonl")):
        for line in f.open():
            r = json.loads(line)
            works.append({k: r.get(k, "") for k in ("id", "title", "author", "era", "lang", "license")})
    for f in sorted(NORMALIZED_DIR.glob("*.fragments.jsonl")):
        for line in f.open():
            r = json.loads(line)
            fragments.append({"id": r["id"], "work": r["work"],
                              "label": r.get("label", ""), "text": r["text"]})

    edge_files: dict[str, list] = {}
    for ef in sorted(NORMALIZED_DIR.glob("*.edges.jsonl")):
        for line in ef.open():
            r = json.loads(line)
            et = r["type"]
            if et not in ANCHOR_TYPES | FRAG_TYPES:
                continue
            ensure(r["src"]); ensure(r["dst"])
            prov = r["provenance"]
            row = {"from": r["src"], "to": r["dst"], **{k: prov.get(k, "") for k in PROV}}
            edge_files.setdefault(et, []).append(row)

    counts = {"anchors": write_jsonl(anchors.values(), TMP / "Anchor.json"),
              "verses": write_jsonl(verses, TMP / "Verse.json"),
              "renders": write_jsonl(renders, TMP / "RENDERS.json"),
              "works": write_jsonl(works, TMP / "Work.json"),
              "fragments": write_jsonl(fragments, TMP / "Fragment.json")}
    for et, rows in edge_files.items():
        counts[et] = write_jsonl(rows, TMP / f"{et}.json")

    # ── build database ────────────────────────────────────────────────────
    db = kuzu.Database(str(DB))
    conn = kuzu.Connection(db)
    try:
        conn.execute("INSTALL json")
        conn.execute("LOAD json")
    except Exception:
        pass  # extension already present
    for stmt in schema_statements():
        conn.execute(stmt)

    conn.execute(f"COPY Anchor FROM '{TMP}/Anchor.json'")
    conn.execute(f"COPY Verse FROM '{TMP}/Verse.json'")
    conn.execute(f"COPY Work FROM '{TMP}/Work.json'")
    conn.execute(f"COPY Fragment FROM '{TMP}/Fragment.json'")
    conn.execute(f"COPY RENDERS FROM '{TMP}/RENDERS.json'")
    for et in sorted(edge_files):
        conn.execute(f"COPY {et} FROM '{TMP}/{et}.json'")

    shutil.rmtree(TMP, ignore_errors=True)
    print(json.dumps({"db": str(DB), "loaded": counts}, indent=2))


if __name__ == "__main__":
    main()

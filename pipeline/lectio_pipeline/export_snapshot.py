"""Export the app snapshot (stdlib only) → app/public/snapshot/.

P1 data flow: the Tauri app loads these files directly; no server.
P2 replaces bulk files with a live query layer (Kuzu) behind a typed sidecar API.

Outputs: anchors.jsonl, verses.jsonl (merged, id + anchor_id), edges.jsonl
(all types, provenance intact), works.jsonl, fragments.jsonl, meta.json.

Run:  python -m lectio_pipeline.export_snapshot
"""
from __future__ import annotations

import json
from datetime import datetime, timezone

from .models import Canon, NORMALIZED_DIR, ROOT

SNAP = ROOT / "app" / "public" / "snapshot"


def main() -> None:
    canon = Canon()
    rank = {osis: i for i, osis in enumerate(canon.books)}
    SNAP.mkdir(parents=True, exist_ok=True)

    anchors: dict[str, dict] = {}

    def ensure_anchor(ref: str) -> None:
        if ref.startswith("cf:") and ref not in anchors:
            book, rest = ref[3:].split(".", 1)
            ch, v = rest.split(":")
            anchors[ref] = {"id": ref, "book": book, "chapter": int(ch), "verse": int(v)}

    verses_n = 0
    translations = []
    with (SNAP / "verses.jsonl").open("w") as out:
        for vf in sorted(NORMALIZED_DIR.glob("*.verses.jsonl")):
            trans = vf.name.split(".")[0]
            translations.append(trans)
            for line in vf.open():
                r = json.loads(line)
                anchor_id = f"cf:{r['book']}.{r['chapter']}:{r['verse']}"
                r["id"] = f"{r['translation']}:{r['book']}.{r['chapter']}:{r['verse']}"
                r["anchor_id"] = anchor_id
                ensure_anchor(anchor_id)
                out.write(json.dumps(r, ensure_ascii=False) + "\n")
                verses_n += 1

    edges_n = 0
    edge_types: dict[str, int] = {}
    with (SNAP / "edges.jsonl").open("w") as out:
        for ef in sorted(NORMALIZED_DIR.glob("*.edges.jsonl")):
            for line in ef.open():
                r = json.loads(line)
                ensure_anchor(r["src"])
                ensure_anchor(r["dst"])
                edge_types[r["type"]] = edge_types.get(r["type"], 0) + 1
                out.write(line)
                edges_n += 1

    with (SNAP / "anchors.jsonl").open("w") as out:
        ordered = sorted(anchors.values(),
                         key=lambda a: (rank.get(a["book"], 999), a["chapter"], a["verse"]))
        for a in ordered:
            out.write(json.dumps(a) + "\n")

    passthrough = {}
    for name in ("works", "fragments"):
        n = 0
        with (SNAP / f"{name}.jsonl").open("w") as out:
            for f in sorted(NORMALIZED_DIR.glob(f"*.{name}.jsonl")):
                for line in f.open():
                    out.write(line)
                    n += 1
        passthrough[name] = n

    meta = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "counts": {"anchors": len(anchors), "verses": verses_n, "edges": edges_n, **passthrough},
        "translations": translations,
        "edge_types": edge_types,
        "note": "P1 static snapshot. Edge provenance: curated|computed|inferred — filter client-side.",
    }
    (SNAP / "meta.json").write_text(json.dumps(meta, indent=2))
    print(json.dumps(meta["counts"], indent=2))


if __name__ == "__main__":
    main()

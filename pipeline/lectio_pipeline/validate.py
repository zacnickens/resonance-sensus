"""P0 validation gate. Stdlib only.

Checks (exit non-zero on any failure):
  1. Canon table integrity: 73 books, 46 OT / 27 NT.
  2. Every normalized verse file: JSONL parses, refs valid against canon,
     chapter/verse continuity within each book (no gaps, no duplicates).
  3. Every edge file: endpoints are well-formed canon-frame or verse ids.
  4. Spot checks: known text at known addresses in ingested translations.

Run:  python -m lectio_pipeline.validate
"""
from __future__ import annotations

import json
import re
import sys

from .models import Canon, NORMALIZED_DIR

FAILURES: list[str] = []

SPOT_CHECKS = {
    "drb": {
        "Gen.1:1": "beginning",
        "Matt.1:23": "virgin",
        "John.1:1": "Word",
        "Tob.1:1": "Tobias",     # deuterocanon presence check
        "Sir.1:1": "wisdom",
    },
    "vulg": {
        "Gen.1:1": "principio",
        "Matt.1:23": "virgo",
        "Ps.22:1": "Dominus",    # Vulgate enumeration check (MT 23 = Vulgate 22)
    },
}


def check(name: str, ok: bool, detail: str = "") -> None:
    status = "ok" if ok else "FAIL"
    print(f"  [{status}] {name}" + (f" — {detail}" if detail else ""))
    if not ok:
        FAILURES.append(name)


def main() -> None:
    canon = Canon()

    print("canon table")
    check("73 books", len(canon.books) == 73, f"{len(canon.books)} found")
    ot = sum(1 for b in canon.books.values() if b["testament"] == "OT")
    nt = sum(1 for b in canon.books.values() if b["testament"] == "NT")
    check("46 OT / 27 NT", (ot, nt) == (46, 27), f"{ot} OT, {nt} NT")

    print("normalized verses")
    for path in sorted(NORMALIZED_DIR.glob("*.verses.jsonl")):
        translation = path.name.split(".")[0]
        seen: dict[str, list[int]] = {}
        verses = []
        bad_ref = None
        with path.open() as fh:
            for line in fh:
                rec = json.loads(line)
                ref = canon.parse_ref(f"{rec['book']}.{rec['chapter']}:{rec['verse']}")
                if ref is None and bad_ref is None:
                    bad_ref = rec
                seen.setdefault(f"{rec['book']}.{rec['chapter']}", []).append(rec["verse"])
                verses.append(rec)
        check(f"{translation}: valid refs", bad_ref is None,
              f"bad ref {bad_ref}" if bad_ref else f"{len(verses)} verses")
        dupe_chapters = sum(1 for vs in seen.values() if len(vs) != len(set(vs)))
        check(f"{translation}: no duplicate verses", dupe_chapters == 0,
              f"{dupe_chapters} chapters with duplicates")

        # verse continuity + chapter coverage, exempting documented known gaps
        report_path = NORMALIZED_DIR / f"{translation}.report.json"
        known = json.loads(report_path.read_text()).get("known_gaps", {}) \
            if report_path.exists() else {}
        gap_detail = []
        for ch_key, vs in seen.items():
            book, ch = ch_key.rsplit(".", 1)
            allowed = set(known.get(book, {}).get("missing_verses", {}).get(ch, []))
            present = set(vs)
            missing = [x for x in range(1, max(present) + 1)
                       if x not in present and x not in allowed]
            if missing:
                gap_detail.append(f"{ch_key}: {missing[:8]}")
        check(f"{translation}: verse continuity (documented gaps exempted)",
              not gap_detail, "; ".join(gap_detail[:4]))

        books_present: dict[str, set[int]] = {}
        for r in verses:
            books_present.setdefault(r["book"], set()).add(r["chapter"])
        undocumented = []
        for osis, b in canon.books.items():
            present = books_present.get(osis, set())
            missing = set(range(1, b["chapters"] + 1)) - present
            documented = set(known.get(osis, {}).get("missing_chapters", []))
            undocumented += [f"{osis} ch{c}" for c in sorted(missing - documented)]
        check(f"{translation}: chapter coverage vs canon (documented gaps exempted)",
              not undocumented, "; ".join(undocumented[:6]))
        for addr, needle in SPOT_CHECKS.get(translation, {}).items():
            book, ch_v = addr.split(".")
            ch, v = ch_v.split(":")
            hit = next((r for r in verses
                        if r["book"] == book and r["chapter"] == int(ch)
                        and r["verse"] == int(v)), None)
            ok = hit is not None and needle.lower() in hit["text"].lower()
            check(f"{translation} spot {addr}", ok,
                  (hit["text"][:70] + "…") if hit and not ok else "")

    print("edges")
    edge_id = re.compile(r"^(cf|[a-z0-9]+):[A-Za-z0-9]+\.\d+:\d+$")
    for path in sorted(NORMALIZED_DIR.glob("*.edges.jsonl")):
        n, bad = 0, 0
        with path.open() as fh:
            for line in fh:
                rec = json.loads(line)
                n += 1
                if not (edge_id.match(rec["src"]) and edge_id.match(rec["dst"])):
                    bad += 1
                prov = rec.get("provenance", {})
                if not all(k in prov for k in ("source", "method", "confidence")):
                    bad += 1
        check(f"{path.name}: well-formed endpoints + provenance", bad == 0, f"{n} edges, {bad} bad")

    if FAILURES:
        print(f"\n{len(FAILURES)} FAILURE(S)")
        sys.exit(1)
    print("\nall checks passed")


if __name__ == "__main__":
    main()

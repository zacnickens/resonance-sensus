"""P0 validation gate. Stdlib only.

Checks (exit non-zero on any failure):
  1. Canon table integrity: 73 books, 46 OT / 27 NT.
  2. Every normalized verse file: JSONL parses, refs valid against canon,
     chapter/verse continuity within each book (no gaps, no duplicates).
  3. Every edge file: endpoints are well-formed canon-frame or verse ids.
  4. Spot checks: known text at known addresses in ingested translations.

Run:  python -m sensus_pipeline.validate
"""
from __future__ import annotations

import json
import re
import sys

from .models import Canon, Versification, NORMALIZED_DIR, ROOT

FAILURES: list[str] = []

# Per-translation canon scope: None = whole 73-book canon, "NT" = New Testament only.
TRANSLATION_SCOPE = {"drb": None, "vulg": None, "sblgnt": "NT"}

ANCHOR_ID = re.compile(r"^cf:[A-Za-z0-9]+\.\d+:\d+$")
FRAG_ID = re.compile(r"^[a-z0-9]+(\.[A-Za-z0-9]+)+$")
ANCHOR_ANCHOR = {"CROSS_REFERENCES", "QUOTES", "FULFILLS", "ALLUDES_TO", "PARALLEL"}
FRAG_ANCHOR = {"COMMENTS_ON", "WORK_QUOTES"}

SPOT_CHECKS = {
    "drb": {
        "Gen.1:1": "beginning",
        "Matt.1:23": "virgin",
        "John.1:1": "Word",
        "Tob.1:1": "Tobias",     # deuterocanon presence check
        "Sir.1:1": "wisdom",
        "Ps.115:1": "believed",  # renumbered from MT-franken-numbering
        "Ps.147:1": "Jerusalem",  # renumbered
        "Mal.4:1": "furnace",     # patched from drbo.org Challoner
        "Esth.11:1": "Dositheus",  # patched; Dositheus colophon heads the additions
    },
    "sblgnt": {
        "Matt.1:1": "Βίβλος",
        "John.1:1": "Λόγος",
        "Rev.22:21": "χάρις",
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

    print("versification")
    v11n = Versification()
    bad_v11n = []
    for mt, expected in json.loads((ROOT / "canon" / "versification" / "test_cases.json").read_text()):
        ref = canon.parse_ref(mt)
        mapped, _ = v11n.mt_to_canon(ref) if ref else (None, None)
        got = f"{mapped.book}.{mapped.chapter}:{mapped.verse}" if mapped else None
        if got != expected:
            bad_v11n.append(f"{mt} -> {got} (want {expected})")
    check("psalm mapping test cases", not bad_v11n, "; ".join(bad_v11n[:4]))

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
        scope = TRANSLATION_SCOPE.get(translation)
        undocumented = []
        for osis, b in canon.books.items():
            if scope and b["testament"] != scope:
                continue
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
    for path in sorted(NORMALIZED_DIR.glob("*.edges.jsonl")):
        n, bad = 0, 0
        with path.open() as fh:
            for line in fh:
                rec = json.loads(line)
                n += 1
                etype = rec.get("type")
                if etype in ANCHOR_ANCHOR:
                    ok = bool(ANCHOR_ID.match(rec["src"]) and ANCHOR_ID.match(rec["dst"]))
                elif etype in FRAG_ANCHOR:
                    ok = bool(FRAG_ID.match(rec["src"]) and ANCHOR_ID.match(rec["dst"]))
                else:
                    ok = False  # unknown edge type vocabulary
                if not ok:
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

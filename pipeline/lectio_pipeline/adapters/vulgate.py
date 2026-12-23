"""Clementine Vulgate → normalized verse records.

Source: https://github.com/BibleGet-I-O/Clementine-Vulgate (branch master, src/utf8/*.lat)
Format: one verse per line, "chapter:verse text". 73 files, Vulgate abbreviations.
Text: public domain (Clementine edition, 1592). Vulgate enumeration — matches the
canon frame directly (Psalms, Esther additions, Daniel 13-14).

Run:  python -m lectio_pipeline.adapters.vulgate
"""
from __future__ import annotations

import json
import re

from ..models import Canon, VerseRecord, NORMALIZED_DIR, write_jsonl
from .base import fetch

BASE = "https://raw.githubusercontent.com/BibleGet-I-O/Clementine-Vulgate/master/src/utf8"
SOURCE_ID = "vulgate-clementina"
TRANSLATION = "vulg"

LAT_TO_OSIS = {
    "Gn": "Gen", "Ex": "Exod", "Lv": "Lev", "Nm": "Num", "Dt": "Deut",
    "Jos": "Josh", "Jdc": "Judg", "Rt": "Ruth",
    "1Rg": "1Sam", "2Rg": "2Sam", "3Rg": "1Kgs", "4Rg": "2Kgs",
    "1Par": "1Chr", "2Par": "2Chr", "Esr": "Ezra", "Neh": "Neh",
    "Tob": "Tob", "Jdt": "Jdt", "Est": "Esth", "Job": "Job",
    "Ps": "Ps", "Pr": "Prov", "Ecl": "Eccl", "Ct": "Song", "Sap": "Wis", "Sir": "Sir",
    "Is": "Isa", "Jr": "Jer", "Lam": "Lam", "Bar": "Bar", "Ez": "Ezek", "Dn": "Dan",
    "Os": "Hos", "Joel": "Joel", "Am": "Amos", "Abd": "Obad", "Jon": "Jonah",
    "Mch": "Mic", "Nah": "Nah", "Hab": "Hab", "Soph": "Zeph", "Agg": "Hag",
    "Zach": "Zech", "Mal": "Mal", "1Mcc": "1Macc", "2Mcc": "2Macc",
    "Mt": "Matt", "Mc": "Mark", "Lc": "Luke", "Jo": "John", "Act": "Acts",
    "Rom": "Rom", "1Cor": "1Cor", "2Cor": "2Cor", "Gal": "Gal", "Eph": "Eph",
    "Phlp": "Phil", "Col": "Col", "1Thes": "1Thess", "2Thes": "2Thess",
    "1Tim": "1Tim", "2Tim": "2Tim", "Tit": "Titus", "Phlm": "Phlm", "Hbr": "Heb",
    "Jac": "Jas", "1Ptr": "1Pet", "2Ptr": "2Pet",
    "1Jo": "1John", "2Jo": "2John", "3Jo": "3John", "Jud": "Jude", "Apc": "Rev",
}

LINE_RE = re.compile(r"^(\d+):(\d+)\s+(.*\S)\s*$")


def main() -> None:
    canon = Canon()
    verses: list[VerseRecord] = []
    skipped_lines: list[str] = []
    chapter_mismatches = []
    digests = {}

    for lat, osis in LAT_TO_OSIS.items():
        path, digest = fetch(f"{BASE}/{lat}.lat", f"{SOURCE_ID}", suffix=".lat")
        digests[lat] = digest
        chapters: dict[int, int] = {}
        for raw in path.read_text(encoding="utf-8").lstrip("﻿").splitlines():
            m = LINE_RE.match(raw)
            if not m:
                if raw.strip():
                    skipped_lines.append(f"{lat}: {raw[:80]}")
                continue
            ch, v, text = int(m.group(1)), int(m.group(2)), m.group(3)
            verses.append(VerseRecord(TRANSLATION, osis, ch, v, text))
            chapters[ch] = chapters.get(ch, 0) + 1
        expected = canon.books[osis]["chapters"]
        if len(chapters) != expected:
            chapter_mismatches.append((osis, len(chapters), expected))

    out = NORMALIZED_DIR / f"{TRANSLATION}.verses.jsonl"
    n = write_jsonl(verses, out)
    report = {
        "source": SOURCE_ID, "url_base": BASE, "files": len(digests),
        "verses_written": n, "books": len(LAT_TO_OSIS),
        "skipped_lines": len(skipped_lines),
        "chapter_count_mismatches": chapter_mismatches,
    }
    (NORMALIZED_DIR / f"{TRANSLATION}.report.json").write_text(json.dumps(report, indent=2))
    if skipped_lines:
        (NORMALIZED_DIR / f"{TRANSLATION}.skipped.txt").write_text("\n".join(skipped_lines) + "\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()

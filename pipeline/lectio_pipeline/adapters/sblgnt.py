"""SBL Greek New Testament → normalized verse records.

Source: https://github.com/LogosBible/SBLGNT (data/sblgnt/text/*.txt, master)
Format: one header line (ΚΑΤΑ ΜΑΘΘΑΙΟΝ), then "Matt 1:1<TAB>text" lines.
License: SBLGNT EULA — free use with attribution; record attribution in app.
Text kept raw, including any bracket sigla (⟦⟧/[ ]) — rendering concern.

Run:  python -m lectio_pipeline.adapters.sblgnt
"""
from __future__ import annotations

import json
import re

from ..models import Canon, VerseRecord, NORMALIZED_DIR, write_jsonl
from .base import fetch

BASE = "https://raw.githubusercontent.com/LogosBible/SBLGNT/master/data/sblgnt/text"
SOURCE_ID = "sblgnt"
TRANSLATION = "sblgnt"
FILES = ["Matt", "Mark", "Luke", "John", "Acts", "Rom", "1Cor", "2Cor", "Gal",
         "Eph", "Phil", "Col", "1Thess", "2Thess", "1Tim", "2Tim", "Titus",
         "Phlm", "Heb", "Jas", "1Pet", "2Pet", "1John", "2John", "3John",
         "Jude", "Rev"]
LINE_RE = re.compile(r"^(\S+)\s+(\d+):(\d+)\t(.*\S)\s*$")

# Verses absent from the SBLGNT text for text-critical reasons (Byzantine/TR
# readings the critical text omits). Documented omissions, not defects; the
# adapter fails loudly if any UNDOCUMENTED gap appears.
KNOWN_OMISSIONS = {
    "Matt": {"17": [21], "18": [11], "23": [14]},
    "Mark": {"7": [16], "9": [44, 46], "11": [26], "15": [28]},
    "Luke": {"17": [36], "23": [17]},
    "John": {"5": [4], "8": list(range(1, 12))},  # 8:1-11 = pericope adulterae (7:53-8:11), in apparatus only
    "Acts": {"8": [37], "15": [34], "24": [7], "28": [29]},
    "Rom": {"16": [24]},
}


def main() -> None:
    canon = Canon()
    verses: list[VerseRecord] = []
    skipped = 0
    chapter_mismatches = []
    digests = {}

    for osis in FILES:
        path, digest = fetch(f"{BASE}/{osis}.txt", SOURCE_ID, suffix=".txt")
        digests[osis] = digest
        chapters = set()
        for raw in path.read_text(encoding="utf-8").splitlines():
            m = LINE_RE.match(raw)
            if not m:
                if raw.strip():
                    skipped += 1
                continue
            book, ch, v, text = m.group(1), int(m.group(2)), int(m.group(3)), m.group(4)
            if book != osis:
                raise SystemExit(f"book mismatch in {osis}.txt: line says {book}")
            verses.append(VerseRecord(TRANSLATION, osis, ch, v, text.strip()))
            chapters.add(ch)
        expected = canon.books[osis]["chapters"]
        if len(chapters) != expected:
            chapter_mismatches.append((osis, len(chapters), expected))

    out = NORMALIZED_DIR / f"{TRANSLATION}.verses.jsonl"
    n = write_jsonl(verses, out)

    by_chapter: dict[tuple[str, int], set[int]] = {}
    for rec in verses:
        by_chapter.setdefault((rec.book, rec.chapter), set()).add(rec.verse)
    observed_gaps: dict[str, dict[str, list[int]]] = {}
    unexpected = []
    for (book, ch), present in sorted(by_chapter.items()):
        missing = sorted(set(range(1, max(present) + 1)) - present)
        documented = set(KNOWN_OMISSIONS.get(book, {}).get(str(ch), []))
        if missing:
            observed_gaps.setdefault(book, {})[str(ch)] = missing
            if set(missing) - documented:
                unexpected.append(f"{book} {ch}: {missing}")
    if unexpected:
        raise SystemExit(f"undocumented verse gaps in SBLGNT: {unexpected}")

    report = {
        "source": SOURCE_ID, "url_base": BASE, "files": len(digests),
        "verses_written": n, "books": len(FILES), "skipped_lines": skipped,
        "chapter_count_mismatches": chapter_mismatches,
        "known_gaps": {b: {"missing_verses": chs, "note": "text-critical omission in SBLGNT"}
                       for b, chs in observed_gaps.items()},
        "note": "Text raw, may include bracket sigla. License: SBLGNT EULA, attribution required.",
    }
    (NORMALIZED_DIR / f"{TRANSLATION}.report.json").write_text(json.dumps(report, indent=2))
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()

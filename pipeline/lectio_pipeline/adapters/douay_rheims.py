"""Douay-Rheims (Challoner, 1899 American ed.) → normalized verse records.

Source: https://github.com/yoarikso/douayrheimsbible
        (douayrheims-json/EntireBible-DOUAYRHEIMS.json, branch master)
Text: public domain. Upstream JSON: {book: {chapter: {verse: text}}} plus a
"charset" metadata key; 73 books, standard English names.

Rejected alternative: xxruyle/Bible-DouayRheims — 17 books missing chapters
(Ruth 2/4, Ezekiel 44/48, Sirach 48/51, ...). Caught by canon chapter-count
checks; do not regress to it.

Run:  python -m lectio_pipeline.adapters.douay_rheims
"""
from __future__ import annotations

import json

from ..models import Canon, VerseRecord, NORMALIZED_DIR, write_jsonl
from .base import fetch

URL = "https://raw.githubusercontent.com/yoarikso/douayrheimsbible/master/douayrheims-json/EntireBible-DOUAYRHEIMS.json"
SOURCE_ID = "douay-rheims"
TRANSLATION = "drb"
METADATA_KEYS = {"charset"}
# "Song2" is a byte-identical duplicate of "SongOfSongs" upstream (verified
# 2026-12-22). Skipped explicitly; a silent alias would mask a real duplicate.
DUPLICATE_KEYS = {"Song2"}

# Documented upstream defects, verified 2026-12-22. validate.py exempts exactly
# these and fails on anything undocumented. Patch path: a verified PD Challoner
# source (sacred-texts DRB / Gutenberg #1581), tracked as a P0 follow-up.
KNOWN_GAPS = {
    "Esth": {
        "missing_chapters": [11, 12, 13, 14, 15, 16],
        "note": "Deuterocanonical additions absent upstream (book ends at ch. 10).",
    },
    "Mal": {
        "missing_chapters": [4],
        "note": "Ch. 4 (6 verses) absent upstream; ch. 3 ends at v18 (Vulgate "
                "numbering, not a Hebrew 3:19-24 merge).",
    },
    "Ps": {
        "missing_verses": {"115": list(range(1, 10)), "147": list(range(1, 12))},
        "note": "Leading verses dropped upstream; psalm number glued onto first "
                "surviving verse (115:10, 147:12). Adapter strips the prefix.",
    },
}

NAME_TO_OSIS = {
    "genesis": "Gen", "exodus": "Exod", "leviticus": "Lev", "numbers": "Num",
    "deuteronomy": "Deut", "joshua": "Josh", "judges": "Judg", "ruth": "Ruth",
    "1samuel": "1Sam", "2samuel": "2Sam", "1kings": "1Kgs", "2kings": "2Kgs",
    "1chronicles": "1Chr", "2chronicles": "2Chr", "ezra": "Ezra", "nehemiah": "Neh",
    "tobit": "Tob", "judith": "Jdt", "esther": "Esth", "job": "Job",
    "psalms": "Ps", "proverbs": "Prov", "ecclesiastes": "Eccl",
    "songofsongs": "Song", "songofsolomon": "Song",
    "wisdom": "Wis", "sirach": "Sir", "ecclesiasticus": "Sir",
    "isaiah": "Isa", "jeremiah": "Jer", "lamentations": "Lam", "baruch": "Bar",
    "ezekiel": "Ezek", "daniel": "Dan", "hosea": "Hos", "joel": "Joel",
    "amos": "Amos", "obadiah": "Obad", "jonah": "Jonah", "micah": "Mic",
    "nahum": "Nah", "habakkuk": "Hab", "zephaniah": "Zeph", "haggai": "Hag",
    "zechariah": "Zech", "malachi": "Mal",
    "1maccabees": "1Macc", "2maccabees": "2Macc",
    "matthew": "Matt", "mark": "Mark", "luke": "Luke", "john": "John",
    "acts": "Acts", "romans": "Rom", "1corinthians": "1Cor", "2corinthians": "2Cor",
    "galatians": "Gal", "ephesians": "Eph", "philippians": "Phil", "colossians": "Col",
    "1thessalonians": "1Thess", "2thessalonians": "2Thess",
    "1timothy": "1Tim", "2timothy": "2Tim", "titus": "Titus", "philemon": "Phlm",
    "hebrews": "Heb", "james": "Jas", "1peter": "1Pet", "2peter": "2Pet",
    "1john": "1John", "2john": "2John", "3john": "3John", "jude": "Jude",
    "revelation": "Rev", "apocalypse": "Rev",
}


def main() -> None:
    canon = Canon()
    path, digest = fetch(URL, SOURCE_ID)
    data = json.loads(path.read_text())

    books = {k: v for k, v in data.items() if k not in METADATA_KEYS | DUPLICATE_KEYS}
    unknown = [k for k in books if k.lower().replace(" ", "").replace("-", "") not in NAME_TO_OSIS]
    if unknown:
        raise SystemExit(f"unmapped book names in upstream JSON: {unknown}")

    import re
    verses: list[VerseRecord] = []
    chapter_mismatches = []
    prefixes_stripped = 0
    used: dict[str, str] = {}
    for name, chapters in books.items():
        osis = NAME_TO_OSIS[name.lower().replace(" ", "").replace("-", "")]
        if osis in used:
            raise SystemExit(f"book {osis!r} appears twice upstream: {used[osis]!r} and {name!r}")
        used[osis] = name
        expected = canon.books[osis]["chapters"]
        real_chapters = [k for k in chapters if k not in METADATA_KEYS]
        if len(real_chapters) != expected:
            chapter_mismatches.append((osis, len(real_chapters), expected))
        for ch in real_chapters:
            vmap = chapters[ch]
            for v, text in vmap.items():
                text = text.strip()
                # scrape artifact: psalm number glued onto first surviving verse
                stripped = re.sub(rf"^{ch}\s+(?=[A-Z])", "", text, count=1)
                if stripped != text:
                    prefixes_stripped += 1
                    text = stripped
                verses.append(VerseRecord(TRANSLATION, osis, int(ch), int(v), text))

    out = NORMALIZED_DIR / f"{TRANSLATION}.verses.jsonl"
    n = write_jsonl(verses, out)
    report = {
        "source": SOURCE_ID, "url": URL, "sha256": digest,
        "verses_written": n, "books": len(books),
        "chapter_count_mismatches": chapter_mismatches,
        "glued_prefixes_stripped": prefixes_stripped,
        "known_gaps": KNOWN_GAPS,
    }
    (NORMALIZED_DIR / f"{TRANSLATION}.report.json").write_text(json.dumps(report, indent=2))
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()

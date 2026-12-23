"""1 Enoch (R. H. Charles translation, SPCK 1917) → Work + chapter Fragments.

Source: Project Gutenberg eBook #77935 (https://www.gutenberg.org/ebooks/77935)
Text: public domain. Chapters are Roman numerals (I..CVIII) with verse numbers
inline; stored as one Fragment per chapter, raw text preserved (verse numbers,
bracketed additions and italics markers included).

Also emits one curated cross-source edge: Jude 1:14-15 quotes 1 Enoch 1:9
(WORK_QUOTES from the chapter fragment to the canonical anchor).

Run:  python -m sensus_pipeline.adapters.enoch
"""
from __future__ import annotations

import json
import re

from ..models import EdgeRecord, Provenance, NORMALIZED_DIR, write_jsonl
from .base import fetch

URL = "https://www.gutenberg.org/ebooks/77935.txt.utf-8"
SOURCE_ID = "1enoch"
WORK_ID = "work:1enoch"

WORK = {
    "id": WORK_ID,
    "short": "1 Enoch",
    "title": "The Book of Enoch (1 Enoch)",
    "author": "R. H. Charles (tr.)",
    "era": "1917",
    "lang": "en",
    "license": "public domain (SPCK 1917; Project Gutenberg eBook #77935)",
}

CHAPTER_RE = re.compile(r"^\s{0,30}([IVXLCDM]+)\.\s*(.*\S)?\s*$")
START_RE = re.compile(r"^I\.\s+1\.\s")
END_RE = re.compile(r"^(PRINTED IN GREAT BRITAIN|● Transcriber)")
_ROMAN = {"I": 1, "V": 5, "X": 10, "L": 50, "C": 100, "D": 500, "M": 1000}
MAX_CHAPTER = 108


def roman_to_int(s: str) -> int:
    total = 0
    for i, ch in enumerate(s):
        v = _ROMAN[ch]
        if i + 1 < len(s) and _ROMAN[s[i + 1]] > v:
            total -= v
        else:
            total += v
    return total


def parse_chapters(text: str) -> dict[int, str]:
    """Split the Gutenberg text into {chapter_number: raw_text}.

    Charles' edition is NOT monotonic in the concluding section: the "Book of
    Admonition" block runs XCII → XCI → XCIII → XCI (vv. 12-17) → XCIV.
    A line starts/continues a chapter only if its roman numeral (1..108) is the
    current chapter, or a chapter not seen yet. Returning to a seen chapter
    switches the current target, preserving source order within each chapter.
    This ignores roman-looking prose.
    """
    lines = text.splitlines()
    start = next((i for i, l in enumerate(lines) if START_RE.match(l)), None)
    if start is None:
        raise SystemExit("start marker 'I. 1.' not found — upstream text changed?")
    end = next((i for i, l in enumerate(lines[start:], start) if END_RE.match(l)), len(lines))
    chapters: dict[int, list[str]] = {}
    current = 0
    for line in lines[start:end]:
        m = CHAPTER_RE.match(line)
        if m:
            num = roman_to_int(m.group(1))
            if 1 <= num <= MAX_CHAPTER and (num == current or num not in chapters):
                if num not in chapters:
                    chapters[num] = []
                current = num
                rest = (m.group(2) or "").strip()
                if rest:
                    chapters[num].append(rest)
                continue
        if current >= 1:
            chapters[current].append(line.rstrip())
    return {n: "\n".join(v).strip() for n, v in chapters.items() if "\n".join(v).strip()}


# Curated cross-source relation: universally recognized citation in Jude.
SEED_EDGES = [
    EdgeRecord(
        src="enoch.001", dst="cf:Jude.1:14", type="WORK_QUOTES",
        provenance=Provenance(SOURCE_ID, "curated", 1.0, "Jude 1:14-15 quotes 1 Enoch 1:9"),
    ),
]


def main() -> None:
    path, digest = fetch(URL, SOURCE_ID, suffix=".txt")
    chapters = parse_chapters(path.read_text(encoding="utf-8"))
    missing = sorted(set(range(1, MAX_CHAPTER + 1)) - set(chapters))
    if missing:
        raise SystemExit(f"missing chapters after parse: {missing}")

    fragments = [{
        "id": f"enoch.{n:03d}",
        "work": WORK_ID,
        "label": f"1 Enoch {n}",
        "group": str(n),
        "order": n,
        "text": body,
    } for n, body in sorted(chapters.items())]

    nw = write_jsonl([WORK], NORMALIZED_DIR / f"{SOURCE_ID}.works.jsonl")
    nf = write_jsonl(fragments, NORMALIZED_DIR / f"{SOURCE_ID}.fragments.jsonl")
    ne = write_jsonl(SEED_EDGES, NORMALIZED_DIR / f"{SOURCE_ID}.edges.jsonl")
    report = {
        "source": SOURCE_ID, "url": URL, "sha256": digest,
        "works": nw, "fragments": nf, "edges": ne,
        "chapters": len(chapters),
        "first_chapter_chars": len(chapters.get(1, "")),
        "last_chapter_chars": len(chapters.get(MAX_CHAPTER, "")),
    }
    (NORMALIZED_DIR / f"{SOURCE_ID}.report.json").write_text(json.dumps(report, indent=2))
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()

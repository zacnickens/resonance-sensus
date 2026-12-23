"""Core data contracts. Stdlib only.

Node IDs:
  canon-frame anchor:  cf:Matt.1:23        (Vulgate enumeration)
  translation verse:   drb:Matt.1:23       (translation prefix + OSIS book)
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, asdict, is_dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CANON_PATH = ROOT / "canon" / "books.json"
RAW_DIR = ROOT / "corpus" / "raw"
NORMALIZED_DIR = ROOT / "corpus" / "normalized"

METHODS = ("curated", "computed", "inferred")

_REF_RE = re.compile(r"^([A-Za-z0-9]+)[.\s](\d+)[.:](\d+)$")


@dataclass(frozen=True)
class Provenance:
    source: str
    method: str
    confidence: float
    evidence: str = ""

    def __post_init__(self) -> None:
        if self.method not in METHODS:
            raise ValueError(f"method must be one of {METHODS}, got {self.method!r}")
        if not 0.0 <= self.confidence <= 1.0:
            raise ValueError(f"confidence out of range: {self.confidence}")


@dataclass(frozen=True)
class AnchorRef:
    book: str
    chapter: int
    verse: int

    @property
    def id(self) -> str:
        return f"cf:{self.book}.{self.chapter}:{self.verse}"


@dataclass(frozen=True)
class VerseRecord:
    translation: str
    book: str
    chapter: int
    verse: int
    text: str

    @property
    def id(self) -> str:
        return f"{self.translation}:{self.book}.{self.chapter}:{self.verse}"

    @property
    def anchor_id(self) -> str:
        return f"cf:{self.book}.{self.chapter}:{self.verse}"


@dataclass(frozen=True)
class EdgeRecord:
    src: str
    dst: str
    type: str
    provenance: Provenance


class Canon:
    """The 73-book Catholic canon as loaded from canon/books.json."""

    def __init__(self, path: Path = CANON_PATH) -> None:
        data = json.loads(path.read_text())
        self.books = {b["osis"]: b for b in data["books"]}

    def parse_ref(self, raw: str) -> AnchorRef | None:
        """Parse 'Matt.1:23', 'Matt.1.23', or 'Matt 1:23' into an AnchorRef.

        Returns None when the book is unknown or the chapter exceeds the book's
        chapter count. Verse upper bounds are not in the canon table; verse
        continuity is checked by validate.py against actual ingested text.
        """
        m = _REF_RE.match(raw.strip())
        if not m:
            return None
        book, chapter, verse = m.group(1), int(m.group(2)), int(m.group(3))
        entry = self.books.get(book)
        if entry is None or chapter < 1 or chapter > entry["chapters"] or verse < 1:
            return None
        return AnchorRef(book, chapter, verse)

    def has_book(self, osis: str) -> bool:
        return osis in self.books


def write_jsonl(records, path: Path) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    n = 0
    with path.open("w") as fh:
        for rec in records:
            row = asdict(rec) if is_dataclass(rec) else rec
            fh.write(json.dumps(row, ensure_ascii=False) + "\n")
            n += 1
    return n

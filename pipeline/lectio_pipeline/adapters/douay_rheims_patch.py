"""Fill drb known gaps from drbo.org (Douay-Rheims, Challoner 1899 — same edition
as the primary source) and merge into drb.verses.jsonl.

Gaps filled: Malachi 4; Esther 11-16 (deuterocanonical additions).
drbo URL pattern: /chapter/<book:02d><chapter:03d>.htm with book numbers in DR
order (Esther=19, Malachi=44). Verse markup:
  <a class=vn href="...">&nbsp;N&nbsp;</a>text

Idempotent: replaces any existing records for patched chapters. Clears
known_gaps in the report and records patch provenance per chapter.

Run:  python -m lectio_pipeline.adapters.douay_rheims_patch
"""
from __future__ import annotations

import json
import re
import urllib.request

from ..models import NORMALIZED_DIR

TRANSLATION = "drb"
VERSES_PATH = NORMALIZED_DIR / f"{TRANSLATION}.verses.jsonl"
REPORT_PATH = NORMALIZED_DIR / f"{TRANSLATION}.report.json"

BOOK_NUM = {"Esth": 19, "Mal": 44}
GAP_CHAPTERS = {"Mal": [4], "Esth": [11, 12, 13, 14, 15, 16]}

VERSE_RE = re.compile(r'<a class=vn[^>]*>&nbsp;(\d+)&nbsp;</a>(.*?)(?=<a class=vn|</p>)', re.S)
TAG_RE = re.compile(r"<[^>]+>")
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) lectio-corpus-build"


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=120) as resp:
        return resp.read()


def parse_chapter(html: str) -> list[tuple[int, str]]:
    out = []
    for m in VERSE_RE.finditer(html):
        v = int(m.group(1))
        text = TAG_RE.sub("", m.group(2))
        text = re.sub(r"\s+", " ", text).replace("&nbsp;", " ").strip()
        if text:
            out.append((v, text))
    return out


def main() -> None:
    verses = {}
    with VERSES_PATH.open() as fh:
        for line in fh:
            rec = json.loads(line)
            verses[(rec["book"], rec["chapter"], rec["verse"])] = rec["text"]

    patched = {}
    for osis, chapters in GAP_CHAPTERS.items():
        book = BOOK_NUM[osis]
        for ch in chapters:
            url = f"https://drbo.org/chapter/{book:02d}{ch:03d}.htm"
            html = fetch(url).decode("utf-8", errors="replace")
            parsed = parse_chapter(html)
            if not parsed:
                raise SystemExit(f"no verses parsed from {url} — markup drift?")
            patched[f"{osis}.{ch}"] = {"verses": len(parsed), "url": url}
            for v, text in parsed:
                verses[(osis, ch, v)] = text

    order = list(json.loads((NORMALIZED_DIR / "../../canon/books.json").read_text())["books"])
    rank = {b["osis"]: i for i, b in enumerate(order)}
    rows = sorted(
        ({"translation": TRANSLATION, "book": b, "chapter": c, "verse": v, "text": t}
         for (b, c, v), t in verses.items()),
        key=lambda r: (rank.get(r["book"], 999), r["chapter"], r["verse"]),
    )
    with VERSES_PATH.open("w") as fh:
        for r in rows:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")

    report = json.loads(REPORT_PATH.read_text())
    report["patched_gaps"] = report.pop("known_gaps", {})
    report["patch"] = {"source": "drbo.org (Douay-Rheims, Challoner 1899)", "chapters": patched}
    report["verses_written"] = len(rows)
    REPORT_PATH.write_text(json.dumps(report, indent=2))
    print(json.dumps({"patched": patched, "total_verses": len(rows)}, indent=2))


if __name__ == "__main__":
    main()

"""Generic CCEL ThML volume adapter → Work + leaf-section Fragments + WORK_QUOTES edges.

All CCEL ThML volumes share one structure:
  <ThML><ThML.head>metadata</ThML.head><ThML.body>
    <div1 title="..."><div2 title="..."> ... leaf divs
      <p>text <scripRef osisRef="Bible:Gen.1.1">Gen 1:1</scripRef></p>

Citation tags carry machine-readable OSIS references. `Bible.vul:` prefix
(Summa) = Vulgate enumeration, which matches the canon frame directly.
Ranges resolve to their start; chapter-only refs (`Bible:Gen.37`) resolve to
verse 1; the raw osisRef is preserved as edge evidence.

Registry: corpus/ccel_sources.json (one entry per volume).
Run:  python -m sensus_pipeline.adapters.ccel_thml [--source anf01] [--source ...]
      (no --source = every source in the registry)
"""
from __future__ import annotations

import argparse
import json
import re
import xml.etree.ElementTree as ET

from ..models import AnchorRef, Canon, EdgeRecord, Provenance, NORMALIZED_DIR, ROOT, write_jsonl
from .base import fetch

REGISTRY_PATH = ROOT / "corpus" / "ccel_sources.json"
DIV_RE = re.compile(r"^div\d*$")
SKIP_TAGS = {"note", "pb", "index", "ThML.head", "electronicEdInfo"}
BLOCK_TAGS = {"p", "l", "h1", "h2", "h3", "h4", "verse", "div1", "div2", "div3", "div4", "div5"}
OSIS_RE = re.compile(r"^(\d?[A-Za-z]+)\.(\d+)(?:\.(\d+))?$")
HEADING_TAGS = ("h1", "h2", "h3", "h4", "heading", "title")


def load_sources() -> list[dict]:
    return json.loads(REGISTRY_PATH.read_text())["sources"]


def parse_xml(text: str) -> ET.Element:
    try:
        return ET.fromstring(text)
    except ET.ParseError:
        # tolerate undefined HTML entities / doctype in some volumes
        cleaned = re.sub(r"<!DOCTYPE[^>]*>", "", text)
        cleaned = re.sub(r"&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9A-Fa-f]+);)[A-Za-z]+;", " ", cleaned)
        return ET.fromstring(cleaned)


def osis_to_anchors(canon: Canon, raw: str) -> list[AnchorRef]:
    """Parse an osisRef attribute into canon-frame anchors.

    Handles 'Bible:3John.1.9', 'Bible.vul:Sir.3.22', ranges
    'Bible:1Pet.5.1-1Pet.5.5', chapter-only 'Bible:Gen.37', and comma lists.
    """
    out: list[AnchorRef] = []
    # Some volumes pack several refs in one attribute, space-separated, e.g.
    # 'Bible:1Cor.10.26 Bible:1Cor.10.28'; each chunk may also be comma-separated.
    for chunk in raw.strip().split():
        r = re.sub(r"^Bible(?:\.vul|\.lxx)?\s*:\s*", "", chunk)
        for piece in r.split(","):
            piece = piece.split("-")[0].strip()
            m = OSIS_RE.match(piece)
            if not m:
                continue
            book, ch, v = m.group(1), m.group(2), m.group(3) or "1"
            if book == "Sus":  # Susanna = Daniel 13 in the Vulgate/canon frame
                book, ch = "Dan", "13"
            ref = canon.parse_ref(f"{book}.{ch}:{v}")
            if ref:
                out.append(ref)
    return out


def text_of(el: ET.Element) -> str:
    """Extract readable text: skip apparatus (notes, page breaks, indices), keep
    paragraphs/headings/lines as line breaks, collapse whitespace."""
    parts: list[str] = []

    def walk(e: ET.Element) -> None:
        if e.tag in SKIP_TAGS:
            return
        if e.text:
            parts.append(e.text)
        for c in e:
            walk(c)
            if c.tail:
                parts.append(c.tail)
        if e.tag in BLOCK_TAGS:
            parts.append("\n")

    walk(el)
    txt = "".join(parts).replace("\u00a0", " ")
    txt = re.sub(r"[ \t]+", " ", txt)
    txt = re.sub(r"\n\s*\n+", "\n", txt)
    return txt.strip()


def leaf_sections(body: ET.Element):
    """Yield (leaf_div, group_title) in document order.

    A leaf section is a div* element with no div children. group_title is the
    title of the outermost enclosing div (e.g. a work inside an ANF volume, or
    a Part of the Summa).
    """
    def rec(el: ET.Element, group_title: str | None):
        for c in el:
            if DIV_RE.match(c.tag or ""):
                gt = group_title if group_title is not None else ((c.get("title") or "").strip() or None)
                if any(DIV_RE.match(g.tag or "") for g in c):
                    yield from rec(c, gt)
                else:
                    yield c, gt or ""
            elif c.tag in SKIP_TAGS:
                continue
            else:
                yield from rec(c, group_title)

    yield from rec(body, None)


def section_label(leaf: ET.Element, n: int) -> str:
    title = (leaf.get("title") or "").strip()
    if title:
        return title[:200]
    for tag in HEADING_TAGS:
        el = next(leaf.iter(tag), None)
        if el is not None:
            txt = re.sub(r"\s+", " ", "".join(el.itertext())).strip()
            if txt:
                return txt[:200]
    return f"Section {n}"


def run_source(src: dict, canon: Canon) -> dict:
    sid = src["id"]
    path, digest = fetch(src["url"], sid, suffix=".xml")
    root = parse_xml(path.read_text(encoding="utf-8"))
    body = root.find("ThML.body")
    if body is None:
        body = root

    head_title = next(
        ((t.text or "").strip() for t in root.iter("DC.Title") if (t.text or "").strip()),
        None,
    )
    work = {
        "id": src["work_id"],
        "short": src.get("short", sid),
        "title": head_title or src.get("title", sid),
        "author": src.get("author", ""),
        "era": src.get("era", ""),
        "lang": "en",
        "license": src.get("license", "public domain"),
    }

    fragments: list[dict] = []
    edges: list[EdgeRecord] = []
    unresolved: list[str] = []
    total_scriprefs = 0

    for leaf, group in leaf_sections(body):
        text = text_of(leaf)
        if len(text) < 20:
            continue
        n = len(fragments) + 1
        fid = f"{sid}.{n:04d}"
        fragments.append({
            "id": fid,
            "work": work["id"],
            "label": section_label(leaf, n),
            "group": group or work["short"],
            "order": n,
            "text": text,
        })
        targets: dict[str, str] = {}
        for ref_el in leaf.iter("scripRef"):
            total_scriprefs += 1
            raw = ref_el.get("osisRef") or ""
            anchors = osis_to_anchors(canon, raw)
            if not anchors:
                unresolved.append(raw or "(empty)")
                continue
            for a in anchors:
                targets.setdefault(a.id, raw)
        for dst, raw in targets.items():
            edges.append(EdgeRecord(
                src=fid, dst=dst, type="WORK_QUOTES",
                provenance=Provenance(sid, "curated", 0.9, raw),
            ))

    nw = write_jsonl([work], NORMALIZED_DIR / f"{sid}.works.jsonl")
    nf = write_jsonl(fragments, NORMALIZED_DIR / f"{sid}.fragments.jsonl")
    ne = write_jsonl(edges, NORMALIZED_DIR / f"{sid}.edges.jsonl")
    report = {
        "source": sid, "url": src["url"], "sha256": digest,
        "work": work["id"], "title": work["title"],
        "works": nw, "fragments": nf, "edges": ne,
        "scriprefs": total_scriprefs,
        "unresolved_refs": len(unresolved),
        "unresolved_sample": unresolved[:5],
    }
    (NORMALIZED_DIR / f"{sid}.report.json").write_text(json.dumps(report, indent=2))
    return report


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description="Ingest CCEL ThML volumes")
    ap.add_argument("--source", action="append", default=None, help="source id (repeatable); default: all")
    args = ap.parse_args(argv)
    canon = Canon()
    sources = load_sources()
    by_id = {s["id"]: s for s in sources}
    wanted = args.source or [s["id"] for s in sources]
    for sid in wanted:
        if sid not in by_id:
            raise SystemExit(f"unknown source id: {sid}")
        rep = run_source(by_id[sid], canon)
        print(json.dumps({k: rep[k] for k in ("source", "fragments", "edges", "unresolved_refs")}))


if __name__ == "__main__":
    main()

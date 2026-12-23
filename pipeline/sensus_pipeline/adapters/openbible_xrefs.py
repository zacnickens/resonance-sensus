"""OpenBible.info cross-references → CROSS_REFERENCES edges on the canon frame.

Source: https://a.openbible.info/data/cross-references.zip  (CC BY 4.0)
Derived from the public-domain Treasury of Scripture Knowledge plus crowd votes.
Format (cross_references.txt, TSV):  From Verse <TAB> To Verse <TAB> # Votes
Refs are OSIS dot form (Gen.1.1), Protestant/MT enumeration — Psalms rows pass
through the versification layer; unmapped rows are counted, never dropped silently.

Run:  python -m sensus_pipeline.adapters.openbible_xrefs
"""
from __future__ import annotations

import io
import json
import math
import zipfile

from ..models import (AnchorRef, Canon, EdgeRecord, Provenance, Versification,
                      NORMALIZED_DIR, write_jsonl)
from .base import fetch

URL = "https://a.openbible.info/data/cross-references.zip"
SOURCE_ID = "openbible-xrefs"
MAX_RANGE_EXPANSION = 30  # verses; longer ranges link the start anchor with range_end evidence


def parse_endpoint(canon: Canon, field: str) -> tuple[list[AnchorRef], str] | None:
    """Parse one endpoint: 'Prov.8.22', 'Prov.8.22-Prov.8.30', or 'Prov.8.22-30'.

    Same-chapter ranges up to MAX_RANGE_EXPANSION expand per verse. Cross-chapter
    or long ranges resolve to the start anchor with range_end in the evidence.
    Returns (anchors, evidence_suffix) or None when unparseable.
    """
    field = field.strip()
    if "-" not in field:
        ref = canon.parse_ref(field)
        return ([ref], "") if ref else None

    left, right = field.split("-", 1)
    start = canon.parse_ref(left)
    if start is None:
        return None
    # right may omit book ('8.30') or book+chapter ('30')
    right = right.strip()
    if "." not in right:
        right_full = f"{start.book}.{start.chapter}.{right}"
    elif right.split(".")[0] in canon.books:
        right_full = right
    else:
        right_full = f"{start.book}.{right}"
    end = canon.parse_ref(right_full)
    if end is None:
        return None

    if start.book == end.book and start.chapter == end.chapter and 0 < end.verse - start.verse + 1 <= MAX_RANGE_EXPANSION:
        return ([AnchorRef(start.book, start.chapter, v)
                 for v in range(start.verse, end.verse + 1)], "")
    return ([start], f" range_end={end.id}")


def apply_v11n(v11n: Versification, anchors: list[AnchorRef]) -> tuple[list[AnchorRef], int]:
    """Map MT-enumerated anchors into the canon frame. Returns (anchors, mapped_count)."""
    out, mapped = [], 0
    for a in anchors:
        m, mark = v11n.mt_to_canon(a)
        if mark == "v11n:mt":
            mapped += 1
        out.append(m)
    return out, mapped


def vote_confidence(votes: int) -> float:
    """Crowd votes → confidence. Negative votes signal contested links (kept, low
    confidence — the explorer filters on this). Tuning knob, documented in ADR."""
    if votes < 0:
        return 0.2
    return round(0.5 + 0.5 * math.tanh(votes / 20.0), 4)


def main() -> None:
    canon = Canon()
    v11n = Versification()
    archive, digest = fetch(URL, SOURCE_ID)
    edges: list[EdgeRecord] = []
    unmapped: list[str] = []
    v11n_mapped_rows = 0

    with zipfile.ZipFile(archive) as zf:
        name = next(n for n in zf.namelist() if n.endswith(".txt"))
        text = zf.read(name).decode("utf-8")

    ranges_expanded = 0
    for line in io.StringIO(text):
        line = line.rstrip("\n")
        if not line or line.startswith("From Verse"):
            continue
        parts = line.split("\t")
        if len(parts) < 3:
            continue
        srcs = parse_endpoint(canon, parts[0])
        dsts = parse_endpoint(canon, parts[1])
        votes = int(parts[2])
        if srcs is None or dsts is None:
            unmapped.append(line)
            continue
        anchors_s, ev_s = srcs
        anchors_d, ev_d = dsts
        if len(anchors_s) > 1 and len(anchors_d) > 1:
            # both sides ranges: link starts only, avoid cartesian explosion
            anchors_s, anchors_d = anchors_s[:1], anchors_d[:1]
            ev_s += " both_ranges_linked_at_start"
        if len(anchors_s) > 1 or len(anchors_d) > 1:
            ranges_expanded += 1
        anchors_s, ms = apply_v11n(v11n, anchors_s)
        anchors_d, md = apply_v11n(v11n, anchors_d)
        if ms or md:
            v11n_mapped_rows += 1
            if ms:
                ev_s = (ev_s + " v11n:mt").strip()
            if md:
                ev_d = (ev_d + " v11n:mt").strip()
        for a in anchors_s:
            for b in anchors_d:
                edges.append(EdgeRecord(
                    src=a.id, dst=b.id, type="CROSS_REFERENCES",
                    provenance=Provenance(
                        source=SOURCE_ID, method="curated",
                        confidence=vote_confidence(votes),
                        evidence=f"votes={votes}{ev_s}{ev_d}".strip()),
                ))

    out = NORMALIZED_DIR / f"{SOURCE_ID}.edges.jsonl"
    n = write_jsonl(edges, out)
    report = {
        "source": SOURCE_ID, "url": URL, "sha256": digest,
        "edges_written": n, "unmapped_rows": len(unmapped),
        "v11n_mapped_rows": v11n_mapped_rows,
        "note": "MT enumeration mapped to canon frame via versification layer "
                "(mt_vulg_psalms.json; Joel verified identical). Verse-level psalm "
                "title offsets not modeled — mapped edges carry v11n:mt evidence.",
    }
    (NORMALIZED_DIR / f"{SOURCE_ID}.report.json").write_text(json.dumps(report, indent=2))
    if unmapped:
        (NORMALIZED_DIR / f"{SOURCE_ID}.unmapped.txt").write_text("\n".join(unmapped) + "\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()

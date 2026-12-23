"""Fetch into the content-addressed raw store. Stdlib only."""
from __future__ import annotations

import hashlib
import urllib.request
from pathlib import Path

from ..models import RAW_DIR

UA = "sensus-pipeline/0.1 (local corpus build; manifest-driven)"


def fetch(url: str, source_id: str, suffix: str | None = None) -> tuple[Path, str]:
    """Download url into corpus/raw/<source_id>/<sha256>.<suffix>.

    Idempotent: an existing content-addressed file is reused. Returns (path, sha256).
    """
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=180) as resp:
        blob = resp.read()
    digest = hashlib.sha256(blob).hexdigest()
    ext = suffix or Path(url.split("?")[0]).suffix or ".bin"
    dest = RAW_DIR / source_id / f"{digest}{ext}"
    dest.parent.mkdir(parents=True, exist_ok=True)
    if not dest.exists():
        dest.write_bytes(blob)
    return dest, digest

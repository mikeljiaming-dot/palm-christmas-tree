#!/usr/bin/env python3
"""Fetch and verify self-hosted Three.js, MediaPipe Tasks Vision, and Hand Landmarker model."""

from __future__ import annotations

import io
import json
import os
import shutil
import ssl
import sys
import tarfile
import urllib.request
from pathlib import Path

try:
    import certifi
    SSL_CTX = ssl.create_default_context(cafile=certifi.where())
except ImportError:
    SSL_CTX = ssl.create_default_context()

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
THREE_DIR = WEB / "vendor" / "three"
MP_DIR = WEB / "vendor" / "mediapipe"
MP_WASM_DIR = MP_DIR / "wasm"
MODEL_DIR = WEB / "vendor" / "models"

THREE_VERSION = os.environ.get("THREE_VERSION", "0.172.0")
MP_VERSION = os.environ.get("MP_VERSION", "latest")
MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/hand_landmarker/"
    "hand_landmarker/float16/latest/hand_landmarker.task"
)

USER_AGENT = "palm-christmas-tree-vendor-fetch/1.0"


def http_get(url: str, timeout: int = 120) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout, context=SSL_CTX) as resp:
        data = resp.read()
    return data


def resolve_npm_tarball(pkg: str, version: str) -> tuple[str, str]:
    meta_url = f"https://registry.npmjs.org/{pkg}/{version}"
    meta = json.loads(http_get(meta_url, timeout=30).decode("utf-8"))
    return meta["version"], meta["dist"]["tarball"]


def extract_matching(tgz_bytes: bytes, matcher) -> list[tuple[Path, int]]:
    written: list[tuple[Path, int]] = []
    with tarfile.open(fileobj=io.BytesIO(tgz_bytes), mode="r:gz") as tf:
        for member in tf.getmembers():
            if not member.isfile():
                continue
            target = matcher(member.name)
            if target is None:
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            src = tf.extractfile(member)
            if src is None:
                continue
            data = src.read()
            target.write_bytes(data)
            written.append((target, len(data)))
    return written


def check_not_html(path: Path) -> None:
    head = path.read_bytes()[:128].lstrip().lower()
    if head.startswith(b"<!doctype html") or head.startswith(b"<html"):
        raise RuntimeError(f"Downloaded HTML error page instead of asset: {path}")


def main() -> int:
    THREE_DIR.mkdir(parents=True, exist_ok=True)
    MP_WASM_DIR.mkdir(parents=True, exist_ok=True)
    MODEL_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Three.js build modules
    three_ver, three_tar = resolve_npm_tarball("three", THREE_VERSION)
    print(f"[three] downloading {three_ver} from {three_tar}")
    three_tgz = http_get(three_tar)

    def match_three(name: str) -> Path | None:
        prefix = "package/build/"
        if not name.startswith(prefix):
            return None
        rel = name[len(prefix) :]
        if rel.endswith(".js") and "/" not in rel:
            return THREE_DIR / rel
        return None

    three_files = extract_matching(three_tgz, match_three)
    if not three_files:
        raise RuntimeError("No Three.js build JS files extracted")
    for p, sz in three_files:
        check_not_html(p)
        print(f"  -> {p.relative_to(ROOT)} ({sz:,} bytes)")

    # 2. MediaPipe tasks-vision bundle + wasm files
    mp_ver, mp_tar = resolve_npm_tarball("@mediapipe/tasks-vision", MP_VERSION)
    print(f"[@mediapipe/tasks-vision] downloading {mp_ver} from {mp_tar}")
    mp_tgz = http_get(mp_tar)

    # Clean old wasm folder to avoid stale artifacts on re-fetch
    if MP_WASM_DIR.exists():
        shutil.rmtree(MP_WASM_DIR)
    MP_WASM_DIR.mkdir(parents=True, exist_ok=True)

    def match_mp(name: str) -> Path | None:
        if name == "package/vision_bundle.mjs":
            return MP_DIR / "vision_bundle.mjs"
        if name == "package/vision_bundle.mjs.map":
            return MP_DIR / "vision_bundle.mjs.map"
        if name.startswith("package/wasm/"):
            rel = name[len("package/wasm/") :]
            if rel and "/" not in rel:
                return MP_WASM_DIR / rel
        return None

    mp_files = extract_matching(mp_tgz, match_mp)
    if not mp_files:
        raise RuntimeError("No MediaPipe tasks-vision files extracted")
    for p, sz in mp_files:
        check_not_html(p)
        if p.suffix == ".wasm":
            magic = p.read_bytes()[:4]
            if magic != b"\x00asm":
                raise RuntimeError(f"Invalid WASM magic bytes in {p}: {magic!r}")
        print(f"  -> {p.relative_to(ROOT)} ({sz:,} bytes)")

    # 3. Hand Landmarker task model
    model_path = MODEL_DIR / "hand_landmarker.task"
    print(f"[model] downloading from {MODEL_URL}")
    model_bytes = http_get(MODEL_URL)
    if len(model_bytes) < 1_000_000:
        raise RuntimeError(f"Model file unexpectedly small: {len(model_bytes)} bytes")
    model_path.write_bytes(model_bytes)
    check_not_html(model_path)
    print(f"  -> {model_path.relative_to(ROOT)} ({len(model_bytes):,} bytes)")

    # Record versions manifest for reproducibility
    manifest = {
        "three": three_ver,
        "mediapipe_tasks_vision": mp_ver,
        "hand_landmarker_model_url": MODEL_URL,
        "hand_landmarker_model_bytes": len(model_bytes),
    }
    manifest_path = WEB / "vendor" / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"[done] wrote {manifest_path.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        raise SystemExit(1)

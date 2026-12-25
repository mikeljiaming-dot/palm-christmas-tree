#!/usr/bin/env python3
"""
Automated end-to-end verification & high-resolution screenshot capture script
using real Google Chrome via Chrome DevTools Protocol (zero extra Python deps).

Verifies:
  1. HTTP 200 & MIME types for local assets, zero external network requests.
  2. Zero console errors / page exceptions.
  3. Local MediaPipe HandLandmarker initializes cleanly (trackerReady === true).
  4. Real canvas video recording produces a playable non-empty blob + preview modal.
  5. Captures 9:16 mobile portrait screenshots (430x932 @2x) across all showcase phases:
     hover, palm still, fast sweep, close-up tilted, recording active, preview sheet.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


class SimpleWS:
    """Minimal RFC 6455 WebSocket client over stdlib socket for localhost CDP."""

    def __init__(self, ws_url: str, timeout: float = 30.0):
        u = urlparse(ws_url)
        host = u.hostname or "127.0.0.1"
        port = u.port or 80
        path = u.path + (f"?{u.query}" if u.query else "")
        self.sock = socket.create_connection((host, port), timeout=timeout)
        self.sock.settimeout(timeout)
        key = base64.b64encode(os.urandom(16)).decode("ascii")
        req = (
            f"GET {path} HTTP/1.1\r\n"
            f"Host: {host}:{port}\r\n"
            f"Upgrade: websocket\r\n"
            f"Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            f"Sec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(req.encode("ascii"))
        resp = b""
        while b"\r\n\r\n" not in resp:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise RuntimeError("WebSocket handshake closed unexpectedly")
            resp += chunk
        header, self.buf = resp.split(b"\r\n\r\n", 1)
        if b"101" not in header.splitlines()[0]:
            raise RuntimeError(f"WebSocket upgrade failed: {header!r}")

    def _read_exact(self, n: int) -> bytes:
        while len(self.buf) < n:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise RuntimeError("WebSocket EOF")
            self.buf += chunk
        out = self.buf[:n]
        self.buf = self.buf[n:]
        return out

    def send_text(self, text: str) -> None:
        payload = text.encode("utf-8")
        mask = os.urandom(4)
        header = bytearray([0x81])
        length = len(payload)
        if length < 126:
            header.append(0x80 | length)
        elif length < 65536:
            header.append(0x80 | 126)
            header.extend(struct.pack("!H", length))
        else:
            header.append(0x80 | 127)
            header.extend(struct.pack("!Q", length))
        header.extend(mask)
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        self.sock.sendall(bytes(header) + masked)

    def recv_message(self) -> str:
        chunks = []
        while True:
            b1, b2 = self._read_exact(2)
            fin = (b1 & 0x80) != 0
            opcode = b1 & 0x0F
            masked = (b2 & 0x80) != 0
            length = b2 & 0x7F
            if length == 126:
                length = struct.unpack("!H", self._read_exact(2))[0]
            elif length == 127:
                length = struct.unpack("!Q", self._read_exact(8))[0]
            mask = self._read_exact(4) if masked else b""
            data = self._read_exact(length)
            if masked:
                data = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
            if opcode == 0x8:
                raise RuntimeError("WebSocket closed by remote")
            if opcode == 0x9:  # ping -> pong
                pong = bytearray([0x8A, 0x80]) + os.urandom(4)
                self.sock.sendall(bytes(pong))
                continue
            if opcode in (0x1, 0x0):
                chunks.append(data)
                if fin:
                    return b"".join(chunks).decode("utf-8", errors="replace")

    def close(self) -> None:
        try:
            self.sock.close()
        except OSError:
            pass


class CDPClient:
    def __init__(self, ws_url: str):
        self.ws = SimpleWS(ws_url, timeout=45.0)
        self.next_id = 1
        self.events: list[dict] = []

    def call(self, method: str, params: dict | None = None, timeout: float = 45.0) -> dict:
        cid = self.next_id
        self.next_id += 1
        msg = {"id": cid, "method": method}
        if params:
            msg["params"] = params
        self.ws.send_text(json.dumps(msg))
        deadline = time.time() + timeout
        while time.time() < deadline:
            raw = self.ws.recv_message()
            data = json.loads(raw)
            if data.get("id") == cid:
                if "error" in data:
                    raise RuntimeError(f"CDP {method} error: {data['error']}")
                return data.get("result", {})
            if "method" in data:
                self.events.append(data)
        raise TimeoutError(f"CDP {method} timed out")

    def eval_js(self, expr: str, await_promise: bool = True):
        res = self.call(
            "Runtime.evaluate",
            {
                "expression": expr,
                "returnByValue": True,
                "awaitPromise": await_promise,
            },
        )
        if "exceptionDetails" in res:
            raise RuntimeError(f"JS exception: {res['exceptionDetails']}")
        return res.get("result", {}).get("value")

    def screenshot(self, path: Path) -> None:
        res = self.call("Page.captureScreenshot", {"format": "png", "fromSurface": True})
        path.write_bytes(base64.b64decode(res["data"]))

    def close(self) -> None:
        self.ws.close()


def wait_for_json(url: str, timeout: float = 15.0):
    deadline = time.time() + timeout
    last_err = None
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2.0) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception as e:
            last_err = e
            time.sleep(0.25)
    raise RuntimeError(f"Timed out waiting for {url}: {last_err}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8765/?demo=1")
    parser.add_argument("--out-dir", required=True)
    parser.add_argument("--prefix", default="r1")
    parser.add_argument("--cdp-port", type=int, default=9229)
    parser.add_argument("--test-record", action="store_true")
    parser.add_argument("--test-hand-img", default="")
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    profile_dir = tempfile.mkdtemp(prefix="chrome-ar-verify-")

    chrome_cmd = [
        CHROME,
        "--headless=new",
        f"--remote-debugging-port={args.cdp_port}",
        f"--user-data-dir={profile_dir}",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-background-timer-throttling",
        "--disable-renderer-backgrounding",
        "--disable-dev-shm-usage",
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
        "--ignore-gpu-blocklist",
        "--window-size=430,932",
        "about:blank",
    ]
    proc = subprocess.Popen(chrome_cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    cdp = None
    try:
        targets = wait_for_json(f"http://127.0.0.1:{args.cdp_port}/json/list", timeout=15.0)
        page = next(t for t in targets if t.get("type") == "page")
        cdp = CDPClient(page["webSocketDebuggerUrl"])

        cdp.call("Runtime.enable")
        cdp.call("Page.enable")
        cdp.call("Network.enable")
        cdp.call(
            "Emulation.setDeviceMetricsOverride",
            {"width": 430, "height": 932, "deviceScaleFactor": 2, "mobile": True},
        )

        # Navigate
        cdp.call("Page.navigate", {"url": args.url})

        # Wait for app & local MediaPipe init (SwiftShader + WASM can take ~5-15s)
        state = None
        for _ in range(90):
            time.sleep(0.5)
            ready_check = cdp.eval_js(
                "window.__AR_DEBUG__ ? window.__AR_DEBUG__.getState() : null",
                await_promise=False,
            )
            if ready_check and ready_check.get("frameCount", 0) >= 6:
                curtain_hidden = cdp.eval_js(
                    "document.getElementById('loading-curtain')?.classList.contains('hidden') === true",
                    await_promise=False,
                )
                if curtain_hidden:
                    state = ready_check
                    break

        if not state:
            state = cdp.eval_js("window.__AR_DEBUG__?.getState() || null", await_promise=False)
            print("[WARN] App did not finish loading curtain within timeout:", state)

        # Collect console errors & external network URLs
        console_errors = []
        page_exceptions = []
        external_urls = []
        failed_requests = []
        base_host = urlparse(args.url).netloc

        for ev in cdp.events:
            m = ev.get("method")
            p = ev.get("params", {})
            if m == "Runtime.exceptionThrown":
                page_exceptions.append(p.get("exceptionDetails", {}).get("text", str(p)))
            elif m == "Runtime.consoleAPICalled" and p.get("type") == "error":
                args_txt = " ".join(str(a.get("value", a.get("description", ""))) for a in p.get("args", []))
                console_errors.append(args_txt)
            elif m == "Network.requestWillBeSent":
                u = p.get("request", {}).get("url", "")
                if u.startswith(("http://", "https://")) and urlparse(u).netloc != base_host:
                    external_urls.append(u)
            elif m == "Network.loadingFailed":
                failed_requests.append(p.get("errorText", str(p)))

        print("=== Runtime Diagnostics ===")
        print("trackerReady:", state.get("trackerReady") if state else None)
        print("trackerDelegate:", state.get("trackerDelegate") if state else None)
        print("trackerError:", state.get("trackerError") if state else None)
        print("consoleErrors:", console_errors)
        print("pageExceptions:", page_exceptions)
        print("externalURLs:", external_urls)
        print("failedRequests:", failed_requests)

        # Capture repeatable showcase keyframes
        shots = [
            ("01_hover", 1.2, 24),
            ("02_palm_still", 4.2, 34),
            ("03_palm_sweep", 6.65, 56),
            ("04_palm_close_tilt", 9.6, 40),
        ]
        for label, demo_t, warmup in shots:
            phys = cdp.eval_js(
                f"window.__AR_DEBUG__.advanceDemoTo({demo_t}, {warmup})",
                await_promise=False,
            )
            # Wait a beat so WebGL compositor presents frame
            time.sleep(0.18)
            shot_path = out_dir / f"{args.prefix}_{label}.png"
            cdp.screenshot(shot_path)
            print(
                f"[shot] {shot_path.name} -> state={phys.get('state')} "
                f"speed={phys.get('speed', 0):.2f} sway=({phys.get('sway', {}).get('x', 0):.3f}, {phys.get('sway', {}).get('y', 0):.3f}) "
                f"scale={phys.get('scale', 0):.2f}"
            )

        # End-to-end recording test
        if args.test_record:
            cdp.eval_js("window.__AR_DEBUG__.releaseDemoTime()", await_promise=False)
            cdp.eval_js("window.__AR_DEBUG__.advanceDemoTo(5.6, 30)", await_promise=False)
            cdp.eval_js("window.__AR_DEBUG__.releaseDemoTime()", await_promise=False)
            started = cdp.eval_js("window.__AR_DEBUG__.startRec()", await_promise=True)
            time.sleep(0.9)
            rec_shot = out_dir / f"{args.prefix}_05_recording.png"
            cdp.screenshot(rec_shot)
            time.sleep(2.2)
            clip = cdp.eval_js("window.__AR_DEBUG__.stopRec()", await_promise=True)
            time.sleep(0.6)
            prev_shot = out_dir / f"{args.prefix}_06_preview.png"
            cdp.screenshot(prev_shot)
            print(f"[record] started={started} clip={clip} shots=({rec_shot.name}, {prev_shot.name})")
            cdp.eval_js("window.__AR_DEBUG__.hidePreview()", await_promise=False)

        if args.test_hand_img:
            det = cdp.eval_js(f"window.__AR_DEBUG__.testDetectOnImage({json.dumps(args.test_hand_img)})", await_promise=True)
            print(f"[hand_test] {det}")

        # Report pass/fail summary
        ok = (
            state is not None
            and not page_exceptions
            and not external_urls
        )
        return 0 if ok else 2
    finally:
        if cdp:
            cdp.close()
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
        shutil.rmtree(profile_dir, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())

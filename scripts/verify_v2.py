#!/usr/bin/env python3
"""
Automated V2 verification & high-res keyframe capture across every V2 feature:
  01_santa_intro     : AR Santa & Reindeer sleigh hovering over live view (NO tree)
  02_empty_ar        : Clean post-intro empty view (NO tree)
  03_fist_core       : Clenched fist holding glowing dual-ring star-core
  04_growing_mid     : Half-open hand mid-growth unfurling out of palm
  05_full_luxury_tree: Wide-open hand, grand Warm Gold tree (ribbon, icicles, 3D star)
  06_frost_flick     : Frost Aurora theme + brisk wrist-flick starfall/blizzard sweep
  07_rose_cameo      : Rose Quartz theme + live Santa flyby cameo above palm tree
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.parse import urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent))
import verify_demo as vd


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8765/?demo=1")
    parser.add_argument("--out-dir", required=True)
    parser.add_argument("--prefix", default="v2_r1")
    parser.add_argument("--port", type=int, default=9261)
    parser.add_argument("--test-record", action="store_true")
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    profile_dir = tempfile.mkdtemp(prefix="chrome-v2-")

    proc = subprocess.Popen(
        [
            vd.CHROME,
            "--headless=new",
            f"--remote-debugging-port={args.port}",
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
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    cdp = None
    try:
        targets = vd.wait_for_json(f"http://127.0.0.1:{args.port}/json/list", timeout=15.0)
        page = next(t for t in targets if t.get("type") == "page")
        cdp = vd.CDPClient(page["webSocketDebuggerUrl"])
        cdp.call("Runtime.enable")
        cdp.call("Page.enable")
        cdp.call("Network.enable")
        cdp.call("Emulation.setDeviceMetricsOverride", {"width": 430, "height": 932, "deviceScaleFactor": 2, "mobile": True})
        cdp.call("Page.navigate", {"url": args.url})

        state = None
        for _ in range(90):
            time.sleep(0.5)
            st = cdp.eval_js("window.__AR_DEBUG__ ? window.__AR_DEBUG__.getState() : null", await_promise=False)
            if st and st.get("frameCount", 0) >= 6:
                hidden = cdp.eval_js("document.getElementById('loading-curtain')?.classList.contains('hidden') === true", await_promise=False)
                if hidden:
                    state = st
                    break

        console_errors, page_exceptions, external_urls = [], [], []
        base_host = urlparse(args.url).netloc
        for ev in cdp.events:
            m, p = ev.get("method"), ev.get("params", {})
            if m == "Runtime.exceptionThrown":
                page_exceptions.append(p.get("exceptionDetails", {}).get("text", str(p)))
            elif m == "Runtime.consoleAPICalled" and p.get("type") == "error":
                console_errors.append(" ".join(str(a.get("value", a.get("description", ""))) for a in p.get("args", [])))
            elif m == "Network.requestWillBeSent":
                u = p.get("request", {}).get("url", "")
                if u.startswith(("http://", "https://")) and urlparse(u).netloc != base_host:
                    external_urls.append(u)

        print("=== V2 Runtime Diagnostics ===")
        print("trackerReady:", state.get("trackerReady") if state else None)
        print("trackerDelegate:", state.get("trackerDelegate") if state else None)
        print("consoleErrors:", console_errors)
        print("pageExceptions:", page_exceptions)
        print("externalURLs:", external_urls)

        def snap(name):
            time.sleep(0.18)
            p = out_dir / f"{args.prefix}_{name}.png"
            cdp.screenshot(p)
            return p.name

        # 1. AR Santa & Reindeer Intro (hovering over live scene, NO tree!)
        cdp.eval_js("window.__AR_DEBUG__.showSantaHover()", False)
        p1 = cdp.eval_js("window.__AR_DEBUG__.getState().phys", False)
        print("[shot]", snap("01_santa_intro"), "presence=", round(p1["presence"], 2), "growth=", round(p1["growth"], 2))

        # 2. Empty AR scene after dismissing Santa (t=0.8 -> NO hand, NO tree!)
        cdp.eval_js("window.__AR_DEBUG__.setTheme(0)", False)
        p2 = cdp.eval_js("window.__AR_DEBUG__.advanceDemoTo(0.8, 20)", False)
        print("[shot]", snap("02_empty_ar"), "state=", p2["state"], "presence=", round(p2["presence"], 2))

        # 3. Clenched fist -> glowing rotating golden star-core! (t=2.8)
        p3 = cdp.eval_js("window.__AR_DEBUG__.advanceDemoTo(2.8, 32)", False)
        print("[shot]", snap("03_fist_core"), "state=", p3["state"], "open=", round(p3["openness"], 2), "core=", round(p3["coreEnergy"], 2), "growth=", round(p3["growth"], 2))

        # 4. Half-open hand -> tree mid-growth unfurling out of palm! (t=4.45)
        p4 = cdp.eval_js("window.__AR_DEBUG__.advanceDemoTo(4.45, 58)", False)
        print("[shot]", snap("04_growing_mid"), "state=", p4["state"], "open=", round(p4["openness"], 2), "growth=", round(p4["growth"], 2), "gScale=", round(p4["gestureScale"], 2))

        # 5. Wide-open hand -> grand full luxury Warm Gold tree! (t=6.95)
        p5 = cdp.eval_js("window.__AR_DEBUG__.advanceDemoTo(6.95, 76)", False)
        print("[shot]", snap("05_full_luxury_tree"), "state=", p5["state"], "open=", round(p5["openness"], 2), "growth=", round(p5["growth"], 2), "gScale=", round(p5["gestureScale"], 2))

        # 6. Frost Aurora theme + wrist-flick sweep! (t=10.65)
        cdp.eval_js("window.__AR_DEBUG__.setTheme(1)", False)
        p6 = cdp.eval_js("window.__AR_DEBUG__.advanceDemoTo(10.65, 86)", False)
        print("[shot]", snap("06_frost_flick"), "state=", p6["state"], "speed=", round(p6["speed"], 2), "sway=", round(p6["sway"]["x"], 3))

        # 7. Rose Quartz theme + live Santa cameo flying dead-center above palm tree!
        cdp.eval_js("window.__AR_DEBUG__.setTheme(2)", False)
        cdp.eval_js("window.__AR_DEBUG__.advanceDemoTo(6.95, 65)", False)
        cdp.eval_js("window.__AR_DEBUG__.releaseDemoTime()", False)
        cdp.eval_js("window.__AR_DEBUG__.setSantaCameoProgress(0.49)", False)
        print("[shot]", snap("07_rose_cameo"), "santaState=", cdp.eval_js("window.__AR_DEBUG__.getState().santaState", False))

        if args.test_record:
            cdp.eval_js("window.__AR_DEBUG__.setTheme(0)", False)
            cdp.eval_js("window.__AR_DEBUG__.advanceDemoTo(6.8, 40)", False)
            cdp.eval_js("window.__AR_DEBUG__.releaseDemoTime()", False)
            started = cdp.eval_js("window.__AR_DEBUG__.startRec()", True)
            time.sleep(3.5)
            clip = cdp.eval_js("window.__AR_DEBUG__.stopRec()", True)
            print("[record]", started, clip)
            assert clip and clip.get("size", 0) > 20_000, f"Recording empty or too small: {clip}"

        ok = state is not None and not page_exceptions and not external_urls and not console_errors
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

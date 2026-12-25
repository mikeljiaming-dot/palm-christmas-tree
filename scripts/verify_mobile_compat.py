#!/usr/bin/env python3
"""
Automated Android (WeChat/Chrome) + iPhone (iOS Safari) compatibility verification.
Reuses SimpleWS/CDPClient from verify_demo.py.
"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import verify_demo as vd

OUT_DIR = Path(__file__).resolve().parent.parent / "tmp_verify"


def run_browser_session(cdp_port: int, url: str, width: int, height: int, dpr: int, ua: str | None = None):
    profile_dir = tempfile.mkdtemp(prefix="chrome-compat-")
    cmd = [
        vd.CHROME,
        "--headless=new",
        f"--remote-debugging-port={cdp_port}",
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
        f"--window-size={width},{height}",
        "about:blank",
    ]
    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    cdp = None
    try:
        targets = vd.wait_for_json(f"http://127.0.0.1:{cdp_port}/json/list", timeout=15.0)
        page = next(t for t in targets if t.get("type") == "page")
        cdp = vd.CDPClient(page["webSocketDebuggerUrl"])
        cdp.call("Runtime.enable")
        cdp.call("Page.enable")
        if ua:
            cdp.call("Emulation.setUserAgentOverride", {"userAgent": ua, "platform": "iPhone"})
        cdp.call("Emulation.setDeviceMetricsOverride", {"width": width, "height": height, "deviceScaleFactor": dpr, "mobile": True})
        cdp.call("Page.navigate", {"url": url})
        return proc, profile_dir, cdp
    except Exception:
        if cdp:
            cdp.close()
        proc.terminate()
        shutil.rmtree(profile_dir, ignore_errors=True)
        raise


def wait_ready(cdp):
    for i in range(60):
        time.sleep(0.5)
        st = cdp.eval_js("window.__AR_DEBUG__ ? window.__AR_DEBUG__.getState() : null", await_promise=False)
        if st and st.get("frameCount", 0) >= 6:
            hidden = cdp.eval_js("document.getElementById('loading-curtain')?.classList.contains('hidden') === true", await_promise=False)
            if hidden:
                return st
        if i % 10 == 9:
            href = cdp.eval_js("location.href", await_promise=False)
            errs = [e for e in cdp.events if e.get("method") in ("Runtime.exceptionThrown", "Runtime.consoleAPICalled")]
            print(f"  [wait {i+1}] href={href} readyState={cdp.eval_js('document.readyState', False)} st={st} errs={len(errs)}", flush=True)
            for er in errs[-3:]:
                print("   err:", json.dumps(er, ensure_ascii=False)[:300], flush=True)
    return cdp.eval_js("window.__AR_DEBUG__?.getState() || null", await_promise=False)


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    url = "http://127.0.0.1:8765/?demo=1"

    # ---- Test 1: Android Chrome + Unit/Mock Matrix (Multi-cam + WeChat frozen currentTime) ----
    proc, pdir, cdp = run_browser_session(9241, url, 430, 932, 2)
    try:
        st_android = wait_ready(cdp)
        print("[Android] state:", st_android.get("trackerReady"), st_android.get("trackerDelegate"), st_android.get("trackerError"))
        assert st_android.get("trackerReady") is True
        assert st_android.get("trackerDelegate") == "GPU"

        matrix = cdp.eval_js("""
        (async () => {
          const cm = await import('./src/cameraManager.js');
          const ht = await import('./src/handTracker.js');
          const results = {};

          // 1. Android Xiaomi/OPPO/Samsung multi-camera scoring
          const androidList = [
            { deviceId: 'cam3', label: 'camera2 3, facing back telephoto zoom' },
            { deviceId: 'cam2', label: 'camera2 2, facing back ultra wide' },
            { deviceId: 'cam0', label: 'camera2 0, facing back' },
            { deviceId: 'cam1', label: 'camera2 1, facing front' },
          ];
          const androidRanked = androidList
            .filter(d => d.label.includes('back'))
            .map((d, i) => ({ id: d.deviceId, label: d.label, score: cm.scoreRearDevice(d, i) }))
            .sort((a, b) => b.score - a.score);
          results.androidPick = androidRanked[0].id;
          results.androidRanked = androidRanked;

          // 2. English iPhone Pro multi-camera scoring
          const iosEn = [
            { deviceId: 'uw', label: 'Back Ultra Wide Camera' },
            { deviceId: 'main', label: 'Back Camera' },
            { deviceId: 'tele', label: 'Back Telephoto Camera' },
            { deviceId: 'triple', label: 'Back Triple Camera' },
          ];
          const iosEnRanked = iosEn
            .map((d, i) => ({ id: d.deviceId, label: d.label, score: cm.scoreRearDevice(d, i), nice: cm.formatRearLensName(d.label, i, iosEn.length) }))
            .sort((a, b) => b.score - a.score);
          results.iosEnPick = iosEnRanked[0].id;

          // 3. Chinese iPhone Pro multi-camera scoring
          const iosZh = [
            { deviceId: 'uw', label: '后置超广角相机' },
            { deviceId: 'main', label: '后置相机' },
            { deviceId: 'tele', label: '后置长焦相机' },
            { deviceId: 'triple', label: '后置三摄相机' },
          ];
          const iosZhRanked = iosZh
            .map((d, i) => ({ id: d.deviceId, label: d.label, score: cm.scoreRearDevice(d, i), nice: cm.formatRearLensName(d.label, i, iosZh.length) }))
            .sort((a, b) => b.score - a.score);
          results.iosZhPick = iosZhRanked[0].id;
          results.iosZhNice = iosZhRanked.map(x => x.nice);

          // 4. Mock Android CameraManager: starts zoomed 4.0x on telephoto camera2 3 -> must switch to camera2 0 & reset zoom to 1.0!
          const origDescriptor = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices') || Object.getOwnPropertyDescriptor(Navigator.prototype, 'mediaDevices');
          const setMockMediaDevices = (mock) => {
            Object.defineProperty(navigator, 'mediaDevices', { value: mock, configurable: true, writable: true });
          };
          const fakeDevices = [
            { kind: 'videoinput', deviceId: 'cam3', label: 'camera2 3, facing back telephoto' },
            { kind: 'videoinput', deviceId: 'cam2', label: 'camera2 2, facing back ultra wide' },
            { kind: 'videoinput', deviceId: 'cam0', label: 'camera2 0, facing back' },
          ];
          const makeFakeTrack = (devId, label, hasZoom, startZoom) => {
            let curZoom = startZoom;
            return {
              label,
              readyState: 'live',
              stop() { this.readyState = 'ended'; },
              getSettings: () => ({ deviceId: devId, facingMode: 'environment', zoom: curZoom }),
              getCapabilities: () => hasZoom ? { zoom: { min: 0.6, max: 5.0, step: 0.1 } } : {},
              applyConstraints: async (c) => {
                if (c?.advanced?.[0]?.zoom !== undefined) curZoom = c.advanced[0].zoom;
              },
            };
          };
          const fakeVideo = {
            srcObject: null,
            muted: true,
            playsInline: true,
            readyState: 4,
            videoWidth: 720,
            videoHeight: 1280,
            setAttribute() {},
            addEventListener() {},
            removeEventListener() {},
            play: async () => {},
          };

          setMockMediaDevices({
            enumerateDevices: async () => fakeDevices,
            getUserMedia: async (c) => {
              const ex = c?.video?.deviceId?.exact;
              const picked = ex ? fakeDevices.find(d => d.deviceId === ex) : fakeDevices[0]; // simulate buggy Android picking tele first!
              const tr = makeFakeTrack(picked.deviceId, picked.label, true, 4.0);
              return { getTracks: () => [tr], getVideoTracks: () => [tr] };
            },
          });

          const mgrA = new cm.CameraManager(fakeVideo);
          const metaA1 = await mgrA.startCamera('environment');
          const zoomed = await mgrA.setZoom(2.0);
          const metaA2 = await mgrA.cycleRearLens();
          results.mockAndroid = {
            autoSwitchedTo: metaA1.label,
            resetZoom: metaA1.zoomInfo?.current,
            setZoom2: zoomed,
            cycledTo: metaA2.label,
            lensLabel: metaA2.rearLensLabel,
          };

          // 5. Mock Chinese iPhone Pro (NO capabilities.zoom): picks 后置相机, zoomInfo === null, zero errors!
          const iosDevices = [
            { kind: 'videoinput', deviceId: 'uw', label: '后置超广角相机' },
            { kind: 'videoinput', deviceId: 'main', label: '后置相机' },
            { kind: 'videoinput', deviceId: 'tele', label: '后置长焦相机' },
          ];
          setMockMediaDevices({
            enumerateDevices: async () => iosDevices,
            getUserMedia: async (c) => {
              const ex = c?.video?.deviceId?.exact;
              const picked = ex ? iosDevices.find(d => d.deviceId === ex) : iosDevices[1];
              const tr = makeFakeTrack(picked.deviceId, picked.label, false, undefined);
              return { getTracks: () => [tr], getVideoTracks: () => [tr] };
            },
          });
          const mgrI = new cm.CameraManager(fakeVideo);
          const metaI1 = await mgrI.startCamera('environment');
          const metaI2 = await mgrI.cycleRearLens();
          results.mockIosZh = {
            picked: metaI1.label,
            zoomInfo: metaI1.zoomInfo,
            lensLabel1: metaI1.rearLensLabel,
            lensLabel2: metaI2.rearLensLabel,
          };

          // Restore mediaDevices
          delete navigator.mediaDevices;
          if (origDescriptor) { try { Object.defineProperty(navigator, 'mediaDevices', origDescriptor); } catch {} }

          // 6. Verify HandTracker does NOT stall when video.currentTime stays frozen at 0 (Android WeChat bug)
          let calls = 0;
          const tracker = new ht.HandTracker();
          tracker.ready = true;
          tracker.landmarker = {
            detectForVideo: (el, ts) => {
              calls += 1;
              results.lastDetectElTag = el.tagName;
              results.lastDetectDims = [el.width, el.height];
              return { landmarks: [] };
            },
          };
          const frozenVid = document.createElement('video');
          Object.defineProperty(frozenVid, 'readyState', { value: 4 });
          Object.defineProperty(frozenVid, 'videoWidth', { value: 1080 });
          Object.defineProperty(frozenVid, 'videoHeight', { value: 1920 });
          Object.defineProperty(frozenVid, 'currentTime', { value: 0 });
          tracker.detect(frozenVid, 100);
          tracker.detect(frozenVid, 110); // throttled (<33ms)
          tracker.detect(frozenVid, 140); // MUST fire even though currentTime is still 0!
          tracker.detect(frozenVid, 190); // MUST fire again!
          results.frozenVideoDetectCalls = calls;

          return results;
        })()
        """)
        print("[Matrix]", json.dumps(matrix, ensure_ascii=False, indent=2))
        assert matrix["androidPick"] == "cam0"
        assert matrix["iosEnPick"] == "main"
        assert matrix["iosZhPick"] == "main"
        assert "camera2 0" in matrix["mockAndroid"]["autoSwitchedTo"]
        assert abs(matrix["mockAndroid"]["resetZoom"] - 1.0) < 0.05
        assert abs(matrix["mockAndroid"]["setZoom2"] - 2.0) < 0.05
        assert matrix["mockIosZh"]["picked"] == "后置相机"
        assert matrix["mockIosZh"]["zoomInfo"] is None
        assert matrix["frozenVideoDetectCalls"] == 3
        assert matrix["lastDetectElTag"] == "CANVAS"
        assert max(matrix["lastDetectDims"]) == 320

        # Visual check of #lens-bar layout above shutter button (sample 0.6x / 1x / 2x / 主摄 1/3)
        cdp.eval_js("window.__AR_DEBUG__.advanceDemoTo(4.2, 30)", await_promise=False)
        cdp.eval_js("""
          (() => {
            const bar = document.getElementById('lens-bar');
            const pills = document.getElementById('zoom-pills');
            const btn = document.getElementById('btn-rear-lens');
            bar.classList.remove('hidden');
            pills.innerHTML = '<button class="lens-pill" type="button">0.6×</button><button class="lens-pill active" type="button">1×</button><button class="lens-pill" type="button">2×</button>';
            btn.classList.remove('hidden');
            btn.textContent = '主摄 1/3';
          })()
        """, await_promise=False)
        time.sleep(0.2)
        cdp.screenshot(OUT_DIR / "compat_android_lensbar.png")
    finally:
        cdp.close()
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
        shutil.rmtree(pdir, ignore_errors=True)

    # ---- Test 2: Simulated iPhone 16 Pro iOS 18 Safari UA ----
    iphone_ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1"
    proc, pdir, cdp = run_browser_session(9242, url, 390, 844, 3, ua=iphone_ua)
    try:
        st_ios = wait_ready(cdp)
        print("[iPhone UA] state:", json.dumps({
            "ready": st_ios.get("trackerReady"),
            "delegate": st_ios.get("trackerDelegate"),
            "err": st_ios.get("trackerError"),
            "isIOS": st_ios.get("cameraMeta", {}).get("isIOS"),
        }))
        assert st_ios.get("trackerReady") is True
        assert st_ios.get("trackerDelegate") == "CPU", f"Expected CPU delegate on iOS, got {st_ios.get('trackerDelegate')}"
        assert st_ios.get("cameraMeta", {}).get("isIOS") is True
        cdp.eval_js("window.__AR_DEBUG__.advanceDemoTo(6.4, 42)", await_promise=False)
        time.sleep(0.2)
        cdp.screenshot(OUT_DIR / "compat_iphone_safari.png")
    finally:
        cdp.close()
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
        shutil.rmtree(pdir, ignore_errors=True)

    print("ALL ANDROID + iPHONE COMPATIBILITY CHECKS PASSED!")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

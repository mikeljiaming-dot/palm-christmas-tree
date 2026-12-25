/**
 * Local-only MediaPipe Hand Landmarker wrapper.
 * Loads WASM runtime and float16 model exclusively from ./vendor/ using absolute URLs.
 * Hardened for Android WeChat XWeb / Android Chrome / iPhone iOS Safari:
 *   - Uses CPU WASM SIMD delegate by default on ALL mobile devices (Android + WeChat + iOS)
 *     because MediaPipe GPU delegate frequently fights Three.js WebGL2 and silently returns 0 hands.
 *   - Uses wall-clock throttling (never stalls when MediaStream video.currentTime freezes).
 *   - Downscales live <video> onto a reusable offscreen detectCanvas (max edge 320px,
 *     exact aspect ratio preserved) with automatic blank-canvas detection falling back to raw <video>.
 *   - Uses strictly monotonically increasing integer timestamps.
 */

import { FilesetResolver, HandLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';
import { isIOSDevice } from './cameraManager.js';

export function isMobileDevice() {
  if (typeof navigator === 'undefined') return false;
  return (
    isIOSDevice() ||
    /Android|Mobile|MicroMessenger|webOS|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent || '')
  );
}

export class HandTracker {
  constructor({
    wasmPath = './vendor/mediapipe/wasm',
    modelPath = './vendor/models/hand_landmarker.task',
  } = {}) {
    this.wasmPath = wasmPath;
    this.modelPath = modelPath;
    this.vision = null;
    this.landmarker = null;
    this.delegate = null;
    this.ready = false;
    this.lastDetectMs = -1;
    this.lastTimestampMs = -1;
    this.minIntervalMs = 33; // ~30 Hz max tracking cadence
    this.consecutiveErrors = 0;
    this._cpuFallbackTried = false;
    this._switchingDelegate = false;
    this.error = null;
    this.lastError = null;

    // Live diagnostics (displayed in collapsible #diag-bar when status pill is tapped)
    this.detectCount = 0;
    this.hitCount = 0;
    this.lastScore = 0;

    // Reusable offscreen canvas for Android/WeChat-safe video frame extraction + blank fallback
    this.detectCanvas = document.createElement('canvas');
    this.detectCtx = this.detectCanvas.getContext('2d', { willReadFrequently: false });
    this.maxDetectEdge = 320;
    this.useCanvasInput = true;
    this.canvasVerified = false;
    this.canvasStatus = 'checking'; // 'checking' | 'ok' | 'raw-video'
    this._blankChecks = 0;
    this._checkAttempts = 0;
  }

  _absUrl(relPath) {
    try {
      return new URL(relPath, window.location.href).href;
    } catch {
      return relPath;
    }
  }

  async _createWithDelegate(delegate) {
    return HandLandmarker.createFromOptions(this.vision, {
      baseOptions: {
        modelAssetPath: this._absUrl(this.modelPath),
        delegate,
      },
      runningMode: 'VIDEO',
      numHands: 1,
      minHandDetectionConfidence: 0.25,
      minHandPresenceConfidence: 0.25,
      minTrackingConfidence: 0.25,
    });
  }

  async init(onProgress) {
    onProgress?.('正在加载本地手势追踪引擎…', 0.25);

    this.vision = await FilesetResolver.forVisionTasks(this._absUrl(this.wasmPath));
    onProgress?.('正在初始化手掌关键点模型…', 0.58);

    // ALL mobile devices (Android WeChat/Chrome + iOS Safari) default to CPU WASM SIMD
    // to eliminate WebGL2 context contention & silent 0-landmark failures.
    const delegates = isMobileDevice() ? ['CPU', 'GPU'] : ['GPU', 'CPU'];
    let lastErr = null;
    for (const delegate of delegates) {
      try {
        this.landmarker = await this._createWithDelegate(delegate);
        this.delegate = delegate;
        this.ready = true;
        this.error = null;
        this.consecutiveErrors = 0;
        if (delegate === 'CPU') this._cpuFallbackTried = true;
        onProgress?.('手掌追踪引擎已就绪', 0.88);
        return this;
      } catch (err) {
        lastErr = err;
        console.warn(`[HandTracker] ${delegate} delegate init failed, trying fallback:`, err);
      }
    }

    this.error = lastErr;
    this.ready = false;
    throw lastErr || new Error('Failed to initialize MediaPipe HandLandmarker');
  }

  _maybeSwitchToCpu() {
    if (this._switchingDelegate || this._cpuFallbackTried || this.delegate !== 'GPU' || !this.vision) {
      return;
    }
    this._switchingDelegate = true;
    this._cpuFallbackTried = true;
    console.warn('[HandTracker] Repeated GPU detect errors, switching to CPU delegate...');
    const old = this.landmarker;
    this._createWithDelegate('CPU')
      .then((cpuLandmarker) => {
        this.landmarker = cpuLandmarker;
        this.delegate = 'CPU';
        this.consecutiveErrors = 0;
        this.ready = true;
        try {
          old?.close?.();
        } catch {
          // ignore
        }
      })
      .catch((err) => {
        this.lastError = String(err?.message || err);
        console.warn('[HandTracker] Runtime CPU fallback failed:', err);
      })
      .finally(() => {
        this._switchingDelegate = false;
      });
  }

  _verifyCanvasNotBlank(tw, th) {
    if (this.canvasVerified || !this.useCanvasInput) return;
    this._checkAttempts += 1;
    // Give the video decoder 1 frame to warm up before counting blank checks
    if (this._checkAttempts < 2) return;

    try {
      const pts = [
        [Math.floor(tw * 0.5), Math.floor(th * 0.5)],
        [Math.floor(tw * 0.25), Math.floor(th * 0.25)],
        [Math.floor(tw * 0.75), Math.floor(th * 0.25)],
        [Math.floor(tw * 0.25), Math.floor(th * 0.75)],
        [Math.floor(tw * 0.75), Math.floor(th * 0.75)],
      ];
      let hasColor = false;
      for (const [px, py] of pts) {
        const d = this.detectCtx.getImageData(px, py, 1, 1).data;
        if (d[0] + d[1] + d[2] > 0) {
          hasColor = true;
          break;
        }
      }
      if (hasColor) {
        this.canvasVerified = true;
        this.canvasStatus = 'ok';
      } else {
        this._blankChecks += 1;
        if (this._blankChecks >= 4) {
          console.warn('[HandTracker] detectCanvas returned blank frames; switching to raw video element.');
          this.useCanvasInput = false;
          this.canvasStatus = 'raw-video';
        }
      }
    } catch (err) {
      console.warn('[HandTracker] Canvas readback unavailable, using raw video fallback:', err);
      this.useCanvasInput = false;
      this.canvasStatus = 'raw-video';
    }
  }

  _prepareInput(source) {
    if (!(source instanceof HTMLVideoElement)) return source;
    if (!this.useCanvasInput) return source;

    const vw = source.videoWidth;
    const vh = source.videoHeight;
    if (!vw || !vh) return null;

    // Preserve exact aspect ratio so normalized [0,1] coords match bgVideoPass & coords.js
    const maxEdge = this.maxDetectEdge;
    let tw = vw;
    let th = vh;
    if (vw >= vh && vw > maxEdge) {
      tw = maxEdge;
      th = Math.max(1, Math.round((vh / vw) * maxEdge));
    } else if (vh > vw && vh > maxEdge) {
      th = maxEdge;
      tw = Math.max(1, Math.round((vw / vh) * maxEdge));
    }

    if (this.detectCanvas.width !== tw || this.detectCanvas.height !== th) {
      this.detectCanvas.width = tw;
      this.detectCanvas.height = th;
    }

    try {
      this.detectCtx.drawImage(source, 0, 0, tw, th);
      this._verifyCanvasNotBlank(tw, th);
      return this.useCanvasInput ? this.detectCanvas : source;
    } catch {
      this.useCanvasInput = false;
      this.canvasStatus = 'raw-video';
      return source;
    }
  }

  /**
   * Detect hand landmarks from a video element or canvas source.
   * Returns detection object, null (genuine miss), or undefined (throttled frame).
   */
  detect(source, nowMs) {
    if (!this.ready || !this.landmarker || !source || this._switchingDelegate) return null;

    if (source instanceof HTMLVideoElement) {
      if (source.readyState < 2 || source.videoWidth === 0) return null;
      if (this.lastDetectMs >= 0 && nowMs - this.lastDetectMs < this.minIntervalMs) {
        return undefined; // throttled
      }
      this.lastDetectMs = nowMs;
    }

    const inputEl = this._prepareInput(source);
    if (!inputEl) return null;

    // Strictly monotonically increasing integer timestamp for MediaPipe VIDEO mode
    const ts = Math.max(Math.floor(nowMs), this.lastTimestampMs + 1);
    this.lastTimestampMs = ts;
    this.detectCount += 1;

    try {
      const result = this.landmarker.detectForVideo(inputEl, ts);
      this.consecutiveErrors = 0;
      if (result && result.landmarks && result.landmarks.length > 0) {
        this.hitCount += 1;
        this.lastScore = result.handednesses?.[0]?.[0]?.score || 0;
        return {
          landmarks: result.landmarks[0],
          worldLandmarks: result.worldLandmarks?.[0] || null,
          handedness: result.handednesses?.[0]?.[0]?.categoryName || 'Unknown',
          score: this.lastScore,
        };
      }
      return null;
    } catch (err) {
      this.consecutiveErrors += 1;
      this.lastError = String(err?.message || err);
      console.warn('[HandTracker] detectForVideo warning:', err);
      if (this.consecutiveErrors >= 3) {
        this._maybeSwitchToCpu();
      }
      return null;
    }
  }

  getDiagnostics() {
    return {
      ready: this.ready,
      delegate: this.delegate,
      inputMode: this.canvasStatus,
      detectCount: this.detectCount,
      hitCount: this.hitCount,
      lastScore: Number(this.lastScore.toFixed(2)),
      lastError: this.lastError,
      initError: this.error ? String(this.error?.message || this.error) : null,
    };
  }

  resetFrameClock() {
    this.lastDetectMs = -1;
    this.canvasVerified = false;
    this.canvasStatus = this.useCanvasInput ? 'checking' : 'raw-video';
    this._blankChecks = 0;
    this._checkAttempts = 0;
  }

  dispose() {
    try {
      this.landmarker?.close?.();
    } catch {
      // ignore
    }
    this.landmarker = null;
    this.ready = false;
  }
}

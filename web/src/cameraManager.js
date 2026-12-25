/**
 * Mobile-safe Camera & Microphone Stream Manager (Android WeChat/Chrome + iPhone iOS Safari).
 * - Orientation-aware constraints:
 *     iOS Safari  -> portrait-matched ideal dimensions (e.g. 720x1280) to avoid 3.8x cover crop.
 *     Android     -> native landscape sensor dimensions (1280x720) to avoid telephoto/macro routing.
 * - Enumerates multi-camera rear sensors (English & Chinese labels) and picks primary 1x wide lens.
 * - Inspects and resets hardware zoom (`getCapabilities().zoom`) safely (no-op on iOS when omitted).
 * - Adds a non-destructive landscape-on-portrait aspectRatio guard.
 * - Properly stops existing tracks BEFORE switching lens (iOS Safari / Android safe).
 */

export function isIOSDevice() {
  if (typeof navigator === 'undefined') return false;
  return (
    /iP(hone|ad|od)/i.test(navigator.userAgent || '') ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1)
  );
}

export function scoreRearDevice(device, index = 0) {
  const raw = device?.label || '';
  const label = raw.toLowerCase().trim();
  let score = 0;

  // Android CDD / Camera2 standard: camera2 0 (or camera 0 / back 0) is primary 1x wide
  if (/\bcamera2?\s*0\b/.test(label) || /\bback\s*0\b/.test(label)) {
    score += 55;
  }

  const isUltra = label.includes('ultra') || label.includes('超广角') || label.includes('0.5');
  const isDualOrTriple =
    label.includes('dual') || label.includes('triple') || label.includes('双摄') || label.includes('双广角') || label.includes('三摄');
  const isTeleOrAux =
    ['tele', 'telephoto', '长焦', '潜望', 'zoom', 'macro', '微距', 'depth', '景深', 'portrait', '人像', 'tof', 'mono', '黑白', 'ir', '红外', 'bokeh', 'aux'].some((w) =>
      label.includes(w)
    );

  // Exact iOS / generic main 1x wide camera labels (English & Chinese)
  if (
    !isUltra &&
    !isDualOrTriple &&
    !isTeleOrAux &&
    (label === 'back camera' ||
      label === '后置相机' ||
      label.includes('back wide') ||
      label.includes('后置广角'))
  ) {
    score += 48;
  } else if (isDualOrTriple) {
    // Virtual multi-camera device on iOS Pro models: safe fallback, ranked just below single 1x wide
    score += 36;
  }

  if (label.includes('main') || label.includes('standard') || label.includes('主摄')) {
    score += 30;
  }

  if (isTeleOrAux) {
    score -= 55;
  }

  // Keep ultrawide available via switcher, prefer 1x main by default
  if (isUltra) {
    score -= 6;
  }

  // Mild tie-breaker favoring lower enumeration index
  score -= index * 1.5;
  return score;
}

export function formatRearLensName(label, index = 0, total = 1) {
  const l = (label || '').toLowerCase();
  if (l.includes('ultra') || l.includes('超广角') || l.includes('0.5')) {
    return total > 1 ? `超广角 ${index + 1}/${total}` : '超广角';
  }
  if (l.includes('tele') || l.includes('长焦') || l.includes('潜望')) {
    return total > 1 ? `长焦 ${index + 1}/${total}` : '长焦';
  }
  if (l.includes('macro') || l.includes('微距')) {
    return total > 1 ? `微距 ${index + 1}/${total}` : '微距';
  }
  if (l.includes('triple') || l.includes('三摄')) {
    return total > 1 ? `三摄 ${index + 1}/${total}` : '三摄';
  }
  if (l.includes('dual wide') || l.includes('双广角')) {
    return total > 1 ? `双广角 ${index + 1}/${total}` : '双广角';
  }
  if (
    /\bcamera2?\s*0\b/.test(l) ||
    l.includes('main') ||
    l.includes('主摄') ||
    l === 'back camera' ||
    l === '后置相机' ||
    (l.includes('wide') && !l.includes('ultra')) ||
    (l.includes('广角') && !l.includes('超广角'))
  ) {
    return total > 1 ? `主摄 ${index + 1}/${total}` : '主摄';
  }
  return `镜头 ${index + 1}/${total}`;
}

function isFrontLabel(label) {
  const l = (label || '').toLowerCase();
  return l.includes('front') || l.includes('user') || l.includes('selfie') || l.includes('前置');
}

function isBackLabel(label) {
  const l = (label || '').toLowerCase();
  return l.includes('back') || l.includes('rear') || l.includes('environment') || l.includes('后置');
}

export class CameraManager {
  constructor(videoEl) {
    this.videoEl = videoEl;
    this.facingMode = 'environment'; // default rear main camera
    this.videoStream = null;
    this.audioStream = null;
    this.micEnabled = true;
    this.micStatus = 'idle'; // 'idle' | 'ready' | 'denied' | 'unavailable'

    this.rearDevices = [];
    this.frontDevices = [];
    this.rearIndex = 0;
    this.activeDeviceId = null;
    this.activeLabel = '';
    this.zoomInfo = null; // { min, max, step, current } | null
    this._devicesEnumerated = false;
  }

  get mirrored() {
    return this.facingMode === 'user';
  }

  _preferredIdealSize() {
    const isPortrait = typeof window !== 'undefined' && window.innerHeight >= window.innerWidth;
    if (isIOSDevice() && isPortrait) {
      return { width: { ideal: 720 }, height: { ideal: 1280 } };
    }
    return { width: { ideal: 1280 }, height: { ideal: 720 } };
  }

  async _openStream(constraintsList) {
    let lastErr = null;
    for (const c of constraintsList) {
      try {
        return await navigator.mediaDevices.getUserMedia(c);
      } catch (err) {
        lastErr = err;
        if (err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
          throw err;
        }
      }
    }
    throw lastErr || new Error('无法打开手机摄像头');
  }

  async _attachStream(stream) {
    this.videoStream = stream;
    this.videoEl.srcObject = stream;
    this.videoEl.muted = true;
    this.videoEl.playsInline = true;
    this.videoEl.setAttribute('playsinline', '');
    this.videoEl.setAttribute('webkit-playsinline', '');

    await this.videoEl.play();
    await new Promise((resolve) => {
      if (this.videoEl.readyState >= 2 && this.videoEl.videoWidth > 0) {
        resolve();
        return;
      }
      const onLoaded = () => {
        this.videoEl.removeEventListener('loadeddata', onLoaded);
        resolve();
      };
      this.videoEl.addEventListener('loadeddata', onLoaded);
      setTimeout(resolve, 1500);
    });

    const track = stream.getVideoTracks()[0];
    const settings = track?.getSettings?.() || {};
    this.activeDeviceId = settings.deviceId || null;
    this.activeLabel = track?.label || '';
    if (settings.facingMode === 'user' || settings.facingMode === 'environment') {
      this.facingMode = settings.facingMode;
    }

    // Universal landscape-on-portrait crop guard (if browser returned landscape buffer on portrait screen)
    const isPortrait = typeof window !== 'undefined' && window.innerHeight >= window.innerWidth;
    if (isPortrait && this.videoEl.videoWidth > this.videoEl.videoHeight && track?.applyConstraints) {
      try {
        const targetRatio = Math.max(0.45, Math.min(0.8, window.innerWidth / Math.max(1, window.innerHeight)));
        await track.applyConstraints({ aspectRatio: { ideal: targetRatio } });
      } catch {
        // harmless if driver ignores aspectRatio switch
      }
    }

    await this._initAndResetZoom(track);
    return track;
  }

  async _initAndResetZoom(track) {
    this.zoomInfo = null;
    if (!track || typeof track.getCapabilities !== 'function') return;
    let caps = null;
    try {
      caps = track.getCapabilities();
    } catch {
      return;
    }
    const z = caps?.zoom;
    if (!z || typeof z.min !== 'number' || typeof z.max !== 'number' || z.max <= z.min) {
      return;
    }

    const step = typeof z.step === 'number' && z.step > 0 ? z.step : 0.1;
    const defaultZoom = z.min <= 1.0 && z.max >= 1.0 ? 1.0 : z.min;
    let current = defaultZoom;

    try {
      await track.applyConstraints({ advanced: [{ zoom: defaultZoom }] });
      const st = track.getSettings?.();
      current = typeof st?.zoom === 'number' ? st.zoom : defaultZoom;
    } catch (err) {
      const st = track.getSettings?.();
      current = typeof st?.zoom === 'number' ? st.zoom : defaultZoom;
      console.warn('[CameraManager] Zoom reset failed:', err);
    }

    this.zoomInfo = {
      min: z.min,
      max: z.max,
      step,
      current,
    };
  }

  async _refreshDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videos = devices.filter((d) => d.kind === 'videoinput');
      const rear = [];
      const front = [];

      videos.forEach((d, idx) => {
        if (isBackLabel(d.label)) {
          rear.push({ device: d, score: scoreRearDevice(d, idx) });
        } else if (isFrontLabel(d.label)) {
          front.push(d);
        }
      });

      rear.sort((a, b) => b.score - a.score);
      this.rearDevices = rear.map((x) => x.device);
      this.frontDevices = front;
      this._devicesEnumerated = true;
    } catch (err) {
      console.warn('[CameraManager] enumerateDevices failed:', err);
    }
  }

  _buildConstraintsForFacing(facingMode) {
    const size = this._preferredIdealSize();
    return [
      {
        video: {
          facingMode: { exact: facingMode },
          ...size,
          frameRate: { ideal: 30, max: 60 },
        },
        audio: false,
      },
      {
        video: {
          facingMode: { ideal: facingMode },
          ...size,
          frameRate: { ideal: 30 },
        },
        audio: false,
      },
      {
        video: { facingMode },
        audio: false,
      },
      {
        video: true,
        audio: false,
      },
    ];
  }

  _buildConstraintsForDevice(deviceId) {
    const size = this._preferredIdealSize();
    return [
      {
        video: {
          deviceId: { exact: deviceId },
          ...size,
          frameRate: { ideal: 30, max: 60 },
        },
        audio: false,
      },
      {
        video: {
          deviceId: { exact: deviceId },
          ...size,
        },
        audio: false,
      },
      {
        video: { deviceId: { exact: deviceId } },
        audio: false,
      },
    ];
  }

  async startCamera(facingMode = this.facingMode, specificDeviceId = null) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('当前浏览器不支持调用摄像头，请使用 HTTPS 打开或使用 Safari / Chrome');
    }

    // Stop previous stream completely BEFORE requesting a new camera (critical on iOS/Android)
    this.stopCamera();
    this.facingMode = facingMode;

    const initialConstraints = specificDeviceId
      ? this._buildConstraintsForDevice(specificDeviceId)
      : this._buildConstraintsForFacing(facingMode);

    let stream = await this._openStream(initialConstraints);
    await this._attachStream(stream);

    // Refresh device list now that camera permission is granted (labels are populated)
    await this._refreshDevices();

    // Auto-switch ONLY when landing on a bad secondary lens (tele/macro/aux, score < 0)
    // OR when a decisively better primary 1x wide lens exists (score delta >= 20).
    // Avoids unnecessary flicker on iPhone Safari when it already opened "Back Camera" / "后置相机".
    if (facingMode === 'environment' && !specificDeviceId && this.rearDevices.length > 1) {
      const bestRear = this.rearDevices[0];
      if (bestRear && bestRear.deviceId && this.activeDeviceId && bestRear.deviceId !== this.activeDeviceId) {
        const curIdx = this.rearDevices.findIndex((d) => d.deviceId === this.activeDeviceId);
        const curScore = curIdx >= 0 ? scoreRearDevice(this.rearDevices[curIdx], curIdx) : -100;
        const bestScore = scoreRearDevice(bestRear, 0);
        if (curScore < 0 || bestScore - curScore >= 20) {
          console.log('[CameraManager] Switching from secondary rear lens to primary wide:', bestRear.label);
          this.stopCamera();
          this.facingMode = 'environment';
          try {
            stream = await this._openStream(this._buildConstraintsForDevice(bestRear.deviceId));
            await this._attachStream(stream);
          } catch (err) {
            console.warn('[CameraManager] Preferred primary rear lens failed, reopening default:', err);
            stream = await this._openStream(this._buildConstraintsForFacing('environment'));
            await this._attachStream(stream);
          }
        }
      }
      const matchIdx = this.rearDevices.findIndex((d) => d.deviceId === this.activeDeviceId);
      this.rearIndex = matchIdx >= 0 ? matchIdx : 0;
    } else if (facingMode === 'environment') {
      const matchIdx = this.rearDevices.findIndex((d) => d.deviceId === this.activeDeviceId);
      this.rearIndex = matchIdx >= 0 ? matchIdx : 0;
    }

    return this.getCameraMeta();
  }

  async cycleRearLens() {
    if (!this._devicesEnumerated) {
      await this._refreshDevices();
    }
    if (this.rearDevices.length <= 1) {
      return this.getCameraMeta();
    }
    this.rearIndex = (this.rearIndex + 1) % this.rearDevices.length;
    const target = this.rearDevices[this.rearIndex];
    return this.startCamera('environment', target.deviceId);
  }

  async setZoom(targetZoom) {
    if (!this.zoomInfo || !this.videoStream) return null;
    const track = this.videoStream.getVideoTracks()[0];
    if (!track) return null;

    const { min, max, step } = this.zoomInfo;
    const clamped = Math.max(min, Math.min(max, targetZoom));
    const snapped = Math.round(clamped / step) * step;
    const finalZoom = Number(Math.max(min, Math.min(max, snapped)).toFixed(2));

    try {
      await track.applyConstraints({ advanced: [{ zoom: finalZoom }] });
      const st = track.getSettings?.();
      this.zoomInfo.current = typeof st?.zoom === 'number' ? Number(st.zoom.toFixed(2)) : finalZoom;
    } catch (err) {
      console.warn('[CameraManager] setZoom failed:', err);
    }
    return this.zoomInfo.current;
  }

  getCameraMeta() {
    const rearCount = this.rearDevices.length;
    return {
      facingMode: this.facingMode,
      mirrored: this.mirrored,
      width: this.videoEl.videoWidth,
      height: this.videoEl.videoHeight,
      label: this.activeLabel,
      rearCount,
      rearIndex: this.rearIndex,
      rearLensLabel: formatRearLensName(this.activeLabel, this.rearIndex, Math.max(1, rearCount)),
      zoomInfo: this.zoomInfo ? { ...this.zoomInfo } : null,
      isIOS: isIOSDevice(),
    };
  }

  async flipCamera() {
    const next = this.facingMode === 'environment' ? 'user' : 'environment';
    return this.startCamera(next);
  }

  stopCamera() {
    if (this.videoStream) {
      for (const t of this.videoStream.getTracks()) {
        try {
          t.stop();
        } catch {
          // ignore
        }
      }
      this.videoStream = null;
    }
    this.videoEl.srcObject = null;
    this.zoomInfo = null;
  }

  /**
   * Ensure live microphone stream exists if micEnabled is true.
   * Never throws: degrades gracefully to video-only recording on permission denial.
   */
  async ensureMic() {
    if (!this.micEnabled) return null;
    if (this.audioStream && this.audioStream.getAudioTracks().some((t) => t.readyState === 'live')) {
      this.micStatus = 'ready';
      return this.audioStream;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.micStatus = 'unavailable';
      return null;
    }
    try {
      this.audioStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      this.micStatus = 'ready';
      return this.audioStream;
    } catch (err) {
      console.warn('[CameraManager] Microphone unavailable or denied, falling back to silent video:', err);
      this.micStatus = err?.name === 'NotAllowedError' ? 'denied' : 'unavailable';
      return null;
    }
  }

  getActiveAudioTrack() {
    if (!this.micEnabled || !this.audioStream) return null;
    const t = this.audioStream.getAudioTracks()[0];
    if (!t || t.readyState !== 'live') return null;
    t.enabled = this.micEnabled;
    return t;
  }

  setMicEnabled(enabled) {
    this.micEnabled = Boolean(enabled);
    if (this.audioStream) {
      for (const t of this.audioStream.getAudioTracks()) {
        t.enabled = this.micEnabled;
      }
    }
  }

  stopMic() {
    if (this.audioStream) {
      for (const t of this.audioStream.getTracks()) {
        try {
          t.stop();
        } catch {
          // ignore
        }
      }
      this.audioStream = null;
    }
  }

  dispose() {
    this.stopCamera();
    this.stopMic();
  }
}

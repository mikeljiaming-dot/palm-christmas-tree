/**
 * V2 Minimal Luxury Mobile HUD:
 * - Clickable status pill (toggles compact 1-line diagnostics bar)
 * - Compact top toolbar: Theme swatch, Santa cameo, SFX toggle, Mic toggle, Flip camera, Demo
 * - Floating Santa intro CTA button (visible only during AR intro hover)
 * - Dynamic focal-length & multi-rear lens bar
 * - Recording shutter & 9:16 borderless video preview sheet
 */

import { canShareFile, shareOrDownloadVideo } from './recorder.js';

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export class AppUI {
  constructor(handlers = {}) {
    this.handlers = handlers;
    this.curtain = document.getElementById('loading-curtain');
    this.loadingText = document.getElementById('loading-text');
    this.loadingBar = document.getElementById('loading-bar-fill');
    this.errorBox = document.getElementById('error-box');
    this.errorText = document.getElementById('error-text');
    this.btnEnterDemo = document.getElementById('btn-enter-demo');
    this.btnRetryCam = document.getElementById('btn-retry-cam');

    this.hud = document.getElementById('hud');
    this.statusPill = document.getElementById('status-pill');
    this.statusDot = document.getElementById('status-dot');
    this.statusLabel = document.getElementById('status-label');
    this.diagBar = document.getElementById('diag-bar');
    this.introPrompt = document.getElementById('intro-prompt');
    this.hintBanner = document.getElementById('hint-banner');

    this.btnTheme = document.getElementById('btn-theme');
    this.themeSwatch = document.getElementById('theme-swatch');
    this.btnSanta = document.getElementById('btn-santa');
    this.btnSfx = document.getElementById('btn-sfx');
    this.btnFlip = document.getElementById('btn-flip');
    this.btnMic = document.getElementById('btn-mic');
    this.btnDemo = document.getElementById('btn-demo');

    this.lensBar = document.getElementById('lens-bar');
    this.zoomPills = document.getElementById('zoom-pills');
    this.btnRearLens = document.getElementById('btn-rear-lens');

    this.btnShutter = document.getElementById('btn-shutter');
    this.recTimer = document.getElementById('rec-timer');
    this.recRing = document.getElementById('rec-ring-progress');

    this.previewSheet = document.getElementById('preview-sheet');
    this.previewVideo = document.getElementById('preview-video');
    this.previewMeta = document.getElementById('preview-meta');
    this.btnShare = document.getElementById('btn-share');
    this.btnDownload = document.getElementById('btn-download');
    this.btnClosePreview = document.getElementById('btn-close-preview');
    this.toastEl = document.getElementById('toast');

    this._toastTimer = null;
    this._currentClip = null;
    this._bindEvents();
  }

  _bindEvents() {
    this.statusPill?.addEventListener('click', () => {
      this.diagBar?.classList.toggle('hidden');
      this.handlers.onToggleDiag?.();
    });
    this.introPrompt?.addEventListener('click', () => this.handlers.onDismissIntro?.());
    this.btnTheme?.addEventListener('click', () => this.handlers.onCycleTheme?.());
    this.btnSanta?.addEventListener('click', () => this.handlers.onTriggerSanta?.());
    this.btnSfx?.addEventListener('click', () => this.handlers.onToggleSfx?.());
    this.btnFlip?.addEventListener('click', () => this.handlers.onFlipCamera?.());
    this.btnMic?.addEventListener('click', () => this.handlers.onToggleMic?.());
    this.btnDemo?.addEventListener('click', () => this.handlers.onToggleDemo?.());
    this.btnRearLens?.addEventListener('click', () => this.handlers.onCycleRearLens?.());
    this.btnShutter?.addEventListener('click', () => this.handlers.onToggleRecord?.());
    this.btnEnterDemo?.addEventListener('click', () => this.handlers.onEnterDemo?.());
    this.btnRetryCam?.addEventListener('click', () => this.handlers.onRetryCamera?.());

    this.btnClosePreview?.addEventListener('click', () => this.hidePreview());
    this.btnShare?.addEventListener('click', async () => {
      if (!this._currentClip) return;
      const result = await shareOrDownloadVideo(this._currentClip.blob, this._currentClip.filename, {
        forceDownload: false,
      });
      if (result === 'shared') this.showToast('已打开系统分享 / 保存菜单');
      else if (result === 'downloaded') this.showToast('已开始下载视频');
    });
    this.btnDownload?.addEventListener('click', async () => {
      if (!this._currentClip) return;
      await shareOrDownloadVideo(this._currentClip.blob, this._currentClip.filename, {
        forceDownload: true,
      });
      this.showToast('已开始下载视频');
    });
  }

  setLoading(text, progress = 0) {
    if (this.loadingText) this.loadingText.textContent = text;
    if (this.loadingBar) this.loadingBar.style.width = `${Math.round(Math.max(4, Math.min(100, progress * 100)))}%`;
    this.errorBox?.classList.add('hidden');
  }

  showStartupError(msg) {
    this.curtain?.classList.remove('hidden');
    this.errorBox?.classList.remove('hidden');
    if (this.errorText) this.errorText.textContent = msg;
  }

  hideCurtain() {
    this.curtain?.classList.add('fade-out');
    setTimeout(() => {
      this.curtain?.classList.add('hidden');
      this.hud?.classList.remove('hidden');
    }, 340);
  }

  showCurtainImmediately() {
    this.curtain?.classList.remove('hidden', 'fade-out');
  }

  setThemeSwatch(theme) {
    if (this.themeSwatch && theme?.swatch) {
      this.themeSwatch.style.background = theme.swatch;
    }
  }

  updateStatus({
    introActive,
    introState,
    state,
    growth = 0,
    gestureScale = 1,
    demoMode,
    micEnabled,
    micStatus,
    sfxEnabled,
    trackerReady = true,
  }) {
    if (!this.statusLabel || !this.statusDot) return;

    if (demoMode) {
      this.btnDemo?.classList.add('active');
      this.btnFlip?.setAttribute('disabled', 'true');
    } else {
      this.btnDemo?.classList.remove('active');
      this.btnFlip?.removeAttribute('disabled');
    }

    if (this.btnSfx) {
      this.btnSfx.classList.toggle('muted', !sfxEnabled);
      this.btnSfx.querySelector('.icon-sfx-on')?.classList.toggle('hidden', !sfxEnabled);
      this.btnSfx.querySelector('.icon-sfx-off')?.classList.toggle('hidden', sfxEnabled);
    }

    if (this.btnMic) {
      const active = micEnabled && micStatus !== 'denied' && micStatus !== 'unavailable';
      this.btnMic.classList.toggle('muted', !active);
      this.btnMic.querySelector('.icon-mic-on')?.classList.toggle('hidden', !active);
      this.btnMic.querySelector('.icon-mic-off')?.classList.toggle('hidden', active);
    }

    if (introActive) {
      this.introPrompt?.classList.toggle('hidden', introState !== 'HOVER');
      this.hintBanner?.classList.add('hidden');
      this.statusDot.className = 'status-dot hover';
      this.statusLabel.textContent = introState === 'FLY_OUT' ? '魔法开启中…' : '轻点圣诞老人';
      return;
    }

    this.introPrompt?.classList.add('hidden');

    if (!demoMode && !trackerReady) {
      this.statusDot.className = 'status-dot error';
      this.statusLabel.textContent = '追踪未就绪';
      this.hintBanner?.classList.add('hidden');
      return;
    }

    if (state === 'FIST_CORE') {
      this.statusDot.className = 'status-dot grace';
      this.statusLabel.textContent = '星核聚能 · 张手绽放';
      this.hintBanner?.classList.remove('hidden', 'fade-away');
      if (this.hintBanner) this.hintBanner.textContent = '慢慢摊开五指，圣诞树会从掌心长出来';
    } else if (state === 'TREE_ACTIVE') {
      this.statusDot.className = 'status-dot locked';
      if (growth < 0.72) {
        this.statusLabel.textContent = `正在生长 ${Math.round(growth * 100)}%`;
      } else {
        this.statusLabel.textContent = `掌心大小 ${gestureScale.toFixed(1)}×`;
      }
      this.hintBanner?.classList.add('fade-away');
    } else if (state === 'LOST_GRACE' || state === 'DISSOLVING') {
      this.statusDot.className = 'status-dot grace';
      this.statusLabel.textContent = state === 'DISSOLVING' ? '星散消散中…' : '追踪保持中…';
    } else {
      this.statusDot.className = 'status-dot hover';
      this.statusLabel.textContent = demoMode ? '演示 · 待召唤' : '握拳再张开召唤';
      this.hintBanner?.classList.remove('hidden', 'fade-away');
      if (this.hintBanner) this.hintBanner.textContent = '伸手握拳聚星核 · 摊开生长 · 手指开合调大小';
    }
  }

  updateDiagText(text) {
    if (!this.diagBar || this.diagBar.classList.contains('hidden')) return;
    this.diagBar.textContent = text;
  }

  _buildZoomPresets(zoomInfo) {
    if (!zoomInfo || typeof zoomInfo.min !== 'number' || typeof zoomInfo.max !== 'number' || zoomInfo.max <= zoomInfo.min) {
      return [];
    }
    const { min, max } = zoomInfo;
    const raw = [];
    if (min < 0.95) raw.push(min);
    if (min <= 1.0 && max >= 1.0) raw.push(1.0);
    if (max >= 2.0) raw.push(2.0);
    if (raw.length < 2) {
      raw.push(min, Number(((min + max) * 0.5).toFixed(1)), max);
    }
    const unique = [];
    for (const v of raw.sort((a, b) => a - b)) {
      const clamped = Number(Math.max(min, Math.min(max, v)).toFixed(1));
      if (!unique.some((u) => Math.abs(u - clamped) < 0.08)) unique.push(clamped);
    }
    return unique.slice(0, 3);
  }

  updateLensControls({ demoMode, facingMode, rearCount = 0, rearIndex = 0, rearLensLabel = '', zoomInfo = null }) {
    if (!this.lensBar || !this.zoomPills || !this.btnRearLens) return;
    if (demoMode) {
      this.lensBar.classList.add('hidden');
      return;
    }

    const presets = this._buildZoomPresets(zoomInfo);
    const showRear = facingMode === 'environment' && rearCount > 1;
    if (presets.length === 0 && !showRear) {
      this.lensBar.classList.add('hidden');
      return;
    }

    this.lensBar.classList.remove('hidden');

    const key = presets.join(',');
    if (this.zoomPills.dataset.key !== key) {
      this.zoomPills.dataset.key = key;
      this.zoomPills.innerHTML = '';
      for (const zVal of presets) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lens-pill';
        btn.dataset.zoom = String(zVal);
        btn.textContent = `${Number.isInteger(zVal) ? zVal : zVal.toFixed(1)}×`;
        btn.addEventListener('click', () => this.handlers.onSetZoom?.(zVal));
        this.zoomPills.appendChild(btn);
      }
    }

    if (zoomInfo && presets.length > 0) {
      let bestBtn = null;
      let bestDist = Infinity;
      for (const btn of this.zoomPills.querySelectorAll('button[data-zoom]')) {
        const val = Number(btn.dataset.zoom);
        const dist = Math.abs(val - zoomInfo.current);
        if (dist < bestDist) {
          bestDist = dist;
          bestBtn = btn;
        }
      }
      for (const btn of this.zoomPills.querySelectorAll('button[data-zoom]')) {
        btn.classList.toggle('active', btn === bestBtn);
      }
    }

    if (showRear) {
      this.btnRearLens.classList.remove('hidden');
      this.btnRearLens.classList.toggle('no-divider', presets.length === 0);
      this.btnRearLens.textContent = rearLensLabel || `镜头 ${rearIndex + 1}/${rearCount}`;
    } else {
      this.btnRearLens.classList.add('hidden');
    }
  }

  setRecording(isRecording, elapsedSec = 0) {
    this.btnShutter?.classList.toggle('recording', isRecording);
    this.recTimer?.classList.toggle('hidden', !isRecording);
    if (this.recTimer) {
      this.recTimer.textContent = fmtTime(elapsedSec);
    }
    if (this.recRing) {
      const circum = 2 * Math.PI * 36;
      const frac = isRecording ? Math.max(0.02, Math.min(1, (elapsedSec % 60) / 60)) : 0;
      this.recRing.style.strokeDasharray = `${circum}`;
      this.recRing.style.strokeDashoffset = `${circum * (1 - frac)}`;
      this.recRing.style.opacity = isRecording ? '1' : '0';
    }
  }

  showPreview(clip) {
    if (this._currentClip?.url) {
      URL.revokeObjectURL(this._currentClip.url);
    }
    this._currentClip = clip;

    if (this.previewVideo) {
      this.previewVideo.src = clip.url;
      this.previewVideo.muted = false;
      this.previewVideo.playsInline = true;
      this.previewVideo.load();
      this.previewVideo.play().catch(() => {
        this.previewVideo.muted = true;
        this.previewVideo.play().catch(() => {});
      });
    }

    const fmtLabel = clip.mimeType.includes('mp4') ? 'MP4' : 'WebM';
    const sizeMb = (clip.blob.size / (1024 * 1024)).toFixed(2);
    const audioLabel = clip.hasAudio ? '含音效/收音' : '静音画面';
    if (this.previewMeta) {
      this.previewMeta.textContent = `${fmtLabel} · ${clip.durationSec.toFixed(1)}s · ${sizeMb} MB · ${audioLabel}`;
    }

    const supportsShare = canShareFile(clip.blob, clip.filename);
    if (this.btnShare) {
      this.btnShare.classList.toggle('hidden', !supportsShare);
    }
    this.previewSheet?.classList.remove('hidden');
  }

  hidePreview() {
    this.previewSheet?.classList.add('hidden');
    if (this.previewVideo) {
      this.previewVideo.pause();
      this.previewVideo.removeAttribute('src');
      this.previewVideo.load();
    }
  }

  showToast(msg, durationMs = 2200) {
    if (!this.toastEl) return;
    this.toastEl.textContent = msg;
    this.toastEl.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this.toastEl?.classList.add('hidden');
    }, durationMs);
  }
}

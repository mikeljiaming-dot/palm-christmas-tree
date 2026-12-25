/**
 * Main entrypoint for Palm-Anchored WebAR Christmas Tree V2.
 * Flow:
 *   1. Real-scene AR opens camera immediately -> Santa & reindeer sleigh flies in & hovers (NO tree!)
 *   2. User taps Santa (or prompt pill) -> audio unlocks, bells jingle, sleigh flies out into EMPTY_AR
 *   3. Clenched fist -> glowing rotating palm star-core
 *   4. Open hand -> luxury Christmas tree grows progressively bottom->top & scales continuously
 *      with single-hand finger spread (0.46x .. 1.76x)
 *   5. Wrist flick -> starfall & crystalline blizzard burst
 *   6. Re-clench fist -> tree spirals back into star-core; hand exit -> dissolves cleanly to EMPTY_AR
 *   7. Themes (Warm Gold / Frost Aurora / Rose Quartz), Santa cameo button, procedural Web Audio SFX
 *      mixed with live microphone into MP4/WebM recording.
 */

import * as THREE from 'three';
import { computeCoverTransform } from './coords.js';
import { BgVideoPass } from './bgVideoPass.js';
import { CameraManager } from './cameraManager.js';
import { HandTracker } from './handTracker.js';
import { PalmPhysics } from './palmPhysics.js';
import { ChristmasTree } from './treeBuilder.js';
import { TrailSystem } from './trailSystem.js';
import { SantaIntro } from './santaIntro.js';
import { SoundEngine } from './soundEngine.js';
import { THEMES, getTheme } from './themes.js';
import { VideoRecorder } from './recorder.js';
import { DemoSimulator } from './demoSimulator.js';
import { AppUI } from './ui.js';

const params = new URLSearchParams(window.location.search);
const START_IN_DEMO = params.get('demo') === '1';

class PalmTreeApp {
  constructor() {
    this.canvas = document.getElementById('ar-canvas');
    this.videoEl = document.getElementById('camera-video');

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.autoClear = false;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(48, 9 / 16, 0.1, 30);
    this.camera.position.set(0, 0, 5.2);
    this.camera.lookAt(0, 0, 0);

    this.themeIdx = 0;
    const theme = getTheme(this.themeIdx);

    this.bgPass = new BgVideoPass();
    this.tree = new ChristmasTree(theme);
    this.scene.add(this.tree.root);

    this.trails = new TrailSystem();
    this.trails.applyTheme(theme);
    this.scene.add(this.trails.root);

    this.santa = new SantaIntro();
    this.santa.onIntroComplete = () => {
      this.ui.showToast('伸手握拳再张开，召唤圣诞树', 2800);
    };
    this.scene.add(this.santa.root);

    this.sound = new SoundEngine();
    this.physics = new PalmPhysics();
    this.cameraMgr = new CameraManager(this.videoEl);
    this.tracker = new HandTracker();
    this.recorder = new VideoRecorder(this.canvas);
    this.demo = null;

    this.demoMode = START_IN_DEMO;
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;
    this.lastFrameMs = performance.now();
    this.appStartSec = performance.now() * 0.001;
    this.lastPhys = null;
    this.frameCount = 0;
    this.lastCover = { scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0 };
    this._activeRecordAudioTrack = null;

    this.ui = new AppUI({
      onDismissIntro: () => this.handleDismissIntro(),
      onCycleTheme: () => this.handleCycleTheme(),
      onTriggerSanta: () => this.handleTriggerSanta(),
      onToggleSfx: () => this.handleToggleSfx(),
      onFlipCamera: () => this.handleFlipCamera(),
      onToggleMic: () => this.handleToggleMic(),
      onToggleDemo: () => this.handleToggleDemo(),
      onToggleRecord: () => this.handleToggleRecord(),
      onSetZoom: (z) => this.handleSetZoom(z),
      onCycleRearLens: () => this.handleCycleRearLens(),
      onToggleDiag: () => this._refreshDiag(),
      onEnterDemo: () => this.enterDemoMode(true),
      onRetryCamera: () => this.enterLiveCamera(),
    });
    this.ui.setThemeSwatch(theme);

    this._pinchState = null;
    this._bindCanvasTap();
    this._bindPinchZoom();

    this._handleResize();
    window.addEventListener('resize', () => this._handleResize());
    window.addEventListener('orientationchange', () => setTimeout(() => this._handleResize(), 120));

    this._exposeDebugApi();
  }

  _handleResize() {
    this.viewW = Math.max(1, window.innerWidth);
    this.viewH = Math.max(1, window.innerHeight);
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(this.viewW, this.viewH, false);
    this.camera.aspect = this.viewW / this.viewH;
    this.camera.updateProjectionMatrix();
  }

  _bindCanvasTap() {
    this.canvas.addEventListener('pointerdown', (ev) => {
      // Unlock Web Audio silently on very first interaction anywhere
      this.sound.unlock();
      if (!this.santa.isIntroActive()) return;
      const rect = this.canvas.getBoundingClientRect();
      const su = (ev.clientX - rect.left) / Math.max(1, rect.width);
      const sv = (ev.clientY - rect.top) / Math.max(1, rect.height);
      if (this.santa.hitTestScreenUv(su, sv, this.camera)) {
        this.handleDismissIntro();
      }
    });
  }

  handleDismissIntro() {
    this.sound.unlock();
    if (this.santa.dismiss()) {
      this.sound.playSleighBells(1.1);
    }
  }

  handleCycleTheme() {
    this.sound.unlock();
    this.themeIdx = (this.themeIdx + 1) % THEMES.length;
    const theme = getTheme(this.themeIdx);
    this.tree.applyTheme(theme);
    this.trails.applyTheme(theme);
    this.ui.setThemeSwatch(theme);
    this.sound.playFlickSparkle();
    this.ui.showToast(`配色：${theme.name}`, 1400);
  }

  handleTriggerSanta() {
    this.sound.unlock();
    if (this.santa.isIntroActive()) {
      this.handleDismissIntro();
      return;
    }
    if (this.santa.triggerCameo()) {
      this.sound.playSleighBells(1.4);
      this.ui.showToast('圣诞老人正在飞过…', 1800);
    }
  }

  handleToggleSfx() {
    this.sound.unlock();
    const next = !this.sound.enabled;
    this.sound.setEnabled(next);
    this.ui.showToast(next ? '已开启魔法音效' : '已静音魔法音效', 1400);
  }

  async start() {
    this.ui.setLoading('正在准备手势追踪引擎…', 0.12);

    const trackerPromise = this.tracker
      .init((txt, p) => this.ui.setLoading(txt, p))
      .catch((err) => {
        console.warn('[App] Local HandTracker init failed:', err);
        return null;
      });

    if (this.demoMode) {
      this._activateDemoCanvas();
      await trackerPromise;
      this.ui.setLoading('演示场景已就绪', 1.0);
      this.ui.hideCurtain();
      this._loop();
      return;
    }

    try {
      this.ui.setLoading('正在打开后置摄像头…', 0.35);
      await this.cameraMgr.startCamera('environment');
      this.bgPass.setSourceElement(this.videoEl);
      this.cameraMgr.ensureMic().catch(() => {});
      await trackerPromise;
      if (!this.tracker.ready) {
        this.ui.showToast('手势模型加载失败，可轻点左上角查看', 3600);
      }
      this.ui.setLoading('已准备就绪', 1.0);
      this.ui.hideCurtain();
      this._loop();
    } catch (err) {
      console.warn('[App] Camera start failed:', err);
      await trackerPromise;
      const msg =
        err?.name === 'NotAllowedError'
          ? '未获得摄像头权限。请在浏览器设置中允许访问摄像头，或先体验内置演示模式。'
          : '当前设备或地址无法打开摄像头（手机端需 HTTPS）。可先体验内置演示模式。';
      this.ui.showStartupError(msg);
      this._activateDemoCanvas();
      this._loop();
    }
  }

  _activateDemoCanvas() {
    if (!this.demo) {
      this.demo = new DemoSimulator(720, 1280);
    }
    this.demoMode = true;
    this.cameraMgr.stopCamera();
    this.bgPass.setSourceElement(this.demo.canvas);
    this.physics.reset();
    this.trails.resetRibbons(this.tree);
  }

  async enterDemoMode(hideCurtain = true) {
    this._activateDemoCanvas();
    if (hideCurtain) this.ui.hideCurtain();
    this.ui.showToast('已切换至演示模式');
  }

  async enterLiveCamera() {
    this.ui.showCurtainImmediately();
    this.ui.setLoading('正在打开后置摄像头…', 0.45);
    try {
      await this.cameraMgr.startCamera('environment');
      this.demoMode = false;
      this.tracker.resetFrameClock();
      this.bgPass.setSourceElement(this.videoEl);
      this.physics.reset();
      this.cameraMgr.ensureMic().catch(() => {});
      this.ui.setLoading('已准备就绪', 1.0);
      this.ui.hideCurtain();
    } catch (err) {
      const msg = err?.name === 'NotAllowedError'
        ? '未获得摄像头权限，请检查系统设置。'
        : '无法开启摄像头（手机请使用 HTTPS 地址打开）。';
      this.ui.showStartupError(msg);
    }
  }

  async handleFlipCamera() {
    if (this.demoMode) return;
    try {
      const info = await this.cameraMgr.flipCamera();
      this.tracker.resetFrameClock();
      this.physics.reset();
      this.ui.updateLensControls({ demoMode: false, ...info });
      this.ui.showToast(info.mirrored ? '已切换至前置镜头（镜像）' : '已切换至后置主摄');
    } catch (err) {
      console.warn('[App] Flip camera failed:', err);
      this.ui.showToast('切换镜头失败');
    }
  }

  async handleSetZoom(targetZoom) {
    if (this.demoMode) return;
    const actual = await this.cameraMgr.setZoom(targetZoom);
    const meta = this.cameraMgr.getCameraMeta();
    this.ui.updateLensControls({ demoMode: false, ...meta });
    if (typeof actual === 'number') {
      this.ui.showToast(`焦距 ${Number(actual).toFixed(1)}×`, 1200);
    }
  }

  async handleCycleRearLens() {
    if (this.demoMode) return;
    try {
      const meta = await this.cameraMgr.cycleRearLens();
      this.tracker.resetFrameClock();
      this.physics.reset();
      this.ui.updateLensControls({ demoMode: false, ...meta });
      this.ui.showToast(`已切换：${meta.rearLensLabel}`, 1600);
    } catch (err) {
      console.warn('[App] Cycle rear lens failed:', err);
      this.ui.showToast('切换后置镜头失败');
    }
  }

  _bindPinchZoom() {
    let lastApplyMs = 0;
    const dist = (t0, t1) => Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);

    this.canvas.addEventListener(
      'touchstart',
      (ev) => {
        if (this.demoMode || ev.touches.length !== 2 || !this.cameraMgr.zoomInfo) return;
        this._pinchState = {
          startDist: Math.max(10, dist(ev.touches[0], ev.touches[1])),
          startZoom: this.cameraMgr.zoomInfo.current,
        };
      },
      { passive: true }
    );

    this.canvas.addEventListener(
      'touchmove',
      (ev) => {
        if (!this._pinchState || ev.touches.length !== 2 || !this.cameraMgr.zoomInfo) return;
        ev.preventDefault();
        const now = performance.now();
        if (now - lastApplyMs < 70) return;
        lastApplyMs = now;
        const ratio = dist(ev.touches[0], ev.touches[1]) / this._pinchState.startDist;
        const target = this._pinchState.startZoom * ratio;
        this.cameraMgr.setZoom(target).then(() => {
          this.ui.updateLensControls({ demoMode: this.demoMode, ...this.cameraMgr.getCameraMeta() });
        });
      },
      { passive: false }
    );

    const endPinch = (ev) => {
      if (ev.touches.length < 2) this._pinchState = null;
    };
    this.canvas.addEventListener('touchend', endPinch, { passive: true });
    this.canvas.addEventListener('touchcancel', endPinch, { passive: true });
  }

  async handleToggleMic() {
    this.sound.unlock();
    const next = !this.cameraMgr.micEnabled;
    this.cameraMgr.setMicEnabled(next);
    if (next) {
      await this.cameraMgr.ensureMic();
      this.ui.showToast(this.cameraMgr.micStatus === 'ready' ? '已开启现场收音' : '无法使用麦克风，将录魔法音效/静音');
    } else {
      this.ui.showToast('已关闭麦克风收音');
    }
  }

  async handleToggleDemo() {
    this.sound.unlock();
    if (this.demoMode) {
      await this.enterLiveCamera();
    } else {
      await this.enterDemoMode(false);
    }
  }

  async handleToggleRecord() {
    this.sound.unlock();
    if (this.recorder.isRecording) {
      const clip = await this.recorder.stop();
      if (this._activeRecordAudioTrack?.__cleanupMix) {
        this._activeRecordAudioTrack.__cleanupMix();
      }
      this._activeRecordAudioTrack = null;
      this.ui.setRecording(false, 0);
      if (clip) this.ui.showPreview(clip);
      return;
    }

    try {
      if (!this.demoMode && this.cameraMgr.micEnabled) {
        await this.cameraMgr.ensureMic();
      }
      const micTrack = this.demoMode ? null : this.cameraMgr.getActiveAudioTrack();
      const mixedTrack = this.sound.getRecordAudioTrack(micTrack);
      this._activeRecordAudioTrack = mixedTrack;
      const started = this.recorder.start({ audioTrack: mixedTrack, fps: 30, bitrate: 6_500_000 });
      this.ui.setRecording(true, 0);
      if (!this.demoMode && this.cameraMgr.micEnabled && !micTrack) {
        this.ui.showToast(mixedTrack ? '未获麦克风，将录制魔法音效' : '本次将录制纯画面');
      }
      return started;
    } catch (err) {
      console.warn('[App] Record start failed:', err);
      this.ui.showToast('录制启动失败：' + (err?.message || '未知错误'));
      return false;
    }
  }

  _refreshDiag() {
    const d = this.tracker.getDiagnostics();
    const w = this.demoMode ? (this.demo?.width || 0) : (this.videoEl.videoWidth || 0);
    const h = this.demoMode ? (this.demo?.height || 0) : (this.videoEl.videoHeight || 0);
    const err = d.initError || d.lastError || 'ok';
    const shortErr = err.length > 36 ? err.slice(0, 36) + '…' : err;
    const op = this.lastPhys ? this.lastPhys.openness.toFixed(2) : '0.00';
    this.ui.updateDiagText(
      `${d.delegate || 'none'} · ${w}×${h} · ${d.inputMode} · hit:${d.hitCount}/${d.detectCount} · open:${op} · ${shortErr}`
    );
  }

  _loop = () => {
    requestAnimationFrame(this._loop);
    this._tick(performance.now());
  };

  _tick(nowMs) {
    const dt = Math.min(0.05, Math.max(1 / 240, (nowMs - this.lastFrameMs) * 0.001));
    this.lastFrameMs = nowMs;
    const nowSec = nowMs * 0.001 - this.appStartSec;
    this.frameCount += 1;

    let srcW = 720;
    let srcH = 1280;
    let mirrored = false;
    let detection = null;

    if (this.demoMode && this.demo) {
      srcW = this.demo.width;
      srcH = this.demo.height;
      mirrored = false;
      detection = this.demo.renderFrame(nowSec);
    } else {
      srcW = this.videoEl.videoWidth || 720;
      srcH = this.videoEl.videoHeight || 1280;
      mirrored = this.cameraMgr.mirrored;
      // Only run MediaPipe once intro is dismissed (saves battery & CPU during sleigh intro!)
      if (!this.santa.isIntroActive() && this.tracker.ready && this.videoEl.readyState >= 2) {
        detection = this.tracker.detect(this.videoEl, nowMs);
      }
    }

    const cover = computeCoverTransform(srcW, srcH, this.viewW, this.viewH);
    this.lastCover = cover;

    // Update Santa intro / cameo flyby
    const viewAspect = this.viewW / Math.max(1, this.viewH);
    this.santa.update(dt, nowSec, viewAspect);

    // Step V2 fist->bloom->finger-spread physics (NO tree while Santa intro is active!)
    const phys = this.physics.update({
      detection,
      cover,
      mirrored,
      viewW: this.viewW,
      viewH: this.viewH,
      camera: this.camera,
      dt,
      nowSec,
      allowSummon: !this.santa.isIntroActive(),
    });
    this.lastPhys = phys;

    // Trigger procedural Web Audio magic SFX on state transitions
    if (phys.justCharged) this.sound.playFistCharge();
    if (phys.justBloomed) this.sound.playTreeBloom();
    if (phys.justRetracted) this.sound.playTreeRetract();
    if (phys.justFlicked) this.sound.playFlickSparkle();

    this.tree.update(phys, nowSec);
    this.trails.update(this.tree, phys, dt, nowSec);

    // Warm spill bounce light cast onto palm proportional to visible tree/core energy
    const lightAmt = phys.presence * Math.max(phys.growth * 0.9, phys.coreEnergy * 0.72);
    this.bgPass.updateParams({
      cover,
      mirrored,
      viewW: this.viewW,
      viewH: this.viewH,
      palmScreenUv: phys.palmScreenUv,
      palmLightStrength: lightAmt * (0.88 + 0.12 * Math.sin(nowSec * 2.4) + 0.42 * phys.landingGlow),
    });

    this.renderer.clear();
    this.bgPass.render(this.renderer);
    this.renderer.clearDepth();
    this.renderer.render(this.scene, this.camera);

    this.ui.updateStatus({
      introActive: this.santa.isIntroActive(),
      introState: this.santa.state,
      state: phys.state,
      growth: phys.growth,
      gestureScale: phys.gestureScale,
      demoMode: this.demoMode,
      micEnabled: this.cameraMgr.micEnabled,
      micStatus: this.cameraMgr.micStatus,
      sfxEnabled: this.sound.enabled,
      trackerReady: this.tracker.ready,
    });
    if (this.frameCount % 15 === 1) {
      this.ui.updateLensControls({ demoMode: this.demoMode, ...this.cameraMgr.getCameraMeta() });
      this._refreshDiag();
    }
    if (this.recorder.isRecording) {
      this.ui.setRecording(true, this.recorder.getElapsedSec());
    }
  }

  _exposeDebugApi() {
    window.__AR_DEBUG__ = {
      getState: () => ({
        demoMode: this.demoMode,
        introActive: this.santa.isIntroActive(),
        santaState: this.santa.state,
        theme: getTheme(this.themeIdx).id,
        trackerReady: this.tracker.ready,
        trackerDelegate: this.tracker.delegate,
        trackerError: this.tracker.error ? String(this.tracker.error) : null,
        diag: this.tracker.getDiagnostics(),
        frameCount: this.frameCount,
        isRecording: this.recorder.isRecording,
        viewW: this.viewW,
        viewH: this.viewH,
        cameraMeta: this.cameraMgr.getCameraMeta(),
        phys: this.lastPhys,
        cover: this.lastCover,
      }),
      showSantaHover: () => {
        if (!this.demoMode) this._activateDemoCanvas();
        this.demo.forcedTime = 0.5; // clean empty room behind hovering Santa
        this.ui.hideCurtain();
        this.physics.reset();
        this.santa.setHoverForVerify(performance.now() * 0.001 - this.appStartSec);
        this._tick(performance.now());
      },
      skipIntro: () => {
        this.ui.hideCurtain();
        this.santa.skipIntroImmediately();
        this.physics.reset();
        this._tick(performance.now());
      },
      setTheme: (idx) => {
        this.themeIdx = ((idx % THEMES.length) + THEMES.length) % THEMES.length;
        const theme = getTheme(this.themeIdx);
        this.tree.applyTheme(theme);
        this.trails.applyTheme(theme);
        this.ui.setThemeSwatch(theme);
      },
      triggerSantaCameo: () => this.santa.triggerCameo(performance.now() * 0.001 - this.appStartSec),
      setSantaCameoProgress: (p) => {
        this.santa.introDone = true;
        this.santa.state = 'FLYBY_CAMEO';
        const nowSec = performance.now() * 0.001 - this.appStartSec;
        this.santa.stateStartSec = nowSec - p * 4.2;
        this._tick(performance.now());
      },
      advanceDemoTo: (sec, warmupFrames = 36) => {
        if (!this.demoMode) this._activateDemoCanvas();
        this.ui.hideCurtain();
        this.santa.skipIntroImmediately();
        this.physics.reset();
        const startT = Math.max(0, sec - warmupFrames * (1 / 30));
        for (let i = 0; i <= warmupFrames; i++) {
          const t = startT + i * (1 / 30);
          this.demo.forcedTime = t;
          this.lastFrameMs = (this.appStartSec + t - 1 / 30) * 1000;
          this._tick((this.appStartSec + t) * 1000);
        }
        return this.lastPhys;
      },
      releaseDemoTime: () => {
        if (this.demo && this.demo.forcedTime !== null) {
          this.appStartSec = performance.now() * 0.001 - this.demo.forcedTime;
          this.lastFrameMs = performance.now();
          this.demo.forcedTime = null;
        }
      },
      startRec: () => this.handleToggleRecord(),
      stopRec: async () => {
        if (!this.recorder.isRecording) return null;
        const clip = await this.recorder.stop();
        this.ui.setRecording(false, 0);
        if (clip) this.ui.showPreview(clip);
        return clip ? { size: clip.blob.size, type: clip.mimeType, duration: clip.durationSec } : null;
      },
      hidePreview: () => this.ui.hidePreview(),
      playTestVideo: async (url) => {
        this.santa.skipIntroImmediately();
        this.cameraMgr.stopCamera();
        this.demoMode = false;
        this.tracker.resetFrameClock();
        this.physics.reset();
        this.videoEl.srcObject = null;
        this.videoEl.src = url;
        this.videoEl.loop = true;
        this.videoEl.muted = true;
        this.videoEl.playsInline = true;
        await this.videoEl.play();
        await new Promise((resolve) => {
          if (this.videoEl.readyState >= 2 && this.videoEl.videoWidth > 0) return resolve();
          this.videoEl.addEventListener('loadeddata', resolve, { once: true });
          setTimeout(resolve, 2000);
        });
        this.bgPass.setSourceElement(this.videoEl);
        this.ui.hideCurtain();
        return { w: this.videoEl.videoWidth, h: this.videoEl.videoHeight, readyState: this.videoEl.readyState };
      },
    };
  }
}

const app = new PalmTreeApp();
app.start();

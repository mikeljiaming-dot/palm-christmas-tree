/**
 * Pure Web Audio API procedural holiday magic sound synthesizer.
 * Zero external audio files — works offline inside any phone browser.
 * Exposes a mixed MediaStreamTrack (SFX + optional live mic) for VideoRecorder.
 */

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.recordDest = null;
    this.enabled = true;
    this._mixedCtx = null;
    this._lastBellMs = 0;
  }

  unlock() {
    if (typeof window === 'undefined') return false;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.enabled ? 0.55 : 0.0;
        this.master.connect(this.ctx.destination);
        this.recordDest = this.ctx.createMediaStreamDestination();
        this.master.connect(this.recordDest);
      } catch (err) {
        console.warn('[SoundEngine] AudioContext init failed:', err);
        return false;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (this.master && this.ctx) {
      const now = this.ctx.currentTime;
      this.master.gain.setTargetAtTime(this.enabled ? 0.55 : 0.0, now, 0.03);
    }
  }

  _ready() {
    if (!this.enabled) return false;
    if (!this.ctx) return false;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx.state === 'running';
  }

  /**
   * Soft metallic sleigh bell cluster (Santa fly-in / fly-out / cameo).
   */
  playSleighBells(duration = 1.0) {
    if (!this._ready()) return;
    const nowMs = performance.now();
    if (nowMs - this._lastBellMs < 450) return;
    this._lastBellMs = nowMs;

    const ctx = this.ctx;
    const base = ctx.currentTime;
    const notes = [2637, 3136, 3520, 4186, 2960, 3951];
    const count = Math.max(5, Math.round(duration * 7));

    for (let i = 0; i < count; i++) {
      const t = base + i * (duration / count) + (Math.random() - 0.5) * 0.03;
      const freq = notes[i % notes.length] * (0.985 + Math.random() * 0.03);
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(freq * 2.01, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.085, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);

      osc.connect(gain);
      const g2 = ctx.createGain();
      g2.gain.value = 0.28;
      osc2.connect(g2);
      g2.connect(gain);
      gain.connect(this.master);

      osc.start(t);
      osc2.start(t);
      osc.stop(t + 0.36);
      osc2.stop(t + 0.36);
    }
  }

  /**
   * Warm crystalline orb hum when fist condenses the palm star-core.
   */
  playFistCharge() {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const freqs = [261.63, 392.0, 523.25];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f * 0.92, t);
      osc.frequency.exponentialRampToValueAtTime(f, t + 0.25);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(idx === 0 ? 0.09 : 0.055, t + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.58);

      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.62);
    });
  }

  /**
   * Ascending pentatonic celesta arpeggio when tree blooms out of the palm.
   */
  playTreeBloom() {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const base = ctx.currentTime;
    const scale = [523.25, 587.33, 659.25, 783.99, 987.77, 1174.66, 1567.98];

    scale.forEach((freq, i) => {
      const t = base + i * 0.068;
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const g = ctx.createGain();
      const go = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(freq * 3.0, t);
      go.gain.value = 0.14;

      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.11, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);

      osc.connect(g);
      overtone.connect(go);
      go.connect(g);
      g.connect(this.master);

      osc.start(t);
      overtone.start(t);
      osc.stop(t + 0.9);
      overtone.stop(t + 0.9);
    });
  }

  /**
   * Gentle descending chime swoop when fist retracts the tree back into palm.
   */
  playTreeRetract() {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const base = ctx.currentTime;
    const notes = [1046.5, 783.99, 659.25, 523.25];
    notes.forEach((freq, i) => {
      const t = base + i * 0.055;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.94, t + 0.35);

      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.055, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);

      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.42);
    });
  }

  /**
   * Bright shimmering high stardust cascade on wrist-flick pulse.
   */
  playFlickSparkle() {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const base = ctx.currentTime;
    const pool = [1318.5, 1568.0, 1760.0, 2093.0, 2349.3, 2637.0, 3136.0];
    for (let i = 0; i < 8; i++) {
      const t = base + i * 0.036;
      const f = pool[Math.floor(Math.random() * pool.length)];
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.075, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.45);
    }
  }

  /**
   * Mix procedural SFX + optional live mic track into ONE audio track for VideoRecorder.
   * Returns a MediaStreamTrack or null. Never throws on mobile WebKit restrictions.
   */
  getRecordAudioTrack(micTrack) {
    // Only mix Web Audio SFX when AudioContext is actively running (user tapped first).
    // When micTrack is absent, avoid feeding an idle silent MediaStreamDestination track
    // into MediaRecorder (Chrome can emit 0-byte MP4 with an un-clocked mp4a track).
    if (!this.ctx || !this.recordDest || !this.enabled || this.ctx.state !== 'running') {
      return micTrack || null;
    }
    if (!micTrack) {
      try {
        const keepAlive = this.ctx.createConstantSource();
        const zeroGain = this.ctx.createGain();
        zeroGain.gain.value = 0.00001;
        keepAlive.connect(zeroGain);
        zeroGain.connect(this.recordDest);
        keepAlive.start();
        const outTrack = this.recordDest.stream.getAudioTracks()[0];
        if (!outTrack) return null;
        outTrack.__cleanupMix = () => {
          try {
            keepAlive.stop();
            keepAlive.disconnect();
            zeroGain.disconnect();
          } catch {
            // ignore
          }
        };
        return outTrack;
      } catch {
        return null;
      }
    }

    // Build a dedicated recording mix graph so live mic NEVER echoes out of speakers!
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (this.ctx.state !== 'running') {
        return micTrack;
      }
      const mixDest = this.ctx.createMediaStreamDestination();
      // Route SFX master into mixDest (without touching speakers again)
      const sfxTap = this.ctx.createGain();
      sfxTap.gain.value = 1.0;
      this.master.connect(sfxTap);
      sfxTap.connect(mixDest);

      // Route live mic into mixDest ONLY (no speaker feedback!)
      const micSource = this.ctx.createMediaStreamSource(new MediaStream([micTrack]));
      const micGain = this.ctx.createGain();
      micGain.gain.value = 1.0;
      micSource.connect(micGain);
      micGain.connect(mixDest);

      // Keep track of cleanup hook
      const outTrack = mixDest.stream.getAudioTracks()[0] || micTrack;
      outTrack.__cleanupMix = () => {
        try {
          this.master.disconnect(sfxTap);
          micSource.disconnect();
          micGain.disconnect();
          sfxTap.disconnect();
        } catch {
          // ignore
        }
      };
      return outTrack;
    } catch (err) {
      console.warn('[SoundEngine] Mix failed, using raw mic track:', err);
      return micTrack;
    }
  }

  dispose() {
    try {
      this.ctx?.close?.();
    } catch {
      // ignore
    }
    this.ctx = null;
  }
}

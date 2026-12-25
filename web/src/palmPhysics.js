/**
 * Palm-anchor physics V2:
 *   EMPTY_AR    -> No hand visible -> NO tree, clean live camera feed
 *   FIST_CORE   -> Clenched fist -> Tree retracts into a glowing rotating palm star-core
 *   TREE_ACTIVE -> Opening/open hand -> Tree progressively grows out of palm & scales continuously
 *                  with single-hand finger spread (0.46x .. 1.76x, distance-invariant!)
 *   LOST_GRACE  -> Brief loss (0.70s) -> damped coasting
 *   DISSOLVING  -> Extended loss (0.55s) -> disperses into stardust returning to EMPTY_AR
 *
 * Also detects crisp wrist-flick velocity spikes to trigger a Starfall / Blizzard pulse.
 */

import { OneEuroFilter, OneEuroFilter2D } from './oneEuroFilter.js';
import { videoNormToScreenUv, screenUvToWorld, getVisibleSizeAtZ } from './coords.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function wrapAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class PalmPhysics {
  constructor() {
    this.state = 'EMPTY_AR'; // 'EMPTY_AR' | 'FIST_CORE' | 'TREE_ACTIVE' | 'LOST_GRACE' | 'DISSOLVING'
    this.consecutiveHits = 0;
    this.lostSinceSec = 0;
    this.dissolveStartSec = 0;
    this.graceDurationSec = 0.70;
    this.dissolveDurationSec = 0.55;

    // One-Euro filters for jitter-free palm tracking & finger openness
    this.posFilter = new OneEuroFilter2D({ minCutoff: 1.45, beta: 0.34, dCutoff: 1.0 });
    this.scaleFilter = new OneEuroFilter({ minCutoff: 1.05, beta: 0.14, dCutoff: 1.0 });
    this.rollFilter = new OneEuroFilter({ minCutoff: 0.9, beta: 0.08, dCutoff: 1.0 });
    this.openFilter = new OneEuroFilter({ minCutoff: 1.35, beta: 0.24, dCutoff: 1.0 });

    // World transform
    this.pos = { x: 0, y: -0.55, z: 0 };
    this.vel = { x: 0, y: 0, z: 0 };
    this.prevPos = { x: 0, y: -0.55, z: 0 };
    this.scale = 0.85;
    this.distScale = 1.0;
    this.gestureScale = 1.0;
    this.roll = 0.0;

    // Magic animation state
    this.openness = 0.0;       // filtered [0..1] finger spread
    this.rawOpenness = 0.0;
    this.growth = 0.0;         // [0..1] progressive tree unfurl height
    this.coreEnergy = 0.0;     // [0..1] glowing fist energy orb
    this.presence = 0.0;       // [0..1] overall visibility of tree+core
    this.bloomWave = 0.0;      // [0..1] expanding ring shockwave on bloom
    this.landingGlow = 0.0;    // subtle contact aura pulse

    // Hysteresis flag for fist vs open hand
    this._isFistLatched = false;
    this._wasActiveOnLoss = false;
    this._bloomSoundFired = false;

    // Anchors & secondary treetop sway
    this.palmScreenUv = null;
    this.rawPalmNorm = null;
    this.sway = { x: 0, y: 0 };
    this.swayVel = { x: 0, y: 0 };
    this.lastVel = { x: 0, y: 0 };
    this.speed = 0;

    // Wrist-flick detector
    this._lastFlickSec = -10;
    this.flickCooldownSec = 1.15;

    // One-shot events consumed by tree / trails / soundEngine
    this.justCharged = false;
    this.justBloomed = false;
    this.justRetracted = false;
    this.justDissolved = false;
    this.justFlicked = false;

    this.worldWidth = 2.6;
    this.worldHeight = 5.4;
  }

  /**
   * Compute palm-cup anchor, distance scale, roll, AND distance-invariant finger openness [0..1].
   */
  extractPalmMetrics(landmarks, cover, mirrored, viewW, viewH) {
    const p0 = landmarks[0];
    const p5 = landmarks[5];
    const p9 = landmarks[9];
    const p13 = landmarks[13];
    const p17 = landmarks[17];

    const minDim = Math.max(1, Math.min(viewW, viewH));
    const toAspect = (lm) => {
      const uv = videoNormToScreenUv(lm.x, lm.y, cover, mirrored);
      return {
        su: uv.su,
        sv: uv.sv,
        ax: (uv.su * viewW) / minDim,
        ay: (uv.sv * viewH) / minDim,
      };
    };

    const a0 = toAspect(p0);
    const a5 = toAspect(p5);
    const a9 = toAspect(p9);
    const a13 = toAspect(p13);
    const a17 = toAspect(p17);

    // Weighted palm-cup centroid
    const cx = 0.24 * p0.x + 0.20 * p5.x + 0.24 * p9.x + 0.16 * p13.x + 0.16 * p17.x;
    const cy = 0.24 * p0.y + 0.20 * p5.y + 0.24 * p9.y + 0.16 * p13.y + 0.16 * p17.y;
    const cUv = videoNormToScreenUv(cx, cy, cover, mirrored);
    const cAx = (cUv.su * viewW) / minDim;
    const cAy = (cUv.sv * viewH) / minDim;

    const d2 = (u, v) => Math.hypot(u.ax - v.ax, u.ay - v.ay);
    const palmLen = d2(a9, a0);
    const palmWidth = d2(a17, a5);
    const palmSpan = Math.max(0.03, 0.58 * palmLen + 0.42 * palmWidth * 1.28);

    // Distance-based apparent hand scale (softly bounded so finger-spread drives sizing cleanly)
    const rawDistScale = clamp(palmSpan / 0.245, 0.68, 1.32);

    // Compute distance-invariant finger openness [0..1] combining:
    //  (a) Fingertip distance to palm center normalized by palmSpan
    //  (b) Finger extension ratio: dist(tip, wrist) / dist(pip, wrist)
    //  (c) Thumb spread distance: dist(thumbTip, pinkyMCP) / palmSpan
    const fingerPairs = [
      [8, 6],   // index tip / pip
      [12, 10], // middle tip / pip
      [16, 14], // ring tip / pip
      [20, 18], // pinky tip / pip
    ];
    let tipPalmSum = 0;
    let extRatioSum = 0;
    for (const [tipIdx, pipIdx] of fingerPairs) {
      const tip = toAspect(landmarks[tipIdx]);
      const pip = toAspect(landmarks[pipIdx]);
      tipPalmSum += Math.hypot(tip.ax - cAx, tip.ay - cAy) / palmSpan;
      const dPip = Math.max(0.01, Math.hypot(pip.ax - a0.ax, pip.ay - a0.ay));
      const dTip = Math.hypot(tip.ax - a0.ax, tip.ay - a0.ay);
      extRatioSum += dTip / dPip;
    }
    const avgTipNorm = tipPalmSum / 4;     // fist ~0.35-0.65, open ~1.15-1.75
    const avgExtRatio = extRatioSum / 4;   // fist ~0.60-0.90, open ~1.20-1.60

    const thumbTip = toAspect(landmarks[4]);
    const thumbSpread = d2(thumbTip, a17) / palmSpan; // fist ~0.60-0.85, wide spread ~1.25-1.85

    const oTip = clamp((avgTipNorm - 0.56) / 0.78, 0, 1);
    const oExt = clamp((avgExtRatio - 0.86) / 0.42, 0, 1);
    const oThumb = clamp((thumbSpread - 0.72) / 0.72, 0, 1);
    const rawOpenness = clamp(0.46 * oTip + 0.34 * oExt + 0.20 * oThumb, 0, 1);

    // Subtle upward cup bias when hand is open so pedestal rests visibly in palm cup
    const dirUpX = (a9.ax - a0.ax) / Math.max(1e-4, palmLen);
    const dirUpY = (a9.ay - a0.ay) / Math.max(1e-4, palmLen);
    const verticality = clamp(Math.abs(dirUpY), 0, 1);
    const cupBiasPx = palmLen * minDim * 0.13 * smoothstep(0.18, 0.55, rawOpenness);
    const biasU = (dirUpX * cupBiasPx * (1 - verticality * 0.35)) / Math.max(1, viewW);
    const biasV = (dirUpY * cupBiasPx * 0.42 - palmLen * minDim * 0.10 * smoothstep(0.15, 0.5, rawOpenness)) / Math.max(1, viewH);

    // Gentle wrist roll
    const rawRoll = wrapAngle(Math.atan2(dirUpX, -dirUpY));
    const clampedRoll = clamp(rawRoll * 0.44, -0.32, 0.32);

    return {
      su: cUv.su + biasU,
      sv: cUv.sv + biasV,
      rawSu: cUv.su,
      rawSv: cUv.sv,
      distScale: rawDistScale,
      roll: clampedRoll,
      openness: rawOpenness,
    };
  }

  update({ detection, cover, mirrored, viewW, viewH, camera, dt, nowSec, allowSummon = true }) {
    const safeDt = clamp(dt, 1 / 240, 0.06);
    const vis = getVisibleSizeAtZ(camera, 0);
    this.worldWidth = vis.width;
    this.worldHeight = vis.height;
    const vpNorm = clamp(vis.width / 2.6, 0.72, 1.32);

    // Clear one-shot pulses
    this.justCharged = false;
    this.justBloomed = false;
    this.justRetracted = false;
    this.justDissolved = false;
    this.justFlicked = false;

    const hasValidHand =
      allowSummon && Boolean(detection && detection.landmarks && detection.landmarks.length === 21);

    if (!allowSummon) {
      // Keep scene completely clean during Santa intro
      this.state = 'EMPTY_AR';
      this.growth = Math.max(0, this.growth - safeDt * 3.0);
      this.coreEnergy = Math.max(0, this.coreEnergy - safeDt * 3.0);
      this.presence = Math.max(0, this.presence - safeDt * 3.0);
      this.palmScreenUv = null;
      this.rawPalmNorm = null;
    } else if (hasValidHand) {
      this.consecutiveHits += 1;
      const metrics = this.extractPalmMetrics(detection.landmarks, cover, mirrored, viewW, viewH);
      this.rawPalmNorm = { su: metrics.rawSu, sv: metrics.rawSv };
      this.rawOpenness = metrics.openness;

      const isFreshEntry = this.state === 'EMPTY_AR' || this.state === 'DISSOLVING';
      if (isFreshEntry) {
        this.posFilter.reset(metrics.su, metrics.sv, nowSec);
        this.scaleFilter.reset(metrics.distScale, nowSec);
        this.rollFilter.reset(metrics.roll, nowSec);
        this.openFilter.reset(metrics.openness, nowSec);
        const startWorld = screenUvToWorld(metrics.su, metrics.sv, camera, 0);
        this.pos.x = startWorld.x;
        this.pos.y = startWorld.y;
        this.pos.z = 0;
        this.prevPos.x = startWorld.x;
        this.prevPos.y = startWorld.y;
        this._bloomSoundFired = false;
      }

      const filtUv = this.posFilter.filter(metrics.su, metrics.sv, nowSec);
      const filtDist = this.scaleFilter.filter(metrics.distScale, nowSec);
      const filtRoll = this.rollFilter.filter(metrics.roll, nowSec);
      const filtOpen = this.openFilter.filter(metrics.openness, nowSec);

      this.palmScreenUv = { su: filtUv.x, sv: filtUv.y };
      this.openness = filtOpen;
      this.distScale = filtDist;

      // Hysteresis fist detection: fist < 0.21, exit fist > 0.28
      if (this._isFistLatched) {
        if (filtOpen > 0.28) this._isFistLatched = false;
      } else if (filtOpen < 0.21) {
        this._isFistLatched = true;
      }

      const targetWorld = screenUvToWorld(filtUv.x, filtUv.y, camera, 0);
      const kPos = 1 - Math.exp(-21.0 * safeDt);
      this.pos.x += (targetWorld.x - this.pos.x) * kPos;
      this.pos.y += (targetWorld.y - this.pos.y) * kPos;
      this.pos.z = 0;

      const kRoll = 1 - Math.exp(-8.0 * safeDt);
      this.roll += (filtRoll - this.roll) * kRoll;

      this.presence = Math.min(1, this.presence + safeDt * 6.5);

      if (this._isFistLatched) {
        if (this.state === 'TREE_ACTIVE' && this.growth > 0.24) {
          this.justRetracted = true;
          this._bloomSoundFired = false;
        } else if (isFreshEntry || this.state === 'LOST_GRACE') {
          this.justCharged = true;
        }
        this.state = 'FIST_CORE';
        this.growth = Math.max(0, this.growth - safeDt * 2.55);
        this.coreEnergy = Math.min(1, this.coreEnergy + safeDt * 4.2);
        const kScale = 1 - Math.exp(-8.0 * safeDt);
        this.scale += (filtDist * vpNorm * 0.72 - this.scale) * kScale;
      } else {
        const prevState = this.state;
        this.state = 'TREE_ACTIVE';

        // Progressive growth driven by finger openness (starts fast & organically from palm)
        const openGrowTarget = smoothstep(0.20, 0.56, filtOpen);
        const growSpeed = openGrowTarget > this.growth ? 2.15 : 3.2;
        this.growth += (openGrowTarget - this.growth) * (1 - Math.exp(-growSpeed * safeDt * 2.1));
        this.growth = clamp(this.growth, 0, 1);

        // Fire one-shot bloom shockwave & sound when emerging out of fist or empty scene
        if ((prevState === 'FIST_CORE' || prevState === 'EMPTY_AR' || prevState === 'DISSOLVING') && this.growth > 0.05) {
          if (!this._bloomSoundFired) {
            this.justBloomed = true;
            this.bloomWave = 1.0;
            this.landingGlow = 1.0;
            this._bloomSoundFired = true;
          }
        }

        // Core orb smoothly hands energy off into the growing tree
        this.coreEnergy = Math.max(0, this.coreEnergy - safeDt * 3.8);

        // Continuous single-hand finger-spread size control: 0.46x (slightly open) -> 1.76x (full spread)
        const tSize = clamp((filtOpen - 0.25) / 0.73, 0, 1);
        this.gestureScale = 0.46 + Math.pow(tSize, 0.90) * 1.30;
        const targetScale = this.gestureScale * (0.78 + 0.28 * filtDist) * vpNorm * 0.88;
        const kScale = 1 - Math.exp(-7.8 * safeDt);
        this.scale += (targetScale - this.scale) * kScale;
      }
    } else if (detection === null) {
      this.consecutiveHits = 0;
      if (this.state === 'FIST_CORE' || this.state === 'TREE_ACTIVE') {
        this._wasActiveOnLoss = this.state === 'TREE_ACTIVE' && this.growth > 0.22;
        this.state = 'LOST_GRACE';
        this.lostSinceSec = nowSec;
      } else if (this.state === 'LOST_GRACE') {
        this.pos.x += this.vel.x * safeDt * 0.5;
        this.pos.y += this.vel.y * safeDt * 0.5;
        this.vel.x *= Math.exp(-5.5 * safeDt);
        this.vel.y *= Math.exp(-5.5 * safeDt);
        if (nowSec - this.lostSinceSec > this.graceDurationSec) {
          this.state = 'DISSOLVING';
          this.dissolveStartSec = nowSec;
          if (this._wasActiveOnLoss) {
            this.justDissolved = true;
          }
        }
      } else if (this.state === 'DISSOLVING') {
        const p = (nowSec - this.dissolveStartSec) / this.dissolveDurationSec;
        this.presence = Math.max(0, 1 - p);
        this.growth = Math.max(0, this.growth - safeDt * 1.4);
        this.coreEnergy = Math.max(0, this.coreEnergy - safeDt * 2.5);
        this.pos.y += safeDt * 0.22; // drifts lightly upward as stardust
        if (p >= 1) {
          this.state = 'EMPTY_AR';
          this.presence = 0;
          this.growth = 0;
          this.coreEnergy = 0;
          this.palmScreenUv = null;
          this.rawPalmNorm = null;
          this._isFistLatched = false;
          this._bloomSoundFired = false;
        }
      }
    } else if ((this.state === 'FIST_CORE' || this.state === 'TREE_ACTIVE') && this.palmScreenUv) {
      // Unchanged throttled frame: keep interpolating smoothly
      const targetWorld = screenUvToWorld(this.palmScreenUv.su, this.palmScreenUv.sv, camera, 0);
      const k = 1 - Math.exp(-16 * safeDt);
      this.pos.x += (targetWorld.x - this.pos.x) * k;
      this.pos.y += (targetWorld.y - this.pos.y) * k;
    }

    // Smooth anchor velocity & secondary treetop inertia sway
    const rawVx = (this.pos.x - this.prevPos.x) / safeDt;
    const rawVy = (this.pos.y - this.prevPos.y) / safeDt;
    const vk = 1 - Math.exp(-18 * safeDt);
    this.vel.x += (rawVx - this.vel.x) * vk;
    this.vel.y += (rawVy - this.vel.y) * vk;
    this.prevPos.x = this.pos.x;
    this.prevPos.y = this.pos.y;

    const ax = clamp((this.vel.x - this.lastVel.x) / safeDt, -26, 26);
    const ay = clamp((this.vel.y - this.lastVel.y) / safeDt, -20, 20);
    this.lastVel.x = this.vel.x;
    this.lastVel.y = this.vel.y;

    this.speed = Math.hypot(this.vel.x, this.vel.y) / Math.max(0.5, this.scale);

    // Wrist-flick starfall/blizzard pulse trigger!
    if (
      this.state === 'TREE_ACTIVE' &&
      this.growth > 0.48 &&
      this.speed > 2.25 &&
      nowSec - this._lastFlickSec >= this.flickCooldownSec
    ) {
      this.justFlicked = true;
      this._lastFlickSec = nowSec;
      this.landingGlow = Math.max(this.landingGlow, 0.85);
    }

    const targetLagX = clamp(-this.vel.x * 0.088 - ax * 0.013, -0.36, 0.36);
    const targetLagY = clamp(-this.vel.y * 0.032 - ay * 0.005, -0.14, 0.14);
    this.swayVel.x += ((targetLagX - this.sway.x) * 62.0 - this.swayVel.x * 9.2) * safeDt;
    this.swayVel.y += ((targetLagY - this.sway.y) * 62.0 - this.swayVel.y * 9.2) * safeDt;
    this.sway.x = clamp(this.sway.x + this.swayVel.x * safeDt, -0.44, 0.44);
    this.sway.y = clamp(this.sway.y + this.swayVel.y * safeDt, -0.22, 0.22);

    this.landingGlow = Math.max(0, this.landingGlow - safeDt * 1.45);
    this.bloomWave = Math.max(0, this.bloomWave - safeDt * 1.35);

    return {
      state: this.state,
      pos: { ...this.pos },
      vel: { ...this.vel },
      speed: this.speed,
      scale: this.scale,
      gestureScale: this.gestureScale,
      openness: this.openness,
      growth: this.growth,
      coreEnergy: this.coreEnergy,
      presence: this.presence,
      roll: this.roll,
      sway: { ...this.sway },
      landingGlow: this.landingGlow,
      bloomWave: this.bloomWave,
      justCharged: this.justCharged,
      justBloomed: this.justBloomed,
      justRetracted: this.justRetracted,
      justDissolved: this.justDissolved,
      justFlicked: this.justFlicked,
      palmScreenUv: this.palmScreenUv,
    };
  }

  reset() {
    this.state = 'EMPTY_AR';
    this.consecutiveHits = 0;
    this.growth = 0;
    this.coreEnergy = 0;
    this.presence = 0;
    this.openness = 0;
    this.gestureScale = 1;
    this._isFistLatched = false;
    this._bloomSoundFired = false;
    this.palmScreenUv = null;
    this.rawPalmNorm = null;
    this.posFilter.reset();
    this.scaleFilter.reset();
    this.rollFilter.reset();
    this.openFilter.reset();
    this.sway = { x: 0, y: 0 };
    this.swayVel = { x: 0, y: 0 };
  }
}

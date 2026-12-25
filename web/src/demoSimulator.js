/**
 * V2 Cozy Twilight Room + Articulated Open/Close Hand Simulator for `?demo=1`.
 * Animates genuine finger curl (`openness` 0.0 clenched fist -> 1.0 wide spread fingers)
 * and outputs exact synchronized 21-point MediaPipe landmarks for every frame!
 *
 * Showcase Choreography (16.5s loop):
 *   0.0 - 1.5s  : Empty twilight room (EMPTY_AR — NO hand, NO tree!)
 *   1.5 - 3.2s  : Clenched fist enters (openness=0.05 -> FIST_CORE glowing orb!)
 *   3.2 - 5.2s  : Hand opens halfway (openness=0.45 -> progressive growth unfurling!)
 *   5.2 - 7.5s  : Hand spreads wide (openness=0.96 -> grand full luxury tree!)
 *   7.5 - 9.5s  : Fingers gently close (0.50) then spread again (0.90) -> continuous sizing
 *   9.5 - 12.2s : Brisk figure-8 wrist-flick sweep -> Starfall/Blizzard pulse + silky ribbons
 *  12.2 - 14.0s : Hand clenches into fist (0.04) -> spirals back into star-core!
 *  14.0 - 15.0s : Hand opens sharply (0.92) -> dramatic re-bloom!
 *  15.0 - 16.5s : Hand exits downward -> dissolves to stardust returning to EMPTY_AR
 */

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export class DemoSimulator {
  constructor(width = 720, height = 1280) {
    this.width = width;
    this.height = height;
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d');
    this.loopDuration = 16.5;
    this.forcedTime = null;

    this.bgCanvas = document.createElement('canvas');
    this.bgCanvas.width = width;
    this.bgCanvas.height = height;
    this._renderBackdrop(this.bgCanvas.getContext('2d'));
  }

  _renderBackdrop(ctx) {
    const w = this.width;
    const h = this.height;

    const base = ctx.createLinearGradient(0, 0, w * 0.25, h);
    base.addColorStop(0, '#0d1624');
    base.addColorStop(0.38, '#16202e');
    base.addColorStop(0.72, '#1e1b1d');
    base.addColorStop(1, '#120f10');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);

    const winGlow = ctx.createRadialGradient(w * 0.22, h * 0.18, 12, w * 0.22, h * 0.22, w * 0.85);
    winGlow.addColorStop(0, 'rgba(92, 130, 178, 0.28)');
    winGlow.addColorStop(0.45, 'rgba(42, 66, 98, 0.14)');
    winGlow.addColorStop(1, 'rgba(10, 18, 30, 0)');
    ctx.fillStyle = winGlow;
    ctx.fillRect(0, 0, w, h);

    const table = ctx.createLinearGradient(0, h * 0.72, 0, h);
    table.addColorStop(0, 'rgba(54, 34, 22, 0)');
    table.addColorStop(0.55, 'rgba(48, 29, 18, 0.42)');
    table.addColorStop(1, 'rgba(22, 14, 10, 0.78)');
    ctx.fillStyle = table;
    ctx.fillRect(0, h * 0.68, w, h * 0.32);

    ctx.save();
    ctx.filter = 'blur(42px)';
    ctx.fillStyle = 'rgba(116, 152, 198, 0.09)';
    ctx.beginPath();
    ctx.roundRect(w * 0.02, h * 0.05, w * 0.44, h * 0.36, 36);
    ctx.fill();
    ctx.restore();

    const bokehSpots = [
      [0.14, 0.25, 42, 'rgba(255, 198, 118, 0.16)'],
      [0.24, 0.31, 28, 'rgba(255, 220, 155, 0.13)'],
      [0.78, 0.18, 56, 'rgba(255, 180, 96, 0.18)'],
      [0.86, 0.28, 34, 'rgba(255, 212, 138, 0.15)'],
      [0.68, 0.36, 48, 'rgba(255, 165, 84, 0.12)'],
      [0.82, 0.45, 26, 'rgba(255, 232, 182, 0.14)'],
      [0.12, 0.52, 52, 'rgba(235, 148, 72, 0.11)'],
      [0.34, 0.47, 24, 'rgba(255, 214, 145, 0.11)'],
      [0.92, 0.58, 46, 'rgba(255, 178, 92, 0.10)'],
      [0.60, 0.21, 22, 'rgba(255, 238, 195, 0.14)'],
      [0.44, 0.14, 30, 'rgba(182, 206, 238, 0.10)'],
    ];
    for (const [bx, by, br, color] of bokehSpots) {
      const gx = bx * w;
      const gy = by * h;
      const grad = ctx.createRadialGradient(gx, gy, br * 0.1, gx, gy, br);
      grad.addColorStop(0, color);
      grad.addColorStop(0.68, color.replace(/0\.\d+\)$/, '0.07)'));
      grad.addColorStop(1, 'rgba(255, 200, 120, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(gx, gy, br, 0, Math.PI * 2);
      ctx.fill();
    }

    const img = ctx.getImageData(0, 0, w, h);
    const data = img.data;
    let seed = 424242;
    for (let i = 0; i < data.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const n = ((seed >>> 24) - 128) * 0.035;
      data[i] = Math.max(0, Math.min(255, data[i] + n));
      data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
      data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n));
    }
    ctx.putImageData(img, 0, 0);
  }

  _poseAt(tSec) {
    const t = ((tSec % this.loopDuration) + this.loopDuration) % this.loopDuration;
    if (t < 1.5 || t >= 15.6) return null;

    let x = 0.50;
    let y = 0.72;
    let scale = 1.0;
    let roll = 0.0;
    let openness = 0.05;

    if (t < 3.2) {
      const p = smoothstep(1.5, 2.5, t);
      x = lerp(0.84, 0.50, p);
      y = lerp(1.06, 0.72, p);
      roll = lerp(0.16, 0.0, p);
      openness = 0.04; // clenched fist holding golden star-core!
    } else if (t < 5.2) {
      const p = smoothstep(3.2, 5.0, t);
      openness = lerp(0.04, 0.44, p); // progressive bloom
    } else if (t < 7.5) {
      const p = smoothstep(5.2, 6.8, t);
      openness = lerp(0.44, 0.96, p); // wide spread full luxury tree
    } else if (t < 9.5) {
      const p = (t - 7.5) / 2.0;
      openness = 0.72 + Math.cos(p * Math.PI * 2.0) * 0.24; // resize demo
    } else if (t < 12.2) {
      const p = (t - 9.5) / 2.7;
      const env = smoothstep(0.0, 0.14, p) * smoothstep(1.0, 0.85, p);
      x = 0.50 + Math.sin(p * Math.PI * 2.2) * 0.28 * env;
      y = 0.70 - Math.sin(p * Math.PI * 4.4) * 0.07 * env;
      roll = Math.sin(p * Math.PI * 2.2) * 0.16 * env;
      openness = 0.88;
    } else if (t < 14.0) {
      const p = smoothstep(12.2, 12.9, t);
      openness = lerp(0.88, 0.04, p); // retract into fist!
    } else if (t < 15.0) {
      const p = smoothstep(14.0, 14.6, t);
      openness = lerp(0.04, 0.92, p); // dramatic re-bloom!
    } else {
      const p = smoothstep(15.0, 15.6, t);
      y = lerp(0.72, 1.15, p);
      openness = lerp(0.92, 0.65, p);
    }

    return { x, y, scale, roll, openness, t };
  }

  /**
   * Compute finger joint positions (local px) driven continuously by `openness` [0..1].
   */
  _fingerRig(openness) {
    const o = Math.max(0, Math.min(1, openness));
    const spread = 0.62 + o * 0.56;

    const fingerDef = [
      // index, middle, ring, pinky
      { mcp: [-34, -4], dir: [-0.26 * spread, -1.0], len: 76, w0: 32, w1: 22 },
      { mcp: [2, -10], dir: [0.02 * spread, -1.0], len: 86, w0: 34, w1: 23 },
      { mcp: [36, -4], dir: [0.24 * spread, -1.0], len: 78, w0: 32, w1: 22 },
      { mcp: [62, 10], dir: [0.46 * spread, -0.92], len: 62, w0: 28, w1: 19 },
    ];

    const fingers = fingerDef.map((f) => {
      const dl = Math.hypot(f.dir[0], f.dir[1]);
      const ux = f.dir[0] / dl;
      const uy = f.dir[1] / dl;
      // When clenched (o->0), fingers curl down & inward onto the palm
      const reach = lerp(0.24, 1.0, Math.pow(o, 0.78));
      const curlY = lerp(26, 0, o);
      const pip = [f.mcp[0] + ux * f.len * 0.52 * reach, f.mcp[1] + uy * f.len * 0.52 * reach + curlY * 0.25];
      const dip = [f.mcp[0] + ux * f.len * 0.80 * reach, f.mcp[1] + uy * f.len * 0.80 * reach + curlY * 0.65];
      const tip = [f.mcp[0] + ux * f.len * reach, f.mcp[1] + uy * f.len * reach + curlY];
      return { mcp: f.mcp, pip, dip, tip, w0: f.w0, w1: f.w1 };
    });

    // Thumb folds across palm in fist, extends out wide when open
    const thumb = {
      cmc: [-44, 52],
      mcp: [lerp(-38, -68, o), lerp(40, 28, o)],
      ip: [lerp(-18, -94, o), lerp(28, 6, o)],
      tip: [lerp(2, -118, o), lerp(24, -14, o)],
      w0: 42,
      w1: 27,
    };

    return { fingers, thumb };
  }

  _drawHand(ctx, pose) {
    const w = this.width;
    const h = this.height;
    const cx = pose.x * w;
    const cy = pose.y * h;
    const s = pose.scale * (w / 720);
    const rig = this._fingerRig(pose.openness);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(pose.roll);
    ctx.scale(s, s);

    const strokeLimb = (pts, widthStart, widthEnd, grad) => {
      const steps = 14;
      const left = [];
      const right = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const it = 1 - t;
        const x = it * it * pts[0][0] + 2 * it * t * pts[1][0] + t * t * pts[2][0];
        const y = it * it * pts[0][1] + 2 * it * t * pts[1][1] + t * t * pts[2][1];
        const tx = 2 * it * (pts[1][0] - pts[0][0]) + 2 * t * (pts[2][0] - pts[1][0]);
        const ty = 2 * it * (pts[1][1] - pts[0][1]) + 2 * t * (pts[2][1] - pts[1][1]);
        const tl = Math.max(1e-4, Math.hypot(tx, ty));
        const nx = -ty / tl;
        const ny = tx / tl;
        const r = (widthStart * (1 - t) + widthEnd * t) * 0.5;
        left.push([x + nx * r, y + ny * r]);
        right.push([x - nx * r, y - ny * r]);
      }
      ctx.beginPath();
      ctx.moveTo(left[0][0], left[0][1]);
      for (let i = 1; i < left.length; i++) ctx.lineTo(left[i][0], left[i][1]);
      const ex = pts[2][0], ey = pts[2][1];
      const eAng = Math.atan2(pts[2][1] - pts[1][1], pts[2][0] - pts[1][0]);
      ctx.arc(ex, ey, widthEnd * 0.5, eAng - Math.PI * 0.5, eAng + Math.PI * 0.5, false);
      for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
    };

    const shGrad = ctx.createRadialGradient(0, 88, 16, 0, 96, 170);
    shGrad.addColorStop(0, 'rgba(5, 3, 4, 0.34)');
    shGrad.addColorStop(1, 'rgba(5, 3, 4, 0)');
    ctx.fillStyle = shGrad;
    ctx.beginPath();
    ctx.ellipse(0, 96, 170, 90, 0, 0, Math.PI * 2);
    ctx.fill();

    // Forearm & sweater cuff
    const armGrad = ctx.createLinearGradient(-64, 150, 66, 150);
    armGrad.addColorStop(0, '#6e4736');
    armGrad.addColorStop(0.28, '#ab785c');
    armGrad.addColorStop(0.56, '#c89575');
    armGrad.addColorStop(0.84, '#9b6a50');
    armGrad.addColorStop(1, '#5d3b2d');
    ctx.beginPath();
    ctx.moveTo(-44, 58);
    ctx.bezierCurveTo(-50, 128, -56, 200, -64, 340);
    ctx.lineTo(62, 340);
    ctx.bezierCurveTo(54, 200, 48, 128, 44, 58);
    ctx.closePath();
    ctx.fillStyle = armGrad;
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-74, 214);
    ctx.quadraticCurveTo(0, 200, 74, 214);
    ctx.lineTo(86, 540);
    ctx.lineTo(-86, 540);
    ctx.closePath();
    const cuffGrad = ctx.createLinearGradient(-76, 220, 76, 260);
    cuffGrad.addColorStop(0, '#141a24');
    cuffGrad.addColorStop(0.38, '#2b3446');
    cuffGrad.addColorStop(0.75, '#1d2432');
    cuffGrad.addColorStop(1, '#0e131b');
    ctx.fillStyle = cuffGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(14, 18, 26, 0.38)';
    ctx.lineWidth = 3;
    for (let rx = -62; rx <= 62; rx += 14) {
      ctx.beginPath();
      ctx.moveTo(rx, 210);
      ctx.lineTo(rx * 1.12, 460);
      ctx.stroke();
    }
    ctx.restore();

    // Extended fingers (drawn behind palm when open)
    if (pose.openness >= 0.18) {
      for (const f of rig.fingers) {
        const fg = ctx.createLinearGradient(f.mcp[0] - 16, f.mcp[1], f.tip[0] + 16, f.tip[1]);
        fg.addColorStop(0, '#8d5d46');
        fg.addColorStop(0.5, '#c89575');
        fg.addColorStop(1, '#e1ae8b');
        strokeLimb([f.mcp, f.pip, f.tip], f.w0, f.w1, fg);
      }
    }

    // Palm body
    const palmGrad = ctx.createRadialGradient(-4, -2, 8, 2, 26, 98);
    palmGrad.addColorStop(0, '#f0c8a0');
    palmGrad.addColorStop(0.32, '#d6a481');
    palmGrad.addColorStop(0.68, '#b37d5f');
    palmGrad.addColorStop(1, '#794d38');
    ctx.beginPath();
    ctx.moveTo(-45, 72);
    ctx.bezierCurveTo(-76, 54, -76, 14, -52, -6);
    ctx.bezierCurveTo(-24, -18, 26, -20, 58, -4);
    ctx.bezierCurveTo(84, 12, 84, 54, 46, 74);
    ctx.bezierCurveTo(22, 86, -20, 86, -45, 72);
    ctx.closePath();
    ctx.fillStyle = palmGrad;
    ctx.fill();

    // Curled knuckles drawn on top of palm when clenched into a fist
    if (pose.openness < 0.32) {
      const fistA = Math.min(1, (0.32 - pose.openness) / 0.22);
      ctx.save();
      ctx.globalAlpha = fistA;
      for (const f of rig.fingers) {
        const kg = ctx.createRadialGradient(f.mcp[0], f.mcp[1] + 22, 4, f.mcp[0], f.mcp[1] + 26, 22);
        kg.addColorStop(0, '#e3b38e');
        kg.addColorStop(1, '#a97356');
        ctx.fillStyle = kg;
        ctx.beginPath();
        ctx.ellipse(f.mcp[0] * 0.88, 12, 19, 26, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Soft feathered thumb-base mound seamlessly melting into palm skin (zero visible arc edge!)
    const thumbMound = ctx.createRadialGradient(-34, 42, 4, -34, 42, 42);
    thumbMound.addColorStop(0, 'rgba(218, 168, 134, 0.85)');
    thumbMound.addColorStop(0.55, 'rgba(182, 128, 98, 0.35)');
    thumbMound.addColorStop(1, 'rgba(140, 90, 65, 0)');
    ctx.fillStyle = thumbMound;
    ctx.beginPath();
    ctx.ellipse(-34, 42, 42, 36, -0.35, 0, Math.PI * 2);
    ctx.fill();

    // Thumb (tapered softly from palm side so zero harsh rectangular base edge!)
    const tg = ctx.createLinearGradient(rig.thumb.cmc[0], rig.thumb.cmc[1], rig.thumb.tip[0], rig.thumb.tip[1]);
    tg.addColorStop(0, '#b98263');
    tg.addColorStop(0.45, '#d4a180');
    tg.addColorStop(1, '#e6b895');
    strokeLimb([[-34, 44], rig.thumb.mcp, rig.thumb.tip], 36, 25, tg);

    // Subtle creases & warm reflection
    ctx.strokeStyle = 'rgba(104, 58, 39, 0.24)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-34, 16);
    ctx.quadraticCurveTo(6, 26, 48, 12);
    ctx.stroke();

    const pool = ctx.createRadialGradient(0, 6, 4, 0, 12, 76);
    pool.addColorStop(0, 'rgba(255, 226, 158, 0.44)');
    pool.addColorStop(0.48, 'rgba(255, 186, 92, 0.16)');
    pool.addColorStop(1, 'rgba(255, 165, 68, 0)');
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.ellipse(0, 12, 76, 40, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _makeLandmarks(pose) {
    const cx = pose.x;
    const cy = pose.y;
    const cos = Math.cos(pose.roll);
    const sin = Math.sin(pose.roll);
    const sx = pose.scale / 720;
    const sy = pose.scale / 1280;
    const rig = this._fingerRig(pose.openness);

    const pt = (lx, ly) => {
      const rx = lx * cos - ly * sin;
      const ry = lx * sin + ly * cos;
      return { x: cx + rx * sx, y: cy + ry * sy, z: 0 };
    };

    const lm = new Array(21);
    lm[0] = pt(-4, 78);
    lm[1] = pt(rig.thumb.cmc[0], rig.thumb.cmc[1]);
    lm[2] = pt(rig.thumb.mcp[0], rig.thumb.mcp[1]);
    lm[3] = pt(rig.thumb.ip[0], rig.thumb.ip[1]);
    lm[4] = pt(rig.thumb.tip[0], rig.thumb.tip[1]);

    rig.fingers.forEach((f, idx) => {
      const base = 5 + idx * 4;
      lm[base] = pt(f.mcp[0], f.mcp[1]);
      lm[base + 1] = pt(f.pip[0], f.pip[1]);
      lm[base + 2] = pt(f.dip[0], f.dip[1]);
      lm[base + 3] = pt(f.tip[0], f.tip[1]);
    });

    return lm;
  }

  renderFrame(elapsedSec) {
    const t = this.forcedTime !== null ? this.forcedTime : elapsedSec;
    this.ctx.drawImage(this.bgCanvas, 0, 0);
    const pose = this._poseAt(t);
    if (!pose) return null;
    this._drawHand(this.ctx, pose);
    return {
      landmarks: this._makeLandmarks(pose),
      handedness: 'Right',
      score: 0.99,
      isDemo: true,
    };
  }
}

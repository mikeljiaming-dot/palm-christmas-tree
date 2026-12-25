/**
 * Motion Trail Ribbons, Scattered Sparkling Stars & Dual-Layer Crystalline Snowflakes.
 *
 * - 3 silky billboarded warm champagne-gold light ribbons attached to crown & flanks,
 *   velocity-gated so they stay whisper-clean at rest and bloom into luminous arcs when moving.
 * - 480-particle kinetic star pool drawn with analytical 4/6-point sparkling star SDFs.
 * - 180 ambient atmospheric bokeh snowflakes drifting across camera space.
 * - 200 motion-shed 6-fold hexagonal branched frost snowflakes tumbling off moving boughs.
 */

import * as THREE from 'three';

const TRAIL_POINTS = 34;
const RIBBON_SEGMENTS = 84;
const STAR_POOL = 520;
const AMBIENT_SNOW = 190;
const WAKE_SNOW = 220;

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Evaluate Catmull-Rom spline position/scalar at parameter t in [0, 1] over an array of nodes.
 */
function catmullRomVec3(out, nodes, count, t) {
  const scaled = Math.max(0, Math.min(count - 1 - 1e-4, t * (count - 1)));
  const i = Math.floor(scaled);
  const f = scaled - i;
  const p0 = nodes[Math.max(0, i - 1)];
  const p1 = nodes[i];
  const p2 = nodes[Math.min(count - 1, i + 1)];
  const p3 = nodes[Math.min(count - 1, i + 2)];
  const f2 = f * f;
  const f3 = f2 * f;

  out.x = 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * f + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * f2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * f3);
  out.y = 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * f + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * f2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * f3);
  out.z = 0.5 * ((2 * p1.z) + (-p0.z + p2.z) * f + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * f2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * f3);
  return out;
}

class SilkyRibbon {
  constructor(maxPoints, baseWidth, colorHex, opacityBoost) {
    this.maxPoints = maxPoints;
    this.renderSegs = RIBBON_SEGMENTS;
    this.baseWidth = baseWidth;
    this.opacityBoost = opacityBoost;
    this.nodes = [];
    this.speeds = [];
    this.smoothNodes = [];
    for (let i = 0; i < maxPoints; i++) {
      this.nodes.push(new THREE.Vector3());
      this.speeds.push(0);
    }
    for (let i = 0; i < this.renderSegs; i++) {
      this.smoothNodes.push(new THREE.Vector3());
    }
    this.initialized = false;
    this.sampleAccum = 0;

    const vertCount = this.renderSegs * 2;
    this.positions = new Float32Array(vertCount * 3);
    this.uvs = new Float32Array(vertCount * 2);
    this.energy = new Float32Array(vertCount);
    const indices = [];

    for (let i = 0; i < this.renderSegs; i++) {
      const t = i / (this.renderSegs - 1);
      this.uvs[i * 4] = t;
      this.uvs[i * 4 + 1] = 0;
      this.uvs[i * 4 + 2] = t;
      this.uvs[i * 4 + 3] = 1;
      if (i < this.renderSegs - 1) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(this.uvs, 2));
    this.geometry.setAttribute('aEnergy', new THREE.BufferAttribute(this.energy, 1));
    this.geometry.setIndex(indices);

    this.uniforms = {
      uColor: { value: new THREE.Color(colorHex) },
      uTime: { value: 0 },
      uBoost: { value: opacityBoost },
      uPresence: { value: 1 },
    };

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute float aEnergy;
        varying vec2 vUv;
        varying float vEnergy;
        void main() {
          vUv = uv;
          vEnergy = aEnergy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform vec3 uColor;
        uniform float uTime;
        uniform float uBoost;
        uniform float uPresence;
        varying vec2 vUv;
        varying float vEnergy;
        void main() {
          // Dual-layer silk ribbon: crisp luminous core + wide buttery champagne aura
          float v = vUv.y * 2.0 - 1.0;
          float av = abs(v);
          float aura = exp(-v * v * 4.2) * 0.58;
          float core = exp(-v * v * 28.0) * 1.15;
          float filament = (0.76 + 0.24 * sin(v * 9.0 + vUv.x * 28.0 - uTime * 9.0));
          // Silky comet taper: bright at attachment, long atmospheric fade at tail
          float headFade = smoothstep(0.0, 0.06, vUv.x);
          float tailFade = pow(1.0 - vUv.x, 1.38);
          float energyAlpha = smoothstep(0.06, 0.52, vEnergy);
          // Delicate golden shimmer dust woven along the ribbon tail
          float shimmer = 0.85 + 0.15 * sin(vUv.x * 46.0 - uTime * 11.0);
          float alpha = (aura + core) * filament * shimmer * headFade * tailFade * energyAlpha * uBoost * uPresence;
          if (alpha < 0.003 || av > 0.99) discard;
          vec3 col = mix(uColor, vec3(1.0, 0.97, 0.86), clamp(core * 0.72, 0.0, 1.0));
          gl_FragColor = vec4(col * alpha, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;

    this._tmpDir = new THREE.Vector3();
    this._tmpSide = new THREE.Vector3();
    this._tmpCam = new THREE.Vector3(0, 0, 1);
  }

  reset(pos) {
    for (let i = 0; i < this.maxPoints; i++) {
      this.nodes[i].copy(pos);
      this.speeds[i] = 0;
    }
    for (let i = 0; i < this.renderSegs; i++) {
      this.smoothNodes[i].copy(pos);
    }
    this.sampleAccum = 0;
    this.initialized = true;
  }

  step(headPos, speed, dt, scale, nowSec) {
    if (!this.initialized) {
      this.reset(headPos);
      return;
    }

    // Distance/time-gated sampling prevents jagged kinks when frame rate hiccups
    const stepInterval = 1 / 48;
    this.sampleAccum += dt;
    while (this.sampleAccum >= stepInterval) {
      this.sampleAccum -= stepInterval;
      for (let i = this.maxPoints - 1; i > 0; i--) {
        this.nodes[i].copy(this.nodes[i - 1]);
        this.nodes[i].y += stepInterval * 0.075;
        this.speeds[i] = this.speeds[i - 1] * Math.exp(-stepInterval * 1.45);
      }
      // Subtle low-pass smoothing on new control point to eliminate micro-jagged corners
      this.nodes[0].lerpVectors(this.nodes[1], headPos, 0.72);
      this.speeds[0] = Math.max(speed, this.speeds[1] * 0.9);
    }
    // Always pin the very first node cleanly to the live anchor
    this.nodes[0].copy(headPos);
    this.speeds[0] = this.speeds[0] * 0.75 + speed * 0.25;

    // Strong relaxation passes turn even sudden reversals into silky sweeping S-curves
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 1; i < this.maxPoints - 1; i++) {
        this.nodes[i].x = this.nodes[i].x * 0.72 + (this.nodes[i - 1].x + this.nodes[i + 1].x) * 0.14;
        this.nodes[i].y = this.nodes[i].y * 0.72 + (this.nodes[i - 1].y + this.nodes[i + 1].y) * 0.14;
        this.nodes[i].z = this.nodes[i].z * 0.72 + (this.nodes[i - 1].z + this.nodes[i + 1].z) * 0.14;
      }
    }

    // Resample via Catmull-Rom spline into smooth high-res ribbon geometry
    for (let i = 0; i < this.renderSegs; i++) {
      const t = i / (this.renderSegs - 1);
      catmullRomVec3(this.smoothNodes[i], this.nodes, this.maxPoints, t);
    }

    // Smooth history tangents & apply curvature-aware width taper + continuous side normal
    // so rapid 180-degree reversals NEVER produce twisted bowtie triangles!
    let prevSideX = 0;
    let prevSideY = 1;
    let hasPrevSide = false;

    for (let i = 0; i < this.renderSegs; i++) {
      const p = this.smoothNodes[i];
      let d1x = 1, d1y = 0;
      let d2x = 1, d2y = 0;
      let turnSharpness = 0;

      if (i === 0) {
        this._tmpDir.subVectors(this.smoothNodes[0], this.smoothNodes[1]);
      } else if (i === this.renderSegs - 1) {
        this._tmpDir.subVectors(this.smoothNodes[i - 1], this.smoothNodes[i]);
      } else {
        d1x = this.smoothNodes[i - 1].x - p.x;
        d1y = this.smoothNodes[i - 1].y - p.y;
        const l1 = Math.hypot(d1x, d1y);
        d2x = p.x - this.smoothNodes[i + 1].x;
        d2y = p.y - this.smoothNodes[i + 1].y;
        const l2 = Math.hypot(d2x, d2y);
        if (l1 > 1e-5 && l2 > 1e-5) {
          d1x /= l1; d1y /= l1;
          d2x /= l2; d2y /= l2;
          const dotTurn = d1x * d2x + d1y * d2y;
          turnSharpness = Math.max(0, Math.min(1, (0.75 - dotTurn) / 1.4));
        }
        this._tmpDir.subVectors(this.smoothNodes[i - 1], this.smoothNodes[i + 1]);
      }

      if (this._tmpDir.lengthSq() < 1e-8) {
        this._tmpDir.set(1, 0, 0);
      } else {
        this._tmpDir.normalize();
      }
      this._tmpSide.crossVectors(this._tmpDir, this._tmpCam);
      if (this._tmpSide.lengthSq() < 1e-8) {
        this._tmpSide.set(0, 1, 0);
      } else {
        this._tmpSide.normalize();
      }

      // Parallel-transport sign continuity prevents sudden 180-deg flip twists
      if (hasPrevSide && (this._tmpSide.x * prevSideX + this._tmpSide.y * prevSideY) < 0) {
        this._tmpSide.negate();
      }
      prevSideX = this._tmpSide.x;
      prevSideY = this._tmpSide.y;
      hasPrevSide = true;

      const t = i / (this.renderSegs - 1);
      const sFloat = t * (this.maxPoints - 1);
      const si = Math.floor(sFloat);
      const sf = sFloat - si;
      const e = this.speeds[si] * (1 - sf) + this.speeds[Math.min(this.maxPoints - 1, si + 1)] * sf;

      const speedW = Math.min(1.85, Math.max(0.32, e * 0.78));
      const profile = Math.pow(1.0 - t, 0.76) * (0.65 + 0.35 * Math.sin(t * Math.PI));
      // Gracefully taper ribbon width to a silky thread around hairpin turns
      const curveTaper = 1.0 - turnSharpness * 0.78;
      const halfW = this.baseWidth * scale * profile * speedW * curveTaper * 0.5;

      const idx = i * 6;
      this.positions[idx] = p.x - this._tmpSide.x * halfW;
      this.positions[idx + 1] = p.y - this._tmpSide.y * halfW;
      this.positions[idx + 2] = p.z - this._tmpSide.z * halfW;
      this.positions[idx + 3] = p.x + this._tmpSide.x * halfW;
      this.positions[idx + 4] = p.y + this._tmpSide.y * halfW;
      this.positions[idx + 5] = p.z + this._tmpSide.z * halfW;

      this.energy[i * 2] = e;
      this.energy[i * 2 + 1] = e;
    }

    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.aEnergy.needsUpdate = true;
    this.uniforms.uTime.value = nowSec;
  }

  setPresence(v) {
    this.uniforms.uPresence.value = v;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

export class TrailSystem {
  constructor() {
    this.root = new THREE.Group();
    this.anchorsBuf = [];
    this.tmpVec = new THREE.Vector3();
    this.emitAccumStar = 0;
    this.emitAccumSnow = 0;

    // 1. Silky champagne-gold motion ribbons (wider soft bloom, smoother curves, more responsive)
    this.ribbons = [
      new SilkyRibbon(TRAIL_POINTS, 0.29, '#ffd77a', 1.05),  // crown star ribbon
      new SilkyRibbon(TRAIL_POINTS, 0.20, '#ffb952', 0.85),  // upper garland ribbon
      new SilkyRibbon(TRAIL_POINTS, 0.16, '#ffecc2', 0.72),  // lower skirt wisp
    ];
    for (const r of this.ribbons) {
      this.root.add(r.mesh);
    }

    // 2. Scattered kinetic 4/6-point sparkling stars
    this._initStarPool();

    // 3. Ambient depth-of-field atmospheric snow
    this._initAmbientSnow();

    // 4. Motion-shed 6-fold hexagonal crystalline snowflakes
    this._initWakeSnow();

    this.themeStars = [
      new THREE.Color('#ffd97c'),
      new THREE.Color('#fff6e0'),
      new THREE.Color('#ffb658'),
    ];
  }

  applyTheme(theme) {
    if (!theme) return;
    if (theme.ribbons) {
      for (let i = 0; i < this.ribbons.length; i++) {
        this.ribbons[i].uniforms.uColor.value.set(theme.ribbons[i % theme.ribbons.length]);
      }
    }
    if (theme.stars) {
      this.themeStars = theme.stars.map((hex) => new THREE.Color(hex));
    }
    if (theme.snowTint && this.ambientSnow?.material?.uniforms?.uTint) {
      this.ambientSnow.material.uniforms.uTint.value.set(theme.snowTint);
    }
    if (theme.snowTint && this.wakeSnow?.material?.uniforms?.uTint) {
      this.wakeSnow.material.uniforms.uTint.value.set(theme.snowTint);
    }
  }

  _initStarPool() {
    this.starCursor = 0;
    this.starPos = new Float32Array(STAR_POOL * 3);
    this.starVel = new Float32Array(STAR_POOL * 3);
    this.starLife = new Float32Array(STAR_POOL);     // 0 = dead
    this.starMaxLife = new Float32Array(STAR_POOL);
    this.starSize = new Float32Array(STAR_POOL);
    this.starSeed = new Float32Array(STAR_POOL);
    this.starCol = new Float32Array(STAR_POOL * 3);

    this.starGeom = new THREE.BufferGeometry();
    this.starGeom.setAttribute('position', new THREE.BufferAttribute(this.starPos, 3));
    this.starGeom.setAttribute('aLifeNorm', new THREE.BufferAttribute(new Float32Array(STAR_POOL), 1));
    this.starGeom.setAttribute('aSize', new THREE.BufferAttribute(this.starSize, 1));
    this.starGeom.setAttribute('aSeed', new THREE.BufferAttribute(this.starSeed, 1));
    this.starGeom.setAttribute('aColor', new THREE.BufferAttribute(this.starCol, 3));

    this.starUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uPresence: { value: 1 },
    };

    this.starMat = new THREE.ShaderMaterial({
      uniforms: this.starUniforms,
      vertexShader: /* glsl */ `
        attribute float aLifeNorm;
        attribute float aSize;
        attribute float aSeed;
        attribute vec3 aColor;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vLife;
        varying float vSeed;
        varying vec3 vColor;
        void main() {
          vLife = aLifeNorm;
          vSeed = aSeed;
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float twinkle = 0.65 + 0.35 * sin(uTime * (6.2 + aSeed * 5.0) + aSeed * 40.0);
          float pop = smoothstep(0.0, 0.14, aLifeNorm) * smoothstep(1.0, 0.22, aLifeNorm);
          // Generous sprite canvas (2.5x) so pinpoint rays fade gracefully to 0 before the quad edge
          float sz = aSize * 2.45 * pop * (0.85 + 0.28 * twinkle) * uPixelRatio * (3.4 / max(1.0, -mv.z));
          gl_PointSize = aLifeNorm > 0.001 ? clamp(sz, 0.0, 84.0 * uPixelRatio) : 0.0;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime;
        uniform float uPresence;
        varying float vLife;
        varying float vSeed;
        varying vec3 vColor;
        void main() {
          if (vLife <= 0.001) discard;
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float r = length(p);
          if (r > 0.98) discard;

          float rot = vSeed * 6.28318 + uTime * (vSeed - 0.5) * 1.1;
          float s = sin(rot), c = cos(rot);
          vec2 q = vec2(p.x * c - p.y * s, p.x * s + p.y * c);

          // Razor-slender needle-point 4-point star using exact cross-ray falloff (zero blocky squares!)
          float ax = abs(q.x), ay = abs(q.y);
          float rayH = smoothstep(0.14 * (1.0 - ax) + 0.015, 0.0, ay) * pow(max(0.0, 1.0 - ax / 0.88), 1.9);
          float rayV = smoothstep(0.14 * (1.0 - ay) + 0.015, 0.0, ax) * pow(max(0.0, 1.0 - ay / 0.88), 1.9);
          float star = (rayH + rayV) * 0.95;

          // Subtle diagonal secondary wisps on ~40% of stars for variety
          if (vSeed > 0.60) {
            vec2 d = vec2(q.x * 0.7071 - q.y * 0.7071, q.x * 0.7071 + q.y * 0.7071);
            float dx = abs(d.x), dy = abs(d.y);
            float dH = smoothstep(0.09 * (1.0 - dx) + 0.012, 0.0, dy) * pow(max(0.0, 1.0 - dx / 0.58), 2.1);
            float dV = smoothstep(0.09 * (1.0 - dy) + 0.012, 0.0, dx) * pow(max(0.0, 1.0 - dy / 0.58), 2.1);
            star += (dH + dV) * 0.55;
          }

          // Pinpoint jewel center + very delicate radial warmth
          float core = exp(-r * r * 62.0) * 0.85;
          float halo = exp(-r * r * 10.5) * 0.16;
          float edgeMask = smoothstep(0.96, 0.42, r);
          float fade = smoothstep(0.0, 0.14, vLife) * smoothstep(1.0, 0.18, vLife);
          float a = clamp((star * 0.82 + core + halo) * edgeMask * fade * uPresence, 0.0, 0.95);
          vec3 col = mix(vColor, vec3(1.0, 0.97, 0.88), clamp(core * 0.9 + star * 0.25, 0.0, 1.0));
          gl_FragColor = vec4(col * a, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.starPoints = new THREE.Points(this.starGeom, this.starMat);
    this.starPoints.frustumCulled = false;
    this.starPoints.renderOrder = 11;
    this.root.add(this.starPoints);
  }

  _initAmbientSnow() {
    const rng = seededRand(90210);
    const pos = new Float32Array(AMBIENT_SNOW * 3);
    const seed = new Float32Array(AMBIENT_SNOW * 3);
    for (let i = 0; i < AMBIENT_SNOW; i++) {
      pos[i * 3] = (rng() - 0.5) * 5.2;
      pos[i * 3 + 1] = (rng() - 0.5) * 6.8;
      pos[i * 3 + 2] = -2.2 + rng() * 3.4; // depth variance
      seed[i * 3] = rng();                    // phase
      seed[i * 3 + 1] = 0.45 + rng() * 0.85;  // speed
      seed[i * 3 + 2] = rng();                // size / bokeh type
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geom.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));

    this.ambientUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uWind: { value: 0 },
      uPresence: { value: 1 },
      uTint: { value: new THREE.Color('#edf4ff') },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.ambientUniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aSeed;
        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uWind;
        varying float vSeed;
        varying float vSoft;
        void main() {
          vec3 p = position;
          float h = 7.2;
          float fall = mod(p.y - uTime * (0.28 + 0.34 * aSeed.y) + h * 0.5, h) - h * 0.5;
          p.y = fall;
          p.x += sin(uTime * (0.45 + 0.5 * aSeed.y) + aSeed.x * 12.0) * 0.28 + uWind * (0.2 + aSeed.z * 0.5);
          p.x = mod(p.x + 2.8, 5.6) - 2.8;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vSeed = aSeed.x;
          // Closer particles feel softly out-of-focus like lens bokeh snow
          vSoft = smoothstep(-1.0, 1.1, position.z);
          float baseSz = mix(6.5, 22.0, pow(aSeed.z, 1.8));
          gl_PointSize = baseSz * uPixelRatio * (3.4 / max(0.8, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime;
        uniform float uPresence;
        uniform vec3 uTint;
        varying float vSeed;
        varying float vSoft;
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;
          // Blend between delicate hexagonal crystal & soft bokeh disc
          float ang = atan(p.y, p.x) + vSeed * 6.283 + uTime * (vSeed - 0.5) * 0.9;
          float hex = cos(ang * 6.0) * 0.5 + 0.5;
          float crystal = exp(-r * r * 9.0) * (0.65 + 0.45 * pow(hex, 2.5));
          float bokeh = smoothstep(1.0, 0.2, r) * (0.42 + 0.12 * smoothstep(0.6, 0.8, r));
          float a = mix(crystal, bokeh, vSoft * 0.72) * mix(0.45, 0.28, vSoft) * uPresence;
          gl_FragColor = vec4(uTint * a, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.ambientSnow = new THREE.Points(geom, mat);
    this.ambientSnow.frustumCulled = false;
    this.ambientSnow.renderOrder = 2;
    this.root.add(this.ambientSnow);
  }

  _initWakeSnow() {
    this.snowCursor = 0;
    this.snowPos = new Float32Array(WAKE_SNOW * 3);
    this.snowVel = new Float32Array(WAKE_SNOW * 3);
    this.snowLife = new Float32Array(WAKE_SNOW);
    this.snowMaxLife = new Float32Array(WAKE_SNOW);
    this.snowSize = new Float32Array(WAKE_SNOW);
    this.snowSeed = new Float32Array(WAKE_SNOW);

    this.snowGeom = new THREE.BufferGeometry();
    this.snowGeom.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3));
    this.snowGeom.setAttribute('aLifeNorm', new THREE.BufferAttribute(new Float32Array(WAKE_SNOW), 1));
    this.snowGeom.setAttribute('aSize', new THREE.BufferAttribute(this.snowSize, 1));
    this.snowGeom.setAttribute('aSeed', new THREE.BufferAttribute(this.snowSeed, 1));

    this.snowUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uPresence: { value: 1 },
      uTint: { value: new THREE.Color('#edf4ff') },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.snowUniforms,
      vertexShader: /* glsl */ `
        attribute float aLifeNorm;
        attribute float aSize;
        attribute float aSeed;
        uniform float uPixelRatio;
        varying float vLife;
        varying float vSeed;
        void main() {
          vLife = aLifeNorm;
          vSeed = aSeed;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float pop = smoothstep(0.0, 0.14, aLifeNorm) * smoothstep(1.0, 0.18, aLifeNorm);
          gl_PointSize = aLifeNorm > 0.001 ? aSize * pop * uPixelRatio * (3.2 / max(1.0, -mv.z)) : 0.0;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime;
        uniform float uPresence;
        uniform vec3 uTint;
        varying float vLife;
        varying float vSeed;
        void main() {
          if (vLife <= 0.001) discard;
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;

          float ang = atan(p.y, p.x) + vSeed * 6.28318 + uTime * (vSeed - 0.5) * 1.9;
          // Crisp 6-fold branched crystalline snowflake SDF
          float spoke = pow(max(0.0, abs(cos(ang * 3.0))), 16.0);
          float branchAng = abs(sin((r * 7.5) * 3.14159));
          float arms = spoke * smoothstep(0.92, 0.08, r);
          float subBranches = pow(max(0.0, abs(cos(ang * 3.0 + 0.12))), 8.0) * smoothstep(0.25, 0.72, r) * branchAng * 0.45;
          float center = exp(-r * r * 26.0) * 0.9;
          float shape = clamp(arms * 0.95 + subBranches + center, 0.0, 1.0);
          float fade = smoothstep(0.0, 0.12, vLife) * smoothstep(1.0, 0.16, vLife);
          float a = shape * fade * 0.92 * uPresence;
          vec3 col = mix(uTint, vec3(1.0, 0.99, 0.95), center * 0.5);
          gl_FragColor = vec4(col * a, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.wakeSnow = new THREE.Points(this.snowGeom, mat);
    this.wakeSnow.frustumCulled = false;
    this.wakeSnow.renderOrder = 10;
    this.root.add(this.wakeSnow);
  }

  _spawnStar(origin, velX, velY, scale, speedBoost = 1) {
    const i = this.starCursor;
    this.starCursor = (this.starCursor + 1) % STAR_POOL;

    this.starPos[i * 3] = origin.x + (Math.random() - 0.5) * 0.08 * scale;
    this.starPos[i * 3 + 1] = origin.y + (Math.random() - 0.5) * 0.08 * scale;
    this.starPos[i * 3 + 2] = origin.z + (Math.random() - 0.5) * 0.08 * scale;

    this.starVel[i * 3] = -velX * (0.12 + Math.random() * 0.25) + (Math.random() - 0.5) * 0.55 * speedBoost;
    this.starVel[i * 3 + 1] = -velY * (0.10 + Math.random() * 0.20) + (0.05 + Math.random() * 0.48) * speedBoost;
    this.starVel[i * 3 + 2] = (Math.random() - 0.5) * 0.35;

    const maxL = 0.65 + Math.random() * 1.15;
    this.starLife[i] = maxL;
    this.starMaxLife[i] = maxL;
    this.starSize[i] = (14 + Math.random() * 24) * Math.min(1.3, Math.max(0.75, scale));
    this.starSeed[i] = Math.random();

    // Theme-harmonized sparkling star colors
    const roll = Math.random();
    const palette = this.themeStars;
    const c = roll < 0.52 ? palette[0] : roll < 0.86 ? palette[1] : palette[2];
    this.starCol[i * 3] = c.r;
    this.starCol[i * 3 + 1] = c.g;
    this.starCol[i * 3 + 2] = c.b;
  }

  _spawnSnowflake(origin, velX, velY, scale) {
    const i = this.snowCursor;
    this.snowCursor = (this.snowCursor + 1) % WAKE_SNOW;

    this.snowPos[i * 3] = origin.x + (Math.random() - 0.5) * 0.12 * scale;
    this.snowPos[i * 3 + 1] = origin.y + (Math.random() - 0.5) * 0.10 * scale;
    this.snowPos[i * 3 + 2] = origin.z + (Math.random() - 0.5) * 0.12 * scale;

    this.snowVel[i * 3] = -velX * (0.08 + Math.random() * 0.18) + (Math.random() - 0.5) * 0.45;
    this.snowVel[i * 3 + 1] = -velY * 0.08 - (0.12 + Math.random() * 0.32);
    this.snowVel[i * 3 + 2] = (Math.random() - 0.5) * 0.25;

    const maxL = 1.15 + Math.random() * 1.55;
    this.snowLife[i] = maxL;
    this.snowMaxLife[i] = maxL;
    this.snowSize[i] = (19 + Math.random() * 26) * Math.min(1.3, Math.max(0.75, scale));
    this.snowSeed[i] = Math.random();
  }

  burstBloom(tree, pos, scale) {
    // Expanding ring of bright stars + snow erupting from palm as tree blooms open
    for (let i = 0; i < 64; i++) {
      const ang = (i / 64) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
      const spd = 0.85 + Math.random() * 1.15;
      this.tmpVec.set(pos.x + Math.cos(ang) * 0.12 * scale, pos.y + 0.14 * scale + Math.random() * 0.35 * scale, pos.z);
      this._spawnStar(this.tmpVec, -Math.cos(ang) * spd * 3.2, -Math.sin(ang) * spd * 1.6 - 0.4, scale, 1.45);
    }
    for (let i = 0; i < 32; i++) {
      tree.sampleSilhouetteWorld(this.tmpVec);
      this._spawnSnowflake(this.tmpVec, (Math.random() - 0.5) * 1.2, 0.25, scale);
    }
  }

  burstRetract(pos, scale) {
    // Swirling collapse sparkles drawn inward toward the clenched fist core
    for (let i = 0; i < 36; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = (0.35 + Math.random() * 0.55) * scale;
      const origin = this.tmpVec.set(pos.x + Math.cos(ang) * rad, pos.y + 0.15 + Math.random() * 1.1 * scale, pos.z);
      this._spawnStar(origin, Math.cos(ang) * 3.8, (origin.y - pos.y) * 2.4, scale * 0.9, 0.85);
    }
  }

  burstDissolve(tree, scale) {
    for (let i = 0; i < 48; i++) {
      tree.sampleSilhouetteWorld(this.tmpVec);
      this._spawnStar(this.tmpVec, (Math.random() - 0.5) * 0.7, -0.8, scale, 1.1);
    }
    for (let i = 0; i < 28; i++) {
      tree.sampleSilhouetteWorld(this.tmpVec);
      this._spawnSnowflake(this.tmpVec, (Math.random() - 0.5) * 0.9, -0.2, scale);
    }
  }

  burstFlick(tree, phys) {
    // Dramatic wrist-flick starfall & crystalline blizzard cascade!
    for (let i = 0; i < 86; i++) {
      tree.sampleSilhouetteWorld(this.tmpVec);
      this._spawnStar(this.tmpVec, phys.vel.x * 0.75 + (Math.random() - 0.5) * 1.8, phys.vel.y * 0.5 - 0.3, phys.scale * 1.15, 1.65);
    }
    for (let i = 0; i < 54; i++) {
      tree.sampleSilhouetteWorld(this.tmpVec);
      this._spawnSnowflake(this.tmpVec, phys.vel.x * 0.65 + (Math.random() - 0.5) * 1.6, phys.vel.y * 0.35 + 0.3, phys.scale * 1.15);
    }
  }

  update(tree, phys, dt, nowSec) {
    const safeDt = Math.min(0.05, Math.max(1 / 240, dt));
    const activeTreeFactor = (phys.presence ?? 1) * (phys.growth ?? 1);
    const speed = phys.speed * Math.min(1, activeTreeFactor * 1.35);

    // 1. Ribbons follow exact tree anchor points (faded completely when no tree is visible!)
    const anchors = tree.getWorldRibbonAnchors(this.anchorsBuf);
    for (let r = 0; r < this.ribbons.length; r++) {
      this.ribbons[r].setPresence(activeTreeFactor);
      if (activeTreeFactor < 0.04) {
        this.ribbons[r].reset(anchors[r]);
      } else {
        this.ribbons[r].step(anchors[r], speed, safeDt, phys.scale, nowSec);
      }
    }

    // 2. One-shot magic bursts
    if (phys.justBloomed) {
      this.burstBloom(tree, phys.pos, phys.scale);
    }
    if (phys.justRetracted) {
      this.burstRetract(phys.pos, phys.scale);
    }
    if (phys.justDissolved) {
      this.burstDissolve(tree, phys.scale);
    }
    if (phys.justFlicked) {
      this.burstFlick(tree, phys);
    }

    // 3. Emit shimmering stars & crystalline snowflakes gated by visible tree growth
    if (activeTreeFactor > 0.08) {
      const starRate = (7.0 + Math.min(150, speed * 62.0)) * activeTreeFactor;
      const snowRate = (4.0 + Math.min(88, speed * 36.0)) * activeTreeFactor;
      this.emitAccumStar += starRate * safeDt;
      this.emitAccumSnow += snowRate * safeDt;

      while (this.emitAccumStar >= 1) {
        this.emitAccumStar -= 1;
        tree.sampleSilhouetteWorld(this.tmpVec);
        this._spawnStar(this.tmpVec, phys.vel.x, phys.vel.y, phys.scale, 0.65 + Math.min(1.4, speed * 0.45));
      }
      while (this.emitAccumSnow >= 1) {
        this.emitAccumSnow -= 1;
        tree.sampleSilhouetteWorld(this.tmpVec);
        this._spawnSnowflake(this.tmpVec, phys.vel.x, phys.vel.y, phys.scale);
      }
    } else if ((phys.coreEnergy || 0) > 0.2) {
      // Gentle orbiting sparkles around clenched fist energy orb
      this.emitAccumStar += 16.0 * safeDt * phys.coreEnergy;
      while (this.emitAccumStar >= 1) {
        this.emitAccumStar -= 1;
        const a = Math.random() * Math.PI * 2;
        const rad = 0.14 * Math.max(0.7, phys.scale);
        this.tmpVec.set(phys.pos.x + Math.cos(a) * rad, phys.pos.y + 0.14 + Math.sin(a) * rad * 0.65, phys.pos.z);
        this._spawnStar(this.tmpVec, Math.sin(a) * 0.9, -0.4, phys.scale * 0.85, 0.7);
      }
    }

    // 4. Integrate star pool
    const starLifeAttr = this.starGeom.attributes.aLifeNorm;
    for (let i = 0; i < STAR_POOL; i++) {
      if (this.starLife[i] <= 0) {
        starLifeAttr.array[i] = 0;
        continue;
      }
      this.starLife[i] -= safeDt;
      if (this.starLife[i] <= 0) {
        starLifeAttr.array[i] = 0;
        continue;
      }
      const drag = Math.exp(-safeDt * 2.1);
      this.starVel[i * 3] *= drag;
      this.starVel[i * 3 + 1] = this.starVel[i * 3 + 1] * drag - 0.14 * safeDt; // gentle fall
      this.starVel[i * 3 + 2] *= drag;

      this.starPos[i * 3] += this.starVel[i * 3] * safeDt + Math.sin(nowSec * 3.0 + i) * 0.08 * safeDt;
      this.starPos[i * 3 + 1] += this.starVel[i * 3 + 1] * safeDt;
      this.starPos[i * 3 + 2] += this.starVel[i * 3 + 2] * safeDt;

      starLifeAttr.array[i] = this.starLife[i] / this.starMaxLife[i];
    }
    this.starGeom.attributes.position.needsUpdate = true;
    starLifeAttr.needsUpdate = true;
    this.starGeom.attributes.aSize.needsUpdate = true;
    this.starGeom.attributes.aSeed.needsUpdate = true;
    this.starGeom.attributes.aColor.needsUpdate = true;

    // 5. Integrate wake snowflakes
    const snowLifeAttr = this.snowGeom.attributes.aLifeNorm;
    for (let i = 0; i < WAKE_SNOW; i++) {
      if (this.snowLife[i] <= 0) {
        snowLifeAttr.array[i] = 0;
        continue;
      }
      this.snowLife[i] -= safeDt;
      if (this.snowLife[i] <= 0) {
        snowLifeAttr.array[i] = 0;
        continue;
      }
      const drag = Math.exp(-safeDt * 1.45);
      this.snowVel[i * 3] *= drag;
      this.snowVel[i * 3 + 1] = this.snowVel[i * 3 + 1] * drag - 0.24 * safeDt;
      this.snowVel[i * 3 + 2] *= drag;

      this.snowPos[i * 3] += (this.snowVel[i * 3] + Math.sin(nowSec * 2.1 + i * 1.7) * 0.22) * safeDt;
      this.snowPos[i * 3 + 1] += this.snowVel[i * 3 + 1] * safeDt;
      this.snowPos[i * 3 + 2] += this.snowVel[i * 3 + 2] * safeDt;

      snowLifeAttr.array[i] = this.snowLife[i] / this.snowMaxLife[i];
    }
    this.snowGeom.attributes.position.needsUpdate = true;
    snowLifeAttr.needsUpdate = true;
    this.snowGeom.attributes.aSize.needsUpdate = true;
    this.snowGeom.attributes.aSeed.needsUpdate = true;

    // 6. Update uniforms
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    this.starUniforms.uTime.value = nowSec;
    this.starUniforms.uPixelRatio.value = pr;
    this.snowUniforms.uTime.value = nowSec;
    this.snowUniforms.uPixelRatio.value = pr;
    this.ambientUniforms.uTime.value = nowSec;
    this.ambientUniforms.uPixelRatio.value = pr;
    // Gentle camera-wide wind sway influenced by moving hand
    this.ambientUniforms.uWind.value += (-phys.vel.x * 0.16 - this.ambientUniforms.uWind.value) * (1 - Math.exp(-2.5 * safeDt));
  }

  resetRibbons(tree) {
    const anchors = tree.getWorldRibbonAnchors(this.anchorsBuf);
    for (let r = 0; r < this.ribbons.length; r++) {
      this.ribbons[r].reset(anchors[r]);
    }
  }

  setPresence(v) {
    for (const r of this.ribbons) r.setPresence(v);
    this.starUniforms.uPresence.value = v;
    this.snowUniforms.uPresence.value = v;
    this.ambientUniforms.uPresence.value = v;
  }

  dispose() {
    for (const r of this.ribbons) r.dispose();
    this.starGeom.dispose();
    this.starMat.dispose();
    this.ambientSnow.geometry.dispose();
    this.ambientSnow.material.dispose();
    this.snowGeom.dispose();
    this.wakeSnow.material.dispose();
  }
}

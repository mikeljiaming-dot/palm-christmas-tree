/**
 * Luxury V2 Palm Christmas Tree ("暖金冷杉 / 冰雪极光 / 玫瑰粉晶").
 *
 * High-craft multi-layer shader architecture:
 *   1. Fist Energy Core (rotating glowing starlight orb + dual tilted rune rings on clenched fist)
 *   2. Level Palm Contact Aura + Expanding Bloom Shockwave Ring
 *   3. Slender Warm-Bronze Pedestal Trunk (grows cleanly out of palm)
 *   4. Deep Sculpted Volumetric Fir Core (crisp evergreen silhouette over bright daylight walls)
 *   5. 11 Cascading Layered Fir Boughs (~6,600 needle tufts + frosted luminous outer rim tips)
 *   6. Delicate Luminous Bough Rib Filaments
 *   7. Sculpted 3D Satin Silk Ribbon Garland spiraling 4.5 turns with specular sheen
 *   8. Dual Spiraling Micro-LED Fairy Garlands (~220 incandescent dual-Gaussian bokeh bulbs)
 *   9. 48 Jewelled Baubles + 28 Hanging Faceted Crystal Icicles dangling under outer bough tips
 *  10. Sculpted 3D Beveled 8-Point Metallic Crown Star + delicate diffraction star flare
 *
 * Progressive Growth GLSL (`uGrowth` 0..1):
 *   Each element reveals bottom -> top with a graceful helical unfurl twist and a luminous
 *   golden wavefront travelling upward as the hand opens from a clenched fist!
 */

import * as THREE from 'three';
import { THEMES } from './themes.js';

const TREE_HEIGHT = 1.80;
const BASE_RADIUS = 0.62;

// Shared GLSL: organic helical growth reveal (bottom->top) + living wavefront glow + sway inertia
const GROWTH_SWAY_GLSL = /* glsl */ `
  vec4 computeGrowAndSway(vec3 p, float height, float growth, vec2 sway, float time, out float outMask, out float outWave) {
    float hNorm = clamp(p.y / height, 0.0, 1.12);
    float g = clamp(growth, 0.0, 1.0);
    // Smooth bottom-to-top reveal window
    float mask = smoothstep(hNorm - 0.14, hNorm + 0.06, g * 1.10);
    // Helical unfurl twist while growing out of the palm
    float twist = (1.0 - mask) * 1.45 * (1.0 - smoothstep(0.92, 1.0, g));
    float ct = cos(twist), st = sin(twist);
    vec3 q = p;
    float radialScale = mix(0.06, 1.0, pow(mask, 0.72));
    float rx = (q.x * ct - q.z * st) * radialScale;
    float rz = (q.x * st + q.z * ct) * radialScale;
    q.x = rx;
    q.z = rz;
    // Slight vertical pull-up from palm center while still un-revealed
    q.y = mix(min(q.y, 0.10), q.y, smoothstep(0.0, 0.55, mask));

    // Quadratic bend keeping palm base y=0 pinned firmly
    float bendFactor = pow(hNorm, 1.72);
    q.x += sway.x * bendFactor;
    q.y += sway.y * bendFactor * 0.55 - (sway.x * sway.x) * bendFactor * 0.16;
    float breeze = sin(time * 1.45 + p.y * 2.8 + p.z * 2.1) * 0.011 * bendFactor;
    q.x += breeze;

    float wave = exp(-pow((hNorm - g) * 8.5, 2.0)) * smoothstep(0.03, 0.14, g) * smoothstep(1.0, 0.86, g);
    outMask = mask;
    outWave = wave;
    return vec4(q, 1.0);
  }
`;

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function firRadiusAt(hNorm, tierPhase = 0) {
  const taper = Math.pow(1 - hNorm, 0.94);
  const flare = 1.0 + 0.25 * Math.pow(1 - hNorm, 2.2);
  const scallop = 1.0 + 0.20 * Math.pow(1 - tierPhase, 1.3);
  return BASE_RADIUS * taper * flare * scallop * (0.94 + 0.06 * Math.sin(hNorm * Math.PI));
}

export class ChristmasTree {
  constructor(initialTheme = THEMES[0]) {
    this.root = new THREE.Group();
    this.treeHeight = TREE_HEIGHT;
    this.baseRadius = BASE_RADIUS;
    this.theme = initialTheme;

    this.sharedUniforms = {
      uTime: { value: 0 },
      uSway: { value: new THREE.Vector2(0, 0) },
      uLandingGlow: { value: 0 },
      uBloomWave: { value: 0 },
      uGrowth: { value: 1.0 },
      uCoreEnergy: { value: 0.0 },
      uPresence: { value: 1.0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uWorldScale: { value: 1.0 },
      // Theme color uniforms
      uPineDeep: { value: new THREE.Color(initialTheme.pineDeep) },
      uPineMid: { value: new THREE.Color(initialTheme.pineMid) },
      uPineRich: { value: new THREE.Color(initialTheme.pineRich) },
      uFrostTip: { value: new THREE.Color(initialTheme.frostTip) },
      uGoldMain: { value: new THREE.Color(initialTheme.goldMain) },
      uGoldBright: { value: new THREE.Color(initialTheme.goldBright) },
      uRibbonCol: { value: new THREE.Color(initialTheme.ribbonCol) },
      uRibbonHi: { value: new THREE.Color(initialTheme.ribbonHi) },
      uBulbWarm: { value: new THREE.Color(initialTheme.bulbWarm) },
      uBulbMid: { value: new THREE.Color(initialTheme.bulbMid) },
      uBulbBright: { value: new THREE.Color(initialTheme.bulbBright) },
      uIcicleTint: { value: new THREE.Color(initialTheme.icicleTint) },
      uStarOuter: { value: new THREE.Color(initialTheme.starOuter) },
      uStarCore: { value: new THREE.Color(initialTheme.starCore) },
      uAuraOuter: { value: new THREE.Color(initialTheme.auraOuter) },
      uAuraCore: { value: new THREE.Color(initialTheme.auraCore) },
      uCoreOuter: { value: new THREE.Color(initialTheme.coreOuter) },
      uCoreInner: { value: new THREE.Color(initialTheme.coreInner) },
    };

    this.ribbonAnchorsLocal = [
      new THREE.Vector3(0, TREE_HEIGHT + 0.08, 0),
      new THREE.Vector3(0.24, TREE_HEIGHT * 0.62, 0.16),
      new THREE.Vector3(-0.36, TREE_HEIGHT * 0.30, 0.24),
    ];

    this._buildFistCore();
    this._buildPalmContactAura();
    this._buildTrunkGlowCore();
    this._buildFirNeedles();
    this._buildBoughFilaments();
    this._buildSatinRibbon();
    this._buildFairyGarlands();
    this._buildOrnaments();
    this._buildCrystalIcicles();
    this._buildCrownStar();
  }

  /**
   * Rotating starlight energy orb & dual tilted filigree rings displayed when fist is clenched!
   */
  _buildFistCore() {
    this.coreGroup = new THREE.Group();
    this.coreGroup.position.set(0, 0.18, 0);
    this.coreGroup.renderOrder = 12;
    this.root.add(this.coreGroup);

    // Central luminous nebula orb billboard
    const orbGeo = new THREE.PlaneGeometry(0.68, 0.68);
    const orbMat = new THREE.ShaderMaterial({
      uniforms: this.sharedUniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          mvCenter.xy += position.xy;
          gl_Position = projectionMatrix * mvCenter;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime;
        uniform float uCoreEnergy;
        uniform float uPresence;
        uniform vec3 uCoreOuter;
        uniform vec3 uCoreInner;
        varying vec2 vUv;
        void main() {
          if (uCoreEnergy <= 0.005) discard;
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;
          float pulse = 0.88 + 0.12 * sin(uTime * 5.2);
          float ang = atan(p.y, p.x);
          float flare = (pow(max(0.0, abs(cos(ang * 2.0 + uTime * 1.4))), 10.0) * 0.42
                       + pow(max(0.0, abs(sin(ang * 2.0 - uTime * 1.1))), 14.0) * 0.25) * smoothstep(0.95, 0.1, r);
          float core = exp(-r * r * 28.0) * 1.25;
          float halo = exp(-r * r * 5.8) * 0.62;
          float ring = smoothstep(0.04, 0.0, abs(r - 0.36 - sin(uTime * 4.0) * 0.02)) * 0.48;
          float e = (core + halo + flare + ring) * pulse * smoothstep(1.0, 0.52, r) * uCoreEnergy * uPresence;
          vec3 col = mix(uCoreOuter, uCoreInner, clamp(core * 0.9, 0.0, 1.0));
          gl_FragColor = vec4(col * e, clamp(e, 0.0, 0.98));
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.coreOrb = new THREE.Mesh(orbGeo, orbMat);
    this.coreOrb.renderOrder = 13;
    this.coreGroup.add(this.coreOrb);

    // Two delicate counter-rotating tilted orbital gold rings
    const ringMat = new THREE.ShaderMaterial({
      uniforms: this.sharedUniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uCoreEnergy;
        uniform float uPresence;
        uniform vec3 uCoreOuter;
        uniform vec3 uCoreInner;
        varying vec2 vUv;
        void main() {
          if (uCoreEnergy <= 0.005) discard;
          float a = uCoreEnergy * uPresence * 0.85;
          vec3 col = mix(uCoreOuter, uCoreInner, 0.45 + 0.35 * sin(vUv.x * 6.28318 * 2.0));
          gl_FragColor = vec4(col * a, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.coreRing1 = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.007, 8, 48), ringMat);
    this.coreRing1.rotation.set(Math.PI * 0.34, 0.2, 0);
    this.coreRing2 = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.005, 8, 48), ringMat);
    this.coreRing2.rotation.set(-Math.PI * 0.28, -0.4, 0);
    this.coreGroup.add(this.coreRing1, this.coreRing2);
  }

  /**
   * Level golden palm contact halo + expanding bloom shockwave ring + slender pedestal trunk.
   */
  _buildPalmContactAura() {
    const geom = new THREE.PlaneGeometry(BASE_RADIUS * 1.54, BASE_RADIUS * 1.54, 1, 1);
    geom.rotateX(-Math.PI * 0.36);

    const mat = new THREE.ShaderMaterial({
      uniforms: this.sharedUniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime;
        uniform float uLandingGlow;
        uniform float uBloomWave;
        uniform float uGrowth;
        uniform float uCoreEnergy;
        uniform float uPresence;
        uniform vec3 uAuraOuter;
        uniform vec3 uAuraCore;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          float visAmt = max(smoothstep(0.02, 0.2, uGrowth), uCoreEnergy);
          if (visAmt <= 0.002) discard;

          float core = exp(-r * r * 9.5);
          float halo = exp(-r * r * 2.9) * 0.56;
          float ring1 = smoothstep(0.026, 0.0, abs(r - 0.48 - sin(uTime * 1.3) * 0.015)) * 0.54;
          float ring2 = smoothstep(0.018, 0.0, abs(r - 0.68)) * (0.28 + 0.14 * sin(atan(p.y, p.x) * 8.0 + uTime * 1.5));

          // Expanding shockwave ring during bloom burst!
          float waveR = 0.14 + (1.0 - uBloomWave) * 0.84;
          float shock = smoothstep(0.065, 0.0, abs(r - waveR)) * uBloomWave * 1.25;

          float pulse = 0.90 + 0.10 * sin(uTime * 2.2) + 0.65 * uLandingGlow;
          vec3 col = mix(uAuraOuter, uAuraCore, clamp(core + shock * 0.65, 0.0, 1.0));
          float alpha = (core * 0.66 + halo * 0.52 + ring1 + ring2 + shock) * pulse * visAmt * uPresence;
          alpha *= smoothstep(1.0, 0.66, r);
          gl_FragColor = vec4(col * alpha, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.auraDisc = new THREE.Mesh(geom, mat);
    this.auraDisc.position.y = 0.02;
    this.auraDisc.renderOrder = 2;
    this.root.add(this.auraDisc);

    // Slender warm-bronze pedestal trunk
    const trunkGeom = new THREE.CylinderGeometry(0.032, 0.056, 0.22, 16, 1, false);
    trunkGeom.translate(0, 0.11, 0);
    const trunkMat = new THREE.ShaderMaterial({
      uniforms: this.sharedUniforms,
      vertexShader: /* glsl */ `
        uniform float uGrowth;
        varying float vH;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float gScale = smoothstep(0.0, 0.22, uGrowth);
          vec3 p = vec3(position.x * mix(0.2, 1.0, gScale), position.y * gScale, position.z * mix(0.2, 1.0, gScale));
          vH = clamp(position.y / 0.22, 0.0, 1.0);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uGrowth;
        uniform float uPresence;
        uniform vec3 uGoldMain;
        varying float vH;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float vis = smoothstep(0.02, 0.14, uGrowth);
          if (vis <= 0.01) discard;
          float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewDir))), 2.2);
          vec3 wood = vec3(0.22, 0.13, 0.08);
          vec3 col = mix(wood, uGoldMain, rim * 0.65 + (1.0 - vH) * 0.45);
          gl_FragColor = vec4(col, 0.94 * vis * uPresence);
        }
      `,
      transparent: true,
      depthWrite: true,
    });
    this.trunkPedestal = new THREE.Mesh(trunkGeom, trunkMat);
    this.trunkPedestal.renderOrder = 3;
    this.root.add(this.trunkPedestal);
  }

  /**
   * Sculpted inner fir silhouette cone for solid depth even over bright daylight walls.
   */
  _buildTrunkGlowCore() {
    const geom = new THREE.ConeGeometry(BASE_RADIUS * 0.50, TREE_HEIGHT * 0.84, 28, 22, true);
    geom.translate(0, TREE_HEIGHT * 0.55, 0);

    const mat = new THREE.ShaderMaterial({
      uniforms: this.sharedUniforms,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uGrowth;
        uniform vec2 uSway;
        varying float vH;
        varying float vMask;
        varying float vWave;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        ${GROWTH_SWAY_GLSL}
        void main() {
          float m, w;
          vec4 q = computeGrowAndSway(position, ${TREE_HEIGHT.toFixed(2)}, uGrowth, uSway, uTime, m, w);
          vec4 mv = modelViewMatrix * q;
          vH = clamp(position.y / ${TREE_HEIGHT.toFixed(2)}, 0.0, 1.0);
          vMask = m;
          vWave = w;
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uPresence;
        uniform vec3 uPineDeep;
        uniform vec3 uGoldMain;
        varying float vH;
        varying float vMask;
        varying float vWave;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          if (vMask <= 0.02) discard;
          float ndv = abs(dot(normalize(vNormal), normalize(vViewDir)));
          float body = pow(ndv, 1.38);
          vec3 col = mix(uPineDeep, uGoldMain, 0.10 + 0.16 * (1.0 - vH) * body + 0.45 * vWave);
          float alpha = body * (0.50 - 0.16 * vH) * vMask * uPresence;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    });

    this.coreMesh = new THREE.Mesh(geom, mat);
    this.coreMesh.renderOrder = 1;
    this.root.add(this.coreMesh);
  }

  /**
   * 11 cascading tiered fir boughs (~6,600 fine evergreen needle tufts + frosted outer shimmer).
   * Attributes store normalized color role (`aRole`: 0=deep, 0.5=mid, 1.0=rich) so themes hot-swap cleanly!
   */
  _buildFirNeedles() {
    const rng = seededRandom(20261225);
    const tierCount = 11;

    const bodyPos = [];
    const bodyRole = [];
    const bodySize = [];
    const bodyPhase = [];

    const rimPos = [];
    const rimRole = [];
    const rimSize = [];
    const rimPhase = [];

    for (let t = 0; t < tierCount; t++) {
      const tNorm = t / (tierCount - 1);
      const yBase = 0.21 + tNorm * (TREE_HEIGHT - 0.26);
      const frondCount = Math.max(5, Math.round(14 - tNorm * 8.0));
      const tierRadius = firRadiusAt(tNorm, 0.0) * (1.0 + 0.03 * (rng() - 0.5));
      const goldAngleOffset = t * 2.3999632;

      for (let f = 0; f < frondCount; f++) {
        const az = goldAngleOffset + (f / frondCount) * Math.PI * 2 + (rng() - 0.5) * 0.24;
        const frondLen = tierRadius * (0.86 + rng() * 0.22);
        const droopAmt = (0.095 - 0.04 * tNorm) * frondLen / Math.max(0.18, BASE_RADIUS);

        const needlesPerFrond = Math.round(52 * (1 - tNorm * 0.42) + 18);
        for (let n = 0; n < needlesPerFrond; n++) {
          const u = Math.pow(rng(), 0.72);
          const r = u * frondLen;
          const droop = -Math.sin(u * Math.PI * 0.78) * (0.068 + droopAmt * 0.35) + Math.pow(u, 2.5) * 0.058;
          // Sub-tuft lateral branching angle for natural scalloped fir texture
          const branchSide = (rng() - 0.5) * 0.145 * (0.32 + u * 0.72) * (1 - tNorm * 0.42);
          const vJitter = (rng() - 0.5) * 0.036 * (1 - u * 0.32);

          const x = Math.cos(az) * r - Math.sin(az) * branchSide;
          const z = Math.sin(az) * r + Math.cos(az) * branchSide;
          const y = Math.max(0.15, yBase + droop + vJitter);

          bodyPos.push(x, y, z);
          bodyRole.push(Math.min(1, u * 0.92 + rng() * 0.12));
          bodySize.push(7.0 + rng() * 9.0 + (1 - tNorm) * 4.2);
          bodyPhase.push(rng() * Math.PI * 2);

          // Frosted snow-dusted / gold-kissed rim tips on outer & upper edges
          if (u > 0.50 && rng() < 0.52) {
            rimPos.push(x + (rng() - 0.5) * 0.015, y + rng() * 0.022, z + (rng() - 0.5) * 0.015);
            rimRole.push(rng() < 0.62 ? 1.0 : 0.0); // 1 = gold shimmer, 0 = frost tip
            rimSize.push(4.5 + rng() * 6.8);
            rimPhase.push(rng() * Math.PI * 2);
          }
        }
      }
    }

    // Lush spire tuft cluster near apex
    for (let i = 0; i < 260; i++) {
      const h = TREE_HEIGHT * (0.82 + Math.pow(rng(), 0.72) * 0.17);
      const frac = 1 - (h - TREE_HEIGHT * 0.82) / (TREE_HEIGHT * 0.17);
      const r = rng() * 0.105 * frac;
      const a = rng() * Math.PI * 2;
      bodyPos.push(Math.cos(a) * r, h, Math.sin(a) * r);
      bodyRole.push(0.65 + rng() * 0.35);
      bodySize.push(5.2 + rng() * 5.8);
      bodyPhase.push(rng() * Math.PI * 2);
      if (rng() < 0.50) {
        rimPos.push(Math.cos(a) * r, h, Math.sin(a) * r);
        rimRole.push(rng() < 0.7 ? 1.0 : 0.0);
        rimSize.push(4.0 + rng() * 4.8);
        rimPhase.push(rng() * Math.PI * 2);
      }
    }

    // Pass A: Theme-driven evergreen pine body (NormalBlending)
    const bodyGeom = new THREE.BufferGeometry();
    bodyGeom.setAttribute('position', new THREE.Float32BufferAttribute(bodyPos, 3));
    bodyGeom.setAttribute('aRole', new THREE.Float32BufferAttribute(bodyRole, 1));
    bodyGeom.setAttribute('aSize', new THREE.Float32BufferAttribute(bodySize, 1));
    bodyGeom.setAttribute('aPhase', new THREE.Float32BufferAttribute(bodyPhase, 1));

    const bodyMat = new THREE.ShaderMaterial({
      uniforms: this.sharedUniforms,
      vertexShader: /* glsl */ `
        attribute float aRole;
        attribute float aSize;
        attribute float aPhase;
        uniform float uTime;
        uniform float uGrowth;
        uniform vec2 uSway;
        uniform float uPixelRatio;
        uniform float uWorldScale;
        uniform vec3 uPineDeep;
        uniform vec3 uPineMid;
        uniform vec3 uPineRich;
        uniform vec3 uGoldMain;
        varying vec3 vColor;
        varying float vPhase;
        varying float vMask;
        ${GROWTH_SWAY_GLSL}
        void main() {
          float m, w;
          vec4 q = computeGrowAndSway(position, ${TREE_HEIGHT.toFixed(2)}, uGrowth, uSway, uTime, m, w);
          vec4 mv = modelViewMatrix * q;
          vMask = m;
          vPhase = aPhase;
          vec3 baseCol = aRole < 0.5
            ? mix(uPineDeep, uPineMid, aRole * 2.0)
            : mix(uPineMid, uPineRich, (aRole - 0.5) * 2.0);
          float depthLit = smoothstep(-0.62, 0.45, position.z);
          baseCol *= 0.72 + 0.44 * depthLit;
          baseCol = mix(baseCol, uGoldMain, w * 0.65);
          vColor = baseCol;
          gl_PointSize = m > 0.01 ? aSize * mix(0.25, 1.0, m) * uPixelRatio * uWorldScale * (3.15 / max(1.0, -mv.z)) : 0.0;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uPresence;
        varying vec3 vColor;
        varying float vPhase;
        varying float vMask;
        void main() {
          if (vMask <= 0.02) discard;
          vec2 c = gl_PointCoord - 0.5;
          float s = sin(vPhase), co = cos(vPhase);
          vec2 r = vec2(c.x * co - c.y * s, c.x * s + c.y * co);
          r.y *= 1.62;
          float d = length(r) * 2.0;
          if (d > 1.0) discard;
          float alpha = pow(1.0 - d, 1.5) * 0.72 * vMask * uPresence;
          gl_FragColor = vec4(vColor, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.needleBody = new THREE.Points(bodyGeom, bodyMat);
    this.needleBody.renderOrder = 4;
    this.root.add(this.needleBody);

    // Pass B: Frosted & theme-metallic rim shimmer (AdditiveBlending)
    const rimGeom = new THREE.BufferGeometry();
    rimGeom.setAttribute('position', new THREE.Float32BufferAttribute(rimPos, 3));
    rimGeom.setAttribute('aRole', new THREE.Float32BufferAttribute(rimRole, 1));
    rimGeom.setAttribute('aSize', new THREE.Float32BufferAttribute(rimSize, 1));
    rimGeom.setAttribute('aPhase', new THREE.Float32BufferAttribute(rimPhase, 1));

    const rimMat = new THREE.ShaderMaterial({
      uniforms: this.sharedUniforms,
      vertexShader: /* glsl */ `
        attribute float aRole;
        attribute float aSize;
        attribute float aPhase;
        uniform float uTime;
        uniform float uGrowth;
        uniform vec2 uSway;
        uniform float uPixelRatio;
        uniform float uWorldScale;
        uniform float uLandingGlow;
        uniform vec3 uFrostTip;
        uniform vec3 uGoldBright;
        varying vec3 vColor;
        varying float vTwinkle;
        varying float vMask;
        ${GROWTH_SWAY_GLSL}
        void main() {
          float m, w;
          vec4 q = computeGrowAndSway(position, ${TREE_HEIGHT.toFixed(2)}, uGrowth, uSway, uTime, m, w);
          vec4 mv = modelViewMatrix * q;
          vMask = m;
          float tw = 0.62 + 0.38 * sin(uTime * 2.6 + aPhase * 3.1) * sin(uTime * 1.13 + aPhase * 1.7);
          vTwinkle = clamp(tw + uLandingGlow * 0.4 + w * 0.9, 0.2, 1.5);
          vColor = mix(uFrostTip, uGoldBright, aRole);
          gl_PointSize = m > 0.01 ? aSize * (0.85 + 0.3 * vTwinkle) * m * uPixelRatio * uWorldScale * (3.15 / max(1.0, -mv.z)) : 0.0;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uPresence;
        varying vec3 vColor;
        varying float vTwinkle;
        varying float vMask;
        void main() {
          if (vMask <= 0.02) discard;
          vec2 c = gl_PointCoord - 0.5;
          float r = length(c) * 2.0;
          if (r > 1.0) discard;
          float core = exp(-r * r * 8.0);
          float halo = exp(-r * r * 2.8) * 0.28;
          float a = (core + halo) * vTwinkle * 0.66 * vMask * uPresence;
          gl_FragColor = vec4(vColor * a, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.needleRim = new THREE.Points(rimGeom, rimMat);
    this.needleRim.renderOrder = 5;
    this.root.add(this.needleRim);
  }

  /**
   * Fine luminous bough rib filaments tracing major cascading fir fronds.
   */
  _buildBoughFilaments() {
    const rng = seededRandom(8842);
    const tierCount = 9;
    const verts = [];
    const alphas = [];

    for (let t = 0; t < tierCount; t++) {
      const tNorm = t / (tierCount - 1);
      const yBase = 0.22 + tNorm * (TREE_HEIGHT - 0.30);
      const frondCount = Math.max(4, Math.round(10 - tNorm * 5.5));
      const tierRadius = firRadiusAt(tNorm, 0.0) * 0.94;
      const offset = t * 2.3999632;

      for (let f = 0; f < frondCount; f++) {
        const az = offset + (f / frondCount) * Math.PI * 2 + (rng() - 0.5) * 0.16;
        const len = tierRadius * (0.9 + rng() * 0.14);
        const segs = 10;
        let prevX = 0, prevY = yBase + 0.04, prevZ = 0, prevA = 0.05;
        for (let s = 1; s <= segs; s++) {
          const u = s / segs;
          const r = u * len;
          const droop = -Math.sin(u * Math.PI * 0.78) * 0.068 + Math.pow(u, 2.5) * 0.058;
          const x = Math.cos(az) * r;
          const z = Math.sin(az) * r;
          const y = Math.max(0.15, yBase + droop);
          const a = 0.12 + Math.pow(u, 1.3) * 0.54;
          verts.push(prevX, prevY, prevZ, x, y, z);
          alphas.push(prevA, a);
          prevX = x; prevY = y; prevZ = z; prevA = a;
        }
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geom.setAttribute('aAlpha', new THREE.Float32BufferAttribute(alphas, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: this.sharedUniforms,
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        uniform float uTime;
        uniform float uGrowth;
        uniform vec2 uSway;
        varying float vAlpha;
        varying float vMask;
        ${GROWTH_SWAY_GLSL}
        void main() {
          float m, w;
          vec4 q = computeGrowAndSway(position, ${TREE_HEIGHT.toFixed(2)}, uGrowth, uSway, uTime, m, w);
          vAlpha = aAlpha + w * 0.35;
          vMask = m;
          gl_Position = projectionMatrix * modelViewMatrix * q;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uPresence;
        uniform float uLandingGlow;
        uniform vec3 uGoldMain;
        varying float vAlpha;
        varying float vMask;
        void main() {
          if (vMask <= 0.02) discard;
          float a = vAlpha * (0.34 + 0.22 * uLandingGlow) * vMask * uPresence;
          gl_FragColor = vec4(uGoldMain * a, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.filaments = new THREE.LineSegments(geom, mat);
    this.filaments.renderOrder = 6;
    this.root.add(this.filaments);
  }

  /**
   * Sculpted continuous 3D satin silk ribbon garland spiraling 4.5 turns around the tree.
   */
  _buildSatinRibbon() {
    const segs = 220;
    const turns = 4.4;
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const hNorm = 0.14 + u * 0.78;
      const y = hNorm * TREE_HEIGHT;
      const tierPhase = (hNorm * 10.0) % 1;
      const r = firRadiusAt(hNorm, tierPhase * 0.35) * 1.045;
      const ang = u * turns * Math.PI * 2 + 0.65;
      const swag = Math.sin(u * turns * Math.PI * 2 * 2.0) * 0.022 * (1 - hNorm * 0.5);

      const cx = Math.cos(ang) * r;
      const cz = Math.sin(ang) * r;
      const cy = y - swag;

      // Refined delicate slender silk ribbon tapering gracefully toward the spire
      const halfW = 0.022 * (1 - u * 0.54) * (0.52 + 0.48 * Math.sin(u * Math.PI));
      const nx = Math.cos(ang);
      const nz = Math.sin(ang);

      positions.push(cx, cy - halfW, cz, cx, cy + halfW, cz);
      normals.push(nx, 0.25, nz, nx, 0.25, nz);
      uvs.push(u, 0, u, 1);

      if (i < segs) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geom.setIndex(indices);

    const mat = new THREE.ShaderMaterial({
      uniforms: this.sharedUniforms,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uGrowth;
        uniform vec2 uSway;
        varying vec2 vUv;
        varying float vMask;
        varying float vWave;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        ${GROWTH_SWAY_GLSL}
        void main() {
          float m, w;
          vec4 q = computeGrowAndSway(position, ${TREE_HEIGHT.toFixed(2)}, uGrowth, uSway, uTime, m, w);
          vec4 mv = modelViewMatrix * q;
          vUv = uv;
          vMask = m;
          vWave = w;
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime;
        uniform float uPresence;
        uniform vec3 uRibbonCol;
        uniform vec3 uRibbonHi;
        varying vec2 vUv;
        varying float vMask;
        varying float vWave;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          if (vMask <= 0.02) discard;
          vec3 n = normalize(vNormal);
          vec3 v = normalize(vViewDir);
          vec3 l = normalize(vec3(0.4, 0.7, 0.8));
          float diff = 0.42 + 0.58 * abs(dot(n, l));
          float spec = pow(abs(dot(reflect(-l, n), v)), 18.0) * 1.15;
          float edgeY = abs(vUv.y - 0.5) * 2.0;
          float goldEdge = smoothstep(0.60, 0.88, edgeY) * smoothstep(1.0, 0.90, edgeY);
          float softMask = smoothstep(1.0, 0.72, edgeY);
          float shimmer = 0.85 + 0.15 * sin(vUv.x * 42.0 - uTime * 2.6);
          vec3 col = mix(uRibbonCol * diff, uRibbonHi, clamp(spec + goldEdge * 0.78 + vWave * 0.6, 0.0, 1.0)) * shimmer;
          float endFade = smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
          gl_FragColor = vec4(col, (0.48 + goldEdge * 0.34) * softMask * endFade * vMask * uPresence);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.satinRibbon = new THREE.Mesh(geom, mat);
    this.satinRibbon.renderOrder = 7;
    this.root.add(this.satinRibbon);
  }

  /**
   * Dual spiraling incandescent fairy-light garlands (~220 bulbs + gossamer wire).
   */
  _buildFairyGarlands() {
    const rng = seededRandom(5519);
    const bulbPos = [];
    const bulbRole = [];
    const bulbSize = [];
    const bulbPhase = [];
    const wireVerts = [];
    const wireAlpha = [];

    const strands = [
      { turns: 5.4, phase: 0.0, hStart: 0.12, hEnd: 0.95, count: 128, radiusBias: 1.04 },
      { turns: 4.2, phase: Math.PI, hStart: 0.16, hEnd: 0.89, count: 92, radiusBias: 0.98 },
    ];

    for (const st of strands) {
      let prev = null;
      for (let i = 0; i <= st.count; i++) {
        const u = i / st.count;
        const hNorm = st.hStart + u * (st.hEnd - st.hStart);
        const yBase = hNorm * TREE_HEIGHT;
        const swag = Math.sin(u * st.turns * Math.PI * 2 * 2.0) * 0.018 * (1 - hNorm * 0.6);
        const ang = u * st.turns * Math.PI * 2 + st.phase;
        const tierPhase = (hNorm * 10.0) % 1;
        const r = firRadiusAt(hNorm, tierPhase * 0.5) * st.radiusBias * (0.97 + 0.04 * Math.sin(u * 17.0));
        const x = Math.cos(ang) * r;
        const z = Math.sin(ang) * r;
        const y = Math.max(0.16, yBase - swag);

        if (prev) {
          wireVerts.push(prev.x, prev.y, prev.z, x, y, z);
          wireAlpha.push(0.28, 0.28);
        }
        prev = { x, y, z };

        if (i < st.count) {
          bulbPos.push(x, y, z);
          bulbRole.push(rng());
          bulbSize.push(17 + rng() * 14);
          bulbPhase.push(rng() * Math.PI * 2);
        }
      }
    }

    const wireGeom = new THREE.BufferGeometry();
    wireGeom.setAttribute('position', new THREE.Float32BufferAttribute(wireVerts, 3));
    wireGeom.setAttribute('aAlpha', new THREE.Float32BufferAttribute(wireAlpha, 1));
    const wireMat = new THREE.ShaderMaterial({
      uniforms: this.sharedUniforms,
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        uniform float uTime;
        uniform float uGrowth;
        uniform vec2 uSway;
        varying float vAlpha;
        varying float vMask;
        ${GROWTH_SWAY_GLSL}
        void main() {
          float m, w;
          vec4 q = computeGrowAndSway(position, ${TREE_HEIGHT.toFixed(2)}, uGrowth, uSway, uTime, m, w);
          vAlpha = aAlpha;
          vMask = m;
          gl_Position = projectionMatrix * modelViewMatrix * q;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uPresence;
        uniform vec3 uGoldMain;
        varying float vAlpha;
        varying float vMask;
        void main() {
          if (vMask <= 0.02) discard;
          float a = vAlpha * 0.55 * vMask * uPresence;
          gl_FragColor = vec4(uGoldMain * a, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.garlandWire = new THREE.LineSegments(wireGeom, wireMat);
    this.garlandWire.renderOrder = 8;
    this.root.add(this.garlandWire);

    const bulbGeom = new THREE.BufferGeometry();
    bulbGeom.setAttribute('position', new THREE.Float32BufferAttribute(bulbPos, 3));
    bulbGeom.setAttribute('aRole', new THREE.Float32BufferAttribute(bulbRole, 1));
    bulbGeom.setAttribute('aSize', new THREE.Float32BufferAttribute(bulbSize, 1));
    bulbGeom.setAttribute('aPhase', new THREE.Float32BufferAttribute(bulbPhase, 1));

    const bulbMat = new THREE.ShaderMaterial({
      uniforms: this.sharedUniforms,
      vertexShader: /* glsl */ `
        attribute float aRole;
        attribute float aSize;
        attribute float aPhase;
        uniform float uTime;
        uniform float uGrowth;
        uniform vec2 uSway;
        uniform float uPixelRatio;
        uniform float uWorldScale;
        uniform float uLandingGlow;
        uniform vec3 uBulbWarm;
        uniform vec3 uBulbMid;
        uniform vec3 uBulbBright;
        varying vec3 vColor;
        varying float vPulse;
        varying float vMask;
        ${GROWTH_SWAY_GLSL}
        void main() {
          float m, w;
          vec4 q = computeGrowAndSway(position, ${TREE_HEIGHT.toFixed(2)}, uGrowth, uSway, uTime, m, w);
          vec4 mv = modelViewMatrix * q;
          vMask = m;
          float breath = 0.80 + 0.20 * sin(uTime * 2.1 + aPhase * 2.7);
          float sparkle = pow(max(0.0, sin(uTime * 4.2 + aPhase * 5.3)), 10.0) * 0.55;
          vPulse = breath + sparkle + uLandingGlow * 0.42 + w * 0.9;
          vColor = aRole < 0.36 ? mix(uBulbWarm, uBulbMid, aRole / 0.36) : mix(uBulbMid, uBulbBright, (aRole - 0.36) / 0.64);
          gl_PointSize = m > 0.01 ? aSize * (0.88 + 0.22 * vPulse) * m * uPixelRatio * uWorldScale * (3.2 / max(1.0, -mv.z)) : 0.0;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uPresence;
        varying vec3 vColor;
        varying float vPulse;
        varying float vMask;
        void main() {
          if (vMask <= 0.02) discard;
          vec2 c = gl_PointCoord - 0.5;
          float r = length(c) * 2.0;
          if (r > 1.0) discard;
          float core = exp(-r * r * 18.0);
          float halo = exp(-r * r * 3.8) * 0.40;
          float flare = (exp(-abs(c.y) * 28.0) * exp(-abs(c.x) * 6.5) + exp(-abs(c.x) * 28.0) * exp(-abs(c.y) * 6.5)) * 0.16;
          vec3 col = mix(vColor, vec3(1.0, 0.99, 0.95), clamp(core * 1.15, 0.0, 1.0));
          float alpha = (core * 1.08 + halo + flare) * vPulse * vMask * uPresence;
          gl_FragColor = vec4(col * alpha, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.garlandBulbs = new THREE.Points(bulbGeom, bulbMat);
    this.garlandBulbs.renderOrder = 10;
    this.root.add(this.garlandBulbs);
  }

  /**
   * 48 jewelled baubles nestled at bough pockets (dynamically recolored per theme).
   */
  _buildOrnaments() {
    const rng = seededRandom(3391);
    const count = 48;
    const baseGeom = new THREE.SphereGeometry(0.036, 18, 18);

    const posArr = new Float32Array(count * 3);
    const scaleArr = new Float32Array(count);
    const colArr = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const hNorm = 0.15 + Math.pow(rng(), 1.12) * 0.67;
      const tierPhase = (hNorm * 10.0) % 1;
      const r = firRadiusAt(hNorm, tierPhase * 0.5) * (0.78 + rng() * 0.22);
      const ang = i * 2.3999632 + (rng() - 0.5) * 0.32;
      posArr[i * 3] = Math.cos(ang) * r;
      posArr[i * 3 + 1] = hNorm * TREE_HEIGHT;
      posArr[i * 3 + 2] = Math.sin(ang) * r;
      scaleArr[i] = (0.70 + rng() * 0.62) * (1.0 - hNorm * 0.34);
    }

    const instGeom = new THREE.InstancedBufferGeometry();
    instGeom.index = baseGeom.index;
    instGeom.attributes.position = baseGeom.attributes.position;
    instGeom.attributes.normal = baseGeom.attributes.normal;
    instGeom.setAttribute('aOffset', new THREE.InstancedBufferAttribute(posArr, 3));
    instGeom.setAttribute('aScale', new THREE.InstancedBufferAttribute(scaleArr, 1));
    this.ornamentColAttr = new THREE.InstancedBufferAttribute(colArr, 3);
    instGeom.setAttribute('aColor', this.ornamentColAttr);
    instGeom.instanceCount = count;
    baseGeom.dispose();

    const mat = new THREE.ShaderMaterial({
      uniforms: this.sharedUniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aOffset;
        attribute float aScale;
        attribute vec3 aColor;
        uniform float uTime;
        uniform float uGrowth;
        uniform vec2 uSway;
        varying vec3 vColor;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        varying float vMask;
        ${GROWTH_SWAY_GLSL}
        void main() {
          float m, w;
          vec4 anchor = computeGrowAndSway(aOffset, ${TREE_HEIGHT.toFixed(2)}, uGrowth, uSway, uTime, m, w);
          vec3 p = anchor.xyz + position * (aScale * smoothstep(0.05, 0.55, m));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          vColor = aColor;
          vMask = m;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uPresence;
        uniform vec3 uGoldBright;
        varying vec3 vColor;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        varying float vMask;
        void main() {
          if (vMask <= 0.08) discard;
          vec3 n = normalize(vNormal);
          vec3 v = normalize(vViewDir);
          vec3 lTop = normalize(vec3(0.35, 0.85, 0.55));
          vec3 lWarm = normalize(vec3(-0.4, 0.1, 0.75));
          float diff = 0.34 + 0.66 * max(dot(n, lTop), 0.0);
          vec3 h1 = normalize(lTop + v);
          vec3 h2 = normalize(lWarm + v);
          float spec = pow(max(dot(n, h1), 0.0), 48.0) * 1.25 + pow(max(dot(n, h2), 0.0), 20.0) * 0.45;
          float fresnel = pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.62;
          vec3 col = vColor * diff + uGoldBright * (spec + fresnel * 0.72);
          gl_FragColor = vec4(col, 0.96 * smoothstep(0.08, 0.45, vMask) * uPresence);
        }
      `,
      transparent: true,
      depthWrite: true,
      depthTest: true,
    });

    this.ornaments = new THREE.Mesh(instGeom, mat);
    this.ornaments.renderOrder = 9;
    this.root.add(this.ornaments);
    this._applyOrnamentPalette(this.theme.ornaments);
  }

  _applyOrnamentPalette(hexList) {
    if (!this.ornamentColAttr || !hexList?.length) return;
    const cols = hexList.map((h) => new THREE.Color(h));
    const count = this.ornamentColAttr.count;
    for (let i = 0; i < count; i++) {
      const c = cols[i % cols.length];
      this.ornamentColAttr.setXYZ(i, c.r, c.g, c.b);
    }
    this.ornamentColAttr.needsUpdate = true;
  }

  /**
   * 28 delicate hanging faceted crystal icicle drops dangling beneath outer bough tips.
   */
  _buildCrystalIcicles() {
    const rng = seededRandom(6123);
    const count = 28;
    const dropGeom = new THREE.OctahedronGeometry(0.022, 0);
    dropGeom.scale(0.62, 2.35, 0.62);

    const posArr = new Float32Array(count * 3);
    const scaleArr = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const hNorm = 0.16 + Math.pow(rng(), 0.95) * 0.58;
      const tierPhase = (hNorm * 10.0) % 1;
      const r = firRadiusAt(hNorm, tierPhase * 0.4) * (0.94 + rng() * 0.10);
      const ang = i * 2.3999632 + 1.1;
      posArr[i * 3] = Math.cos(ang) * r;
      posArr[i * 3 + 1] = hNorm * TREE_HEIGHT - 0.04;
      posArr[i * 3 + 2] = Math.sin(ang) * r;
      scaleArr[i] = (0.72 + rng() * 0.55) * (1.0 - hNorm * 0.30);
    }

    const instGeom = new THREE.InstancedBufferGeometry();
    instGeom.index = dropGeom.index;
    instGeom.attributes.position = dropGeom.attributes.position;
    instGeom.attributes.normal = dropGeom.attributes.normal;
    instGeom.setAttribute('aOffset', new THREE.InstancedBufferAttribute(posArr, 3));
    instGeom.setAttribute('aScale', new THREE.InstancedBufferAttribute(scaleArr, 1));
    instGeom.instanceCount = count;
    dropGeom.dispose();

    const mat = new THREE.ShaderMaterial({
      uniforms: this.sharedUniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aOffset;
        attribute float aScale;
        uniform float uTime;
        uniform float uGrowth;
        uniform vec2 uSway;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        varying float vMask;
        ${GROWTH_SWAY_GLSL}
        void main() {
          float m, w;
          vec4 anchor = computeGrowAndSway(aOffset, ${TREE_HEIGHT.toFixed(2)}, uGrowth, uSway, uTime, m, w);
          // Slight delicate crystal pendulum sway
          vec3 lp = position * (aScale * smoothstep(0.15, 0.7, m));
          lp.x += sin(uTime * 2.2 + aOffset.x * 9.0) * 0.008 * smoothstep(0.0, -0.05, lp.y);
          vec4 mv = modelViewMatrix * vec4(anchor.xyz + lp, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          vMask = m;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uPresence;
        uniform vec3 uIcicleTint;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        varying float vMask;
        void main() {
          if (vMask <= 0.12) discard;
          vec3 n = normalize(vNormal);
          vec3 v = normalize(vViewDir);
          float fres = pow(1.0 - abs(dot(n, v)), 1.9);
          vec3 l = normalize(vec3(0.45, 0.75, 0.65));
          float spec = pow(max(dot(reflect(-l, n), v), 0.0), 32.0);
          vec3 col = uIcicleTint * (0.55 + fres * 0.85) + vec3(1.0) * spec * 1.1;
          float a = clamp(0.32 + fres * 0.45 + spec * 0.55, 0.0, 0.92) * smoothstep(0.12, 0.55, vMask) * uPresence;
          gl_FragColor = vec4(col, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.icicles = new THREE.Mesh(instGeom, mat);
    this.icicles.renderOrder = 9;
    this.root.add(this.icicles);
  }

  /**
   * Sculpted 3D faceted metallic 8-point crown star + slender diffraction flare halo behind it!
   */
  _buildCrownStar() {
    this.starGroup = new THREE.Group();
    this.starGroup.renderOrder = 12;
    this.root.add(this.starGroup);

    // Build genuine 3D beveled 8-point star geometry (4 long + 4 medium rays)
    const starShape = new THREE.Shape();
    const spikes = 8;
    for (let i = 0; i < spikes * 2; i++) {
      const ang = (i * Math.PI) / spikes - Math.PI / 2;
      let rad;
      if (i % 4 === 0) rad = 0.165;      // primary 4 long points
      else if (i % 2 === 0) rad = 0.102; // secondary 4 points
      else rad = 0.036;                  // sharp faceted valleys
      const x = Math.cos(ang) * rad;
      const y = Math.sin(ang) * rad;
      if (i === 0) starShape.moveTo(x, y);
      else starShape.lineTo(x, y);
    }
    starShape.closePath();

    const starGeo = new THREE.ExtrudeGeometry(starShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.010,
      bevelSegments: 2,
    });
    starGeo.center();

    const starMat3D = new THREE.ShaderMaterial({
      uniforms: this.sharedUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uPresence;
        uniform float uGrowth;
        uniform float uTime;
        uniform vec3 uStarOuter;
        uniform vec3 uStarCore;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float gShow = smoothstep(0.76, 0.98, uGrowth);
          if (gShow <= 0.01) discard;
          vec3 n = normalize(vNormal);
          vec3 v = normalize(vViewDir);
          vec3 l = normalize(vec3(0.35, 0.78, 0.82));
          float diff = 0.58 + 0.42 * abs(dot(n, l));
          float spec = pow(max(abs(dot(reflect(-l, n), v)), 0.0), 18.0);
          float fres = pow(1.0 - abs(dot(n, v)), 2.2);
          float shimmer = 0.92 + 0.08 * sin(uTime * 3.8);
          vec3 col = mix(uStarOuter * diff, uStarCore, clamp(spec * 1.15 + fres * 0.72 + 0.32, 0.0, 1.0)) * shimmer;
          gl_FragColor = vec4(col, 0.96 * gShow * uPresence);
        }
      `,
      transparent: true,
      depthWrite: true,
    });
    this.crownStar3D = new THREE.Mesh(starGeo, starMat3D);
    this.crownStar3D.renderOrder = 12;
    this.starGroup.add(this.crownStar3D);

    // Slender optical diffraction flare halo behind the 3D star (NO stiff circular ring!)
    const flareGeo = new THREE.PlaneGeometry(1.18, 1.18);
    const flareMat = new THREE.ShaderMaterial({
      uniforms: this.sharedUniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          mvCenter.xy += position.xy;
          gl_Position = projectionMatrix * mvCenter;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime;
        uniform float uGrowth;
        uniform float uLandingGlow;
        uniform float uPresence;
        uniform vec3 uStarOuter;
        uniform vec3 uStarCore;
        varying vec2 vUv;

        float diamondRay(vec2 p, float widthSharp, float lenReach) {
          return exp(-abs(p.y) * widthSharp) * exp(-abs(p.x) * lenReach);
        }

        void main() {
          float gShow = smoothstep(0.70, 0.99, uGrowth);
          if (gShow <= 0.01) discard;
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;

          float pulse = 0.90 + 0.10 * sin(uTime * 2.5) + 0.28 * uLandingGlow;
          float rot = sin(uTime * 0.4) * 0.05;
          float sr = sin(rot), cr = cos(rot);
          vec2 q = vec2(p.x * cr - p.y * sr, p.x * sr + p.y * cr);
          vec2 d = vec2(q.x * 0.7071 - q.y * 0.7071, q.x * 0.7071 + q.y * 0.7071);

          float mainStar = diamondRay(vec2(q.y, q.x), 42.0, 2.15) * 1.15 + diamondRay(q, 42.0, 2.35) * 0.95;
          float diagStar = (diamondRay(d, 52.0, 4.4) + diamondRay(vec2(d.y, d.x), 52.0, 4.4)) * 0.65;
          float core = exp(-r * r * 92.0) * 1.02;
          float halo = exp(-r * r * 11.5) * 0.34;
          float e = (mainStar * 0.85 + diagStar + core + halo) * pulse * smoothstep(1.0, 0.56, r) * gShow;
          vec3 col = mix(uStarOuter, uStarCore, clamp(core * 0.92 + e * 0.35, 0.0, 1.0));
          float a = clamp(e, 0.0, 0.96) * uPresence;
          gl_FragColor = vec4(col * a, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.crownStarFlare = new THREE.Mesh(flareGeo, flareMat);
    this.crownStarFlare.renderOrder = 11;
    this.starGroup.add(this.crownStarFlare);
  }

  applyTheme(theme) {
    if (!theme) return;
    this.theme = theme;
    const u = this.sharedUniforms;
    u.uPineDeep.value.set(theme.pineDeep);
    u.uPineMid.value.set(theme.pineMid);
    u.uPineRich.value.set(theme.pineRich);
    u.uFrostTip.value.set(theme.frostTip);
    u.uGoldMain.value.set(theme.goldMain);
    u.uGoldBright.value.set(theme.goldBright);
    u.uRibbonCol.value.set(theme.ribbonCol);
    u.uRibbonHi.value.set(theme.ribbonHi);
    u.uBulbWarm.value.set(theme.bulbWarm);
    u.uBulbMid.value.set(theme.bulbMid);
    u.uBulbBright.value.set(theme.bulbBright);
    u.uIcicleTint.value.set(theme.icicleTint);
    u.uStarOuter.value.set(theme.starOuter);
    u.uStarCore.value.set(theme.starCore);
    u.uAuraOuter.value.set(theme.auraOuter);
    u.uAuraCore.value.set(theme.auraCore);
    u.uCoreOuter.value.set(theme.coreOuter);
    u.uCoreInner.value.set(theme.coreInner);
    this._applyOrnamentPalette(theme.ornaments);
  }

  getWorldRibbonAnchors(outList) {
    this.root.updateMatrixWorld(true);
    const sx = this.sharedUniforms.uSway.value.x;
    const sy = this.sharedUniforms.uSway.value.y;
    const t = this.sharedUniforms.uTime.value;
    const g = this.sharedUniforms.uGrowth.value;

    for (let i = 0; i < this.ribbonAnchorsLocal.length; i++) {
      if (!outList[i]) outList[i] = new THREE.Vector3();
      const local = this.ribbonAnchorsLocal[i];
      const hNorm = Math.max(0, Math.min(1.12, local.y / TREE_HEIGHT));
      const mask = Math.min(1, Math.max(0, (g * 1.1 - (hNorm - 0.14)) / 0.2));
      const bend = Math.pow(hNorm, 1.72);
      const breeze = Math.sin(t * 1.45 + local.y * 2.8 + local.z * 2.1) * 0.011 * bend;
      outList[i].set(
        local.x * mask + sx * bend + breeze,
        local.y * Math.max(0.15, mask) + sy * bend * 0.55 - sx * sx * bend * 0.16,
        local.z * mask
      );
      outList[i].applyMatrix4(this.root.matrixWorld);
    }
    return outList;
  }

  sampleSilhouetteWorld(targetVec, rngFn = Math.random) {
    const g = Math.max(0.18, this.sharedUniforms.uGrowth.value);
    const hNorm = 0.12 + Math.pow(rngFn(), 0.85) * 0.84 * g;
    const tierPhase = (hNorm * 10.0) % 1;
    const r = firRadiusAt(hNorm, tierPhase * 0.4) * (0.72 + rngFn() * 0.36);
    const a = rngFn() * Math.PI * 2;
    const y = hNorm * TREE_HEIGHT;
    const bend = Math.pow(Math.min(1.12, hNorm), 1.72);
    const sx = this.sharedUniforms.uSway.value.x;
    const sy = this.sharedUniforms.uSway.value.y;
    targetVec.set(
      Math.cos(a) * r + sx * bend,
      y + sy * bend * 0.55,
      Math.sin(a) * r
    );
    targetVec.applyMatrix4(this.root.matrixWorld);
    return targetVec;
  }

  update(phys, nowSec) {
    this.root.position.set(phys.pos.x, phys.pos.y, phys.pos.z);
    this.root.scale.setScalar(Math.max(0.01, phys.scale));

    const spinY = nowSec * 0.24;
    this.root.rotation.set(0.06, spinY, phys.roll);

    // Keep palm contact aura level toward camera (never tilts sideways while tree spins)
    if (this.auraDisc) {
      this.auraDisc.rotation.y = -spinY;
    }

    // Update 3D crown star position following sway bend + growth pop
    if (this.starGroup) {
      const hNorm = 1.04;
      const bend = Math.pow(hNorm, 1.72);
      const sx = phys.sway.x;
      const sy = phys.sway.y;
      const g = phys.growth ?? 1;
      const yPos = THREE.MathUtils.lerp(0.18, TREE_HEIGHT + 0.08, Math.min(1, g * 1.05));
      this.starGroup.position.set(sx * bend, yPos + sy * bend * 0.55 - sx * sx * bend * 0.16, 0);
      // Counter-rotate starGroup against tree spinY so the 3D faceted star ALWAYS faces the viewer!
      this.starGroup.rotation.y = -spinY;
      const pop = Math.max(0.001, Math.min(1, (g - 0.68) / 0.3));
      this.starGroup.scale.setScalar(pop * (0.96 + 0.06 * Math.sin(nowSec * 3.0)));
      // Gentle faceted jewel sway facing camera — zero edge-on stick artifact at ANY time!
      this.crownStar3D.rotation.y = Math.sin(nowSec * 1.15) * 0.28;
      this.crownStar3D.rotation.z = Math.sin(nowSec * 0.85) * 0.06;
      this.crownStar3D.rotation.x = Math.cos(nowSec * 0.9) * 0.05;
    }

    // Update rotating fist star-core orbital rings
    if (this.coreGroup) {
      const ce = phys.coreEnergy ?? 0;
      this.coreGroup.visible = ce > 0.01 && (phys.presence ?? 1) > 0.01;
      const s = 0.72 + 0.34 * ce + 0.05 * Math.sin(nowSec * 5.0);
      this.coreGroup.scale.setScalar(s);
      this.coreRing1.rotation.z = nowSec * 1.9;
      this.coreRing1.rotation.x = Math.PI * 0.34 + Math.sin(nowSec * 1.3) * 0.18;
      this.coreRing2.rotation.z = -nowSec * 1.5;
      this.coreRing2.rotation.y = nowSec * 0.8;
    }

    const u = this.sharedUniforms;
    u.uTime.value = nowSec;
    u.uSway.value.set(phys.sway.x, phys.sway.y);
    u.uLandingGlow.value = phys.landingGlow ?? 0;
    u.uBloomWave.value = phys.bloomWave ?? 0;
    u.uGrowth.value = phys.growth ?? 1;
    u.uCoreEnergy.value = phys.coreEnergy ?? 0;
    u.uPresence.value = phys.presence ?? 1;
    u.uWorldScale.value = Math.max(0.35, phys.scale);
    u.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);

    this.root.visible = (phys.presence ?? 1) > 0.01;
  }

  setPresence(v) {
    this.sharedUniforms.uPresence.value = v;
  }

  dispose() {
    this.root.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) obj.material.dispose();
    });
  }
}

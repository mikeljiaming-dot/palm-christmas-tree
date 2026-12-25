/**
 * Full-screen WebGL camera/demo background pass rendered inside the unified canvas.
 * Matches coords.js object-fit:cover math exactly and applies a whisper-light edge vignette
 * so glowing particles and gold lights integrate naturally with the live scene.
 */

import * as THREE from 'three';

const BG_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.9999, 1.0);
  }
`;

const BG_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform sampler2D uTex;
  uniform vec2 uCoverScale;
  uniform vec2 uCoverOffset;
  uniform float uMirror;
  uniform float uVignette;
  uniform float uPalmLightStrength;
  uniform vec2 uPalmLightUv;
  uniform float uAspect;
  varying vec2 vUv;

  void main() {
    // Convert quad bottom-left vUv to source texture UV with cover crop & optional mirror
    float sx = vUv.x * uCoverScale.x + uCoverOffset.x;
    if (uMirror > 0.5) {
      sx = 1.0 - sx;
    }
    float sy = vUv.y * uCoverScale.y + uCoverOffset.y;
    vec2 sampleUv = clamp(vec2(sx, sy), vec2(0.001), vec2(0.999));

    vec3 col = texture2D(uTex, sampleUv).rgb;

    // Subtle photographic vignette to anchor luminous particles without crushing shadows
    vec2 centered = vUv - 0.5;
    float d2 = dot(centered * vec2(1.0, 0.92), centered * vec2(1.0, 0.92));
    float vig = 1.0 - smoothstep(0.18, 0.72, d2) * uVignette;
    col *= vig;

    // Subtle warm golden spill light cast onto the real scene right around the palm base
    if (uPalmLightStrength > 0.001) {
      vec2 delta = vUv - uPalmLightUv;
      delta.x *= uAspect;
      delta.y *= 1.35; // slightly flattened ellipse resembling warm spill on cupped hand
      float r = length(delta);
      float spill = exp(-r * r * 36.0) * 0.24 * uPalmLightStrength;
      float wideSpill = exp(-r * r * 8.5) * 0.08 * uPalmLightStrength;
      vec3 warmTint = vec3(1.0, 0.76, 0.42);
      // Screen-like warm bounce illumination: brightens skin naturally without blowing out to white
      col += (1.0 - col) * warmTint * (spill + wideSpill);
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export class BgVideoPass {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.texture = null;

    this.uniforms = {
      uTex: { value: null },
      uCoverScale: { value: new THREE.Vector2(1, 1) },
      uCoverOffset: { value: new THREE.Vector2(0, 0) },
      uMirror: { value: 0 },
      uVignette: { value: 0.14 },
      uPalmLightStrength: { value: 0 },
      uPalmLightUv: { value: new THREE.Vector2(0.5, 0.4) },
      uAspect: { value: 9 / 16 },
    };

    const geom = new THREE.PlaneGeometry(2, 2);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: BG_VERTEX,
      fragmentShader: BG_FRAGMENT,
      depthTest: false,
      depthWrite: false,
    });

    this.mesh = new THREE.Mesh(geom, mat);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  setSourceElement(el) {
    if (this.texture) {
      this.texture.dispose();
    }
    if (el instanceof HTMLVideoElement) {
      this.texture = new THREE.VideoTexture(el);
    } else {
      this.texture = new THREE.CanvasTexture(el);
    }
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;
    this.texture.colorSpace = THREE.NoColorSpace; // keep native camera colors crisp
    this.uniforms.uTex.value = this.texture;
  }

  updateTexture() {
    if (this.texture && !(this.texture instanceof THREE.VideoTexture)) {
      this.texture.needsUpdate = true;
    }
  }

  updateParams({ cover, mirrored, viewW, viewH, palmScreenUv, palmLightStrength }) {
    this.uniforms.uCoverScale.value.set(cover.scaleX, cover.scaleY);
    this.uniforms.uCoverOffset.value.set(cover.offsetX, cover.offsetY);
    this.uniforms.uMirror.value = mirrored ? 1.0 : 0.0;
    this.uniforms.uAspect.value = viewW / Math.max(1, viewH);

    if (palmScreenUv) {
      // bg shader uses bottom-left vUv where v = 1 - sv
      this.uniforms.uPalmLightUv.value.set(palmScreenUv.su, 1 - palmScreenUv.sv);
      this.uniforms.uPalmLightStrength.value = palmLightStrength;
    } else {
      this.uniforms.uPalmLightStrength.value = 0;
    }
  }

  render(renderer) {
    this.updateTexture();
    renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.texture?.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

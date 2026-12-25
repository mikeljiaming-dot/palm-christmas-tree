/**
 * Real-Scene AR Santa Claus & Prancing Reindeer Sleigh.
 * Renders directly inside the unified Three.js WebGL scene so it floats seamlessly
 * above the live camera view (and gets captured inside recorded videos during cameos!).
 *
 * High-DPI procedural storybook artwork (warm velvet crimson + brushed champagne gold)
 * with animated reindeer gallop bobbing, pulsing lantern halo, Rudolph nose glint,
 * shimmering golden reins, and a GPU stardust contrail behind the sleigh runners.
 */

import * as THREE from 'three';

function easeOutCubic(t) {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutCubic(t) {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Draw ornate crimson-velvet & gold sleigh with Santa holding a warm glowing lantern.
 */
function buildSleighTexture() {
  const w = 1024;
  const h = 640;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Subtle warm volumetric backlight halo behind Santa & sleigh so it pops over bright walls
  const back = ctx.createRadialGradient(500, 320, 40, 500, 320, 380);
  back.addColorStop(0, 'rgba(255, 224, 152, 0.34)');
  back.addColorStop(0.55, 'rgba(255, 190, 96, 0.12)');
  back.addColorStop(1, 'rgba(255, 180, 90, 0)');
  ctx.fillStyle = back;
  ctx.fillRect(0, 0, w, h);

  // Soft dark grounding shadow silhouette offset slightly for crisp contrast against white walls
  ctx.save();
  ctx.shadowColor = 'rgba(18, 10, 6, 0.42)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 12;

  // --- Gold sleigh runners ---
  ctx.strokeStyle = '#f3ca74';
  ctx.lineWidth = 18;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(155, 495);
  ctx.bezierCurveTo(260, 520, 610, 522, 745, 495);
  ctx.bezierCurveTo(815, 480, 848, 440, 825, 402);
  ctx.bezierCurveTo(806, 372, 762, 384, 766, 416);
  ctx.stroke();

  // Inner runner highlight
  ctx.strokeStyle = '#fff2c9';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(165, 490);
  ctx.bezierCurveTo(260, 514, 610, 516, 742, 490);
  ctx.bezierCurveTo(804, 476, 834, 444, 818, 412);
  ctx.stroke();

  // Runner struts
  ctx.strokeStyle = '#d79e3e';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(270, 445); ctx.lineTo(295, 508);
  ctx.moveTo(490, 448); ctx.lineTo(495, 512);
  ctx.moveTo(680, 432); ctx.lineTo(665, 504);
  ctx.stroke();

  // --- Overflowing velvet gift sack (back of sleigh) ---
  const sackGrad = ctx.createRadialGradient(295, 290, 20, 310, 330, 125);
  sackGrad.addColorStop(0, '#a64d36');
  sackGrad.addColorStop(0.55, '#6e2d22');
  sackGrad.addColorStop(1, '#3e1812');
  ctx.fillStyle = sackGrad;
  ctx.beginPath();
  ctx.ellipse(315, 318, 92, 108, -0.22, 0, Math.PI * 2);
  ctx.fill();

  // Peeking wrapped gifts
  const drawGift = (gx, gy, gw, gh, rot, bodyCol, ribCol) => {
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(rot);
    ctx.fillStyle = bodyCol;
    ctx.beginPath();
    ctx.roundRect(-gw / 2, -gh / 2, gw, gh, 7);
    ctx.fill();
    ctx.fillStyle = ribCol;
    ctx.fillRect(-gw / 2, -5, gw, 10);
    ctx.fillRect(-5, -gh / 2, 10, gh);
    ctx.restore();
  };
  drawGift(270, 212, 62, 54, -0.28, '#2d7a5b', '#f8d585');
  drawGift(342, 202, 54, 60, 0.18, '#f1e4cb', '#be2732');
  drawGift(315, 178, 42, 42, -0.1, '#d89b3c', '#fff4d8');

  // --- Santa Claus (seated warmly inside sleigh facing right) ---
  // Coat torso
  const coatGrad = ctx.createLinearGradient(410, 210, 560, 410);
  coatGrad.addColorStop(0, '#d82e39');
  coatGrad.addColorStop(0.55, '#b11b26');
  coatGrad.addColorStop(1, '#6f0f17');
  ctx.fillStyle = coatGrad;
  ctx.beginPath();
  ctx.moveTo(418, 395);
  ctx.bezierCurveTo(400, 300, 426, 222, 496, 218);
  ctx.bezierCurveTo(568, 216, 598, 286, 596, 395);
  ctx.closePath();
  ctx.fill();

  // White fur trim sash
  ctx.fillStyle = '#fdf7ec';
  ctx.beginPath();
  ctx.roundRect(472, 240, 22, 118, 11);
  ctx.fill();
  // Dark leather belt with gold buckle
  ctx.fillStyle = '#2d1c16';
  ctx.fillRect(420, 326, 174, 24);
  ctx.strokeStyle = '#f8d481';
  ctx.lineWidth = 6;
  ctx.strokeRect(474, 324, 32, 28);

  // Raised arm holding glowing lantern & reins
  ctx.strokeStyle = '#c4222d';
  ctx.lineWidth = 42;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(548, 268);
  ctx.quadraticCurveTo(632, 250, 692, 218);
  ctx.stroke();
  // White cuff
  ctx.fillStyle = '#fdf6ea';
  ctx.beginPath();
  ctx.ellipse(684, 222, 22, 24, -0.45, 0, Math.PI * 2);
  ctx.fill();
  // Mitten
  ctx.fillStyle = '#8b1e25';
  ctx.beginPath();
  ctx.arc(704, 214, 18, 0, Math.PI * 2);
  ctx.fill();

  // Santa head
  ctx.fillStyle = '#f3cab0';
  ctx.beginPath();
  ctx.arc(518, 178, 44, 0, Math.PI * 2);
  ctx.fill();
  // Rosy cheek & nose
  ctx.fillStyle = 'rgba(226, 98, 98, 0.35)';
  ctx.beginPath();
  ctx.arc(538, 186, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e28f78';
  ctx.beginPath();
  ctx.arc(554, 178, 8, 0, Math.PI * 2);
  ctx.fill();
  // Eye
  ctx.fillStyle = '#2d1c16';
  ctx.beginPath();
  ctx.arc(536, 168, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Fluffy beard & mustache
  ctx.fillStyle = '#fff9f0';
  ctx.beginPath();
  ctx.moveTo(492, 186);
  ctx.bezierCurveTo(496, 238, 526, 266, 562, 252);
  ctx.bezierCurveTo(582, 244, 588, 212, 566, 196);
  ctx.bezierCurveTo(548, 206, 514, 202, 492, 186);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(548, 194, 22, 10, 0.14, 0, Math.PI * 2);
  ctx.fill();

  // Iconic drooping crimson hat + fluffy white pompom
  const hatGrad = ctx.createLinearGradient(420, 90, 560, 165);
  hatGrad.addColorStop(0, '#a31722');
  hatGrad.addColorStop(0.6, '#d92f3b');
  hatGrad.addColorStop(1, '#e84a54');
  ctx.fillStyle = hatGrad;
  ctx.beginPath();
  ctx.moveTo(476, 152);
  ctx.bezierCurveTo(486, 92, 434, 86, 396, 118);
  ctx.bezierCurveTo(426, 116, 444, 134, 456, 152);
  ctx.bezierCurveTo(490, 138, 536, 134, 564, 158);
  ctx.closePath();
  ctx.fill();
  // Hat brim
  ctx.fillStyle = '#fff8ee';
  ctx.beginPath();
  ctx.ellipse(518, 152, 52, 16, 0.08, 0, Math.PI * 2);
  ctx.fill();
  // Pompom
  ctx.beginPath();
  ctx.arc(392, 124, 19, 0, Math.PI * 2);
  ctx.fill();

  // --- Ornate Crimson & Gold Sleigh Body ---
  const sleighGrad = ctx.createLinearGradient(170, 290, 740, 480);
  sleighGrad.addColorStop(0, '#7c0f19');
  sleighGrad.addColorStop(0.45, '#be1e2b');
  sleighGrad.addColorStop(0.75, '#9d1420');
  sleighGrad.addColorStop(1, '#5d0911');
  ctx.fillStyle = sleighGrad;
  ctx.beginPath();
  ctx.moveTo(195, 315);
  ctx.bezierCurveTo(155, 290, 150, 355, 200, 405);
  ctx.bezierCurveTo(230, 442, 260, 456, 330, 458);
  ctx.lineTo(665, 452);
  ctx.bezierCurveTo(725, 446, 758, 392, 742, 326);
  ctx.bezierCurveTo(732, 290, 692, 286, 682, 318);
  ctx.bezierCurveTo(672, 352, 646, 368, 598, 368);
  ctx.lineTo(395, 372);
  ctx.bezierCurveTo(328, 372, 266, 350, 232, 304);
  ctx.bezierCurveTo(218, 285, 206, 298, 195, 315);
  ctx.closePath();
  ctx.fill();

  // Brushed gold rim & scrollwork filigree along sleigh edge
  ctx.strokeStyle = '#f8d481';
  ctx.lineWidth = 10;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 224, 148, 0.82)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(270, 412);
  ctx.bezierCurveTo(355, 386, 445, 434, 540, 412);
  ctx.bezierCurveTo(615, 396, 665, 424, 706, 392);
  ctx.stroke();
  ctx.restore();

  // --- Warm glowing hanging lantern held by Santa ---
  ctx.strokeStyle = '#f6ce74';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(706, 214);
  ctx.lineTo(736, 226);
  ctx.lineTo(736, 250);
  ctx.stroke();

  const lx = 736;
  const ly = 272;
  const lGlow = ctx.createRadialGradient(lx, ly, 4, lx, ly, 120);
  lGlow.addColorStop(0, 'rgba(255, 250, 220, 0.96)');
  lGlow.addColorStop(0.24, 'rgba(255, 210, 108, 0.65)');
  lGlow.addColorStop(0.65, 'rgba(255, 168, 56, 0.16)');
  lGlow.addColorStop(1, 'rgba(255, 168, 56, 0)');
  ctx.fillStyle = lGlow;
  ctx.beginPath();
  ctx.arc(lx, ly, 120, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fff9df';
  ctx.strokeStyle = '#e7b34c';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(lx - 15, ly - 20, 30, 38, 8);
  ctx.fill();
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/**
 * Draw an elegant leaping reindeer silhouette with branching gold-tipped antlers,
 * crimson saddle blanket, bell collar, and optional glowing Rudolph nose.
 */
function buildReindeerTexture(isRudolph = false) {
  const w = 640;
  const h = 480;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Subtle warm rim backlight so antlers stay legible in dark & bright rooms
  const bg = ctx.createRadialGradient(340, 230, 30, 340, 230, 250);
  bg.addColorStop(0, 'rgba(255, 224, 152, 0.25)');
  bg.addColorStop(1, 'rgba(255, 200, 110, 0)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.shadowColor = 'rgba(16, 10, 6, 0.38)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 9;

  // --- Branching antlers (gold-kissed) ---
  const antlerGrad = ctx.createLinearGradient(420, 150, 480, 26);
  antlerGrad.addColorStop(0, '#6a442c');
  antlerGrad.addColorStop(0.65, '#b6834c');
  antlerGrad.addColorStop(1, '#f7d589');
  ctx.strokeStyle = antlerGrad;
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawAntler = (ox, oy, flip) => {
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.bezierCurveTo(ox + flip * 10, oy - 50, ox - flip * 28, oy - 88, ox - flip * 18, oy - 134);
    ctx.stroke();
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(ox - flip * 6, oy - 56);
    ctx.lineTo(ox + flip * 28, oy - 96);
    ctx.moveTo(ox - flip * 18, oy - 90);
    ctx.lineTo(ox - flip * 58, oy - 118);
    ctx.moveTo(ox - flip * 18, oy - 110);
    ctx.lineTo(ox + flip * 14, oy - 144);
    ctx.stroke();
    ctx.lineWidth = 10;
  };
  drawAntler(446, 152, 1);
  drawAntler(464, 150, 0.65);

  // --- Reindeer body & leaping legs ---
  const coat = ctx.createLinearGradient(160, 180, 500, 340);
  coat.addColorStop(0, '#72462b');
  coat.addColorStop(0.45, '#ad7248');
  coat.addColorStop(0.82, '#c88d5e');
  coat.addColorStop(1, '#855132');
  ctx.fillStyle = coat;

  // --- Graceful articulated leaping reindeer legs (bent knees, tapered thighs, zero stick legs!) ---
  const drawHindLeg = (hipX, hipY, kneeX, kneeY, hoofX, hoofY, col) => {
    ctx.strokeStyle = col;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 28;
    ctx.beginPath();
    ctx.moveTo(hipX, hipY);
    ctx.lineTo(kneeX, kneeY);
    ctx.stroke();
    ctx.lineWidth = 17;
    ctx.beginPath();
    ctx.moveTo(kneeX, kneeY);
    ctx.lineTo(hoofX, hoofY);
    ctx.stroke();
    ctx.fillStyle = '#2e1b12';
    ctx.beginPath();
    ctx.ellipse(hoofX - 3, hoofY + 4, 11, 7, -0.35, 0, Math.PI * 2);
    ctx.fill();
  };
  const drawFrontLeg = (shX, shY, kneeX, kneeY, hoofX, hoofY, col) => {
    ctx.strokeStyle = col;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 23;
    ctx.beginPath();
    ctx.moveTo(shX, shY);
    ctx.lineTo(kneeX, kneeY);
    ctx.stroke();
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.moveTo(kneeX, kneeY);
    ctx.lineTo(hoofX, hoofY);
    ctx.stroke();
    ctx.fillStyle = '#2e1b12';
    ctx.beginPath();
    ctx.ellipse(hoofX + 3, hoofY + 4, 11, 7, 0.25, 0, Math.PI * 2);
    ctx.fill();
  };

  drawHindLeg(206, 266, 152, 304, 88, 338, '#7a492c');
  drawHindLeg(232, 276, 186, 334, 128, 382, '#9b623d');
  drawFrontLeg(372, 274, 428, 314, 478, 304, '#8b5535');
  drawFrontLeg(394, 268, 464, 294, 514, 334, '#b8794d');

  // Sculpted tapered tail
  ctx.fillStyle = '#fbf2e4';
  ctx.beginPath();
  ctx.ellipse(174, 240, 22, 11, -0.52, 0, Math.PI * 2);
  ctx.fill();

  // Organic curved torso (wider chest & arched back)
  ctx.fillStyle = coat;
  ctx.beginPath();
  ctx.moveTo(182, 248);
  ctx.bezierCurveTo(212, 210, 292, 214, 356, 210);
  ctx.bezierCurveTo(408, 206, 434, 232, 424, 274);
  ctx.bezierCurveTo(406, 306, 326, 312, 256, 296);
  ctx.bezierCurveTo(208, 286, 176, 276, 182, 248);
  ctx.closePath();
  ctx.fill();

  // Cream chest fluff
  ctx.fillStyle = '#f2dfc8';
  ctx.beginPath();
  ctx.ellipse(396, 250, 32, 38, 0.25, 0, Math.PI * 2);
  ctx.fill();

  // Neck & proud lifted head
  ctx.fillStyle = coat;
  ctx.beginPath();
  ctx.moveTo(370, 232);
  ctx.bezierCurveTo(394, 186, 424, 152, 456, 152);
  ctx.lineTo(486, 178);
  ctx.bezierCurveTo(458, 212, 434, 250, 412, 272);
  ctx.closePath();
  ctx.fill();

  // Snout
  ctx.beginPath();
  ctx.ellipse(498, 176, 42, 22, 0.14, 0, Math.PI * 2);
  ctx.fill();

  // Ear
  ctx.beginPath();
  ctx.ellipse(438, 148, 22, 10, -0.55, 0, Math.PI * 2);
  ctx.fill();

  // Eye
  ctx.fillStyle = '#24150f';
  ctx.beginPath();
  ctx.arc(478, 166, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(479.5, 164.5, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Festive crimson saddle blanket with gold trim
  ctx.fillStyle = '#ba1f2c';
  ctx.strokeStyle = '#f7d27e';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(246, 214);
  ctx.quadraticCurveTo(304, 210, 358, 224);
  ctx.lineTo(346, 286);
  ctx.quadraticCurveTo(294, 278, 240, 272);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Gold bell collar harness
  ctx.strokeStyle = '#f5ca6d';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(382, 228);
  ctx.quadraticCurveTo(418, 246, 434, 272);
  ctx.stroke();
  ctx.fillStyle = '#ffe59c';
  for (const [bx, by] of [[398, 240], [416, 254], [430, 270]]) {
    ctx.beginPath();
    ctx.arc(bx, by, 7.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Nose (glowing ruby flare for Rudolph!)
  if (isRudolph) {
    const ng = ctx.createRadialGradient(536, 178, 3, 536, 178, 52);
    ng.addColorStop(0, 'rgba(255, 225, 215, 0.98)');
    ng.addColorStop(0.24, 'rgba(255, 58, 66, 0.92)');
    ng.addColorStop(0.55, 'rgba(255, 42, 54, 0.35)');
    ng.addColorStop(1, 'rgba(255, 42, 54, 0)');
    ctx.fillStyle = ng;
    ctx.beginPath();
    ctx.arc(536, 178, 52, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#361f18';
    ctx.beginPath();
    ctx.arc(536, 178, 8.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

const DUST_POOL = 160;

export class SantaIntro {
  constructor() {
    this.root = new THREE.Group();
    this.sleighGroup = new THREE.Group();
    this.root.add(this.sleighGroup);

    this.state = 'FLY_IN'; // 'FLY_IN' | 'HOVER' | 'FLY_OUT' | 'FLYBY_CAMEO' | 'IDLE'
    this.stateStartSec = 0;
    this.lastSec = 0;
    this.onIntroComplete = null;
    this.introDone = false;

    // 1. Santa & Sleigh plane (shifted cleanly so whole sleigh+reindeer team centers at x=0)
    const sleighTex = buildSleighTexture();
    const sleighMat = new THREE.MeshBasicMaterial({
      map: sleighTex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.sleighMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.89), sleighMat);
    this.sleighMesh.position.set(-0.78, -0.02, 0.04);
    this.sleighMesh.renderOrder = 15;
    this.sleighGroup.add(this.sleighMesh);

    // 2. Two leaping reindeer (centered nicely with Santa as one cohesive silhouette)
    const deerTex1 = buildReindeerTexture(false);
    const deerMat1 = new THREE.MeshBasicMaterial({
      map: deerTex1,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.deerBack = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.69), deerMat1);
    this.deerBack.position.set(0.28, 0.04, -0.03);
    this.deerBack.renderOrder = 13;
    this.sleighGroup.add(this.deerBack);

    const deerTex2 = buildReindeerTexture(true);
    const deerMat2 = new THREE.MeshBasicMaterial({
      map: deerTex2,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.deerLead = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.74), deerMat2);
    this.deerLead.position.set(0.76, 0.14, 0.06);
    this.deerLead.renderOrder = 14;
    this.sleighGroup.add(this.deerLead);

    // 3. Delicate glowing golden reins connecting Santa's mitten to reindeer collars
    const reinMat = new THREE.LineBasicMaterial({
      color: 0xffdd8e,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.reinGeo1 = new THREE.BufferGeometry();
    this.reinGeo2 = new THREE.BufferGeometry();
    this.reinLine1 = new THREE.Line(this.reinGeo1, reinMat);
    this.reinLine2 = new THREE.Line(this.reinGeo2, reinMat);
    this.reinLine1.renderOrder = 14;
    this.reinLine2.renderOrder = 14;
    this.sleighGroup.add(this.reinLine1, this.reinLine2);

    // 4. Subtle invitation halo aura behind Santa while hovering
    const inviteGeo = new THREE.PlaneGeometry(2.8, 1.5);
    const inviteMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
      },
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
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          p.y *= 1.25;
          float r = length(p);
          float aura = exp(-r * r * 3.4) * (0.38 + 0.10 * sin(uTime * 2.6));
          vec3 col = mix(vec3(1.0, 0.78, 0.34), vec3(1.0, 0.96, 0.84), exp(-r * r * 7.5));
          float a = aura * uOpacity * smoothstep(1.0, 0.55, r);
          gl_FragColor = vec4(col * a, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.inviteAura = new THREE.Mesh(inviteGeo, inviteMat);
    this.inviteAura.position.set(0.18, 0.06, -0.06);
    this.inviteAura.renderOrder = 12;
    this.sleighGroup.add(this.inviteAura);

    // 5. Golden stardust contrail particle pool following the sleigh
    this._initDustPool();
    this._updateReins(0);
    this.sleighGroup.position.set(-2.9, 1.55, 0.25);
  }

  _initDustPool() {
    this.dustCursor = 0;
    this.dustAccum = 0;
    this.dustPos = new Float32Array(DUST_POOL * 3);
    this.dustVel = new Float32Array(DUST_POOL * 3);
    this.dustLife = new Float32Array(DUST_POOL);
    this.dustMaxLife = new Float32Array(DUST_POOL);
    this.dustSize = new Float32Array(DUST_POOL);

    this.dustGeo = new THREE.BufferGeometry();
    this.dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPos, 3));
    this.dustGeo.setAttribute('aLife', new THREE.BufferAttribute(new Float32Array(DUST_POOL), 1));
    this.dustGeo.setAttribute('aSize', new THREE.BufferAttribute(this.dustSize, 1));

    this.dustUniforms = {
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uTime: { value: 0 },
    };
    const dustMat = new THREE.ShaderMaterial({
      uniforms: this.dustUniforms,
      vertexShader: /* glsl */ `
        attribute float aLife;
        attribute float aSize;
        uniform float uPixelRatio;
        varying float vLife;
        void main() {
          vLife = aLife;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float pop = smoothstep(0.0, 0.14, aLife) * smoothstep(1.0, 0.20, aLife);
          gl_PointSize = aLife > 0.001 ? aSize * pop * uPixelRatio * (3.4 / max(1.0, -mv.z)) : 0.0;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying float vLife;
        void main() {
          if (vLife <= 0.001) discard;
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;
          float ax = abs(p.x), ay = abs(p.y);
          float ray = smoothstep(0.14 * (1.0 - ax) + 0.02, 0.0, ay) * pow(max(0.0, 1.0 - ax / 0.85), 1.8)
                    + smoothstep(0.14 * (1.0 - ay) + 0.02, 0.0, ax) * pow(max(0.0, 1.0 - ay / 0.85), 1.8);
          float core = exp(-r * r * 38.0);
          float a = clamp((ray * 0.72 + core * 0.92) * smoothstep(1.0, 0.35, r) * smoothstep(0.0, 0.16, vLife), 0.0, 0.95);
          vec3 col = mix(vec3(1.0, 0.78, 0.34), vec3(1.0, 0.97, 0.88), core);
          gl_FragColor = vec4(col * a, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.dustPoints = new THREE.Points(this.dustGeo, dustMat);
    this.dustPoints.frustumCulled = false;
    this.dustPoints.renderOrder = 13;
    this.root.add(this.dustPoints);
  }

  _spawnDust(x, y, z, vx, vy, szBoost = 1) {
    const i = this.dustCursor;
    this.dustCursor = (this.dustCursor + 1) % DUST_POOL;
    this.dustPos[i * 3] = x + (Math.random() - 0.5) * 0.14;
    this.dustPos[i * 3 + 1] = y + (Math.random() - 0.5) * 0.12;
    this.dustPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.08;
    this.dustVel[i * 3] = vx + (Math.random() - 0.5) * 0.42;
    this.dustVel[i * 3 + 1] = vy + (Math.random() - 0.5) * 0.30 - 0.08;
    this.dustVel[i * 3 + 2] = 0;
    const ml = 0.75 + Math.random() * 0.85;
    this.dustLife[i] = ml;
    this.dustMaxLife[i] = ml;
    this.dustSize[i] = (18 + Math.random() * 24) * szBoost;
  }

  _updateReins(t) {
    const sampleRein = (geo, x0, y0, z0, x1, y1, z1, sag) => {
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const u = i / 12;
        const x = x0 + (x1 - x0) * u;
        const y = y0 + (y1 - y0) * u - Math.sin(u * Math.PI) * (sag + Math.sin(t * 6.0) * 0.012);
        const z = z0 + (z1 - z0) * u;
        pts.push(x, y, z);
      }
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    };
    // Santa mitten local coord relative to sleighMesh center (-0.78, -0.02, 0.04)
    const mx = -0.78 + (704 / 1024 - 0.5) * 1.42;
    const my = -0.02 + (0.5 - 214 / 640) * 0.89;
    sampleRein(this.reinGeo1, mx, my, 0.04, this.deerBack.position.x + 0.14, this.deerBack.position.y + 0.01, -0.02, 0.07);
    sampleRein(this.reinGeo2, mx, my, 0.05, this.deerLead.position.x + 0.14, this.deerLead.position.y + 0.01, 0.05, 0.09);
  }

  isIntroActive() {
    return !this.introDone && (this.state === 'FLY_IN' || this.state === 'HOVER' || this.state === 'FLY_OUT');
  }

  dismiss(nowSec = this.lastSec) {
    if (this.state !== 'FLY_IN' && this.state !== 'HOVER') return false;
    this.state = 'FLY_OUT';
    this.stateStartSec = nowSec;
    // Celebratory star burst on tap!
    const p = this.sleighGroup.position;
    for (let i = 0; i < 28; i++) {
      this._spawnDust(p.x + (Math.random() - 0.5) * 1.3, p.y + (Math.random() - 0.5) * 0.5, p.z, (Math.random() - 0.5) * 1.1, (Math.random() - 0.2) * 0.9, 1.35);
    }
    return true;
  }

  skipIntroImmediately() {
    this.introDone = true;
    this.state = 'IDLE';
    this.sleighGroup.visible = false;
    this.inviteAura.material.uniforms.uOpacity.value = 0;
    this.onIntroComplete?.();
  }

  triggerCameo(nowSec = this.lastSec) {
    if (this.state === 'FLY_IN' || this.state === 'HOVER' || this.state === 'FLY_OUT') return false;
    this.state = 'FLYBY_CAMEO';
    this.stateStartSec = nowSec;
    this.sleighGroup.visible = true;
    return true;
  }

  setHoverForVerify(nowSec = this.lastSec) {
    this.introDone = false;
    this.state = 'HOVER';
    this.stateStartSec = nowSec;
    this.sleighGroup.visible = true;
    this.sleighGroup.position.set(-0.08, 0.36, 0.25);
    this.sleighGroup.rotation.set(0, 0, 0.04);
    this.inviteAura.material.uniforms.uOpacity.value = 1.0;
    for (let i = 0; i < 24; i++) {
      this._spawnDust(-0.6 - i * 0.06, 0.22 + Math.sin(i * 0.4) * 0.08, 0.2, -0.35, 0.02, 1.0);
    }
  }

  /**
   * Generous mobile touch hit-test against sleigh bounding region in screen UV [0..1].
   */
  hitTestScreenUv(su, sv, camera) {
    if (this.state !== 'HOVER' && this.state !== 'FLY_IN') return false;
    const center = new THREE.Vector3(0.05, 0.05, 0).applyMatrix4(this.sleighGroup.matrixWorld);
    const proj = center.project(camera);
    const cSu = (proj.x + 1) * 0.5;
    const cSv = (1 - proj.y) * 0.5;
    return Math.abs(su - cSu) < 0.42 && Math.abs(sv - cSv) < 0.22;
  }

  update(dt, nowSec, viewAspect = 9 / 16) {
    const safeDt = Math.min(0.05, Math.max(1 / 240, dt));
    this.lastSec = nowSec;
    const elapsed = nowSec - this.stateStartSec;

    // Fit ENTIRE sleigh + both reindeer + Rudolph cleanly inside narrow 9:16 portrait phones!
    const baseScale = viewAspect < 0.72 ? 0.62 : 0.96;
    let emitRate = 0;

    if (this.state === 'FLY_IN') {
      this.sleighGroup.visible = true;
      const p = Math.min(1, elapsed / 1.8);
      const e = easeOutCubic(p);
      const x = -2.6 + 2.62 * e;
      const y = 1.45 - 1.12 * e + Math.sin(p * Math.PI) * 0.22;
      this.sleighGroup.position.set(x, y, 0.25);
      this.sleighGroup.scale.setScalar(baseScale * (0.72 + 0.28 * e));
      this.sleighGroup.rotation.z = 0.16 * (1 - e) + 0.04;
      this.inviteAura.material.uniforms.uOpacity.value = e;
      emitRate = 48;
      if (p >= 1) {
        this.state = 'HOVER';
        this.stateStartSec = nowSec;
      }
    } else if (this.state === 'HOVER') {
      this.sleighGroup.visible = true;
      const bobY = Math.sin(nowSec * 1.9) * 0.065;
      const bobX = Math.sin(nowSec * 0.85) * 0.035;
      this.sleighGroup.position.set(0.02 + bobX, 0.34 + bobY, 0.25);
      this.sleighGroup.scale.setScalar(baseScale * (1.0 + Math.sin(nowSec * 1.5) * 0.02));
      this.sleighGroup.rotation.z = 0.035 + Math.sin(nowSec * 1.4) * 0.022;
      this.inviteAura.material.uniforms.uOpacity.value = 0.88 + 0.12 * Math.sin(nowSec * 2.4);
      emitRate = 22;
    } else if (this.state === 'FLY_OUT') {
      this.sleighGroup.visible = true;
      const p = Math.min(1, elapsed / 1.25);
      const e = easeInOutCubic(p);
      const x = 0.02 + 3.25 * e;
      const y = 0.34 + 1.85 * Math.pow(e, 1.35);
      this.sleighGroup.position.set(x, y, 0.25);
      this.sleighGroup.scale.setScalar(baseScale * (1.0 - 0.35 * e));
      this.sleighGroup.rotation.z = 0.04 + 0.26 * e;
      this.inviteAura.material.uniforms.uOpacity.value = Math.max(0, 1 - p * 2.2);
      emitRate = 76;
      if (p >= 1) {
        this.state = 'IDLE';
        this.introDone = true;
        this.sleighGroup.visible = false;
        this.onIntroComplete?.();
      }
    } else if (this.state === 'FLYBY_CAMEO') {
      this.sleighGroup.visible = true;
      const p = Math.min(1, elapsed / 4.2);
      const x = -2.4 + 4.8 * p;
      const y = 1.28 + Math.sin(p * Math.PI * 2.0) * 0.16 + p * 0.10;
      this.sleighGroup.position.set(x, y, -0.35);
      this.sleighGroup.scale.setScalar(baseScale * 0.86);
      this.sleighGroup.rotation.z = 0.06 + Math.cos(p * Math.PI * 2.0) * 0.08;
      this.inviteAura.material.uniforms.uOpacity.value = 0.48 * Math.sin(p * Math.PI);
      emitRate = 56;
      if (p >= 1) {
        this.state = 'IDLE';
        this.sleighGroup.visible = false;
      }
    } else {
      this.sleighGroup.visible = false;
      this.inviteAura.material.uniforms.uOpacity.value = 0;
    }

    // Animated prancing gallop for both reindeer
    if (this.sleighGroup.visible) {
      this.deerBack.position.y = 0.04 + Math.sin(nowSec * 6.2) * 0.036;
      this.deerBack.rotation.z = Math.sin(nowSec * 6.2 + 0.8) * 0.065;
      this.deerLead.position.y = 0.14 + Math.sin(nowSec * 6.2 + 1.2) * 0.042;
      this.deerLead.rotation.z = Math.sin(nowSec * 6.2 + 2.0) * 0.075;
      this._updateReins(nowSec);
    }

    // Emit stardust trail behind sleigh runners
    if (emitRate > 0) {
      this.dustAccum += emitRate * safeDt;
      const sp = this.sleighGroup.position;
      const sc = this.sleighGroup.scale.x;
      while (this.dustAccum >= 1) {
        this.dustAccum -= 1;
        this._spawnDust(
          sp.x - 0.82 * sc,
          sp.y - 0.18 * sc + (Math.random() - 0.5) * 0.24 * sc,
          sp.z,
          -0.45 - Math.random() * 0.35,
          0.02,
          sc
        );
      }
    }

    // Integrate dust pool
    const lifeAttr = this.dustGeo.attributes.aLife;
    for (let i = 0; i < DUST_POOL; i++) {
      if (this.dustLife[i] <= 0) {
        lifeAttr.array[i] = 0;
        continue;
      }
      this.dustLife[i] -= safeDt;
      if (this.dustLife[i] <= 0) {
        lifeAttr.array[i] = 0;
        continue;
      }
      this.dustPos[i * 3] += this.dustVel[i * 3] * safeDt;
      this.dustPos[i * 3 + 1] += (this.dustVel[i * 3 + 1] - 0.08) * safeDt;
      this.dustVel[i * 3] *= Math.exp(-safeDt * 1.4);
      lifeAttr.array[i] = this.dustLife[i] / this.dustMaxLife[i];
    }
    this.dustGeo.attributes.position.needsUpdate = true;
    lifeAttr.needsUpdate = true;
    this.dustGeo.attributes.aSize.needsUpdate = true;
    this.inviteAura.material.uniforms.uTime.value = nowSec;
    this.dustUniforms.uTime.value = nowSec;
    this.dustUniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
  }

  dispose() {
    this.root.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        obj.material.map?.dispose?.();
        obj.material.dispose();
      }
    });
  }
}

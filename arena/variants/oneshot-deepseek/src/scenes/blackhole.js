// Token Yearbook 2026 · blackhole (global 17.25–30.35 s)
// Gargantua-class accretion disk (shader), gravitational lensing halo, photon ring,
// nine spectral brand arcs, Top-3 brand monuments, camera-attached legend and the
// MC1 handoff into the twin-galaxy cores at fixed normalized screen positions.
// Everything is a pure function of localT.

import * as THREE from 'three';
import {
  clamp,
  lerp,
  smoothstep,
  easeOutCubic,
  easeInOutCubic,
  easeOutBack,
  mulberry32,
  TAU,
  PI,
} from '../shared/utils.js';
import {
  createBackdrop,
  createStarfield,
  glowSprite,
  glowTexture,
  makeCanvasTexture,
} from '../shared/materials.js';
import { createText3D, createLabel3D, FONT_MONO } from '../shared/text3d.js';
import { createPelicanRider, updatePelicanRider } from '../shared/pelican.js';

const FOV = 40;
const ASPECT = 16 / 9;
const TAN_HALF = Math.tan((FOV * Math.PI) / 360);
const OUTER_R = 7.2;
const INNER_R = 1.74;

// MC1 handoff: normalized screen anchors of the two galaxy cores at localT 13.10.
const MC1 = {
  host: { nx: 0.417, ny: 0.523 },
  comp: { nx: 0.583, ny: 0.44 },
  depth: 15.5,
};

// Camera path keyframes: [t, px, py, pz, tx, ty, tz]
const CAM_KEYS = [
  [0.0, 0.0, 0.3, 9.93, 0.0, 0.0, 0.0],
  [0.45, 0.15, 0.8, 11.6, -0.05, 0.05, 0.0],
  [0.95, 0.35, 1.05, 13.1, -0.38, 0.1, 0.0],
  [1.35, 0.42, 1.1, 13.55, -0.45, 0.12, 0.0],
  [2.1, 0.95, 1.55, 15.6, 0.1, 0.12, 0.0],
  [2.95, 1.5, 1.95, 18.1, 1.05, 0.15, 0.0],
  [3.9, 2.1, 2.15, 19.1, 1.72, 0.15, 0.0],
  [5.3, 2.55, 2.2, 19.3, 1.9, 0.15, 0.0],
  [7.45, 2.45, 2.25, 19.55, 1.9, 0.15, 0.0],
  [9.55, 0.7, 2.3, 20.0, 1.9, 0.15, 0.0],
  [11.6, -1.35, 2.3, 19.7, 1.55, 0.15, 0.0],
  [12.35, -0.6, 2.35, 24.0, 0.55, 0.38, 0.0],
  [13.1, 0.0, 2.45, 30.0, 0.0, 0.52, 0.0],
];

// Pelican skiff path (singularity-skiff): sweeps the lower-left foreground, then dives behind the disk.
const PEL_KEYS = [
  [1.95, -10.5, -2.4, 3.2],
  [3.2, -7.2, -3.0, 5.2],
  [4.8, -5.4, -3.2, 5.8],
  [6.4, -4.6, -3.3, 5.0],
  [7.8, -4.0, -2.9, 3.0],
  [8.8, -3.2, -2.1, 0.4],
  [9.6, -1.2, -1.3, -3.0],
];

// ── small math helpers ──────────────────────────────────────────────────────

function sampleKeys(keys, t) {
  const n = keys.length;
  if (t <= keys[0][0]) return keys[0].slice(1);
  if (t >= keys[n - 1][0]) return keys[n - 1].slice(1);
  let i = 0;
  while (i < n - 2 && t > keys[i + 1][0]) i++;
  const k0 = keys[i];
  const k1 = keys[i + 1];
  const t0 = k0[0];
  const t1 = k1[0];
  const h = t1 - t0;
  const s = (t - t0) / h;
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  const out = [];
  for (let c = 1; c < k0.length; c++) {
    const p0 = k0[c];
    const p1 = k1[c];
    const m0 = i === 0 ? 0 : ((p1 - keys[i - 1][c]) / (t1 - keys[i - 1][0])) * h;
    const m1 = i + 2 >= n ? 0 : ((keys[i + 2][c] - p0) / (keys[i + 2][0] - t0)) * h;
    out.push(h00 * p0 + h10 * m0 + h01 * p1 + h11 * m1);
  }
  return out;
}

function gauss(t, center, width) {
  const d = t - center;
  return Math.exp(-(d * d) / (width * width));
}

function camLocal(nx, ny, depth) {
  const ndcX = nx * 2 - 1;
  const ndcY = 1 - ny * 2;
  return new THREE.Vector3(ndcX * depth * TAN_HALF * ASPECT, ndcY * depth * TAN_HALF, -depth);
}

function roundRectPath(c, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + rr, y);
  c.arcTo(x + w, y, x + w, y + h, rr);
  c.arcTo(x + w, y + h, x, y + h, rr);
  c.arcTo(x, y + h, x, y, rr);
  c.arcTo(x, y, x + w, y, rr);
  c.closePath();
}

// Opacity fade cache: collects every transparent material under a subtree.
function collectFade(root) {
  const seen = new Set();
  const list = [];
  root.traverse((o) => {
    if (!o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m || seen.has(m.uuid)) continue;
      if (!m.transparent || typeof m.opacity !== 'number') continue;
      seen.add(m.uuid);
      list.push({ m, base: m.opacity });
    }
  });
  return list;
}

function applyFade(list, k) {
  for (let i = 0; i < list.length; i++) list[i].m.opacity = list[i].base * k;
}

// ── GLSL chunks ─────────────────────────────────────────────────────────────

const GLSL_NOISE = /* glsl */ `
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 345.45));
    p += dot(p, p + 34.345);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 3; i++) {
      v += amp * vnoise(p);
      p = p * 2.03 + vec2(17.1, -9.7);
      amp *= 0.5;
    }
    return v;
  }
`;

const DISK_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uReveal;
  uniform float uBright;
  uniform float uInnerR;
  uniform float uOuterR;
  uniform vec3 uHot;
  uniform vec3 uMid;
  uniform vec3 uOut;
  ${GLSL_NOISE}
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float R = uOuterR;
    float r = length(p) * R;
    float rn = r / uInnerR;
    if (rn < 0.96) discard;

    // differential (Keplerian-like) rotation shears the sample frame by radius
    float omega = 0.66 * pow(max(rn, 1.0), -1.42);
    float rot = uTime * omega;
    float cr = cos(rot);
    float sr = sin(rot);
    vec2 q = vec2(p.x * cr - p.y * sr, p.x * sr + p.y * cr) * (R / uInnerR);
    float rr = length(q);
    float aa = atan(q.y, q.x);

    // radial envelope; uReveal expands the outer edge from a thin ring into the full disk
    float rMax = mix(1.17, 4.15, smoothstep(0.0, 1.0, uReveal));
    float inner = smoothstep(0.975, 1.03, rn);
    float outer = 1.0 - smoothstep(rMax * 0.6, rMax, rn);
    float env = inner * outer;
    if (env < 0.002) discard;

    // cloud structure advected by the differential rotation
    float n1 = fbm(q * 1.55 + vec2(3.1, 7.7));
    float n2 = fbm(q * 4.2 + vec2(-5.3, 2.9) + n1 * 0.9);
    float cloud = clamp(n1 * 0.95 + n2 * 0.55, 0.0, 1.0);

    // thin concentric orbital filaments
    float ringA = 0.5 + 0.5 * sin(rn * 21.0 + n1 * 9.0);
    ringA = pow(max(ringA, 0.0), 3.0);
    float ringB = 0.5 + 0.5 * sin(rn * 45.0 + n2 * 11.0 + 1.7);
    ringB = pow(max(ringB, 0.0), 5.0);
    // trailing spiral arms (integer angular frequency hides the seam)
    float spiral = 0.5 + 0.5 * sin(aa * 3.0 + rr * 3.4 + n1 * 2.2);

    float k = clamp((rn - 1.0) / 3.15, 0.0, 1.0);
    float fall = pow(max(1.0 - k, 0.0), 1.55);
    float streak = 0.5 + 0.5 * ringA;
    float fine = 0.78 + 0.6 * ringB;
    float dens = (0.2 + 0.98 * cloud) * (0.42 + 0.58 * spiral) * streak * fine;

    // hot inner rim
    float rd = rn - 1.02;
    float rim = exp(-rd * rd * 26.0);
    float rd2 = rn - 1.0;
    float rim2 = exp(-rd2 * rd2 * 3.0);

    vec3 col = mix(uHot, uMid, smoothstep(0.0, 0.42, k));
    col = mix(col, uOut, smoothstep(0.42, 1.0, k));

    float inten = (0.3 + 1.18 * fall) * uBright;
    vec3 outc = col * dens * inten * env * 1.6;
    outc += uHot * rim * (0.5 + 0.5 * cloud) * env * uBright * 0.72;
    outc += uMid * rim2 * (0.22 + 0.4 * cloud) * env * uBright * 0.5;
    gl_FragColor = vec4(outc, 1.0);
  }
`;

const HALO_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uBright;
  uniform float uOuterR;
  uniform vec3 uTop;
  uniform vec3 uBot;
  uniform vec3 uArc;
  ${GLSL_NOISE}
  void main() {
    vec2 q = (vUv * 2.0 - 1.0) * uOuterR;
    float r = length(q);
    float lift = abs(q.y) / max(r, 1e-4);
    float topness = smoothstep(0.2, 0.93, lift);
    float d = (r - 2.12) / 0.62;
    float band = exp(-d * d * 1.7);
    float n = fbm(vec2(q.x * 3.1, q.y * 0.85) + vec2(0.0, uTime * 0.07));
    float n2 = fbm(vec2(q.x * 7.2, q.y * 2.1) + vec2(uTime * 0.05, 3.7));
    float streak = 0.5 + 0.5 * sin(r * 27.0 + n * 7.0 + n2 * 3.0);
    streak = pow(max(streak, 0.0), 2.0);
    float innerFade = smoothstep(1.6, 1.86, r);
    float v = band * topness * innerFade * (0.35 + 0.8 * n) * (0.42 + 0.58 * streak);
    float da = r - 1.99;
    float arc = exp(-da * da * 80.0) * topness * innerFade;
    vec3 col = mix(uBot, uTop, smoothstep(-0.55, 0.55, q.y));
    vec3 outc = col * v * 1.3 + uArc * arc * 0.75;
    gl_FragColor = vec4(outc * uBright, 1.0);
  }
`;

const MOTE_VERT = /* glsl */ `
  attribute float aR;
  attribute float aA;
  attribute float aY;
  attribute float aS;
  attribute float aSize;
  attribute float aPh;
  attribute vec3 aCol;
  uniform float uTime;
  uniform float uScale;
  uniform float uOpacity;
  varying vec3 vCol;
  varying float vA;
  void main() {
    float ang = aA + uTime * aS / pow(max(aR, 1.0), 1.35);
    vec3 pos = vec3(cos(ang) * aR, aY + 0.14 * sin(uTime * 0.8 + aPh), sin(ang) * aR);
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_PointSize = clamp(aSize * uScale / max(-mv.z, 1.0), 1.0, 10.0);
    vCol = aCol;
    vA = uOpacity * (0.62 + 0.38 * sin(uTime * 1.9 + aPh * 3.1));
    gl_Position = projectionMatrix * mv;
  }
`;

const DUST_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aPh;
  attribute vec3 aCol;
  uniform float uTime;
  uniform float uScale;
  uniform float uOpacity;
  varying vec3 vCol;
  varying float vA;
  void main() {
    vec3 pos = position;
    pos.x += sin(uTime * 0.21 + aPh) * 0.55;
    pos.y += cos(uTime * 0.17 + aPh * 1.7) * 0.4;
    pos.z += sin(uTime * 0.13 + aPh * 2.3) * 0.5;
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_PointSize = clamp(aSize * uScale / max(-mv.z, 1.0), 1.0, 7.0);
    vCol = aCol;
    vA = uOpacity * (0.55 + 0.45 * sin(uTime * 0.9 + aPh * 2.1));
    gl_Position = projectionMatrix * mv;
  }
`;

const DOT_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vCol;
  varying float vA;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p) * 2.0;
    float core = exp(-d * d * 9.0);
    float a = exp(-d * d * 4.0) * vA;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vCol * (0.8 + 0.6 * core), a);
  }
`;

const GALAXY_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uSpin;
  uniform float uSeed;
  uniform float uBright;
  uniform float uOpacity;
  uniform vec3 uCore;
  uniform vec3 uArmA;
  uniform vec3 uArmB;
  ${GLSL_NOISE}
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float rr = max(r, 1e-3);
    float a = atan(p.y, p.x);
    float n = fbm(p * 2.6 + uSeed);
    float n2 = fbm(p * 6.0 - uSeed * 1.7 + n);
    float warp = (n - 0.5) * 1.5;
    float phase = a * 2.0 - uSpin * 2.7 * log(rr) + uTime * 0.42 * uSpin + warp + uSeed;
    float arms = 0.5 + 0.5 * cos(phase);
    arms = pow(max(arms, 0.0), 2.4);
    float arms2 = 0.5 + 0.5 * cos(phase * 2.0 + 1.3 + n2 * 2.0);
    arms2 = pow(max(arms2, 0.0), 3.0) * 0.32;
    float armEnv = smoothstep(0.06, 0.22, r) * (1.0 - smoothstep(0.42, 1.0, r));
    float cloud = 0.45 + 0.9 * n2;
    float diskGlow = exp(-r * r * 5.5) * 0.5;
    float core = exp(-r * r * 34.0);
    float core2 = exp(-r * r * 9.0);
    vec3 armCol = mix(uArmA, uArmB, smoothstep(0.12, 0.85, r));
    vec3 col = armCol * (arms + arms2) * armEnv * cloud * 1.5;
    col += mix(uArmA, uArmB, 0.4) * diskGlow * (0.55 + 0.45 * n);
    col += uCore * core * 2.2;
    col += uCore * core2 * 0.5;
    float alpha = 1.0 - smoothstep(0.8, 1.0, r);
    gl_FragColor = vec4(col * uBright * uOpacity * alpha, 1.0);
  }
`;

const BRIDGE_VERT = /* glsl */ `
  attribute float aSide;
  attribute float aFlow;
  varying vec2 vUv;
  varying float vSide;
  varying float vFlow;
  void main() {
    vUv = uv;
    vSide = aSide;
    vFlow = aFlow;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BRIDGE_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  varying float vSide;
  varying float vFlow;
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uHost;
  uniform vec3 uComp;
  uniform vec3 uMid;
  void main() {
    float edge = 1.0 - abs(vUv.y * 2.0 - 1.0);
    float core = pow(max(edge, 0.0), 2.2);
    float soft = pow(max(edge, 0.0), 0.8);
    float flow = 0.5 + 0.5 * sin((vFlow * 2.0 - uTime * 0.55) * 6.2831853 * 4.0);
    float beads = pow(max(flow, 0.0), 5.0);
    vec3 col = mix(uHost, uComp, smoothstep(0.18, 0.82, vSide));
    float midW = 1.0 - abs(vSide * 2.0 - 1.0);
    col = mix(col, uMid, 0.4 * midW);
    float inten = (0.5 + 0.5 * midW) * (0.5 + 0.8 * beads);
    vec3 outc = col * (core * 1.45 + soft * 0.22) * inten * 1.6;
    outc += vec3(1.0, 0.96, 0.9) * core * beads * 0.5;
    gl_FragColor = vec4(outc * uOpacity, 1.0);
  }
`;

// Derive 3D brand-monument styling from whatever family colour the dataset provides.
function parseHex(hex, fallback) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  const v = m ? parseInt(m[1], 16) : parseInt(String(fallback).replace('#', ''), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
function mixHex(a, b, t) {
  const ca = parseHex(a, '#8aa4ff');
  const cb = parseHex(b, '#ffffff');
  const ch = (i) => Math.round(ca[i] + (cb[i] - ca[i]) * clamp(t, 0, 1)).toString(16).padStart(2, '0');
  return `#${ch(0)}${ch(1)}${ch(2)}`;
}
function brandStyleFor(fam) {
  const base = /^#[0-9a-f]{6}$/i.test(String(fam?.color || '')) ? fam.color : '#8aa4ff';
  const accent = /^#[0-9a-f]{6}$/i.test(String(fam?.color2 || '')) ? fam.color2 : mixHex(base, '#ffffff', 0.35);
  return {
    gradient: [mixHex(accent, '#ffffff', 0.5), base],
    stroke: mixHex(accent, '#ffffff', 0.6),
    sideColor: mixHex(base, '#05060f', 0.66),
    sideBright: mixHex(base, '#ffffff', 0.16),
    glowColor: accent,
    glowOpacity: 0.3,
    flash: mixHex(accent, '#ffffff', 0.25),
  };
}
const FALLBACK_FAMILY = {
  name: 'Other',
  id: 'other',
  label: 'Other',
  labelZh: 'Other',
  labelEn: 'Other',
  pct: '—',
  share: 0,
  total: 0,
  calls: 0,
  color: '#8aa4ff',
  color2: '#c7d2ff',
};

const PCT_STYLE = {
  gradient: ['#fff8ea', '#ffcf7a'],
  stroke: '#ffe7b8',
  sideColor: '#6b4315',
  sideBright: '#c8913f',
  glowColor: '#ffbe5c',
  glowOpacity: 0.22,
};

const SPECTRAL = [
  { color: '#4D6BFE', r: 3.52, arc: 0.7, op: 0.64, a0: 0.2, spd: 0.42 },
  { color: '#6f7cff', r: 3.88, arc: 0.52, op: 0.54, a0: 2.3, spd: -0.34 },
  { color: '#B48BFF', r: 4.22, arc: 0.64, op: 0.58, a0: 4.1, spd: 0.3 },
  { color: '#00D2FF', r: 4.56, arc: 0.76, op: 0.66, a0: 1.1, spd: 0.38 },
  { color: '#59e3ff', r: 4.9, arc: 0.48, op: 0.48, a0: 3.4, spd: -0.28 },
  { color: '#ffbe5c', r: 5.24, arc: 0.6, op: 0.52, a0: 5.1, spd: 0.26 },
  { color: '#D97757', r: 5.58, arc: 0.5, op: 0.46, a0: 0.9, spd: -0.32 },
  { color: '#10A37F', r: 5.9, arc: 0.54, op: 0.48, a0: 2.8, spd: 0.3 },
  { color: '#FF3B6B', r: 6.22, arc: 0.6, op: 0.52, a0: 4.7, spd: -0.36 },
];

// ── scene ───────────────────────────────────────────────────────────────────

export function createBlackhole(ctx) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, ASPECT, 0.1, 700);
  camera.position.set(0, 0.3, 9.93);
  camera.lookAt(0, 0, 0);
  scene.add(camera);

  let curLang = ctx && ctx.lang === 'en' ? 'en' : 'zh';

  // Backdrop + deep-space star layers
  scene.add(
    createBackdrop({
      top: '#0a1430',
      bottom: '#02030a',
      accent: '#ff9b3c',
      accentStrength: 0.12,
      radius: 320,
    })
  );

  const starsFar = createStarfield({
    count: 2500,
    radius: 160,
    innerRadius: 70,
    seed: 20261,
    opacity: 0.9,
    size: 1.0,
    color: '#dfe9ff',
    accent: '#ffd9a0',
    accentChance: 0.2,
    twinkle: 0.4,
  });
  scene.add(starsFar);
  const starsNear = createStarfield({
    count: 900,
    radius: 240,
    innerRadius: 100,
    seed: 7771,
    opacity: 0.78,
    size: 1.5,
    color: '#cfe0ff',
    accent: '#ffcf8a',
    accentChance: 0.22,
    twinkle: 0.55,
    flat: 0.85,
  });
  scene.add(starsNear);

  // Ambient nebula tints far behind the hole
  const nebWarm = glowSprite({ color: '#ff9b3c', size: 86, opacity: 0.11 });
  nebWarm.position.set(-14, -4, -70);
  scene.add(nebWarm);
  const nebCool = glowSprite({ color: '#4d6bfe', size: 96, opacity: 0.09 });
  nebCool.position.set(20, 8, -80);
  scene.add(nebCool);

  // ── Black hole ────────────────────────────────────────────────────────────
  const bhGroup = new THREE.Group();
  scene.add(bhGroup);

  const core = new THREE.Mesh(
    new THREE.SphereGeometry(1.56, 64, 48),
    new THREE.MeshBasicMaterial({ color: '#010206' })
  );
  bhGroup.add(core);

  const diskGroup = new THREE.Group();
  diskGroup.rotation.x = 0.07;
  diskGroup.rotation.z = -0.06;
  bhGroup.add(diskGroup);

  const diskMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uBright: { value: 1 },
      uInnerR: { value: INNER_R },
      uOuterR: { value: OUTER_R },
      uHot: { value: new THREE.Color('#fff0d6') },
      uMid: { value: new THREE.Color('#ff9b3c') },
      uOut: { value: new THREE.Color('#c94a12') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: DISK_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const disk = new THREE.Mesh(new THREE.PlaneGeometry(OUTER_R * 2, OUTER_R * 2, 1, 1), diskMat);
  disk.rotation.x = -Math.PI / 2;
  disk.frustumCulled = false;
  diskGroup.add(disk);

  // Gravitational lensing halo (billboarded toward the camera around Y)
  const haloGroup = new THREE.Group();
  haloGroup.rotation.x = -0.1;
  bhGroup.add(haloGroup);
  const HALO_R = 3.1;
  const haloMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBright: { value: 0 },
      uOuterR: { value: HALO_R },
      uTop: { value: new THREE.Color('#ffe2b0') },
      uBot: { value: new THREE.Color('#ff8a34') },
      uArc: { value: new THREE.Color('#fff0d2') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: HALO_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const halo = new THREE.Mesh(new THREE.RingGeometry(1.6, HALO_R, 128, 1), haloMat);
  halo.frustumCulled = false;
  haloGroup.add(halo);

  // Thin lensing arcs hugging the top and bottom of the shadow
  const haloArcs = [];
  const ARC_DEFS = [
    { r: 2.02, tube: 0.02, arc: 0.68 * PI, start: 0.16 * PI, color: '#ffe6b8', k: 1.9, op: 0.72 },
    { r: 2.24, tube: 0.014, arc: 0.58 * PI, start: 0.21 * PI, color: '#ffb866', k: 1.5, op: 0.5 },
    { r: 2.42, tube: 0.012, arc: 0.5 * PI, start: 0.25 * PI, color: '#ffd9a0', k: 1.3, op: 0.32 },
  ];
  for (const a of ARC_DEFS) {
    const geo = new THREE.TorusGeometry(a.r, a.tube, 6, 96, a.arc);
    const mk = (rotZ) => {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(a.color).multiplyScalar(a.k),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.rotation.z = rotZ;
      m.frustumCulled = false;
      haloGroup.add(m);
      haloArcs.push({ mat, base: a.op });
    };
    mk(a.start);
    mk(-(a.start + a.arc));
  }

  // Photon ring + hot glow
  const photonMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ffe9c4').multiplyScalar(2.25),
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const photon = new THREE.Mesh(new THREE.TorusGeometry(1.77, 0.024, 8, 180), photonMat);
  bhGroup.add(photon);
  const photon2Mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ffb35a').multiplyScalar(1.5),
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const photon2 = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.012, 6, 180), photon2Mat);
  bhGroup.add(photon2);

  const coreGlow = glowSprite({ color: '#ffb45a', size: 9.0, opacity: 0.17 });
  coreGlow.position.set(0, 0, -0.6);
  bhGroup.add(coreGlow);
  const photonGlow = glowSprite({ color: '#ffe2b0', size: 4.4, opacity: 0.5 });
  photonGlow.position.set(0, 0, 0.2);
  bhGroup.add(photonGlow);

  // Nine spectral brand arcs orbiting in the disk plane
  const spectral = [];
  for (const s of SPECTRAL) {
    const pivot = new THREE.Group();
    pivot.rotation.x = -Math.PI / 2;
    diskGroup.add(pivot);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(s.color).multiplyScalar(1.55),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(s.r, 0.016, 6, 160, s.arc * TAU), mat);
    ring.rotation.z = s.a0;
    ring.frustumCulled = false;
    pivot.add(ring);
    const head = glowSprite({ color: s.color, size: 0.62, opacity: 0 });
    head.position.set(Math.cos(s.arc * TAU) * s.r, Math.sin(s.arc * TAU) * s.r, 0.01);
    ring.add(head);
    spectral.push({ ring, mat, head, baseOp: s.op, spd: s.spd, a0: s.a0 });
  }

  // Orbiting photon motes (shader-driven, single draw call)
  const motes = (() => {
    const count = 680;
    const rng = mulberry32(4242);
    const aR = new Float32Array(count);
    const aA = new Float32Array(count);
    const aY = new Float32Array(count);
    const aS = new Float32Array(count);
    const aSize = new Float32Array(count);
    const aPh = new Float32Array(count);
    const aCol = new Float32Array(count * 3);
    const palette = [
      new THREE.Color('#ffd9a0'),
      new THREE.Color('#ffb35a'),
      new THREE.Color('#9fe6ff'),
      new THREE.Color('#7d9bff'),
      new THREE.Color('#e8f0ff'),
    ];
    for (let i = 0; i < count; i++) {
      const rad = 1.9 + Math.pow(rng(), 0.75) * 5.9;
      aR[i] = rad;
      aA[i] = rng() * TAU;
      aY[i] = (rng() - 0.5) * (0.16 + 0.42 * (rad / OUTER_R));
      aS[i] = 0.35 + rng() * 0.9;
      aSize[i] = 0.06 + rng() * rng() * 0.17;
      aPh[i] = rng() * TAU;
      const c = palette[Math.floor(rng() * palette.length) % palette.length];
      const b = 0.5 + rng() * 0.65;
      aCol[i * 3] = c.r * b;
      aCol[i * 3 + 1] = c.g * b;
      aCol[i * 3 + 2] = c.b * b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geo.setAttribute('aR', new THREE.BufferAttribute(aR, 1));
    geo.setAttribute('aA', new THREE.BufferAttribute(aA, 1));
    geo.setAttribute('aY', new THREE.BufferAttribute(aY, 1));
    geo.setAttribute('aS', new THREE.BufferAttribute(aS, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
    geo.setAttribute('aPh', new THREE.BufferAttribute(aPh, 1));
    geo.setAttribute('aCol', new THREE.BufferAttribute(aCol, 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uScale: { value: 340 },
        uOpacity: { value: 0.95 },
      },
      vertexShader: MOTE_VERT,
      fragmentShader: DOT_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    diskGroup.add(pts);
    return pts;
  })();

  // Near-camera drifting dust for parallax depth
  const dust = (() => {
    const count = 280;
    const rng = mulberry32(9091);
    const pos = new Float32Array(count * 3);
    const aSize = new Float32Array(count);
    const aPh = new Float32Array(count);
    const aCol = new Float32Array(count * 3);
    const palette = [
      new THREE.Color('#ffd9a0'),
      new THREE.Color('#9fe6ff'),
      new THREE.Color('#cfe0ff'),
      new THREE.Color('#ffb35a'),
    ];
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rng() - 0.5) * 38;
      pos[i * 3 + 1] = (rng() - 0.5) * 22;
      pos[i * 3 + 2] = -4 + rng() * 24;
      aSize[i] = 0.045 + rng() * rng() * 0.11;
      aPh[i] = rng() * TAU;
      const c = palette[Math.floor(rng() * palette.length) % palette.length];
      const b = 0.45 + rng() * 0.55;
      aCol[i * 3] = c.r * b;
      aCol[i * 3 + 1] = c.g * b;
      aCol[i * 3 + 2] = c.b * b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
    geo.setAttribute('aPh', new THREE.BufferAttribute(aPh, 1));
    geo.setAttribute('aCol', new THREE.BufferAttribute(aCol, 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uScale: { value: 380 },
        uOpacity: { value: 0.6 },
      },
      vertexShader: DUST_VERT,
      fragmentShader: DOT_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    scene.add(pts);
    return pts;
  })();

  // ── Pelican hero on the singularity-skiff ─────────────────────────────────
  const rider = createPelicanRider({ pose: 'singularity-skiff' });
  rider.scale.setScalar(0.45);
  rider.visible = false;
  scene.add(rider);

  // ── Top-3 brand monuments ─────────────────────────────────────────────────
  const viewInit = ctx.view(curLang);
  const topFamilies = [0, 1, 2].map((i) => viewInit.brandFamilies[i] || FALLBACK_FAMILY);

  function makeBrand(fam, style, pctText) {
    const group = new THREE.Group();
    const word = createText3D(fam.name, {
      height: 1.0,
      depth: 0.3,
      layers: 10,
      fontSize: 200,
      weight: 800,
      letterSpacing: 2,
      padding: 0.14,
      gradient: style.gradient,
      stroke: style.stroke,
      sideColor: style.sideColor,
      sideBright: style.sideBright,
      glowColor: style.glowColor,
      glowOpacity: style.glowOpacity,
    });
    const pct = createText3D(pctText, {
      height: 1.0,
      depth: 0.16,
      layers: 6,
      fontSize: 160,
      weight: 800,
      letterSpacing: 1.5,
      padding: 0.14,
      gradient: PCT_STYLE.gradient,
      stroke: PCT_STYLE.stroke,
      sideColor: PCT_STYLE.sideColor,
      sideBright: PCT_STYLE.sideBright,
      glowColor: PCT_STYLE.glowColor,
      glowOpacity: PCT_STYLE.glowOpacity,
    });
    group.add(word, pct);
    const flash = glowSprite({ color: style.flash, size: 1, opacity: 0, texture: glowTexture() });
    flash.position.set(0, 0, -0.4);
    flash.renderOrder = 1;
    group.add(flash);
    scene.add(group);
    return { group, word, pct, flash, fade: collectFade(group) };
  }

  const brands = topFamilies.map((fam) => makeBrand(fam, brandStyleFor(fam), fam.pct));

  // Soft dark ellipse that separates the #1 hero from the bright disk behind it
  const shadeTex = makeCanvasTexture(128, 128, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.94)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.68)');
    g.addColorStop(0.82, 'rgba(255,255,255,0.2)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  });
  const dsShade = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: shadeTex,
      color: new THREE.Color('#02040c'),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      blending: THREE.NormalBlending,
    })
  );
  dsShade.position.set(0, 0.02, -0.55);
  dsShade.renderOrder = 0.5;
  brands[0].group.add(dsShade);

  // ── Camera-attached legend ────────────────────────────────────────────────
  const LW = 2.1;
  const LH = 1.4;
  const PADX = 0.14;
  const LEFT_X = -LW / 2 + PADX;
  const RIGHT_X = LW / 2 - PADX;
  const INNER_W = LW - PADX * 2;
  const TRACK_W = INNER_W - 0.105;
  const TRACK_X = LEFT_X + 0.105;
  const TITLE_Y = 0.555;
  const ROW_Y = [0.335, 0.105, -0.125];
  const BAR_DY = -0.072;
  const DIV_Y = -0.325;
  const TOTAL_Y = -0.495;

  const legend = new THREE.Group();
  const legendBase = camLocal(0.848, 0.488, 6.0);
  legend.position.copy(legendBase);
  camera.add(legend);

  const panelTex = makeCanvasTexture(
    1024,
    683,
    (c, w, h) => {
      c.clearRect(0, 0, w, h);
      const pad = 12;
      const r = 58;
      roundRectPath(c, pad, pad, w - pad * 2, h - pad * 2, r);
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(11,19,40,0.88)');
      g.addColorStop(0.5, 'rgba(6,11,25,0.82)');
      g.addColorStop(1, 'rgba(4,8,18,0.86)');
      c.fillStyle = g;
      c.fill();
      c.lineWidth = 3.5;
      c.strokeStyle = 'rgba(255,190,92,0.5)';
      c.stroke();
      roundRectPath(c, pad + 9, pad + 9, w - pad * 2 - 18, h - pad * 2 - 18, r - 9);
      c.lineWidth = 1.5;
      c.strokeStyle = 'rgba(255,255,255,0.07)';
      c.stroke();
    },
    { anisotropy: 8 }
  );
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(LW, LH),
    new THREE.MeshBasicMaterial({ map: panelTex, transparent: true, depthTest: false, depthWrite: false })
  );
  panel.renderOrder = 40;
  legend.add(panel);

  function alignLeft(obj, x, y) {
    const w = obj.userData.width * obj.scale.x;
    obj.position.set(x + w / 2, y, 0.03);
  }
  function alignRight(obj, x, y) {
    const w = obj.userData.width * obj.scale.x;
    obj.position.set(x - w / 2, y, 0.03);
  }

  const legendTitle = createLabel3D(ctx.t('label_topFamilies', curLang), {
    height: 0.132,
    color: '#ffdf9e',
    weight: 700,
    letterSpacing: 1.3,
    padding: 0.1,
  });
  legendTitle.renderOrder = 44;
  legend.add(legendTitle);

  const rowLabel = [];
  const rowPct = [];
  const rowChipMat = [];
  const rowChipGlow = [];
  const rowFill = [];
  const rowFillMat = [];
  const chipGeo = new THREE.PlaneGeometry(0.058, 0.058);
  const trackGeo = new THREE.PlaneGeometry(TRACK_W, 0.024);
  trackGeo.translate(TRACK_W / 2, 0, 0);
  const tickGeo = new THREE.PlaneGeometry(0.007, 0.046);

  for (let i = 0; i < 3; i++) {
    const y = ROW_Y[i];
    const fam = viewInit.brandFamilies[i] || viewInit.brandFamilies[0] || FALLBACK_FAMILY;
    const chipMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(fam.color),
      transparent: true,
      opacity: 1,
      depthTest: false,
      depthWrite: false,
    });
    const chip = new THREE.Mesh(chipGeo, chipMat);
    chip.position.set(LEFT_X + 0.034, y, 0.03);
    chip.renderOrder = 43;
    legend.add(chip);
    rowChipMat.push(chipMat);
    const chipGlow = glowSprite({ color: fam.color, size: 0.24, opacity: 0.55 });
    chipGlow.position.set(LEFT_X + 0.034, y, 0.02);
    chipGlow.renderOrder = 42;
    legend.add(chipGlow);
    rowChipGlow.push(chipGlow);

    const lbl = createLabel3D(fam.label, {
      height: 0.13,
      color: '#f6f1e7',
      weight: 700,
      letterSpacing: 0.8,
      padding: 0.1,
    });
    lbl.renderOrder = 45;
    legend.add(lbl);
    rowLabel.push(lbl);

    const pct = createLabel3D(fam.pct, {
      height: 0.14,
      color: '#ffffff',
      weight: 700,
      family: FONT_MONO,
      letterSpacing: 0.5,
      padding: 0.08,
    });
    pct.renderOrder = 45;
    legend.add(pct);
    rowPct.push(pct);

    const track = new THREE.Mesh(
      trackGeo,
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.11,
        depthTest: false,
        depthWrite: false,
      })
    );
    track.position.set(TRACK_X, y + BAR_DY, 0.025);
    track.renderOrder = 43;
    legend.add(track);

    const fillMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(fam.color).multiplyScalar(1.18),
      transparent: true,
      opacity: 0.95,
      depthTest: false,
      depthWrite: false,
    });
    const fill = new THREE.Mesh(trackGeo, fillMat);
    fill.position.set(TRACK_X, y + BAR_DY, 0.03);
    fill.scale.x = clamp(fam.share / 100, 0.02, 1);
    fill.renderOrder = 44;
    legend.add(fill);
    rowFill.push(fill);
    rowFillMat.push(fillMat);

    const tick = new THREE.Mesh(
      tickGeo,
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.24,
        depthTest: false,
        depthWrite: false,
      })
    );
    tick.position.set(TRACK_X + TRACK_W * 0.25, y + BAR_DY, 0.035);
    tick.renderOrder = 45;
    legend.add(tick);
  }

  const divider = new THREE.Mesh(
    new THREE.PlaneGeometry(INNER_W, 0.008),
    new THREE.MeshBasicMaterial({
      color: '#ffbe5c',
      transparent: true,
      opacity: 0.3,
      depthTest: false,
      depthWrite: false,
    })
  );
  divider.position.set(0, DIV_Y, 0.025);
  divider.renderOrder = 43;
  legend.add(divider);

  const totalLabel = createLabel3D(curLang === 'zh' ? '合计' : 'Combined', {
    height: 0.115,
    color: '#b9c6dc',
    weight: 600,
    letterSpacing: 1.4,
    padding: 0.1,
  });
  totalLabel.renderOrder = 45;
  legend.add(totalLabel);

  const totalValue = createLabel3D(viewInit.brandShareSum, {
    height: 0.16,
    color: '#ffd486',
    weight: 800,
    family: FONT_MONO,
    letterSpacing: 0.5,
    padding: 0.08,
  });
  totalValue.renderOrder = 45;
  legend.add(totalValue);

  let legendFade = collectFade(legend);
  legend.visible = false;

  // ── MC1: camera-attached twin galaxies + ∞ starbridge ─────────────────────
  const galGroup = new THREE.Group();
  galGroup.position.set(0, 0, -MC1.depth);
  galGroup.visible = false;
  camera.add(galGroup);

  const hostPos = camLocal(MC1.host.nx, MC1.host.ny, MC1.depth);
  const compPos = camLocal(MC1.comp.nx, MC1.comp.ny, MC1.depth);
  const hostLocal = new THREE.Vector3(hostPos.x, hostPos.y, 0);
  const compLocal = new THREE.Vector3(compPos.x, compPos.y, 0);

  const veilTex = makeCanvasTexture(128, 128, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.96)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.74)');
    g.addColorStop(0.8, 'rgba(255,255,255,0.2)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  });
  const veil = glowSprite({
    color: '#02040c',
    size: 9.4,
    opacity: 0,
    texture: veilTex,
    blending: THREE.NormalBlending,
    depthTest: false,
  });
  veil.position.set(0, 0.16, -0.6);
  veil.renderOrder = 60;
  galGroup.add(veil);

  function makeGalaxy({ coreColor, armA, armB, radius, spin, seed, bright }) {
    const g = new THREE.Group();
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSpin: { value: spin },
        uSeed: { value: seed },
        uBright: { value: bright },
        uOpacity: { value: 0 },
        uCore: { value: new THREE.Color(coreColor) },
        uArmA: { value: new THREE.Color(armA) },
        uArmB: { value: new THREE.Color(armB) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: GALAXY_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2, 1, 1), mat);
    plane.renderOrder = 63;
    plane.frustumCulled = false;
    g.add(plane);
    return { group: g, mat };
  }

  const hostGal = makeGalaxy({
    coreColor: '#ffe8ba',
    armA: '#ffd27a',
    armB: '#ff9a4a',
    radius: 2.25,
    spin: 1,
    seed: 1.7,
    bright: 1.25,
  });
  hostGal.group.position.copy(hostLocal);
  galGroup.add(hostGal.group);
  const hostGlow = glowSprite({ color: '#ffd98f', size: 2.9, opacity: 0, depthTest: false });
  hostGlow.position.copy(hostLocal).setZ(0.04);
  hostGlow.renderOrder = 62;
  galGroup.add(hostGlow);
  const hostRingMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ffdca0').multiplyScalar(1.3),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
  });
  const hostRing = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.012, 6, 128), hostRingMat);
  hostRing.position.copy(hostLocal).setZ(0.03);
  hostRing.scale.set(1, 0.4, 1);
  hostRing.rotation.set(0.28, 0, -0.5);
  hostRing.renderOrder = 63;
  galGroup.add(hostRing);

  const compGal = makeGalaxy({
    coreColor: '#e4fbff',
    armA: '#59e3ff',
    armB: '#9a7dff',
    radius: 1.5,
    spin: -1,
    seed: 4.3,
    bright: 1.2,
  });
  compGal.group.position.copy(compLocal);
  galGroup.add(compGal.group);
  const compGlow = glowSprite({ color: '#a8ecff', size: 1.9, opacity: 0, depthTest: false });
  compGlow.position.copy(compLocal).setZ(0.04);
  compGlow.renderOrder = 62;
  galGroup.add(compGlow);
  const compRingMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#a8ecff').multiplyScalar(1.3),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
  });
  const compRing = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.011, 6, 110), compRingMat);
  compRing.position.copy(compLocal).setZ(0.03);
  compRing.scale.set(1, 0.42, 1);
  compRing.rotation.set(-0.3, 0, 0.6);
  compRing.renderOrder = 63;
  galGroup.add(compRing);

  // ∞ starbridge: Gerono lemniscate ribbon passing through both cores
  const bridgeMat = (() => {
    const mid = hostLocal.clone().add(compLocal).multiplyScalar(0.5);
    const dx = compLocal.x - hostLocal.x;
    const dy = compLocal.y - hostLocal.y;
    const dist = Math.hypot(dx, dy);
    const phi = Math.atan2(dy, dx);
    const a = (dist / 2) * Math.SQRT2;
    const b = 1.1;
    const SEG = 240;
    const positions = new Float32Array((SEG + 1) * 2 * 3);
    const uvs = new Float32Array((SEG + 1) * 2 * 2);
    const aSide = new Float32Array((SEG + 1) * 2);
    const aFlow = new Float32Array((SEG + 1) * 2);
    const indices = [];
    const cph = Math.cos(phi);
    const sph = Math.sin(phi);
    for (let i = 0; i <= SEG; i++) {
      const u = i / SEG;
      const th = u * TAU;
      const lx = a * Math.cos(th);
      const ly = b * Math.sin(th * 2);
      const tx = -a * Math.sin(th);
      const ty = 2 * b * Math.cos(th * 2);
      const tl = Math.hypot(tx, ty) || 1;
      const nx = -ty / tl;
      const ny = tx / tl;
      const halfW = 0.045 + 0.05 * Math.abs(Math.cos(th));
      const side = clamp((lx / a + 1) * 0.5, 0, 1);
      for (let k = 0; k < 2; k++) {
        const sg = k === 0 ? -1 : 1;
        const px = lx + nx * halfW * sg;
        const py = ly + ny * halfW * sg;
        const idx = i * 2 + k;
        positions[idx * 3] = mid.x + px * cph - py * sph;
        positions[idx * 3 + 1] = mid.y + px * sph + py * cph;
        positions[idx * 3 + 2] = 0.02;
        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = k;
        aSide[idx] = side;
        aFlow[idx] = u;
      }
      if (i < SEG) {
        const i0 = i * 2;
        indices.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('aSide', new THREE.BufferAttribute(aSide, 1));
    geo.setAttribute('aFlow', new THREE.BufferAttribute(aFlow, 1));
    geo.setIndex(indices);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uHost: { value: new THREE.Color('#ffcf7a') },
        uComp: { value: new THREE.Color('#8fe9ff') },
        uMid: { value: new THREE.Color('#c9a8ff') },
      },
      vertexShader: BRIDGE_VERT,
      fragmentShader: BRIDGE_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 64;
    mesh.frustumCulled = false;
    galGroup.add(mesh);
    return mat;
  })();

  // ── locale ────────────────────────────────────────────────────────────────
  function refreshFades() {
    for (const b of brands) b.fade = collectFade(b.group);
    legendFade = collectFade(legend);
  }

  function applyLocale(lang) {
    curLang = lang === 'en' ? 'en' : 'zh';
    const view = ctx.view(curLang);
    const fams = view.brandFamilies;

    for (let i = 0; i < brands.length; i++) {
      const fam = fams[i] || fams[fams.length - 1] || FALLBACK_FAMILY;
      brands[i].pct.userData.setText(fam.pct);
    }

    legendTitle.userData.setText(ctx.t('label_topFamilies', curLang));
    legendTitle.scale.setScalar(curLang === 'en' ? 0.7 : 1.0);
    alignLeft(legendTitle, LEFT_X, TITLE_Y);

    for (let i = 0; i < 3; i++) {
      const fam = fams[i] || fams[fams.length - 1] || FALLBACK_FAMILY;
      rowLabel[i].userData.setText(fam.label);
      alignLeft(rowLabel[i], LEFT_X + 0.105, ROW_Y[i]);
      rowPct[i].userData.setText(fam.pct);
      alignRight(rowPct[i], RIGHT_X, ROW_Y[i]);
      rowChipMat[i].color.set(fam.color);
      rowChipGlow[i].material.color.set(fam.color);
      rowFillMat[i].color.set(fam.color).multiplyScalar(1.18);
      rowFill[i].scale.x = clamp(fam.share / 100, 0.02, 1);
    }

    totalLabel.userData.setText(curLang === 'zh' ? '合计' : 'Combined');
    alignLeft(totalLabel, LEFT_X, TOTAL_Y);
    totalValue.userData.setText(view.brandShareSum);
    alignRight(totalValue, RIGHT_X, TOTAL_Y);

    refreshFades();
  }

  applyLocale(curLang);

  // ── brand animation states ────────────────────────────────────────────────
  const EXIT_START = 11.32;
  const EXIT_LEN = 0.62;

  function heroState(t) {
    const ENTER = 0.2;
    const HERO_END = 1.42;
    const MORPH_END = 2.72;
    if (t < ENTER || t >= EXIT_START + EXIT_LEN) return { visible: false };
    const e = clamp((t - ENTER) / 0.46);
    const ec = easeOutCubic(e);
    let nx = 0.5;
    let ny = 0.47;
    let depth = lerp(8.6, 6.4, ec);
    let wordH = 1.68;
    let pctH = 0.5;
    let rotZ = 0;
    let rotY = lerp(0.32, 0, ec);
    let rotX = 0;
    let scale = lerp(0.62, 1, ec);
    let fade = smoothstep(0, 0.3, e);

    const pulse = gauss(t, 1.28, 0.12);
    scale *= 1 + 0.055 * pulse;

    const m = easeInOutCubic(clamp((t - HERO_END) / (MORPH_END - HERO_END)));
    nx = lerp(nx, 0.215, m);
    ny = lerp(ny, 0.66, m);
    depth = lerp(depth, 5.6, m);
    wordH = lerp(wordH, 0.62, m);
    pctH = lerp(pctH, 0.3, m);
    rotZ = lerp(rotZ, -0.03, m);

    ny += 0.006 * Math.sin(t * 0.85 + 0.3) * m;
    rotY += 0.045 * Math.sin(t * 0.62 + 0.4) * m;

    scale *= 1 + 0.03 * gauss(t, 7.41, 0.11);

    const xk = easeInOutCubic(clamp((t - EXIT_START) / EXIT_LEN));
    fade *= 1 - xk;
    depth += 4.5 * xk;
    nx = lerp(nx, 0.42, xk);
    ny = lerp(ny, 0.52, xk);
    scale *= 1 - 0.22 * xk;

    return {
      visible: fade > 0.004,
      nx,
      ny,
      depth,
      wordH,
      pctH,
      rotX,
      rotY,
      rotZ,
      scale,
      fade,
      pctBelow: true,
      gap: 0.12 * wordH + 0.06 * pctH,
      flashOp: 0.55 * pulse * (1 - m) * fade,
      heroK: (1 - m) * fade,
    };
  }

  function secondState(t) {
    const ENTER = 2.95;
    if (t < ENTER || t >= EXIT_START + EXIT_LEN) return { visible: false };
    const e = clamp((t - ENTER) / 0.55);
    const ec = easeOutCubic(e);
    let nx = 0.7;
    let ny = 0.165;
    let depth = lerp(9.4, 5.6, ec);
    const wordH = 0.68;
    const pctH = 0.3;
    let scale = lerp(0.42, 1, easeOutBack(e, 1.5));
    let rotY = lerp(0.85, 0, ec);
    let rotZ = lerp(0.06, -0.015, ec);
    let fade = smoothstep(0, 0.25, e);

    ny += 0.006 * Math.sin(t * 0.8 + 1.9);
    rotY += 0.04 * Math.sin(t * 0.55 + 1.2);
    scale *= 1 + 0.03 * gauss(t, 7.41, 0.11);

    const xk = easeInOutCubic(clamp((t - EXIT_START) / EXIT_LEN));
    fade *= 1 - xk;
    depth += 4.5 * xk;
    nx = lerp(nx, 0.45, xk);
    ny = lerp(ny, 0.46, xk);
    scale *= 1 - 0.22 * xk;

    return {
      visible: fade > 0.004,
      nx,
      ny,
      depth,
      wordH,
      pctH,
      rotX: 0,
      rotY,
      rotZ,
      scale,
      fade,
      pctBelow: true,
      gap: 0.12 * wordH + 0.06 * pctH,
      flashOp: 0.62 * gauss(t, ENTER, 0.16) * (1 - smoothstep(0.5, 1.2, t - ENTER)) * fade,
    };
  }

  function thirdState(t) {
    const ENTER = 5.15;
    if (t < ENTER || t >= EXIT_START + EXIT_LEN) return { visible: false };
    const e = clamp((t - ENTER) / 0.6);
    const ec = easeOutCubic(e);
    let nx = 0.69;
    let ny = 0.728;
    let depth = lerp(9.4, 5.6, ec);
    const wordH = 0.64;
    const pctH = 0.29;
    let scale = lerp(0.42, 1, easeOutBack(e, 1.5));
    let rotY = lerp(-0.75, 0, ec);
    let rotZ = lerp(-0.09, 0.015, ec);
    let fade = smoothstep(0, 0.25, e);

    ny += 0.006 * Math.sin(t * 0.75 + 3.4);
    rotY += 0.04 * Math.sin(t * 0.5 + 2.6);
    scale *= 1 + 0.03 * gauss(t, 7.41, 0.11);

    const xk = easeInOutCubic(clamp((t - EXIT_START) / EXIT_LEN));
    fade *= 1 - xk;
    depth += 4.5 * xk;
    nx = lerp(nx, 0.46, xk);
    ny = lerp(ny, 0.47, xk);
    scale *= 1 - 0.22 * xk;

    return {
      visible: fade > 0.004,
      nx,
      ny,
      depth,
      wordH,
      pctH,
      rotX: 0,
      rotY,
      rotZ,
      scale,
      fade,
      pctBelow: false,
      gap: 0.12 * wordH + 0.06 * pctH,
      flashOp: 0.62 * gauss(t, ENTER, 0.17) * (1 - smoothstep(0.5, 1.3, t - ENTER)) * fade,
    };
  }

  const _v = new THREE.Vector3();
  const _vp = new THREE.Vector3();

  function applyBrand(B, st) {
    if (!st.visible) {
      B.group.visible = false;
      return;
    }
    B.group.visible = true;
    const ndcX = st.nx * 2 - 1;
    const ndcY = 1 - st.ny * 2;
    _v.set(ndcX * st.depth * TAN_HALF * ASPECT, ndcY * st.depth * TAN_HALF, -st.depth);
    _v.applyMatrix4(camera.matrixWorld);
    B.group.position.copy(_v);

    _vp.set(
      camera.position.x - B.group.position.x,
      camera.position.y - B.group.position.y,
      camera.position.z - B.group.position.z
    );
    const yaw = Math.atan2(_vp.x, _vp.z);
    B.group.rotation.set(st.rotX, clamp(yaw * 0.55, -0.5, 0.5) + st.rotY, st.rotZ);
    B.group.scale.setScalar(st.scale);

    B.word.scale.setScalar(st.wordH);
    B.pct.scale.setScalar(st.pctH);
    const ww = B.word.userData.width * st.wordH;
    const pw = B.pct.userData.width * st.pctH;
    B.pct.position.set(
      -(ww - pw) * 0.5 + ww * 0.012,
      st.pctBelow
        ? -(0.36 * st.wordH + 0.36 * st.pctH + st.gap)
        : 0.36 * st.wordH + 0.36 * st.pctH + st.gap,
      0.05
    );
    applyFade(B.fade, st.fade);
    B.flash.material.opacity = st.flashOp;
    B.flash.scale.set(ww * 1.35, Math.max(st.wordH * 2.2, 0.5), 1);
  }

  // ── per-frame update ──────────────────────────────────────────────────────
  function update(localT, duration, env) {
    const t = Math.max(0, Number.isFinite(localT) ? localT : 0);
    if (env && env.lang && env.lang !== curLang) applyLocale(env.lang);

    // Camera
    const c = sampleKeys(CAM_KEYS, t);
    camera.position.set(c[0], c[1], c[2]);
    camera.lookAt(c[3], c[4], c[5]);
    camera.updateMatrixWorld(true);

    const reveal = smoothstep(0.04, 0.86, t);
    const endK = smoothstep(11.65, 12.9, t);
    const bright = 1 - 0.52 * endK;

    // Black hole
    diskMat.uniforms.uTime.value = t;
    diskMat.uniforms.uReveal.value = reveal;
    diskMat.uniforms.uBright.value = bright;

    haloMat.uniforms.uTime.value = t;
    haloMat.uniforms.uBright.value = smoothstep(0.15, 0.95, t) * (1 - 0.4 * endK) * 0.95;
    haloGroup.rotation.y = Math.atan2(camera.position.x, camera.position.z) * 0.8;
    haloGroup.rotation.x = -0.1;

    const arcK = (0.22 + 0.78 * smoothstep(0.25, 1.2, t)) * (1 - 0.55 * endK);
    for (const a of haloArcs) a.mat.opacity = a.base * arcK;

    const ringPulse = 0.85 + 0.15 * Math.sin(t * 3.0);
    photonMat.opacity = 0.95 * ringPulse * (0.75 + 0.25 * bright);
    photon.scale.setScalar(1 + 0.012 * Math.sin(t * 2.6));
    photon2Mat.opacity = 0.45 * (0.8 + 0.2 * Math.sin(t * 1.9 + 1.0)) * (0.75 + 0.25 * bright);
    photon2.scale.setScalar(1 + 0.02 * Math.sin(t * 1.9 + 1.0));
    photonGlow.material.opacity = 0.5 * (0.85 + 0.15 * Math.sin(t * 2.4)) * (0.7 + 0.3 * bright);
    coreGlow.material.opacity = 0.34 * (0.5 + 0.5 * reveal) * (0.55 + 0.45 * bright);

    // Stars / motes / dust
    starsFar.material.uniforms.uTime.value = t;
    starsFar.material.uniforms.uOpacity.value = 0.9 - 0.22 * endK;
    starsNear.material.uniforms.uTime.value = t;
    starsNear.material.uniforms.uOpacity.value = 0.78 - 0.2 * endK;
    nebWarm.material.opacity = 0.11 * (1 - 0.4 * endK);
    nebCool.material.opacity = 0.09 * (1 - 0.4 * endK);
    motes.material.uniforms.uTime.value = t;
    motes.material.uniforms.uOpacity.value = 0.95 * smoothstep(0.15, 0.9, t) * (1 - 0.6 * endK);
    dust.material.uniforms.uTime.value = t;
    dust.material.uniforms.uOpacity.value = 0.6 * smoothstep(0.1, 0.8, t);

    // Spectral arcs
    const rv = smoothstep(0.3, 1.7, t) * (1 - smoothstep(11.45, 12.05, t));
    for (let i = 0; i < spectral.length; i++) {
      const s = spectral[i];
      const shimmer = 0.82 + 0.18 * Math.sin(t * 1.6 + i * 1.3);
      s.ring.rotation.z = s.a0 + t * s.spd;
      s.mat.opacity = s.baseOp * rv * shimmer;
      s.head.material.opacity = 0.9 * rv * shimmer;
      s.head.scale.setScalar(0.56 + 0.14 * Math.sin(t * 2.3 + i * 1.9));
    }

    // Pelican on the singularity-skiff (local 1.95–9.6)
    const pelVisible = t >= 1.95 && t <= 9.6;
    rider.visible = pelVisible;
    if (pelVisible) {
      const p = sampleKeys(PEL_KEYS, t);
      const pNext = sampleKeys(PEL_KEYS, Math.min(9.6, t + 0.22));
      const pPrev = sampleKeys(PEL_KEYS, Math.max(1.95, t - 0.22));
      const heading = Math.atan2(-(pNext[2] - p[2]), pNext[0] - p[0]);
      const headingPrev = Math.atan2(-(p[2] - pPrev[2]), p[0] - pPrev[0]);
      const turn = (heading - headingPrev) / 0.22;
      const bank = clamp(-turn * 0.45, -0.4, 0.4);
      rider.position.set(p[0], p[1], p[2]);
      rider.rotation.set(
        bank + 0.05 * Math.sin(t * 0.9),
        heading + 0.05 * Math.sin(t * 1.3),
        0.05 + 0.04 * Math.sin(t * 1.1 + 0.5)
      );
      updatePelicanRider(rider, t, { pose: 'singularity-skiff', speed: 1.15, wingSpread: 0.2, bob: 0.8 });
    }

    // Brands (ordered by dataset share: [0] hero, [1], [2])
    const heroSt = heroState(t);
    applyBrand(brands[0], heroSt);
    if (heroSt.visible) {
      const heroW = brands[0].word.userData.width * heroSt.wordH;
      dsShade.scale.set(heroW * 1.22, heroSt.wordH * 2.3, 1);
      dsShade.material.opacity = 0.46 * heroSt.heroK;
    } else {
      dsShade.material.opacity = 0;
    }
    applyBrand(brands[1], secondState(t));
    applyBrand(brands[2], thirdState(t));

    // Legend
    const lk = smoothstep(2.45, 2.95, t) * (1 - smoothstep(11.15, 11.75, t));
    legend.visible = lk > 0.004;
    if (legend.visible) {
      const slide = 1 - easeOutCubic(clamp((t - 2.45) / 0.55));
      legend.position.set(legendBase.x + 0.55 * slide, legendBase.y, legendBase.z);
      legend.scale.setScalar(1 + 0.012 * gauss(t, 7.41, 0.12));
      applyFade(legendFade, lk);
    }

    // MC1 twin galaxies + starbridge
    const gIn = smoothstep(11.55, 12.45, t);
    galGroup.visible = gIn > 0.003;
    if (galGroup.visible) {
      const dsK = easeInOutCubic(clamp((t - 11.55) / 1.5, 0, 1));
      const D = lerp(23.0, MC1.depth, dsK);
      galGroup.position.set(0, 0, -D);
      hostGal.mat.uniforms.uTime.value = t;
      compGal.mat.uniforms.uTime.value = t;
      hostGal.mat.uniforms.uOpacity.value = gIn;
      compGal.mat.uniforms.uOpacity.value = gIn;
      hostGlow.material.opacity = 0.72 * gIn;
      compGlow.material.opacity = 0.68 * gIn;
      hostRingMat.opacity = 0.34 * gIn;
      compRingMat.opacity = 0.32 * gIn;
      hostRing.rotation.z = -0.5 + t * 0.12;
      compRing.rotation.z = 0.6 - t * 0.16;
      veil.material.opacity = 0.86 * gIn;
      bridgeMat.uniforms.uTime.value = t;
      bridgeMat.uniforms.uOpacity.value = smoothstep(11.9, 12.75, t) * 0.95;
    }
  }

  return {
    scene,
    camera,
    update,
    onLocale(env) {
      applyLocale(env && env.lang === 'en' ? 'en' : 'zh');
    },
  };
}

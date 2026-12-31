// V5 Ocean Sequence (16.84s) — Moonlit Aurora Mirror Sea, Surging Multi-Color 3D Giant Ocean Waves,
// Seamless Welded Humpback Whale Breach (0.16x Speed-Ramp), Surfboard Pelican with Spray Wake,
// Shattering 5.20亿 Gold-Mist Numeral, Dedicated Rightmost 2026-12-19 Hero Shot & MC3 Mirror Anchor.
// Zero rain, zero storms, zero lightning, zero broken bridges, zero bar-chart obelisks, zero EKG lines.
// 100% deterministic (seeded mulberry32 only, no non-deterministic clocks or RNG).
// All GLSL pow(x, y) guarded via max(x, 1e-4).

import * as THREE from 'three';
import {
  mulberry32,
  clamp,
  lerp,
  smoothstep,
  smootherstep,
  createStarfield,
  makeComposer,
} from '../shared/visual-kit.js';
import { createPelicanRig } from '../shared/pelican.js';
import { createHeroNumeral, heroSpeedRamp } from '../shared/hero-numerals.js';

// ---------------------------------------------------------------------------
// Deterministic interpolation helpers
// ---------------------------------------------------------------------------
function hermite1D(keys, t) {
  const n = keys.length;
  if (t <= keys[0][0]) return keys[0][1];
  if (t >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 0;
  while (i < n - 2 && t > keys[i + 1][0]) i++;
  const t1 = keys[i][0];
  const t2 = keys[i + 1][0];
  const h = t2 - t1;
  const u = (t - t1) / h;
  const p0 = keys[Math.max(0, i - 1)];
  const p1 = keys[i];
  const p2 = keys[i + 1];
  const p3 = keys[Math.min(n - 1, i + 2)];
  const m1 = ((p2[1] - p0[1]) / Math.max(1e-5, t2 - p0[0])) * h;
  const m2 = ((p3[1] - p1[1]) / Math.max(1e-5, p3[0] - t1)) * h;
  const u2 = u * u;
  const u3 = u2 * u;
  return (
    (2 * u3 - 3 * u2 + 1) * p1[1] +
    (u3 - 2 * u2 + u) * m1 +
    (-2 * u3 + 3 * u2) * p2[1] +
    (u3 - u2) * m2
  );
}

function hermiteVec3(keys, t, out) {
  const n = keys.length;
  if (t <= keys[0][0]) return out.set(keys[0][1][0], keys[0][1][1], keys[0][1][2]);
  if (t >= keys[n - 1][0]) return out.set(keys[n - 1][1][0], keys[n - 1][1][1], keys[n - 1][1][2]);
  let i = 0;
  while (i < n - 2 && t > keys[i + 1][0]) i++;
  const t1 = keys[i][0];
  const t2 = keys[i + 1][0];
  const h = t2 - t1;
  const u = (t - t1) / h;
  const p0 = keys[Math.max(0, i - 1)][1];
  const p1 = keys[i][1];
  const p2 = keys[i + 1][1];
  const p3 = keys[Math.min(n - 1, i + 2)][1];
  const s1 = h / Math.max(1e-5, t2 - keys[Math.max(0, i - 1)][0]);
  const s2 = h / Math.max(1e-5, keys[Math.min(n - 1, i + 2)][0] - t1);
  const u2 = u * u;
  const u3 = u2 * u;
  const a = 2 * u3 - 3 * u2 + 1;
  const b = u3 - 2 * u2 + u;
  const c = -2 * u3 + 3 * u2;
  const d = u3 - u2;
  out.set(
    a * p1[0] + b * ((p2[0] - p0[0]) * s1) + c * p2[0] + d * ((p3[0] - p1[0]) * s2),
    a * p1[1] + b * ((p2[1] - p0[1]) * s1) + c * p2[1] + d * ((p3[1] - p1[1]) * s2),
    a * p1[2] + b * ((p2[2] - p0[2]) * s1) + c * p2[2] + d * ((p3[2] - p1[2]) * s2)
  );
  return out;
}

function profileAt(s, table) {
  if (s <= table[0][0]) return table[0][1];
  for (let i = 0; i < table.length - 1; i++) {
    const p0 = table[Math.max(0, i - 1)];
    const p1 = table[i];
    const p2 = table[i + 1];
    const p3 = table[Math.min(table.length - 1, i + 2)];
    if (s >= p1[0] && s <= p2[0]) {
      const h = p2[0] - p1[0];
      const u = (s - p1[0]) / h;
      const m1 = ((p2[1] - p0[1]) / Math.max(1e-5, p2[0] - p0[0])) * h;
      const m2 = ((p3[1] - p1[1]) / Math.max(1e-5, p3[0] - p1[0])) * h;
      const u2 = u * u;
      const u3 = u2 * u;
      return (
        (2 * u3 - 3 * u2 + 1) * p1[1] +
        (u3 - 2 * u2 + u) * m1 +
        (-2 * u3 + 3 * u2) * p2[1] +
        (u3 - u2) * m2
      );
    }
  }
  return table[table.length - 1][1];
}

// ---------------------------------------------------------------------------
// Shared GLSL noise helpers (all NaN-safe)
// ---------------------------------------------------------------------------
const GLSL_NOISE = /* glsl */`
float hash21(vec2 p) {
  vec2 q = fract(p * vec2(123.34, 456.21));
  q += dot(q, q + 45.32);
  return fract(q.x * q.y);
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
float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = p * 2.04 + vec2(17.3, 9.1);
    a *= 0.5;
  }
  return v;
}
float fbm4(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = p * 2.03 + vec2(13.7, 7.9);
    a *= 0.5;
  }
  return v;
}
`;

// Unified underwater deep-sea horizon fog so sea underside, seabed, ruins, fish & backdrop
// converge seamlessly to the exact same color with ZERO hard horizontal waterline edge!
const UW_HORIZON_FOG_GLSL = /* glsl */`
vec3 uwHorizonFog(vec3 dir) {
  float up = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 abyss = vec3(0.004, 0.022, 0.052);
  vec3 mid   = vec3(0.011, 0.062, 0.118);
  vec3 top   = vec3(0.036, 0.168, 0.248);
  vec3 grad  = mix(abyss, mid, smoothstep(0.0, 0.48, up));
  return mix(grad, top, smoothstep(0.42, 0.96, up));
}
`;

// ---------------------------------------------------------------------------
// Panoramic ocean wave-arc geometry constants
// Data days [0 .. n-1] map to u ∈ [WAVE_U_MIN .. WAVE_U_MAX] so Dec 19/20
// retain 100% full towering height before rolling gently back into the sea!
// ---------------------------------------------------------------------------
const ARC_R = 62;
const ARC_CZ = 40;
const ARC_SPAN = 1.12;
const WAVE_U_MIN = 0.03;
const WAVE_U_MAX = 0.955;
const WAVE_MAX_H = 14.2;

function uOfDay(i, total) {
  return lerp(WAVE_U_MIN, WAVE_U_MAX, i / Math.max(1, total - 1));
}

function arcPosByU(u, radius = ARC_R, y = 0, out = new THREE.Vector3()) {
  const th = -ARC_SPAN + 2 * ARC_SPAN * u;
  return out.set(radius * Math.sin(th), y, ARC_CZ - radius * Math.cos(th));
}

function formatHeroVal(val, lang) {
  const v = Number(val) || 519659579;
  if (lang === 'en') {
    return `${Math.round(v / 1e6)}M`;
  }
  return `${(v / 1e8).toFixed(2)}亿`;
}

// ---------------------------------------------------------------------------
// Humpback whale anatomical geometry (+X snout, -X flukes, +Y dorsal)
// All attachment pivots are derived from exact spine coordinate constants so
// body, tail flukes, pectoral fins, and dorsal fin weld with 0.000m seam.
// ---------------------------------------------------------------------------
const WX_HEAD = 7.0;
const W_BODY_LEN = 13.4;
const W_FLUKE_Q = 0.985;
const W_FLUKE_X = WX_HEAD - W_BODY_LEN * W_FLUKE_Q; // -6.199
const W_FIN_X = 2.85;
const W_FIN_Q = (WX_HEAD - W_FIN_X) / W_BODY_LEN;   // 0.3097015
const W_DORSAL_Q = 0.665;
const W_DORSAL_X = WX_HEAD - W_BODY_LEN * W_DORSAL_Q; // -1.911
const W_FLUKE_SPAN = 3.05;
const W_FIN_LEN = 5.15;

// Robust peduncle cross-section transition through q = 0.965..1.0 so tail stalk is solid
const W_TOP = [
  [0.0, 0.09], [0.015, 0.19], [0.04, 0.30], [0.08, 0.41], [0.13, 0.50], [0.20, 0.60],
  [0.28, 0.71], [0.37, 0.82], [0.46, 0.90], [0.55, 0.91], [0.64, 0.86], [0.73, 0.75],
  [0.81, 0.62], [0.88, 0.51], [0.93, 0.43], [0.965, 0.42], [0.985, 0.37], [1.0, 0.28],
];
const W_BOT = [
  [0.0, 0.10], [0.015, 0.21], [0.04, 0.33], [0.08, 0.47], [0.13, 0.60], [0.20, 0.82],
  [0.28, 1.08], [0.37, 1.34], [0.46, 1.56], [0.55, 1.64], [0.64, 1.52], [0.73, 1.24],
  [0.81, 0.94], [0.88, 0.69], [0.93, 0.49], [0.965, 0.45], [0.985, 0.40], [1.0, 0.30],
];
const W_WID = [
  [0.0, 0.085], [0.015, 0.17], [0.04, 0.27], [0.08, 0.38], [0.13, 0.48], [0.20, 0.63],
  [0.28, 0.80], [0.37, 0.95], [0.46, 1.08], [0.55, 1.15], [0.64, 1.13], [0.73, 1.03],
  [0.81, 0.86], [0.88, 0.67], [0.93, 0.49], [0.965, 0.34], [0.985, 0.25], [1.0, 0.15],
];

function whaleSection(q) {
  const qq = clamp(q, 0, 1);
  let top = profileAt(qq, W_TOP);
  const bot = profileAt(qq, W_BOT);
  const wid = profileAt(qq, W_WID);
  const h = (qq - 0.665) / 0.062;
  top += 0.105 * Math.exp(-(h * h));
  return { top, bot, wid };
}

function whaleRest(q, phi, out) {
  const s = whaleSection(q);
  const sp = Math.sin(phi);
  const cp = Math.cos(phi);
  const x = WX_HEAD - W_BODY_LEN * q;
  let y;
  let z;
  if (sp >= 0) {
    y = Math.pow(Math.max(sp, 1e-5), 0.96) * s.top;
    z = cp * s.wid * (0.96 + 0.04 * sp);
  } else {
    const as = Math.pow(Math.max(-sp, 1e-5), 0.84);
    y = -as * s.bot;
    z = cp * s.wid * (1.0 + 0.10 * Math.pow(Math.max(-sp, 1e-5), 0.7));
  }
  return out.set(x, y, z);
}

function buildWhaleBodyGeometry() {
  const NS = 96;
  const NR = 48;
  const positions = [];
  const uvs = [];
  const indices = [];
  const p = new THREE.Vector3();
  for (let i = 0; i <= NS; i++) {
    const q = i / NS;
    for (let j = 0; j <= NR; j++) {
      const phi = (j / NR) * Math.PI * 2;
      whaleRest(q, phi, p);
      positions.push(p.x, p.y, p.z);
      uvs.push(q, j / NR);
    }
  }
  const row = NR + 1;
  for (let i = 0; i < NS; i++) {
    for (let j = 0; j < NR; j++) {
      const a = i * row + j;
      const b = (i + 1) * row + j;
      const c = (i + 1) * row + j + 1;
      const d = i * row + j + 1;
      indices.push(a, d, b, b, d, c);
    }
  }

  // Watertight rounded snout cap (i = 0) & tail-end peduncle cap (i = NS)
  const snoutIdx = positions.length / 3;
  positions.push(WX_HEAD + 0.06, -0.01, 0);
  uvs.push(0, 0.5);
  for (let j = 0; j < NR; j++) {
    indices.push(snoutIdx, j, j + 1);
  }

  const tailIdx = positions.length / 3;
  positions.push(WX_HEAD - W_BODY_LEN - 0.14, -0.01, 0);
  uvs.push(1, 0.5);
  const lastRow = NS * row;
  for (let j = 0; j < NR; j++) {
    indices.push(tailIdx, lastRow + j + 1, lastRow + j);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  const nrm = g.attributes.normal;
  for (let i = 0; i <= NS; i++) {
    const a = i * row;
    const b = i * row + NR;
    const nx = nrm.getX(a) + nrm.getX(b);
    const ny = nrm.getY(a) + nrm.getY(b);
    const nz = nrm.getZ(a) + nrm.getZ(b);
    const l = Math.hypot(nx, ny, nz) || 1;
    nrm.setXYZ(a, nx / l, ny / l, nz / l);
    nrm.setXYZ(b, nx / l, ny / l, nz / l);
  }
  nrm.needsUpdate = true;
  return g;
}

// Fluke geometry in local coordinates relative to W_FLUKE_X (q = 0.985).
// Central root tongue extends +0.80m forward deep into the muscular peduncle (q ≈ 0.925)!
function buildWhaleFlukeGeometry() {
  const NS = 64;
  const NC = 10;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let layer = 0; layer < 2; layer++) {
    const sign = layer === 0 ? 1 : -1;
    for (let i = 0; i <= NS; i++) {
      const sn = (i / NS) * 2 - 1;
      const s = Math.abs(sn);
      const z = sn * W_FLUKE_SPAN;
      const rt = s / 0.115;
      const rootTongue = 0.44 * Math.exp(-(rt * rt));
      const xLead = 0.36 + rootTongue - 2.08 * Math.pow(Math.max(s, 1e-4), 1.06);
      const chord = 1.88 * Math.pow(Math.max(1e-4, 1 - Math.pow(Math.max(s, 1e-4), 2.2)), 0.55) + 0.05;
      const nt = s / 0.10;
      const notch = 0.50 * Math.exp(-(nt * nt));
      const serr = 0.032 * Math.sin(s * 31.0) * s;
      const xTrail = xLead - chord + notch + serr;
      const rootCollar = 0.065 * Math.exp(-((s / 0.14) * (s / 0.14)));
      for (let j = 0; j <= NC; j++) {
        const v = j / NC;
        const x = lerp(xLead, xTrail, v);
        // Slightly thicker core at centerline peduncle collar, tapering sleekly inside root front
        const frontTuck = smoothstep(0.0, 0.22, v);
        const thick =
          (0.155 + rootCollar * frontTuck) *
            Math.pow(Math.max(1e-4, 1 - Math.pow(Math.max(s, 1e-4), 1.45)), 0.72) *
            (0.28 + 0.72 * Math.pow(Math.max(Math.sin(Math.PI * v), 1e-4), 0.78)) +
          0.009;
        const camber = 0.04 * Math.sin(Math.PI * v) * (1 - s * 0.65) + 0.17 * s * s;
        positions.push(x, camber + sign * thick, z);
        uvs.push(i / NS, v);
      }
    }
  }
  const stride = NC + 1;
  const layerSize = (NS + 1) * stride;
  for (let layer = 0; layer < 2; layer++) {
    const base = layer * layerSize;
    for (let i = 0; i < NS; i++) {
      for (let j = 0; j < NC; j++) {
        const a = base + i * stride + j;
        const b = base + (i + 1) * stride + j;
        const c = base + (i + 1) * stride + j + 1;
        const d = base + i * stride + j + 1;
        if (layer === 0) indices.push(a, d, b, b, d, c);
        else indices.push(a, b, d, b, c, d);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Pectoral fin geometry with 0.42m embedded shoulder tongue seated inside the ribcage
function buildWhalePectoralGeometry(side) {
  const NU = 42;
  const NC = 8;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let layer = 0; layer < 2; layer++) {
    const up = layer === 0 ? 1 : -1;
    for (let i = 0; i <= NU; i++) {
      const u = i / NU;
      // Extend root inward by 0.42m so shoulder joint is solidly embedded in body torso
      const embed = -0.42 * (1 - smoothstep(0.0, 0.24, u));
      const z = side * (u * W_FIN_LEN + embed);
      const tuber =
        0.075 *
        Math.pow(Math.max(Math.abs(Math.sin(u * Math.PI * 9.5)), 1e-4), 0.9) *
        smoothstep(0.04, 0.11, u) *
        (1 - smoothstep(0.72, 0.96, u));
      const xLead = 0.34 - 0.98 * Math.pow(Math.max(u, 1e-4), 1.22) + tuber;
      const chord = 1.15 * Math.pow(Math.max(1e-4, 1 - Math.pow(Math.max(u, 1e-4), 2.55)), 0.52) + 0.04;
      for (let j = 0; j <= NC; j++) {
        const v = j / NC;
        const x = lerp(xLead, xLead - chord, v);
        const thick =
          0.088 *
            Math.pow(Math.max(1e-4, 1 - Math.pow(Math.max(u, 1e-4), 1.55)), 0.7) *
            (0.28 + 0.72 * Math.pow(Math.max(Math.sin(Math.PI * v), 1e-4), 0.7)) +
          0.007;
        const camber = -0.10 * u * u - 0.06 * Math.sin(Math.PI * v) * (1 - u * 0.4);
        positions.push(x, camber + up * thick, z);
        uvs.push(u, v);
      }
    }
  }
  const stride = NC + 1;
  const layerSize = (NU + 1) * stride;
  for (let layer = 0; layer < 2; layer++) {
    const base = layer * layerSize;
    for (let i = 0; i < NU; i++) {
      for (let j = 0; j < NC; j++) {
        const a = base + i * stride + j;
        const b = base + (i + 1) * stride + j;
        const c = base + (i + 1) * stride + j + 1;
        const d = base + i * stride + j + 1;
        if ((layer === 0) === (side > 0)) indices.push(a, d, b, b, d, c);
        else indices.push(a, b, d, b, c, d);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Dorsal fin with skirt embedded 0.24m deep into the dorsal hump ridge
function buildWhaleDorsalGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0.64, -0.24);
  shape.lineTo(0.58, 0.02);
  shape.quadraticCurveTo(0.30, 0.44, -0.26, 0.62);
  shape.quadraticCurveTo(-0.14, 0.26, -0.64, 0.02);
  shape.lineTo(-0.68, -0.24);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.036,
    bevelSize: 0.036,
    bevelSegments: 2,
    curveSegments: 10,
  });
  g.translate(0, 0, -0.07);
  return g;
}

// ---------------------------------------------------------------------------
// Whale GLSL shaders — ALL parts share exact whaleWaveAt & whaleSlopeAt welding
// ---------------------------------------------------------------------------
const WHALE_WAVE_GLSL = /* glsl */`
uniform float uSwimPhase;
uniform float uSwimAmp;
uniform float uArch;
const float W_HEAD_X = 7.0;
const float W_LEN = 13.4;
const float W_FLUKE_Q = 0.985;
const float W_FLUKE_X = 7.0 - 13.4 * 0.985;
const float W_FIN_X = 2.85;
const float W_FIN_Q = (7.0 - 2.85) / 13.4;
const float W_DORSAL_Q = 0.665;
const float W_DORSAL_X = 7.0 - 13.4 * 0.665;

float whaleWaveAt(float q, float ph) {
  float env = smoothstep(0.14, 0.98, q);
  float tw = pow(max(env, 1e-4), 1.68) * sin(6.2831853 * 1.05 * q - ph);
  float hd = -0.07 * sin(ph) * (1.0 - smoothstep(0.0, 0.34, q));
  float ar = uArch * pow(max(q - 0.22, 1e-4), 1.38);
  return uSwimAmp * (tw + hd) + ar;
}
float whaleSlopeAt(float q, float ph) {
  float d = 0.012;
  float q1 = min(q + d, 1.0);
  float q0 = max(q - d, 0.0);
  return -(whaleWaveAt(q1, ph) - whaleWaveAt(q0, ph)) / (max(q1 - q0, 1e-4) * W_LEN);
}
vec2 rot2Z(vec2 v, float a) {
  float ca = cos(a);
  float sa = sin(a);
  return vec2(v.x * ca - v.y * sa, v.x * sa + v.y * ca);
}
vec3 rotEulerXYZ(vec3 p, vec3 r) {
  float cx = cos(r.x), sx = sin(r.x);
  p.yz = vec2(p.y * cx - p.z * sx, p.y * sx + p.z * cx);
  float cy = cos(r.y), sy = sin(r.y);
  p.xz = vec2(p.x * cy + p.z * sy, -p.x * sy + p.z * cy);
  float cz = cos(r.z), sz = sin(r.z);
  p.xy = vec2(p.x * cz - p.y * sz, p.x * sz + p.y * cz);
  return p;
}
`;

const WHALE_VERT_BODY = /* glsl */`
${WHALE_WAVE_GLSL}
varying vec3 vRest;
varying vec3 vNrm;
varying vec3 vW;
varying vec2 vUvW;
varying float vSide;
void main() {
  float q = clamp((W_HEAD_X - position.x) / W_LEN, 0.0, 1.0);
  float y0 = whaleWaveAt(q, uSwimPhase);
  float pitchAng = atan(whaleSlopeAt(q, uSwimPhase));
  vec3 p = position;
  p.y += y0;
  vec3 n = normal;
  n.xy = rot2Z(n.xy, pitchAng);
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vRest = position;
  vUvW = uv;
  vSide = 0.0;
  vNrm = normalize(mat3(modelMatrix) * n);
  vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WHALE_VERT_FLUKE = /* glsl */`
${WHALE_WAVE_GLSL}
uniform float uFlapAmp;
uniform float uTwistAmp;
varying vec3 vRest;
varying vec3 vNrm;
varying vec3 vW;
varying vec2 vUvW;
varying float vSide;
void main() {
  float s = uv.x * 2.0 - 1.0;
  float ch = uv.y;
  float ph = uSwimPhase;

  // 1. Exact peduncle spine displacement & tangent slope at q = 0.985
  float yPivot = whaleWaveAt(W_FLUKE_Q, ph);
  float pitchAng = atan(whaleSlopeAt(W_FLUKE_Q, ph));

  // 2. Local blade flex/twist strictly locked to 0 inside the embedded peduncle root
  vec3 p = position;
  vec3 n = normal;
  float rootLock = smoothstep(0.08, 0.36, abs(s)) * 0.62 + smoothstep(0.26, 0.88, ch) * 0.38;
  float tipFlex = (s * s * 0.52 + ch * ch * 0.48) * smoothstep(0.08, 0.42, abs(s) + ch * 0.8);
  p.y += uFlapAmp * 0.48 * tipFlex * sin(ph - 1.45 + abs(s) * 0.45 - ch * 0.72);
  float tw = uTwistAmp * s * rootLock * 0.65;
  p.xy = rot2Z(p.xy, tw);
  n.xy = rot2Z(n.xy, tw);

  // 3. Exact rigid Z-pitch matching body spine tangent slope at peduncle pivot
  p.xy = rot2Z(p.xy, pitchAng);
  n.xy = rot2Z(n.xy, pitchAng);

  // 4. Weld directly onto spine coordinate at q = 0.985 (0.000m seam!)
  p.x += W_FLUKE_X;
  p.y += yPivot;

  vec4 wp = modelMatrix * vec4(p, 1.0);
  vRest = position;
  vUvW = uv;
  vSide = normal.y >= 0.0 ? 1.0 : -1.0;
  vNrm = normalize(mat3(modelMatrix) * n);
  vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WHALE_VERT_FIN = /* glsl */`
${WHALE_WAVE_GLSL}
uniform float uFinFlap;
uniform float uFinTwist;
uniform float uFinPhase;
uniform float uFinSide;
uniform vec3 uFinRot;
varying vec3 vRest;
varying vec3 vNrm;
varying vec3 vW;
varying vec2 vUvW;
varying float vSide;
void main() {
  float u = uv.x;
  float ch = uv.y;
  float ph = uSwimPhase * 0.82 + uFinPhase;

  // 1. Exact body spine displacement & tangent pitch at pectoral shoulder q_fin
  float yFin = whaleWaveAt(W_FIN_Q, uSwimPhase);
  float pitchFin = atan(whaleSlopeAt(W_FIN_Q, uSwimPhase));

  // 2. Local fin flex strictly zeroed at shoulder root (u = 0)
  vec3 p = position;
  vec3 n = normal;
  p.y += uFinFlap * (u * u) * sin(ph - u * 1.8 + ch * 0.35) * (0.35 + 0.65 * ch);
  float tw = uFinTwist * u * u;
  p.xy = rot2Z(p.xy, tw);
  n.xy = rot2Z(n.xy, tw);

  // 3. Hydrofoil socket articulation around shoulder origin
  p = rotEulerXYZ(p, uFinRot);
  n = rotEulerXYZ(n, uFinRot);

  // 4. Weld to body spine pitch & translation at shoulder socket
  p.xy = rot2Z(p.xy, pitchFin);
  n.xy = rot2Z(n.xy, pitchFin);
  p += vec3(W_FIN_X, -0.76 + yFin, uFinSide * 0.90);

  vec4 wp = modelMatrix * vec4(p, 1.0);
  vRest = position;
  vUvW = uv;
  vSide = normal.y >= 0.0 ? 1.0 : -1.0;
  vNrm = normalize(mat3(modelMatrix) * n);
  vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WHALE_VERT_DORSAL = /* glsl */`
${WHALE_WAVE_GLSL}
uniform float uDorsalBaseY;
varying vec3 vRest;
varying vec3 vNrm;
varying vec3 vW;
varying vec2 vUvW;
varying float vSide;
void main() {
  // Weld dorsal fin rigidly to exact body spine height & slope at q_dorsal = 0.665
  float yD = whaleWaveAt(W_DORSAL_Q, uSwimPhase);
  float pitchD = atan(whaleSlopeAt(W_DORSAL_Q, uSwimPhase));
  vec3 p = position;
  vec3 n = normal;
  p.xy = rot2Z(p.xy, pitchD);
  n.xy = rot2Z(n.xy, pitchD);
  p += vec3(W_DORSAL_X, uDorsalBaseY + yD, 0.0);

  vec4 wp = modelMatrix * vec4(p, 1.0);
  vRest = position;
  vUvW = uv;
  vSide = 1.0;
  vNrm = normalize(mat3(modelMatrix) * n);
  vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WHALE_FRAG = /* glsl */`
uniform float uTime;
uniform float uMonths[12];
uniform float uGlow;
uniform float uBioBoost;
uniform float uWet;
uniform float uUnder;
uniform float uAir;
uniform vec3 uKeyDir;
uniform vec3 uFillDir;
uniform vec3 uFogCol;
varying vec3 vRest;
varying vec3 vNrm;
varying vec3 vW;
varying vec2 vUvW;
varying float vSide;
${GLSL_NOISE}

vec3 skinLighting(vec3 albedo, vec3 N, vec3 V, float gloss, float specAmt, float rimAmt, float sss) {
  vec3 Lk = normalize(uKeyDir);
  vec3 Lf = normalize(uFillDir);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fres = pow(max(1.0 - ndv, 1e-4), 2.8);
  float wrap = 0.46;
  float dk = clamp((dot(N, Lk) + wrap) / (1.0 + wrap), 0.0, 1.0);
  float dk2 = clamp(dot(N, Lk) * 0.5 + 0.5, 0.0, 1.0);
  float df = clamp(dot(N, Lf) * 0.5 + 0.5, 0.0, 1.0);

  vec3 amb = mix(vec3(0.015, 0.032, 0.056), vec3(0.030, 0.068, 0.105), N.y * 0.5 + 0.5);
  vec3 moonCol = vec3(0.76, 0.89, 1.0) * (1.08 + 0.25 * uAir);
  vec3 goldBounce = vec3(1.0, 0.78, 0.46) * df * 0.36;
  vec3 col = albedo * (amb * 1.65 + moonCol * dk * dk2 * 1.28 + goldBounce);

  // Emerald-cyan aurora rim outline
  vec3 rimCol = mix(vec3(0.22, 0.86, 1.0), vec3(0.32, 0.96, 0.80), clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
  col += rimCol * fres * rimAmt * (0.78 + 0.42 * uAir) * (0.78 + 0.45 * uWet);

  // Subsurface moon glow on ventral silhouettes
  float bl = pow(max(clamp(dot(N, -Lk) * 0.5 + 0.5, 0.0, 1.0), 1e-4), 2.0);
  col += vec3(0.08, 0.30, 0.44) * bl * sss;

  // Wet moon specular sheen
  vec3 H = normalize(Lk + V);
  float ndh = max(dot(N, H), 1e-4);
  col += moonCol * pow(ndh, gloss) * (0.55 + 0.95 * uWet) * specAmt;
  col += moonCol * pow(ndh, 10.0) * 0.04 * (0.5 + uWet);
  return col;
}

void main() {
  vec3 N = normalize(vNrm);
  vec3 V = normalize(cameraPosition - vW);
  vec3 albedo = vec3(0.05, 0.09, 0.14);
  float gloss = 62.0;
  float specAmt = 1.2;
  float rimAmt = 0.98;
  float sss = 0.2;
  vec3 emis = vec3(0.0);

#if WHALE_PART == 0
  float q = vUvW.x;
  float ang = atan(vRest.y, vRest.z);
  float off = (abs(ang) < 1.5708) ? ang : ((ang > 0.0) ? 3.14159 - ang : -3.14159 - ang);
  float n1 = fbm3(vec2(vRest.x * 0.72 + off * 0.8, vRest.z * 1.15 + vRest.y * 0.9));
  float n2 = fbm3(vec2(vRest.x * 2.35 - 4.1, vRest.y * 2.7 + vRest.z * 1.9 + 7.3));

  vec3 dorsal = mix(vec3(0.010, 0.022, 0.048), vec3(0.036, 0.058, 0.092), smoothstep(0.40, 0.74, n1));
  dorsal += vec3(0.050, 0.072, 0.088) * smoothstep(0.58, 0.80, n2) * 0.52;
  vec3 flank = mix(vec3(0.026, 0.046, 0.074), vec3(0.11, 0.145, 0.175), smoothstep(0.40, 0.72, n2));
  vec3 base = mix(flank, dorsal, smoothstep(-0.22, 0.42, off + (n1 - 0.5) * 0.30));

  float bellyEdge = smoothstep(-0.02, -0.44, off + (n2 - 0.5) * 0.30);
  float throatExtent = 1.0 - smoothstep(0.55, 0.80, q + (n1 - 0.5) * 0.20);
  float belly = clamp(bellyEdge * throatExtent, 0.0, 1.0);
  vec3 bellyCol = mix(vec3(0.58, 0.66, 0.70), vec3(0.24, 0.32, 0.38), smoothstep(-1.30, -0.45, off + (n2 - 0.5) * 0.25));
  albedo = mix(base, bellyCol, belly);

  float pleatMask = smoothstep(0.012, 0.03, q) * (1.0 - smoothstep(0.50, 0.62, q)) * (1.0 - smoothstep(-0.68, -0.34, off));
  float pPh = (off + 1.5708) * 76.0;
  float grv = 0.5 + 0.5 * cos(pPh);
  vec3 Tphi = normalize(cross(N, vec3(1.0, 0.0, 0.0)) + vec3(1e-4));
  N = normalize(N + Tphi * (sin(pPh) * 0.20 * pleatMask));
  albedo *= mix(1.0, mix(0.32, 1.0, smoothstep(0.16, 0.92, grv)), pleatMask);
  float veinWave = 0.5 + 0.5 * sin(q * 18.0 - uTime * 2.8 + abs(off) * 3.0);
  emis += mix(vec3(0.10, 0.78, 0.95), vec3(0.36, 0.98, 0.82), veinWave)
        * (1.0 - smoothstep(0.12, 0.42, grv)) * pleatMask * (0.18 + 0.55 * uBioBoost);
  gloss = mix(gloss, 28.0, pleatMask);

  float tM = clamp(q / 0.222, 0.0, 1.0);
  float mOff = -0.40 + 0.375 * pow(max(tM, 1e-4), 1.65);
  float mouthMask = smoothstep(0.004, 0.02, q) * (1.0 - smoothstep(0.212, 0.232, q));
  float dM = (off - mOff) / 0.026;
  float lipD = (off - mOff - 0.055) / 0.030;
  albedo = mix(albedo, vec3(0.004, 0.008, 0.014), clamp(exp(-(dM * dM)) * mouthMask, 0.0, 1.0) * 0.92);
  albedo += vec3(0.12, 0.16, 0.19) * exp(-(lipD * lipD)) * mouthMask * 0.65;

  float dq = (q - 0.247) * 13.4;
  float dof = (off - 0.105) * 1.18;
  float eyeD = length(vec2(dq / 0.150, dof / 0.095));
  float eyeMask = 1.0 - smoothstep(0.86, 1.03, eyeD);
  float lidD = (eyeD - 1.14) / 0.15;
  albedo = mix(albedo, vec3(0.18, 0.24, 0.28), exp(-(lidD * lidD)) * 0.55 * (1.0 - eyeMask));
  albedo = mix(albedo, mix(vec3(0.05, 0.09, 0.12), vec3(0.004, 0.006, 0.010), 1.0 - smoothstep(0.35, 0.95, eyeD)), eyeMask);
  vec2 hc1 = vec2(dq + 0.042, dof - 0.032);
  float catch1 = exp(-(hc1.x * hc1.x / 0.00055 + hc1.y * hc1.y / 0.00038)) * eyeMask;
  emis += vec3(0.90, 0.98, 1.0) * catch1 * 1.8;

  // Bioluminescent 12-month lateral line trace
  float mf = clamp((vRest.x + 4.9) / 9.2, 0.0, 1.0) * 11.0;
  int i0 = int(min(floor(mf), 10.99));
  float fr = smoothstep(0.0, 1.0, fract(mf));
  float h0 = 0.0;
  float h1 = 0.0;
  for (int i = 0; i < 12; i++) {
    if (i == i0) h0 = uMonths[i];
    if (i == i0 + 1) h1 = uMonths[i];
  }
  float hC = mix(h0, h1, fr);
  float offL = -0.30 + 0.66 * hC;
  float spanMask = smoothstep(-4.96, -4.5, vRest.x) * (1.0 - smoothstep(4.2, 4.66, vRest.x));
  float flankMask = 1.0 - smoothstep(0.55, 0.9, abs(off));
  float dl = (off - offL) / 0.020;
  float dlH = (off - offL) / 0.072;
  float lineCore = exp(-(dl * dl));
  float lineHalo = exp(-(dlH * dlH)) * 0.34;
  float nCore = 0.0;
  for (int j = 0; j < 12; j++) {
    if (j == 6) continue;
    float xj = -4.9 + (float(j) / 11.0) * 9.2;
    float oj = -0.30 + 0.66 * uMonths[j];
    float rd = length(vec2((vRest.x - xj) / 0.155, (off - oj) / 0.082));
    nCore += exp(-rd * rd * 2.5);
  }
  vec3 curveCol = mix(vec3(0.18, 0.90, 0.98), vec3(1.0, 0.78, 0.34), smoothstep(0.28, 0.92, hC));
  float dataMask = spanMask * flankMask * uGlow * (0.72 + 0.55 * uBioBoost);
  emis += curveCol * (lineCore * 0.85 + lineHalo * 0.75) * dataMask;
  emis += vec3(0.84, 1.0, 0.98) * nCore * 0.70 * dataMask;

  float wetFilm = uWet * smoothstep(0.02, 0.55, N.y) * (0.5 + 0.5 * sin(vRest.x * 2.8 + off * 2.2 - uTime * 4.5));
  gloss = mix(gloss, 98.0, wetFilm * 0.5);
  specAmt += wetFilm * 0.5;
#elif WHALE_PART == 1
  float u = vUvW.x;
  float ch = vUvW.y;
  float s01 = abs(u * 2.0 - 1.0);
  float n1 = fbm3(vec2(vRest.x * 1.6 + vRest.z * 0.9, vRest.y * 2.4 + vRest.z * 1.7 + 3.0));
  float topMask = smoothstep(-0.2, 0.2, vSide);
  vec3 topCol = mix(vec3(0.010, 0.022, 0.048), vec3(0.044, 0.068, 0.10), smoothstep(0.40, 0.74, n1));
  vec3 botCol = mix(vec3(0.32, 0.40, 0.46), vec3(0.74, 0.82, 0.86), smoothstep(0.30, 0.70, n1));
  albedo = mix(botCol, topCol, topMask);
  emis += vec3(0.18, 0.88, 0.94) * smoothstep(0.78, 1.0, ch) * (0.14 + 0.36 * uBioBoost) * (0.6 + 0.4 * s01);
  gloss = 84.0;
  specAmt = 1.6;
  rimAmt = 1.05;
  sss = 0.85;
#elif WHALE_PART == 2
  float u = vUvW.x;
  float ch = vUvW.y;
  float n1 = fbm3(vec2(vRest.x * 1.9 + vRest.z * 1.4, vRest.y * 2.8 + vRest.z * 0.8 + 3.0));
  float n2 = fbm3(vec2(vRest.x * 3.4 - vRest.z * 1.2, vRest.y * 3.6 + 11.0));
  float topMask = smoothstep(-0.2, 0.2, vSide);
  vec3 topCol = mix(vec3(0.012, 0.024, 0.050), vec3(0.042, 0.064, 0.095), smoothstep(0.40, 0.72, n1));
  vec3 botCol = mix(vec3(0.28, 0.36, 0.40), vec3(0.68, 0.76, 0.78), smoothstep(0.30, 0.70, n1));
  botCol = mix(botCol, vec3(0.14, 0.19, 0.24), smoothstep(0.58, 0.85, n2) * 0.55 * smoothstep(0.26, 0.98, u));
  albedo = mix(botCol, topCol, topMask);
  float lead = 1.0 - smoothstep(0.02, 0.16, ch + (n2 - 0.5) * 0.05);
  albedo = mix(albedo, vec3(0.70, 0.80, 0.84), lead * (0.45 + 0.25 * (1.0 - topMask)));
  emis += vec3(0.22, 0.88, 0.96) * lead * (0.12 + 0.32 * uBioBoost);
  gloss = 68.0;
  specAmt = 1.25;
  rimAmt = 0.72;
  sss = 0.34;
#else
  float n1 = fbm3(vec2(vRest.x * 3.0, vRest.y * 4.0 + vRest.z * 3.0));
  albedo = mix(vec3(0.010, 0.022, 0.046), vec3(0.042, 0.064, 0.095), smoothstep(0.40, 0.75, n1));
  gloss = 60.0;
  specAmt = 1.1;
  rimAmt = 0.95;
  sss = 0.28;
#endif

  vec3 col = skinLighting(albedo, N, V, gloss, specAmt, rimAmt, sss);
  float uw = uUnder;
  col = mix(col, col * vec3(0.26, 0.66, 0.80) + vec3(0.0, 0.036, 0.056), uw * 0.78);
#if WHALE_PART == 0
  col += vec3(0.04, 0.22, 0.26) * uw * (0.4 + 0.6 * sin(vRest.x * 1.7 - uTime * 3.0)) * smoothstep(0.0, 0.8, N.y) * 0.55;
#endif
  col += emis * (1.0 + 0.4 * uw);

  float dist = length(vW - cameraPosition);
  col = mix(col, uFogCol, smoothstep(95.0, 260.0, dist) * 0.78);
  gl_FragColor = vec4(col, 1.0);
}
`;

function makeWhaleSkinMaterial(part, baseUniforms, extraUniforms = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...baseUniforms, ...extraUniforms },
    defines: { WHALE_PART: part },
    vertexShader: [WHALE_VERT_BODY, WHALE_VERT_FLUKE, WHALE_VERT_FIN, WHALE_VERT_DORSAL][part],
    fragmentShader: WHALE_FRAG,
    side: THREE.FrontSide,
    fog: false,
  });
}

// ---------------------------------------------------------------------------
// Expanding surface resonance ring helper
// ---------------------------------------------------------------------------
function makeShockRing() {
  const geo = new THREE.RingGeometry(0.86, 1.0, 84);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0x88f6ff) },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */`
      varying vec2 vUvR;
      void main() {
        vUvR = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUvR;
      void main() {
        float r = length(vUvR - 0.5) * 2.0;
        float band = smoothstep(0.80, 0.92, r) * (1.0 - smoothstep(0.96, 1.0, r));
        float soft = smoothstep(0.66, 0.95, r) * (1.0 - smoothstep(0.95, 1.0, r));
        gl_FragColor = vec4(uColor * (band * 1.15 + soft * 0.35), (band * 0.9 + soft * 0.25) * uOpacity);
      }
    `,
  });
  const m = new THREE.Mesh(geo, mat);
  m.visible = false;
  m.renderOrder = 4;
  return m;
}

// ---------------------------------------------------------------------------
// Shared GLSL volumetric curling wave profile helper
// Produces thick, rolling, forward-curling 3D ocean swells (zero flat EKG strips!)
// ---------------------------------------------------------------------------
const WAVE_FIELD_GLSL = /* glsl */`
uniform sampler2D uWaveData;
uniform float uTime;
uniform float uSurgeFront;
uniform float uSurgeAmp;
uniform float uActiveU;
uniform float uDecBoost;
uniform float uIsSub;
uniform float uIsRefl;
uniform float uArcR;
uniform float uArcCZ;
uniform float uArcSpan;
uniform float uMaxH;

float waveSurgeAt(float u) {
  // Follow the monthly activity timeline left-to-right so waves swell up progressively!
  float front = uSurgeFront * 1.16 + 0.02;
  float edge = 1.0 - smoothstep(front - 0.18, front + 0.10, u);
  float d = (u - (front - 0.08)) / 0.09;
  float punch = 0.14 * exp(-(d * d)) * smoothstep(0.04, 0.22, uSurgeFront) * (1.0 - smoothstep(0.92, 1.0, uSurgeFront));
  float decExtra = smoothstep(0.88, 0.96, u) * uDecBoost * 0.08;
  return max(0.0, (edge + punch) * uSurgeAmp * (1.0 + decExtra));
}

vec4 sampleWaveMeta(float u) {
  float uc = clamp(u, 0.0, 1.0);
  vec4 tex = texture2D(uWaveData, vec2(uc, 0.5));
  float h = tex.r;
  float mask = tex.g;
  float heat = tex.b;
  if (uIsSub > 0.5) {
    float uSh = clamp(uc * 0.96 + 0.02 + sin(uc * 14.0 - uTime * 0.35) * 0.015, 0.0, 1.0);
    vec4 t2 = texture2D(uWaveData, vec2(uSh, 0.5));
    h = t2.r * 0.34 + 0.055 * t2.g * (0.5 + 0.5 * sin(uc * 22.0 - uTime * 1.8));
    mask = t2.g;
    heat = t2.b * 0.72;
  }
  return vec4(h, mask, heat, 1.0);
}

// Compute exact 3D point on broad, sculptural curling ocean swell cross-section (zero spiky peaks!)
vec3 waveSurfacePos(float u, float v, out float outH, out float outMask, out float outHeat, out float outCurl) {
  vec4 meta = sampleWaveMeta(u);
  float baseH = meta.x;
  float mask = meta.y;
  float heat = meta.z;
  float surge = waveSurgeAt(u);

  // Broad rolling ocean swell oscillation (suppressed in July calm bay!)
  float rollOsc = 1.0 + 0.085 * sin(u * 26.0 - uTime * 1.95) + 0.045 * cos(u * 44.0 + uTime * 1.4);
  float microSwell = 0.024 * sin(u * 64.0 - uTime * 2.5 + v * 3.8) * mask;
  float hNorm = max(0.0, baseH * surge * rollOsc + microSwell * surge);

  // Keep submerged gently below mirror sea across July true-zero bay!
  float H = mask < 0.02 ? -0.95 : (hNorm * uMaxH * mask);
  if (uIsSub > 0.5 && mask > 0.02) {
    H = max(0.0, H) * (0.94 + 0.09 * sin(u * 18.0 - uTime * 2.1));
  }

  // Broad cross-section width grows with wave amplitude so giant waves carry monumental oceanic mass
  float halfW = (uIsSub > 0.5 ? 7.0 : 11.8) + 6.4 * clamp(hNorm, 0.0, 1.0);
  float radOffset = (uIsSub > 0.5 ? -6.2 : 0.0);

  // Cross-section curve:
  //   v = 0.0 : submerged rear base skirt (+halfW)
  //   v = 0.50: rounded rolling crest apex (0.0 + overhanging curl!)
  //   v = 1.0 : submerged front skirt (-halfW)
  float dCrest = v - 0.50;
  float arch = exp(-(dCrest * dCrest) / mix(0.088, 0.068, smoothstep(0.22, 0.85, hNorm)));
  float frontSkirt = smoothstep(0.76, 1.0, v);
  float rearSkirt = 1.0 - smoothstep(0.0, 0.24, v);
  float skirtSink = -0.95 * max(frontSkirt, rearSkirt);

  // Asymmetric ocean-wave profile: gentler rear slope, concave plunging front face!
  float rLocal = (0.50 - v) * 2.0 * halfW;
  // Smooth forward curling lip overhang right at crest (rolls inward toward viewer/center)
  float curlEnv = exp(-(((v - 0.54) / 0.165) * ((v - 0.54) / 0.165)));
  float lipWave = 0.88 + 0.12 * sin(u * 34.0 - uTime * 2.3);
  float curlPush = -curlEnv * (0.85 + 2.55 * hNorm) * mask * lipWave * (uIsSub > 0.5 ? 0.62 : 1.0);
  // Gentle barrel concavity on the plunging front wall
  float faceScoop = -exp(-(((v - 0.69) / 0.12) * ((v - 0.69) / 0.12))) * 0.72 * hNorm * mask;

  // Height along cross-section with graceful curling crest lift
  float y = mask < 0.02 ? -0.95 : (H * pow(max(arch, 1e-4), 1.04) + skirtSink - 0.22 * (1.0 - mask));
  if (uIsRefl > 0.5) {
    y = mask < 0.02 ? -0.08 : (-0.08 - max(0.0, y) * 0.58);
  }

  float th = -uArcSpan + 2.0 * uArcSpan * u;
  float r = uArcR + radOffset + rLocal + curlPush - faceScoop * 0.32;
  outH = hNorm;
  outMask = mask;
  outHeat = heat;
  outCurl = curlEnv * smoothstep(0.14, 0.62, hNorm) * mask;
  return vec3(r * sin(th), y, uArcCZ - r * cos(th));
}
`;

// ---------------------------------------------------------------------------
// Main Scene Class
// ---------------------------------------------------------------------------
export default class OceanScene {
  static id = 'ocean';
  static duration = 16.84;
  static puzzleStart = 11.2;
  static solveAt = 13.8;

  constructor(ctx) {
    this.ctx = ctx;
    this.lang = ctx.lang || 'zh';
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020612);
    this.scene.fog = new THREE.Fog(0x051226, 118, 300);
    this.camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.5, 1200);
    this.prevT = -1;
    this._lastDt = 1 / 60;
    this._lastT = 0;

    // Interactive puzzle state (preserved 100%)
    this.resCount = 0;
    this._solving = false;
    this._solveTriggerT = Infinity;
    this._solveCbCalled = false;
    this._solveSfxDone = false;
    this._lastRingClickT = -100;
    this._wrongRing = -1;
    this._wrongT = -100;
    this._ringClickEvents = [];
    this._hoverRing = -1;
    this._hintLatch = 0;
    this._ringPopT = [-100, -100, -100];
    this._ringScreen = [
      { x: -999, y: -999, visible: false },
      { x: -999, y: -999, visible: false },
      { x: -999, y: -999, visible: false },
    ];

    // Real calendar data (342 days)
    const cal = (ctx.data && ctx.data.calendar) || [];
    this._cal = cal;
    this.facts = ctx.facts || (ctx.data && ctx.data.facts) || {};
    this._activeCount = cal.filter((d) => d.isActive).length || 270;
    const nCal = Math.max(2, cal.length);

    const julIdxs = cal.map((d, i) => (d.month === '2026-07' ? i : -1)).filter((i) => i >= 0);
    this._julFirst = julIdxs.length ? julIdxs[0] : 169;
    this._julLast = julIdxs.length ? julIdxs[julIdxs.length - 1] : 199;
    this._julMidIdx = Math.floor((this._julFirst + this._julLast) * 0.5);
    this._julU = uOfDay(this._julMidIdx, nCal);
    this._julCenter = arcPosByU(this._julU, ARC_R, 0);

    const sIdx = cal.findIndex((d) => d.day === (this.facts.streakStart || '2026-08-23'));
    const eIdx = cal.findIndex((d) => d.day === (this.facts.streakEnd || '2026-12-27'));
    this._streakStartIdx = sIdx >= 0 ? sIdx : Math.floor(cal.length * 0.65);
    this._streakEndIdx = eIdx >= 0 ? eIdx : Math.max(0, cal.length - 1);

    const pIdx = cal.findIndex((d) => d.day === (this.facts.peakDay || '2026-12-23'));
    this._peakIdx = pIdx >= 0 ? pIdx : Math.min(nCal - 1, 280);
    this._peakU = uOfDay(this._peakIdx, nCal);
    this._peakPos = arcPosByU(this._peakU, ARC_R, 0);

    const cIdx = cal.findIndex((d) => d.day === '2026-11-09');
    this._callsPeakIdx = cIdx >= 0 ? cIdx : Math.min(nCal - 1, 300);
    this._callsPeakU = uOfDay(this._callsPeakIdx, nCal);

    // Keep internal index aligned with single hero peakDay (no separate 12.19 sweep/tag)
    this._decIdx = this._peakIdx;
    this._decDay = cal[this._peakIdx] || { day: this.facts.peakDay || '2026-12-23', total: this.facts.peakDayTotal || 0, calls: this.facts.peakDayCalls || 0 };
    this._decU = this._peakU;
    this._decPos = this._peakPos;

    // Normalized monthly curve for whale flank bioluminescent trace (July TRUE ZERO)
    const months = (ctx.data && ctx.data.months) || [];
    const maxMTotal = Math.max(1, ...months.map((m) => m.total_all || 0));
    this.monthHeights = [];
    for (let i = 0; i < 12; i++) {
      const m = months[i];
      this.monthHeights.push(m ? (m.total_all || 0) / maxMTotal : 0);
    }
    this.monthHeights[6] = 0;

    // Precompute real multi-height ocean wave profile (shared between GLSL DataTexture & JS surfboard sampler)
    this._buildWaveDataArray();

    // Reusable scratch vectors (zero per-frame allocations)
    this._v1 = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._v3 = new THREE.Vector3();
    this._v4 = new THREE.Vector3();
    this._camP = new THREE.Vector3();
    this._camL = new THREE.Vector3();
    this._wPos = new THREE.Vector3();
    this._pelPos = new THREE.Vector3();
    this._pelA = new THREE.Vector3();
    this._pelB = new THREE.Vector3();
    this._pelU = new THREE.Vector3();
    this._pelV = new THREE.Vector3();
    this._pelNrm = new THREE.Vector3();
    this._pelFwd = new THREE.Vector3();
    this._pelRight = new THREE.Vector3();
    this._pelMat = new THREE.Matrix4();
    this._pelTmp = new THREE.Vector3();
    this._fogAirColor = new THREE.Color(0x051226);
    this._fogUwColor = new THREE.Color(0x061d2e);
    this._fogCurColor = new THREE.Color(0x061d2e);
    this._bgAirColor = new THREE.Color(0x020612);
    this._bgUwColor = new THREE.Color(0x061d2e);
    this._bgCurColor = new THREE.Color(0x061d2e);
    this.underwaterFactor = 1.0;

    this._dom = {};
    this._textCache = new Map();
    this._buildDOM();
    ctx.overlay?.appendChild(this.root);
  }

  _buildWaveDataArray() {
    const cal = this._cal;
    const n = cal.length || 342;
    const maxTotal = Math.max(1, ...cal.map((d) => d.total || 0));
    const maxCalls = Math.max(1, ...cal.map((d) => d.calls || 0));

    // Blend token volume & call intensity so 10.20, 11.09, and 12.19 ALL surge into colossal waves
    const raw = new Float32Array(n);
    const heatRaw = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const d = cal[i];
      if (!d || d.month === '2026-07' || !d.total) {
        raw[i] = 0;
        heatRaw[i] = 0;
      } else {
        const tNorm = Math.pow(clamp(d.total / maxTotal, 0, 1), 0.54);
        const cNorm = Math.pow(clamp((d.calls || 0) / maxCalls, 0, 1), 0.54);
        raw[i] = clamp(0.68 * tNorm + 0.32 * cNorm, 0, 1);
        heatRaw[i] = clamp(tNorm * 0.72 + cNorm * 0.28, 0, 1);
      }
    }

    // Broad Gaussian oceanic swell smoothing so waves form majestic rolling walls (zero needle spikes!)
    // Keeps July as true flat zero mirror bay and preserves real monthly rise/fall envelope.
    const smoothH = new Float32Array(n);
    const sigDays = 4.2;
    const winDays = 10;
    for (let i = 0; i < n; i++) {
      if (cal[i] && cal[i].month === '2026-07') {
        smoothH[i] = 0;
        continue;
      }
      let sum = 0;
      let wSum = 0;
      for (let k = -winDays; k <= winDays; k++) {
        const j = clamp(i + k, 0, n - 1);
        if (cal[j] && cal[j].month === '2026-07') continue;
        const w = Math.exp(-(k * k) / (2 * sigDays * sigDays));
        sum += raw[j] * w;
        wSum += w;
      }
      smoothH[i] = wSum > 0 ? Math.max(raw[i] * 0.42, sum / wSum) : 0;
    }
    // Re-ensure monthly floor lift for Jan–Jun & Aug–Dec so every active month builds readable glowing swells
    for (let i = 0; i < n; i++) {
      const d = cal[i];
      if (!d || d.month === '2026-07') continue;
      const mIdx = Math.max(0, Math.min(11, parseInt((d.month || '2026-01').slice(5, 7), 10) - 1));
      const mLvl = this.monthHeights[mIdx] || 0;
      smoothH[i] = clamp(smoothH[i] * 0.80 + Math.pow(clamp(mLvl, 0, 1), 0.72) * 0.24, 0, 1);
    }

    this._dayHeights = smoothH;
    this._decHeightWorld = (smoothH[this._decIdx] || 0.74) * WAVE_MAX_H;
    this._peakHeightWorld = (smoothH[this._peakIdx] || 0.99) * WAVE_MAX_H;

    // Pack into 512x1 RGBA UnsignedByte DataTexture (universal linear filtering across all GPUs)
    const TEX_W = 512;
    const data = new Uint8Array(TEX_W * 4);
    const hLut = new Float32Array(TEX_W);
    const mLut = new Float32Array(TEX_W);
    for (let tx = 0; tx < TEX_W; tx++) {
      const u = tx / (TEX_W - 1);
      let h = 0;
      let mask = 1;
      let heat = 0;
      if (u < WAVE_U_MIN) {
        const edge = smoothstep(0.0, WAVE_U_MIN, u);
        h = smoothH[0] * edge;
        mask = edge;
        heat = heatRaw[0] * edge;
      } else if (u > WAVE_U_MAX) {
        const edge = 1 - smoothstep(WAVE_U_MAX, 1.0, u);
        h = smoothH[n - 1] * Math.pow(Math.max(edge, 1e-4), 1.15);
        mask = edge;
        heat = heatRaw[n - 1] * edge;
      } else {
        const fu = ((u - WAVE_U_MIN) / (WAVE_U_MAX - WAVE_U_MIN)) * (n - 1);
        const i0 = Math.floor(fu);
        const i1 = Math.min(n - 1, i0 + 1);
        const frac = fu - i0;
        const j0 = cal[i0] && cal[i0].month === '2026-07';
        const j1 = cal[i1] && cal[i1].month === '2026-07';
        if (j0 && j1) {
          h = 0;
          mask = 0;
          heat = 0;
        } else {
          h = lerp(smoothH[i0], smoothH[i1], frac);
          mask = lerp(j0 ? 0 : 1, j1 ? 0 : 1, frac);
          heat = lerp(heatRaw[i0], heatRaw[i1], frac);
        }
      }
      hLut[tx] = h;
      mLut[tx] = mask;
      data[tx * 4] = Math.round(clamp(h, 0, 1) * 255);
      data[tx * 4 + 1] = Math.round(clamp(mask, 0, 1) * 255);
      data[tx * 4 + 2] = Math.round(clamp(heat, 0, 1) * 255);
      data[tx * 4 + 3] = 255;
    }
    this._waveHLut = hLut;
    this._waveMLut = mLut;
    this._waveDataTex = new THREE.DataTexture(data, TEX_W, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
    this._waveDataTex.minFilter = THREE.LinearFilter;
    this._waveDataTex.magFilter = THREE.LinearFilter;
    this._waveDataTex.wrapS = THREE.ClampToEdgeWrapping;
    this._waveDataTex.wrapT = THREE.ClampToEdgeWrapping;
    this._waveDataTex.needsUpdate = true;
  }

  _waveSurgeParamsAt(t) {
    // Synchronized with the 2026 monthly activity bar (Jan -> Dec across t ∈ [1.6..13.2s]):
    // Early months gently roll up right as the timeline cursor visits them; July stays calm;
    // Aug–Dec erupt progressively into glowing giant swells before ice-brake mirror fade!
    const tlProg = clamp(t / 15.2, 0, 1);
    const surgeFront = smoothstep(1.35, 13.4, t);
    const activeU = lerp(WAVE_U_MIN, WAVE_U_MAX, tlProg);
    const iceBrake = 1 - smoothstep(15.25, 16.50, t);
    const surgeAmp = smoothstep(1.20, 2.25, t) * (1 - 0.55 * smoothstep(14.5, 15.8, t)) * iceBrake;
    const decBoost = smoothstep(10.8, 13.2, t) * 0.45;
    return { surgeFront, surgeAmp, activeU, decBoost };
  }

  _waveSurgeFactorJS(u, surgeFront, surgeAmp, decBoost) {
    const front = surgeFront * 1.16 + 0.02;
    const edge = 1 - smoothstep(front - 0.18, front + 0.10, u);
    const d = (u - (front - 0.08)) / 0.09;
    const punch = 0.14 * Math.exp(-(d * d)) * smoothstep(0.04, 0.22, surgeFront) * (1 - smoothstep(0.92, 1.0, surgeFront));
    const decExtra = smoothstep(0.88, 0.96, u) * decBoost * 0.08;
    return Math.max(0, (edge + punch) * surgeAmp * (1 + decExtra));
  }

  _sampleWaveInfoJS(u, t) {
    const TEX_W = this._waveHLut.length;
    const fu = clamp(u, 0, 1) * (TEX_W - 1);
    const i0 = Math.floor(fu);
    const i1 = Math.min(TEX_W - 1, i0 + 1);
    const frac = fu - i0;
    const baseH = lerp(this._waveHLut[i0], this._waveHLut[i1], frac);
    const mask = lerp(this._waveMLut[i0], this._waveMLut[i1], frac);
    const { surgeFront, surgeAmp, decBoost } = this._waveSurgeParamsAt(t);
    const surge = this._waveSurgeFactorJS(u, surgeFront, surgeAmp, decBoost);
    const rollOsc = 1 + 0.085 * Math.sin(u * 26.0 - t * 1.95) + 0.045 * Math.cos(u * 44.0 + t * 1.4);
    const hNorm = Math.max(0, baseH * surge * rollOsc);
    const crestY = mask < 0.02 ? 0 : hNorm * WAVE_MAX_H * mask;
    return { crestY, hNorm, mask };
  }

  async init() {
    const ctx = this.ctx;
    const rng = mulberry32(20261219);
    const envMap = ctx.assets && ctx.assets.envMap ? ctx.assets.envMap : null;
    if (envMap) {
      this.scene.environment = envMap;
    }

    // Moonlit aurora lighting rig
    this.hemiLight = new THREE.HemisphereLight(0x8cd8ff, 0x061426, 0.85);
    this.scene.add(this.hemiLight);

    this.moonKey = new THREE.DirectionalLight(0xc8ebff, 1.45);
    this.moonKey.position.set(-34, 54, -72);
    this.scene.add(this.moonKey);

    this.auroraFill = new THREE.DirectionalLight(0x40e8c0, 0.72);
    this.auroraFill.position.set(38, 28, 36);
    this.scene.add(this.auroraFill);

    this.goldAccent = new THREE.PointLight(0xffc264, 2.2, 72, 1.5);
    this.goldAccent.position.set(this._peakPos.x, 12, this._peakPos.z + 6);
    this.scene.add(this.goldAccent);

    this.decAccent = new THREE.PointLight(0x52f2ff, 0.0, 56, 1.5);
    this.decAccent.position.set(this._decPos.x - 4, 11, this._decPos.z + 7);
    this.scene.add(this.decAccent);

    this.whaleLight = new THREE.PointLight(0x36f2d4, 0, 44, 1.8);
    this.scene.add(this.whaleLight);

    // Core world & VFX
    this._buildSkyAndAurora();
    this._buildOcean();
    this._buildUnderwaterScene(rng);
    this._buildSurgingGiantWaves(rng);
    this._buildPeakStarFountain(rng);
    this._buildWhale();
    this._buildSplashAndSpoutParticles(rng);
    this._buildWhaleAirSpray(rng);
    this._buildHeroNumerals(envMap);
    this._buildShatterMistParticles(rng);
    this._buildPelican(envMap, rng);
    this._buildFinaleAnchor3D();
    this._buildChoreography();

    // Expanding surface ring pool
    this.shockRings = [];
    for (let i = 0; i < 14; i++) {
      const r = makeShockRing();
      this.scene.add(r);
      this.shockRings.push(r);
    }

    // Pre-build puzzle resonance rings so they are compiled during prewarm (zero stall at t≈17-20s)
    this._ensureResRings();

    this.fx = makeComposer(ctx.renderer, this.scene, this.camera, {
      width: ctx.width || 1920,
      height: ctx.height || 1080,
      bloomStrength: 0.30,
      bloomRadius: 0.44,
      bloomThreshold: 0.96,
      exposure: 0.90,
    });

    this.resize(ctx.width || 1920, ctx.height || 1080);
    this.setLang(this.lang);
    this.update(0, 0, {
      mode: 'cinema',
      pointer: { x: 0, y: 0, nx: 0, ny: 0 },
      puzzle: { active: false, solved: false, idleSec: 0, hint: 0 },
    });
  }

  // -------------------------------------------------------------------------
  // DOM Overlay (minimalist captions paired with 3D Hero Numerals + 12.19 tag + puzzle)
  // -------------------------------------------------------------------------
  _buildDOM() {
    this.root = document.createElement('div');
    this.root.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:5;';
    const style = document.createElement('style');
    style.textContent = `
.ocn-cap{position:absolute;left:560px;width:800px;padding:10px 24px 12px;box-sizing:border-box;text-align:center;font-family:'Inter','SF Pro Display',-apple-system,'PingFang SC','Noto Sans SC',sans-serif;pointer-events:none;will-change:opacity,transform;background:none;}
.ocn-cap-zh{font-size:32px;font-weight:700;letter-spacing:.08em;color:#f4fcff;text-shadow:0 2px 6px rgba(2,8,20,.96),0 0 18px rgba(2,10,24,.94),0 0 36px rgba(2,8,20,.76);}
.ocn-cap-en{font-size:15px;font-weight:600;letter-spacing:.22em;color:rgba(195,235,255,.94);margin-top:4px;text-shadow:0 2px 6px rgba(2,8,20,.96),0 0 16px rgba(2,10,24,.92),0 0 32px rgba(2,8,20,.72);}
.ocn-cap-meta{margin-top:7px;font-family:'JetBrains Mono','SF Mono',monospace;font-size:18px;font-weight:500;letter-spacing:.12em;color:#ffe2a6;text-shadow:0 2px 6px rgba(2,8,20,.96),0 0 16px rgba(2,10,24,.92),0 0 32px rgba(2,8,20,.72);}
.ocn-cap-meta.cool{color:rgba(176,246,238,.96);}
.ocn-dec-tag{position:absolute;left:0;top:0;transform:translate(-50%,-50%);padding:5px 14px;border-radius:999px;font-family:'JetBrains Mono','SF Mono',monospace;letter-spacing:.09em;white-space:nowrap;pointer-events:none;opacity:0;background:linear-gradient(135deg,rgba(6,24,48,.86),rgba(18,32,56,.82));border:1.5px solid rgba(255,212,118,.78);color:#ffe9b0;font-size:15px;font-weight:700;box-shadow:0 0 22px rgba(82,226,255,.32),0 4px 16px rgba(4,12,26,.65);text-shadow:0 1px 4px rgba(4,12,26,.9);}
.ocn-timeline{position:absolute;left:600px;top:848px;width:720px;height:86px;pointer-events:none;overflow:visible;}
.ocn-guide-svg{position:absolute;left:0;top:0;width:1920px;height:1080px;overflow:visible;pointer-events:none;}
.ocn-ring-btn{position:absolute;left:0;top:0;width:132px;height:132px;margin-left:-66px;margin-top:-66px;padding:0;border:none;background:transparent;border-radius:50%;cursor:pointer;pointer-events:auto;font-family:'Inter','SF Pro Display',-apple-system,sans-serif;outline:none;}
.ocn-ring-core{position:absolute;left:50%;top:50%;width:82px;height:82px;margin-left:-41px;margin-top:-41px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:34px;font-weight:800;font-variant-numeric:tabular-nums;color:#e6fbff;background:radial-gradient(circle at 50% 35%,rgba(16,52,82,.9),rgba(4,14,28,.92));border:3px solid rgba(89,227,255,.9);box-shadow:0 0 28px rgba(89,227,255,.52),inset 0 0 16px rgba(89,227,255,.24);box-sizing:border-box;text-shadow:0 2px 8px rgba(0,20,40,.85);}
.ocn-ring-btn:hover .ocn-ring-core{border-color:#baf6ff;box-shadow:0 0 38px rgba(120,245,255,.8),inset 0 0 22px rgba(89,227,255,.35);}
.ocn-ring-halo{position:absolute;left:50%;top:50%;width:120px;height:120px;margin-left:-60px;margin-top:-60px;border-radius:50%;border:2.5px solid rgba(89,227,255,.42);box-sizing:border-box;pointer-events:none;}
.ocn-ring-tag{position:absolute;left:50%;bottom:-12px;transform:translateX(-50%);padding:3px 11px;border-radius:999px;background:rgba(4,14,28,.9);border:1px solid rgba(255,200,90,.6);color:#ffd98a;font-size:13px;font-weight:700;letter-spacing:.08em;white-space:nowrap;pointer-events:none;}
.ocn-ring-caret{position:absolute;left:0;top:0;width:44px;height:34px;margin:0;padding:0;border:none;background:none;pointer-events:none;opacity:0;filter:drop-shadow(0 0 12px rgba(255,190,92,.95));}
.ocn-puzzle-banner{position:absolute;left:700px;top:804px;box-sizing:border-box;padding:14px 22px 13px;border-radius:18px;background:linear-gradient(135deg,rgba(8,22,42,.88),rgba(4,12,26,.86));border:1px solid rgba(126,232,255,.34);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);color:#eefaff;font-family:'Inter','SF Pro Display',-apple-system,'PingFang SC','Noto Sans SC',sans-serif;text-shadow:0 2px 10px rgba(6,18,34,.85);display:none;width:520px;pointer-events:none;}
.ocn-puzzle-text{font-size:21px;font-weight:700;line-height:1.3;letter-spacing:.02em;white-space:nowrap;text-align:center;}
.ocn-puzzle-row{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-top:11px;}
.ocn-dots{display:flex;gap:12px;align-items:center;padding-left:6px;}
.ocn-dot{width:15px;height:15px;border-radius:50%;border:2px solid rgba(126,232,255,.65);background:rgba(89,227,255,.12);box-sizing:border-box;}
.ocn-auto-btn{pointer-events:auto;cursor:pointer;border-radius:999px;padding:7px 22px;color:#f2feff;background:linear-gradient(135deg,#10374d,#164f63);border:1.5px solid rgba(110,240,255,.72);box-shadow:0 4px 20px rgba(44,242,201,.28),inset 0 0 14px rgba(89,227,255,.14);font-family:'Inter','SF Pro Display',-apple-system,'PingFang SC',sans-serif;}
.ocn-auto-btn .bi-zh{color:#f2feff;text-shadow:none;}
.ocn-auto-btn .bi-en{color:rgba(215,246,255,.82);text-shadow:none;}
.ocn-auto-btn:hover{filter:brightness(1.15);}
.ocn-sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;}
.ocn-finale-svg{position:absolute;left:0;top:0;width:1920px;height:1080px;pointer-events:none;overflow:visible;}
`;
    this.root.appendChild(style);
    this._styleEl = style;

    const mkCap = (key, topPx, coolMeta) => {
      const el = document.createElement('div');
      el.className = 'ocn-cap';
      el.style.top = topPx + 'px';
      el.style.opacity = '0';
      el.style.visibility = 'hidden';
      el.innerHTML = `<div class="ocn-cap-zh"></div><div class="ocn-cap-en"></div><div class="ocn-cap-meta${coolMeta ? ' cool' : ''}"></div><span class="ocn-sr-only" data-r="sr"></span>`;
      this.root.appendChild(el);
      this._dom[key] = el;
      this._dom[key + 'Zh'] = el.querySelector('.ocn-cap-zh');
      this._dom[key + 'En'] = el.querySelector('.ocn-cap-en');
      this._dom[key + 'Meta'] = el.querySelector('.ocn-cap-meta');
      this._dom[key + 'Sr'] = el.querySelector('[data-r="sr"]');
    };
    mkCap('capStreak', 720, true);
    mkCap('capPeak', 696, false);

    // Subtle ice-crystal rim frost veil for the 67.25s ripple freeze brake into clockwork
    const freezeVeil = document.createElement('div');
    freezeVeil.style.cssText = [
      'position:absolute', 'inset:0', 'pointer-events:none', 'z-index:3',
      'opacity:0', 'mix-blend-mode:screen',
      'background:radial-gradient(ellipse 82% 78% at 50% 50%, rgba(180,242,255,0.0) 42%, rgba(118,224,255,0.34) 80%, rgba(208,248,255,0.68) 100%)',
      'box-shadow:inset 0 0 110px rgba(130,235,255,0.45)',
    ].join(';');
    this.root.appendChild(freezeVeil);
    this._dom.freezeVeil = freezeVeil;

    // Soft watery breach veil to cushion the camera crossing y=0 cleanly without near-plane edge clipping.
    const breachVeil = document.createElement('div');
    breachVeil.style.cssText = [
      'position:absolute', 'inset:0', 'pointer-events:none', 'z-index:2',
      'opacity:0', 'mix-blend-mode:screen',
      'background:radial-gradient(ellipse 110% 85% at 50% 48%, rgba(165,244,255,0.88) 0%, rgba(44,185,212,0.58) 48%, rgba(8,48,76,0.18) 100%)',
      'backdrop-filter:blur(6px)',
    ].join(';');
    this.root.appendChild(breachVeil);
    this._dom.breachVeil = breachVeil;

    // 2026 Month Axis with BOTH horizontal progress bar AND vertical monthly height bars/sparkline
    const svgNS = 'http://www.w3.org/2000/svg';
    const mkEl = (tag, attrs) => {
      const e = document.createElementNS(svgNS, tag);
      for (const k in attrs) e.setAttribute(k, attrs[k]);
      return e;
    };
    const tl = mkEl('svg', { class: 'ocn-timeline', viewBox: '0 0 720 86' });
    const defs = mkEl('defs', {});
    const areaGrad = mkEl('linearGradient', { id: 'ocnTlAreaG', x1: '0%', y1: '0%', x2: '0%', y2: '100%' });
    areaGrad.appendChild(mkEl('stop', { offset: '0%', 'stop-color': '#38f0d8', 'stop-opacity': '0.32' }));
    areaGrad.appendChild(mkEl('stop', { offset: '100%', 'stop-color': '#0b3252', 'stop-opacity': '0.02' }));
    defs.appendChild(areaGrad);
    const barGrad = mkEl('linearGradient', { id: 'ocnTlBarG', x1: '0%', y1: '100%', x2: '0%', y2: '0%' });
    barGrad.appendChild(mkEl('stop', { offset: '0%', 'stop-color': '#0c6884', 'stop-opacity': '0.55' }));
    barGrad.appendChild(mkEl('stop', { offset: '70%', 'stop-color': '#2cf2c9', 'stop-opacity': '0.88' }));
    barGrad.appendChild(mkEl('stop', { offset: '100%', 'stop-color': '#ffe6a3', 'stop-opacity': '0.96' }));
    defs.appendChild(barGrad);
    tl.appendChild(defs);

    // Subtle frameless backdrop haze so month labels stay crisp over glowing waves
    tl.appendChild(mkEl('rect', { x: 0, y: 0, width: 720, height: 86, rx: 10, fill: 'rgba(2,10,24,0.42)' }));

    const tlTitle = mkEl('text', {
      x: 16, y: 14, 'font-size': 10.5, 'letter-spacing': '0.16em',
      fill: 'rgba(182,226,252,0.82)', 'font-weight': '600',
      'font-family': "'Inter','PingFang SC',sans-serif",
    });
    tlTitle.textContent = this.lang === 'en' ? '2026 MONTH · ACTIVITY LEVEL' : '2026 月份 · 月度算力起伏';
    tl.appendChild(tlTitle);
    this._dom.tlTitle = tlTitle;

    const tlNowLbl = mkEl('text', {
      x: 704, y: 14, 'text-anchor': 'end', 'font-size': 11,
      fill: '#ffe2a6', 'font-weight': '700',
      'font-family': "'JetBrains Mono','PingFang SC',sans-serif",
    });
    tlNowLbl.textContent = '';
    tl.appendChild(tlNowLbl);
    this._dom.tlNowLbl = tlNowLbl;

    const x0 = 24;
    const axisW = 672;
    const segW = axisW / 12;
    const baseY = 58;
    const maxBarH = 36;

    // Faint vertical envelope area + curve connecting real monthly heights (July = true 0!)
    const curvePts = [];
    for (let m = 0; m < 12; m++) {
      const cx = x0 + (m + 0.5) * segW;
      const hFrac = m === 6 ? 0 : Math.max(0, Math.min(1, Number(this.monthHeights?.[m]) || 0));
      const bh = hFrac > 0 ? Math.max(4, hFrac * maxBarH) : 0;
      curvePts.push([cx, baseY - bh]);
    }
    const polyStr = curvePts.map(([cx, cy]) => `${cx.toFixed(1)},${cy.toFixed(1)}`).join(' ');
    const areaStr = `${curvePts[0][0].toFixed(1)},${baseY} ${polyStr} ${curvePts[11][0].toFixed(1)},${baseY}`;
    tl.appendChild(mkEl('polygon', { points: areaStr, fill: 'url(#ocnTlAreaG)' }));
    tl.appendChild(mkEl('polyline', {
      points: polyStr, fill: 'none', stroke: 'rgba(130,238,255,0.62)',
      'stroke-width': 1.4, 'stroke-linejoin': 'round', 'stroke-linecap': 'round',
    }));

    // Individual vertical monthly bars (progress-lit dynamically as cursor advances)
    this._dom.tlBars = [];
    this._dom.tlMonths = [];
    for (let m = 0; m < 12; m++) {
      const cx = x0 + (m + 0.5) * segW;
      const hFrac = m === 6 ? 0 : Math.max(0, Math.min(1, Number(this.monthHeights?.[m]) || 0));
      const bh = hFrac > 0 ? Math.max(4, hFrac * maxBarH) : 0;
      if (bh > 0) {
        const bw = 20;
        const bar = mkEl('rect', {
          x: (cx - bw * 0.5).toFixed(1),
          y: (baseY - bh).toFixed(1),
          width: bw,
          height: bh.toFixed(1),
          rx: 3,
          fill: 'url(#ocnTlBarG)',
          opacity: m === 11 ? '0.88' : '0.32',
        });
        tl.appendChild(bar);
        this._dom.tlBars.push(bar);
      } else {
        // July true-zero marker tick
        const zeroTick = mkEl('line', {
          x1: cx - 7, y1: baseY - 2, x2: cx + 7, y2: baseY - 2,
          stroke: 'rgba(148,200,228,0.45)', 'stroke-width': 1.4, 'stroke-dasharray': '3 2',
        });
        tl.appendChild(zeroTick);
        this._dom.tlBars.push(null);
      }

      // Tick mark on horizontal rail
      tl.appendChild(mkEl('line', {
        x1: cx, y1: baseY - 2, x2: cx, y2: baseY + 5,
        stroke: m === 11 ? 'rgba(255,212,118,0.85)' : 'rgba(170,224,250,0.48)',
        'stroke-width': m === 9 || m === 11 ? 1.8 : 1,
      }));

      // Explicit month label: 1月..12月 (or Jan..Dec in EN)
      const tx = mkEl('text', {
        x: cx,
        y: 76,
        'text-anchor': 'middle',
        'font-size': m === 11 ? 11.5 : 10.5,
        fill: m === 6 ? 'rgba(148,192,220,0.46)' : (m === 11 ? 'rgba(255,222,148,0.96)' : 'rgba(196,232,252,0.78)'),
        'font-family': "'Inter','PingFang SC',sans-serif",
        'font-weight': m === 9 || m === 11 ? '700' : '500',
      });
      tx.textContent = this.lang === 'en'
        ? ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m]
        : `${m + 1}月`;
      tl.appendChild(tx);
      this._dom.tlMonths.push(tx);
    }

    // Horizontal timeline baseline + streak highlight
    tl.appendChild(mkEl('line', { x1: x0, y1: baseY, x2: x0 + axisW, y2: baseY, stroke: 'rgba(130,214,245,0.48)', 'stroke-width': 1.5 }));
    this._dom.tlStreakLine = mkEl('line', {
      x1: (x0 + 7.72 * segW).toFixed(1),
      y1: baseY,
      x2: (x0 + 7.72 * segW).toFixed(1),
      y2: baseY,
      stroke: 'rgba(66,248,206,0.94)',
      'stroke-width': 3.2,
      'stroke-linecap': 'round',
    });
    tl.appendChild(this._dom.tlStreakLine);
    this._dom.tlCursor = mkEl('circle', {
      cx: x0,
      cy: baseY,
      r: 4.8,
      fill: '#ffe6a3',
      stroke: '#36f2d4',
      'stroke-width': 2.2,
    });
    tl.appendChild(this._dom.tlCursor);
    this._dom.timeline = tl;
    this.root.appendChild(tl);

    // Hint guide SVG
    const svg = mkEl('svg', { class: 'ocn-guide-svg', viewBox: '0 0 1920 1080' });
    const guidePath = mkEl('path', {
      fill: 'none',
      stroke: 'rgba(255,212,105,0.9)',
      'stroke-width': 4,
      'stroke-linecap': 'round',
      'stroke-dasharray': '10 12',
    });
    svg.appendChild(guidePath);
    this.root.appendChild(svg);
    this._dom.guideSvg = svg;
    this._dom.guidePath = guidePath;

    // Three resonance ring interactive buttons
    this._dom.rings = [];
    for (let i = 0; i < 3; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ocn-ring-btn hud-interactive';
      b.setAttribute('aria-label', 'Resonance ring ' + (i + 1));
      b.innerHTML = '<div class="ocn-ring-halo"></div><div class="ocn-ring-core"><span>' + (i + 1) + '</span></div><div class="ocn-ring-tag"></div>';
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this._clickRing(i);
      });
      b.addEventListener('mouseenter', () => { this._hoverRing = i; });
      b.addEventListener('mouseleave', () => { if (this._hoverRing === i) this._hoverRing = -1; });
      const caretEl = document.createElement('div');
      caretEl.className = 'ocn-ring-caret';
      caretEl.innerHTML = '<svg width="44" height="34" viewBox="0 0 44 34" style="display:block;overflow:visible"><polygon points="22,31 3,5 41,5" fill="#ffd25e" stroke="#3a2200" stroke-width="2.5" stroke-linejoin="round"/></svg>';
      this.root.appendChild(caretEl);
      this.root.appendChild(b);
      this._dom.rings.push({
        btn: b,
        core: b.children[1],
        halo: b.children[0],
        caret: caretEl,
        tag: b.children[2],
      });
    }

    // Puzzle banner & auto-cross button
    const banner = document.createElement('div');
    banner.className = 'ocn-puzzle-banner';
    banner.innerHTML = `
      <div class="ocn-puzzle-text" data-r="pText"></div>
      <div class="ocn-puzzle-row">
        <div class="ocn-dots"><div class="ocn-dot"></div><div class="ocn-dot"></div><div class="ocn-dot"></div></div>
        <button type="button" class="puzzle-auto-btn hud-interactive ocn-auto-btn"></button>
      </div>
    `;
    banner.querySelector('.ocn-auto-btn').addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.triggerSolve(true);
    });
    this.root.appendChild(banner);
    this._dom.banner = banner;
    this._dom.bannerText = banner.querySelector('[data-r="pText"]');
    this._dom.dots = Array.from(banner.querySelectorAll('.ocn-dot'));
    this._dom.autoBtn = banner.querySelector('.ocn-auto-btn');

    // Finale MC3 exact ripple anchor at (960, 540), main ring radius = 150px
    const fsvg = mkEl('svg', { class: 'ocn-finale-svg', viewBox: '0 0 1920 1080' });
    const mkCircle = (r, attrs) => mkEl('circle', { cx: 960, cy: 540, r, fill: 'none', ...attrs });
    const gHalo = mkEl('g', {});
    gHalo.appendChild(mkCircle(150, { stroke: 'rgba(64,240,230,0.28)', 'stroke-width': 22 }));
    gHalo.appendChild(mkCircle(150, { stroke: 'rgba(150,255,248,0.56)', 'stroke-width': 9 }));
    fsvg.appendChild(gHalo);
    fsvg.appendChild(mkCircle(150, { stroke: '#eafffb', 'stroke-width': 4.5 }));
    this._finaleOuterRings = [];
    for (let i = 0; i < 3; i++) {
      const c = mkCircle(180, { stroke: 'rgba(110,246,238,0.52)', 'stroke-width': 2.2 - i * 0.4 });
      fsvg.appendChild(c);
      this._finaleOuterRings.push(c);
    }
    fsvg.style.opacity = '0';
    fsvg.style.visibility = 'hidden';
    this._dom.finaleSvg = fsvg;
    this.root.appendChild(fsvg);
  }

  _setText(el, txt) {
    if (!el) return;
    if (this._textCache.get(el) !== txt) {
      el.textContent = txt;
      this._textCache.set(el, txt);
    }
  }

  _setHTML(el, html) {
    if (!el) return;
    if (this._textCache.get(el) !== html) {
      el.innerHTML = html;
      this._textCache.set(el, html);
    }
  }

  _refreshTexts() {
    const ctx = this.ctx;
    const zh = this.lang === 'zh';
    const f = this.facts;
    const bi = (z, e, o) =>
      ctx.biStack ? ctx.biStack(z, e, o) : `<div class="bi-stack"><div class="bi-zh">${z}</div><div class="bi-en">${e}</div></div>`;
    const fmtInt = (n) => (ctx.formatInt ? ctx.formatInt(n) : Math.round(n).toLocaleString('en-US'));

    const s0 = String(f.streakStart || '2026-08-23').slice(5).replace('-', '.');
    const s1 = String(f.streakEnd || '2026-12-27').slice(5).replace('-', '.');
    const streakDaysVal = f.streakDays ?? 127;
    const peakDayRaw = String(f.peakDay || '2026-12-23');
    const peakMM = Number(peakDayRaw.slice(5, 7));
    const peakDD = peakDayRaw.slice(8, 10);
    const peakMonthEn = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'][peakMM - 1] || 'DEC';
    const peakLabelZh = `${peakMM}.${peakDD}`;
    const peakLabelEn = `${peakMonthEn} ${peakDD}`;
    const peakStr = formatHeroVal(f.peakDayTotal || 0, this.lang);
    const peakCallsStr = fmtInt(f.peakDayCalls || 0);

    this._setText(this._dom.capStreakZh, zh ? '最长连续连击' : 'LONGEST STREAK');
    this._setText(this._dom.capStreakEn, zh ? 'LONGEST STREAK' : 'UNBROKEN TIDE');
    this._setText(this._dom.capStreakMeta, `${s0} — ${s1} · ${streakDaysVal}${zh ? '天' : ' DAYS'}`);
    this._setText(this._dom.capStreakSr, `${streakDaysVal} ${zh ? '天' : 'days'}`);

    this._setText(this._dom.capPeakZh, zh ? `${peakLabelZh} · ${peakStr} / ${peakCallsStr} 次` : `${peakLabelEn} · ${peakStr} / ${peakCallsStr}`);
    this._setText(this._dom.capPeakEn, zh ? 'SINGLE DAY RECORD CREST' : 'SINGLE DAY RECORD');
    this._setText(
      this._dom.capPeakMeta,
      zh ? `唯一年度巅峰巨峰 · ${peakCallsStr} 次调用` : `ANNUAL PEAK CREST · ${peakCallsStr} CALLS`
    );
    this._setText(this._dom.capPeakSr, `${peakLabelZh} ${peakStr} ${peakCallsStr}`);

    this._setText(this._dom.bannerText, zh ? '按 1 → 2 → 3 点亮共鸣涟漪' : 'Tap rings 1 → 2 → 3 in sequence');
    this._setHTML(this._dom.autoBtn, bi('自动穿越', 'AUTO CROSS', { zhSize: 14, enSize: 9 }));

    if (this._dom.tlTitle) {
      this._dom.tlTitle.textContent = zh ? '2026 月份 · 月度算力起伏' : '2026 MONTH · ACTIVITY LEVEL';
    }
    if (this._dom.tlMonths) {
      const mEn = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
      for (let m = 0; m < this._dom.tlMonths.length; m++) {
        this._dom.tlMonths[m].textContent = zh ? `${m + 1}月` : mEn[m];
      }
    }

    if (this.heroStreak) {
      this.heroStreak.setText(String(streakDaysVal));
    }
    if (this.heroPeak) {
      this.heroPeak.setText(peakStr);
    }
  }

  setLang(lang) {
    this.lang = lang === 'en' ? 'en' : 'zh';
    this._refreshTexts();
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.fx) this.fx.setSize(w, h);
  }

  // -------------------------------------------------------------------------
  // 1. Clear Moonlit Indigo Sky, Milky Way, Luminous Moon & Flowing Aurora Curtains
  // -------------------------------------------------------------------------
  _buildSkyAndAurora() {
    this.skyUniforms = {
      uTime: { value: 0 },
      uMoonDir: { value: new THREE.Vector3(-0.30, 0.44, -0.84).normalize() },
      uAuroraAmt: { value: 1.0 },
      uMirror: { value: 0.0 },
    };

    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uTime;
        uniform vec3 uMoonDir;
        uniform float uAuroraAmt;
        uniform float uMirror;
        varying vec3 vDir;
        ${GLSL_NOISE}

        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);

          vec3 colHorizon = vec3(0.008, 0.032, 0.084);
          vec3 colMid = vec3(0.003, 0.014, 0.046);
          vec3 colZenith = vec3(0.001, 0.0035, 0.012);
          vec3 col = mix(colHorizon, colMid, pow(max(h, 1e-4), 0.48));
          col = mix(col, colZenith, smoothstep(0.18, 0.78, h));

          // Milky Way diagonal stardust ribbon
          vec3 mwAxis = normalize(vec3(0.55, 0.68, -0.48));
          float mwDist = abs(dot(d, mwAxis));
          float mwBand = exp(-(mwDist * mwDist) / 0.042);
          vec2 mwUv = vec2(d.x * 2.8 + d.z * 2.1, d.y * 2.6 - d.x * 1.4);
          float dust = fbm4(mwUv * 2.4 + vec2(3.1, 1.7));
          float core = fbm3(mwUv * 5.2 - vec2(1.4, 2.8));
          float mwVis = smoothstep(0.02, 0.30, h) * (1.0 - uMirror * 0.65);
          vec3 mwCol = mix(vec3(0.08, 0.22, 0.50), vec3(0.62, 0.54, 0.46), smoothstep(0.45, 0.85, core));
          col += mwCol * mwBand * (0.28 + 0.72 * dust) * mwVis * 0.32;

          // Sky-embedded aurora glow
          vec2 aUv = vec2(d.x * 3.1 + sin(d.z * 2.4 + uTime * 0.09) * 0.35, h * 3.8);
          float waveA = fbm3(aUv + vec2(uTime * 0.04, 0.0));
          float aMask = smoothstep(0.06, 0.24, h) * (1.0 - smoothstep(0.46, 0.78, h));
          float aSide = smoothstep(-0.25, 0.42, -d.z + d.x * 0.35);
          vec3 aurCol = mix(vec3(0.02, 0.68, 0.54), vec3(0.32, 0.30, 0.94), smoothstep(0.16, 0.54, h));
          col += aurCol * pow(max(waveA, 1e-4), 1.9) * aMask * aSide * uAuroraAmt * 0.28;

          // Crisp luminous silver-cyan moon
          vec3 L = normalize(uMoonDir);
          float mu = max(dot(d, L), 1e-4);
          float moonDisc = smoothstep(0.99855, 0.99905, mu);
          float moonGlow = pow(mu, 18.0) * 0.13 + pow(mu, 90.0) * 0.28 + pow(mu, 420.0) * 0.54;
          float mare = fbm3(vec2(d.x, d.y) * 65.0 + vec2(2.0, 5.0));
          vec3 moonSurf = mix(vec3(0.84, 0.92, 0.99), vec3(0.99, 0.99, 1.0), smoothstep(0.32, 0.68, mare));
          col += vec3(0.24, 0.50, 0.84) * moonGlow * (1.0 - uMirror * 0.8);
          col = mix(col, moonSurf * 1.24, moonDisc * (1.0 - uMirror * 0.85));

          col = mix(col, vec3(0.006, 0.024, 0.062), (1.0 - smoothstep(0.0, 0.14, h)) * 0.55);
          gl_FragColor = vec4(col * (1.0 - uMirror * 0.88), 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(520, 48, 32), skyMat);
    this.skyDome.renderOrder = -10;
    this.scene.add(this.skyDome);

    this.stars = createStarfield({
      count: 3400,
      radius: 390,
      innerRadius: 150,
      seed: 42026,
      colorA: 0xb6e4ff,
      colorB: 0xffe4b8,
      size: 1.05,
    });
    this.scene.add(this.stars);

    // 3 flowing emerald-cyan-lavender Aurora Curtain meshes draped across far horizon
    this.auroraGroup = new THREE.Group();
    this.auroraCurtains = [];
    const curtainSpecs = [
      { radius: 178, baseH: 36, height: 76, phase: 0.0, speed: 0.22, colA: 0x0ce8b4, colB: 0x1e88ff, colC: 0x7b42ff, opacity: 0.36 },
      { radius: 215, baseH: 48, height: 92, phase: 2.1, speed: 0.17, colA: 0x08cc9c, colB: 0x1c9eff, colC: 0x8f4dff, opacity: 0.25 },
      { radius: 145, baseH: 28, height: 54, phase: 4.3, speed: 0.27, colA: 0x22f0c4, colB: 0x24b4ff, colC: 0x5c68ff, opacity: 0.20 },
    ];
    for (let i = 0; i < curtainSpecs.length; i++) {
      const sp = curtainSpecs[i];
      const segs = 128;
      const pos = [];
      const uvs = [];
      const idx = [];
      for (let j = 0; j <= segs; j++) {
        const u = j / segs;
        const ang = lerp(-1.48, 1.55, u);
        const rWave = sp.radius + Math.sin(u * Math.PI * 3.0 + sp.phase) * 20 + Math.cos(u * Math.PI * 5.0 - sp.phase) * 9;
        const x = rWave * Math.sin(ang);
        const z = 25 - rWave * Math.cos(ang);
        pos.push(x, sp.baseH, z);
        uvs.push(u, 0);
        pos.push(x, sp.baseH + sp.height, z);
        uvs.push(u, 1);
      }
      for (let j = 0; j < segs; j++) {
        const a = j * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(idx);

      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uPhase: { value: sp.phase },
          uSpeed: { value: sp.speed },
          uColA: { value: new THREE.Color(sp.colA) },
          uColB: { value: new THREE.Color(sp.colB) },
          uColC: { value: new THREE.Color(sp.colC) },
          uOpacity: { value: sp.opacity },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
        vertexShader: /* glsl */`
          uniform float uTime;
          uniform float uPhase;
          uniform float uSpeed;
          varying vec2 vUvA;
          void main() {
            vUvA = uv;
            vec3 p = position;
            float sway = sin(uv.x * 11.0 + uTime * uSpeed + uPhase) * 8.0
                       + cos(uv.x * 23.0 - uTime * uSpeed * 1.4 + uPhase) * 3.5;
            p.z += sway * (0.25 + 0.75 * uv.y);
            p.y += sin(uv.x * 7.0 - uTime * uSpeed * 0.7 + uPhase) * 4.0 * uv.y;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: /* glsl */`
          uniform float uTime;
          uniform float uPhase;
          uniform float uSpeed;
          uniform vec3 uColA;
          uniform vec3 uColB;
          uniform vec3 uColC;
          uniform float uOpacity;
          varying vec2 vUvA;
          ${GLSL_NOISE}
          void main() {
            float u = vUvA.x;
            float v = vUvA.y;
            float edge = smoothstep(0.0, 0.16, u) * (1.0 - smoothstep(0.84, 1.0, u));
            float rays = 0.45 + 0.55 * sin(u * 68.0 + sin(u * 14.0 + uTime * uSpeed) * 2.6 + uPhase);
            float rays2 = fbm3(vec2(u * 26.0 - uTime * uSpeed * 0.35, v * 1.4 + uPhase));
            float baseLip = smoothstep(0.0, 0.11, v) * (1.0 - smoothstep(0.14, 0.96, v));
            float vert = pow(max(baseLip, 1e-4), 1.15);
            vec3 col = mix(uColA, uColB, smoothstep(0.08, 0.45, v));
            col = mix(col, uColC, smoothstep(0.42, 0.92, v));
            float alpha = edge * vert * (0.38 + 0.62 * rays) * (0.45 + 0.55 * rays2) * uOpacity;
            gl_FragColor = vec4(col * 0.96, alpha);
          }
        `,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = -6;
      this.auroraGroup.add(mesh);
      this.auroraCurtains.push(mesh);
    }
    this.scene.add(this.auroraGroup);

    // 2 gentle deterministic shooting stars
    this.meteors = [];
    for (let i = 0; i < 2; i++) {
      const geo = new THREE.PlaneGeometry(24, 0.42);
      const mat = new THREE.ShaderMaterial({
        uniforms: { uOpacity: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
        vertexShader: `varying vec2 vUvM; void main(){ vUvM=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: /* glsl */`
          uniform float uOpacity;
          varying vec2 vUvM;
          void main(){
            float along = smoothstep(0.0, 0.92, vUvM.x) * (1.0 - smoothstep(0.92, 1.0, vUvM.x));
            float dy = (vUvM.y - 0.5) * 2.0;
            float crossW = exp(-(dy * dy) * 7.5);
            vec3 col = mix(vec3(0.45, 0.88, 1.0), vec3(1.0, 0.96, 0.86), vUvM.x);
            gl_FragColor = vec4(col, along * crossW * uOpacity);
          }
        `,
      });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      m.renderOrder = -4;
      this.scene.add(m);
      this.meteors.push({ mesh: m, mat, t0: i === 0 ? 3.2 : 14.0, dur: 1.4, side: i === 0 ? -1 : 1 });
    }
  }

  // -------------------------------------------------------------------------
  // 2. Serene Deep-Blue Moonlit Mirror Ocean (with soft caustic reflection of surging waves!)
  // -------------------------------------------------------------------------
  _buildOcean() {
    const ripples = [];
    for (let i = 0; i < 8; i++) ripples.push(new THREE.Vector4(0, 0, -100, 0));

    this.oceanUniforms = {
      uTime: { value: 0 },
      uJulyC: { value: new THREE.Vector2(0, 0) },
      uPeakXZ: { value: new THREE.Vector2(this._peakPos.x, this._peakPos.z) },
      uDecXZ: { value: new THREE.Vector2(this._peakPos.x, this._peakPos.z) },
      uWaveData: { value: this._waveDataTex },
      uSurgeFront: { value: 0 },
      uSurgeAmp: { value: 0 },
      uActiveU: { value: 0.03 },
      uIntroWave: { value: 0 },
      uCrestEllipse: { value: new THREE.Vector3(60, 40, -10) },
      uCrestH: { value: 4.2 },
      uCrestW: { value: 0.16 },
      uWhalePos: { value: new THREE.Vector3(0, -6, -10) },
      uWhaleDir: { value: new THREE.Vector2(1, 0) },
      uWhaleGlow: { value: 1 },
      uWhaleUnder: { value: 1 },
      uRipples: { value: ripples },
      uFogColor: { value: new THREE.Color(0x051226) },
      uMirror: { value: 0 },
      uMirrorC: { value: new THREE.Vector2(24.72, -0.95) },
      uMoonDir: { value: new THREE.Vector3(-0.30, 0.44, -0.84).normalize() },
      uWake: { value: new THREE.Vector4(0, 0, 0, 0) },
      uWakeAmt: { value: 0 },
      uUnderwater: { value: 1.0 },
      uFreeze: { value: 0.0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.oceanUniforms,
      transparent: true,
      side: THREE.DoubleSide,
      fog: false,
      vertexShader: /* glsl */`
        uniform float uTime;
        uniform vec2 uJulyC;
        uniform float uIntroWave;
        uniform vec3 uCrestEllipse;
        uniform float uCrestH;
        uniform float uCrestW;
        uniform float uMirror;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;
        varying float vCrest;
        varying float vIntroSwell;

        vec3 waveDisp(vec2 xz) {
          float aScale = 0.44 * (1.0 - 0.94 * uMirror) * (1.0 - 0.72 * uIntroWave);
          vec3 d = vec3(0.0);

          vec2 dir = normalize(vec2(0.95, 0.30));
          float k = 6.2831853 / 38.0;
          float ph = k * dot(dir, xz) - 0.98 * uTime;
          float a = 0.48 * aScale;
          d.xz += dir * 0.42 * a * cos(ph);
          d.y += a * sin(ph);

          dir = normalize(vec2(0.62, -0.78));
          k = 6.2831853 / 24.0;
          ph = k * dot(dir, xz) - 1.12 * uTime;
          a = 0.30 * aScale;
          d.xz += dir * 0.40 * a * cos(ph);
          d.y += a * sin(ph);

          dir = normalize(vec2(-0.46, 0.89));
          k = 6.2831853 / 15.0;
          ph = k * dot(dir, xz) - 1.28 * uTime;
          a = 0.16 * aScale;
          d.xz += dir * 0.35 * a * cos(ph);
          d.y += a * sin(ph);

          dir = normalize(vec2(0.84, 0.54));
          k = 6.2831853 / 8.5;
          ph = k * dot(dir, xz) - 1.52 * uTime;
          a = 0.08 * aScale;
          d.xz += dir * 0.28 * a * cos(ph);
          d.y += a * sin(ph);

          if (uIntroWave > 0.001) {
            float ex = xz.x / uCrestEllipse.x;
            float ez = (xz.y - uCrestEllipse.z) / uCrestEllipse.y;
            float e = sqrt(ex * ex + ez * ez + 1e-6);
            float ed = (e - 1.0) / uCrestW;
            float ridge = exp(-(ed * ed));
            ridge *= 1.0 - 0.90 * smoothstep(27.5, 33.0, xz.y) * (1.0 - smoothstep(3.0, 11.0, abs(xz.x)));
            d.y += uCrestH * ridge * uIntroWave;
          }
          return d;
        }

        void main() {
          vec4 wp0 = modelMatrix * vec4(position, 1.0);
          vec2 xz = wp0.xz;
          float eps = 0.45;
          vec3 dC = waveDisp(xz);
          vec3 dX = waveDisp(xz + vec2(eps, 0.0));
          vec3 dZ = waveDisp(xz + vec2(0.0, eps));
          vec3 wp = wp0.xyz + dC;
          vNormalW = normalize(cross(dZ - dC, dX - dC));
          vWorldPos = wp;
          vCrest = dC.y;
          if (uIntroWave > 0.001) {
            float ex2 = xz.x / uCrestEllipse.x;
            float ez2 = (xz.y - uCrestEllipse.z) / uCrestEllipse.y;
            float e2 = sqrt(ex2 * ex2 + ez2 * ez2 + 1e-6);
            float ed2 = (e2 - 1.0) / uCrestW;
            float rV = exp(-(ed2 * ed2));
            rV *= 1.0 - 0.90 * smoothstep(27.5, 33.0, xz.y) * (1.0 - smoothstep(3.0, 11.0, abs(xz.x)));
            vIntroSwell = rV * uIntroWave;
          } else {
            vIntroSwell = 0.0;
          }
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uTime;
        uniform vec2 uJulyC;
        uniform vec2 uPeakXZ;
        uniform vec2 uDecXZ;
        uniform sampler2D uWaveData;
        uniform float uSurgeFront;
        uniform float uSurgeAmp;
        uniform float uActiveU;
        uniform vec3 uWhalePos;
        uniform vec2 uWhaleDir;
        uniform float uWhaleGlow;
        uniform float uWhaleUnder;
        uniform vec4 uRipples[8];
        uniform vec3 uFogColor;
        uniform float uMirror;
        uniform vec2 uMirrorC;
        uniform vec3 uMoonDir;
        uniform vec4 uWake;
        uniform float uWakeAmt;
        uniform float uUnderwater;
        uniform float uFreeze;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;
        varying float vCrest;
        varying float vIntroSwell;
        ${GLSL_NOISE}
        ${UW_HORIZON_FOG_GLSL}

        vec3 wavePaletteColor(float u, float h) {
          // Deep saturated jewel-tone reflection colors (linear space, zero whiteout)
          vec3 cBlue    = vec3(0.005, 0.035, 0.135); // #082f60
          vec3 cCyan    = vec3(0.008, 0.280, 0.440); // #0891b2
          vec3 cEme     = vec3(0.006, 0.300, 0.150); // #059669
          vec3 cIndigo  = vec3(0.080, 0.060, 0.780); // #4f46e5
          vec3 cViolet  = vec3(0.200, 0.040, 0.850); // #7c3aed
          vec3 cMagenta = vec3(0.520, 0.020, 0.640); // #c026d3
          vec3 cCoral   = vec3(0.750, 0.015, 0.180); // #e11d74
          vec3 cAmber   = vec3(0.720, 0.190, 0.006); // #d97706

          vec3 monthCol = mix(cBlue, cCyan, smoothstep(0.04, 0.26, u));
          monthCol = mix(monthCol, cEme, smoothstep(0.26, 0.48, u));
          monthCol = mix(monthCol, cIndigo, smoothstep(0.54, 0.66, u));
          monthCol = mix(monthCol, cViolet, smoothstep(0.66, 0.73, u));
          monthCol = mix(monthCol, cMagenta, smoothstep(0.72, 0.78, u));
          monthCol = mix(monthCol, cCoral, smoothstep(0.76, 0.84, u));
          monthCol = mix(monthCol, cCyan, smoothstep(0.86, 0.93, u));
          return mix(monthCol, cAmber, smoothstep(0.62, 0.96, h) * 0.65);
        }

        void main() {
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec2 xz = vWorldPos.xz;

          // --- Underside branch: refracted cyan-teal ceiling & Snell's window when camera is submerged ---
          if (!gl_FrontFacing || (cameraPosition.y < 0.0 && V.y < 0.0)) {
            vec3 rayDir = normalize(vWorldPos - cameraPosition);
            float distU = length(vWorldPos - cameraPosition);
            vec2 uFlow = vec2(uTime * 0.24, -uTime * 0.18);
            float un0 = fbm3(xz * 0.42 + uFlow);
            float unx = fbm3((xz + vec2(0.45, 0.0)) * 0.42 + uFlow);
            float unz = fbm3((xz + vec2(0.0, 0.45)) * 0.42 + uFlow);
            vec3 nDown = normalize(-vNormalW + vec3(un0 - unx, 0.0, un0 - unz) * 0.55);
            float cosUp = clamp(dot(nDown, V), 0.0, 1.0);
            // Snell's critical angle ~48.6° (cos ≈ 0.66): luminous refracted sky window overhead
            float snell = smoothstep(0.38, 0.78, cosUp);
            float ripWeb = pow(max(1.0 - abs(fbm3(xz * 0.85 + vec2(uTime * 0.35, -uTime * 0.28)) * 2.0 - 1.0), 1e-4), 4.0);
            float cEdge = (cosUp - 0.62) / 0.09;
            float causticRing = exp(-(cEdge * cEdge));
            vec3 fogU = uwHorizonFog(rayDir);
            vec3 tirDark = mix(fogU * 0.82, vec3(0.008, 0.058, 0.098), 0.65) + vec3(0.02, 0.16, 0.22) * ripWeb * 0.75;
            vec3 skyWin = mix(vec3(0.05, 0.40, 0.56), vec3(0.42, 0.90, 0.98), smoothstep(0.55, 0.95, cosUp));
            // Subtle warm gold sun/portal refraction bleeding from MC2 u=1
            float portalDir = max(dot(rayDir, normalize(vec3(0.0, 0.55, -0.84))), 1e-4);
            skyWin += vec3(0.95, 0.66, 0.28) * pow(portalDir, 8.0) * 0.55;
            vec3 uCol = mix(tirDark, skyWin * (0.72 + 0.52 * ripWeb), snell);
            uCol += vec3(0.28, 0.86, 0.94) * causticRing * (0.24 + 0.46 * ripWeb);
            // Seamless distance & low-grazing fade into unified deep-sea horizon mist (ZERO hard waterline!)
            float hazeMix = smoothstep(14.0, 62.0, distU);
            float grazeFade = smoothstep(0.015, 0.16, max(rayDir.y, 0.0));
            uCol = mix(uCol, fogU, clamp(max(hazeMix, 1.0 - grazeFade), 0.0, 1.0));
            float uwAlpha = mix(0.90, 0.0, smoothstep(20.0, 64.0, distU)) * mix(0.0, 1.0, smoothstep(0.01, 0.14, max(rayDir.y, 0.0)));
            gl_FragColor = vec4(uCol, uwAlpha);
            return;
          }

          float julMask = 0.0;

          vec2 flow = vec2(uTime * 0.28, uTime * 0.20);
          float n0 = fbm3(xz * 0.72 + flow);
          float nx = fbm3((xz + vec2(0.26, 0.0)) * 0.72 + flow);
          float nz = fbm3((xz + vec2(0.0, 0.26)) * 0.72 + flow);
          float microAmt = 0.36 * (1.0 - 0.90 * uMirror);
          vec3 N = normalize(vNormalW + vec3(n0 - nx, 0.0, n0 - nz) * microAmt);

          float ndv = clamp(dot(N, V), 0.0, 1.0);
          float fres = 0.06 + 0.94 * pow(max(1.0 - ndv, 1e-4), 3.1);

          vec3 deepSea = mix(vec3(0.004, 0.022, 0.056), vec3(0.002, 0.009, 0.022), uMirror);
          vec3 skyRefl = mix(vec3(0.014, 0.070, 0.146), vec3(0.004, 0.014, 0.030), uMirror);

          // Reflected emerald-cyan-violet aurora dancing on the dark glass sea
          float aurWave = 0.5 + 0.5 * sin(xz.x * 0.095 + sin(xz.y * 0.11 + uTime * 0.24) * 1.9);
          float aurBand = pow(max(aurWave, 1e-4), 3.2);
          float aur2 = pow(max(0.5 + 0.5 * sin(xz.x * 0.22 - xz.y * 0.07 + 2.0 + uTime * 0.31), 1e-4), 4.5);
          skyRefl += (vec3(0.03, 0.34, 0.30) * aurBand + vec3(0.08, 0.18, 0.44) * aur2) * (0.44 + 0.38 * julMask) * (1.0 - 0.55 * uMirror);

          vec3 col = mix(deepSea, skyRefl, fres * (0.62 + 0.28 * julMask + 0.25 * uMirror));

          // Soft shimmering multi-color reflection cast forward by the surging 3D giant waves!
          if (uSurgeAmp > 0.01 && uMirror < 0.92) {
            vec2 relArc = vec2(xz.x, 40.0 - xz.y);
            float rad = length(relArc);
            float th = atan(relArc.x, max(relArc.y, 1e-4));
            float uArc = (th + 1.12) / 2.24;
            if (uArc >= 0.0 && uArc <= 1.0 && rad > 24.0 && rad < 78.0) {
              vec4 wTex = texture2D(uWaveData, vec2(uArc, 0.5));
              float front = uSurgeFront * 1.16 + 0.02;
              float edge = 1.0 - smoothstep(front - 0.18, front + 0.10, uArc);
              float dRad = (rad - 51.0) / 13.0;
              float dAct = (uArc - uActiveU) / 0.14;
              float actBoost = 1.0 + 0.95 * exp(-(dAct * dAct));
              float pool = exp(-(dRad * dRad)) * wTex.g * wTex.r * edge * uSurgeAmp * actBoost;
              float shimmer = 0.56 + 0.44 * sin(rad * 1.45 - uTime * 2.6 + n0 * 4.2);
              vec3 reflCol = wavePaletteColor(uArc, wTex.r);
              col += reflCol * pool * shimmer * (1.0 - uMirror) * 0.34;
            }
          }

          // Crisp silver-cyan moon glitter path on the water
          vec3 L = normalize(uMoonDir);
          vec3 H = normalize(L + V);
          float ndh = max(dot(N, H), 1e-4);
          float moonSpec = pow(ndh, 220.0) * 2.8 + pow(ndh, 34.0) * 0.18;
          col += vec3(0.76, 0.92, 1.0) * moonSpec * (1.0 - 0.9 * uMirror);

          // Reflected pinpoint stars on July calm bay & finale mirror
          float starAmt = max(julMask * 0.85, uMirror * 0.55);
          if (starAmt > 0.02) {
            vec2 sc = xz * 1.35;
            vec2 ci = floor(sc);
            vec2 cf = fract(sc) - 0.5;
            float hs = hash21(ci);
            vec2 jit = vec2(hash21(ci + 3.1), hash21(ci + 7.7)) - 0.5;
            float dj = length(cf - jit * 0.55);
            float gl = step(0.955, hs) * exp(-dj * dj * 120.0) * (0.55 + 0.45 * sin(uTime * 2.1 + hs * 50.0));
            col += vec3(0.68, 0.88, 1.0) * gl * starAmt * 0.55;
          }

          // Golden & cyan water sheen below Oct 20 & Dec 19 hero swells
          float pd = length(xz - uPeakXZ);
          col += vec3(0.95, 0.68, 0.26) * exp(-pd * 0.092) * (1.0 - 0.85 * uMirror) * 0.26 * (0.35 + 0.65 * uSurgeAmp);
          float dd = length(xz - uDecXZ);
          col += vec3(0.24, 0.88, 1.0) * exp(-dd * 0.10) * (1.0 - 0.85 * uMirror) * 0.28 * (0.25 + 0.75 * uSurgeAmp);

          // Subtle teal subsurface glow under rolling ocean swells
          col += vec3(0.015, 0.18, 0.24) * smoothstep(0.08, 0.24, vCrest) * 0.34 * (1.0 - uMirror);

          // Bioluminescent whale aura beneath the water
          vec2 rel = xz - uWhalePos.xz;
          vec2 wd = normalize(uWhaleDir + vec2(1e-4, 0.0));
          vec2 perp = vec2(-wd.y, wd.x);
          float along = dot(rel, wd);
          float across = dot(rel, perp);
          float ell = exp(-(along * along / 48.0 + across * across / 6.0));
          float wShimmer = 0.65 + 0.35 * sin(along * 1.8 - uTime * 3.0);
          float depthAtten = clamp(-uWhalePos.y * 0.25 + 0.30, 0.0, 1.0) * uWhaleUnder;
          col += vec3(0.04, 0.62, 0.66) * ell * wShimmer * uWhaleGlow * (0.05 + 0.48 * depthAtten);

          // Delicate lace wake behind whale on surface
          if (uWakeAmt > 0.001) {
            vec2 relW = xz - uWake.xy;
            float alW = dot(relW, wd);
            float acW = dot(relW, perp);
            float behind = (-alW - 2.6) / 18.0;
            float bandW = smoothstep(0.0, 0.12, behind) * (1.0 - smoothstep(0.55, 1.0, behind));
            float widthW = 1.4 + 4.0 * clamp(behind, 0.0, 1.0);
            float acd = acW / widthW;
            float wfoam = bandW * exp(-(acd * acd));
            float lace = pow(max(1.0 - abs(fbm3(xz * vec2(1.4, 2.1) - vec2(uTime * 0.4, uTime * 0.16)) * 2.0 - 1.0), 1e-4), 5.0);
            col += mix(vec3(0.14, 0.72, 0.80), vec3(0.84, 0.96, 1.0), lace) * wfoam * (0.32 + 0.68 * lace) * uWakeAmt * 0.65;
          }

          // Expanding glowing resonance ripple rings
          float rippleGlow = 0.0;
          float rippleFoam = 0.0;
          for (int i = 0; i < 8; i++) {
            vec4 rp = uRipples[i];
            float age = uTime - rp.z;
            if (rp.w > 0.01 && age > 0.0 && age < 3.6) {
              float rr = 1.2 + age * 9.0;
              float ddR = abs(length(xz - rp.xy) - rr);
              float env = (1.0 - smoothstep(0.0, 3.6, age)) * rp.w;
              rippleFoam += exp(-ddR * ddR * 5.2) * env;
              rippleGlow += exp(-ddR * 2.1) * env;
            }
          }
          col += vec3(0.22, 0.86, 0.92) * rippleGlow * 0.48 + vec3(0.80, 0.98, 1.0) * rippleFoam * 0.55;

          // Opening MC2 silk tidal wave lip
          if (vIntroSwell > 0.04) {
            col = mix(col, vec3(0.02, 0.14, 0.28), smoothstep(0.15, 0.85, vIntroSwell) * 0.55);
            float crestLip = smoothstep(0.84, 0.99, vIntroSwell);
            col += vec3(0.28, 0.84, 0.98) * crestLip * 0.45 + vec3(0.76, 0.96, 1.0) * smoothstep(0.95, 1.0, vIntroSwell) * 0.55;
          }

          // Obsidian mirror & ice-crystal freeze vignette during finale (66.01–67.25s brake into clockwork)
          if (uMirror > 0.01) {
            float mr = length(xz - uMirrorC);
            col = mix(col, vec3(0.002, 0.008, 0.018), smoothstep(10.0, 42.0, mr) * uMirror * 0.65);
          }
          if (uFreeze > 0.005) {
            float mr = length(xz - uMirrorC);
            float iceRing = pow(max(0.0, cos(mr * 1.45 - 0.6)), 14.0) * smoothstep(2.0, 14.0, mr) * (1.0 - smoothstep(18.0, 46.0, mr));
            float frostEdge = smoothstep(7.0, 34.0, mr);
            vec3 iceCol = vec3(0.30, 0.72, 0.96);
            col = mix(col, col * vec3(0.76, 0.96, 1.18) + vec3(0.05, 0.16, 0.28), uFreeze * 0.58);
            col += iceCol * iceRing * uFreeze * 0.42;
            col += vec3(0.55, 0.88, 1.0) * frostEdge * uFreeze * 0.14;
          }

          float dist = length(vWorldPos - cameraPosition);
          if (uUnderwater > 0.02) {
            vec3 fogU = uwHorizonFog(normalize(vWorldPos - cameraPosition));
            float uwFog = smoothstep(18.0, 72.0, dist);
            col = mix(col, fogU, uwFog * clamp(uUnderwater, 0.0, 1.0));
          } else {
            col = mix(col, uFogColor, smoothstep(120.0, 290.0, dist) * (1.0 - 0.5 * uMirror));
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const geo = new THREE.PlaneGeometry(640, 540, 240, 180);
    geo.rotateX(-Math.PI / 2);
    this.oceanMesh = new THREE.Mesh(geo, mat);
    this.oceanMesh.position.set(0, 0, -108);
    this.oceanMesh.frustumCulled = false;
    this.scene.add(this.oceanMesh);
  }

  // -------------------------------------------------------------------------
  // 2B. Suneater-Inspired Underwater Gothic Colonnade, Fish School, God Rays & Snell's Window
  //     (MIT License procedural geometry & GLSL math ported from docs/suneater-main.zip)
  //     1 single merged static BufferGeometry for ruins + 1 single InstancedMesh for fish school!
  // -------------------------------------------------------------------------
  _buildUnderwaterScene(rng) {
    this.underwaterGroup = new THREE.Group();
    this.underwaterGroup.name = 'SuneaterUnderwater';
    this.underwaterUniforms = {
      uTime: { value: 0 },
      uFade: { value: 1.0 },
    };

    this._buildUnderwaterRuins(rng);
    this._buildFishSchool(rng);
    this._buildUnderwaterGodRaysAndPortal(rng);
    this.scene.add(this.underwaterGroup);
  }

  _buildUnderwaterRuins(rng) {
    // Port of suneater/ruins.py merged into ONE single static BufferGeometry (1 draw call!).
    // Aligned along -Z so camera at [0, -4.4, 14.5] glides straight down the sunken gothic nave.
    const pos = [];
    const nrm = [];
    const matIds = [];
    const idx = [];
    let vOff = 0;

    const pushTube = (pts, radii, sideVec, nSides = 8, matId = 0, rough = 0) => {
      const m = pts.length;
      if (m < 2) return;
      const sx = sideVec[0];
      const sy = sideVec[1];
      const sz = sideVec[2];
      const ringStarts = [];

      for (let i = 0; i < m; i++) {
        const pPrev = pts[Math.max(0, i - 1)];
        const pNext = pts[Math.min(m - 1, i + 1)];
        let tx = pNext[0] - pPrev[0];
        let ty = pNext[1] - pPrev[1];
        let tz = pNext[2] - pPrev[2];
        const tLen = Math.hypot(tx, ty, tz) || 1;
        tx /= tLen; ty /= tLen; tz /= tLen;

        // y = normalize(cross(tangent, side))
        let yx = ty * sz - tz * sy;
        let yy = tz * sx - tx * sz;
        let yz = tx * sy - ty * sx;
        const yLen = Math.hypot(yx, yy, yz);
        if (yLen < 1e-4) {
          yx = 0; yy = 1; yz = 0;
        } else {
          yx /= yLen; yy /= yLen; yz /= yLen;
        }
        // Re-orthogonalize side = cross(y, t) so cross-section stays crisp
        let rx = yy * tz - yz * ty;
        let ry = yz * tx - yx * tz;
        let rz = yx * ty - yy * tx;
        const rLen = Math.hypot(rx, ry, rz) || 1;
        rx /= rLen; ry /= rLen; rz /= rLen;

        const w = Array.isArray(radii) ? radii[i] : radii;
        ringStarts.push(vOff);
        for (let j = 0; j < nSides; j++) {
          const a = (j / nSides) * Math.PI * 2;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          const rj = rough > 0 ? w * (1 + (rng() * 2 - 1) * rough) : w;
          const nx = ca * rx + sa * yx;
          const ny = ca * ry + sa * yy;
          const nz = ca * rz + sa * yz;
          pos.push(pts[i][0] + nx * rj, pts[i][1] + ny * rj, pts[i][2] + nz * rj);
          nrm.push(nx, ny, nz);
          matIds.push(matId);
          vOff++;
        }
      }

      for (let i = 0; i < m - 1; i++) {
        const a0 = ringStarts[i];
        const b0 = ringStarts[i + 1];
        for (let j = 0; j < nSides; j++) {
          const j1 = (j + 1) % nSides;
          const a = a0 + j;
          const b = a0 + j1;
          const c = b0 + j;
          const d = b0 + j1;
          idx.push(a, b, c, b, d, c);
        }
      }
    };

    // Column height/radius profile scaled to sit on seabed y = -11.4 and vault cleanly below y = 0
    const colProf = [
      [-6.5, 1.33], [-5.0, 1.33], [-4.99, 1.02], [-4.83, 1.03], [-4.81, 0.84],
      [-4.5, 0.70], [-4.42, 0.85], [-4.24, 0.82], [-4.18, 0.57], [-3.4, 0.53],
      [0.74, 0.46], [0.81, 0.51], [0.86, 0.52], [0.89, 0.46], [2.0, 0.45],
      [2.21, 0.65], [2.32, 0.71], [2.39, 0.82], [2.47, 0.82], [2.49, 0.58],
      [3.26, 0.51], [4.2, 0.49],
    ];
    const stack = (x, z, prof, s = 1, matId = 0, n = 12, base = -5.6, rough = 0) => {
      const pts = prof.map(([h]) => [x, h * s + base, z]);
      const rads = prof.map(([, r]) => r * s);
      pushTube(pts, rads, [1, 0, 0], n, matId, rough);
    };

    // Pointed gothic arch (dimZ = 1 runs along Z between bays; dimZ = 0 spans X across nave ceiling!)
    const arch = (cx, cz, dimZ, span, bottom, hei, w, matId = 0, steps = 21) => {
      const pts = [];
      const denom = 1 - Math.cos(1.12);
      const sDen = Math.sin(1.12);
      for (let i = 0; i < steps; i++) {
        const s = -1 + (2 * i) / (steps - 1);
        const k = 1 - Math.abs(s);
        const d = Math.sign(s) * span * (1 - (1 - Math.cos(k * 1.12)) / denom);
        const y = bottom + hei * (Math.sin(k * 1.12) / sDen);
        pts.push([cx + (1 - dimZ) * d, y, cz + dimZ * d]);
      }
      pushTube(pts, w, [dimZ, 0, 1 - dimZ], 6, matId, 0);
    };

    // Rose tracery ring in the XY plane (facing camera) or YZ plane (side aisle wall)
    const circ = (cx, cy, cz, r, w, matId = 1, n = 22, faceZ = false) => {
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        if (faceZ) {
          pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a), cz]);
        } else {
          pts.push([cx, cy + r * Math.sin(a), cz + r * Math.cos(a)]);
        }
      }
      pushTube(pts, w, faceZ ? [0, 0, 1] : [1, 0, 0], 5, matId, 0);
    };

    // Main sunken Gothic cathedral colonnade running along Z: z = +20 → -54 (13 bays, spacing 6.0m)
    const bayStep = 6.0;
    const baseColY = -5.6;
    for (let i = -3; i <= 8; i++) {
      const z = -i * bayStep;
      for (const x of [-7.35, 7.35]) {
        stack(x, z, colProf, 1.0, 0, 10, baseColY, 0);
        // Gold sculpted collar rings matching suneater ruins.py
        for (const [b, r] of [[2.34, 0.84], [0.76, 0.62], [-3.74, 0.70], [-4.79, 0.86]]) {
          stack(x, z, [[b, r * 0.72], [b + 0.08, r], [b + 0.14, r * 0.72]], 1.0, 1, 10, baseColY, 0);
        }
        // 4 clustered colonnette shafts around each pillar
        for (let j = 0; j < 4; j++) {
          const a = (j * Math.PI) / 2 + Math.PI / 4;
          stack(
            x + 0.50 * Math.cos(a),
            z + 0.50 * Math.sin(a),
            [[-4.46, 0.20], [-4.14, 0.15], [0.6, 0.125], [1.89, 0.12], [2.15, 0.18], [2.4, 0.06]],
            1.0,
            0,
            6,
            baseColY,
            0
          );
        }
        if (i < 8) {
          const midZ = z - bayStep * 0.5;
          // Outer side lancet arch
          arch(x, midZ, 1, bayStep * 0.5, -3.55, 3.15, 0.34, 0, 19);
          // Delicate golden inner molding arch
          arch(x, midZ, 1, bayStep * 0.44, -3.55, 2.86, 0.075, 1, 19);
          // Twin gothic sub-arches
          for (const j of [-1, 1]) {
            arch(x, midZ + j * 1.32, 1, 1.32, -3.52, 1.35, 0.08, 0, 13);
            circ(x, -1.65, midZ + 0.44 * j, 0.38, 0.042, 1, 16, false);
          }
          // Rose tracery oculus
          circ(x, -1.65, midZ, 0.90, 0.065, 0, 20, false);
          circ(x, -1.65, midZ, 0.72, 0.032, 1, 18, false);
        }
      }
      // Transverse ceiling vault arches framing the overhead Snell's Window!
      arch(0, z, 0, 7.35, -3.35, 3.05, 0.42, 0, 23);
      arch(0, z, 0, 6.82, -3.35, 2.66, 0.075, 1, 21);
    }

    // Far-end glowing Gothic altar rose portal at z = -48.5 framing forward sightline
    // Submerge far rose-altar halo completely beneath the water surface (no split horizon line!)
    circ(0, -5.85, -48.5, 4.4, 0.30, 0, 32, true);
    circ(0, -5.85, -48.5, 3.95, 0.10, 1, 32, true);
    circ(0, -5.85, -48.5, 2.98, 0.08, 2, 28, true);

    // Golden floor nave guide rails
    for (const x of [-4.6, -4.35, 4.35, 4.6]) {
      pushTube([[x, -10.85, 22], [x, -10.85, -52]], 0.055, [0, 1, 0], 4, 1, 0);
    }

    // Scattered seabed boulders & ruined stones (deterministic mulberry32)
    for (let i = 0; i < 160; i++) {
      const z = lerp(22, -56, rng());
      const x = (rng() - 0.5) * 28 + (rng() < 0.5 ? -4.2 : 4.2);
      const r = 0.22 + rng() * 0.95;
      const yBase = -11.2 + rng() * 0.5;
      stack(x, z, [[-0.6, 0.8], [0.05, 1.0], [0.45, 0.78], [0.85, 0.06]], r, 0, 6, yBase, 0.28);
    }

    // Wide seabed floor disk slab (expanded so far edge melts invisibly into deep-sea haze)
    const floorGeo = new THREE.CircleGeometry(150, 40);
    floorGeo.rotateX(-Math.PI / 2);
    floorGeo.translate(0, -11.15, -16);
    const fPos = floorGeo.attributes.position.array;
    const fIdx = floorGeo.index.array;
    const fStart = vOff;
    for (let i = 0; i < fPos.length; i += 3) {
      pos.push(fPos[i], fPos[i + 1], fPos[i + 2]);
      nrm.push(0, 1, 0);
      matIds.push(0);
      vOff++;
    }
    for (let i = 0; i < fIdx.length; i++) idx.push(fStart + fIdx[i]);
    floorGeo.dispose();

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('aMatId', new THREE.Float32BufferAttribute(matIds, 1));
    g.setIndex(idx);

    const stoneMat = new THREE.ShaderMaterial({
      uniforms: this.underwaterUniforms,
      transparent: true,
      depthWrite: true,
      fog: false,
      vertexShader: /* glsl */`
        attribute float aMatId;
        varying vec3 vW;
        varying vec3 vN;
        varying float vId;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vW = wp.xyz;
          vN = normalize(mat3(modelMatrix) * normal);
          vId = aMatId;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uTime;
        uniform float uFade;
        varying vec3 vW;
        varying vec3 vN;
        varying float vId;
        ${GLSL_NOISE}
        ${UW_HORIZON_FOG_GLSL}

        void main() {
          vec3 V = vW - cameraPosition;
          float l = length(V);
          vec3 rayDir = normalize(V);
          vec3 fogCol = uwHorizonFog(rayDir);
          vec3 N = normalize(vN);
          float df = clamp(dot(N, normalize(vec3(0.32, 1.0, -0.18))), 0.0, 1.0);
          float grit = fbm3(vW.xz * 0.48 + vec2(vW.y * 0.36, -vW.y * 0.22));
          vec3 gold = vec3(1.0, 0.48, 0.14);
          vec3 c = vec3(0.020, 0.054, 0.078) * (0.28 + df * 1.48 + grit * 0.65);
          if (vId > 0.5) c = gold * (0.14 + df * 0.46 + grit * 0.24);
          // Depth ambient darkening near seabed floor
          c *= smoothstep(-11.4, -2.0, vW.y) * 0.78 + 0.22;
          // Animated dappled underwater caustics from surface waves (suneater stone.frag!)
          float ca = fbm3(vW.xz * 0.34 + vW.y * 0.12 + vec2(uTime * 0.22, -uTime * 0.16));
          float caD1 = (ca - 0.46) * 16.0;
          float caMask = exp(-(caD1 * caD1));
          float ca2 = fbm3(vW.xz * 0.62 - vW.y * 0.08 - vec2(uTime * 0.18, uTime * 0.24));
          float caD2 = (ca2 - 0.50) * 18.0;
          float caWeb = caMask + 0.6 * exp(-(caD2 * caD2));
          c *= (0.46 + 0.58 * grit) * (0.45 + df * 0.62 + 1.55 * caWeb * (0.45 + 0.55 * max(N.y, 0.0)));
          c += vec3(0.06, 0.34, 0.46) * caWeb * smoothstep(-10.0, -0.5, vW.y) * 0.45;
          if (vId > 1.5) c = gold * (2.4 + df * 2.8);
          float mistAmt = 1.0 - exp(-l * l * 0.00118);
          c = mix(c, fogCol, mistAmt);
          // Softly dissolve distant seabed edge so the floor never forms a hard horizontal line!
          float floorEdgeFade = 1.0;
          if (vW.y < -10.9) {
            float radFloor = length(vW.xz - vec2(0.0, -16.0));
            floorEdgeFade = 1.0 - smoothstep(38.0, 74.0, radFloor);
          }
          gl_FragColor = vec4(c, uFade * floorEdgeFade);
        }
      `,
    });

    this.underwaterRuinsMesh = new THREE.Mesh(g, stoneMat);
    this.underwaterRuinsMesh.renderOrder = -2;
    this.underwaterGroup.add(this.underwaterRuinsMesh);
  }

  _buildFishSchool(rng) {
    // Port of suneater/swarm.py tapered fish body + forked tail + dorsal/ventral/pectoral fins
    // into ONE InstancedMesh (~290 fish in 3 swirling ribbons, 100% GPU-animated!).
    const verts = [];
    const fins = [];
    const indices = [];

    const addGrid = (plan, angles, finVal) => {
      const start = verts.length / 3;
      const nA = angles.length;
      for (let i = 0; i < plan.length; i++) {
        const [x, y, z, h, w] = plan[i];
        for (let j = 0; j < nA; j++) {
          const a = angles[j];
          const ca = Math.cos(a);
          const xAdj = x - (x < -0.89 ? 0.11 * Math.abs(ca) : 0);
          verts.push(xAdj, y + h * ca, z + w * Math.sin(a));
          fins.push(finVal);
          if (i > 0 && j > 0) {
            const k = start + i * nA + j;
            const p = k - nA;
            indices.push(k, p, p - 1, p - 1, k - 1, k);
          }
        }
      }
    };

    const bodyAngles = [];
    for (let j = 0; j < 11; j++) bodyAngles.push((j / 10) * Math.PI * 2);
    addGrid(
      [
        [0.5, 0, 0, 0.004, 0.002], [0.46, 0, 0, 0.058, 0.047], [0.395, 0, 0, 0.094, 0.076],
        [0.215, 0, 0, 0.141, 0.10], [-0.01, 0, 0, 0.13, 0.083], [-0.324, 0, 0, 0.068, 0.036],
        [-0.48, 0, 0, 0.044, 0.011],
      ],
      bodyAngles,
      0
    );
    const tailAngles = [];
    for (let j = 0; j < 5; j++) tailAngles.push((j / 4) * Math.PI);
    addGrid(
      [
        [-0.455, 0, 0, 0.048, 0.008], [-0.642, 0.012, 0, 0.176, -0.057],
        [-0.79, 0.021, 0.04, 0.224, 0.029], [-0.922, 0, 0, 0.235, 0.083],
      ],
      tailAngles,
      1
    );
    for (const s of [-1, 1]) {
      const k = verts.length / 3;
      verts.push(0.135, 0.12 * s, 0, -0.154, 0.24 * s, 0.017, -0.46, 0.047 * s, 0, -0.133, 0.077 * s, 0);
      fins.push(1, 1, 1, 1);
      indices.push(k, k + 1, k + 3, k + 2, k + 3, k + 1);
      verts.push(0.216, 0, s * 0.084, -0.075, -0.172, s * 0.222, 0.164, -0.082, s * 0.04);
      fins.push(1, 1, 1);
      indices.push(k + 4, k + 5, k + 6);
    }

    const fishGeo = new THREE.BufferGeometry();
    fishGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    fishGeo.setAttribute('aFin', new THREE.Float32BufferAttribute(fins, 1));
    fishGeo.setIndex(indices);
    fishGeo.computeVertexNormals();

    const COUNT = 290;
    const aInstSeed = new Float32Array(COUNT * 4); // baseZ, groupId(0..2), jRand, size
    const aInstOff = new Float32Array(COUNT * 4);  // rx, ry, kRand, speedMult
    for (let i = 0; i < COUNT; i++) {
      aInstSeed[i * 4] = lerp(18, -50, rng());
      aInstSeed[i * 4 + 1] = i % 3;
      aInstSeed[i * 4 + 2] = rng();
      aInstSeed[i * 4 + 3] = 0.24 + rng() * 0.28;
      aInstOff[i * 4] = (rng() - 0.5) * 1.45;
      aInstOff[i * 4 + 1] = (rng() - 0.5) * 1.15;
      aInstOff[i * 4 + 2] = rng();
      aInstOff[i * 4 + 3] = 0.8 + rng() * 0.45;
    }
    fishGeo.setAttribute('aInstSeed', new THREE.InstancedBufferAttribute(aInstSeed, 4));
    fishGeo.setAttribute('aInstOff', new THREE.InstancedBufferAttribute(aInstOff, 4));

    const fishMat = new THREE.ShaderMaterial({
      uniforms: this.underwaterUniforms,
      transparent: true,
      side: THREE.DoubleSide,
      fog: false,
      vertexShader: /* glsl */`
        attribute float aFin;
        attribute vec4 aInstSeed;
        attribute vec4 aInstOff;
        uniform float uTime;
        varying vec3 vW;
        varying vec3 vN;
        varying vec4 vTint;
        varying float vFin;
        void main() {
          float zBase = aInstSeed.x;
          float grp = aInstSeed.y * 2.0943951;
          float j = aInstSeed.z;
          float sz = aInstSeed.w;
          float k = aInstOff.z;
          float spd = aInstOff.w;

          // 3 swirling ribbons gliding gracefully forward down the sunken gothic nave (-Z)
          float span = 68.0;
          float zRel = mod(zBase - uTime * (1.85 * spd) + 50.0, span) - 50.0;
          float a = zRel * 0.24 + grp + uTime * 0.42;
          float rx = 4.05 + aInstOff.x * 0.72;
          float ry = 2.45 + aInstOff.y * 0.58;
          vec3 instP = vec3(
            rx * cos(a),
            -4.55 + ry * sin(a) + 0.22 * sin(uTime * 3.8 + 27.0 * k),
            zRel
          );
          vec3 vel = normalize(vec3(
            -rx * 0.24 * sin(a) * 0.55,
            ry * 0.24 * cos(a) * 0.55,
            -1.0
          ));
          vec3 X = vel;
          vec3 Z = normalize(cross(X, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0));
          vec3 Y = cross(Z, X);

          // Suneater swarm.vert sinusoidal tail-swim undulation
          vec3 p = position;
          float tailFac = pow(max(0.5 - p.x, 1e-4), 1.63);
          p.z += 0.212 * sin(uTime * (9.43 + 5.0 * j) - j * 900.0 + p.x * 6.24) * tailFac;

          vec3 world = instP + (X * p.x + Y * p.y + Z * p.z) * sz;
          vec3 nLocal = normal;
          vec3 nWorld = normalize(X * nLocal.x + Y * nLocal.y + Z * nLocal.z);
          float dist = length(world - cameraPosition);

          vW = world;
          vN = nWorld;
          vFin = aFin;
          vTint = vec4(j, position.x, position.y, dist);
          gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uFade;
        varying vec3 vW;
        varying vec3 vN;
        varying vec4 vTint;
        varying float vFin;
        ${UW_HORIZON_FOG_GLSL}
        void main() {
          vec3 N = normalize(gl_FrontFacing ? vN : -vN);
          vec3 L = normalize(vec3(0.36, 1.0, 0.08));
          float df = 0.5 + 0.5 * dot(N, L);
          vec3 V = normalize(cameraPosition - vW);
          float fr = pow(max(1.0 - abs(dot(V, N)), 1e-4), 2.1);
          float sp = pow(max(abs(dot(N, normalize(V + L))), 1e-4), 17.0);
          float j = vTint.x;
          float x = vTint.y;
          float eye = length(vec2(x - 0.368, vTint.z - 0.017));
          vec3 ice = vec3(0.24, 0.88, 1.18);
          vec3 gold = vec3(1.0, 0.62, 0.22);
          // Iridescent teal-ice body with warm golden specular shimmer (suneater swarm.frag!)
          vec3 c = mix(vec3(0.010, 0.032, 0.064), ice, 0.14 + 0.22 * j + 0.24 * df * df) * (0.28 + 0.96 * df)
                 + gold * (sp * 0.78 + fr * 0.18)
                 + ice * vFin * fr * 0.42;
          float eyeRim = (eye - 0.029) * 110.0;
          c += gold * (0.24 * exp(-(eyeRim * eyeRim)));
          c *= 1.0 - smoothstep(0.031, 0.019, eye) * 0.95;
          vec3 mist = uwHorizonFog(-V);
          c = mix(c, mist, 1.0 - exp(-vTint.w * 0.032));
          gl_FragColor = vec4(c, uFade);
        }
      `,
    });

    this.fishSchoolMesh = new THREE.InstancedMesh(fishGeo, fishMat, COUNT);
    const idMat = new THREE.Matrix4();
    for (let i = 0; i < COUNT; i++) this.fishSchoolMesh.setMatrixAt(i, idMat);
    this.fishSchoolMesh.frustumCulled = false;
    this.fishSchoolMesh.renderOrder = -1;
    this.underwaterGroup.add(this.fishSchoolMesh);
  }

  _buildUnderwaterGodRaysAndPortal(rng) {
    // 1. Diagonal volumetric god-ray light shafts streaming down from surface
    const rayMat = new THREE.ShaderMaterial({
      uniforms: this.underwaterUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
      vertexShader: /* glsl */`
        varying vec2 vUvR;
        void main() {
          vUvR = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uTime;
        uniform float uFade;
        varying vec2 vUvR;
        void main() {
          float across = sin(vUvR.x * 3.14159265);
          across = pow(max(across, 1e-4), 2.6);
          float along = smoothstep(0.0, 0.25, vUvR.y) * smoothstep(1.0, 0.08, vUvR.y);
          float shimmer = 0.65 + 0.35 * sin(vUvR.x * 18.0 + uTime * 1.1 + vUvR.y * 5.0);
          vec3 col = mix(vec3(0.08, 0.48, 0.68), vec3(0.55, 0.90, 0.96), vUvR.y);
          col = mix(col, vec3(0.95, 0.72, 0.36), smoothstep(0.75, 1.0, vUvR.y) * 0.35);
          gl_FragColor = vec4(col, across * along * shimmer * 0.22 * uFade);
        }
      `,
    });
    const raySpecs = [
      { x: -3.2, z: -2.0, w: 3.4, h: 14.5, rx: 0.24, rz: -0.22 },
      { x: 2.8, z: -6.5, w: 3.8, h: 15.0, rx: 0.20, rz: -0.25 },
      { x: -1.4, z: -13.0, w: 4.5, h: 15.5, rx: 0.22, rz: -0.18 },
      { x: 3.8, z: -19.5, w: 3.6, h: 14.8, rx: 0.19, rz: -0.24 },
      { x: -4.2, z: -24.0, w: 4.2, h: 16.0, rx: 0.21, rz: -0.20 },
      { x: 0.4, z: -30.5, w: 5.2, h: 16.5, rx: 0.18, rz: -0.21 },
      { x: -2.2, z: -37.5, w: 4.6, h: 16.0, rx: 0.20, rz: -0.18 },
      { x: 2.4, z: 4.5, w: 2.8, h: 13.5, rx: 0.22, rz: -0.24 },
      { x: -2.8, z: 8.5, w: 2.6, h: 13.0, rx: 0.20, rz: -0.20 },
    ];
    for (let i = 0; i < raySpecs.length; i++) {
      const s = raySpecs[i];
      const rGeo = new THREE.PlaneGeometry(s.w, s.h);
      const rm = new THREE.Mesh(rGeo, rayMat);
      rm.position.set(s.x, -5.2, s.z);
      rm.rotation.set(s.rx, (i % 3 - 1) * 0.35, s.rz);
      rm.renderOrder = -1;
      this.underwaterGroup.add(rm);
    }

    // 2. Luminous Snell's Window Portal Ring aligned to MC2 u=1 screen (960, 285), ~340x142px
    const portalGeo = new THREE.CircleGeometry(14.5, 64);
    portalGeo.rotateX(Math.PI / 2); // faces straight downward
    const portalMat = new THREE.ShaderMaterial({
      uniforms: this.underwaterUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
      vertexShader: /* glsl */`
        varying vec2 vUvP;
        void main() {
          vUvP = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uTime;
        uniform float uFade;
        varying vec2 vUvP;
        ${GLSL_NOISE}
        void main() {
          vec2 q = (vUvP - 0.5) * 2.0;
          float r = length(q);
          if (r > 1.0) discard;
          float ang = atan(q.y, q.x);
          float rip = 0.5 + 0.5 * sin(r * 22.0 - uTime * 2.6 + sin(ang * 5.0 + uTime * 0.8) * 1.4);
          float core = exp(-r * r * 5.2);
          float rimD = (r - 0.44) / 0.12;
          float rim = exp(-(rimD * rimD));
          float aur = fbm3(q * 3.4 + vec2(uTime * 0.25, -uTime * 0.18));
          vec3 col = mix(vec3(0.036, 0.158, 0.232), vec3(0.56, 0.94, 0.98), core * 0.94 + rip * 0.18);
          col += vec3(0.95, 0.72, 0.34) * rim * (0.42 + 0.52 * aur);
          float alpha = (core * 0.84 + rim * 0.48 * (0.65 + 0.35 * rip)) * (1.0 - smoothstep(0.72, 1.0, r)) * uFade;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const portal = new THREE.Mesh(portalGeo, portalMat);
    portal.position.set(0, -0.09, -3.2);
    portal.renderOrder = -1;
    this.underwaterGroup.add(portal);

    // 3. Soft glowing rose-altar halo fully submerged inside the sunken colonnade
    const altarGeo = new THREE.CircleGeometry(3.85, 40);
    const altarMesh = new THREE.Mesh(altarGeo, portalMat);
    altarMesh.position.set(0, -5.85, -48.6);
    altarMesh.renderOrder = -1;
    this.underwaterGroup.add(altarMesh);

    // Seamless 360° deep-sea horizon dome using the EXACT shared uwHorizonFog(dir) so there is
    // ZERO hard waterline edge in ANY direction around the sunken colonnade!
    const domeGeo = new THREE.SphereGeometry(120, 32, 20);
    const domeMat = new THREE.ShaderMaterial({
      uniforms: this.underwaterUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      fog: false,
      vertexShader: /* glsl */`
        varying vec3 vW;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vW = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uTime;
        uniform float uFade;
        varying vec3 vW;
        ${GLSL_NOISE}
        ${UW_HORIZON_FOG_GLSL}
        void main() {
          vec3 dir = normalize(vW - cameraPosition);
          vec3 col = uwHorizonFog(dir);
          // Delicate undulating distant caustic veil for rich atmospheric depth (zero hard band!)
          float shimmer = fbm3(vec2(atan(dir.x, dir.z) * 3.0 + uTime * 0.08, dir.y * 5.0 - uTime * 0.06));
          col += vec3(0.025, 0.11, 0.16) * smoothstep(-0.08, 0.45, dir.y) * (shimmer - 0.35) * 0.32;
          gl_FragColor = vec4(col, uFade);
        }
      `,
    });
    const waterWall = new THREE.Mesh(domeGeo, domeMat);
    waterWall.position.set(0, -4.0, -16.0);
    waterWall.renderOrder = -4;
    this.underwaterGroup.add(waterWall);

    // 4. ~180 drifting rising micro-bubbles across the cathedral nave
    const BCOUNT = 180;
    const bPos = new Float32Array(BCOUNT * 3);
    const bSeed = new Float32Array(BCOUNT * 4);
    for (let i = 0; i < BCOUNT; i++) {
      bPos[i * 3] = (rng() - 0.5) * 16.0;
      bPos[i * 3 + 1] = lerp(-10.8, -0.4, rng());
      bPos[i * 3 + 2] = lerp(16, -42, rng());
      bSeed[i * 4] = rng();
      bSeed[i * 4 + 1] = rng();
      bSeed[i * 4 + 2] = rng();
      bSeed[i * 4 + 3] = rng();
    }
    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
    bGeo.setAttribute('aSeed', new THREE.BufferAttribute(bSeed, 4));
    const bMat = new THREE.ShaderMaterial({
      uniforms: this.underwaterUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      vertexShader: /* glsl */`
        attribute vec4 aSeed;
        uniform float uTime;
        varying float vA;
        void main() {
          float cycle = fract(aSeed.y + uTime * (0.09 + 0.08 * aSeed.z));
          vec3 p = position;
          p.y = mix(-10.8, -0.25, cycle);
          p.x += sin(uTime * (1.2 + aSeed.x) + aSeed.w * 6.283) * 0.42;
          p.z += cos(uTime * (0.9 + aSeed.z) + aSeed.x * 6.283) * 0.28;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = (2.2 + 4.4 * aSeed.w) * (42.0 / max(-mv.z, 1.0));
          vA = sin(cycle * 3.14159) * (0.38 + 0.42 * aSeed.z);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uFade;
        varying float vA;
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          float r2 = dot(q, q);
          if (r2 > 0.25) discard;
          float rim = smoothstep(0.06, 0.20, r2) * (1.0 - smoothstep(0.20, 0.25, r2));
          float core = exp(-r2 * 22.0);
          gl_FragColor = vec4(0.68, 0.94, 1.0, (core * 0.65 + rim * 0.85) * vA * uFade);
        }
      `,
    });
    const bubbles = new THREE.Points(bGeo, bMat);
    bubbles.frustumCulled = false;
    bubbles.renderOrder = -1;
    this.underwaterGroup.add(bubbles);
  }

  // -------------------------------------------------------------------------
  // 3. Surging Multi-Color Volumetric 3D Giant Ocean Waves (replaces flat EKG ribbon!)
  //    Thick curling cross-section, real SSS translucency, rolling white foam lips,
  //    layered foreground rollers, soft water reflection & 1,800 crest spray droplets.
  //    July stays completely flat mirror calm!
  // -------------------------------------------------------------------------
  _buildSurgingGiantWaves(rng) {
    const buildWaveGeo = (nu, nv) => {
      const pos = [];
      const uvs = [];
      const idx = [];
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        for (let j = 0; j <= nv; j++) {
          const v = j / nv;
          pos.push(u, v, 0);
          uvs.push(u, v);
        }
      }
      const stride = nv + 1;
      for (let i = 0; i < nu; i++) {
        for (let j = 0; j < nv; j++) {
          const a = i * stride + j;
          const b = (i + 1) * stride + j;
          const c = (i + 1) * stride + j + 1;
          const d = i * stride + j + 1;
          idx.push(a, d, b, b, d, c);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.setIndex(idx);
      return g;
    };

    this.waveSharedUniforms = {
      uWaveData: { value: this._waveDataTex },
      uTime: { value: 0 },
      uSurgeFront: { value: 0 },
      uSurgeAmp: { value: 0 },
      uActiveU: { value: 0.03 },
      uDecBoost: { value: 0 },
      uArcR: { value: ARC_R },
      uArcCZ: { value: ARC_CZ },
      uArcSpan: { value: ARC_SPAN },
      uMaxH: { value: WAVE_MAX_H },
      uMoonDir: { value: new THREE.Vector3(-0.30, 0.44, -0.84).normalize() },
      uFogColor: { value: new THREE.Color(0x051226) },
      uFade: { value: 1 },
    };

    const makeWaveMat = (isSub, isRefl) =>
      new THREE.ShaderMaterial({
        uniforms: {
          ...this.waveSharedUniforms,
          uIsSub: { value: isSub ? 1.0 : 0.0 },
          uIsRefl: { value: isRefl ? 1.0 : 0.0 },
        },
        transparent: true,
        depthWrite: !isRefl,
        blending: isRefl ? THREE.AdditiveBlending : THREE.NormalBlending,
        side: THREE.DoubleSide,
        fog: false,
        vertexShader: /* glsl */`
          ${WAVE_FIELD_GLSL}
          varying vec2 vUvW;
          varying vec3 vWorldPos;
          varying vec3 vNormalW;
          varying float vH;
          varying float vMask;
          varying float vHeat;
          varying float vCurl;
          void main() {
            float u = uv.x;
            float v = uv.y;
            float h0, m0, ht0, c0;
            vec3 p = waveSurfacePos(u, v, h0, m0, ht0, c0);

            float du = 0.004;
            float dv = 0.025;
            float hx, mx, htx, cx, hy, my, hty, cy;
            vec3 pu = waveSurfacePos(min(1.0, u + du), v, hx, mx, htx, cx);
            vec3 pv = waveSurfacePos(u, min(1.0, v + dv), hy, my, hty, cy);
            vec3 tU = pu - p;
            vec3 tV = pv - p;
            vec3 nrm = cross(tV, tU);
            float nLen = length(nrm);
            vNormalW = nLen > 1e-5 ? (nrm / nLen) : vec3(0.0, 1.0, 0.0);

            vUvW = uv;
            vWorldPos = p;
            vH = h0;
            vMask = m0;
            vHeat = ht0;
            vCurl = c0;
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: /* glsl */`
          uniform float uTime;
          uniform float uIsSub;
          uniform float uIsRefl;
          uniform float uFade;
          uniform float uActiveU;
          uniform vec3 uMoonDir;
          uniform vec3 uFogColor;
          varying vec2 vUvW;
          varying vec3 vWorldPos;
          varying vec3 vNormalW;
          varying float vH;
          varying float vMask;
          varying float vHeat;
          varying float vCurl;
          ${GLSL_NOISE}

          void main() {
            if (vMask < 0.02 || vWorldPos.y < (uIsRefl > 0.5 ? -10.0 : -0.32)) discard;

            float u = vUvW.x;
            float v = vUvW.y;
            vec3 N = normalize(gl_FrontFacing ? vNormalW : -vNormalW);
            vec3 V = normalize(cameraPosition - vWorldPos);
            vec3 L = normalize(uMoonDir);

            // Height normalized along local wave face (0 at foot skirt -> 1 at curling crest v = 0.50)
            float elev = clamp(1.0 - abs(v - 0.50) * 2.0, 0.0, 1.0);
            float faceShade = smoothstep(0.0, 1.0, elev);
            // Active monthly compute surge pulse traveling smoothly left -> right with the timeline cursor!
            float dAct = (u - uActiveU) / 0.13;
            float activeBand = exp(-(dAct * dAct));
            float wakeTrail = smoothstep(uActiveU - 0.34, uActiveU - 0.02, u) * (1.0 - smoothstep(uActiveU - 0.02, uActiveU + 0.08, u));

            // Deep saturated jewel-tone ocean palette (linear values tuned strictly below bloom blowout!)
            vec3 cAbyss   = vec3(0.002, 0.011, 0.038); // #041530
            vec3 cDeepSea = vec3(0.005, 0.042, 0.142); // #083364
            vec3 cCyan    = vec3(0.012, 0.320, 0.480); // #0da2c4
            vec3 cEmerald = vec3(0.008, 0.340, 0.200); // #06a36e
            vec3 cIndigo  = vec3(0.075, 0.085, 0.720); // #4a50e0
            vec3 cViolet  = vec3(0.185, 0.055, 0.780); // #7042d9
            vec3 cMagenta = vec3(0.460, 0.035, 0.580); // #b030be
            vec3 cCoral   = vec3(0.680, 0.030, 0.220); // #d4287a
            vec3 cAmber   = vec3(0.760, 0.240, 0.025); // #e08814

            // Rich seasonal jewel gradient flowing across the 342-day ocean swells
            vec3 hue = mix(cDeepSea, cCyan, smoothstep(0.04, 0.24, u));
            hue = mix(hue, cEmerald, smoothstep(0.24, 0.46, u));
            hue = mix(hue, cIndigo, smoothstep(0.54, 0.66, u));
            hue = mix(hue, cViolet, smoothstep(0.65, 0.73, u));
            hue = mix(hue, cMagenta, smoothstep(0.72, 0.79, u));
            hue = mix(hue, cCoral, smoothstep(0.78, 0.85, u));
            // 11.09 -> 12.23 climax: deep teal/cyan -> violet waist -> warm luminous gold crest
            hue = mix(hue, mix(cCyan, cEmerald, 0.28), smoothstep(0.85, 0.91, u));
            hue = mix(hue, mix(cViolet, cCoral, 0.32), smoothstep(0.89, 0.95, u) * (1.0 - smoothstep(0.42, 0.82, elev)) * 0.62);
            hue = mix(hue, cAmber, smoothstep(0.50, 0.88, vH) * smoothstep(0.52, 0.95, elev) * 0.82);

            vec3 bodyAlbedo = mix(cAbyss, cDeepSea, smoothstep(0.0, 0.38, faceShade));
            bodyAlbedo = mix(bodyAlbedo, hue, smoothstep(0.14, 0.88, faceShade * 0.80 + vH * 0.28));
            if (uIsSub > 0.5) {
              vec3 subCol = mix(cCyan, cEmerald, 0.5 + 0.5 * sin(u * 10.0));
              subCol = mix(subCol, cIndigo, smoothstep(0.56, 0.84, u) * 0.60);
              bodyAlbedo = mix(cAbyss, mix(cDeepSea, subCol, 0.76), smoothstep(0.08, 0.90, faceShade));
            }

            // Internal liquid currents & flowing bioluminescent caustic veins
            float swirlA = fbm4(vec2(u * 30.0 - uTime * 0.38, v * 8.5 - uTime * 1.10));
            float swirlB = fbm3(vec2(u * 68.0 + uTime * 0.52, v * 18.0 - uTime * 1.75));
            float causticVein = pow(max(1.0 - abs(swirlA * 2.0 - 1.0), 1e-4), 5.0);
            float ndv = clamp(dot(N, V), 0.0, 1.0);
            float fres = pow(max(1.0 - ndv, 1e-4), 2.8);

            // Sculptural water lighting: dark deep troughs vs translucent backlit wave crests
            float ndl = dot(N, L);
            float wrapDiff = clamp((ndl + 0.26) / 1.26, 0.0, 1.0);
            float shadowRelief = mix(0.28, 1.02, wrapDiff);
            vec3 H = normalize(L + V);
            float ndh = max(dot(N, H), 1e-4);
            float spec = pow(ndh, 110.0) * 0.52 + pow(ndh, 28.0) * 0.09;
            // Real ocean subsurface backlight glowing strongest near thin curling lips
            float sss = pow(max(clamp(dot(V, -L) * 0.5 + 0.5, 0.0, 1.0), 1e-4), 2.0) * smoothstep(0.25, 0.95, faceShade) * (0.45 + 0.55 * swirlA);

            // Progressive monthly glow! Rising surge front radiates luminous cyan/gold veins inside the water!
            float surgeGlow = (activeBand * 0.85 + wakeTrail * 0.28) * smoothstep(0.06, 0.45, vH) * (0.40 + 0.60 * faceShade);
            vec3 bioCol = mix(vec3(0.10, 0.84, 0.92), vec3(1.0, 0.78, 0.36), smoothstep(0.58, 0.92, vH) * 0.65);

            vec3 col = bodyAlbedo * (shadowRelief + 0.16 * swirlA * faceShade);
            col += hue * sss * (0.28 + 0.30 * vHeat + 0.32 * activeBand);
            col += mix(cCyan, bioCol, 0.62) * causticVein * (0.14 + 0.34 * surgeGlow) * faceShade;
            col += bioCol * fres * (0.14 + 0.26 * faceShade + 0.28 * surgeGlow);
            col += vec3(0.70, 0.90, 1.0) * spec * (0.35 + 0.65 * faceShade);

            // Multi-layer crisp liquid sea-foam (translucent lace, NEVER thick snow-caps!)
            float frontMask = smoothstep(0.46, 0.58, v) * (1.0 - smoothstep(0.76, 0.92, v));
            float foamCrestN = fbm4(vec2(u * 78.0 - uTime * 0.85, v * 34.0 - uTime * 2.6));
            float foamStreakN = fbm3(vec2(u * 148.0 + swirlA * 2.8 - uTime * 0.68, v * 15.0 - uTime * 3.4));
            float lipBand = smoothstep(0.87, 0.99, elev) * (0.52 + 0.48 * vCurl);
            float lipLace = smoothstep(0.38, 0.74, foamCrestN + 0.14 + vCurl * 0.12 + activeBand * 0.10);
            float cascadeLace = frontMask * smoothstep(0.62, 0.88, foamStreakN + 0.22 * elev) * smoothstep(0.24, 0.58, vH) * (0.42 + 0.58 * activeBand);
            float footFoam = (1.0 - smoothstep(0.05, 0.20, elev)) * smoothstep(0.54, 0.82, foamCrestN) * smoothstep(0.18, 0.50, vH) * 0.34;
            float foamAmt = clamp((lipBand * lipLace * 0.82 + cascadeLace * 0.56 + footFoam) * smoothstep(0.10, 0.34, vH), 0.0, 0.74);
            vec3 foamBase = mix(vec3(0.64, 0.88, 0.96), vec3(0.92, 0.80, 0.58), smoothstep(0.68, 0.96, vH) * 0.50);
            vec3 foamGlow = foamBase + bioCol * (0.16 * activeBand + 0.08 * swirlB);
            col = mix(col, foamGlow, foamAmt * (uIsSub > 0.5 ? 0.50 : 0.78));

            // Keep wave body jewel-toned and luminous WITHOUT blooming into solid white icebergs!
            col = min(col, vec3(0.93));

            // Smooth underwater skirt fade so wave roots merge invisibly into the deep mirror sea
            float skirtFade = smoothstep(-0.18, 0.50, vWorldPos.y);
            if (uIsRefl > 0.5) {
              float depthFade = 1.0 - smoothstep(-8.5, -0.1, vWorldPos.y);
              float alphaR = clamp((0.12 + 0.16 * vH + 0.08 * activeBand) * (1.0 - depthFade * 0.74) * vMask * uFade, 0.0, 0.24);
              gl_FragColor = vec4(col * 0.68, alphaR);
              return;
            }

            float dist = length(vWorldPos - cameraPosition);
            col = mix(col, uFogColor, smoothstep(125.0, 275.0, dist) * 0.68);
            float alpha = clamp(skirtFade * (uIsSub > 0.5 ? 0.84 : 0.94) * vMask * uFade, 0.0, 1.0);
            gl_FragColor = vec4(col, alpha);
          }
        `,
      });

    // Main colossal 3D curling data wave wall (320 × 30 volumetric tessellation!)
    this.heroWaveMesh = new THREE.Mesh(buildWaveGeo(320, 30), makeWaveMat(false, false));
    this.heroWaveMesh.frustumCulled = false;
    this.heroWaveMesh.renderOrder = 2;
    this.scene.add(this.heroWaveMesh);

    // Foreground layered rolling ocean swell drawn after heroWave for clean alpha depth
    this.subWaveMesh = new THREE.Mesh(buildWaveGeo(220, 22), makeWaveMat(true, false));
    this.subWaveMesh.frustumCulled = false;
    this.subWaveMesh.renderOrder = 3;
    this.scene.add(this.subWaveMesh);

    // Soft inverted mirror reflection beneath the glass ocean
    this.waveReflMesh = new THREE.Mesh(buildWaveGeo(180, 16), makeWaveMat(false, true));
    this.waveReflMesh.frustumCulled = false;
    this.waveReflMesh.renderOrder = 1;
    this.scene.add(this.waveReflMesh);

    // 2,600 realistic curling-crest sea spray particles:
    //   aType 0: wispy drifting sea-mist plumes
    //   aType 1: directional flying spray streaks
    //   aType 2: crisp sparkling micro-droplets
    // Zero snowballs! Strictly zero in July flat mirror bay!
    const COUNT = 2600;
    const spPos = new Float32Array(COUNT * 3);
    const spSeed = new Float32Array(COUNT * 4);
    const spMeta = new Float32Array(COUNT * 3); // u, baseH, type(0 mist / 1 streak / 2 droplet)
    let outIdx = 0;
    for (let i = 0; i < COUNT * 3 && outIdx < COUNT; i++) {
      const u = lerp(WAVE_U_MIN * 0.8, WAVE_U_MAX * 1.01, rng());
      const tx = Math.floor(clamp(u, 0, 1) * (this._waveHLut.length - 1));
      const h = this._waveHLut[tx];
      const mask = this._waveMLut[tx];
      if (mask < 0.12 || h < 0.12) continue;
      if (rng() > 0.28 + 0.72 * h) continue;
      const pTmp = arcPosByU(u, ARC_R - 0.8 - h * 2.1, 0);
      spPos[outIdx * 3] = pTmp.x;
      spPos[outIdx * 3 + 1] = h;
      spPos[outIdx * 3 + 2] = pTmp.z;
      spSeed[outIdx * 4] = rng();
      spSeed[outIdx * 4 + 1] = rng();
      spSeed[outIdx * 4 + 2] = rng();
      spSeed[outIdx * 4 + 3] = rng();
      const rt = rng();
      spMeta[outIdx * 3] = u;
      spMeta[outIdx * 3 + 1] = h;
      spMeta[outIdx * 3 + 2] = rt < 0.26 ? 0.0 : (rt < 0.62 ? 1.0 : 2.0);
      outIdx++;
    }
    const spGeo = new THREE.BufferGeometry();
    spGeo.setAttribute('position', new THREE.BufferAttribute(spPos.subarray(0, outIdx * 3), 3));
    spGeo.setAttribute('aSeed', new THREE.BufferAttribute(spSeed.subarray(0, outIdx * 4), 4));
    spGeo.setAttribute('aMeta', new THREE.BufferAttribute(spMeta.subarray(0, outIdx * 3), 3));

    this.sprayMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSurgeFront: { value: 0 },
        uSurgeAmp: { value: 0 },
        uActiveU: { value: 0.03 },
        uDecBoost: { value: 0 },
        uMaxH: { value: WAVE_MAX_H },
        uFade: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      fog: false,
      vertexShader: /* glsl */`
        attribute vec4 aSeed;
        attribute vec3 aMeta;
        uniform float uTime;
        uniform float uSurgeFront;
        uniform float uSurgeAmp;
        uniform float uActiveU;
        uniform float uDecBoost;
        uniform float uMaxH;
        varying float vAlpha;
        varying float vWarm;
        varying float vType;
        varying float vAng;
        varying float vGlow;
        void main() {
          float u = aMeta.x;
          float baseH = aMeta.y;
          float pType = aMeta.z;
          float front = uSurgeFront * 1.16 + 0.02;
          float edge = 1.0 - smoothstep(front - 0.18, front + 0.10, u);
          float dAct = (u - uActiveU) / 0.14;
          float activeBoost = exp(-(dAct * dAct));
          float decExtra = smoothstep(0.88, 0.96, u) * uDecBoost * 0.08;
          float surge = edge * uSurgeAmp * (1.0 + decExtra);

          float rollOsc = 1.0 + 0.085 * sin(u * 26.0 - uTime * 1.95) + 0.045 * cos(u * 44.0 + uTime * 1.4);
          float crestY = baseH * surge * rollOsc * uMaxH;

          float lifeSpd = pType < 0.5 ? 0.24 : (pType < 1.5 ? 0.52 : 0.62);
          float life = fract(aSeed.y + uTime * (lifeSpd + 0.22 * aSeed.z));
          float ang = u * 2.24 - 1.12;
          vec2 inward = vec2(-sin(ang), cos(ang));
          vec2 alongT = vec2(cos(ang), sin(ang));

          float driftIn = (pType < 0.5 ? 0.8 + 4.8 * aSeed.w : 0.4 + 3.6 * aSeed.w) * pow(max(life, 1e-4), 0.76);
          float driftAlong = (aSeed.x - 0.5) * (pType < 0.5 ? 3.2 : 1.6) * life;
          float vUp = pType < 0.5 ? (1.2 + 2.4 * aSeed.z) : (2.2 + 3.8 * aSeed.z);
          float grav = pType < 0.5 ? 1.5 : 4.8;
          float liftY = vUp * life - grav * life * life;
          float jitter = (aSeed.x - 0.5) * 0.9;
          vec3 p = vec3(
            position.x + inward.x * driftIn + alongT.x * driftAlong + jitter,
            max(0.08, crestY + liftY - 0.25),
            position.z + inward.y * driftIn + alongT.y * driftAlong
          );

          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float baseSz = pType < 0.5 ? (12.0 + 18.0 * aSeed.w) : (pType < 1.5 ? (4.6 + 6.8 * aSeed.w) : (1.5 + 2.6 * aSeed.w));
          gl_PointSize = baseSz * (0.65 + 0.55 * life) * (82.0 / max(-mv.z, 1.0)) * (1.0 + 0.28 * activeBoost);

          float env = smoothstep(0.0, 0.14, life) * (1.0 - smoothstep(pType < 0.5 ? 0.48 : 0.62, 1.0, life));
          float alphaBase = pType < 0.5 ? 0.16 : (pType < 1.5 ? 0.44 : 0.72);
          vAlpha = env * smoothstep(0.06, 0.32, surge) * (0.35 + 0.65 * baseH) * alphaBase * (1.0 + 0.55 * activeBoost);
          vWarm = smoothstep(0.56, 0.94, baseH);
          vType = pType;
          vAng = (aSeed.x - 0.5) * 1.15 - (life - 0.35) * 1.2;
          vGlow = activeBoost;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uFade;
        varying float vAlpha;
        varying float vWarm;
        varying float vType;
        varying float vAng;
        varying float vGlow;
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          float a = 0.0;
          if (vType < 0.5) {
            // Soft feathered sea-mist plume (zero hard dot edge!)
            float r2 = dot(q, q);
            if (r2 > 0.25) discard;
            a = pow(max(1.0 - r2 * 4.0, 1e-4), 2.3);
          } else if (vType < 1.5) {
            // Directional stretched spray streak whipping off the curling lip!
            float ca = cos(vAng), sa = sin(vAng);
            vec2 rq = vec2(q.x * ca - q.y * sa, q.x * sa + q.y * ca);
            vec2 sq = vec2(rq.x * 1.15, rq.y * 3.8);
            float r2 = dot(sq, sq);
            if (r2 > 0.25) discard;
            a = exp(-r2 * 14.0);
          } else {
            // Crisp sparkling micro-droplet
            float r2 = dot(q, q);
            if (r2 > 0.25) discard;
            a = exp(-r2 * 28.0);
          }
          vec3 col = mix(vec3(0.68, 0.92, 0.98), vec3(0.98, 0.88, 0.64), vWarm * 0.65);
          col = mix(col, vec3(0.45, 0.98, 1.0), vGlow * 0.35);
          gl_FragColor = vec4(col, a * vAlpha * uFade);
        }
      `,
    });
    this.waveSprayPoints = new THREE.Points(spGeo, this.sprayMat);
    this.waveSprayPoints.frustumCulled = false;
    this.waveSprayPoints.renderOrder = 5;
    this.scene.add(this.waveSprayPoints);
  }

  // -------------------------------------------------------------------------
  // 5. Oct 20 Peak — Star-Tide Bioluminescent Plume & Spray Fountain
  // -------------------------------------------------------------------------
  _buildPeakStarFountain(rng) {
    this.fountainGroup = new THREE.Group();
    this.fountainGroup.position.set(this._peakPos.x, 0.1, this._peakPos.z);

    const plumeGeo = new THREE.CylinderGeometry(5.8, 1.0, 20.5, 48, 24, true);
    plumeGeo.translate(0, 10.25, 0);
    this.fountainPlumeMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uFade: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
      vertexShader: /* glsl */`
        uniform float uTime;
        varying vec2 vUvP;
        void main() {
          vUvP = uv;
          vec3 p = position;
          p.x += sin(uv.y * 4.2 - uTime * 1.1) * 0.45 * uv.y;
          p.xz *= 1.0 + 0.18 * sin(uv.y * 6.0 - uTime * 2.1);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uTime;
        uniform float uFade;
        varying vec2 vUvP;
        void main() {
          float y = vUvP.y;
          float streak = 0.52 + 0.48 * sin(vUvP.x * 37.699 + sin(y * 8.0 - uTime * 1.8) * 1.8);
          float rise = smoothstep(0.0, 0.08, y) * pow(max(1.0 - y, 1e-4), 1.45);
          vec3 col = mix(vec3(0.14, 0.72, 0.58), vec3(0.92, 0.70, 0.30), smoothstep(0.08, 0.62, y));
          col = mix(col, vec3(0.96, 0.86, 0.58), smoothstep(0.62, 0.96, y));
          float alpha = rise * (0.28 + 0.72 * streak) * 0.15 * uFade;
          gl_FragColor = vec4(col * 0.92, alpha);
        }
      `,
    });
    const plume = new THREE.Mesh(plumeGeo, this.fountainPlumeMat);
    plume.renderOrder = 4;
    this.fountainGroup.add(plume);

    this.fountainRings = [];
    for (let i = 0; i < 3; i++) {
      const geo = new THREE.RingGeometry(0.84, 1.0, 72);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        color: i === 0 ? 0xd9b162 : 0x2ec4a8,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
      });
      const ring = new THREE.Mesh(geo, mat);
      ring.position.y = 0.08 + i * 0.06;
      ring.renderOrder = 4;
      this.fountainGroup.add(ring);
      this.fountainRings.push({ mesh: ring, mat, offset: i / 3 });
    }

    const COUNT = 860;
    const seeds = new Float32Array(COUNT * 4);
    const dummyPos = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      seeds[i * 4] = rng() * Math.PI * 2;
      seeds[i * 4 + 1] = rng();
      seeds[i * 4 + 2] = 0.65 + rng() * 0.75;
      seeds[i * 4 + 3] = rng();
    }
    const fGeo = new THREE.BufferGeometry();
    fGeo.setAttribute('position', new THREE.BufferAttribute(dummyPos, 3));
    fGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    this.fountainUniforms = { uTime: { value: 0 }, uFade: { value: 1 } };
    const fMat = new THREE.ShaderMaterial({
      uniforms: this.fountainUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      vertexShader: /* glsl */`
        attribute vec4 aSeed;
        uniform float uTime;
        varying float vLife;
        varying float vMix;
        void main() {
          float life = fract(aSeed.y + uTime * (0.24 + 0.14 * aSeed.z));
          float ang = aSeed.x + uTime * 0.12;
          float speed = 15.8 * aSeed.z;
          float rOut = (1.1 + 7.2 * aSeed.w) * pow(max(life, 1e-4), 0.76);
          float y = max(-0.2, speed * life - 0.5 * 14.5 * life * life);
          vec3 p = vec3(cos(ang) * rOut, y, sin(ang) * rOut);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = (2.2 + 3.2 * (1.0 - life * 0.5)) * (85.0 / max(-mv.z, 1.0));
          vLife = life;
          vMix = aSeed.w;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uFade;
        varying float vLife;
        varying float vMix;
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          float r2 = dot(q, q);
          if (r2 > 0.25) discard;
          float core = exp(-r2 * 18.0);
          vec3 col = mix(vec3(0.92, 0.74, 0.34), vec3(0.18, 0.82, 0.66), vMix * 0.58 + vLife * 0.32);
          float alpha = smoothstep(0.0, 0.10, vLife) * (1.0 - smoothstep(0.68, 1.0, vLife));
          gl_FragColor = vec4(col * 0.95, core * alpha * 0.38 * uFade);
        }
      `,
    });
    const fPoints = new THREE.Points(fGeo, fMat);
    fPoints.renderOrder = 5;
    fPoints.frustumCulled = false;
    this.fountainGroup.add(fPoints);

    this.scene.add(this.fountainGroup);
  }

  // -------------------------------------------------------------------------
  // 6. Seamless Welded Humpback Whale Assembly
  //    All pivots sit at (0,0,0) identity; body, fluke, pectorals, and dorsal
  //    ALL evaluate identical whaleWaveAt(q_attach, uSwimPhase) & tangent pitch!
  // -------------------------------------------------------------------------
  _buildWhale() {
    this.whaleGroup = new THREE.Group();
    this.whaleGroup.name = 'HumpbackWhaleV5';

    const monthArr = new Array(12).fill(0);
    for (let i = 0; i < 12; i++) monthArr[i] = this.monthHeights[i] || 0;

    this.whaleUniforms = {
      uTime: { value: 0 },
      uSwimPhase: { value: 0 },
      uSwimAmp: { value: 0.56 },
      uArch: { value: 0 },
      uFlapAmp: { value: 0.42 },
      uTwistAmp: { value: 0.06 },
      uFinFlap: { value: 0.16 },
      uFinTwist: { value: 0.035 },
      uFinPhase: { value: 0 },
      uMonths: { value: monthArr },
      uGlow: { value: 1.0 },
      uBioBoost: { value: 0.2 },
      uWet: { value: 0.9 },
      uUnder: { value: 0.0 },
      uAir: { value: 1.0 },
      uKeyDir: { value: new THREE.Vector3(-0.30, 0.44, -0.84).normalize() },
      uFillDir: { value: new THREE.Vector3(0.70, 0.30, 0.62).normalize() },
      uFogCol: { value: new THREE.Color(0x051226) },
    };

    // Body mesh (watertight caps at snout & peduncle tip)
    const bodyMesh = new THREE.Mesh(buildWhaleBodyGeometry(), makeWhaleSkinMaterial(0, this.whaleUniforms));
    bodyMesh.renderOrder = 6;
    this.whaleGroup.add(bodyMesh);

    // Dorsal fin — welded rigidly to W_DORSAL_Q (0.665) in shader
    const dorsalBaseY = whaleSection(W_DORSAL_Q).top - 0.12;
    const dorsalMesh = new THREE.Mesh(
      buildWhaleDorsalGeometry(),
      makeWhaleSkinMaterial(3, this.whaleUniforms, { uDorsalBaseY: { value: dorsalBaseY } })
    );
    dorsalMesh.renderOrder = 6;
    this.whaleGroup.add(dorsalMesh);

    // Tail fluke — welded rigidly to W_FLUKE_Q (0.985) with +0.80m root tongue inside peduncle
    const flukeMesh = new THREE.Mesh(buildWhaleFlukeGeometry(), makeWhaleSkinMaterial(1, this.whaleUniforms));
    flukeMesh.renderOrder = 6;
    this.whaleGroup.add(flukeMesh);

    // Left & Right Pectoral fins — welded rigidly to W_FIN_Q (0.3097) with 0.42m ribcage overlap
    this._finLRot = new THREE.Vector3(0, -0.18, 0);
    this._finRRot = new THREE.Vector3(0, 0.18, 0);
    const finL = new THREE.Mesh(
      buildWhalePectoralGeometry(1),
      makeWhaleSkinMaterial(2, this.whaleUniforms, {
        uFinSide: { value: 1.0 },
        uFinRot: { value: this._finLRot },
      })
    );
    finL.renderOrder = 6;
    this.whaleGroup.add(finL);

    const finR = new THREE.Mesh(
      buildWhalePectoralGeometry(-1),
      makeWhaleSkinMaterial(2, this.whaleUniforms, {
        uFinSide: { value: -1.0 },
        uFinRot: { value: this._finRRot },
      })
    );
    finR.renderOrder = 6;
    this.whaleGroup.add(finR);

    this.scene.add(this.whaleGroup);
  }

  // -------------------------------------------------------------------------
  // 7. Delicate Pearl Spray, Directional Droplet Arcs & Soft Lunar Mist Spouts
  // -------------------------------------------------------------------------
  _buildSplashAndSpoutParticles(rng) {
    const COUNT = 1800;
    const seeds = new Float32Array(COUNT * 4);
    const kinds = new Float32Array(COUNT);
    const pos = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      seeds[i * 4] = rng();
      seeds[i * 4 + 1] = rng();
      seeds[i * 4 + 2] = rng();
      seeds[i * 4 + 3] = rng();
      if (i < 650) kinds[i] = 0;
      else if (i < 1350) kinds[i] = 1;
      else if (i < 1600) kinds[i] = 2;
      else kinds[i] = 3;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    geo.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));

    this.splashUniforms = {
      uTime: { value: 0 },
      uExitT: { value: 6.9 },
      uEntryT: { value: 11.9 },
      uSpoutTA: { value: 17.5 },
      uSpoutTB: { value: 19.3 },
      uExitPos: { value: new THREE.Vector3(-4, 0.2, -9) },
      uEntryPos: { value: new THREE.Vector3(24, 0.2, -4) },
      uSpoutPosA: { value: new THREE.Vector3(22, 0.4, -3) },
      uSpoutPosB: { value: new THREE.Vector3(24, 0.4, -2) },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.splashUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      vertexShader: /* glsl */`
        attribute vec4 aSeed;
        attribute float aKind;
        uniform float uTime;
        uniform float uExitT;
        uniform float uEntryT;
        uniform float uSpoutTA;
        uniform float uSpoutTB;
        uniform vec3 uExitPos;
        uniform vec3 uEntryPos;
        uniform vec3 uSpoutPosA;
        uniform vec3 uSpoutPosB;
        varying float vAlpha;
        varying float vMist;
        void main() {
          vec3 p = vec3(0.0, -50.0, 0.0);
          float alpha = 0.0;
          float mist = 0.0;
          float sz = 0.0;

          if (aKind < 1.5) {
            bool isExit = aKind < 0.5;
            float t0 = isExit ? uExitT : uEntryT;
            vec3 org = isExit ? uExitPos : uEntryPos;
            float age = uTime - t0 - aSeed.z * 0.26;
            float dur = isExit ? 2.4 : 2.6;
            if (age > 0.0 && age < dur) {
              float u = age / dur;
              float ang = aSeed.x * 6.2831853;
              float spdH = (isExit ? 3.8 : 5.4) + aSeed.y * (isExit ? 6.0 : 8.8);
              float spdV = (isExit ? 8.2 : 10.2) + aSeed.y * (isExit ? 7.2 : 9.4);
              p = org + vec3(cos(ang) * spdH * age, spdV * age - 4.9 * age * age, sin(ang) * spdH * age);
              if (p.y > -0.25) {
                alpha = smoothstep(0.0, 0.08, u) * pow(max(1.0 - u, 1e-4), 1.35) * 0.80;
                sz = (2.6 + 5.2 * aSeed.w) * (0.75 + 0.6 * u);
                mist = smoothstep(0.45, 0.95, aSeed.w);
              }
            }
          } else {
            bool isA = aKind < 2.5;
            float t0 = isA ? uSpoutTA : uSpoutTB;
            vec3 org = isA ? uSpoutPosA : uSpoutPosB;
            float age = uTime - t0 - aSeed.z * 0.22;
            float dur = 1.8;
            if (age > 0.0 && age < dur) {
              float u = age / dur;
              float ang = aSeed.x * 6.2831853;
              float cone = (0.35 + aSeed.w * 2.2) * pow(max(u, 1e-4), 0.7);
              p = org + vec3(cos(ang) * cone, (4.8 + aSeed.y * 3.6) * age - 1.6 * age * age, sin(ang) * cone);
              alpha = smoothstep(0.0, 0.14, u) * pow(max(1.0 - u, 1e-4), 1.2) * 0.40;
              sz = (6.0 + 11.0 * aSeed.w) * (0.6 + 0.9 * u);
              mist = 1.0;
            }
          }

          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = sz * (88.0 / max(-mv.z, 1.0));
          vAlpha = alpha;
          vMist = mist;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */`
        varying float vAlpha;
        varying float vMist;
        void main() {
          if (vAlpha <= 0.005) discard;
          vec2 q = gl_PointCoord - 0.5;
          float r2 = dot(q, q);
          if (r2 > 0.25) discard;
          float fall = vMist > 0.5 ? exp(-r2 * 10.0) * 0.62 : exp(-r2 * 22.0);
          vec3 col = mix(vec3(0.84, 0.96, 1.0), vec3(0.45, 0.94, 0.98), vMist * 0.35);
          gl_FragColor = vec4(col, fall * vAlpha);
        }
      `,
    });

    this.splashPoints = new THREE.Points(geo, mat);
    this.splashPoints.frustumCulled = false;
    this.splashPoints.renderOrder = 7;
    this.scene.add(this.splashPoints);

    // Subtle rising bubbles under whale dive into MC3 mirror
    const BCOUNT = 160;
    const bPos = new Float32Array(BCOUNT * 3);
    const bSeeds = new Float32Array(BCOUNT * 4);
    for (let i = 0; i < BCOUNT; i++) {
      bSeeds[i * 4] = rng() * Math.PI * 2;
      bSeeds[i * 4 + 1] = 0.6 + rng() * 3.8;
      bSeeds[i * 4 + 2] = rng();
      bSeeds[i * 4 + 3] = rng();
    }
    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
    bGeo.setAttribute('aSeed', new THREE.BufferAttribute(bSeeds, 4));
    this.bubbleU = {
      uTime: { value: 0 },
      uOrigin: { value: new THREE.Vector3(24.72, 0, -0.95) },
      uAmt: { value: 0 },
    };
    const bMat = new THREE.ShaderMaterial({
      uniforms: this.bubbleU,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      vertexShader: /* glsl */`
        attribute vec4 aSeed;
        uniform float uTime;
        uniform vec3 uOrigin;
        uniform float uAmt;
        varying float vA;
        void main() {
          float life = fract(aSeed.z + uTime * (0.35 + 0.25 * aSeed.w));
          float ang = aSeed.x + uTime * 0.4;
          vec3 p = uOrigin + vec3(cos(ang) * aSeed.y * (0.5 + 0.5 * life), -0.15 - (1.0 - life) * 2.5, sin(ang) * aSeed.y * (0.5 + 0.5 * life));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = (2.8 + 3.8 * aSeed.w) * (76.0 / max(-mv.z, 1.0));
          vA = uAmt * sin(life * 3.14159) * 0.55;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */`
        varying float vA;
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          float r2 = dot(q, q);
          if (r2 > 0.25) discard;
          gl_FragColor = vec4(0.68, 0.96, 1.0, exp(-r2 * 18.0) * vA);
        }
      `,
    });
    this.bubbles = new THREE.Points(bGeo, bMat);
    this.bubbles.frustumCulled = false;
    this.bubbles.renderOrder = 5;
    this.scene.add(this.bubbles);
  }

  // -------------------------------------------------------------------------
  // 7B. Whale Airborne Shedding & Fluke Tail-Whip Water Spray (100% deterministic!)
  //     Computes exact world-space fluke tips, trailing edge, pectoral tips & belly
  //     using the EXACT same whaleWaveAt / rot2Z math as WHALE_VERT_FLUKE/FIN.
  // -------------------------------------------------------------------------
  _whaleWaveAtJS(q, ph, swimAmp, arch) {
    const env = smoothstep(0.14, 0.98, q);
    const tw = Math.pow(Math.max(env, 1e-4), 1.68) * Math.sin(Math.PI * 2 * 1.05 * q - ph);
    const hd = -0.07 * Math.sin(ph) * (1.0 - smoothstep(0.0, 0.34, q));
    const ar = arch * Math.pow(Math.max(q - 0.22, 1e-4), 1.38);
    return swimAmp * (tw + hd) + ar;
  }

  _whaleSlopeAtJS(q, ph, swimAmp, arch) {
    const d = 0.012;
    const q1 = Math.min(q + d, 1.0);
    const q0 = Math.max(q - d, 0.0);
    return -(this._whaleWaveAtJS(q1, ph, swimAmp, arch) - this._whaleWaveAtJS(q0, ph, swimAmp, arch)) / (Math.max(q1 - q0, 1e-4) * W_BODY_LEN);
  }

  _buildWhaleAirSpray(rng) {
    const COUNT = 1500;
    this._waCount = COUNT;
    this._waPos = new Float32Array(COUNT * 3);
    this._waSize = new Float32Array(COUNT);
    this._waAlpha = new Float32Array(COUNT);
    this._waType = new Float32Array(COUNT); // 0 mist / 1 streak / 2 droplet
    this._waAng = new Float32Array(COUNT);
    this._waSeeds = new Float32Array(COUNT * 4);
    for (let i = 0; i < COUNT; i++) {
      this._waSeeds[i * 4] = rng();       // spawn phase offset
      this._waSeeds[i * 4 + 1] = rng();   // anchor selector / spread
      this._waSeeds[i * 4 + 2] = rng();   // speed / lift variance
      this._waSeeds[i * 4 + 3] = rng();   // particle type & size seed
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this._waPos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(this._waSize, 1));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this._waAlpha, 1));
    g.setAttribute('aType', new THREE.BufferAttribute(this._waType, 1));
    g.setAttribute('aAng', new THREE.BufferAttribute(this._waAng, 1));

    this.whaleAirSprayMat = new THREE.ShaderMaterial({
      uniforms: { uFade: { value: 1.0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      fog: false,
      vertexShader: /* glsl */`
        attribute float aSize;
        attribute float aAlpha;
        attribute float aType;
        attribute float aAng;
        varying float vAlpha;
        varying float vType;
        varying float vAng;
        void main() {
          vAlpha = aAlpha;
          vType = aType;
          vAng = aAng;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (92.0 / max(-mv.z, 1.0));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uFade;
        varying float vAlpha;
        varying float vType;
        varying float vAng;
        void main() {
          if (vAlpha <= 0.008) discard;
          vec2 q = gl_PointCoord - 0.5;
          float a = 0.0;
          if (vType < 0.5) {
            // Soft gossamer water mist shed from body & fluke wake
            float r2 = dot(q, q);
            if (r2 > 0.25) discard;
            a = pow(max(1.0 - r2 * 4.0, 1e-4), 2.2);
          } else if (vType < 1.5) {
            // Stretched slingshot water filament whipping off the fluke tip!
            float ca = cos(vAng), sa = sin(vAng);
            vec2 rq = vec2(q.x * ca - q.y * sa, q.x * sa + q.y * ca);
            vec2 sq = vec2(rq.x * 1.1, rq.y * 4.2);
            float r2 = dot(sq, sq);
            if (r2 > 0.25) discard;
            a = exp(-r2 * 13.0);
          } else {
            // Crisp moonlit crystal droplet
            float r2 = dot(q, q);
            if (r2 > 0.25) discard;
            a = exp(-r2 * 26.0);
          }
          vec3 col = mix(vec3(0.76, 0.94, 1.0), vec3(0.46, 0.92, 0.98), step(0.5, vType) * 0.22);
          gl_FragColor = vec4(col, a * vAlpha * uFade);
        }
      `,
    });

    this.whaleAirSprayPoints = new THREE.Points(g, this.whaleAirSprayMat);
    this.whaleAirSprayPoints.frustumCulled = false;
    this.whaleAirSprayPoints.renderOrder = 7;
    this.scene.add(this.whaleAirSprayPoints);

    // Pre-allocated scratch matrices & vectors (zero per-frame GC!)
    this._waMat = new THREE.Matrix4();
    this._waEul = new THREE.Euler(0, 0, 0, 'YXZ');
    this._waQuat = new THREE.Quaternion();
    this._waScl = new THREE.Vector3(1, 1, 1);
    this._waP0 = new THREE.Vector3();
    this._waP1 = new THREE.Vector3();
    this._waPosTmp = new THREE.Vector3();
    this._waVelTmp = new THREE.Vector3();
    this._waLocal = new THREE.Vector3();
  }

  // Evaluate exact world position of one whale anchor at arbitrary time t (deterministic for seeking!)
  _whaleAnchorWorldAt(t, kind, param, outVec) {
    const pose = this._whalePoseAt(t, this._waPosTmp);
    const scale = lerp(1.0, 1.24, pose.breachFrac);
    this._waEul.set(pose.bank, pose.yaw, pose.pitch, 'YXZ');
    this._waQuat.setFromEuler(this._waEul);
    this._waScl.setScalar(scale);
    this._waMat.compose(this._waPosTmp, this._waQuat, this._waScl);

    const airAmt = smoothstep(-0.6, 1.4, this._waPosTmp.y);
    const slowPhase = t * (t >= this._breachT0 && t <= this._breachT1 ? 0.52 + 0.48 * pose.speedScale : 1.0);
    const ph = slowPhase * 3.1;
    const swimAmp = lerp(0.56, 0.45, airAmt);
    const arch = lerp(0.0, -0.24, pose.breachFrac);
    const flapAmp = lerp(0.42, 0.64, airAmt);

    if (kind === 0) {
      // Fluke trailing edge / tips (param = s in [-1, 1])
      const sn = param;
      const s = Math.abs(sn);
      const ch = 0.92;
      const z = sn * W_FLUKE_SPAN;
      const rt = s / 0.115;
      const rootTongue = 0.44 * Math.exp(-(rt * rt));
      const xLead = 0.36 + rootTongue - 2.08 * Math.pow(Math.max(s, 1e-4), 1.06);
      const chord = 1.88 * Math.pow(Math.max(1e-4, 1 - Math.pow(Math.max(s, 1e-4), 2.2)), 0.55) + 0.05;
      const nt = s / 0.10;
      const notch = 0.50 * Math.exp(-(nt * nt));
      const xTrail = xLead - chord + notch;
      let x = lerp(xLead, xTrail, ch);
      let y = 0.17 * s * s;
      const tipFlex = (s * s * 0.52 + ch * ch * 0.48) * smoothstep(0.08, 0.42, s + ch * 0.8);
      y += flapAmp * 0.48 * tipFlex * Math.sin(ph - 1.45 + s * 0.45 - ch * 0.72);
      const tw = 0.06 * sn * (smoothstep(0.08, 0.36, s) * 0.62 + smoothstep(0.26, 0.88, ch) * 0.38) * 0.65;
      const cTw = Math.cos(tw), sTw = Math.sin(tw);
      const x1 = x * cTw - y * sTw;
      const y1 = x * sTw + y * cTw;
      const yPivot = this._whaleWaveAtJS(W_FLUKE_Q, ph, swimAmp, arch);
      const pitchAng = Math.atan(this._whaleSlopeAtJS(W_FLUKE_Q, ph, swimAmp, arch));
      const cP = Math.cos(pitchAng), sP = Math.sin(pitchAng);
      const x2 = x1 * cP - y1 * sP + W_FLUKE_X;
      const y2 = x1 * sP + y1 * cP + yPivot;
      this._waLocal.set(x2, y2, z);
    } else if (kind === 1) {
      // Pectoral fin tip / outer trailing edge (param = signed side * u in [-1, 1])
      const side = param >= 0 ? 1 : -1;
      const u = clamp(Math.abs(param), 0.35, 1.0);
      const ch = 0.85;
      const z = side * u * W_FIN_LEN;
      const xLead = 0.34 - 0.98 * Math.pow(Math.max(u, 1e-4), 1.22);
      const chord = 1.15 * Math.pow(Math.max(1e-4, 1 - Math.pow(Math.max(u, 1e-4), 2.55)), 0.52) + 0.04;
      let x = lerp(xLead, xLead - chord, ch);
      let y = -0.10 * u * u + 0.16 * (u * u) * Math.sin(ph * 0.82 - u * 1.8 + ch * 0.35);
      const yFin = this._whaleWaveAtJS(W_FIN_Q, ph, swimAmp, arch);
      const pitchFin = Math.atan(this._whaleSlopeAtJS(W_FIN_Q, ph, swimAmp, arch));
      const cP = Math.cos(pitchFin), sP = Math.sin(pitchFin);
      this._waLocal.set(x * cP - y * sP + W_FIN_X, x * sP + y * cP - 0.76 + yFin, z + side * 0.90);
    } else {
      // Belly drip curtain along body underside (param = q in [0.18, 0.86])
      const q = param;
      const bx = WX_HEAD - W_BODY_LEN * q;
      const by = -0.95 * (1 - 0.45 * Math.pow(Math.max(0, q - 0.2), 1.5)) + this._whaleWaveAtJS(q, ph, swimAmp, arch);
      this._waLocal.set(bx, by, 0);
    }
    return outVec.copy(this._waLocal).applyMatrix4(this._waMat);
  }

  // -------------------------------------------------------------------------
  // 8. 3D Sculpted Hero Numerals (Dynamic streakDays & single peakDayTotal!)
  // -------------------------------------------------------------------------
  _buildHeroNumerals(envMap) {
    const streakText = String(this.facts.streakDays ?? 127);
    this.heroStreak = createHeroNumeral(streakText, {
      size: 4.3,
      depth: 0.26,
      bevel: 0.026,
      faceColor: 0xeefff9,
      sideColor: 0x2ce8b8,
      edgeColor: 0xffe49c,
      emissiveColor: 0x2cf2c9,
      emissiveIntensity: 0.26,
      dustCount: 120,
      seed: 1272,
      envMap,
    });
    this.heroStreak.group.position.set(-2.5, 6.8, -11.5);
    this.scene.add(this.heroStreak.group);

    this.heroPeak = createHeroNumeral(formatHeroVal(this.facts.peakDayTotal, this.lang), {
      size: 4.55,
      depth: 0.28,
      bevel: 0.028,
      faceColor: 0xfff6e0,
      sideColor: 0xe6a84c,
      edgeColor: 0xffe8a8,
      emissiveColor: 0xffbe5c,
      emissiveIntensity: 0.28,
      dustCount: 160,
      seed: 5203,
      envMap,
      cjkScale: 0.80,
    });
    this.heroPeak.group.position.set(13.5, 13.8, -14.0);
    this.scene.add(this.heroPeak.group);
  }

  // Dedicated gold-cyan sea-mist shatter dust burst synced with 5.20亿 shattering at t = 10.75s
  _buildShatterMistParticles(rng) {
    const COUNT = 720;
    const pos = new Float32Array(COUNT * 3);
    const vel = new Float32Array(COUNT * 3);
    const seed = new Float32Array(COUNT * 4);
    for (let i = 0; i < COUNT; i++) {
      // Spawn across the silhouette box of 5.20亿
      pos[i * 3] = (rng() - 0.5) * 11.5;
      pos[i * 3 + 1] = (rng() - 0.5) * 4.2;
      pos[i * 3 + 2] = (rng() - 0.5) * 1.6;
      const theta = rng() * Math.PI * 2;
      const spd = 2.4 + rng() * 6.8;
      vel[i * 3] = Math.cos(theta) * spd + 1.8;
      vel[i * 3 + 1] = (rng() - 0.28) * 5.6 + 1.6;
      vel[i * 3 + 2] = Math.sin(theta) * spd * 0.65 + 0.9;
      seed[i * 4] = rng();
      seed[i * 4 + 1] = rng();
      seed[i * 4 + 2] = rng();
      seed[i * 4 + 3] = rng();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aVel', new THREE.BufferAttribute(vel, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    this.shatterMistU = {
      uTime: { value: 0 },
      uBurstT: { value: 14.55 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.shatterMistU,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      vertexShader: /* glsl */`
        attribute vec3 aVel;
        attribute vec4 aSeed;
        uniform float uTime;
        uniform float uBurstT;
        varying float vAlpha;
        varying float vHue;
        void main() {
          float age = uTime - uBurstT - aSeed.x * 0.24;
          vec3 p = position;
          float alpha = 0.0;
          if (age > 0.0 && age < 2.65) {
            float u = age / 2.65;
            p += aVel * age + vec3(0.45 * sin(age * 3.1 + aSeed.y * 6.28), -2.45 * age * age, 0.35 * cos(age * 2.4 + aSeed.z * 6.28));
            alpha = smoothstep(0.0, 0.08, u) * pow(max(1.0 - u, 1e-4), 1.35) * (0.55 + 0.45 * aSeed.w);
          }
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = (2.8 + 7.2 * aSeed.w) * (88.0 / max(-mv.z, 1.0));
          vAlpha = alpha;
          vHue = aSeed.z;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */`
        varying float vAlpha;
        varying float vHue;
        void main() {
          if (vAlpha <= 0.005) discard;
          vec2 q = gl_PointCoord - 0.5;
          float r2 = dot(q, q);
          if (r2 > 0.25) discard;
          float fall = vHue > 0.55 ? exp(-r2 * 11.0) * 0.72 : exp(-r2 * 22.0);
          vec3 col = mix(vec3(1.0, 0.84, 0.42), vec3(0.32, 0.94, 0.98), smoothstep(0.45, 0.92, vHue));
          gl_FragColor = vec4(col * 1.25, fall * vAlpha);
        }
      `,
    });
    this.shatterMistPoints = new THREE.Points(geo, mat);
    this.shatterMistPoints.position.copy(this.heroPeak.group.position);
    this.shatterMistPoints.frustumCulled = false;
    this.shatterMistPoints.renderOrder = 8;
    this.scene.add(this.shatterMistPoints);
  }

  // -------------------------------------------------------------------------
  // 9. True Surfing Pelican (surfboard vehicle, wing balance, live wave-face riding, spray wake!)
  // -------------------------------------------------------------------------
  _buildPelican(envMap, rng) {
    this.pelican = createPelicanRig({ stage: 'lowpoly', envMap, vehicle: 'surfboard' });
    this.pelican.setVehicle?.('surfboard');
    this.pelican.group.scale.setScalar(1.85);
    this.scene.add(this.pelican.group);

    const rim = new THREE.PointLight(0x7ef9ff, 2.2, 18, 2);
    rim.position.set(0, 1.9, 2.4);
    this.pelican.group.add(rim);
    this.pelicanLight = rim;

    this.pelican.setBlend({ lowpoly: 0.65, pbr: 0.35, quantum: 0 });

    // Precompute heavily Gaussian-smoothed macro swell height LUT so surfboard glides like silk over jagged daily spikes!
    const rawLut = this._waveHLut;
    const nLut = rawLut.length;
    const smoothLut = new Float32Array(nLut);
    const sigma = 16.0;
    const rad = 40;
    for (let i = 0; i < nLut; i++) {
      let sum = 0;
      let wSum = 0;
      for (let k = -rad; k <= rad; k++) {
        const j = clamp(i + k, 0, nLut - 1);
        const w = Math.exp(-(k * k) / (2 * sigma * sigma));
        // Ignore zero-mask holes slightly less sharply so waves flow continuously across gaps
        sum += rawLut[j] * w;
        wSum += w;
      }
      smoothLut[i] = wSum > 0 ? sum / wSum : 0;
    }
    this._surfSmoothHLut = smoothLut;

    // Reusable scratch math for 5-beat skateboard-surf trajectory & dynamic cameras (zero per-frame GC)
    this._surfP0 = new THREE.Vector3();
    this._surfP1 = new THREE.Vector3();
    this._surfN0 = new THREE.Vector3();
    this._surfN1 = new THREE.Vector3();
    this._surfTgtPos = new THREE.Vector3();
    this._surfCamPos = new THREE.Vector3();
    this._surfCamLook = new THREE.Vector3();
    this._surfShotP = new THREE.Vector3();
    this._surfShotL = new THREE.Vector3();
    this._surfQuatWave = new THREE.Quaternion();
    this._surfQuatAir = new THREE.Quaternion();
    this._surfQuatTrick = new THREE.Quaternion();
    this._surfEul = new THREE.Euler(0, 0, 0, 'YXZ');
    // Re-choreographed timing aligned to progressive monthly wave surge + clean flight over July mirror bay!
    this._surfLaunchT = 5.35;
    this._surfLandT = 7.15;
    this._surfLipPos = new THREE.Vector3();
    this._surfLandPos = new THREE.Vector3();
    this._surfLandReady = false;
    this._surfLandingSeed = null;

    // Multi-role realistic sea-spray wake (620 particles): wispy mist, directional streaks & fine droplets
    // Uses NormalBlending (NO harsh overexposed white light-ball blowout!)
    const WAKE_COUNT = 620;
    this._wakeCount = WAKE_COUNT;
    this._wakePos = new Float32Array(WAKE_COUNT * 3);
    this._wakeSeeds = new Float32Array(WAKE_COUNT * 4);
    this._wakeSizes = new Float32Array(WAKE_COUNT);
    this._wakeAlphas = new Float32Array(WAKE_COUNT);
    this._wakeHues = new Float32Array(WAKE_COUNT);
    this._wakeTypes = new Float32Array(WAKE_COUNT);
    this._wakeAngs = new Float32Array(WAKE_COUNT);
    for (let i = 0; i < WAKE_COUNT; i++) {
      this._wakeSeeds[i * 4] = i / WAKE_COUNT; // age fraction offset
      this._wakeSeeds[i * 4 + 1] = rng() - 0.5;
      this._wakeSeeds[i * 4 + 2] = rng();
      this._wakeSeeds[i * 4 + 3] = rng();
      const rt = rng();
      this._wakeTypes[i] = rt < 0.28 ? 0.0 : (rt < 0.66 ? 1.0 : 2.0);
    }
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.BufferAttribute(this._wakePos, 3));
    wGeo.setAttribute('aSize', new THREE.BufferAttribute(this._wakeSizes, 1));
    wGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this._wakeAlphas, 1));
    wGeo.setAttribute('aHue', new THREE.BufferAttribute(this._wakeHues, 1));
    wGeo.setAttribute('aType', new THREE.BufferAttribute(this._wakeTypes, 1));
    wGeo.setAttribute('aAng', new THREE.BufferAttribute(this._wakeAngs, 1));
    this.surfWakeMat = new THREE.ShaderMaterial({
      uniforms: { uFade: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      fog: false,
      vertexShader: /* glsl */`
        attribute float aSize;
        attribute float aAlpha;
        attribute float aHue;
        attribute float aType;
        attribute float aAng;
        varying float vAlpha;
        varying float vHue;
        varying float vType;
        varying float vAng;
        void main() {
          vAlpha = aAlpha;
          vHue = aHue;
          vType = aType;
          vAng = aAng;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (90.0 / max(-mv.z, 1.0));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uFade;
        varying float vAlpha;
        varying float vHue;
        varying float vType;
        varying float vAng;
        void main() {
          if (vAlpha <= 0.01) discard;
          vec2 q = gl_PointCoord - 0.5;
          float a = 0.0;
          if (vType < 0.5) {
            float r2 = dot(q, q);
            if (r2 > 0.25) discard;
            a = pow(max(1.0 - r2 * 4.0, 1e-4), 2.4);
          } else if (vType < 1.5) {
            float ca = cos(vAng), sa = sin(vAng);
            vec2 rq = vec2(q.x * ca - q.y * sa, q.x * sa + q.y * ca);
            vec2 sq = vec2(rq.x * 1.15, rq.y * 3.8);
            float r2 = dot(sq, sq);
            if (r2 > 0.25) discard;
            a = exp(-r2 * 14.0);
          } else {
            float r2 = dot(q, q);
            if (r2 > 0.25) discard;
            a = exp(-r2 * 26.0);
          }
          vec3 col = mix(vec3(0.84, 0.96, 1.0), vec3(0.28, 0.88, 0.96), vHue * 0.72);
          gl_FragColor = vec4(col, a * vAlpha * uFade);
        }
      `,
    });
    this.surfWakePoints = new THREE.Points(wGeo, this.surfWakeMat);
    this.surfWakePoints.frustumCulled = false;
    this.surfWakePoints.renderOrder = 7;
    this.scene.add(this.surfWakePoints);
  }

  // Exact JS replica of GLSL waveSurfacePos(u, v) so surfboard hugs the real curving water wall!
  _waveSurfacePosJS(u, v, t, out) {
    const TEX_W = this._waveHLut.length;
    const fu = clamp(u, 0, 1) * (TEX_W - 1);
    const i0 = Math.floor(fu);
    const i1 = Math.min(TEX_W - 1, i0 + 1);
    const frac = fu - i0;
    const baseH = lerp(this._waveHLut[i0], this._waveHLut[i1], frac);
    const mask = lerp(this._waveMLut[i0], this._waveMLut[i1], frac);
    const { surgeFront, surgeAmp, decBoost } = this._waveSurgeParamsAt(t);
    const surge = this._waveSurgeFactorJS(u, surgeFront, surgeAmp, decBoost);
    const rollOsc = 1.0 + 0.10 * Math.sin(u * 38.0 - t * 2.15) + 0.055 * Math.cos(u * 67.0 + t * 1.6);
    const microSwell = 0.032 * Math.sin(u * 92.0 - t * 2.9 + v * 4.2) * mask;
    const hNorm = Math.max(0.0, baseH * surge * rollOsc + microSwell * surge);
    const H = mask < 0.02 ? -0.95 : hNorm * WAVE_MAX_H * mask;
    const halfW = 10.6 + 5.8 * clamp(hNorm, 0.0, 1.0);
    const dCrest = v - 0.50;
    const arch = Math.exp(-(dCrest * dCrest) / lerp(0.072, 0.052, smoothstep(0.25, 0.85, hNorm)));
    const frontSkirt = smoothstep(0.76, 1.0, v);
    const rearSkirt = 1.0 - smoothstep(0.0, 0.24, v);
    const skirtSink = -0.95 * Math.max(frontSkirt, rearSkirt);
    const rLocal = (0.50 - v) * 2.0 * halfW;
    const curlEnv = Math.exp(-(((v - 0.54) / 0.145) * ((v - 0.54) / 0.145)));
    const lipWave = 0.85 + 0.15 * Math.sin(u * 48.0 - t * 2.6);
    const curlPush = -curlEnv * (0.9 + 2.75 * hNorm) * mask * lipWave;
    const faceScoop = -Math.exp(-(((v - 0.69) / 0.11) * ((v - 0.69) / 0.11))) * 0.95 * hNorm * mask;
    const y = mask < 0.02 ? -0.95 : (H * Math.pow(Math.max(arch, 1e-4), 1.08) + skirtSink - 0.22 * (1.0 - mask));
    const th = -ARC_SPAN + 2.0 * ARC_SPAN * u;
    const r = ARC_R + rLocal + curlPush - faceScoop * 0.35;
    out.set(r * Math.sin(th), y, ARC_CZ - r * Math.cos(th));
    return { hNorm, mask, crestY: Math.max(0, H) };
  }

  // Silky-smooth macro swell rider sampler: completely decoupled from jagged daily bar spikes & microSwell noise!
  // Uses Gaussian-smoothed _surfSmoothHLut + clean arc geometry so surfboard NEVER teleports or rocks wildly.
  _sampleWaveRiderAt(u, vFace, t, outPos, outNrm = null) {
    const lut = this._surfSmoothHLut || this._waveHLut;
    const N = lut.length;
    const fu = clamp(u, 0, 1) * (N - 1);
    const i0 = Math.floor(fu);
    const i1 = Math.min(N - 1, i0 + 1);
    const hSmooth = lerp(lut[i0], lut[i1], fu - i0);
    const calmExit = smoothstep(14.8, 16.1, t);
    const { surgeFront, surgeAmp, decBoost } = this._waveSurgeParamsAt(t);
    const surge = this._waveSurgeFactorJS(u, surgeFront, surgeAmp, decBoost);
    // Gentle rolling macro swell (low frequency only — zero 38/67/92 Hz ripple jitter!)
    const swell = Math.max(0, hSmooth * surge * (0.94 + 0.06 * Math.sin(u * 8.0 - t * 0.95))) * (1 - calmExit);
    const H = swell * WAVE_MAX_H * 0.62;
    const halfW = 10.6 + 5.8 * clamp(swell, 0.0, 1.0);
    const dCrest = vFace - 0.50;
    const arch = Math.exp(-(dCrest * dCrest) / 0.068);
    // Ride cleanly on the OUTER front water shelf strictly clear of heroWave & subWave walls!
    const baseSeaY = 0.82 + 0.16 * Math.sin(u * 10.0 - t * 1.10);
    const y = Math.max(baseSeaY, baseSeaY + H * arch);

    const rLocal = (0.50 - vFace) * 2.0 * halfW - 6.8;
    const th = -ARC_SPAN + 2.0 * ARC_SPAN * u;
    const r = ARC_R + rLocal;
    outPos.set(r * Math.sin(th), y, ARC_CZ - r * Math.cos(th));

    if (outNrm) outNrm.set(0, 1, 0); // Orientation is driven cleanly by smooth tangent & choreographed roll!
    return { u, hNorm: swell, crestY: y, waveLock: clamp(swell * 1.4, 0, 1) };
  }

  // Exact takeoff (P0 smooth swell crest u=0.49, May-Jun emerald wave!) and landing (P1 Aug-Sep rising face u=0.66)
  // Positioned on the OUTER front slope (vFace=0.74..0.78) so rear purple/red walls NEVER clip or occlude the pelican!
  _ensureSurfJumpAnchors() {
    if (this._surfLandReady) return;
    this._surfLandReady = true;
    this._sampleWaveRiderAt(0.49, 0.78, this._surfLaunchT, this._surfP0, this._surfN0);
    this._sampleWaveRiderAt(0.66, 0.84, this._surfLandT, this._surfP1, this._surfN1);
    this._surfP0.y = Math.max(this._surfP0.y, 2.2);
    this._surfP1.y = Math.max(this._surfP1.y, 2.6);
    this._surfLipPos.copy(this._surfP0);
    this._surfLandPos.copy(this._surfP1);
  }

  // Re-designed 5-beat surfing trajectory riding the progressive monthly wave front (ZERO wave clipping!):
  //   1) 2.05–4.15s: Glide across early Jan–Apr rising glowing cyan swells (u: 0.14 -> 0.36)
  //   2) 4.15–5.35s: Bottom turn -> sweeping lip climb up May–Jun emerald wall (u: 0.36 -> 0.49)
  //   3) 5.35–7.15s: Graceful arched flight OVER the serene July flat mirror bay (u: 0.49 -> 0.66)
  //                  with clean 3/4 side-profile wing spread & stylish tweaked board grab (no messy spin obscuring face!)
  //   4) 7.15–8.55s: Clean stomp landing onto rising Aug–Sep luminous wave face + radial mist crown
  //   5) 8.55–11.20s: Smooth carve exit along rising magenta/gold front face yielding cleanly to breaching whale!
  _pelicanSurfStateAt(t, outPos, outNrm = null) {
    this._ensureSurfJumpAnchors();
    const T_TURN = 4.15;
    const T_LAUNCH = this._surfLaunchT; // 5.35
    const T_LAND = this._surfLandT;     // 7.15
    const T_RECOVER = 8.55;

    if (t >= T_LAUNCH && t <= T_LAND) {
      const dur = T_LAND - T_LAUNCH;
      const s = clamp((t - T_LAUNCH) / dur, 0, 1);
      // Graceful hang-time curve slowing softly near apex above July mirror bay
      const sHang = s + 0.085 * Math.sin(Math.PI * 2 * s);
      const APEX_H = 5.4;
      const x = lerp(this._surfP0.x, this._surfP1.x, s);
      const z = lerp(this._surfP0.z, this._surfP1.z, s) + Math.sin(s * Math.PI) * 3.8; // Arc slightly forward for clean sightline!
      const y = lerp(this._surfP0.y, this._surfP1.y, s) + 4.0 * APEX_H * sHang * (1.0 - sHang);
      outPos.set(x, y, z);

      if (outNrm) {
        outNrm.set(0, 1, 0);
      }
      // Clean heroic tweaked grab — subtle graceful yaw flare (max ~35°) so pelican silhouette & face ALWAYS read cleanly!
      const trickYaw = Math.sin(s * Math.PI) * 0.58;
      const boardPitch = lerp(0.42, -0.26, smoothstep(0.0, 1.0, s)) + Math.sin(s * Math.PI) * 0.10;
      const boardRoll = Math.sin(s * Math.PI) * 0.24;
      const airTuck = smoothstep(0.06, 0.26, s) * (1.0 - smoothstep(0.70, 0.94, s));
      const grab = smoothstep(0.16, 0.34, s) * (1.0 - smoothstep(0.64, 0.84, s));
      return {
        u: lerp(0.49, 0.66, s),
        hNorm: 0.72,
        crestY: Math.max(this._surfP0.y, this._surfP1.y),
        weave: 0,
        waveLock: 0,
        phase: 'air',
        airborne: 1.0,
        airS: s,
        crouch: lerp(0.0, 0.34, smoothstep(0.76, 1.0, s)),
        airTuck,
        grab,
        bank: boardRoll * 0.32,
        trickYaw,
        boardPitch,
        boardRoll,
        landImpact: 0,
      };
    }

    // Water-riding phases (always strictly on the clean outer front slope vFace ∈ [0.72, 0.84])
    let u = 0.18;
    let vFace = 0.80;
    let crouch = 0.22;
    let bank = 0.0;
    let phase = 'approach';
    let landImpact = 0.0;

    if (t < T_TURN) {
      const p = smoothstep(2.05, T_TURN, t);
      u = lerp(0.14, 0.36, clamp((t - 2.05) / (T_TURN - 2.05), 0, 1));
      vFace = lerp(0.83, 0.78, p) + Math.sin(t * 2.1) * 0.018;
      crouch = lerp(0.18, 0.72, p);
      bank = -0.14 * p + Math.sin(t * 2.2) * 0.08;
      phase = 'approach';
    } else if (t < T_LAUNCH) {
      const p = clamp((t - T_TURN) / (T_LAUNCH - T_TURN), 0, 1);
      u = lerp(0.36, 0.49, p);
      const dip = Math.sin(Math.min(1, p / 0.42) * Math.PI) * 0.032 * (1 - p);
      vFace = lerp(0.78, 0.72, p * p * (3 - 2 * p)) + dip;
      crouch = p < 0.38 ? lerp(0.72, 0.96, p / 0.38) : lerp(0.96, 0.0, smoothstep(0.38, 0.95, p));
      bank = lerp(-0.38, 0.40, smoothstep(0.16, 0.86, p));
      phase = 'launch';
    } else if (t < T_RECOVER) {
      const p = clamp((t - T_LAND) / (T_RECOVER - T_LAND), 0, 1);
      u = lerp(0.66, 0.74, p);
      vFace = lerp(0.84, 0.90, p * (2 - p));
      const dtL = t - T_LAND;
      const stomp = dtL < 0.14 ? lerp(0.34, 0.92, dtL / 0.14) : lerp(0.92, 0.22, smoothstep(0.14, 0.92, dtL));
      crouch = stomp;
      bank = lerp(0.30, -0.16, smoothstep(0.0, 0.78, p));
      landImpact = Math.exp(-Math.pow(dtL / 0.30, 2));
      phase = 'land';
    } else {
      const p = clamp((t - T_RECOVER) / (10.5 - T_RECOVER), 0, 1);
      const calmExit = smoothstep(9.2, 10.2, t);
      u = lerp(0.74, 0.88, p);
      vFace = clamp(0.91 - Math.sin(t * 1.9) * 0.025 * (1 - calmExit), 0.87, 0.95);
      crouch = (0.22 + 0.14 * Math.abs(Math.sin(t * 2.0))) * (1 - calmExit);
      bank = clamp(Math.cos(t * 1.9) * 0.22 * (1 - calmExit), -0.28, 0.28);
      phase = 'exit';
    }

    const wRes = this._sampleWaveRiderAt(u, vFace, t, outPos, outNrm);
    if (phase === 'land' && t - T_LAND < 0.05) {
      outPos.y = Math.max(outPos.y, lerp(this._surfP1.y, outPos.y, (t - T_LAND) / 0.05));
    }
    return {
      ...wRes,
      weave: bank,
      phase,
      airborne: 0.0,
      airS: 0,
      crouch,
      airTuck: 0,
      grab: 0,
      bank,
      trickYaw: 0,
      boardPitch: 0,
      boardRoll: 0,
      landImpact,
    };
  }

  // -------------------------------------------------------------------------
  // 10. Finale 3D Anchor Ring (locks onto MC3 screen-exact 150px cyan ripple)
  // -------------------------------------------------------------------------
  _buildFinaleAnchor3D() {
    this.finaleAnchor3DU = {
      uTime: { value: 0 },
      uAlpha: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.finaleAnchor3DU,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
      vertexShader: `varying vec2 vUvF; void main(){ vUvF=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: /* glsl */`
        uniform float uTime;
        uniform float uAlpha;
        varying vec2 vUvF;
        void main() {
          vec2 q = (vUvF - 0.5) * 2.0;
          float r = length(q);
          float d1 = (r - 1.0) / 0.042;
          float d2 = (r - 1.0) / 0.14;
          float ring = exp(-(d1 * d1));
          float halo = exp(-(d2 * d2)) * 0.34;
          vec3 col = mix(vec3(0.32, 0.96, 0.92), vec3(0.92, 1.0, 1.0), ring);
          gl_FragColor = vec4(col, (ring + halo) * uAlpha);
        }
      `,
    });
    const geo = new THREE.PlaneGeometry(2.6, 2.6);
    this.finaleAnchor3D = new THREE.Mesh(geo, mat);
    this.finaleAnchor3D.renderOrder = 10;
    this.finaleAnchor3D.visible = false;
    this.scene.add(this.finaleAnchor3D);
  }

  // -------------------------------------------------------------------------
  // 11. Choreography: Underwater Opening, Streak Surge, Single Peak Breach & Ice-Brake Finale (16.84s)
  // -------------------------------------------------------------------------
  _buildChoreography() {
    // --- Exact deterministic speed-ramp LUT for whale breach t ∈ [8.8, 14.8] ---
    this._breachT0 = 8.8;
    this._breachT1 = 14.8;
    const LUT_N = 128;
    const lut = new Float32Array(LUT_N + 1);
    let acc = 0;
    for (let i = 0; i <= LUT_N; i++) {
      const u = i / LUT_N;
      // Dip down to 0.18x slow-motion right around apex u = 0.50 (local ~11.8-13.2s, global ~62.2-63.6s)
      const spd = heroSpeedRamp(u, { dipAt: 0.50, dipWidth: 0.24, minSpeed: 0.18 });
      if (i > 0) acc += spd;
      lut[i] = acc;
    }
    for (let i = 0; i <= LUT_N; i++) lut[i] /= acc;
    this._breachLut = lut;

    const findTimeForTau = (targetTau) => {
      for (let i = 0; i < LUT_N; i++) {
        if (lut[i + 1] >= targetTau) {
          const frac = (targetTau - lut[i]) / Math.max(1e-6, lut[i + 1] - lut[i]);
          return lerp(this._breachT0, this._breachT1, (i + frac) / LUT_N);
        }
      }
      return this._breachT1;
    };
    const tauCross = 0.5 - Math.sqrt(Math.max(0, 0.25 - 4.5 / (4 * 19.8)));
    this._tExit = findTimeForTau(tauCross);
    this._tEntry = findTimeForTau(1 - tauCross);

    const exitP = this._whaleBreachPos(tauCross, new THREE.Vector3());
    const entryP = this._whaleBreachPos(1 - tauCross, new THREE.Vector3());
    this.splashUniforms.uExitT.value = this._tExit;
    this.splashUniforms.uEntryT.value = this._tEntry;
    this.splashUniforms.uExitPos.value.set(exitP.x, 0.25, exitP.z);
    this.splashUniforms.uEntryPos.value.set(entryP.x, 0.25, entryP.z);

    // Spout anchor points during late calm glide
    this._whaleCalmPos(15.2, this._v1);
    this._whaleCalmPos(15.9, this._v2);
    this.splashUniforms.uSpoutTA.value = 15.2;
    this.splashUniforms.uSpoutTB.value = 15.9;
    this.splashUniforms.uSpoutPosA.value.set(this._v1.x + 5.2, 0.55, this._v1.z);
    this.splashUniforms.uSpoutPosB.value.set(this._v2.x + 5.2, 0.55, this._v2.z);

    // --- Camera Keys (16.84s director cut: 0–2.84s emerge, 2.0–6.4s streak, 9.6–15.8s peak breach, 15.4–16.84s ice-brake) ---
    this.camPosKeys = [
      // 0.0–1.55: UNDERWATER inside sunken gothic colonnade
      [0.0, [0.0, -4.8, 14.5]],
      [0.85, [0.12, -3.9, 5.2]],
      [1.55, [0.0, -2.6, -1.0]],
      // 1.55–2.84: Sweep gracefully UP through Snell's window & ocean surface (y ≈ 0 at t ≈ 1.95s)!
      [1.95, [-0.8, 0.0, 2.2]],
      [2.84, [-2.2, 5.8, 19.5]],
      // 2.84–6.40: Dynamic streakDays (127) hero showcase over surging waves!
      [4.2, [-1.5, 6.2, 18.2]],
      [5.8, [1.8, 6.6, 19.8]],
      [6.8, [-1.2, 5.4, 23.0]],
      // 6.8–9.4: Storm chase gathering energy toward giant wave breach
      [8.6, [-2.6, 4.8, 25.0]],
      // 9.4–15.0: HERO BREACH — Whale leaps over wave wall + single peakDay (date · tokens / calls)!
      [10.2, [2.2, 5.8, 26.2]],
      [11.8, [7.8, 6.6, 26.4]],
      [13.09, [10.6, 6.6, 26.2]],
      [14.4, [15.4, 7.6, 24.4]],
      // 15.0–16.84: Ice-brake vertical obsidian mirror lock directly over (24.72, 0, -0.95)
      [15.4, [21.6, 16.4, 14.8]],
      [16.1, [24.72, 24.8, 2.2]],
      [16.84, [24.72, 27.5, -0.94]],
    ];

    this.camLookKeys = [
      [0.0, [0.0, -3.89, -24.0]],
      [0.85, [0.0, -2.75, -28.0]],
      [1.55, [0.0, -1.2, -32.0]],
      [1.95, [-1.6, 4.2, -20.0]],
      [2.84, [-2.5, 6.4, -12.0]],
      [4.2, [-2.2, 6.5, -12.0]],
      [5.8, [0.5, 6.6, -12.5]],
      [6.8, [-6.0, 6.8, -24.0]],
      [8.6, [-11.5, 7.6, -30.0]],
      [10.2, [-1.5, 11.2, -22.0]],
      [11.8, [6.5, 12.2, -16.0]],
      [13.09, [10.5, 11.8, -14.2]],
      [14.4, [15.5, 8.6, -10.0]],
      [15.4, [23.8, 1.2, -1.8]],
      [16.1, [24.72, 0.0, -0.95]],
      [16.84, [24.72, 0.0, -0.95]],
    ];

    this.camFovKeys = [
      [0.0, 54],
      [1.55, 56],
      [1.95, 58],
      [2.84, 46],
      [4.8, 45.5],
      [6.8, 49],
      [9.0, 52],
      [11.8, 49],
      [13.09, 48.5],
      [14.8, 48],
      [16.84, 46],
    ];

    // Exact MC2 intro crest ellipse fitted to y = 430 + 0.00034 * (x - 960)^2
    {
      const Hc = 4.2;
      const tc = new THREE.PerspectiveCamera(50, 16 / 9, 0.5, 1200);
      tc.position.set(0, 7.4, 36.0);
      tc.lookAt(0, 1.8, -4.0);
      tc.updateMatrixWorld();
      tc.updateProjectionMatrix();
      const pts = [];
      for (let sx = 0; sx <= 1920; sx += 120) {
        const sy = 430 + 0.00034 * Math.pow(sx - 960, 2);
        const v = new THREE.Vector3((sx / 1920) * 2 - 1, -(sy / 1080) * 2 + 1, 0.5)
          .unproject(tc)
          .sub(tc.position)
          .normalize();
        const pl = tc.position.clone().addScaledVector(v, (Hc - tc.position.y) / Math.min(-0.02, v.y));
        pts.push([pl.x, pl.z]);
      }
      const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      const b = [0, 0, 0];
      for (const [x, z] of pts) {
        const f = [x * x, z * z, z];
        for (let i = 0; i < 3; i++) {
          b[i] += f[i];
          for (let j = 0; j < 3; j++) A[i][j] += f[i] * f[j];
        }
      }
      const M = A.map((r, i) => [r[0], r[1], r[2], b[i]]);
      for (let i = 0; i < 3; i++) {
        let pv = i;
        for (let r = i + 1; r < 3; r++) if (Math.abs(M[r][i]) > Math.abs(M[pv][i])) pv = r;
        [M[i], M[pv]] = [M[pv], M[i]];
        for (let r = 0; r < 3; r++) {
          if (r === i) continue;
          const fac = M[r][i] / M[i][i];
          for (let c = i; c < 4; c++) M[r][c] -= fac * M[i][c];
        }
      }
      const P = M[0][3] / M[0][0];
      const Q = M[1][3] / M[1][1];
      const R = M[2][3] / M[2][2];
      this.oceanUniforms.uCrestEllipse.value.set(1 / Math.sqrt(Math.max(1e-6, P)), 1 / Math.sqrt(Math.max(1e-6, Q)), -R / (2 * Q));
      this.oceanUniforms.uCrestH.value = Hc;
      this.oceanUniforms.uCrestW.value = 0.16;
    }

    this.ringPositions = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    this.ringAnchorPx = [[720, 616], [960, 696], [1200, 616]];

    this._ensureSurfJumpAnchors();
    this.ringBeats = [
      { t0: this._surfLandT, x: this._surfLandPos.x, z: this._surfLandPos.z, dur: 2.3, spd: 8.6, max: 0.92, col: 0xaef9ff },
      { t0: this._surfLandT + 0.16, x: this._surfLandPos.x, z: this._surfLandPos.z, dur: 2.0, spd: 6.2, max: 0.56, col: 0x62f2ff },
      { t0: this._tExit, x: exitP.x, z: exitP.z, dur: 3.1, spd: 9.2, max: 0.85, col: 0x9ef8ff },
      { t0: this._tExit + 0.25, x: exitP.x, z: exitP.z, dur: 2.8, spd: 6.8, max: 0.50, col: 0x6ce8ff },
      { t0: this._tEntry, x: entryP.x, z: entryP.z, dur: 3.3, spd: 10.2, max: 0.92, col: 0xaef9ff },
      { t0: this._tEntry + 0.28, x: entryP.x, z: entryP.z, dur: 2.9, spd: 7.4, max: 0.54, col: 0x6ef0ff },
      { t0: 15.35, x: 24.72, z: -0.95, dur: 1.6, spd: 4.4, max: 0.48, col: 0x92fff4 },
      { t0: 15.6, x: 24.72, z: -0.95, dur: 1.4, spd: 3.4, max: 0.30, col: 0x6ceee4 },
    ];
    this.hitT = 15.35;
    this.hitPoint = new THREE.Vector3(24.72, 0, -0.95);
  }

  _breachTauAt(t) {
    const u = clamp((t - this._breachT0) / (this._breachT1 - this._breachT0), 0, 1);
    const f = u * (this._breachLut.length - 1);
    const i0 = Math.floor(f);
    const i1 = Math.min(this._breachLut.length - 1, i0 + 1);
    return lerp(this._breachLut[i0], this._breachLut[i1], f - i0);
  }

  // Sweeping diagonal breach: leaps from the FAR side of the ocean (z=-48) OVER the wave wall toward front (z=-6)!
  _whaleBreachPos(tau, out) {
    return out.set(
      lerp(-24.0, 20.0, tau),
      -4.5 + 4 * 19.8 * tau * (1 - tau),
      lerp(-48.0, -6.0, tau) + Math.sin(Math.PI * tau) * 3.5
    );
  }

  _whaleCalmPos(t, out) {
    const keys = [
      [14.8, [20.0, -4.5, -6.0]],
      [15.2, [21.6, -1.8, -3.2]],
      [15.6, [23.2, -3.4, -1.8]],
      [16.0, [24.4, -7.2, -1.1]],
      [16.84, [24.72, -22.5, -0.95]],
    ];
    return hermiteVec3(keys, t, out);
  }

  _whalePoseAt(t, outPos) {
    if (t < this._breachT0) {
      const keys = [
        [0.0, [-36.0, -6.8, -60.0]],
        [3.2, [-31.5, -7.0, -55.5]],
        [6.4, [-27.2, -6.0, -51.0]],
        [8.8, [-24.0, -4.5, -48.0]],
      ];
      hermiteVec3(keys, t, outPos);
      const pA = hermiteVec3(keys, Math.max(0, t - 0.12), this._v1);
      const pB = hermiteVec3(keys, Math.min(8.8, t + 0.12), this._v2);
      const dx = pB.x - pA.x;
      const dy = pB.y - pA.y;
      const dz = pB.z - pA.z;
      return {
        yaw: Math.atan2(-dz, dx),
        pitch: Math.atan2(dy, Math.max(1e-4, Math.hypot(dx, dz))),
        bank: 0.08 * Math.sin(t * 0.65),
        speedScale: 1.0,
        breachFrac: 0,
      };
    }

    if (t <= this._breachT1) {
      const tau = this._breachTauAt(t);
      this._whaleBreachPos(tau, outPos);
      const dx = 44.0;
      const dz = 42.0 + Math.cos(Math.PI * tau) * Math.PI * 3.5;
      const dy = 4 * 19.8 * (1 - 2 * tau);
      const horiz = Math.hypot(dx, dz);
      const rollEnv = Math.sin(Math.PI * clamp((tau - 0.08) / 0.84, 0, 1));
      const bank = 0.46 * Math.pow(Math.max(rollEnv, 1e-4), 1.25);
      const spd = heroSpeedRamp(clamp((t - this._breachT0) / (this._breachT1 - this._breachT0), 0, 1), {
        dipAt: 0.50,
        dipWidth: 0.24,
        minSpeed: 0.18,
      });
      return {
        yaw: Math.atan2(-dz, dx),
        pitch: Math.atan2(dy, horiz),
        bank,
        speedScale: spd,
        breachFrac: Math.sin(Math.PI * tau),
      };
    }

    this._whaleCalmPos(t, outPos);
    const pA = this._whaleCalmPos(Math.max(14.8, t - 0.12), this._v1);
    const pB = this._whaleCalmPos(Math.min(16.84, t + 0.12), this._v2);
    const dx = pB.x - pA.x;
    const dy = pB.y - pA.y;
    const dz = pB.z - pA.z;
    return {
      yaw: Math.atan2(-dz, Math.max(1e-4, Math.abs(dx)) * Math.sign(dx || 1)),
      pitch: clamp(Math.atan2(dy, Math.max(1e-4, Math.hypot(dx, dz))), -1.35, 1.05),
      bank: 0.05 * Math.sin(t * 0.9),
      speedScale: 0.85,
      breachFrac: 0,
    };
  }

  // -------------------------------------------------------------------------
  // Puzzle Interactions (100% preserved)
  // -------------------------------------------------------------------------
  _clickRing(i) {
    if (this._solving || this.resCount >= 3) return;
    if ((this._lastMode || 'cinema') !== 'interactive') return;
    this._hintLatch = 0;
    const t = this._lastT;
    if (i < this.resCount) return;
    if (i === this.resCount) {
      this._lastRingClickT = t;
      this._ringPopT[i] = t;
      const pos = this.ringPositions[i];
      this._ringClickEvents.push({ x: pos.x, z: pos.z, t0: t });
      if (this._ringClickEvents.length > 8) this._ringClickEvents.shift();
      this.resCount++;
      if (this.ctx.playSfx) this.ctx.playSfx('tick');
      if (this.resCount === 3) {
        this.triggerSolve(false);
      }
    } else {
      this._wrongRing = i;
      this._wrongT = t;
    }
  }

  onPointerDown(x, y) {
    if (this._solving || this.resCount >= 3) return false;
    if ((this._lastMode || 'cinema') !== 'interactive') return false;
    let best = -1;
    let bestD = 84;
    for (let i = 0; i < 3; i++) {
      const s = this._ringScreen[i];
      if (!s.visible) continue;
      const d = Math.hypot(x - s.x, y - s.y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best >= 0) {
      this._clickRing(best);
      return true;
    }
    return false;
  }

  onPointerMove(x, y) {
    let h = -1;
    if (!this._solving && (this._lastMode || 'cinema') === 'interactive') {
      for (let i = 0; i < 3; i++) {
        const s = this._ringScreen[i];
        if (s.visible && Math.hypot(x - s.x, y - s.y) < 66) {
          h = i;
          break;
        }
      }
    }
    this._hoverRing = h;
    const canvas = this.ctx && this.ctx.renderer && this.ctx.renderer.domElement;
    if (canvas && canvas.style) canvas.style.cursor = h >= 0 ? 'pointer' : '';
  }

  onKeyDown(key) {
    if ((this._lastMode || 'cinema') !== 'interactive' || this._solving) return false;
    if (key === '1' || key === '2' || key === '3') {
      if (this._lastT >= this.constructor.puzzleStart) {
        this._clickRing(Number(key) - 1);
        return true;
      }
    }
    return false;
  }

  triggerSolve() {
    const mode = this._lastMode || 'cinema';
    if (mode !== 'cinema') {
      if (!this._solving) {
        this._solving = true;
        this._solveTriggerT = this._lastT;
        this.resCount = 3;
      }
      if (!this._solveSfxDone && this.ctx.playSfx) {
        this._solveSfxDone = true;
        this.ctx.playSfx('whale');
      }
      if (!this._solveCbCalled) {
        this._solveCbCalled = true;
        if (this.ctx.onPuzzleSolved) this.ctx.onPuzzleSolved();
      }
    } else if (!this._solveSfxDone && this.ctx.playSfx) {
      this._solveSfxDone = true;
      this.ctx.playSfx('whale');
    }
  }

  // -------------------------------------------------------------------------
  // Camera & Deterministic Frame Update
  // -------------------------------------------------------------------------
  _updateCamera(t) {
    hermiteVec3(this.camPosKeys, t, this._camP);
    hermiteVec3(this.camLookKeys, t, this._camL);
    let fov = hermite1D(this.camFovKeys, t);
    let extraRoll = 0;

    // Dynamic multi-cut unobstructed surf-film camera choreography (2.40–8.95s):
    // Always positioned cleanly on the OUTER side of the wave arc so ZERO rear waves block the pelican!
    const surfCamBlend = smoothstep(2.40, 3.05, t) * (1.0 - smoothstep(8.25, 9.45, t));
    if (surfCamBlend > 0.002) {
      const pSt = this._pelicanSurfStateAt(t, this._surfTgtPos);
      const px = this._surfTgtPos.x;
      const py = this._surfTgtPos.y;
      const pz = this._surfTgtPos.z;
      const txBase = px;
      const tyBase = py + 1.15;
      const tzBase = pz;

      // Shot A (t < 4.15): Wide-low rear-3/4 chase showing progressive Jan–Apr glowing swells rising!
      const ax = px - 7.5, ay = Math.max(3.8, py + 2.8), az = pz + 16.5;
      // Shot B (4.15–5.35): Clean front-side low tracking bottom turn & launch up May–Jun emerald wall!
      const pB = clamp((t - 4.15) / 1.20, 0, 1);
      const bx = px + lerp(6.8, 3.6, pB), by = Math.max(4.4, py + lerp(2.2, 1.4, pB)), bz = pz + lerp(16.8, 18.2, pB);
      // Shot C (5.35–7.15): Hero 3/4 sky-orbit gliding beneath pelican soaring over serene July mirror sea!
      const pC = clamp((t - 5.35) / 1.80, 0, 1);
      const orbAng = lerp(0.42, -0.32, pC);
      const orbR = lerp(16.4, 14.2, Math.sin(pC * Math.PI));
      const cx = px + Math.sin(orbAng) * orbR;
      const cy = Math.max(4.2, py - lerp(0.8, 1.6, Math.sin(pC * Math.PI)) + 1.5);
      const cz = pz + Math.cos(orbAng) * orbR;
      // Shot D (7.15–8.55): Unobstructed stomp-landing view on rising Aug–Sep wave face + radial mist crown!
      const pD = clamp((t - 7.15) / 1.40, 0, 1);
      const dx = px + lerp(-3.6, -7.8, pD);
      const dy = Math.max(5.0, py + lerp(2.1, 3.4, pD));
      const dz = pz + lerp(16.8, 20.5, pD);

      const wAB = smoothstep(3.98, 4.30, t);
      const wBC = smoothstep(5.20, 5.52, t);
      const wCD = smoothstep(7.00, 7.30, t);

      let sx = lerp(ax, bx, wAB);
      let sy = lerp(ay, by, wAB);
      let sz = lerp(az, bz, wAB);
      sx = lerp(sx, cx, wBC); sy = lerp(sy, cy, wBC); sz = lerp(sz, cz, wBC);
      sx = lerp(sx, dx, wCD); sy = lerp(sy, dy, wCD); sz = lerp(sz, dz, wCD);

      // Punchy damped micro camera shake right on landing stomp (7.15s)
      if (t >= 7.13 && t <= 7.62) {
        const dtL = t - 7.15;
        const env = Math.exp(-Math.max(0, dtL) * 9.5) * smoothstep(7.13, 7.16, t);
        sx += Math.sin(dtL * 54.0) * 0.22 * env;
        sy += Math.cos(dtL * 68.0) * 0.30 * env;
        extraRoll += Math.sin(dtL * 42.0) * 0.026 * env;
      }

      const shotFov = lerp(lerp(50, 51, wAB), lerp(54 + Math.sin(pC * Math.PI) * 3.5, 49, wCD), wBC);
      const lookYShift = lerp(lerp(0.25, 0.72, wAB), lerp(0.55, 0.22, wCD), wBC);
      extraRoll += lerp(lerp(0.02, -0.06, wAB), lerp(0.04 * Math.cos(pC * Math.PI), 0.02, wCD), wBC) * surfCamBlend;

      this._surfCamPos.set(sx, sy, sz);
      this._surfCamLook.set(txBase + (pSt.airborne > 0.5 ? 0.3 : 0.8), tyBase + lookYShift, tzBase);
      this._camP.lerp(this._surfCamPos, surfCamBlend);
      this._camL.lerp(this._surfCamLook, surfCamBlend);
      fov = lerp(fov, shotFov, surfCamBlend);
    }

    this.camera.position.copy(this._camP);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this._camL);

    const tA = Math.max(0, t - 0.12);
    const tB = Math.min(16.84, t + 0.12);
    hermiteVec3(this.camPosKeys, tA, this._v1);
    hermiteVec3(this.camLookKeys, tA, this._v2);
    hermiteVec3(this.camPosKeys, tB, this._v3);
    hermiteVec3(this.camLookKeys, tB, this._v4);
    const yA = Math.atan2(this._v2.x - this._v1.x, -(this._v2.z - this._v1.z));
    const yB = Math.atan2(this._v4.x - this._v3.x, -(this._v4.z - this._v3.z));
    let dYaw = yB - yA;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    const dampFinale = 1 - smoothstep(14.8, 16.2, t);
    const roll = (clamp(-dYaw * 0.25, -0.12, 0.12) + extraRoll) * dampFinale;
    if (Math.abs(roll) > 1e-5) this.camera.rotateZ(roll);

    if (Math.abs(this.camera.fov - fov) > 1e-4) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();
  }

  _setCapAlpha(el, alpha, yShift = 0) {
    el.style.opacity = alpha.toFixed(3);
    el.style.transform = `translate3d(0, ${yShift.toFixed(1)}px, 0)`;
    const vis = alpha > 0.02;
    if (el.style.visibility !== (vis ? 'visible' : 'hidden')) el.style.visibility = vis ? 'visible' : 'hidden';
  }

  update(t, dt, state) {
    this._lastT = t;
    this._lastDt = dt;
    this._lastMode = state && state.mode ? state.mode : 'cinema';
    const mode = this._lastMode;
    const zh = this.lang === 'zh';
    const puzzleStart = this.constructor.puzzleStart;
    const solveAt = this.constructor.solveAt;

    const freshRound =
      mode !== 'cinema' &&
      state &&
      state.puzzle &&
      state.puzzle.active &&
      !state.puzzle.solved &&
      (this._solveCbCalled || (this._solving && t < this._solveTriggerT - 0.25));
    if (freshRound) {
      this._solving = false;
      this._solveCbCalled = false;
      this._solveSfxDone = false;
      this.resCount = 0;
      this._ringClickEvents = [];
    }

    // 1. Camera + Underwater immersion factor & WebAudio lowpass coupling
    this._updateCamera(t);
    const uw = smoothstep(-0.35, 0.85, -this.camera.position.y);
    this.underwaterFactor = uw;
    this.ctx.setUnderwater?.(uw);

    // Dynamic fog & background transition (deep teal-navy underwater → midnight aurora sea above water)
    this._fogCurColor.copy(this._fogAirColor).lerp(this._fogUwColor, uw);
    this.scene.fog.color.copy(this._fogCurColor);
    this.scene.fog.near = lerp(118, 10, uw);
    this.scene.fog.far = lerp(300, 85, uw);
    this._bgCurColor.copy(this._bgAirColor).lerp(this._bgUwColor, uw);
    this.scene.background.copy(this._bgCurColor);

    // Fade underwater colonnade slightly earlier so arches never poke beneath the waterline breach slab.
    const uwFade = (1 - smoothstep(1.65, 2.05, t)) * clamp(uw * 1.45, 0, 1);
    if (this.underwaterGroup) {
      this.underwaterGroup.visible = t < 2.2 && uwFade > 0.01;
      if (this.underwaterGroup.visible) {
        this.underwaterUniforms.uTime.value = t;
        this.underwaterUniforms.uFade.value = uwFade;
      }
    }
    if (this._dom.breachVeil) {
      const distSurf = Math.abs(this.camera.position.y);
      const veilA = t > 1.4 && t < 2.9 ? Math.exp(-(distSurf * distSurf) / 0.55) * 0.92 : 0;
      this._dom.breachVeil.style.opacity = veilA > 0.008 ? veilA.toFixed(3) : '0';
      this._dom.breachVeil.style.display = veilA > 0.008 ? 'block' : 'none';
    }

    // 2. Sky, Aurora Curtains & Shooting Stars + 67.25s Ice-Brake Finale
    const freezeAmt = smoothstep(15.35, 16.84, t);
    const finaleMirror = smootherstep(15.1, 16.65, t);
    if (this._dom.freezeVeil) {
      this._dom.freezeVeil.style.opacity = (freezeAmt * 0.78).toFixed(3);
      this._dom.freezeVeil.style.display = freezeAmt > 0.008 ? 'block' : 'none';
    }
    this.skyUniforms.uTime.value = t;
    this.skyUniforms.uMirror.value = finaleMirror;
    this.auroraGroup.visible = finaleMirror < 0.96 && uw < 0.95;
    for (let i = 0; i < this.auroraCurtains.length; i++) {
      this.auroraCurtains[i].material.uniforms.uTime.value = t;
    }
    this.stars.rotation.y = t * 0.004;

    for (let i = 0; i < this.meteors.length; i++) {
      const m = this.meteors[i];
      const u = (t - m.t0) / m.dur;
      if (u > 0 && u < 1 && finaleMirror < 0.2 && uw < 0.3) {
        m.mesh.visible = true;
        m.mesh.position.set(lerp(m.side * 95, m.side * 25, u), lerp(115, 76, u), -190);
        m.mesh.rotation.set(0, 0, m.side > 0 ? 0.42 : -0.42);
        m.mat.uniforms.uOpacity.value = Math.sin(u * Math.PI) * 0.85;
      } else {
        m.mesh.visible = false;
      }
    }

    // 3. Surging 3D Multi-Colored Giant Ocean Waves + Spray + Star Fountain
    const worldFade = 1 - smoothstep(15.15, 16.45, t);
    const { surgeFront, surgeAmp, activeU, decBoost } = this._waveSurgeParamsAt(t);
    const wuWave = this.waveSharedUniforms;
    wuWave.uTime.value = t;
    wuWave.uSurgeFront.value = surgeFront;
    wuWave.uSurgeAmp.value = surgeAmp;
    wuWave.uActiveU.value = activeU;
    wuWave.uDecBoost.value = decBoost;
    wuWave.uFade.value = worldFade;
    wuWave.uFogColor.value.copy(this._fogCurColor);

    const wavesOn = worldFade > 0.01 && surgeAmp > 0.005;
    this.heroWaveMesh.visible = wavesOn;
    this.subWaveMesh.visible = wavesOn;
    this.waveReflMesh.visible = wavesOn && uw < 0.5;
    this.waveSprayPoints.visible = wavesOn && uw < 0.8;
    this.sprayMat.uniforms.uTime.value = t;
    this.sprayMat.uniforms.uSurgeFront.value = surgeFront;
    this.sprayMat.uniforms.uSurgeAmp.value = surgeAmp;
    this.sprayMat.uniforms.uActiveU.value = activeU;
    this.sprayMat.uniforms.uDecBoost.value = decBoost;
    this.sprayMat.uniforms.uFade.value = worldFade;

    // Star-Tide Peak Fountain (champagne gold & emerald sheen on single peak wave)
    const fountainBoost = (0.35 + 0.65 * surgeAmp) * (0.72 + 0.28 * smoothstep(9.0, 11.4, t) * (1 - smoothstep(14.6, 15.6, t)));
    this.fountainGroup.visible = worldFade > 0.01 && surgeAmp > 0.02 && uw < 0.85;
    this.fountainPlumeMat.uniforms.uTime.value = t;
    this.fountainPlumeMat.uniforms.uFade.value = worldFade * fountainBoost;
    this.fountainUniforms.uTime.value = t;
    this.fountainUniforms.uFade.value = worldFade * fountainBoost;
    for (let i = 0; i < this.fountainRings.length; i++) {
      const fr = this.fountainRings[i];
      const ph = (t * 0.36 + fr.offset) % 1;
      fr.mesh.scale.setScalar(1.4 + ph * 8.6);
      fr.mat.opacity = Math.pow(1 - ph, 1.8) * 0.24 * worldFade * fountainBoost;
    }
    this.goldAccent.intensity = 1.65 * fountainBoost * worldFade;
    this.decAccent.intensity = 0.0;

    // 4. Seamless Welded Humpback Whale (far-side diagonal leap over wave wall + slow-mo apex!)
    const pose = this._whalePoseAt(t, this._wPos);
    this.whaleGroup.position.copy(this._wPos);
    this.whaleGroup.rotation.set(pose.bank, pose.yaw, pose.pitch, 'YXZ');
    // Subtle heroic leviathan scale boost across the deep horizon leap
    this.whaleGroup.scale.setScalar(lerp(1.0, 1.24, pose.breachFrac));
    this.whaleGroup.visible = t < 16.35 && uw < 0.85;

    const airAmt = smoothstep(-0.6, 1.4, this._wPos.y);
    const underAmt = 1 - smoothstep(-0.9, 0.5, this._wPos.y);
    const slowPhase = t * (t >= this._breachT0 && t <= this._breachT1 ? 0.52 + 0.48 * pose.speedScale : 1.0);
    const wu = this.whaleUniforms;
    wu.uTime.value = t;
    wu.uSwimPhase.value = slowPhase * 3.1;
    // Energetic yet anatomically solid airborne tail whip so shedding water ribbons read clearly!
    wu.uSwimAmp.value = lerp(0.56, 0.45, airAmt);
    wu.uFlapAmp.value = lerp(0.42, 0.64, airAmt);
    wu.uArch.value = lerp(0.0, -0.24, pose.breachFrac);
    wu.uBioBoost.value = 0.25 + 0.75 * smoothstep(9.2, 11.8, t) * (1 - smoothstep(14.0, 15.2, t));
    wu.uAir.value = airAmt;
    wu.uUnder.value = underAmt;
    wu.uWet.value = lerp(0.7, 1.0, airAmt);
    wu.uFogCol.value.copy(this._fogCurColor);

    // Pectoral hydrofoil socket articulation angles (passed to GPU shader; meshes stay welded!)
    const glide = pose.breachFrac;
    const flapOsc = 0.075 * Math.sin(slowPhase * 1.4);
    this._finLRot.set(-0.22 * glide + flapOsc, -0.18 - 0.12 * glide, 0.06 * glide);
    this._finRRot.set(0.22 * glide - flapOsc, 0.18 + 0.12 * glide, 0.06 * glide);

    this.whaleLight.position.set(this._wPos.x, this._wPos.y - 1.5, this._wPos.z + 2.5);
    this.whaleLight.intensity = (2.8 + 5.2 * pose.breachFrac) * worldFade;

    // 5. Ocean Surface Uniforms (ripple freeze damping toward 67.25s)
    const ou = this.oceanUniforms;
    ou.uTime.value = t * (1 - 0.78 * freezeAmt) + freezeAmt * 15.6 * 0.78;
    ou.uIntroWave.value = 1 - smoothstep(0.0, 1.75, t);
    ou.uSurgeFront.value = surgeFront;
    ou.uSurgeAmp.value = surgeAmp;
    ou.uActiveU.value = activeU;
    ou.uMirror.value = Math.max(finaleMirror, freezeAmt * 0.92);
    ou.uFreeze.value = freezeAmt;
    ou.uUnderwater.value = uw;
    ou.uFogColor.value.copy(this._fogCurColor);
    ou.uWhalePos.value.copy(this._wPos);
    ou.uWhaleDir.value.set(Math.cos(pose.yaw), -Math.sin(pose.yaw));
    ou.uWhaleUnder.value = underAmt;
    ou.uWake.value.set(this._wPos.x, this._wPos.z, 0, 0);
    ou.uWakeAmt.value = smoothstep(-2.4, 0.2, this._wPos.y) * (1 - smoothstep(0.6, 2.2, this._wPos.y)) * worldFade;

    // 6. Splash & Spout Particles + Bubbles + Airborne Fluke Tail-Whip Water Spray!
    this.splashUniforms.uTime.value = t;
    this.splashPoints.visible = t < 16.0;
    this.bubbleU.uTime.value = t;
    this.bubbleU.uAmt.value = smoothstep(14.9, 15.35, t) * (1 - smoothstep(16.0, 16.55, t));
    this.bubbles.visible = this.bubbleU.uAmt.value > 0.01;

    if (this.whaleAirSprayPoints) {
      const waVis = t >= this._breachT0 + 0.15 && t <= this._breachT1 + 1.25 && uw < 0.8;
      this.whaleAirSprayPoints.visible = waVis;
      this.whaleAirSprayMat.uniforms.uFade.value = worldFade;
      if (waVis) {
        const pArr = this._waPos;
        const szArr = this._waSize;
        const alArr = this._waAlpha;
        const tpArr = this._waType;
        const agArr = this._waAng;
        const sd = this._waSeeds;
        const N = this._waCount;
        const dtDeriv = 0.032;

        for (let i = 0; i < N; i++) {
          const s0 = sd[i * 4];
          const s1 = sd[i * 4 + 1];
          const s2 = sd[i * 4 + 2];
          const s3 = sd[i * 4 + 3];

          // Pool allocation:
          //   [0..949]: Fluke trailing-edge & wingtip tail-whip ribbons (strongest & most dramatic!)
          //   [950..1249]: Pectoral fin tip trailing spray
          //   [1250..1499]: Belly shed drip curtain
          let kind = 0;
          let param = 0;
          let maxLife = 1.45;
          if (i < 950) {
            kind = 0;
            // Bias density toward outer fluke tips (|s| ≈ 0.72..1.0) where angular whip speed peaks!
            const side = i % 2 === 0 ? 1 : -1;
            param = side * (0.20 + 0.80 * Math.pow(Math.max(s1, 1e-4), 0.55));
            maxLife = 1.55;
          } else if (i < 1250) {
            kind = 1;
            const side = i % 2 === 0 ? 1 : -1;
            param = side * (0.58 + 0.42 * s1);
            maxLife = 1.25;
          } else {
            kind = 2;
            param = lerp(0.16, 0.86, s1);
            maxLife = 1.15;
          }

          const age = ((s0 + t / maxLife) % 1.0) * maxLife;
          const spawnT = t - age;
          if (spawnT < this._tExit - 0.05 || spawnT > this._tEntry + 0.15) {
            alArr[i] = 0; szArr[i] = 0; continue;
          }

          this._whaleAnchorWorldAt(spawnT, kind, param, this._waP0);
          if (this._waP0.y < 0.05) {
            alArr[i] = 0; szArr[i] = 0; continue;
          }
          this._whaleAnchorWorldAt(spawnT - dtDeriv, kind, param, this._waP1);
          const vx = (this._waP0.x - this._waP1.x) / dtDeriv;
          const vy = (this._waP0.y - this._waP1.y) / dtDeriv;
          const vz = (this._waP0.z - this._waP1.z) / dtDeriv;

          // Physical slingshot velocity factor: fluke tips fling droplets radially & upward!
          const fling = kind === 0 ? (0.48 + 0.48 * Math.abs(param)) : (kind === 1 ? 0.36 : 0.18);
          const spreadX = (s2 - 0.5) * (kind === 0 ? 2.4 : 1.6);
          const spreadY = (s3 - 0.25) * (kind === 0 ? 2.8 : 1.4);
          const spreadZ = (s1 - 0.5) * (kind === 0 ? 2.4 : 1.6);
          const dragAge = (1.0 - Math.exp(-age * 1.15)) / 1.15;
          const gAcc = kind === 0 ? 4.9 : (kind === 1 ? 5.6 : 7.2);

          const px = this._waP0.x + (vx * fling + spreadX) * dragAge;
          const py = this._waP0.y + (vy * fling + spreadY) * dragAge - 0.5 * gAcc * age * age;
          const pz = this._waP0.z + (vz * fling + spreadZ) * dragAge;
          if (py < -0.1) {
            alArr[i] = 0; szArr[i] = 0; continue;
          }

          const uLife = age / maxLife;
          pArr[i * 3] = px;
          pArr[i * 3 + 1] = py;
          pArr[i * 3 + 2] = pz;

          const pType = s3 < 0.24 ? 0.0 : (s3 < 0.66 ? 1.0 : 2.0);
          tpArr[i] = pType;
          const baseSz = pType < 0.5 ? (6.8 + 7.2 * s2) : (pType < 1.5 ? (4.0 + 5.6 * s2) : (1.7 + 2.4 * s2));
          szArr[i] = baseSz * (0.68 + 0.48 * uLife) * (kind === 0 ? 1.12 : 0.82);

          const env = smoothstep(0.0, 0.08, uLife) * (1.0 - smoothstep(pType < 0.5 ? 0.36 : 0.58, 1.0, uLife));
          const speedBoost = clamp(Math.hypot(vx, vy, vz) / 14.0, 0.35, 1.38);
          const baseAl = pType < 0.5 ? 0.15 : (pType < 1.5 ? 0.64 : 0.88);
          alArr[i] = env * baseAl * (kind === 0 ? 1.0 : 0.70) * speedBoost;
          agArr[i] = Math.atan2(vy - gAcc * age * 0.5, vx + 0.001);
        }
        this.whaleAirSprayPoints.geometry.attributes.position.needsUpdate = true;
        this.whaleAirSprayPoints.geometry.attributes.aSize.needsUpdate = true;
        this.whaleAirSprayPoints.geometry.attributes.aAlpha.needsUpdate = true;
        this.whaleAirSprayPoints.geometry.attributes.aType.needsUpdate = true;
        this.whaleAirSprayPoints.geometry.attributes.aAng.needsUpdate = true;
      }
    }

    // 7. 3D Sculpted Hero Numerals — Dual Core ONLY: dynamic streakDays (2.0–4.9s, clears cleanly before surf launch!) & single peakDay (9.6–15.8s)
    const sOp = smoothstep(2.0, 2.55, t) * (1 - smoothstep(4.35, 4.90, t));
    const sRev = clamp((t - 2.0) / 0.95, 0, 1);
    this.heroStreak.group.visible = sOp > 0.01 && uw < 0.72;
    if (this.heroStreak.group.visible) {
      this.heroStreak.group.lookAt(this.camera.position);
      this.heroStreak.group.rotation.y += (1 - smoothstep(2.2, 3.2, t)) * 0.28;
      this.heroStreak.update(t, { opacity: sOp, reveal: sRev, slowTime: t * 0.56, hoverAmp: 0.03 });
    }

    // Single hero peakDay total — solid & unobstructed across breach peak (including local 13.09s!), shatters at 14.55s
    const pOp = smoothstep(9.6, 10.35, t) * (1 - smoothstep(15.3, 15.85, t));
    const pRev = clamp((t - 9.6) / 1.15, 0, 1);
    const pShatter = smoothstep(14.55, 15.75, t);
    const pSlow = t * (0.30 + 0.70 * pose.speedScale);
    this.heroPeak.group.visible = pOp > 0.01;
    if (this.heroPeak.group.visible) {
      this.heroPeak.group.lookAt(this.camera.position);
      this.heroPeak.group.rotation.y += (1 - smoothstep(10.0, 11.8, t)) * -0.26;
      this.heroPeak.update(t, {
        opacity: pOp,
        reveal: pRev,
        slowTime: pSlow,
        hoverAmp: 0.04,
        shatter: pShatter,
        shatterMode: 'burst',
        shatterDir: [0.22, -0.38, 0.20],
      });
    }
    this.shatterMistU.uTime.value = t;
    this.shatterMistPoints.visible = t >= 14.5 && t < 16.5;

    // Minimalist paired captions (dual core only; capActive & capDec removed)
    this._setCapAlpha(this._dom.capStreak, smoothstep(2.25, 2.75, t) * (1 - smoothstep(4.25, 4.68, t)), (1 - smoothstep(2.25, 2.85, t)) * 12);
    this._setCapAlpha(this._dom.capPeak, smoothstep(9.9, 10.55, t) * (1 - smoothstep(15.2, 15.75, t)), (1 - smoothstep(9.9, 10.65, t)) * 12);

    // Timeline bottom scale: horizontal progress + vertical monthly bar lighting + active month badge
    const tlAlpha = 0.92 * smoothstep(2.1, 2.75, t) * (1 - smoothstep(15.25, 15.9, t));
    this._dom.timeline.style.opacity = tlAlpha.toFixed(3);
    const tlProg = clamp(t / 15.2, 0, 1);
    const x0 = 24;
    const axisW = 672;
    const segW = axisW / 12;
    this._dom.tlCursor.setAttribute('cx', (x0 + tlProg * axisW).toFixed(1));
    const sStartX = x0 + 7.72 * segW;
    const streakPulse = clamp((t - 2.4) / 3.2, 0, 1);
    const sEndX = lerp(sStartX, x0 + 11.7 * segW, streakPulse);
    this._dom.tlStreakLine.setAttribute('x2', sEndX.toFixed(1));
    const curMonthIdx = Math.min(11, Math.floor(tlProg * 12));
    if (this._dom.tlNowLbl) {
      const mEn = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
      this._dom.tlNowLbl.textContent = this.lang === 'en' ? mEn[curMonthIdx] : `${curMonthIdx + 1}月`;
    }
    if (this._dom.tlBars) {
      for (let m = 0; m < this._dom.tlBars.length; m++) {
        const bar = this._dom.tlBars[m];
        if (!bar) continue;
        const lit = m < curMonthIdx ? 0.72 : (m === curMonthIdx ? 0.98 : 0.24);
        bar.setAttribute('opacity', lit.toFixed(2));
      }
    }
    if (this._dom.tlMonths) {
      for (let m = 0; m < this._dom.tlMonths.length; m++) {
        const tx = this._dom.tlMonths[m];
        if (m === curMonthIdx) {
          tx.setAttribute('fill', '#ffe8a8');
          tx.setAttribute('font-weight', '700');
        } else {
          tx.setAttribute('fill', m === 6 ? 'rgba(148,192,220,0.46)' : (m === 11 ? 'rgba(255,222,148,0.88)' : 'rgba(196,232,252,0.72)'));
          tx.setAttribute('font-weight', m === 9 || m === 11 ? '700' : '500');
        }
      }
    }

    // 8. Skateboard-Style Surfing Pelican (ZERO jagged wave-normal rocking — silky-smooth choreographed Euler basis!)
    const pState = this._pelicanSurfStateAt(t, this._pelPos, this._pelNrm);
    const dtDir = 0.28; // Wide smooth look-ahead eliminates high-frequency pitch whipping!
    const sDirA = t >= this._surfLaunchT && t <= this._surfLandT
      ? this._surfP0
      : (this._pelicanSurfStateAt(Math.max(0, t - dtDir), this._pelA), this._pelA);
    const sDirB = t >= this._surfLaunchT && t <= this._surfLandT
      ? this._surfP1
      : (this._pelicanSurfStateAt(Math.min(16.84, t + dtDir), this._pelB), this._pelB);
    const dxF = sDirB.x - sDirA.x;
    const dyF = sDirB.y - sDirA.y;
    const dzF = sDirB.z - sDirA.z;
    const hLen = Math.hypot(dxF, dzF) || 1;
    const pYaw = Math.atan2(-dzF, dxF);

    // Intentional smooth pitch & roll (never derived from jagged daily wave-bar cross products!)
    const calmExitPel = smoothstep(14.8, 16.0, t);
    const naturalPitch = clamp(Math.atan2(dyF, hLen), -0.20, 0.28);
    const launchRampPitch = smoothstep(3.85, 4.68, t) * (1 - smoothstep(4.70, 5.10, t)) * 0.44;
    const landCatchPitch = -smoothstep(6.20, 6.38, t) * (1 - smoothstep(6.48, 6.95, t)) * 0.22;
    const smoothPitch = (naturalPitch * 0.65 + launchRampPitch + landCatchPitch) * (1 - calmExitPel * 0.7);
    const carveBank = clamp(pState.bank ?? 0, -0.28, 0.28);

    // Clean world-up orthonormal board orientation (rock-steady carving roll, graceful pitch, zero barrel-roll jitter!)
    this._surfEul.set(carveBank * 0.55, pYaw, smoothPitch, 'YXZ');
    this._surfQuatWave.setFromEuler(this._surfEul);

    // During airborne trick, execute clean 360° spin + nose pop/dip + grab roll!
    if (pState.airborne > 0.01) {
      const baseYaw = Math.atan2(-(this._surfP1.z - this._surfP0.z), this._surfP1.x - this._surfP0.x);
      this._surfEul.set(pState.boardRoll, baseYaw + pState.trickYaw, pState.boardPitch, 'YXZ');
      this._surfQuatAir.setFromEuler(this._surfEul);
      const takeoffMix = smoothstep(0.0, 0.12, pState.airS);
      const landMix = smoothstep(0.86, 1.0, pState.airS);
      this._surfQuatTrick.copy(this._surfQuatWave).slerp(this._surfQuatAir, takeoffMix * (1 - landMix));
      this.pelican.group.quaternion.copy(this._surfQuatTrick);
    } else {
      this.pelican.group.quaternion.copy(this._surfQuatWave);
    }

    const waveEnergy = clamp(pState.hNorm * 1.15 * (1 - calmExitPel) + 0.30, 0.15, 1.45);

    this.pelican.group.position.copy(this._pelPos);
    this.pelican.group.visible = t >= 2.05 && t < 9.95 && uw < 0.72;
    this.pelican.update(t, {
      speed: 1.55 + 0.45 * waveEnergy + 0.35 * pState.airborne,
      vehicle: 'surfboard',
      wingSpread: 0.84 + 0.18 * Math.abs(Math.sin(t * 1.15)) + 0.14 * pState.airborne,
      wingFlap: pState.airborne > 0.5 ? 0.06 : 0.14,
      flight: pState.airborne * 0.45,
      bendDir: -1, // true avian backward-bent crouch
      bank: carveBank,
      crouch: pState.crouch,
      airTuck: pState.airTuck,
      grab: pState.grab,
      airborne: pState.airborne,
      stanceYaw: 1.04, // authentic ~60° skateboard side stance!
      waveEnergy,
      billOpen: pState.airborne > 0.5 ? 0.42 : 0.10,
      headlight: 0.32,
    });

    // Multi-role realistic surfing wake (NormalBlending — crisp V-spray streaks, mist & droplets, ZERO white blowout!)
    const wakeFade = smoothstep(2.15, 2.75, t) * (1 - smoothstep(9.2, 10.1, t)) * (1 - uw);
    this.surfWakePoints.visible = wakeFade > 0.02;
    this.surfWakeMat.uniforms.uFade.value = wakeFade;
    if (this.surfWakePoints.visible) {
      const wp = this._wakePos;
      const ws = this._wakeSizes;
      const wa = this._wakeAlphas;
      const wh = this._wakeHues;
      const wt = this._wakeTypes;
      const wang = this._wakeAngs;
      const seeds = this._wakeSeeds;
      const count = this._wakeCount;
      const carveMag = Math.abs(carveBank);

      for (let i = 0; i < count; i++) {
        const s0 = seeds[i * 4];
        const s1 = seeds[i * 4 + 1];
        const s2 = seeds[i * 4 + 2];
        const s3 = seeds[i * 4 + 3];
        const pType = wt[i];

        if (i < 390) {
          // 1) Board carving rooster-tail V-fan (only spawned while board cuts the water!)
          const age = ((s0 + t * 1.45) % 1.0) * 0.78;
          const spawnT = t - age;
          if (spawnT < 2.02 || (spawnT > this._surfLaunchT - 0.04 && spawnT < this._surfLandT - 0.02)) {
            wa[i] = 0; ws[i] = 0; continue;
          }
          const spSt = this._pelicanSurfStateAt(spawnT, this._pelTmp);
          const uLife = age / 0.78;
          const spawnBank = spSt.bank ?? 0;
          const spawnMag = Math.abs(spawnBank);
          const vSide = (i % 2 === 0 ? 1 : -1) * (0.28 + 1.45 * uLife) + (spawnBank >= 0 ? -1 : 1) * (0.25 + 2.1 * spawnMag * uLife);
          const fanLift = (0.75 + 2.05 * spawnMag * (0.5 + 0.5 * s2) + 0.65 * s2) * uLife - 2.35 * uLife * uLife;
          wp[i * 3] = this._pelTmp.x - Math.cos(pYaw) * (1.1 + age * 3.1) + Math.sin(pYaw) * (vSide + s1 * 0.7);
          wp[i * 3 + 1] = Math.max(0.08, this._pelTmp.y + 0.10 + fanLift);
          wp[i * 3 + 2] = this._pelTmp.z + Math.sin(pYaw) * (1.1 + age * 3.1) + Math.cos(pYaw) * (vSide + s1 * 0.7);
          const baseSz = pType < 0.5 ? (7.8 + 7.2 * s3) : (pType < 1.5 ? (3.8 + 4.4 * s3) : (1.5 + 2.0 * s3));
          ws[i] = baseSz * (0.65 + 0.85 * uLife) * (0.85 + 0.55 * carveMag);
          const baseAl = pType < 0.5 ? 0.16 : (pType < 1.5 ? 0.48 : 0.68);
          wa[i] = smoothstep(0.0, 0.10, uLife) * (1 - smoothstep(0.36, 1.0, uLife)) * baseAl * (0.62 + 0.38 * s2);
          wh[i] = clamp(uLife * 0.72 + s3 * 0.38, 0, 1);
          wang[i] = pYaw * 0.15 + s1 * 0.85 - uLife * 0.6;
        } else if (i < 500) {
          // 2) Lip Spray plume whipping skyward off takeoff crest P0 (5.35s)!
          const age = t - (this._surfLaunchT - 0.10) - s2 * 0.26;
          if (age < 0 || age > 1.38) {
            wa[i] = 0; ws[i] = 0; continue;
          }
          const uLife = age / 1.38;
          const ang = (s1 * 1.25) - 0.12;
          const spd = 3.8 + s3 * 4.8;
          wp[i * 3] = this._surfLipPos.x + Math.cos(ang) * spd * age * 0.82;
          wp[i * 3 + 1] = Math.max(0.12, this._surfLipPos.y + (4.8 + s3 * 3.2) * age - 4.5 * age * age);
          wp[i * 3 + 2] = this._surfLipPos.z + Math.sin(ang) * spd * age * 0.55 + s1 * 1.6 * uLife;
          const baseSz = pType < 0.5 ? (10.5 + 8.5 * s3) : (pType < 1.5 ? (4.6 + 5.0 * s3) : (1.8 + 2.4 * s3));
          ws[i] = baseSz * (0.6 + 1.05 * uLife);
          const baseAl = pType < 0.5 ? 0.20 : (pType < 1.5 ? 0.56 : 0.78);
          wa[i] = smoothstep(0.0, 0.08, uLife) * (1 - smoothstep(0.32, 1.0, uLife)) * baseAl;
          wh[i] = clamp(0.18 + uLife * 0.70, 0, 1);
          wang[i] = 0.6 + s1 * 0.9 - uLife * 1.2;
        } else {
          // 3) Landing Impact radial spray crown bursting off P1 (7.15s)!
          const age = t - this._surfLandT - s2 * 0.10;
          if (age < 0 || age > 1.48) {
            wa[i] = 0; ws[i] = 0; continue;
          }
          const uLife = age / 1.48;
          const az = s0 * Math.PI * 2.0 * 3.7;
          const rSpd = 4.6 + s3 * 6.8;
          const vUp = 2.6 + (1.0 - s3 * 0.35) * 3.2;
          wp[i * 3] = this._surfLandPos.x + Math.cos(az) * rSpd * age;
          wp[i * 3 + 1] = Math.max(0.12, this._surfLandPos.y + vUp * age - 5.8 * age * age);
          wp[i * 3 + 2] = this._surfLandPos.z + Math.sin(az) * rSpd * age;
          const baseSz = pType < 0.5 ? (7.2 + 6.4 * s3) : (pType < 1.5 ? (4.0 + 4.4 * s3) : (1.7 + 2.2 * s3));
          ws[i] = baseSz * (0.55 + 1.0 * uLife);
          const baseAl = pType < 0.5 ? 0.14 : (pType < 1.5 ? 0.52 : 0.76);
          wa[i] = smoothstep(0.0, 0.06, uLife) * (1 - smoothstep(0.28, 1.0, uLife)) * baseAl;
          wh[i] = clamp(0.08 + uLife * 0.62 + s3 * 0.25, 0, 1);
          wang[i] = az;
        }
      }
      this.surfWakePoints.geometry.attributes.position.needsUpdate = true;
      this.surfWakePoints.geometry.attributes.aSize.needsUpdate = true;
      this.surfWakePoints.geometry.attributes.aAlpha.needsUpdate = true;
      this.surfWakePoints.geometry.attributes.aHue.needsUpdate = true;
      this.surfWakePoints.geometry.attributes.aAng.needsUpdate = true;
    }

    // 9. Resonance Ring Puzzle (puzzleStart = 16.5, solveAt = 19.2)
    // User requirement: In autoplay/cinema mode, hide ALL 3-point UI Chrome/buttons/banner;
    // keep only pure-visual bioluminescent water ripples on the ocean surface itself!
    const c1 = solveAt - 2.2; // 17.0
    const c2 = solveAt - 1.5; // 17.7
    const c3 = solveAt - 0.8; // 18.4
    let activeResCount = this.resCount;
    if (mode === 'cinema') {
      activeResCount = 0;
      if (t >= c1) activeResCount = 1;
      if (t >= c2) activeResCount = 2;
      if (t >= c3 || t >= solveAt) activeResCount = 3;
    }

    this._ensureResRings();

    const focalPx = 540 / Math.tan((this.camera.fov * Math.PI) / 360);
    const ringVisibleCinema = false;
    const ringVisibleInter =
      mode === 'interactive' &&
      !this._solving &&
      !(state && state.puzzle && state.puzzle.solved) &&
      (state && state.puzzle ? state.puzzle.active : t >= puzzleStart);
    const ringsVisible = ringVisibleCinema || ringVisibleInter;
    const ringFade =
      mode === 'cinema'
        ? smoothstep(puzzleStart, puzzleStart + 0.4, t) * (1 - smoothstep(solveAt, solveAt + 0.6, t))
        : 1;

    const idleSec = (state && state.puzzle && state.puzzle.idleSec) || 0;
    let hint = clamp(Math.max((state && state.puzzle && state.puzzle.hint) || 0, (idleSec - 6) / 2), 0, 1);
    if (mode !== 'interactive' || !state || !state.puzzle || !state.puzzle.active || state.puzzle.solved || this._solving) {
      this._hintLatch = 0;
    } else {
      if (hint > 0.01) this._hintLatch = Math.max(this._hintLatch, hint);
      hint = Math.max(hint, this._hintLatch);
    }

    const tagLit = zh ? '已点亮' : 'LIT';
    const tagClick = zh ? '点击' : 'CLICK';
    const tagNext = zh ? '待激活' : 'NEXT';
    const D_ring = 30;
    const baseRingWorldR = (52 / focalPx) * D_ring;

    for (let i = 0; i < 3; i++) {
      const bobPx = 5 * Math.sin(t * 2.2 + i * 1.7);
      const sx = this.ringAnchorPx[i][0];
      const sy = this.ringAnchorPx[i][1] + bobPx;
      this._v3.set((sx / 1920) * 2 - 1, -(sy / 1080) * 2 + 1, 0.5).unproject(this.camera);
      this._v3.sub(this.camera.position).normalize();
      const p = this.ringPositions[i];
      p.copy(this.camera.position).addScaledVector(this._v3, D_ring);

      const lit = i < activeResCount;
      const isTarget = i === activeResCount && activeResCount < 3 && !(mode === 'cinema' && t >= solveAt);
      const torus = this.resRingMeshes[i];
      torus.position.copy(p);
      torus.quaternion.copy(this.camera.quaternion);
      torus.rotateX(-0.24);
      torus.visible = ringsVisible && ringFade > 0.01;
      const isWrong3d = this._wrongRing === i && t - this._wrongT < 0.4 && mode !== 'cinema';
      if (isTarget) {
        torus.material.color.setHex(0xffc95c);
        torus.material.opacity = (0.85 + 0.15 * Math.sin(t * 7)) * ringFade;
        torus.scale.setScalar(baseRingWorldR * (1.05 + 0.05 * Math.sin(t * 6)));
      } else if (lit) {
        torus.material.color.setHex(0x2cf2c9);
        torus.material.opacity = 0.95 * ringFade;
        torus.scale.setScalar(baseRingWorldR);
      } else {
        torus.material.color.setHex(isWrong3d ? 0xb47bff : 0x3a9bff);
        torus.material.opacity = 0.65 * ringFade;
        torus.scale.setScalar(baseRingWorldR * 0.94);
      }

      const scr = this._ringScreen[i];
      const proj = this.ctx.project(this._v4.copy(p), this.camera);
      const onScreen = proj.visible && !proj.behind && proj.x > -60 && proj.x < 1980 && proj.y > 120 && proj.y < 900;
      scr.x = proj.x;
      scr.y = proj.y;
      scr.visible = ringsVisible && onScreen && ringFade > 0.05;

      const dom = this._dom.rings[i];
      if (!scr.visible) {
        dom.btn.style.opacity = '0';
        dom.btn.style.pointerEvents = 'none';
        dom.btn.style.visibility = 'hidden';
        dom.caret.style.opacity = '0';
      } else {
        dom.btn.style.visibility = 'visible';
        dom.btn.style.opacity = String(ringFade);
        dom.btn.style.pointerEvents = mode === 'interactive' && ringFade > 0.3 ? 'auto' : 'none';
        const popAge = t - this._ringPopT[i];
        const pop = popAge >= 0 && popAge < 0.45 ? Math.sin((popAge / 0.45) * Math.PI) * 0.26 : 0;
        const wrongAge = t - this._wrongT;
        const isWrong = this._wrongRing === i && wrongAge >= 0 && wrongAge < 0.45 && mode !== 'cinema';
        const shakeX = isWrong ? Math.sin(wrongAge * 58) * 8 * (1 - wrongAge / 0.45) : 0;
        const isHover = !lit && (this._hoverRing === i || (state && state.pointer && Math.hypot(state.pointer.x - proj.x, state.pointer.y - proj.y) < 66));

        dom.btn.style.transform = `translate(${(proj.x + shakeX).toFixed(1)}px, ${proj.y.toFixed(1)}px)`;
        this._setText(dom.tag, lit ? tagLit : isTarget ? tagClick : tagNext);
        dom.tag.style.color = lit ? '#9fffe8' : isTarget ? '#ffd98a' : 'rgba(180,230,255,.82)';
        dom.tag.style.borderColor = lit ? 'rgba(44,242,201,.6)' : isTarget ? 'rgba(255,200,90,.65)' : 'rgba(120,220,255,.32)';

        if (isTarget) {
          dom.core.style.borderColor = '#ffbe5c';
          dom.core.style.color = '#ffe3a8';
          dom.core.style.background = 'radial-gradient(circle at 50% 35%, rgba(62,42,12,.95), rgba(18,14,6,.95))';
          dom.core.style.boxShadow = `0 0 ${30 + 14 * Math.sin(t * 7)}px rgba(255,190,92,.78), inset 0 0 18px rgba(255,190,92,.25)`;
          dom.core.style.transform = `scale(${(1.08 + 0.07 * Math.sin(t * 6) + pop).toFixed(3)})`;
          const haloP = (t * 0.9) % 1;
          dom.halo.style.borderColor = `rgba(255,190,92,${(0.85 * (1 - haloP)).toFixed(3)})`;
          dom.halo.style.transform = `scale(${(0.85 + haloP * 0.65).toFixed(3)})`;
        } else if (lit) {
          dom.core.style.borderColor = '#2cf2c9';
          dom.core.style.color = '#b8fff2';
          dom.core.style.background = 'radial-gradient(circle at 50% 35%, rgba(14,62,56,.92), rgba(5,22,24,.94))';
          dom.core.style.boxShadow = '0 0 26px rgba(44,242,201,.6), inset 0 0 16px rgba(44,242,201,.25)';
          dom.core.style.transform = `scale(${(1.02 + pop).toFixed(3)})`;
          dom.halo.style.borderColor = 'rgba(44,242,201,.4)';
          dom.halo.style.transform = 'scale(1.02)';
        } else {
          dom.core.style.borderColor = isWrong ? '#b47bff' : isHover ? '#baf6ff' : 'rgba(89,227,255,.78)';
          dom.core.style.color = isHover ? '#ffffff' : 'rgba(225,248,255,.96)';
          dom.core.style.background = 'radial-gradient(circle at 50% 35%, rgba(18,52,84,.92), rgba(5,16,32,.94))';
          dom.core.style.boxShadow = isHover
            ? '0 0 36px rgba(120,245,255,.8), inset 0 0 20px rgba(89,227,255,.4)'
            : '0 0 18px rgba(89,227,255,.32)';
          dom.core.style.transform = `scale(${((isHover ? 1.14 : 0.96) + pop).toFixed(3)})`;
          dom.halo.style.borderColor = isHover ? 'rgba(120,245,255,.65)' : 'rgba(89,227,255,.3)';
          dom.halo.style.transform = isHover ? 'scale(1.08)' : 'scale(0.94)';
        }

        if (hint > 0 && (isTarget || !lit)) {
          const targetBoost = isTarget ? 1 : 0.4;
          const hPulse = 0.5 + 0.5 * Math.sin(t * 5.2 - i * 0.7);
          dom.halo.style.borderColor = `rgba(255,214,110,${(hint * targetBoost * (0.5 + 0.5 * hPulse)).toFixed(3)})`;
          dom.halo.style.transform = `scale(${(isTarget ? 1.28 + 0.4 * hPulse * hint : 1.15).toFixed(3)})`;
          dom.caret.style.opacity = isTarget ? String(clamp(hint * 2, 0, 1)) : '0';
          dom.caret.style.transform = `translate(${(proj.x + shakeX - 22).toFixed(1)}px, ${(proj.y - 126 + 10 * Math.sin(t * 6.5)).toFixed(1)}px)`;
        } else {
          dom.caret.style.opacity = '0';
        }
      }
    }

    const showGuide = hint > 0.01 && ringsVisible && ringFade > 0.2;
    this._dom.guideSvg.style.opacity = showGuide ? String((hint * 0.85).toFixed(3)) : '0';
    if (showGuide) {
      const targetIdx = Math.min(2, Math.max(activeResCount, 0));
      const pts = [];
      if (targetIdx > 0 && this._ringScreen[targetIdx - 1].visible) pts.push(this._ringScreen[targetIdx - 1]);
      for (let k = targetIdx; k < 3; k++) {
        if (this._ringScreen[k].visible) pts.push(this._ringScreen[k]);
      }
      if (pts.length >= 2) {
        let d = `M ${pts[0].x.toFixed(1)} ${(pts[0].y + 58).toFixed(1)}`;
        for (let k = 1; k < pts.length; k++) {
          const a = pts[k - 1];
          const b = pts[k];
          d += ` Q ${((a.x + b.x) * 0.5).toFixed(1)} ${(Math.max(a.y, b.y) + 96).toFixed(1)} ${b.x.toFixed(1)} ${(b.y + 58).toFixed(1)}`;
        }
        this._dom.guidePath.setAttribute('d', d);
        this._dom.guidePath.setAttribute('stroke-dashoffset', (-t * 42).toFixed(1));
      } else {
        this._dom.guidePath.setAttribute('d', '');
      }
    }

    const showBanner =
      mode !== 'interactive'
        ? false
        : (state && state.puzzle ? state.puzzle.active && !state.puzzle.solved : false) || (this._solving && t - this._solveTriggerT < 0.7);
    this._dom.banner.style.display = showBanner ? 'block' : 'none';
    if (showBanner) {
      for (let i = 0; i < 3; i++) {
        const lit = i < activeResCount;
        this._dom.dots[i].style.background = lit ? 'linear-gradient(90deg,#2cf2c9,#ffbe5c)' : 'rgba(89,227,255,.12)';
        this._dom.dots[i].style.borderColor = lit ? '#ffbe5c' : 'rgba(126,232,255,.65)';
        this._dom.dots[i].style.boxShadow = lit ? '0 0 14px rgba(255,190,92,.7)' : 'none';
      }
    }

    // Water shader ripples
    const hitAge = t - this.hitT;
    const ripUniforms = ou.uRipples.value;
    for (let i = 0; i < 8; i++) ripUniforms[i].set(0, 0, -100, 0);
    if (mode === 'cinema') {
      const times = [c1, c2, c3];
      for (let i = 0; i < 3; i++) {
        if (t >= times[i]) ripUniforms[i].set(this.ringPositions[i].x, this.ringPositions[i].z, times[i], 0.9);
      }
    } else {
      const n = Math.min(6, this._ringClickEvents.length);
      for (let i = 0; i < n; i++) {
        const e = this._ringClickEvents[this._ringClickEvents.length - 1 - i];
        ripUniforms[i].set(e.x, e.z, e.t0, 1.0);
      }
    }
    if (hitAge > 0 && hitAge < 2.4) ripUniforms[7].set(this.hitPoint.x, this.hitPoint.z, this.hitT, 0.25);

    // Expanding surface shock rings
    const beats = this.ringBeats;
    for (let i = 0; i < this.shockRings.length; i++) {
      const mesh = this.shockRings[i];
      if (i < beats.length) {
        const b = beats[i];
        const age = t - b.t0;
        if (age > 0 && age < b.dur) {
          mesh.visible = true;
          mesh.position.set(b.x, 0.22, b.z);
          mesh.scale.setScalar(2.6 + age * b.spd);
          mesh.material.uniforms.uColor.value.setHex(b.col);
          mesh.material.uniforms.uOpacity.value = Math.pow(1 - age / b.dur, 2) * 0.65 * b.max;
        } else {
          mesh.visible = false;
        }
      } else {
        const slot = i - beats.length;
        let x = 0;
        let z = 0;
        let t0 = -100;
        let on = false;
        if (mode === 'cinema') {
          const times = [c1, c2, c3];
          if (slot < 3 && t >= times[slot]) {
            t0 = times[slot];
            x = this.ringPositions[slot].x;
            z = this.ringPositions[slot].z;
            on = true;
          }
        } else if (slot < this._ringClickEvents.length) {
          const e = this._ringClickEvents[slot];
          t0 = e.t0;
          x = e.x;
          z = e.z;
          on = true;
        }
        const age = t - t0;
        if (on && age > 0 && age < 2.6) {
          mesh.visible = true;
          mesh.position.set(x, 0.24, z);
          mesh.scale.setScalar(1.5 + age * 10.0);
          mesh.material.uniforms.uColor.value.setHex(0x7ef9d9);
          mesh.material.uniforms.uOpacity.value = Math.pow(1 - age / 2.6, 2) * 0.62;
        } else {
          mesh.visible = false;
        }
      }
    }

    // 10. Finale MC3 exact centered cyan ripple anchor (960, 540, r = 150px) — freezes into icy ring at 67.25s
    const finaleAlpha = smoothstep(15.5, 16.45, t);
    this.finaleAnchor3D.visible = finaleAlpha > 0.01;
    if (this.finaleAnchor3D.visible) {
      this.camera.getWorldDirection(this._v3);
      const D_anchor = 32;
      this.finaleAnchor3D.position.copy(this.camera.position).addScaledVector(this._v3, D_anchor);
      this.finaleAnchor3D.quaternion.copy(this.camera.quaternion);
      this.finaleAnchor3D.scale.setScalar((D_anchor * 150) / (focalPx * 0.97));
      this.finaleAnchor3DU.uTime.value = t;
      this.finaleAnchor3DU.uAlpha.value = finaleAlpha;
    }

    this._dom.finaleSvg.style.opacity = finaleAlpha.toFixed(3);
    this._dom.finaleSvg.style.visibility = finaleAlpha > 0.01 ? 'visible' : 'hidden';
    if (finaleAlpha > 0.01) {
      const frozenStep = Math.max(0, hitAge) * (1 - 0.85 * freezeAmt);
      for (let i = 0; i < this._finaleOuterRings.length; i++) {
        const phase = frozenStep * 52 + i * 54;
        const rr = 150 + (phase % 190);
        const life = 1 - (rr - 150) / 190;
        this._finaleOuterRings[i].setAttribute('r', rr.toFixed(1));
        this._finaleOuterRings[i].setAttribute('stroke-opacity', (life * 0.28).toFixed(3));
      }
    }

    this.prevT = t;
  }

  _ensureResRings() {
    if (this.resRingMeshes) return;
    this.resRingMeshes = [];
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x59e3ff,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const torus = new THREE.Mesh(new THREE.TorusGeometry(1, 0.052, 14, 72), mat);
      torus.renderOrder = 12;
      torus.visible = false;
      this.scene.add(torus);
      this.resRingMeshes.push(torus);
    }
  }

  render(t, dt) {
    this.fx.render(dt !== undefined ? dt : this._lastDt);
  }

  dispose() {
    try {
      this.ctx?.setUnderwater?.(0);
      this.heroStreak?.dispose();
      this.heroPeak?.dispose();
      this._waveDataTex?.dispose();
      this.scene.traverse((obj) => {
        if (obj.geometry && typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
        const mats = obj.material ? (Array.isArray(obj.material) ? obj.material : [obj.material]) : [];
        for (const m of mats) {
          if (m && typeof m.dispose === 'function') m.dispose();
        }
      });
      if (this.pelican && typeof this.pelican.dispose === 'function') this.pelican.dispose();
      if (this.fx && typeof this.fx.dispose === 'function') this.fx.dispose();
      if (this.ctx.renderer && this.ctx.renderer.domElement && this.ctx.renderer.domElement.style) {
        this.ctx.renderer.domElement.style.cursor = '';
      }
    } catch {
      // Best-effort cleanup continues
    }
    if (this.root && this.root.parentNode) this.root.parentNode.removeChild(this.root);
    if (this._styleEl && this._styleEl.parentNode) this._styleEl.parentNode.removeChild(this._styleEl);
  }
}

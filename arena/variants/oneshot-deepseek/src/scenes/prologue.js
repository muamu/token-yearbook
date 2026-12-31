// Token Yearbook 2026 · prologue (global 0.00–17.25 s, localT 0..17.25)
// Blueprint handoff → launch → three impacts (activeDays / sessions / totalToken)
// → wheel dive into a photon ring that hands off to the blackhole chapter.
// Everything is a pure function of localT; all data strings come from ctx.view(lang).

import * as THREE from 'three';
import {
  clamp,
  lerp,
  smoothstep,
  easeOutCubic,
  easeInCubic,
  easeOutBack,
  mulberry32,
  TAU,
  PI,
} from '../shared/utils.js';
import {
  createBackdrop,
  createStarfield,
  glowSprite,
  ringSprite,
  glowTexture,
  ringTexture,
  flareTexture,
  makeCanvasTexture,
} from '../shared/materials.js';
import { createText3D } from '../shared/text3d.js';
import { createPelicanRider, updatePelicanRider } from '../shared/pelican.js';

// ── timeline anchors (localT == global seconds for this chapter) ─────────────
const T_CAM = 3.28; // blueprint lock released (SVG overlay fully clipped at 3.30)
const T_LAUNCH = 4.75; // sub bass enters
const T_HIT1 = 5.62; // emerald wall shatters
const T_RISE1 = 6.25; // digit rise (echoes)
const T_POV = 8.42; // handlebar POV established
const T_HIT2 = 8.72; // amethyst wall shatters toward lens
const T_WARP = 9.25; // warp speed streaks
const T_PULL = 9.9; // POV pulls back
const T_HIT3 = 13.55; // golden arch text shatters → implosion
const T_DIVE = 16.05; // camera dives into the front wheel
const T_END = 17.25;

const W = 1920;
const H = 1080;
const ASPECT = 16 / 9;

const HUB_Y = 0.62;
const HUB_X = 0.98;
const WHEEL_R = 0.62;
const HIT_OFFSET = 1.66; // front tyre leading edge ahead of the rider origin

const COL_EMERALD = '#2cf2c9';
const COL_AMETHYST = '#b48bff';
const COL_GOLD = '#ffbe5c';

// wall / arch layout (world offsets from their anchor x)
const WALL1 = { h: 4.4, y: 2.55, yaw: 0.42, maxW: 8.4 };
const WALL2 = { h: 3.25, y: 2.75, maxW: 12.6, ahead: 2.6 };
const ARCH = { pillarH: 4.5, span: 4.5, textY: 6.35, textX: -0.75, textYaw: 0.42, textH: 3.0, maxW: 10.8 };
const POV_X = 1.15;
const POV_Y = 2.86;

// ── speed profile & travel table ─────────────────────────────────────────────
function speedAt(t) {
  let v = 5.0 * smoothstep(3.25, 4.75, t);
  v += 12.5 * smoothstep(4.75, 5.5, t);
  v -= 6.5 * smoothstep(8.8, 10.0, t);
  v -= 8.4 * smoothstep(10.0, 11.4, t);
  v -= 1.3 * smoothstep(13.9, 15.8, t);
  v -= 1.3 * smoothstep(16.0, 16.65, t);
  return v;
}

const PX_DT = 1 / 240;
const PX_N = Math.ceil((T_END + 0.2) / PX_DT) + 2;
const PX_TAB = new Float64Array(PX_N);
(function buildPx() {
  let x = 0;
  let prev = speedAt(0);
  PX_TAB[0] = 0;
  for (let i = 1; i < PX_N; i++) {
    const v = speedAt(i * PX_DT);
    x += (prev + v) * 0.5 * PX_DT;
    PX_TAB[i] = x;
    prev = v;
  }
})();

function pxAt(t) {
  if (t <= 0) return 0;
  const f = t / PX_DT;
  const i = Math.min(PX_N - 2, Math.floor(f));
  const s = f - i;
  return PX_TAB[i] + (PX_TAB[i + 1] - PX_TAB[i]) * s;
}

const XW1 = pxAt(T_HIT1) + HIT_OFFSET;
const XW2 = pxAt(T_HIT2) + POV_X + WALL2.ahead;
const XA = pxAt(T_HIT3) + HIT_OFFSET;

// ── small math helpers ───────────────────────────────────────────────────────
function gauss(t, c, w) {
  const d = t - c;
  return Math.exp(-(d * d) / (w * w));
}

function h1(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

// PCHIP-style keyframe sampler: writes channels (keys[i][1..]) into out.
function sampleKeysInto(keys, t, out) {
  const n = keys.length;
  const ch = keys[0].length - 1;
  if (t <= keys[0][0]) {
    for (let c = 0; c < ch; c++) out[c] = keys[0][c + 1];
    return;
  }
  if (t >= keys[n - 1][0]) {
    for (let c = 0; c < ch; c++) out[c] = keys[n - 1][c + 1];
    return;
  }
  let i = 0;
  while (i < n - 2 && t > keys[i + 1][0]) i++;
  const k0 = keys[i];
  const k1 = keys[i + 1];
  const h = k1[0] - k0[0];
  const s = (t - k0[0]) / h;
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  for (let c = 0; c < ch; c++) {
    const p0 = k0[c + 1];
    const p1 = k1[c + 1];
    const d = (p1 - p0) / h;
    let m0 = 0;
    let m1 = 0;
    if (i > 0) {
      const dl = (p0 - keys[i - 1][c + 1]) / (k0[0] - keys[i - 1][0]);
      if (dl * d > 0) m0 = (2 * dl * d) / (dl + d);
    }
    if (i + 2 < n) {
      const dr = (keys[i + 2][c + 1] - p1) / (keys[i + 2][0] - k1[0]);
      if (dr * d > 0) m1 = (2 * dr * d) / (dr + d);
    }
    out[c] = h00 * p0 + h10 * h * m0 + h01 * p1 + h11 * h * m1;
  }
}

function prepFade(root) {
  root.traverse((o) => {
    const m = o.material;
    if (!m) return;
    const list = Array.isArray(m) ? m : [m];
    for (const mm of list) {
      if (mm.userData.baseOp === undefined) mm.userData.baseOp = typeof mm.opacity === 'number' ? mm.opacity : 1;
    }
  });
}

// Iterative, allocation-free opacity fade for text trees (hot path: every frame).
const _fadeStack = [];
function fadeTree(root, k) {
  _fadeStack.length = 0;
  _fadeStack.push(root);
  while (_fadeStack.length) {
    const o = _fadeStack.pop();
    const ch = o.children;
    if (ch) for (let i = 0; i < ch.length; i++) _fadeStack.push(ch[i]);
    const m = o.material;
    if (!m) continue;
    if (Array.isArray(m)) {
      for (let i = 0; i < m.length; i++) {
        const mm = m[i];
        if (mm.userData.baseOp === undefined) mm.userData.baseOp = typeof mm.opacity === 'number' ? mm.opacity : 1;
        mm.opacity = mm.userData.baseOp * k;
      }
    } else {
      if (m.userData.baseOp === undefined) m.userData.baseOp = typeof m.opacity === 'number' ? m.opacity : 1;
      m.opacity = m.userData.baseOp * k;
    }
  }
}

// ── shaders ──────────────────────────────────────────────────────────────────
const FOG_GLSL = /* glsl */ `
  float fogFactor(float dist, float density) {
    float fd = dist * density;
    return 1.0 - exp(-fd * fd);
  }
`;

const GROUND_VERT = /* glsl */ `
  varying vec3 vW;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const GROUND_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vW;
  uniform vec3 uCam;
  uniform vec3 uGridCol;
  uniform vec3 uBase;
  uniform vec3 uFogCol;
  uniform float uFogD;
  uniform float uGridAmt;
  ${FOG_GLSL}
  void main() {
    vec2 p = vW.xz;
    vec2 fw = fwidth(p);
    vec2 a1 = p * 0.5;
    vec2 g1 = abs(fract(a1 - 0.5) - 0.5) / max(fwidth(a1), vec2(1e-5));
    float l1 = 1.0 - min(min(g1.x, g1.y), 1.0);
    vec2 a2 = p * 0.1;
    vec2 g2 = abs(fract(a2 - 0.5) - 0.5) / max(fwidth(a2), vec2(1e-5));
    float l2 = 1.0 - min(min(g2.x, g2.y), 1.0);
    float roadMask = smoothstep(4.5, 5.4, abs(vW.z));
    vec2 dc = p - uCam.xz;
    float dist = length(dc);
    float near = exp(-dist * 0.026);
    vec3 col = uBase;
    col += uGridCol * (l1 * 0.26 + l2 * 0.62) * uGridAmt * roadMask * (0.18 + 0.82 * near);
    // soft blueprint sheen hugging the road corridor
    col += uGridCol * 0.05 * uGridAmt * exp(-abs(vW.z) * 0.085) * (0.25 + 0.75 * near);
    col = mix(col, uFogCol, clamp(fogFactor(dist, uFogD), 0.0, 1.0));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const ROAD_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vW;
  uniform vec3 uCam;
  uniform vec3 uDashCol;
  uniform vec3 uEdgeCol;
  uniform vec3 uFogCol;
  uniform float uFogD;
  uniform float uLineAmt;
  ${FOG_GLSL}
  void main() {
    float z = vW.z;
    float x = vW.x;
    float az = abs(z);
    vec3 col = vec3(0.024, 0.036, 0.068) * (0.82 + 0.34 * exp(-az * az * 0.22));
    // subtle transverse drafting ticks on the asphalt
    float fwt = max(fwidth(x), 1e-4);
    float tkm = 1.0 - smoothstep(0.03, 0.03 + fwt, abs(fract(x * 0.25 - 0.5) - 0.5) * 0.25);
    col += uEdgeCol * tkm * 0.05 * smoothstep(1.2, 3.6, az) * uLineAmt;
    // dashed centre line
    float f = fract(x / 4.0);
    float dash = smoothstep(0.0, 0.02, f) * (1.0 - smoothstep(0.5, 0.52, f));
    float fwz = max(fwidth(z), 1e-4);
    float cm = 1.0 - smoothstep(0.055, 0.055 + fwz, az);
    col += uDashCol * dash * cm * 0.62 * uLineAmt;
    // continuous edge lines
    float el = 1.0 - smoothstep(0.05, 0.05 + fwz, abs(az - 4.02));
    col += uEdgeCol * el * 0.78 * uLineAmt;
    float el2 = 1.0 - smoothstep(0.02, 0.02 + fwz, abs(az - 4.2));
    col += uEdgeCol * el2 * 0.34 * uLineAmt;
    // ruler ticks outside the edge line
    float fwx = max(fwidth(x), 1e-4);
    float gx = abs(fract(x - 0.5) - 0.5);
    float tick = 1.0 - smoothstep(0.025, 0.025 + fwx, gx);
    float tmask = smoothstep(4.24, 4.3, az) * (1.0 - smoothstep(4.42, 4.46, az));
    col += uEdgeCol * tick * tmask * 0.5 * uLineAmt;
    vec2 dc = vW.xz - uCam.xz;
    col = mix(col, uFogCol, clamp(fogFactor(length(dc), uFogD), 0.0, 1.0));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const SPARK_VERT = /* glsl */ `
  attribute vec3 aP0;
  attribute vec3 aV;
  attribute vec4 aSeed;
  uniform float uT;
  uniform float uK;
  uniform float uG;
  uniform float uScale;
  uniform float uOn;
  varying float vA;
  varying float vMix;
  void main() {
    float t = max(uT, 0.0);
    float e = (1.0 - exp(-uK * t)) / uK;
    vec3 p = aP0 + aV * e + vec3(0.0, -uG / uK, 0.0) * (t - e);
    float life = aSeed.y;
    float a = smoothstep(0.0, 0.025, t) * (1.0 - smoothstep(life * 0.5, life, t));
    if (uT <= 0.0 || uT >= life) a = 0.0;
    a *= uOn;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float dist = max(-mv.z, 0.35);
    gl_PointSize = clamp(aSeed.x * uScale / dist, 1.0, 46.0) * (0.65 + 0.35 * a);
    vA = a;
    vMix = aSeed.w;
    gl_Position = projectionMatrix * mv;
  }
`;

const SPARK_FRAG = /* glsl */ `
  precision highp float;
  varying float vA;
  varying float vMix;
  uniform vec3 uColA;
  uniform vec3 uColB;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float d = length(q) * 2.0;
    float core = exp(-d * d * 4.6);
    float a = core * vA;
    if (a < 0.003) discard;
    vec3 c = mix(uColA, uColB, clamp(vMix * core + (1.0 - core) * 0.25 * vMix, 0.0, 1.0));
    gl_FragColor = vec4(c * (0.75 + 0.65 * core), a);
  }
`;

const IMPLODE_VERT = /* glsl */ `
  attribute vec3 aStart;
  attribute vec4 aSeed; // x delay, y duration, z swirl radius, w size
  attribute vec4 aOrb;  // x angle0, y swirl turns, z speed, w tint
  uniform float uT;
  uniform vec3 uHub;
  uniform float uScale;
  uniform float uOn;
  varying float vA;
  varying float vTint;
  void main() {
    float u = clamp((uT - aSeed.x) / max(aSeed.y, 0.05), 0.0, 1.0);
    float e = pow(max(u, 1e-4), 1.65);
    vec3 dir = uHub - aStart;
    float len = max(length(dir), 1e-3);
    vec3 dn = dir / len;
    vec3 e1 = normalize(cross(dn, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0));
    vec3 e2 = cross(dn, e1);
    float ang = aOrb.x + aOrb.y * (0.3 + 1.7 * u);
    float rad = aSeed.z * pow(max(sin(3.14159265 * u), 0.0), 0.85) * (1.0 - 0.5 * u);
    vec3 p = mix(aStart, uHub, e) + (e1 * cos(ang) + e2 * sin(ang)) * rad;
    float a = smoothstep(0.0, 0.07, u) * (1.0 - smoothstep(0.86, 1.0, u));
    if (uT <= 0.0 || u >= 1.0) a = 0.0;
    a *= uOn;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float dist = max(-mv.z, 0.25);
    gl_PointSize = clamp(aSeed.w * uScale / dist, 1.0, 96.0) * (0.7 + 0.3 * (1.0 - u));
    vA = a;
    vTint = aOrb.w;
    gl_Position = projectionMatrix * mv;
  }
`;

const IMPLODE_FRAG = /* glsl */ `
  precision highp float;
  varying float vA;
  varying float vTint;
  uniform vec3 uColA;
  uniform vec3 uColB;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float d = length(q) * 2.0;
    float core = exp(-d * d * 4.2);
    float a = core * vA;
    if (a < 0.003) discard;
    vec3 c = mix(uColA, uColB, clamp(vTint * 0.55 + core * 0.45, 0.0, 1.0));
    gl_FragColor = vec4(c * (0.8 + 0.6 * core), a);
  }
`;

const MOTE_VERT = /* glsl */ `
  attribute vec4 aSeed; // phase x, y, z, size
  uniform float uTime;
  uniform float uScale;
  uniform float uOn;
  varying float vA;
  void main() {
    vec3 p = position + vec3(
      sin(uTime * 0.31 + aSeed.x * 6.2831),
      sin(uTime * 0.23 + aSeed.y * 6.2831) * 0.8,
      cos(uTime * 0.27 + aSeed.z * 6.2831)
    ) * (0.35 + aSeed.w * 0.55);
    float tw = 0.62 + 0.38 * sin(uTime * 1.9 + aSeed.x * 40.0);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float dist = max(-mv.z, 0.4);
    gl_PointSize = clamp((2.6 + aSeed.w * 6.0) * uScale / dist, 1.0, 11.0);
    vA = tw * uOn;
    gl_Position = projectionMatrix * mv;
  }
`;

const MOTE_FRAG = /* glsl */ `
  precision highp float;
  varying float vA;
  uniform vec3 uCol;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float d = length(q) * 2.0;
    float core = exp(-d * d * 5.0);
    float a = core * vA;
    if (a < 0.004) discard;
    gl_FragColor = vec4(uCol * (0.8 + 0.7 * core), a);
  }
`;

// Hub-attached warp spiral (rider local space, faces +Z): darkening core + relativistic arms.
const WARP_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uAmt;
  uniform float uCore;
  uniform float uBright;
  uniform vec3 uHot;
  uniform vec3 uAmber;
  uniform vec3 uCool;
  uniform vec3 uDark;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float ang = atan(p.y, p.x);
    float R = max(uCore, 0.025);
    float inCore = 1.0 - smoothstep(R - 0.008, R + 0.005, r);
    float lr = log(max(r, 1e-3));
    float sp = 0.5 + 0.5 * sin(ang * 3.0 + lr * 11.0 - uTime * 12.0);
    float arms = pow(max(sp, 0.0), 7.0);
    float sp2 = 0.5 + 0.5 * sin(ang * 6.0 - lr * 7.0 - uTime * 8.5);
    float fine = pow(max(sp2, 0.0), 7.0) * 0.6;
    float env = smoothstep(R, R + 0.05, r) * (1.0 - smoothstep(0.3, 0.9, r));
    float d = r - (R + 0.022);
    float ring = exp(-(d * d) / 0.00028);
    float ring2 = exp(-(d * d) / 0.000022);
    float halo = exp(-max(r - R, 0.0) * 10.0) * 0.26;
    float fs = abs(fract(ang / 6.2831853 * 28.0 + uTime * 0.55) - 0.5) * 2.0;
    float smear = smoothstep(0.8, 1.0, fs) * 0.26 * smoothstep(R, R + 0.06, r) * (1.0 - smoothstep(0.42, 0.95, r));
    vec3 glow = uHot * (ring * 0.9 + ring2 * 1.05) + uAmber * (halo + (arms * 0.72 + fine * 0.8) * env) + uCool * smear;
    float glowA = clamp(max(ring * 0.95 + ring2, max(halo * 0.5, max((arms * 0.72 + fine * 0.8) * env, smear))), 0.0, 1.0) * (1.0 - smoothstep(0.58, 0.98, r));
    float alpha = max(inCore, glowA * 0.82) * uAmt;
    vec3 col = mix(glow, uDark, inCore);
    gl_FragColor = vec4(col * uBright, alpha);
  }
`;

// Camera-attached finale: dark core + photon ring + lensed streaks.
const FINALE_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uCore;
  uniform float uBright;
  uniform float uLine;
  uniform float uAlpha;
  uniform float uStreak;
  uniform vec3 uHot;
  uniform vec3 uAmber;
  uniform vec3 uCool;
  uniform vec3 uDark;
  float h11(float n) {
    return fract(sin(n * 127.1 + 31.7) * 43758.5453);
  }
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float ang = atan(p.y, p.x);
    float R = max(uCore, 0.0005);
    float Rp = max(uCore, 0.03);
    float inCore = 1.0 - smoothstep(R - 0.006, R + 0.004, r);
    // hot photon ring hugging the shadow
    float d = r - (R + 0.009);
    float ring = exp(-(d * d) / 0.00032);
    float ring2 = exp(-(d * d) / 0.00002);
    // inner lensed photon sub-ring
    float di = r - Rp * 0.80;
    float inner = exp(-(di * di) / 0.000035) * 0.3 * smoothstep(0.03, 0.08, uCore);
    // amber halo (kept tight so the frame stays dark around the shadow)
    float dh = max(r - R, 0.0);
    float halo = (exp(-dh * 10.0) * 0.5 + exp(-dh * 4.0) * 0.11) * smoothstep(0.015, 0.085, uCore);
    // radial streaks
    float sa = ang / 6.2831853;
    float hs = h11(floor(sa * 110.0) + 3.0);
    float fr = abs(fract(sa * 110.0 + hs * 3.0) - 0.5) * 2.0;
    float ray = smoothstep(0.84, 1.0, fr) * step(0.52, hs);
    float env = smoothstep(Rp * 0.98, Rp * 1.16, r) * (1.0 - smoothstep(Rp * 1.2, Rp * 2.7, r));
    vec3 rayCol = mix(uCool, uAmber, step(0.8, hs));
    // faint lensed spokes inside the shadow (wheel memory)
    float fs = abs(fract(sa * 28.0 + uTime * 0.04) - 0.5) * 2.0;
    float spoke = smoothstep(0.8, 1.0, fs) * 0.3;
    float envIn = smoothstep(Rp * 0.3, Rp * 0.42, r) * (1.0 - smoothstep(Rp * 0.7, Rp * 0.8, r)) * smoothstep(0.035, 0.09, uCore);
    // thin horizontal lensed line
    float ly = p.y - 0.012 * cos(p.x / Rp * 1.5);
    float line = exp(-(ly * ly) / 0.000045) * (1.0 - smoothstep(R * 0.8, R * 1.06, abs(p.x))) * uLine;
    vec3 darkCol = mix(uDark, uDark * 2.0 + vec3(0.012, 0.008, 0.004), smoothstep(R * 0.15, R, r));
    vec3 glow = uHot * (ring * 1.0 + ring2 * 1.2 + inner + line * 1.25)
      + uAmber * (halo + ray * env * 0.8 * uStreak + spoke * envIn)
      + rayCol * ray * env * 0.7 * uStreak;
    float glowA = max(ring * 1.05 + ring2, max(halo * 0.95, max(ray * env * 0.7 * uStreak, max(spoke * envIn, line))));
    glowA = clamp(glowA, 0.0, 1.0) * (1.0 - smoothstep(0.58, 0.98, r));
    float alpha = max(inCore, glowA * 0.92);
    vec3 col = mix(glow, darkCol, inCore);
    gl_FragColor = vec4(col * uBright, alpha * uAlpha);
  }
`;

const ORBIT_VERT = /* glsl */ `
  attribute vec4 aOrb; // angle, radius factor, speed, size
  uniform float uTime;
  uniform float uCore;
  uniform float uAmt;
  uniform float uScale;
  varying float vA;
  void main() {
    float a = aOrb.x + uTime * aOrb.z;
    float rr = max(uCore, 0.03) * aOrb.y;
    vec2 q = vec2(cos(a), sin(a) * 0.94) * rr;
    float tilt = 0.35;
    vec2 t = vec2(q.x * cos(tilt) - q.y * sin(tilt), q.x * sin(tilt) + q.y * cos(tilt));
    vec3 p = vec3(t.x, t.y * 0.86, 0.012);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp(aOrb.w * uScale * rr / max(-mv.z, 0.5), 1.0, 13.0);
    vA = uAmt * (0.55 + 0.45 * sin(uTime * 6.0 + aOrb.x * 9.0));
    gl_Position = projectionMatrix * mv;
  }
`;

const ORBIT_FRAG = /* glsl */ `
  precision highp float;
  varying float vA;
  uniform vec3 uCol;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float d = length(q) * 2.0;
    float core = exp(-d * d * 4.5);
    float a = core * vA;
    if (a < 0.004) discard;
    gl_FragColor = vec4(uCol * (0.9 + 0.8 * core), a);
  }
`;

const VEIL_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uVeil;
  uniform float uWarm;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float a = (1.0 - smoothstep(0.2, 0.56, r)) * uVeil;
    vec3 col = mix(vec3(0.008, 0.006, 0.005), vec3(0.075, 0.04, 0.016) * uWarm, smoothstep(0.08, 0.3, r) * (1.0 - smoothstep(0.3, 0.56, r)));
    gl_FragColor = vec4(col, a);
  }
`;

// ── shard systems ────────────────────────────────────────────────────────────
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _ax = new THREE.Vector3();
const _m = new THREE.Matrix4();

function makeShardMesh(count, material) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, count);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, _m.makeScale(0, 0, 0));
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

// Ballistic shard field (burst impacts).
function createBurstShards({ count, seed, material, origin, bias, build }) {
  const rng = mulberry32(seed);
  const n = count;
  const p0 = new Float32Array(n * 3);
  const v0 = new Float32Array(n * 3);
  const axis = new Float32Array(n * 3);
  const spin = new Float32Array(n);
  const size = new Float32Array(n * 3);
  const life = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const s = build(rng, i, origin);
    p0[i * 3] = s.p[0];
    p0[i * 3 + 1] = s.p[1];
    p0[i * 3 + 2] = s.p[2];
    const u = rng() * 2 - 1;
    const th = rng() * TAU;
    const r = Math.sqrt(1 - u * u);
    axis[i * 3] = Math.cos(th) * r;
    axis[i * 3 + 1] = u;
    axis[i * 3 + 2] = Math.sin(th) * r;
    v0[i * 3] = bias[0] * (bias[3] + (bias[4] - bias[3]) * rng()) + s.rad[0] * (0.3 + 0.7 * rng()) + (bias[5] || 0) * (0.4 + 0.6 * rng());
    v0[i * 3 + 1] = s.rad[1] * (0.3 + 0.7 * rng()) + (bias[1] + (bias[2] - bias[1]) * rng());
    v0[i * 3 + 2] = bias[6] * (bias[7] + (bias[8] - bias[7]) * rng()) + s.rad[2] * (0.3 + 0.7 * rng());
    spin[i] = (rng() < 0.5 ? -1 : 1) * (2.5 + rng() * 8.5);
    size[i * 3] = s.s[0];
    size[i * 3 + 1] = s.s[1];
    size[i * 3 + 2] = s.s[2];
    life[i] = s.life;
  }
  const mesh = makeShardMesh(n, material);
  const sys = { mesh, n, p0, v0, axis, spin, size, life, k: 0.8, g: 8.5 };
  sys.update = (dt) => {
    const k = sys.k;
    const ek = (1 - Math.exp(-k * Math.max(dt, 0))) / k;
    const gk = sys.g / k;
    for (let i = 0; i < n; i++) {
      let f = 0;
      if (dt > 0 && dt < life[i]) f = 1 - smoothstep(life[i] * 0.62, life[i], dt);
      if (f <= 0.002) {
        _m.makeScale(0, 0, 0);
        mesh.setMatrixAt(i, _m);
        continue;
      }
      const i3 = i * 3;
      let y = p0[i3 + 1] + (v0[i3 + 1] + gk) * ek - gk * dt;
      if (y < 0.07) y = 0.07;
      _p.set(p0[i3] + v0[i3] * ek, y, p0[i3 + 2] + v0[i3 + 2] * ek);
      _ax.set(axis[i3], axis[i3 + 1], axis[i3 + 2]);
      _q.setFromAxisAngle(_ax, spin[i] * dt);
      _s.set(size[i3] * f, size[i3 + 1] * f, size[i3 + 2] * f);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  return sys;
}

function createSparkBurst(o) {
  const rng = mulberry32(o.seed || 1);
  const n = o.count || 300;
  const p0 = new Float32Array(n * 3);
  const v = new Float32Array(n * 3);
  const seed = new Float32Array(n * 4);
  const ox = o.origin[0];
  const oy = o.origin[1];
  const oz = o.origin[2];
  const bd = o.biasDir || [0, 0, 1];
  for (let i = 0; i < n; i++) {
    const u = rng() * 2 - 1;
    const th = rng() * TAU;
    const s = Math.sqrt(1 - u * u);
    const rx = Math.cos(th) * s;
    const ry = u;
    const rz = Math.sin(th) * s;
    const sc = (o.scatter ?? 0.5) * Math.cbrt(rng());
    p0[i * 3] = ox + rx * sc;
    p0[i * 3 + 1] = oy + ry * sc * 0.8;
    p0[i * 3 + 2] = oz + rz * sc;
    const bs = o.biasMin + (o.biasMax - o.biasMin) * rng();
    const ss = o.spreadMin + (o.spreadMax - o.spreadMin) * rng() * (0.4 + 0.6 * rng());
    v[i * 3] = bd[0] * bs + rx * ss;
    v[i * 3 + 1] = bd[1] * bs + ry * ss + (o.upMin + (o.upMax - o.upMin) * rng());
    v[i * 3 + 2] = bd[2] * bs + rz * ss;
    seed[i * 4] = o.sizeMin + (o.sizeMax - o.sizeMin) * rng() * rng();
    seed[i * 4 + 1] = o.lifeMin + (o.lifeMax - o.lifeMin) * rng();
    seed[i * 4 + 2] = rng() * TAU;
    seed[i * 4 + 3] = rng();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute('aP0', new THREE.BufferAttribute(p0, 3));
  geo.setAttribute('aV', new THREE.BufferAttribute(v, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uT: { value: -1 },
      uK: { value: o.drag ?? 1.15 },
      uG: { value: o.gravity ?? 8.5 },
      uScale: { value: 1400 },
      uOn: { value: 1 },
      uColA: { value: new THREE.Color(o.colorA || '#ffffff') },
      uColB: { value: new THREE.Color(o.colorB || '#2cf2c9') },
    },
    vertexShader: SPARK_VERT,
    fragmentShader: SPARK_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 12;
  return { points, mat };
}

// ─────────────────────────────────────────────────────────────────────────────
export function createPrologue(ctx) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x081326, 0.0085);

  const camera = new THREE.PerspectiveCamera(42, ASPECT, 0.1, 420);
  camera.position.set(0, 1.55, 8.18);
  camera.lookAt(0, 1.55, 0);
  scene.add(camera);

  const FOG_COL = new THREE.Color('#081326');
  const FOG_D = 0.0085;

  // ── backdrop & stars ───────────────────────────────────────────────────────
  const backdrop = createBackdrop({ top: '#0c2548', bottom: '#040b18', accent: '#3d7ad4', accentStrength: 0.2, radius: 260 });
  backdrop.renderOrder = -100;
  scene.add(backdrop);
  const backdropU = backdrop.material.uniforms;

  const stars = createStarfield({
    count: 1100,
    radius: 150,
    innerRadius: 45,
    seed: 20260,
    size: 2.3,
    opacity: 0.8,
    color: '#cfe0ff',
    accent: '#ffe2b0',
    accentChance: 0.14,
    twinkle: 0.35,
  });
  scene.add(stars);
  const starsU = stars.material.uniforms;

  const PH = {
    blue: { top: new THREE.Color('#0c2548'), bot: new THREE.Color('#040b18'), acc: new THREE.Color('#3d7ad4'), str: 0.21 },
    emer: { top: new THREE.Color('#05182a'), bot: new THREE.Color('#02070e'), acc: new THREE.Color('#2cf2c9'), str: 0.125 },
    ame: { top: new THREE.Color('#0d1032'), bot: new THREE.Color('#03040c'), acc: new THREE.Color('#b48bff'), str: 0.17 },
    gold: { top: new THREE.Color('#161022'), bot: new THREE.Color('#070506'), acc: new THREE.Color('#ffbe5c'), str: 0.17 },
  };
  const _cTop = new THREE.Color();
  const _cBot = new THREE.Color();
  const _cAcc = new THREE.Color();

  // ── lights ─────────────────────────────────────────────────────────────────
  const hemi = new THREE.HemisphereLight(0xa8c8ff, 0x0a1224, 0.5);
  scene.add(hemi);
  const keyLight = new THREE.DirectionalLight(0xfff0d8, 1.65);
  keyLight.position.set(1.5, 8, 8);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x6fc8ff, 0.8);
  rimLight.position.set(-6, 4.5, -7);
  scene.add(rimLight);

  // ── world (ground, road, beams, walls, arch) ───────────────────────────────
  const world = new THREE.Group();
  scene.add(world);
  const fxWorld = new THREE.Group();
  scene.add(fxWorld);

  // ground
  const groundMat = new THREE.ShaderMaterial({
    uniforms: {
      uCam: { value: new THREE.Vector3() },
      uGridCol: { value: new THREE.Color('#3f86d6') },
      uBase: { value: new THREE.Color('#03080f') },
      uFogCol: { value: FOG_COL },
      uFogD: { value: FOG_D },
      uGridAmt: { value: 1.0 },
    },
    vertexShader: GROUND_VERT,
    fragmentShader: GROUND_FRAG,
    depthWrite: true,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(320, 300), groundMat);
  ground.rotation.x = -PI / 2;
  ground.position.set(80, -0.03, 0);
  world.add(ground);

  // road
  const roadMat = new THREE.ShaderMaterial({
    uniforms: {
      uCam: { value: new THREE.Vector3() },
      uDashCol: { value: new THREE.Color('#ffe6c0') },
      uEdgeCol: { value: new THREE.Color('#59e3ff') },
      uFogCol: { value: FOG_COL },
      uFogD: { value: FOG_D },
      uLineAmt: { value: 0.9 },
    },
    vertexShader: GROUND_VERT,
    fragmentShader: ROAD_FRAG,
  });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(200, 8.9), roadMat);
  road.rotation.x = -PI / 2;
  road.position.set(72, 0.0, 0);
  world.add(road);

  // light pillars along the road
  const beamTex = makeCanvasTexture(16, 128, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.82, 'rgba(255,255,255,0.85)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    const g2 = c.createLinearGradient(0, 0, w, 0);
    g2.addColorStop(0, 'rgba(0,0,0,1)');
    g2.addColorStop(0.5, 'rgba(0,0,0,0)');
    g2.addColorStop(1, 'rgba(0,0,0,1)');
    c.globalCompositeOperation = 'destination-out';
    c.fillStyle = g2;
    c.fillRect(0, 0, w, h);
  });
  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTex,
    color: new THREE.Color('#7fb8ff'),
    transparent: true,
    opacity: 0.2,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide,
  });
  const beams = [];
  {
    const rng = mulberry32(4411);
    const xs = [15, 27, 41, 55, 70, 86, 101, 116, 130, 144];
    for (let i = 0; i < xs.length; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const b = new THREE.Mesh(new THREE.PlaneGeometry(0.9 + rng() * 0.8, 20 + rng() * 8), beamMat.clone());
      b.position.set(xs[i], 9.5, side * (8.5 + rng() * 5.5));
      b.rotation.y = side * -0.35;
      b.renderOrder = 1;
      beams.push(b);
      world.add(b);
    }
  }

  // ── rider ──────────────────────────────────────────────────────────────────
  const rider = createPelicanRider({ pose: 'bicycle' });
  scene.add(rider);
  const riderU = rider.userData;

  // ── locale / text ──────────────────────────────────────────────────────────
  let curLang = ctx.lang || 'zh';
  const view0 = ctx.view(curLang);

  const wall1Text = createText3D(view0.activeDays, {
    height: WALL1.h,
    depth: 0.6,
    layers: 12,
    gradient: ['#c8fff2', '#17d6b0'],
    stroke: '#8ff5e0',
    strokeWidth: 0.045,
    sideColor: '#054d41',
    sideBright: '#1cc9a6',
    glowColor: COL_EMERALD,
    glowOpacity: 0.2,
    weight: 900,
    letterSpacing: 8,
  });
  wall1Text.position.set(XW1, WALL1.y, 0);
  wall1Text.rotation.y = -PI / 2 + WALL1.yaw;
  world.add(wall1Text);

  const wall2Text = createText3D(view0.sessions, {
    height: WALL2.h,
    depth: 0.55,
    layers: 12,
    gradient: ['#dccbff', '#9869f2'],
    stroke: '#d6c2ff',
    strokeWidth: 0.045,
    sideColor: '#2f1a63',
    sideBright: '#8a60e6',
    glowColor: COL_AMETHYST,
    glowOpacity: 0.22,
    weight: 900,
    letterSpacing: 4,
  });
  wall2Text.position.set(XW2, WALL2.y, 0);
  wall2Text.rotation.y = -PI / 2;
  world.add(wall2Text);

  const archText = createText3D(view0.totalToken, {
    height: ARCH.textH,
    depth: 0.46,
    layers: 12,
    gradient: ['#ffeecb', '#ffbc58'],
    stroke: '#ffe2a8',
    strokeWidth: 0.045,
    sideColor: '#663a10',
    sideBright: '#d9993f',
    glowColor: COL_GOLD,
    glowOpacity: 0.2,
    weight: 900,
    letterSpacing: 6,
  });
  archText.position.set(XA + ARCH.textX, ARCH.textY, 0);
  archText.rotation.y = -PI / 2 + ARCH.textYaw;
  world.add(archText);

  const echoGroup = new THREE.Group();
  world.add(echoGroup);
  const echoes = [];
  for (let i = 0; i < 3; i++) {
    const e = createText3D(view0.activeDays, {
      height: 1.25,
      depth: 0.1,
      layers: 5,
      gradient: ['#e2fff9', '#7ff5dd'],
      stroke: '#b8fff0',
      strokeWidth: 0.04,
      sideColor: '#0a5a4c',
      sideBright: '#23c9a8',
      glowColor: COL_EMERALD,
      glowOpacity: 0.3,
      weight: 900,
      letterSpacing: 6,
    });
    e.rotation.y = 0.42;
    echoGroup.add(e);
    echoes.push(e);
  }

  function fitText(group, maxW) {
    const w = group.userData.width || 1;
    const s = Math.min(1, maxW / w);
    group.scale.setScalar(s);
  }
  fitText(wall1Text, WALL1.maxW);
  fitText(wall2Text, WALL2.maxW);
  fitText(archText, ARCH.maxW);
  prepFade(wall1Text);
  prepFade(wall2Text);
  prepFade(archText);
  for (const e of echoes) prepFade(e);

  function refreshLocale(lang) {
    const v = ctx.view(lang);
    wall1Text.userData.setText(v.activeDays);
    fitText(wall1Text, WALL1.maxW);
    wall2Text.userData.setText(v.sessions);
    fitText(wall2Text, WALL2.maxW);
    archText.userData.setText(v.totalToken);
    fitText(archText, ARCH.maxW);
    for (const e of echoes) e.userData.setText(v.activeDays);
    prepFade(wall1Text);
    prepFade(wall2Text);
    prepFade(archText);
    for (const e of echoes) prepFade(e);
    curLang = lang;
  }

  // ── wall glows / rings / flashes ───────────────────────────────────────────
  const wall1Glow = glowSprite({ color: COL_EMERALD, size: 10, opacity: 0 });
  wall1Glow.position.set(XW1, WALL1.y, 0.2);
  wall1Glow.renderOrder = 3;
  world.add(wall1Glow);

  const wall2Glow = glowSprite({ color: COL_AMETHYST, size: 9, opacity: 0 });
  wall2Glow.position.set(XW2, WALL2.y, 0.1);
  wall2Glow.renderOrder = 3;
  world.add(wall2Glow);

  const archGlow = glowSprite({ color: COL_GOLD, size: 12, opacity: 0 });
  archGlow.position.set(XA + ARCH.textX, ARCH.textY, 0.1);
  archGlow.renderOrder = 3;
  world.add(archGlow);

  // ── impact 1: emerald ──────────────────────────────────────────────────────
  const HIT1 = [XW1, 0.82, 0.0];
  const shardMat1 = new THREE.MeshStandardMaterial({
    color: '#8df2da',
    emissive: new THREE.Color('#19c9a8'),
    emissiveIntensity: 0.72,
    roughness: 0.2,
    metalness: 0.25,
    transparent: true,
    opacity: 0.94,
    flatShading: true,
  });
  const w1c = Math.cos(-PI / 2 + WALL1.yaw);
  const w1s = Math.sin(-PI / 2 + WALL1.yaw);
  const shards1 = createBurstShards({
    count: 250,
    seed: 5621,
    material: shardMat1,
    origin: HIT1,
    // bias: [dirX, upMin, upMax, bMin, bMax, backX, dirZ, zMin, zMax]
    bias: [-1, 1.5, 6.5, 1.5, 8.0, 2.2, 1, 0.4, 5.5],
    build: (rng, i, org) => {
      const w = wall1Text.userData.width * wall1Text.scale.x;
      const h = wall1Text.userData.height * wall1Text.scale.y;
      const xl = (rng() - 0.5) * w * 0.92;
      const yl = (rng() - 0.5) * h * 0.52;
      const px = XW1 + w1c * xl;
      const pz = -w1s * xl;
      const py = WALL1.y + yl;
      const dx = px - org[0];
      const dy = py - org[1];
      const dz = pz - org[2];
      const dl = Math.max(0.4, Math.sqrt(dx * dx + dy * dy + dz * dz));
      const s = 0.1 + rng() * rng() * 0.34;
      return {
        p: [px, py, pz],
        rad: [(dx / dl) * 7.5, (dy / dl) * 7.5 + 1.2, (dz / dl) * 6.5],
        s: [s * (0.7 + rng() * 0.9), s * (0.7 + rng() * 0.9), s * 0.2],
        life: 1.5 + rng() * 1.1,
      };
    },
  });
  fxWorld.add(shards1.mesh);

  const sparks1 = createSparkBurst({
    count: 440,
    seed: 5622,
    origin: HIT1,
    biasDir: [-0.8, 0.3, 0.5],
    biasMin: 2.0,
    biasMax: 10.0,
    spreadMin: 1.5,
    spreadMax: 8.0,
    upMin: 0.8,
    upMax: 5.0,
    scatter: 1.2,
    sizeMin: 0.03,
    sizeMax: 0.11,
    lifeMin: 0.7,
    lifeMax: 1.7,
    drag: 1.3,
    gravity: 7.5,
    colorA: '#c8fff4',
    colorB: '#2cf2c9',
  });
  fxWorld.add(sparks1.points);

  const ring1 = ringSprite({ color: '#7ff5df', size: 1, opacity: 0 });
  ring1.position.set(XW1 - 0.05, 1.5, 0.1);
  ring1.renderOrder = 14;
  fxWorld.add(ring1);
  const ring1b = ringSprite({ color: COL_EMERALD, size: 1, opacity: 0 });
  ring1b.position.set(XW1 - 0.05, 1.5, 0.1);
  ring1b.renderOrder = 13;
  fxWorld.add(ring1b);
  const flash1 = glowSprite({ color: '#5ff0d4', size: 1, opacity: 0 });
  flash1.position.set(XW1 - 0.4, 1.05, 0.3);
  flash1.renderOrder = 15;
  fxWorld.add(flash1);

  // ── impact 2: amethyst ─────────────────────────────────────────────────────
  const HIT2 = [XW2 - 0.2, 2.5, 0.0];
  const shardMat2 = new THREE.MeshStandardMaterial({
    color: '#d2bcff',
    emissive: new THREE.Color('#8350ea'),
    emissiveIntensity: 1.0,
    roughness: 0.18,
    metalness: 0.25,
    transparent: true,
    opacity: 0.94,
    flatShading: true,
  });
  const shards2 = createBurstShards({
    count: 260,
    seed: 8721,
    material: shardMat2,
    origin: HIT2,
    bias: [-1, -0.3, 4.5, 8.0, 22.0, 0, 1, -4.0, 4.0],
    build: (rng) => {
      const w = wall2Text.userData.width * wall2Text.scale.x;
      const h = wall2Text.userData.height * wall2Text.scale.y;
      const xl = (rng() - 0.5) * w * 0.92;
      const yl = (rng() - 0.5) * h * 0.58;
      const s = 0.09 + rng() * rng() * 0.3;
      // spread shards between the wall and 2.4 units ahead so the pass-by lasts longer
      const ahead = rng() * rng() * 2.4;
      return {
        p: [XW2 - 0.1 + ahead, WALL2.y + yl, xl],
        rad: [(rng() - 0.5) * 3.5, (rng() - 0.5) * 4.5 + 1.2, (xl / Math.max(1, w * 0.5)) * 4.8],
        s: [s * (0.7 + rng() * 0.9), s * (0.7 + rng() * 0.9), s * 0.2],
        life: 0.5 + rng() * 0.55,
      };
    },
  });
  fxWorld.add(shards2.mesh);

  const sparks2 = createSparkBurst({
    count: 460,
    seed: 8722,
    origin: [XW2 - 0.3, 2.55, 0],
    biasDir: [-1, 0.04, 0],
    biasMin: 6.0,
    biasMax: 26.0,
    spreadMin: 1.5,
    spreadMax: 6.5,
    upMin: -1.0,
    upMax: 2.2,
    scatter: 2.6,
    sizeMin: 0.025,
    sizeMax: 0.13,
    lifeMin: 0.35,
    lifeMax: 0.8,
    drag: 1.1,
    gravity: 2.0,
    colorA: '#e8dcff',
    colorB: '#a97cf7',
  });
  fxWorld.add(sparks2.points);

  const ring2 = ringSprite({ color: '#c9aeff', size: 1, opacity: 0 });
  ring2.position.set(XW2 - 0.4, 2.5, 0.1);
  ring2.renderOrder = 14;
  fxWorld.add(ring2);
  const flash2 = glowSprite({ color: '#d2b8ff', size: 1, opacity: 0 });
  flash2.position.set(XW2 - 1.1, 2.5, 0.2);
  flash2.renderOrder = 15;
  fxWorld.add(flash2);

  // electric arcs crawling over the amethyst digits
  const ARC_N = 9;
  const ARC_SEG = 9;
  const arcPos = new Float32Array(ARC_N * ARC_SEG * 2 * 3);
  const arcGeo = new THREE.BufferGeometry();
  arcGeo.setAttribute('position', new THREE.BufferAttribute(arcPos, 3));
  const arcMat = new THREE.LineBasicMaterial({
    color: new THREE.Color('#e0ccff'),
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const arcs = new THREE.LineSegments(arcGeo, arcMat);
  arcs.frustumCulled = false;
  arcs.renderOrder = 11;
  world.add(arcs);
  const arcGlows = [];
  for (let i = 0; i < 4; i++) {
    const g = glowSprite({ color: '#d9c4ff', size: 1.5, opacity: 0 });
    g.renderOrder = 11;
    world.add(g);
    arcGlows.push(g);
  }

  // ── impact 3: arch + gold ──────────────────────────────────────────────────
  const arch = new THREE.Group();
  arch.position.set(XA, 0, 0);
  world.add(arch);
  const goldMetal = new THREE.MeshStandardMaterial({
    color: '#f0b85c',
    metalness: 0.55,
    roughness: 0.52,
    emissive: new THREE.Color('#9c6018'),
    emissiveIntensity: 0.58,
  });
  const goldDark = new THREE.MeshStandardMaterial({
    color: '#a8762e',
    metalness: 0.55,
    roughness: 0.56,
    emissive: new THREE.Color('#5a340e'),
    emissiveIntensity: 0.6,
  });
  const goldTrimMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ffe0a0'),
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  {
    for (const s of [-1, 1]) {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.82, ARCH.pillarH, 0.86), goldMetal);
      pil.position.set(0, ARCH.pillarH / 2, s * ARCH.span);
      arch.add(pil);
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.4, 1.45), goldDark);
      base.position.set(0, 0.2, s * ARCH.span);
      arch.add(base);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.36, 1.32), goldMetal);
      cap.position.set(0, ARCH.pillarH - 0.14, s * ARCH.span);
      arch.add(cap);
      // glowing inner strips on each pillar
      for (const dy of [0.44, -0.44]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, ARCH.pillarH - 1.2, 0.06), goldTrimMat);
        strip.position.set(dy, ARCH.pillarH / 2 - 0.05, s * (ARCH.span - 0.46));
        arch.add(strip);
      }
      const capGlow = glowSprite({ color: COL_GOLD, size: 1.5, opacity: 0.22 });
      capGlow.position.set(0, ARCH.pillarH - 0.1, s * ARCH.span);
      arch.add(capGlow);
    }
    // segmental arch
    const archGeo = new THREE.TorusGeometry(ARCH.span, 0.36, 12, 60, PI);
    const archMesh = new THREE.Mesh(archGeo, goldMetal);
    archMesh.rotation.y = PI / 2;
    archMesh.scale.set(1, 0.22, 1);
    archMesh.position.set(0, ARCH.pillarH + 0.05, 0);
    arch.add(archMesh);
    const trim = new THREE.Mesh(new THREE.TorusGeometry(ARCH.span - 0.38, 0.055, 8, 60, PI), goldTrimMat);
    trim.rotation.y = PI / 2;
    trim.scale.set(1, 0.22, 1);
    trim.position.set(0, ARCH.pillarH + 0.05, 0);
    arch.add(trim);
    const trim2 = new THREE.Mesh(new THREE.TorusGeometry(ARCH.span + 0.34, 0.045, 8, 60, PI), goldTrimMat);
    trim2.rotation.y = PI / 2;
    trim2.scale.set(1, 0.22, 1);
    trim2.position.set(0, ARCH.pillarH + 0.05, 0);
    arch.add(trim2);
  }
  // warm light accents inside the arch (cheap: emissive sprites)
  const archHaloA = glowSprite({ color: COL_GOLD, size: 14, opacity: 0.22 });
  archHaloA.position.set(XA, 3.8, -1.8);
  world.add(archHaloA);

  // gold ambient motes drifting around the arch
  const MOTE_N = 760;
  const moteGeo = new THREE.BufferGeometry();
  {
    const rng = mulberry32(13001);
    const pos = new Float32Array(MOTE_N * 3);
    const seed = new Float32Array(MOTE_N * 4);
    for (let i = 0; i < MOTE_N; i++) {
      pos[i * 3] = XA - 4 + (rng() - 0.5) * 20;
      pos[i * 3 + 1] = 0.25 + rng() * rng() * 8.5 + rng() * 0.9;
      pos[i * 3 + 2] = (rng() - 0.5) * 13;
      seed[i * 4] = rng();
      seed[i * 4 + 1] = rng();
      seed[i * 4 + 2] = rng();
      seed[i * 4 + 3] = rng();
    }
    moteGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    moteGeo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  }
  const moteMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uScale: { value: 480 }, uOn: { value: 0 }, uCol: { value: new THREE.Color('#ffd28a') } },
    vertexShader: MOTE_VERT,
    fragmentShader: MOTE_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  motes.renderOrder = 10;
  world.add(motes);

  // implosion particles (two waves: text shatter, then second inhale)
  function makeImplode({ count, seed, mode, origin }) {
    const rng = mulberry32(seed);
    const start = new Float32Array(count * 3);
    const sd = new Float32Array(count * 4);
    const orb = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      if (mode === 'text') {
        // glyph band of the crown text (world coords)
        const w = archText.userData.width * archText.scale.x;
        const h = archText.userData.height * archText.scale.y;
        const xl = (rng() - 0.5) * w * 1.02;
        const yl = (rng() - 0.5) * h * 0.6;
        const c = Math.cos(-PI / 2 + ARCH.textYaw);
        const s = Math.sin(-PI / 2 + ARCH.textYaw);
        start[i * 3] = origin[0] + c * xl + (rng() - 0.5) * 1.2;
        start[i * 3 + 1] = origin[1] + yl + (rng() - 0.5) * 0.6;
        start[i * 3 + 2] = origin[2] - s * xl + (rng() - 0.5) * 1.4;
        sd[i * 4] = rng() * 0.5;
        sd[i * 4 + 1] = 0.85 + rng() * 0.95;
        sd[i * 4 + 2] = 0.5 + rng() * 3.2;
        sd[i * 4 + 3] = 0.05 + rng() * 0.12;
      } else {
        // ring of dust closing in around the hub
        const a = rng() * TAU;
        const r = 1.3 + rng() * 5.2;
        start[i * 3] = origin[0] + Math.cos(a) * r * 0.85 + (rng() - 0.5) * 1.5;
        start[i * 3 + 1] = origin[1] + Math.sin(a) * r * 0.7 + (rng() - 0.5) * 0.8;
        start[i * 3 + 2] = origin[2] + 0.6 + rng() * 4.2;
        sd[i * 4] = rng() * 0.3;
        sd[i * 4 + 1] = 0.42 + rng() * 0.5;
        sd[i * 4 + 2] = 0.2 + rng() * 1.1;
        sd[i * 4 + 3] = 0.035 + rng() * 0.075;
      }
      orb[i * 4] = rng() * TAU;
      orb[i * 4 + 1] = (1.2 + rng() * 2.2) * (rng() < 0.5 ? -1 : 1) * 0.6;
      orb[i * 4 + 2] = rng();
      orb[i * 4 + 3] = rng();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geo.setAttribute('aStart', new THREE.BufferAttribute(start, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(sd, 4));
    geo.setAttribute('aOrb', new THREE.BufferAttribute(orb, 4));
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uT: { value: -1 },
        uHub: { value: new THREE.Vector3() },
        uScale: { value: 1000 },
        uOn: { value: 1 },
        uColA: { value: new THREE.Color('#ffd27a') },
        uColB: { value: new THREE.Color('#fff4dc') },
      },
      vertexShader: IMPLODE_VERT,
      fragmentShader: IMPLODE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 13;
    return { points, mat };
  }
  const implodeA = makeImplode({ count: 2400, seed: 13551, mode: 'text', origin: [XA + ARCH.textX, ARCH.textY, 0] });
  const implodeB = makeImplode({ count: 900, seed: 15301, mode: 'ring', origin: [0, 0, 0] });
  fxWorld.add(implodeA.points, implodeB.points);

  // golden shards: pop out, then spiral into the hub
  const shardMat3 = new THREE.MeshStandardMaterial({
    color: '#ffe2a8',
    emissive: new THREE.Color('#e09a35'),
    emissiveIntensity: 1.05,
    roughness: 0.22,
    metalness: 0.55,
    transparent: true,
    opacity: 0.95,
    flatShading: true,
  });
  const G3_N = 190;
  const g3 = {
    mesh: makeShardMesh(G3_N, shardMat3),
    p0: new Float32Array(G3_N * 3),
    out: new Float32Array(G3_N * 3),
    e1: new Float32Array(G3_N * 3),
    e2: new Float32Array(G3_N * 3),
    axis: new Float32Array(G3_N * 3),
    size: new Float32Array(G3_N * 3),
    delay: new Float32Array(G3_N),
    dur: new Float32Array(G3_N),
    rad: new Float32Array(G3_N),
    ang0: new Float32Array(G3_N),
    swirl: new Float32Array(G3_N),
    spin: new Float32Array(G3_N),
  };
  {
    const rng = mulberry32(13552);
    const w = archText.userData.width * archText.scale.x;
    const h = archText.userData.height * archText.scale.y;
    const c = Math.cos(-PI / 2 + ARCH.textYaw);
    const s = Math.sin(-PI / 2 + ARCH.textYaw);
    const hubInit = new THREE.Vector3(pxAt(T_HIT3) + HUB_X, HUB_Y, 0);
    for (let i = 0; i < G3_N; i++) {
      const xl = (rng() - 0.5) * w * 0.98;
      const yl = (rng() - 0.5) * h * 0.58;
      const px = XA + ARCH.textX + c * xl;
      const py = ARCH.textY + yl;
      const pz = -s * xl;
      g3.p0[i * 3] = px;
      g3.p0[i * 3 + 1] = py;
      g3.p0[i * 3 + 2] = pz;
      // outward pop dir: away from text centre, biased toward camera
      const ox = px - (XA + ARCH.textX);
      const oy = py - ARCH.textY;
      const ol = Math.max(0.3, Math.sqrt(ox * ox + oy * oy + 1.2));
      g3.out[i * 3] = ox / ol;
      g3.out[i * 3 + 1] = oy / ol + 0.2;
      g3.out[i * 3 + 2] = 0.55;
      // basis perpendicular to (hub - p0)
      const dx = hubInit.x - px;
      const dy = hubInit.y - py;
      const dz = hubInit.z - pz;
      const dl = Math.max(0.5, Math.sqrt(dx * dx + dy * dy + dz * dz));
      const nx = dx / dl;
      const ny = dy / dl;
      const nz = dz / dl;
      // e1 = normalize(cross(n, up)) ; e2 = cross(n, e1)
      let ax = ny * 0 - nz * 1;
      let ay = nz * 0 - nx * 0;
      let az = nx * 1 - ny * 0;
      const al = Math.max(1e-3, Math.sqrt(ax * ax + ay * ay + az * az));
      ax /= al;
      ay /= al;
      az /= al;
      g3.e1[i * 3] = ax;
      g3.e1[i * 3 + 1] = ay;
      g3.e1[i * 3 + 2] = az;
      g3.e2[i * 3] = ny * az - nz * ay;
      g3.e2[i * 3 + 1] = nz * ax - nx * az;
      g3.e2[i * 3 + 2] = nx * ay - ny * ax;
      const u = rng() * 2 - 1;
      const th = rng() * TAU;
      const r = Math.sqrt(1 - u * u);
      g3.axis[i * 3] = Math.cos(th) * r;
      g3.axis[i * 3 + 1] = u;
      g3.axis[i * 3 + 2] = Math.sin(th) * r;
      const sz = 0.1 + rng() * rng() * 0.32;
      g3.size[i * 3] = sz * (0.7 + rng() * 0.9);
      g3.size[i * 3 + 1] = sz * (0.7 + rng() * 0.9);
      g3.size[i * 3 + 2] = sz * 0.2;
      g3.delay[i] = rng() * 0.45;
      g3.dur[i] = 1.0 + rng() * 1.25;
      g3.rad[i] = 0.6 + rng() * 2.6;
      g3.ang0[i] = rng() * TAU;
      g3.swirl[i] = (1.6 + rng() * 2.4) * (rng() < 0.5 ? -1 : 1);
      g3.spin[i] = (rng() < 0.5 ? -1 : 1) * (3 + rng() * 9);
    }
  }
  fxWorld.add(g3.mesh);

  function updateImplodeShards(t, hx, hy, hz) {
    const t0 = T_HIT3;
    for (let i = 0; i < G3_N; i++) {
      const u = (t - t0 - g3.delay[i]) / g3.dur[i];
      if (u <= 0 || u >= 1) {
        _m.makeScale(0, 0, 0);
        g3.mesh.setMatrixAt(i, _m);
        continue;
      }
      const i3 = i * 3;
      const e = Math.pow(u, 1.65);
      const pop = 1.6 * (1 - Math.exp(-u * 8)) * (1 - u);
      const ang = g3.ang0[i] + g3.swirl[i] * (0.3 + 1.6 * u);
      const rad = g3.rad[i] * Math.pow(Math.sin(PI * u), 0.85) * (1 - 0.45 * u);
      const ca = Math.cos(ang) * rad;
      const sa = Math.sin(ang) * rad;
      _p.set(
        g3.p0[i3] + (hx - g3.p0[i3]) * e + g3.e1[i3] * ca + g3.e2[i3] * sa + g3.out[i3] * pop,
        g3.p0[i3 + 1] + (hy - g3.p0[i3 + 1]) * e + g3.e1[i3 + 1] * ca + g3.e2[i3 + 1] * sa + g3.out[i3 + 1] * pop,
        g3.p0[i3 + 2] + (hz - g3.p0[i3 + 2]) * e + g3.e1[i3 + 2] * ca + g3.e2[i3 + 2] * sa + g3.out[i3 + 2] * pop
      );
      const f = smoothstep(0, 0.07, u) * (1 - smoothstep(0.84, 1.0, u)) * (0.45 + 0.55 * (1 - u));
      _ax.set(g3.axis[i3], g3.axis[i3 + 1], g3.axis[i3 + 2]);
      _q.setFromAxisAngle(_ax, g3.spin[i] * u * g3.dur[i]);
      _s.set(g3.size[i3] * f, g3.size[i3 + 1] * f, g3.size[i3 + 2] * f);
      _m.compose(_p, _q, _s);
      g3.mesh.setMatrixAt(i, _m);
    }
    g3.mesh.instanceMatrix.needsUpdate = true;
  }

  const flash3 = glowSprite({ color: '#ffd48a', size: 1, opacity: 0, depthTest: false });
  flash3.position.set(XA + ARCH.textX, ARCH.textY, 1.0);
  flash3.renderOrder = 15;
  fxWorld.add(flash3);
  const ring3 = ringSprite({ color: '#ffd68c', size: 1, opacity: 0 });
  ring3.position.set(XA + ARCH.textX, ARCH.textY, 0.6);
  ring3.renderOrder = 14;
  fxWorld.add(ring3);

  // hub halo (rider-local, in front of the front wheel)
  const hubGlow = glowSprite({ color: COL_GOLD, size: 1, opacity: 0, depthTest: false });
  hubGlow.position.set(HUB_X, HUB_Y, 0.14);
  hubGlow.renderOrder = 34;
  rider.add(hubGlow);
  const hubRing = ringSprite({ color: '#ffd48a', size: 1, opacity: 0 });
  hubRing.material.depthTest = false;
  hubRing.position.set(HUB_X, HUB_Y, 0.15);
  hubRing.renderOrder = 35;
  rider.add(hubRing);
  const hubRingHot = ringSprite({ color: '#fff3dc', size: 1, opacity: 0 });
  hubRingHot.material.depthTest = false;
  hubRingHot.position.set(HUB_X, HUB_Y, 0.16);
  hubRingHot.renderOrder = 36;
  rider.add(hubRingHot);

  // converging light streaks (world space, around the hub)
  const CONV_N = 34;
  const convPos = new Float32Array(CONV_N * 2 * 3);
  const convDir = new Float32Array(CONV_N * 3);
  const convSeed = new Float32Array(CONV_N * 3);
  {
    const rng = mulberry32(14201);
    for (let i = 0; i < CONV_N; i++) {
      const u = rng() * 2 - 1;
      const th = rng() * TAU;
      const r = Math.sqrt(1 - u * u);
      // cone biased toward +Z (camera side) and a bit upward
      convDir[i * 3] = Math.cos(th) * r * 0.9 + 0.1;
      convDir[i * 3 + 1] = u * 0.75 + 0.18;
      convDir[i * 3 + 2] = Math.abs(Math.sin(th) * r) * 0.85 + 0.35;
      convSeed[i * 3] = rng();
      convSeed[i * 3 + 1] = 0.7 + rng() * 0.9;
      convSeed[i * 3 + 2] = rng();
    }
  }
  const convGeo = new THREE.BufferGeometry();
  convGeo.setAttribute('position', new THREE.BufferAttribute(convPos, 3));
  const convMat = new THREE.LineBasicMaterial({
    color: new THREE.Color('#ffe2a8'),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const convLines = new THREE.LineSegments(convGeo, convMat);
  convLines.frustumCulled = false;
  convLines.renderOrder = 12;
  fxWorld.add(convLines);

  // hub-attached warp spiral
  const warpMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAmt: { value: 0 },
      uCore: { value: 0.035 },
      uBright: { value: 1.0 },
      uHot: { value: new THREE.Color('#fff2d6') },
      uAmber: { value: new THREE.Color('#ffb04a') },
      uCool: { value: new THREE.Color('#7fd8ff') },
      uDark: { value: new THREE.Color('#070504') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: WARP_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.NormalBlending,
  });
  const warpPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.3), warpMat);
  warpPlane.position.set(HUB_X, HUB_Y, 0.12);
  warpPlane.renderOrder = 33;
  rider.add(warpPlane);

  // ── POV rig: handlebar prop + near-lens glass streaks ──────────────────────
  const povBars = new THREE.Group();
  povBars.position.set(0, -0.33, -1.05);
  camera.add(povBars);
  const povMats = [];
  {
    const steel = new THREE.MeshStandardMaterial({ color: '#c9d2df', roughness: 0.26, metalness: 0.85, emissive: new THREE.Color('#1c2330'), emissiveIntensity: 0.6 });
    const leather = new THREE.MeshStandardMaterial({ color: '#6b3f24', roughness: 0.6, metalness: 0.05, emissive: new THREE.Color('#1c0f07'), emissiveIntensity: 0.5 });
    const gold = new THREE.MeshStandardMaterial({ color: '#ffbe5c', roughness: 0.26, metalness: 0.8, emissive: new THREE.Color('#5a3606'), emissiveIntensity: 0.55 });
    const red = new THREE.MeshStandardMaterial({ color: '#d6222c', roughness: 0.3, metalness: 0.5, emissive: new THREE.Color('#4a080c'), emissiveIntensity: 0.6 });
    povMats.push(steel, leather, gold, red);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.5, 0.0, 0.1),
      new THREE.Vector3(-0.34, 0.05, 0.03),
      new THREE.Vector3(-0.17, 0.03, 0.0),
      new THREE.Vector3(0, 0.02, -0.02),
      new THREE.Vector3(0.17, 0.03, 0.0),
      new THREE.Vector3(0.34, 0.05, 0.03),
      new THREE.Vector3(0.5, 0.0, 0.1),
    ]);
    const bar = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.021, 8, false), steel);
    povBars.add(bar);
    for (const s of [-1, 1]) {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.15, 12), leather);
      grip.rotation.z = PI / 2;
      grip.position.set(s * 0.43, 0.035, 0.065);
      povBars.add(grip);
    }
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.26, 10), steel);
    stem.position.set(0, -0.1, 0.02);
    stem.rotation.x = -0.12;
    povBars.add(stem);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.5, 10), red);
    head.position.set(0, -0.42, 0.05);
    head.rotation.x = -0.1;
    povBars.add(head);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.088, 0.13, 16), gold);
    lamp.rotation.x = PI / 2;
    lamp.position.set(0, -0.205, -0.02);
    povBars.add(lamp);
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.034, 14, 10, 0, TAU, 0, PI * 0.6), gold);
    bell.position.set(-0.24, 0.068, 0.02);
    povBars.add(bell);
    const lampGlowP = glowSprite({ color: '#ffe7ad', size: 0.55, opacity: 0.75 });
    lampGlowP.position.set(0, -0.205, -0.12);
    povBars.add(lampGlowP);
    povBars.traverse((o) => {
      if (o.material) o.material.userData.baseOp = typeof o.material.opacity === 'number' ? o.material.opacity : 1;
    });
  }
  povBars.visible = false;

  const NEAR_N = 16;
  const nearStreaks = [];
  {
    const rng = mulberry32(8725);
    for (let i = 0; i < NEAR_N; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: flareTexture(),
        color: new THREE.Color(i % 3 === 0 ? '#ffffff' : '#c9a8ff'),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
      });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      m.renderOrder = 70;
      m.visible = false;
      camera.add(m);
      nearStreaks.push({
        m,
        mat,
        ang: rng() * TAU,
        r0: 0.1 + rng() * 0.62,
        len: 0.9 + rng() * 2.0,
        wid: 0.05 + rng() * 0.1,
        delay: rng() * 0.24,
        dur: 0.34 + rng() * 0.3,
        z0: -2.6 - rng() * 1.4,
      });
    }
  }

  // warp speed lines (world space)
  const SPEED_N = 96;
  const speedPos = new Float32Array(SPEED_N * 2 * 3);
  const speedLane = new Float32Array(SPEED_N * 4); // y, z, phase, len
  {
    const rng = mulberry32(9251);
    for (let i = 0; i < SPEED_N; i++) {
      const a = rng() * TAU;
      const rad = 1.5 + rng() * 5.5;
      let y = 2.6 + Math.sin(a) * rad;
      let z = Math.cos(a) * rad;
      if (y < 0.25) y = 0.25 + rng() * 0.6;
      if (Math.abs(z) < 0.8 && y > 1.6 && y < 4.4) z = (z < 0 ? -1 : 1) * (1.0 + rng() * 0.8);
      speedLane[i * 4] = y;
      speedLane[i * 4 + 1] = z;
      speedLane[i * 4 + 2] = rng();
      speedLane[i * 4 + 3] = 3.5 + rng() * 9.0;
    }
  }
  const speedGeo = new THREE.BufferGeometry();
  speedGeo.setAttribute('position', new THREE.BufferAttribute(speedPos, 3));
  const speedMat = new THREE.LineBasicMaterial({
    color: new THREE.Color('#cdb6ff'),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const speedLines = new THREE.LineSegments(speedGeo, speedMat);
  speedLines.frustumCulled = false;
  speedLines.renderOrder = 12;
  scene.add(speedLines);

  // launch / tracking dust puffs behind the rear wheel
  const DUST_N = 44;
  const dustPos = new Float32Array(DUST_N * 3);
  const dustA = new Float32Array(DUST_N);
  const dustS = new Float32Array(DUST_N);
  const dustSeed = new Float32Array(DUST_N * 2);
  {
    const rng = mulberry32(4751);
    for (let i = 0; i < DUST_N; i++) {
      dustSeed[i * 2] = rng();
      dustSeed[i * 2 + 1] = rng();
    }
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute('aA', new THREE.BufferAttribute(dustA, 1));
  dustGeo.setAttribute('aS', new THREE.BufferAttribute(dustS, 1));
  const dustMat = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color('#a9c2ea') } },
    vertexShader: /* glsl */ `
      attribute float aA;
      attribute float aS;
      varying float vA;
      uniform float uCol_scale;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(-mv.z, 0.4);
        gl_PointSize = clamp(aS * 1000.0 / dist, 1.0, 160.0);
        vA = aA;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vA;
      uniform vec3 uCol;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float d = length(q) * 2.0;
        float a = exp(-d * d * 2.6) * vA;
        if (a < 0.004) discard;
        gl_FragColor = vec4(uCol, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const dustPts = new THREE.Points(dustGeo, dustMat);
  dustPts.frustumCulled = false;
  dustPts.renderOrder = 9;
  scene.add(dustPts);

  // ── finale (camera attached): photon ring + dark veil + orbiters ───────────
  const finale = new THREE.Group();
  finale.position.set(0, 0, -2.0);
  finale.visible = false;
  camera.add(finale);
  const finMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCore: { value: 0.0005 },
      uBright: { value: 1.0 },
      uLine: { value: 0 },
      uAlpha: { value: 0 },
      uStreak: { value: 0.4 },
      uHot: { value: new THREE.Color('#fff2d6') },
      uAmber: { value: new THREE.Color('#ffb04a') },
      uCool: { value: new THREE.Color('#7fd8ff') },
      uDark: { value: new THREE.Color('#060403') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: FINALE_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.NormalBlending,
  });
  const finPlane = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), finMat);
  finPlane.renderOrder = 62;
  finale.add(finPlane);

  const veilMat = new THREE.ShaderMaterial({
    uniforms: { uVeil: { value: 0 }, uWarm: { value: 0.5 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: VEIL_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), veilMat);
  veil.position.z = -0.04;
  veil.renderOrder = 60;
  finale.add(veil);

  const ORB_N = 64;
  const orbGeo = new THREE.BufferGeometry();
  {
    const rng = mulberry32(17001);
    const pos = new Float32Array(ORB_N * 3);
    const orb = new Float32Array(ORB_N * 4);
    for (let i = 0; i < ORB_N; i++) {
      orb[i * 4] = rng() * TAU;
      orb[i * 4 + 1] = 1.08 + rng() * 0.75;
      orb[i * 4 + 2] = (0.6 + rng() * 1.9) * (0.7 + 0.6 / (0.5 + rng()));
      orb[i * 4 + 3] = 0.6 + rng() * 1.3;
    }
    orbGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    orbGeo.setAttribute('aOrb', new THREE.BufferAttribute(orb, 4));
  }
  const orbMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCore: { value: 0.05 },
      uAmt: { value: 0 },
      uScale: { value: 330 },
      uCol: { value: new THREE.Color('#ffe0a6') },
    },
    vertexShader: ORBIT_VERT,
    fragmentShader: ORBIT_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  });
  const orbiters = new THREE.Points(orbGeo, orbMat);
  orbiters.frustumCulled = false;
  orbiters.renderOrder = 63;
  finale.add(orbiters);

  // ── camera keys (rider-relative): [t, dx, dy, dz, tx, ty, tz, fov] ─────────
  // target x for the arch act: frac of the way from the rider to the crown text
  const archTx = (tk, frac, off = 0) => frac * (XA + ARCH.textX - pxAt(tk)) + off;
  const CAM_KEYS = [
    [0.0, 0.0, 1.55, 8.18, 0.0, 1.55, 0.0, 42],
    [T_CAM, 0.0, 1.55, 8.18, 0.0, 1.55, 0.0, 42],
    [3.78, -0.45, 1.62, 9.6, 0.35, 1.7, 0.0, 43],
    [4.28, -1.1, 1.42, 11.0, 1.2, 1.85, 0.0, 44],
    [4.75, -1.0, 1.15, 10.6, 2.6, 2.05, 0.0, 45],
    [5.1, -0.65, 1.0, 9.2, 3.2, 2.2, 0.0, 46],
    [5.62, 0.3, 0.98, 8.5, 2.7, 2.25, 0.0, 46],
    [5.92, -5.4, 1.12, 8.4, -1.2, 2.5, 0.0, 47],
    [6.3, -15.7, 1.18, 8.2, -12.6, 2.5, 0.0, 48],
    [6.55, -18.0, 1.3, 7.4, -11.5, 2.5, 0.0, 50],
    [7.0, -12.5, 1.5, 5.2, -2.5, 2.4, 0.0, 52],
    [7.45, -7.0, 2.05, 2.6, 1.6, 2.5, 0.0, 55],
    [7.82, -5.2, 2.4, 1.7, 2.6, 2.6, 0.0, 57],
    [8.1, -1.6, 4.3, 0.3, 3.0, 2.9, 0.0, 60],
    [8.3, 0.85, 4.15, 0.05, 9.0, 2.35, 0.0, 60],
    [T_POV, POV_X, POV_Y, 0.0, 13.0, 2.15, 0.0, 60],
    [T_PULL, POV_X, POV_Y, 0.0, 13.0, 2.15, 0.0, 62],
    [10.55, 1.2, 1.8, 8.6, 5.2, 2.6, 0.0, 48],
    [11.4, -2.6, 1.15, 9.0, archTx(11.4, 0.82, 0.3), 3.8, 0.0, 48],
    [12.2, -2.6, 1.15, 9.0, archTx(12.2, 0.82), 3.8, 0.0, 48],
    [12.9, -2.6, 1.15, 9.0, archTx(12.9, 0.82), 3.8, 0.0, 48],
    [T_HIT3, -2.6, 1.15, 9.0, archTx(T_HIT3, 0.82), 3.8, 0.0, 48],
    [14.25, -0.9, 1.0, 6.2, 1.9, 2.4, 0.0, 47],
    [14.95, 0.75, 0.78, 3.6, 1.02, 0.9, 0.0, 45],
    [15.5, 1.02, 0.66, 2.55, 0.98, 0.62, 0.0, 42],
    [T_DIVE, 0.98, 0.62, 1.85, 0.98, 0.62, 0.0, 40],
    [16.45, 0.98, 0.62, 1.25, 0.98, 0.62, 0.0, 40],
    [16.85, 0.98, 0.62, 0.6, 0.98, 0.62, 0.0, 40],
    [T_END, 0.98, 0.62, 0.06, 0.98, 0.62, 0.0, 40],
  ];
  const camOut = new Float64Array(7);
  const GRID_BASE = new THREE.Color('#3f86d6');
  const WHITE = new THREE.Color('#ffffff');
  const BEAM_BASE = new THREE.Color('#9fc8ff');

  // ── frame state ────────────────────────────────────────────────────────────
  let lastT = -1;
  let lastLang = curLang;
  const RIDER_OPTS = { pose: 'bicycle', speed: 0, wheelAngle: 0, crankAngle: 0, lean: 0, bob: 0.4, wingSpread: 0 };

  function update(localT, duration, env) {
    const t = clamp(localT, 0, T_END);
    if (env && env.lang && env.lang !== lastLang) refreshLocale(env.lang);
    lastT = t;

    const px = pxAt(t);
    const speed = speedAt(t);
    const vNow = clamp(speed / 17.5, 0, 1.2);

    // ── rider ────────────────────────────────────────────────────────────────
    rider.visible = t < 16.56;
    rider.position.set(px, 0, 0);
    // slow-motion clock for scarf / bob during the golden arch act
    let tRider = t;
    if (t > 11.4) {
      const slow = clamp((t - 11.4) / 0.5, 0, 1);
      const ts = 11.4 + (t - 11.4) * 0.3;
      tRider = lerp(t, ts, slow);
    }
    const wheelAngle = -px / WHEEL_R;
    const crankAngle = wheelAngle * 0.52;
    const lean = 0.02 + 0.03 * vNow + (t > 4.7 && t < 5.9 ? 0.05 * gauss(t, 5.2, 0.5) : 0);
    RIDER_OPTS.pose = 'bicycle';
    RIDER_OPTS.speed = clamp(speed / 12, 0, 1.25);
    RIDER_OPTS.wheelAngle = wheelAngle;
    RIDER_OPTS.crankAngle = crankAngle;
    RIDER_OPTS.lean = lean;
    RIDER_OPTS.bob = 0.4 + 0.8 * vNow;
    RIDER_OPTS.wingSpread = 0;
    updatePelicanRider(rider, tRider, RIDER_OPTS);

    // ── camera ───────────────────────────────────────────────────────────────
    sampleKeysInto(CAM_KEYS, t, camOut);
    const dx = camOut[0];
    const dy = camOut[1];
    const dz = camOut[2];
    let cx = px + dx;
    let cy = dy;
    let cz = dz;
    let lx = px + camOut[3];
    const ly = camOut[4];
    const lz = camOut[5];
    let fov = camOut[6];

    // POV bob & lean
    const povW = smoothstep(8.36, 8.5, t) * (1 - smoothstep(T_PULL - 0.02, T_PULL + 0.25, t));
    if (povW > 0.001) {
      cy += povW * (0.032 * Math.sin(t * 16.5) + 0.012 * Math.sin(t * 27.3 + 1.0));
      cx += povW * 0.02 * Math.sin(t * 8.2);
      cz += povW * 0.018 * Math.sin(t * 6.1 + 0.6);
    }

    // shake impulses
    let shake = 0;
    if (t > T_HIT1) shake += 0.17 * Math.exp(-(t - T_HIT1) / 0.2);
    if (t > T_HIT2) shake += 0.2 * Math.exp(-(t - T_HIT2) / 0.24);
    if (t > T_HIT3) shake += 0.15 * Math.exp(-(t - T_HIT3) / 0.26);
    // launch rumble + dive turbulence
    shake += 0.035 * gauss(t, 5.1, 0.4);
    if (t > 15.6) shake += 0.03 * smoothstep(15.6, 17.0, t);
    if (shake > 0.0005) {
      const sx = Math.sin(t * 71.3 + 0.7) * 0.6 + Math.sin(t * 113.1 + 2.1) * 0.4;
      const sy = Math.sin(t * 83.7 + 1.9) * 0.6 + Math.sin(t * 127.3 + 0.3) * 0.4;
      const sz = Math.sin(t * 67.1 + 3.3) * 0.5 + Math.sin(t * 101.7 + 1.1) * 0.5;
      cx += sx * shake;
      cy += sy * shake;
      cz += sz * shake * 0.4;
    }

    camera.position.set(cx, cy, cz);
    camera.up.set(0, 1, 0);
    camera.lookAt(lx, ly, lz);
    const roll = povW * 0.02 * Math.sin(t * 4.1 + 0.5) + (shake > 0.02 ? Math.sin(t * 91.0) * shake * 0.12 : 0);
    if (roll !== 0) camera.rotateZ(roll);
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }

    // ── backdrop / stars / lights / ground ───────────────────────────────────
    const wBlue = 1 - smoothstep(3.3, 5.0, t);
    const wGold = smoothstep(10.8, 11.6, t);
    const wAme = smoothstep(8.0, 8.6, t) * (1 - wGold);
    const wEmer = clamp(1 - wBlue - wAme - wGold, 0, 1);
    _cTop.setRGB(
      PH.blue.top.r * wBlue + PH.emer.top.r * wEmer + PH.ame.top.r * wAme + PH.gold.top.r * wGold,
      PH.blue.top.g * wBlue + PH.emer.top.g * wEmer + PH.ame.top.g * wAme + PH.gold.top.g * wGold,
      PH.blue.top.b * wBlue + PH.emer.top.b * wEmer + PH.ame.top.b * wAme + PH.gold.top.b * wGold
    );
    _cBot.setRGB(
      PH.blue.bot.r * wBlue + PH.emer.bot.r * wEmer + PH.ame.bot.r * wAme + PH.gold.bot.r * wGold,
      PH.blue.bot.g * wBlue + PH.emer.bot.g * wEmer + PH.ame.bot.g * wAme + PH.gold.bot.g * wGold,
      PH.blue.bot.b * wBlue + PH.emer.bot.b * wEmer + PH.ame.bot.b * wAme + PH.gold.bot.b * wGold
    );
    _cAcc.setRGB(
      PH.blue.acc.r * wBlue + PH.emer.acc.r * wEmer + PH.ame.acc.r * wAme + PH.gold.acc.r * wGold,
      PH.blue.acc.g * wBlue + PH.emer.acc.g * wEmer + PH.ame.acc.g * wAme + PH.gold.acc.g * wGold,
      PH.blue.acc.b * wBlue + PH.emer.acc.b * wEmer + PH.ame.acc.b * wAme + PH.gold.acc.b * wGold
    );
    const accStr = PH.blue.str * wBlue + PH.emer.str * wEmer + PH.ame.str * wAme + PH.gold.str * wGold;
    backdropU.uTop.value.copy(_cTop);
    backdropU.uBottom.value.copy(_cBot);
    backdropU.uAccent.value.copy(_cAcc);
    backdropU.uAccentStrength.value = accStr * (1 - 0.5 * smoothstep(16.3, 17.0, t));
    backdrop.position.copy(camera.position);

    stars.position.x = cx;
    stars.position.z = cz;
    starsU.uTime.value = t;
    starsU.uOpacity.value = lerp(0.34, 0.85, smoothstep(3.0, 4.6, t)) * (1 - smoothstep(16.5, 17.1, t) * 0.85);

    hemi.intensity = 0.5 * wBlue + 0.42 * (wEmer + wAme) + 0.4 * wGold;
    keyLight.intensity = 1.65 * wBlue + 1.55 * (wEmer + wAme) + 1.7 * wGold;
    rimLight.intensity = 0.8 * wBlue + 0.75 * (wEmer + wAme) + 1.0 * wGold;

    // ground / road
    const envVisible = t < 16.62;
    world.visible = envVisible;
    fxWorld.visible = envVisible;
    dustPts.visible = envVisible;
    speedLines.visible = t > 9.1 && t < 10.9;
    groundMat.uniforms.uCam.value.set(cx, cy, cz);
    roadMat.uniforms.uCam.value.set(cx, cy, cz);
    // grid & road line colour follow the act palette
    groundMat.uniforms.uGridCol.value.copy(_cAcc).lerp(GRID_BASE, 0.45);
    roadMat.uniforms.uEdgeCol.value.copy(_cAcc).lerp(WHITE, 0.25);
    groundMat.uniforms.uGridAmt.value = 0.55 * wBlue + 0.9 * wEmer + 0.95 * wAme + 0.9 * wGold;
    roadMat.uniforms.uLineAmt.value = 0.75 * wBlue + 0.95 * (wEmer + wAme) + 0.95 * wGold;
    for (let i = 0; i < beams.length; i++) {
      beams[i].material.color.copy(_cAcc).lerp(BEAM_BASE, 0.55);
      beams[i].material.opacity = 0.16 * (1 - wBlue * 0.5);
    }

    // ── wall 1: emerald ──────────────────────────────────────────────────────
    const w1On = t >= 4.85 && t < T_HIT1;
    wall1Text.visible = w1On;
    if (w1On) {
      const k = smoothstep(5.0, 5.22, t);
      fadeTree(wall1Text, k);
      const pop = 0.84 + 0.16 * easeOutBack(clamp((t - 5.0) / 0.3));
      const s0 = Math.min(1, WALL1.maxW / (wall1Text.userData.width || 1));
      wall1Text.scale.setScalar(s0 * pop);
    }
    wall1Glow.visible = t >= 4.6 && t < T_HIT1 + 0.05;
    if (wall1Glow.visible) {
      const g1 = smoothstep(4.65, 5.45, t) * (1 - smoothstep(5.58, 5.66, t));
      wall1Glow.material.opacity = 0.55 * g1;
      const gs = 3.0 + 9.0 * smoothstep(4.65, 5.5, t);
      wall1Glow.scale.set(gs * 1.5, gs, 1);
    }

    // ── impact 1 FX ──────────────────────────────────────────────────────────
    const d1 = t - T_HIT1;
    if (d1 > -0.01 && d1 < 3.2) {
      shards1.mesh.visible = true;
      shards1.update(d1);
      sparks1.mat.uniforms.uT.value = d1;
      sparks1.mat.uniforms.uScale.value = 1400;
      const rp = clamp(d1 / 0.55);
      const rr = easeOutCubic(rp);
      ring1.visible = d1 >= 0 && rp < 1;
      ring1b.visible = d1 >= 0 && rp < 1;
      ring1.material.opacity = (1 - rp) * 0.55;
      ring1.scale.setScalar(1.2 + 6.5 * rr);
      ring1b.material.opacity = (1 - rp) * 0.42;
      ring1b.scale.setScalar(0.8 + 4.0 * easeOutCubic(clamp(d1 / 0.7)));
      const fp = clamp(d1 / 0.26);
      flash1.visible = d1 >= 0 && fp < 1;
      flash1.material.opacity = (1 - fp) * (1 - fp) * 0.24;
      flash1.scale.setScalar(1.2 + 2.2 * fp);
    } else {
      shards1.mesh.visible = false;
      sparks1.mat.uniforms.uT.value = -1;
      ring1.visible = false;
      ring1b.visible = false;
      flash1.visible = false;
    }

    // echoes of activeDays rising above the debris
    const eOn = t >= T_RISE1 - 0.05 && t < 8.2;
    echoGroup.visible = eOn;
    if (eOn) {
      for (let i = 0; i < echoes.length; i++) {
        const e = echoes[i];
        const d = t - (T_RISE1 + i * 0.2);
        const rise = easeOutCubic(clamp(d / 1.5));
        const kIn = smoothstep(0.0, 0.22, d);
        const kOut = 1 - smoothstep(0.95, 1.6, d);
        const k = kIn * kOut * 0.95;
        e.visible = d > 0 && k > 0.002;
        if (e.visible) {
          e.position.set(XW1 - 1.9 + i * 1.55, 3.15 + i * 0.5 + rise * 1.6, 0.5 + i * 0.55);
          const s0 = Math.min(1, 3.4 / (e.userData.width || 1));
          e.scale.setScalar(s0 * (0.8 + 0.24 * rise));
          fadeTree(e, k);
        }
      }
    }

    // ── wall 2: amethyst ─────────────────────────────────────────────────────
    const w2On = t >= 6.2 && t < T_HIT2;
    wall2Text.visible = w2On;
    if (w2On) {
      const k = smoothstep(6.3, 7.5, t) * (0.5 + 0.5 * smoothstep(7.8, 8.35, t));
      fadeTree(wall2Text, k);
      const pop = 0.9 + 0.1 * easeOutCubic(clamp((t - 7.9) / 0.4));
      const s0 = Math.min(1, WALL2.maxW / (wall2Text.userData.width || 1));
      wall2Text.scale.setScalar(s0 * pop);
    }
    wall2Glow.visible = t >= 6.4 && t < T_HIT2 + 0.02;
    if (wall2Glow.visible) {
      const g2 = smoothstep(6.5, 8.3, t);
      wall2Glow.material.opacity = (0.12 + 0.45 * g2) * (1 - smoothstep(8.68, 8.74, t));
      wall2Glow.scale.set(6 + 7 * g2, 5 + 6 * g2, 1);
    }

    // electric arcs on the amethyst digits
    const arcsOn = t >= 7.6 && t < T_HIT2;
    arcs.visible = arcsOn;
    for (let i = 0; i < arcGlows.length; i++) arcGlows[i].visible = arcsOn;
    if (arcsOn) {
      const w = wall2Text.userData.width * wall2Text.scale.x;
      const h = wall2Text.userData.height * wall2Text.scale.y;
      const inten = smoothstep(7.6, 8.35, t) * (0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 47.0)));
      arcMat.opacity = 0.9 * inten;
      let o = 0;
      for (let a = 0; a < ARC_N; a++) {
        const tick = Math.floor(t * 15 + a * 0.37);
        let x = (h1(a * 13.1 + tick * 7.3) - 0.5) * w * 0.86;
        let y = (h1(a * 5.7 + tick * 3.1 + 1.7) - 0.5) * h * 0.56;
        for (let s = 0; s < ARC_SEG; s++) {
          const hs = a * 91.7 + tick * 17.3 + s * 5.9;
          const nx = x + (h1(hs) - 0.5) * 0.95;
          const ny = y + (h1(hs + 2.3) - 0.5) * 0.95;
          arcPos[o++] = XW2 - 0.3;
          arcPos[o++] = WALL2.y + y;
          arcPos[o++] = x;
          arcPos[o++] = XW2 - 0.3;
          arcPos[o++] = WALL2.y + ny;
          arcPos[o++] = nx;
          x = nx;
          y = ny;
        }
        if (a < arcGlows.length) {
          const gl = arcGlows[a];
          gl.position.set(XW2 - 0.34, WALL2.y + y, x);
          gl.material.opacity = inten * (0.55 + 0.45 * Math.sin(t * 53 + a * 2.1));
          gl.scale.setScalar(1.1 + 0.5 * Math.sin(t * 41 + a));
        }
      }
      arcGeo.attributes.position.needsUpdate = true;
    }

    // ── POV props & impact 2 FX ──────────────────────────────────────────────
    const barsOn = povW > 0.01;
    povBars.visible = barsOn;
    if (barsOn) {
      for (let i = 0; i < povMats.length; i++) povMats[i].opacity = povW;
      const drop = (1 - smoothstep(T_PULL - 0.1, T_PULL + 0.18, t)) * povW;
      povBars.position.y = -0.33 - (1 - drop) * 0.5;
    }
    // near-lens glass streaks (camera space)
    const d2 = t - T_HIT2;
    for (let i = 0; i < NEAR_N; i++) {
      const s = nearStreaks[i];
      const u = (d2 - s.delay) / s.dur;
      if (u <= 0 || u >= 1) {
        s.m.visible = false;
        continue;
      }
      s.m.visible = true;
      const z = lerp(s.z0, 0.35, u * u * 0.75 + u * 0.25);
      const rr = s.r0 * (1 - 0.22 * u);
      s.m.position.set(Math.cos(s.ang) * rr, Math.sin(s.ang) * rr * 0.8, z);
      s.m.rotation.z = s.ang;
      const k = z < 0 ? -z : 0.05;
      const sc = Math.min(4.2, 1.15 / Math.max(k, 0.06));
      s.m.scale.set(s.len * (0.7 + sc * 0.55), s.wid * (0.7 + sc * 0.4), 1);
      s.mat.opacity = Math.sin(Math.min(1, u * 1.15) * PI) * 0.85;
    }

    if (d2 > -0.01 && d2 < 2.2) {
      shards2.mesh.visible = true;
      shards2.update(d2);
      sparks2.mat.uniforms.uT.value = d2;
      const rp = clamp(d2 / 0.4);
      ring2.visible = d2 >= 0 && rp < 1;
      ring2.material.opacity = (1 - rp) * 0.65;
      ring2.scale.setScalar(1.6 + 7.5 * easeOutCubic(rp));
      const fp = clamp(d2 / 0.28);
      flash2.visible = d2 >= 0 && fp < 1;
      flash2.material.opacity = (1 - fp) * (1 - fp) * 0.6;
      flash2.scale.setScalar(2.4 + 5.0 * fp);
    } else {
      shards2.mesh.visible = false;
      sparks2.mat.uniforms.uT.value = -1;
      ring2.visible = false;
      flash2.visible = false;
    }

    // warp speed lines
    if (speedLines.visible) {
      const sOn = smoothstep(9.15, 9.42, t) * (1 - smoothstep(10.05, 10.6, t));
      speedMat.opacity = 0.75 * sOn;
      let o = 0;
      for (let i = 0; i < SPEED_N; i++) {
        const y = speedLane[i * 4];
        const z = speedLane[i * 4 + 1];
        const ph = speedLane[i * 4 + 2];
        const len = speedLane[i * 4 + 3];
        const span = 34;
        const pos = (ph * span + (t - T_WARP) * 62) % span;
        const x0 = px + 14 - pos;
        speedPos[o++] = x0;
        speedPos[o++] = y;
        speedPos[o++] = z;
        speedPos[o++] = x0 + len * (0.5 + 0.9 * sOn);
        speedPos[o++] = y;
        speedPos[o++] = z;
      }
      speedGeo.attributes.position.needsUpdate = true;
    }

    // ── arch & gold ──────────────────────────────────────────────────────────
    const t3d = t - T_HIT3;
    const archRise = easeOutCubic(clamp((t - 10.12) / 0.85));
    arch.visible = t >= 10.12;
    arch.scale.set(1, Math.max(0.001, archRise), 1);
    const aOn = t >= 10.9 && t < T_HIT3;
    archText.visible = aOn;
    if (aOn) {
      const k = smoothstep(10.95, 11.55, t);
      fadeTree(archText, k);
      const s0 = Math.min(1, ARCH.maxW / (archText.userData.width || 1));
      archText.scale.setScalar(s0 * (0.9 + 0.1 * easeOutCubic(clamp((t - 10.95) / 0.6))));
      archText.position.y = ARCH.textY + Math.sin(t * 1.3) * 0.04;
    }
    archGlow.visible = t >= 10.8 && t < T_HIT3 + 0.02;
    if (archGlow.visible) {
      const g3w = smoothstep(10.8, 12.0, t);
      archGlow.material.opacity = (0.18 + 0.34 * g3w) * (1 - smoothstep(13.5, 13.58, t)) * (0.86 + 0.14 * Math.sin(t * 2.1));
      archGlow.scale.set(15 + 8 * g3w, 8 + 4 * g3w, 1);
    }
    archHaloA.material.opacity = 0.2 * smoothstep(10.9, 12.2, t) * (1 - smoothstep(13.6, 15.2, t));

    const moteOn = t >= 10.6 && t < 15.6;
    motes.visible = moteOn;
    if (moteOn) {
      moteMat.uniforms.uTime.value = t;
      moteMat.uniforms.uScale.value = 480;
      moteMat.uniforms.uOn.value = smoothstep(10.6, 11.6, t) * (1 - smoothstep(13.9, 15.4, t));
    }

    const hubX = px + HUB_X;
    const hubY = HUB_Y;
    const hubZ = 0;

    // implosion waves
    const ia = t >= T_HIT3 && t < T_HIT3 + 3.0;
    implodeA.points.visible = ia;
    if (ia) {
      implodeA.mat.uniforms.uT.value = t3d;
      implodeA.mat.uniforms.uHub.value.set(hubX, hubY, hubZ);
      implodeA.mat.uniforms.uScale.value = 1000;
      implodeA.mat.uniforms.uOn.value = 1 - smoothstep(16.1, 16.5, t);
    }
    const ib = t >= 15.2 && t < 16.6;
    implodeB.points.visible = ib;
    if (ib) {
      implodeB.mat.uniforms.uT.value = t - 15.22;
      implodeB.mat.uniforms.uHub.value.set(hubX, hubY, hubZ);
      implodeB.mat.uniforms.uScale.value = 1000;
      implodeB.mat.uniforms.uOn.value = 1 - smoothstep(16.15, 16.5, t);
    }

    g3.mesh.visible = t >= T_HIT3 - 0.01 && t < T_HIT3 + 2.8;
    if (g3.mesh.visible) updateImplodeShards(t, hubX, hubY, hubZ);

    // flash & shockwave at 13.55
    const fp3 = clamp(t3d / 0.36);
    flash3.visible = t3d >= 0 && fp3 < 1;
    if (flash3.visible) {
      flash3.material.opacity = (1 - fp3) * (1 - fp3) * 0.45;
      flash3.scale.set(2.4 + 4.6 * fp3, 1.8 + 3.2 * fp3, 1);
    }
    const rp3 = clamp(t3d / 0.48);
    ring3.visible = t3d >= 0 && rp3 < 1;
    if (ring3.visible) {
      ring3.material.opacity = (1 - rp3) * (1 - rp3) * 0.34;
      ring3.scale.set(1.6 + 6.2 * easeOutCubic(rp3), 1.1 + 3.4 * easeOutCubic(rp3), 1);
    }

    // hub halo growth
    const haloK = smoothstep(13.55, 15.2, t) * (1 - smoothstep(16.1, 16.45, t));
    hubGlow.visible = haloK > 0.002;
    hubRing.visible = haloK > 0.002;
    if (haloK > 0.002) {
      const grow = smoothstep(13.6, 16.05, t);
      hubGlow.material.opacity = 0.4 * haloK;
      hubGlow.scale.setScalar(1.4 + 2.4 * grow);
      hubRing.material.opacity = 0.6 * haloK * smoothstep(13.8, 14.6, t);
      hubRing.scale.setScalar(0.9 + 1.0 * grow);
    }
    const hotK = smoothstep(15.25, 15.95, t) * (1 - smoothstep(15.98, 16.14, t));
    hubRingHot.visible = hotK > 0.002;
    if (hotK > 0.002) {
      hubRingHot.material.opacity = 0.62 * hotK;
      hubRingHot.scale.setScalar(0.6 + 0.7 * smoothstep(15.25, 16.0, t));
    }

    // converging light streaks
    const convOn = t >= 14.15 && t < 16.12;
    convLines.visible = convOn;
    if (convOn) {
      convMat.opacity = 0.85 * smoothstep(14.15, 14.8, t) * (1 - smoothstep(15.95, 16.1, t));
      let o = 0;
      for (let i = 0; i < CONV_N; i++) {
        const u = (convSeed[i * 3] + (t - 14.15) * (0.85 + 0.5 * convSeed[i * 3 + 1])) % 1;
        const rr = 0.55 + 7.2 * Math.pow(1 - u, 1.7);
        const len = (0.5 + 1.3 * u) * convSeed[i * 3 + 1];
        const dxs = convDir[i * 3];
        const dys = convDir[i * 3 + 1];
        const dzs = convDir[i * 3 + 2];
        convPos[o++] = hubX + dxs * rr;
        convPos[o++] = hubY + dys * rr;
        convPos[o++] = hubZ + dzs * rr;
        convPos[o++] = hubX + dxs * (rr + len);
        convPos[o++] = hubY + dys * (rr + len);
        convPos[o++] = hubZ + dzs * (rr + len);
      }
      convGeo.attributes.position.needsUpdate = true;
    }

    // hub warp spiral
    const warpK = smoothstep(15.32, 15.86, t) * (1 - smoothstep(15.98, 16.2, t));
    warpPlane.visible = warpK > 0.002;
    if (warpPlane.visible) {
      warpMat.uniforms.uTime.value = Math.pow(Math.max(0, t - 15.25), 1.9) * 2.6;
      warpMat.uniforms.uAmt.value = warpK;
      warpMat.uniforms.uCore.value = 0.035 + 0.05 * smoothstep(15.4, 16.0, t);
      warpMat.uniforms.uBright.value = 1.0 + 0.2 * smoothstep(15.6, 16.0, t);
    }

    // ── finale: wheel → photon ring ──────────────────────────────────────────
    const finOn = t >= 15.95;
    finale.visible = finOn;
    if (finOn) {
      const core = 0.175 * Math.pow(smoothstep(15.98, 17.2, t), 0.85);
      finMat.uniforms.uTime.value = t;
      finMat.uniforms.uCore.value = Math.max(0.0006, core);
      finMat.uniforms.uAlpha.value = smoothstep(15.96, 16.26, t);
      finMat.uniforms.uBright.value = 1.0 + 0.25 * smoothstep(16.9, 17.2, t);
      finMat.uniforms.uLine.value = smoothstep(16.72, 17.16, t);
      finMat.uniforms.uStreak.value = 0.25 + 0.75 * smoothstep(16.15, 16.85, t);
      veilMat.uniforms.uVeil.value = smoothstep(16.38, 16.96, t);
      veilMat.uniforms.uWarm.value = 0.35 + 0.5 * smoothstep(16.6, 17.1, t);
      orbMat.uniforms.uTime.value = t;
      orbMat.uniforms.uCore.value = Math.max(0.04, core);
      orbMat.uniforms.uAmt.value = smoothstep(16.4, 16.95, t);
    }

    // ── launch dust behind the rear wheel ────────────────────────────────────
    const dustOn = t > 3.6 && t < 8.6 && envVisible;
    dustPts.visible = dustOn;
    if (dustOn) {
      const life = 0.95;
      const strength = smoothstep(3.7, 4.9, t) * (0.55 + 0.45 * vNow);
      for (let i = 0; i < DUST_N; i++) {
        const a2 = (t * 0.72 + i / DUST_N) % 1;
        const age = a2 * life;
        const te = t - age;
        const ex = pxAt(Math.max(0, te)) - 0.98;
        dustPos[i * 3] = ex - age * (0.6 + dustSeed[i * 2 + 1] * 1.6);
        dustPos[i * 3 + 1] = 0.1 + age * (0.5 + 0.5 * dustSeed[i * 2]);
        dustPos[i * 3 + 2] = (dustSeed[i * 2 + 1] - 0.5) * 0.5 + age * (dustSeed[i * 2] - 0.5) * 1.1;
        dustA[i] = Math.pow(1 - a2, 1.6) * 0.24 * strength * smoothstep(0.0, 0.08, a2);
        dustS[i] = 0.16 + a2 * 0.62;
      }
      dustGeo.attributes.position.needsUpdate = true;
      dustGeo.attributes.aA.needsUpdate = true;
      dustGeo.attributes.aS.needsUpdate = true;
    }
  }

  return {
    scene,
    camera,
    update,
    onLocale(env) {
      refreshLocale((env && env.lang) || curLang);
    },
  };
}

// Chapter 3 · Ocean — "Tide & Leviathan"
// Deep midnight-sapphire moonlit sea, a pelican riding a surfboard across jewel swells,
// a continuous humpback whale surfacing and breaching in front of the moon, and a
// final freeze into a silver guilloché dial (MC3).
//
// Everything here is a pure deterministic function of localT. No wall-clock, no unseeded randomness.

import * as THREE from 'three';
import {
  clamp,
  lerp,
  smoothstep,
  pulse,
  easeOutCubic,
  easeInOutCubic,
  easeOutQuad,
  easeInQuad,
  mulberry32,
  hash2,
  hexToRgb,
  TAU,
} from '../shared/utils.js';
import {
  createBackdrop,
  createStarfield,
  glowSprite,
  glowTexture,
  softDotTexture,
  ringTexture,
  makeCanvasTexture,
} from '../shared/materials.js';
import { createText3D, createLabel3D } from '../shared/text3d.js';
import { createPelicanRider, updatePelicanRider } from '../shared/pelican.js';

const DUR = 16.84;
const FOV = 42;
const TAN_HALF = Math.tan(THREE.MathUtils.degToRad(FOV * 0.5));
// World units per stage pixel for camera-attached overlays placed 2.0 units in front of the camera.
const OVERLAY_DIST = 2.0;
const PPU = (2 * TAN_HALF * OVERLAY_DIST) / 1080;

// ─────────────────────────────────────────────────────────────────────────────
// Deterministic math helpers
// ─────────────────────────────────────────────────────────────────────────────

// Catmull-Rom through evenly spaced control values (used for whale radius profiles).
function catmullUniform(arr, u) {
  const n = arr.length - 1;
  const x = clamp(u, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(x));
  const f = x - i;
  const p0 = arr[Math.max(0, i - 1)];
  const p1 = arr[i];
  const p2 = arr[i + 1];
  const p3 = arr[Math.min(n, i + 2)];
  const f2 = f * f;
  const f3 = f2 * f;
  return 0.5 * (2 * p1 + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f2 + (-p0 + 3 * p1 - 3 * p2 + p3) * f3);
}

// Non-uniform Catmull-Rom Hermite sampler. keys: [[t, v0, v1, ...], ...] -> [v0, v1, ...]
function sampleCurve(keys, t) {
  const n = keys.length;
  if (t <= keys[0][0]) return keys[0].slice(1);
  if (t >= keys[n - 1][0]) return keys[n - 1].slice(1);
  let i = 0;
  while (i < n - 2 && t > keys[i + 1][0]) i++;
  const k0 = keys[Math.max(0, i - 1)];
  const k1 = keys[i];
  const k2 = keys[i + 1];
  const k3 = keys[Math.min(n - 1, i + 2)];
  const dt = k2[0] - k1[0];
  const s = (t - k1[0]) / dt;
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  const out = [];
  const span1 = Math.max(1e-5, k2[0] - k0[0]);
  const span2 = Math.max(1e-5, k3[0] - k1[0]);
  for (let c = 1; c < k1.length; c++) {
    const m1 = ((k2[c] - k0[c]) / span1) * dt;
    const m2 = ((k3[c] - k1[c]) / span2) * dt;
    out.push(h00 * k1[c] + h10 * m1 + h01 * k2[c] + h11 * m2);
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Wave field — shared by the ocean shader (GLSL mirrors this exactly) and JS actors
// ─────────────────────────────────────────────────────────────────────────────

const WAVES = [
  // [kx, kz, omega, amp, phase]
  [0.07, -0.11, 0.75, 0.5, 0.0],
  [-0.13, -0.16, 1.15, 0.32, 1.3],
  [0.27, -0.21, 1.6, 0.18, 4.0],
  [-0.55, -0.42, 2.2, 0.09, 0.7],
  [0.95, -0.7, 2.9, 0.045, 2.1],
];

function waveHeight(x, z, t) {
  let h = 0;
  for (let i = 0; i < WAVES.length; i++) {
    const w = WAVES[i];
    h += w[3] * Math.sin(w[0] * x + w[1] * z + w[2] * t + w[4]);
  }
  return h;
}

// ─────────────────────────────────────────────────────────────────────────────
// Ocean shaders
// ─────────────────────────────────────────────────────────────────────────────

const OCEAN_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uFreeze;
  varying vec3 vWorld;
  varying vec2 vP;
  varying float vH;

  float waveH(vec2 p, float t) {
    float h = 0.0;
    h += 0.50 * sin(0.070 * p.x - 0.110 * p.y + 0.75 * t);
    h += 0.32 * sin(-0.130 * p.x - 0.160 * p.y + 1.15 * t + 1.3);
    h += 0.18 * sin(0.270 * p.x - 0.210 * p.y + 1.60 * t + 4.0);
    h += 0.09 * sin(-0.550 * p.x - 0.420 * p.y + 2.20 * t + 0.7);
    h += 0.045 * sin(0.950 * p.x - 0.700 * p.y + 2.90 * t + 2.1);
    return h;
  }

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float tt = uTime * (1.0 - uFreeze * 0.94);
    float h = waveH(wp.xz, tt);
    wp.y += h;
    vWorld = wp.xyz;
    vP = wp.xz;
    vH = h;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OCEAN_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uFreeze;
  uniform vec3 uMoonDir;
  uniform vec3 uMoonCol;
  uniform vec3 uDeep;
  uniform vec3 uMid;
  uniform vec3 uTeal;
  uniform vec3 uFog;
  uniform vec3 uHorizon;
  uniform vec3 uEmeraldCol;
  uniform float uEmerald;
  uniform vec2 uP;
  uniform vec4 uRipples[6];
  varying vec3 vWorld;
  varying vec2 vP;
  varying float vH;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 345.45));
    p += dot(p, p + 34.345);
    return fract(p.x * p.y);
  }

  void main() {
    float t = uTime * (1.0 - uFreeze * 0.94);
    vec2 p = vP;

    // analytic derivatives of the wave field (per-pixel normal)
    float dhx = 0.0;
    float dhz = 0.0;
    float c;
    c = cos(0.070 * p.x - 0.110 * p.y + 0.75 * t);        dhx += 0.50 * 0.070 * c;  dhz += 0.50 * -0.110 * c;
    c = cos(-0.130 * p.x - 0.160 * p.y + 1.15 * t + 1.3); dhx += 0.32 * -0.130 * c; dhz += 0.32 * -0.160 * c;
    c = cos(0.270 * p.x - 0.210 * p.y + 1.60 * t + 4.0);  dhx += 0.18 * 0.270 * c;  dhz += 0.18 * -0.210 * c;
    c = cos(-0.550 * p.x - 0.420 * p.y + 2.20 * t + 0.7); dhx += 0.09 * -0.550 * c; dhz += 0.09 * -0.420 * c;
    c = cos(0.950 * p.x - 0.700 * p.y + 2.90 * t + 2.1);  dhx += 0.045 * 0.950 * c; dhz += 0.045 * -0.700 * c;

    float fade = 1.0 - uFreeze * 0.85;
    float rr1 = cos(p.x * 2.10 + p.y * 1.40 + t * 3.0);
    float rr2 = cos(p.x * -1.60 + p.y * 2.30 - t * 2.6 + 1.1);
    float rr3 = cos(p.x * 3.30 - p.y * 2.70 + t * 3.6 + 2.4);
    dhx += (0.030 * rr1 - 0.024 * rr2 + 0.016 * rr3) * fade;
    dhz += (0.022 * rr1 + 0.030 * rr2 - 0.014 * rr3) * fade;

    vec3 n = normalize(vec3(-dhx, 1.0, -dhz));
    vec3 V = normalize(cameraPosition - vWorld);

    // ── body colour: deep indigo troughs → sapphire faces → teal crests
    float crest = smoothstep(0.18, 0.92, vH + 0.12 * sin(p.x * 0.31 + p.y * 0.27 + t * 0.7));
    vec3 base = mix(uDeep, uMid, smoothstep(-0.62, 0.72, vH + 0.25));
    base *= 0.80 + 0.34 * smoothstep(-0.95, 0.55, vH);
    base = mix(base, uTeal, crest * 0.44 * (0.5 + 0.5 * max(dot(n, V), 0.0)));

    // ── fresnel sky reflection with warm tint toward the moon azimuth
    float ndv = max(dot(n, V), 0.0);
    float fres = pow(max(1.0 - ndv, 1e-4), 4.0);
    vec3 R = reflect(-V, n);
    vec3 Rf = normalize(vec3(R.x, max(R.y, 0.02), R.z));
    vec3 skyR = mix(uFog, uHorizon, 0.55);
    vec2 mAz = normalize(uMoonDir.xz);
    vec2 rAz = normalize(Rf.xz + vec2(1e-4, 0.0));
    float towardMoon = max(dot(rAz, mAz), 0.0);
    skyR += uMoonCol * pow(max(towardMoon, 1e-4), 6.0) * 0.24 * smoothstep(0.0, 0.25, Rf.y);
    vec3 col = mix(base, skyR, fres * 0.72);

    // ── moon glitter path (jittered normal for a wide shimmering lane)
    vec3 nG = normalize(n + vec3(0.055 * sin(p.y * 1.9 + t * 1.8), 0.0, 0.055 * cos(p.x * 1.6 - t * 1.6)));
    vec3 RG = reflect(-V, nG);
    float md = max(dot(RG, uMoonDir), 0.0);
    float md2 = max(dot(R, uMoonDir), 0.0);
    float glit = pow(max(md, 1e-4), 260.0) * 1.9 + pow(max(md2, 1e-4), 42.0) * 0.34 + pow(max(md, 1e-4), 18.0) * 0.11;
    float tw = 0.66 + 0.34 * sin(p.x * 1.7 + t * 2.4) * sin(p.y * 2.1 - t * 1.9);
    col += uMoonCol * glit * tw;

    // ── foam on the tallest crests
    float fn = sin(p.x * 1.15 + sin(p.y * 0.8 + t * 0.9) * 1.6 + t * 0.55) * sin(p.y * 0.95 - t * 0.45 + p.x * 0.5);
    float foam = smoothstep(0.80, 1.06, vH + 0.16 * fn);
    col = mix(col, vec3(0.56, 0.74, 0.88), foam * 0.6);

    // ── jewel-like swell sparkles (emerald / amethyst / H-alpha rose / champagne)
    vec2 gp = p * 2.35 + vec2(t * 0.22, -t * 0.17);
    vec2 cell = floor(gp);
    float hc = hash21(cell);
    vec2 jit = (vec2(hash21(cell + 1.7), hash21(cell + 3.1)) - 0.5) * 0.62;
    vec2 fc = fract(gp) - 0.5 - jit;
    float twk = 0.5 + 0.5 * sin(t * 2.6 + hc * 50.0);
    float jm = smoothstep(0.52, 0.9, hc) * (1.0 - smoothstep(0.04, 0.30, length(fc))) * twk;
    jm *= smoothstep(-0.05, 0.55, vH) * (0.35 + 0.65 * crest);
    vec3 jc = hc > 0.86 ? uEmeraldCol : (hc > 0.76 ? vec3(0.50, 0.38, 1.0) : (hc > 0.68 ? vec3(1.0, 0.34, 0.52) : vec3(1.0, 0.74, 0.38)));
    col += jc * jm * 0.72;

    // ── emerald glow tint on the opening crest lane
    float ey = (p.y + 43.0) * 0.14;
    float ex = (p.x + 2.0) * 0.032;
    float em = uEmerald * exp(-ey * ey) * exp(-ex * ex);
    col += uEmeraldCol * em * (0.14 + 0.40 * crest);

    // ── foam rings / ripples (whale surfacing, breach launch & entry, MC3 ripple)
    for (int i = 0; i < 6; i++) {
      vec4 rr = uRipples[i];
      if (rr.w > 0.002) {
        float d = distance(p, rr.xy);
        float w = 0.55 + rr.z * 0.055;
        float q = (d - rr.z) / w;
        float band = exp(-q * q) * rr.w;
        float inner = (1.0 - smoothstep(rr.z * 0.45, max(rr.z, 0.05), d)) * rr.w * 0.30;
        float f = clamp(band * 0.70 + inner, 0.0, 0.78);
        col = mix(col, vec3(0.64, 0.82, 0.93), f);
      }
    }

    // ── freeze into icy silver around the MC3 ripple centre
    float dp = distance(p, uP);
    float fr = uFreeze * (1.0 - smoothstep(1.2, 7.5, dp));
    float ang = atan(p.y - uP.y, p.x - uP.x);
    float g = 0.5 + 0.5 * sin(dp * 9.0 + sin(ang * 12.0) * 0.9);
    vec3 iceCol = mix(vec3(0.34, 0.47, 0.66), vec3(0.80, 0.90, 0.98), g);
    col = mix(col, iceCol, fr * 0.55);

    // ── distance fog into horizon
    float dist = length(cameraPosition - vWorld);
    float fogF = 1.0 - exp(-dist * dist * 0.00016);
    vec3 fogCol = mix(uFog, uHorizon, smoothstep(26.0, 130.0, dist));
    col = mix(col, fogCol, clamp(fogF, 0.0, 0.97));

    gl_FragColor = vec4(col, 1.0);
  }
`;

// ─────────────────────────────────────────────────────────────────────────────
// Emerald wave crest (match-cut in from the galaxy's tidal tail)
// ─────────────────────────────────────────────────────────────────────────────

const CREST_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uCrestX;
  varying vec2 vUv;
  varying float vHc;

  float crestH(float x, float t) {
    float a = (x - uCrestX) / 26.0;
    float h = (5.4 + 0.55 * sin(t * 1.15 + x * 0.075)) * exp(-a * a);
    float b = (x + 24.0) / 11.0;
    h += 1.3 * exp(-b * b) * (0.75 + 0.25 * sin(t * 1.7 + 1.0));
    float c = (x - 22.0) / 13.0;
    h += 1.0 * exp(-c * c) * (0.75 + 0.25 * sin(t * 1.4 + 2.0));
    return h;
  }

  void main() {
    vUv = uv;
    float x = (uv.x - 0.5) * 176.0;
    float v = uv.y;
    float hc = crestH(x, uTime);
    float vv = pow(max(v, 0.0), 0.85);
    float y = hc * vv;
    float z = -45.0 + 3.3 * v * v + 0.5 * sin(x * 0.2 + uTime * 1.3) * v;
    vHc = hc;
    gl_Position = projectionMatrix * viewMatrix * vec4(x, y - 0.35, z, 1.0);
  }
`;

const CREST_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uCrest;
  varying vec2 vUv;
  varying float vHc;

  void main() {
    float v = vUv.y;
    float u = vUv.x;
    vec3 cDeep = vec3(0.006, 0.075, 0.13);
    vec3 cMid = vec3(0.02, 0.42, 0.34);
    vec3 cHi = vec3(0.42, 0.96, 0.84);
    vec3 col = mix(cDeep, cMid, smoothstep(0.0, 0.62, v));
    col = mix(col, cHi, smoothstep(0.52, 0.9, v) * 0.85);
    float st = sin(u * 96.0 + sin(v * 9.0 + uTime * 2.0) * 2.2 + uTime * 1.4) * 0.5 + 0.5;
    float foam = smoothstep(0.58, 0.96, v) * (0.3 + 0.7 * st);
    col += vec3(0.55, 0.92, 0.86) * foam * 0.42;
    float lip = smoothstep(0.7, 0.97, v);
    float alpha = smoothstep(0.0, 0.2, v) * (1.0 - smoothstep(0.9, 1.0, v) * 0.5) * uCrest;
    gl_FragColor = vec4(col * (0.72 + 0.42 * lip), alpha);
  }
`;

// ─────────────────────────────────────────────────────────────────────────────
// Spray / foam / mist particle shader
// ─────────────────────────────────────────────────────────────────────────────

const SPRAY_VERT = /* glsl */ `
  attribute float aAlpha;
  attribute float aSize;
  attribute vec3 aColor;
  uniform float uScale;
  varying float vA;
  varying vec3 vC;
  void main() {
    vA = aAlpha;
    vC = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * uScale / max(-mv.z, 1.5), 1.0, 210.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const SPRAY_FRAG = /* glsl */ `
  varying float vA;
  varying vec3 vC;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p) * 2.0;
    float core = exp(-d * d * 5.2);
    float halo = exp(-d * d * 1.9) * 0.42;
    float a = (core + halo) * (1.0 - smoothstep(0.86, 1.0, d)) * vA;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vC * (0.82 + 0.32 * core), a);
  }
`;

// ─────────────────────────────────────────────────────────────────────────────
// Canvas art: moon, panels, dial, vignette
// ─────────────────────────────────────────────────────────────────────────────

function makeMoonTexture() {
  return makeCanvasTexture(512, 512, (c, W, H) => {
    const cx = W / 2;
    const cy = H / 2;
    const R = W * 0.47;
    c.clearRect(0, 0, W, H);
    let g = c.createRadialGradient(cx - R * 0.22, cy - R * 0.26, R * 0.05, cx, cy, R);
    g.addColorStop(0, '#fffaf0');
    g.addColorStop(0.45, '#f9ecd0');
    g.addColorStop(0.82, '#eed7a8');
    g.addColorStop(0.96, '#dfc088');
    g.addColorStop(1, '#cfae78');
    c.fillStyle = g;
    c.beginPath();
    c.arc(cx, cy, R, 0, TAU);
    c.fill();
    // soft maria
    c.save();
    c.beginPath();
    c.arc(cx, cy, R, 0, TAU);
    c.clip();
    const rng = mulberry32(9921);
    const blobs = [
      [-0.28, -0.2, 0.3, 0.22, 0.2],
      [0.14, -0.3, 0.26, 0.18, 0.16],
      [0.3, 0.08, 0.24, 0.28, 0.17],
      [-0.12, 0.28, 0.3, 0.2, 0.15],
      [-0.42, 0.16, 0.16, 0.2, 0.13],
      [0.04, -0.02, 0.14, 0.12, 0.1],
    ];
    for (const [bx, by, rx, ry, a] of blobs) {
      const x = cx + bx * R;
      const y = cy + by * R;
      const rg = c.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry) * R);
      rg.addColorStop(0, `rgba(196,160,104,${a})`);
      rg.addColorStop(0.65, `rgba(200,166,112,${a * 0.55})`);
      rg.addColorStop(1, 'rgba(205,170,115,0)');
      c.fillStyle = rg;
      c.save();
      c.translate(x, y);
      c.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry));
      c.beginPath();
      c.arc(0, 0, Math.max(rx, ry) * R, 0, TAU);
      c.fill();
      c.restore();
    }
    // craters
    for (let i = 0; i < 26; i++) {
      const a = rng() * TAU;
      const rr = Math.sqrt(rng()) * R * 0.86;
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      const s = 2 + rng() * 9;
      c.fillStyle = `rgba(190,158,110,${0.06 + rng() * 0.1})`;
      c.beginPath();
      c.arc(x, y, s, 0, TAU);
      c.fill();
      c.strokeStyle = `rgba(255,248,228,${0.08 + rng() * 0.1})`;
      c.lineWidth = 1.2;
      c.beginPath();
      c.arc(x - 0.8, y - 0.8, s, Math.PI * 0.9, Math.PI * 1.7);
      c.stroke();
    }
    // limb shading
    g = c.createRadialGradient(cx - R * 0.18, cy - R * 0.2, R * 0.3, cx, cy, R);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.72, 'rgba(255,236,200,0.04)');
    g.addColorStop(1, 'rgba(120,92,50,0.34)');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    c.restore();
  });
}

function drawSnowflake(c, x, y, size, alpha, rot) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.strokeStyle = `rgba(255,255,255,${alpha})`;
  c.lineWidth = 1.5;
  c.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    c.save();
    c.rotate((i / 6) * TAU);
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(0, -size);
    c.moveTo(0, -size * 0.55);
    c.lineTo(-size * 0.26, -size * 0.76);
    c.moveTo(0, -size * 0.55);
    c.lineTo(size * 0.26, -size * 0.76);
    c.moveTo(0, -size * 0.82);
    c.lineTo(-size * 0.18, -size * 0.96);
    c.moveTo(0, -size * 0.82);
    c.lineTo(size * 0.18, -size * 0.96);
    c.stroke();
    c.restore();
  }
  c.restore();
}

function drawDial(c, W, H) {
  const cx = W / 2;
  const cy = H / 2;
  const R = W * 0.488;
  const RF = W * 0.442;
  c.clearRect(0, 0, W, H);

  // ── bezel
  let g = c.createRadialGradient(cx - R * 0.25, cy - R * 0.3, RF * 0.92, cx, cy, R);
  g.addColorStop(0, '#f6fbff');
  g.addColorStop(0.2, '#c3d3e3');
  g.addColorStop(0.5, '#7f93a9');
  g.addColorStop(0.76, '#dce9f4');
  g.addColorStop(0.93, '#9db0c4');
  g.addColorStop(1, '#5d6e84');
  c.fillStyle = g;
  c.beginPath();
  c.arc(cx, cy, R, 0, TAU);
  c.fill();

  // ── frosted face
  g = c.createRadialGradient(cx - RF * 0.28, cy - RF * 0.34, RF * 0.04, cx, cy, RF);
  g.addColorStop(0, '#f5fafe');
  g.addColorStop(0.4, '#d7e5f1');
  g.addColorStop(0.78, '#b1c3d6');
  g.addColorStop(1, '#90a5bc');
  c.fillStyle = g;
  c.beginPath();
  c.arc(cx, cy, RF, 0, TAU);
  c.fill();

  c.save();
  c.beginPath();
  c.arc(cx, cy, RF, 0, TAU);
  c.clip();

  // frost speckle
  const rng = mulberry32(7731);
  for (let i = 0; i < 2400; i++) {
    const a = rng() * TAU;
    const rr = Math.sqrt(rng()) * RF;
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr;
    const s = 0.4 + rng() * 1.7;
    const light = rng() < 0.58;
    c.fillStyle = light ? `rgba(255,255,255,${(0.05 + rng() * 0.16).toFixed(3)})` : `rgba(38,64,96,${(0.03 + rng() * 0.09).toFixed(3)})`;
    c.beginPath();
    c.arc(x, y, s, 0, TAU);
    c.fill();
  }

  // engraved line helper (dark groove + light highlight)
  const engrave = (pathFn, lw, dark, light) => {
    c.save();
    c.translate(1.2, 1.4);
    c.strokeStyle = `rgba(42,66,98,${dark})`;
    c.lineWidth = lw;
    c.beginPath();
    pathFn(c);
    c.stroke();
    c.restore();
    c.save();
    c.translate(-0.7, -0.8);
    c.strokeStyle = `rgba(255,255,255,${light})`;
    c.lineWidth = lw * 0.72;
    c.beginPath();
    pathFn(c);
    c.stroke();
    c.restore();
  };

  // 1) outer guilloché: wavy concentric rings
  const outerR0 = RF * 0.705;
  const outerR1 = RF * 0.855;
  const nRings = 18;
  for (let k = 0; k < nRings; k++) {
    const r0 = outerR0 + (outerR1 - outerR0) * (k / (nRings - 1));
    const amp = 2.4 + (k % 2) * 0.9;
    const ph = k * 0.42;
    engrave(
      (cc) => {
        for (let i = 0; i <= 240; i++) {
          const th = (i / 240) * TAU;
          const r = r0 + amp * Math.sin(18 * th + ph);
          const x = cx + Math.cos(th) * r;
          const y = cy + Math.sin(th) * r;
          if (i === 0) cc.moveTo(x, y);
          else cc.lineTo(x, y);
        }
        cc.closePath();
      },
      2.1,
      0.32,
      0.58
    );
  }

  // 2) middle rosette: engine-turned overlapping waves
  const baseR = RF * 0.5;
  const ampR = RF * 0.155;
  const curves = 46;
  for (let k = 0; k < curves; k++) {
    const ph = (k / curves) * TAU;
    engrave(
      (cc) => {
        for (let i = 0; i <= 180; i++) {
          const th = (i / 180) * TAU;
          const r = baseR + ampR * Math.sin(9 * th + ph);
          const x = cx + Math.cos(th) * r;
          const y = cy + Math.sin(th) * r;
          if (i === 0) cc.moveTo(x, y);
          else cc.lineTo(x, y);
        }
        cc.closePath();
      },
      1.8,
      0.36,
      0.66
    );
  }

  // 3) inner fine rings
  const innerR0 = RF * 0.19;
  const innerR1 = RF * 0.33;
  for (let k = 0; k < 12; k++) {
    const r = innerR0 + (innerR1 - innerR0) * (k / 11);
    engrave(
      (cc) => {
        cc.arc(cx, cy, r, 0, TAU);
      },
      1.9,
      0.32,
      0.6
    );
  }
  // small inner rosette
  for (let k = 0; k < 16; k++) {
    const ph = (k / 16) * TAU;
    engrave(
      (cc) => {
        for (let i = 0; i <= 150; i++) {
          const th = (i / 150) * TAU;
          const r = RF * 0.128 + RF * 0.05 * Math.sin(12 * th + ph);
          const x = cx + Math.cos(th) * r;
          const y = cy + Math.sin(th) * r;
          if (i === 0) cc.moveTo(x, y);
          else cc.lineTo(x, y);
        }
        cc.closePath();
      },
      1.6,
      0.34,
      0.64
    );
  }

  // 4) minute track: 60 ticks
  for (let i = 0; i < 60; i++) {
    const th = (i / 60) * TAU - Math.PI / 2;
    const major = i % 5 === 0;
    const r1 = RF * (major ? 0.862 : 0.888);
    const r2 = RF * 0.908;
    const c0 = Math.cos(th);
    const s0 = Math.sin(th);
    c.strokeStyle = 'rgba(34,56,88,0.8)';
    c.lineWidth = major ? 5.0 : 2.2;
    c.beginPath();
    c.moveTo(cx + c0 * r1 + 1.2, cy + s0 * r1 + 1.4);
    c.lineTo(cx + c0 * r2 + 1.2, cy + s0 * r2 + 1.4);
    c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.88)';
    c.lineWidth = major ? 2.8 : 1.3;
    c.beginPath();
    c.moveTo(cx + c0 * r1, cy + s0 * r1);
    c.lineTo(cx + c0 * r2, cy + s0 * r2);
    c.stroke();
  }

  // 5) twelve icy diamond hour markers
  for (let i = 0; i < 12; i++) {
    const th = (i / 12) * TAU - Math.PI / 2;
    const r = RF * 0.948;
    const x = cx + Math.cos(th) * r;
    const y = cy + Math.sin(th) * r;
    c.save();
    c.translate(x, y);
    c.rotate(th + Math.PI / 2);
    c.beginPath();
    c.moveTo(0, -13);
    c.lineTo(8.5, 0);
    c.lineTo(0, 13);
    c.lineTo(-8.5, 0);
    c.closePath();
    const dg = c.createLinearGradient(0, -13, 0, 13);
    dg.addColorStop(0, '#ffffff');
    dg.addColorStop(0.5, '#bfe6ff');
    dg.addColorStop(1, '#7fb4de');
    c.fillStyle = dg;
    c.fill();
    c.strokeStyle = 'rgba(30,54,86,0.82)';
    c.lineWidth = 1.8;
    c.stroke();
    c.restore();
  }

  // 6) frost crystals scattered across the frosted face
  for (let i = 0; i < 14; i++) {
    const th = (i / 14) * TAU + 0.26 + (i % 2) * 0.14;
    const rr = RF * (0.56 + (i % 3) * 0.085);
    drawSnowflake(c, cx + Math.cos(th) * rr, cy + Math.sin(th) * rr, 9 + (i % 3) * 5, 0.34 + (i % 2) * 0.16, th);
  }

  // 7) polished centre boss
  g = c.createRadialGradient(cx - 8, cy - 10, 2, cx, cy, RF * 0.108);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.45, '#cfe0ef');
  g.addColorStop(0.85, '#8ea4bc');
  g.addColorStop(1, '#6d8299');
  c.fillStyle = g;
  c.beginPath();
  c.arc(cx, cy, RF * 0.108, 0, TAU);
  c.fill();
  c.strokeStyle = 'rgba(40,62,92,0.72)';
  c.lineWidth = 3.5;
  c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.85)';
  c.lineWidth = 1.8;
  c.beginPath();
  c.arc(cx, cy, RF * 0.097, 0, TAU);
  c.stroke();
  g = c.createRadialGradient(cx - 4, cy - 5, 0, cx, cy, RF * 0.04);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.6, '#cdeaff');
  g.addColorStop(1, '#6fb6e8');
  c.fillStyle = g;
  c.beginPath();
  c.arc(cx, cy, RF * 0.04, 0, TAU);
  c.fill();

  // 8) icy sheen sweep across the face
  g = c.createLinearGradient(cx - R * 0.75, cy - R * 0.85, cx + R * 0.55, cy + R * 0.75);
  g.addColorStop(0, 'rgba(255,255,255,0.46)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.10)');
  g.addColorStop(0.52, 'rgba(255,255,255,0)');
  g.addColorStop(0.8, 'rgba(16,32,60,0.14)');
  g.addColorStop(1, 'rgba(10,24,52,0.32)');
  c.fillStyle = g;
  c.beginPath();
  c.arc(cx, cy, RF, 0, TAU);
  c.fill();
  c.restore();

  // ── bezel separators & highlights
  c.strokeStyle = 'rgba(30,50,80,0.62)';
  c.lineWidth = 4.5;
  c.beginPath();
  c.arc(cx, cy, RF, 0, TAU);
  c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.72)';
  c.lineWidth = 2.2;
  c.beginPath();
  c.arc(cx, cy, RF - 4.5, 0, TAU);
  c.stroke();
  c.lineCap = 'round';
  c.strokeStyle = 'rgba(255,255,255,0.88)';
  c.lineWidth = 8;
  c.beginPath();
  c.arc(cx, cy, R * 0.972, -2.75, -1.72);
  c.stroke();
  c.strokeStyle = 'rgba(18,36,64,0.55)';
  c.lineWidth = 7;
  c.beginPath();
  c.arc(cx, cy, R * 0.972, 0.38, 1.32);
  c.stroke();
  c.lineCap = 'butt';
  c.strokeStyle = 'rgba(214,236,252,0.9)';
  c.lineWidth = 3.2;
  c.beginPath();
  c.arc(cx, cy, R - 2.5, 0, TAU);
  c.stroke();
}

function makePanelTexture(wPx, hPx, accent) {
  const S = 1.5;
  const W = Math.round(wPx * S);
  const H = Math.round(hPx * S);
  const [ar, ag, ab] = hexToRgb(accent);
  return makeCanvasTexture(W, H, (c) => {
    c.clearRect(0, 0, W, H);
    const rad = 24 * S;
    const rr = (x, y, w, h, r) => {
      c.beginPath();
      c.moveTo(x + r, y);
      c.arcTo(x + w, y, x + w, y + h, r);
      c.arcTo(x + w, y + h, x, y + h, r);
      c.arcTo(x, y + h, x, y, r);
      c.arcTo(x, y, x + w, y, r);
      c.closePath();
    };
    // soft outer shadow
    rr(0, 0, W, H, rad + 6);
    c.fillStyle = 'rgba(2,6,16,0.34)';
    c.fill();
    // body
    rr(5, 5, W - 10, H - 10, rad);
    const g = c.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, 'rgba(8, 20, 48, 0.84)');
    g.addColorStop(0.5, 'rgba(5, 14, 36, 0.66)');
    g.addColorStop(1, 'rgba(4, 10, 28, 0.56)');
    c.fillStyle = g;
    c.fill();
    // inner sheen
    rr(5, 5, W - 10, H - 10, rad);
    const sh = c.createLinearGradient(0, 0, 0, H * 0.55);
    sh.addColorStop(0, `rgba(${ar},${ag},${ab},0.10)`);
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = sh;
    c.fill();
    // border
    rr(6.5, 6.5, W - 13, H - 13, rad);
    const bg = c.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, `rgba(${ar},${ag},${ab},0.68)`);
    bg.addColorStop(0.45, `rgba(${ar},${ag},${ab},0.18)`);
    bg.addColorStop(1, 'rgba(200,220,255,0.10)');
    c.strokeStyle = bg;
    c.lineWidth = 1.7 * S;
    c.stroke();
    // accent bar on the left edge
    c.save();
    rr(5, 5, W - 10, H - 10, rad);
    c.clip();
    const bar = c.createLinearGradient(0, H * 0.14, 0, H * 0.86);
    bar.addColorStop(0, 'rgba(0,0,0,0)');
    bar.addColorStop(0.22, `rgba(${ar},${ag},${ab},0.95)`);
    bar.addColorStop(0.78, `rgba(${ar},${ag},${ab},0.85)`);
    bar.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = bar;
    c.fillRect(14 * S, H * 0.14, 4 * S, H * 0.72);
    c.restore();
  });
}

function makeVignetteTexture() {
  return makeCanvasTexture(768, 432, (c, W, H) => {
    c.clearRect(0, 0, W, H);
    c.save();
    c.translate(W / 2, H / 2);
    c.scale(1, H / W);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, W / 2);
    g.addColorStop(0, 'rgba(4,9,24,0.97)');
    g.addColorStop(0.24, 'rgba(4,10,28,0.94)');
    g.addColorStop(0.44, 'rgba(5,12,32,0.76)');
    g.addColorStop(0.7, 'rgba(5,12,32,0.42)');
    g.addColorStop(1, 'rgba(4,9,22,0.26)');
    c.fillStyle = g;
    c.fillRect(-W / 2, -W / 2, W, W);
    c.restore();
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Whale geometry builders
// ─────────────────────────────────────────────────────────────────────────────

const WHALE_L = 14;
const W_RY = [0.004, 0.056, 0.078, 0.092, 0.099, 0.103, 0.104, 0.103, 0.101, 0.098, 0.094, 0.089, 0.082, 0.074, 0.065, 0.056, 0.046, 0.037, 0.028, 0.021, 0.015];
const W_RZ = [0.004, 0.068, 0.092, 0.108, 0.117, 0.121, 0.122, 0.121, 0.118, 0.112, 0.105, 0.097, 0.088, 0.078, 0.067, 0.056, 0.045, 0.035, 0.026, 0.019, 0.013];
const profRY = (u) => catmullUniform(W_RY, u) * WHALE_L;
const profRZ = (u) => catmullUniform(W_RZ, u) * WHALE_L;

const C_SLATE_TOP = new THREE.Color('#17253f');
const C_SLATE_DEEP = new THREE.Color('#101b31');
const C_FLANK = new THREE.Color('#2b4670');
const C_BELLY = new THREE.Color('#a4b6c9');
const C_PLEAT = new THREE.Color('#3a4d69');
const C_MOUTH = new THREE.Color('#060b15');
const C_FIN_PALE = new THREE.Color('#aebfd0');
const C_FIN_WHITE = new THREE.Color('#d9e4ee');

// Body: parametric tube from rostrum (+X) to peduncle (-X). Returns geometry + metadata.
function buildWhaleBody() {
  const NU = 92;
  const NV = 48;
  const count = (NU + 1) * (NV + 1);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const idx = [];
  const tmp = new THREE.Color();
  const cA = new THREE.Color();
  const cB = new THREE.Color();

  for (let i = 0; i <= NU; i++) {
    const u = i / NU;
    const x = WHALE_L * (0.5 - u);
    const ry = profRY(u);
    const rz = profRZ(u);
    for (let j = 0; j <= NV; j++) {
      const th = (j / NV) * TAU; // 0 = dorsal ridge, PI = belly
      const cy = Math.cos(th);
      const sz = Math.sin(th);
      let y = cy * ry;
      let z = sz * rz;
      // flattened back, slightly fuller belly
      if (cy > 0) y *= 0.93;
      else y *= 1.03;
      // rostrum slightly flattened on top
      if (u < 0.14 && cy > 0.2) y *= lerp(0.86, 1.0, smoothstep(0.02, 0.14, u));
      const k = (i * (NV + 1) + j) * 3;
      pos[k] = x;
      pos[k + 1] = y;
      pos[k + 2] = z;

      // ── colour
      const topness = smoothstep(-0.42, 0.5, cy);
      cA.copy(C_BELLY).lerp(C_FLANK, topness);
      cA.lerp(C_SLATE_TOP, smoothstep(0.2, 0.92, cy) * 0.88);
      cA.lerp(C_SLATE_DEEP, smoothstep(0.55, 1.0, cy) * 0.45);
      // deterministic mottling
      const m = hash2(u * 37.0 + 1.3, th * 2.7 + 0.4);
      cA.multiplyScalar(0.86 + 0.26 * m);
      // ventral pleats: chin → navel, alternating light ridge / dark groove rows
      const pleatZone = smoothstep(-0.16, -0.44, cy) * smoothstep(0.015, 0.05, u) * (1 - smoothstep(0.42, 0.55, u));
      if (pleatZone > 0.01) {
        const groove = j % 2 === 0 ? 1 : 0;
        const grooveK = groove * 0.74 * pleatZone;
        cA.lerp(C_PLEAT, grooveK);
        if (!groove) cA.lerp(C_FIN_WHITE, 0.16 * pleatZone);
      }
      // mouth line along both flanks of the head
      const mouthZone = (u > 0.012 && u < 0.2 && cy > -0.24 && cy < 0.03) ? 1 : 0;
      if (mouthZone) {
        const edge = Math.min(smoothstep(0.012, 0.03, u), 1 - smoothstep(0.16, 0.2, u));
        cA.lerp(C_MOUTH, 0.86 * edge);
      }
      // pale chin patch
      const chin = smoothstep(-0.5, -0.9, cy) * (1 - smoothstep(0.1, 0.22, u));
      cA.lerp(C_FIN_WHITE, chin * 0.25);
      col[k] = cA.r;
      col[k + 1] = cA.g;
      col[k + 2] = cA.b;
    }
  }
  for (let i = 0; i < NU; i++) {
    for (let j = 0; j < NV; j++) {
      const a = i * (NV + 1) + j;
      const b = a + 1;
      const c = a + (NV + 1);
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return { geo, NU, NV, base: pos.slice(), count };
}

// Pectoral fin: long tapered blade, span along -X, chord along Z, thickness along Y.
function buildPectoralFin() {
  const finLen = 0.3 * WHALE_L;
  const baseChord = 0.088 * WHALE_L;
  const NS = 30;
  const NC = 10;
  const cols = NS + 1;
  const rows = NC + 1;
  const count = cols * rows * 2;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const idx = [];
  const tmp = new THREE.Color();
  const topCol = new THREE.Color('#182741');
  const tipCol = new THREE.Color('#d5e0ea');

  const surf = (s, c) => {
    const tip = Math.sqrt(Math.max(1 - Math.pow(s, 5.0), 0.0));
    const taperTip = Math.max(tip, 0.02);
    const chord = baseChord * (1.0 - 0.42 * Math.pow(s, 1.25)) * taperTip;
    const knob = 0.085 * Math.pow(Math.abs(Math.sin(s * Math.PI * 8.0)), 0.7) * (0.35 + 0.65 * s) * (s < 0.96 ? 1 : 0);
    const le = 0.5 * chord + knob;
    const te = -0.5 * chord;
    const z = le + (te - le) * c;
    const x = -s * finLen;
    const th = 0.26 * (1 - 0.72 * s) * (0.22 + 0.78 * Math.pow(Math.sin(Math.PI * clamp(c, 0, 1)), 0.7)) * (0.35 + 0.65 * taperTip);
    const camber = -0.06 * chord * Math.sin(Math.PI * c);
    return { x, z, th, camber, s, c, taperTip };
  };

  let vi = 0;
  for (let side = 0; side < 2; side++) {
    const sign = side === 0 ? 1 : -1;
    for (let i = 0; i <= NS; i++) {
      const s = i / NS;
      for (let j = 0; j <= NC; j++) {
        const c = j / NC;
        const q = surf(s, c);
        const k = vi * 3;
        pos[k] = q.x;
        pos[k + 1] = sign * q.th * 0.5 + q.camber;
        pos[k + 2] = q.z;
        if (side === 0) {
          tmp.copy(topCol).multiplyScalar(0.85 + 0.25 * hash2(s * 13.0, c * 5.0));
        } else {
          tmp.copy(C_FIN_PALE).lerp(C_FIN_WHITE, smoothstep(0.45, 0.9, s) * 0.8);
          tmp.multiplyScalar(0.84 + 0.22 * hash2(s * 11.0 + 4.0, c * 6.0));
        }
        col[k] = tmp.r;
        col[k + 1] = tmp.g;
        col[k + 2] = tmp.b;
        vi++;
      }
    }
  }
  const baseTop = 0;
  const baseBot = cols * rows;
  for (let side = 0; side < 2; side++) {
    const off = side === 0 ? baseTop : baseBot;
    for (let i = 0; i < NS; i++) {
      for (let j = 0; j < NC; j++) {
        const a = off + i * rows + j;
        const b = a + 1;
        const c = a + rows;
        const d = c + 1;
        if (side === 0) idx.push(a, b, c, b, d, c);
        else idx.push(a, c, b, b, c, d);
      }
    }
  }
  // close the leading/trailing edges with thin quad strips so the blade reads as solid
  for (let j = 0; j < NC; j++) {
    const t0 = baseTop + j;
    const t1 = baseTop + j + 1;
    const b0 = baseBot + j;
    const b1 = baseBot + j + 1;
    idx.push(t0, b0, t1, t1, b0, b1);
    const k0 = baseTop + NS * rows + j;
    const k1 = k0 + 1;
    const m0 = baseBot + NS * rows + j;
    const m1 = m0 + 1;
    idx.push(k0, k1, m0, k1, m1, m0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// Tail fluke: two swept lobes with a central notch, span along Z, chord along X.
function buildFluke() {
  const halfSpan = 0.168 * WHALE_L;
  const baseChord = 0.15 * WHALE_L;
  const NS = 44;
  const NC = 8;
  const cols = NS + 1;
  const rows = NC + 1;
  const count = cols * rows * 2;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const idx = [];
  const tmp = new THREE.Color();
  const topCol = new THREE.Color('#15223b');
  const edgeCol = new THREE.Color('#31486c');

  const surf = (s, c) => {
    const as = Math.abs(s);
    const taper = Math.pow(Math.max(1 - Math.pow(as, 2.6), 0), 0.72);
    const notch = 1 - 0.24 * Math.exp(-(s / 0.15) * (s / 0.15));
    const chord = baseChord * taper * notch;
    const xle = 0.3 * Math.pow(as, 1.7) - 0.06;
    const xte = xle - chord;
    const x = xle + (xte - xle) * c;
    const th = 0.17 * Math.pow(Math.max(1 - as * 0.86, 0.0), 0.9) * Math.pow(Math.sin(Math.PI * clamp(c, 0, 1)), 0.62) * (0.32 + 0.68 * taper) + 0.012;
    const camber = 0.05 * chord * Math.sin(Math.PI * c);
    return { x, z: s * halfSpan, th, camber, as, c, taper };
  };

  let vi = 0;
  for (let side = 0; side < 2; side++) {
    const sign = side === 0 ? 1 : -1;
    for (let i = 0; i <= NS; i++) {
      const s = -1 + (2 * i) / NS;
      for (let j = 0; j <= NC; j++) {
        const c = j / NC;
        const q = surf(s, c);
        const k = vi * 3;
        pos[k] = q.x;
        pos[k + 1] = sign * q.th * 0.5 + q.camber;
        pos[k + 2] = q.z;
        if (side === 0) {
          tmp.copy(topCol).lerp(edgeCol, smoothstep(0.55, 1.0, c) * 0.7);
          tmp.multiplyScalar(0.84 + 0.28 * hash2(s * 9.0 + 2.0, c * 4.0));
        } else {
          tmp.copy(C_FIN_PALE).lerp(C_FIN_WHITE, 0.4 + 0.4 * smoothstep(0.5, 1.0, c));
          tmp.multiplyScalar(0.82 + 0.22 * hash2(s * 8.0 + 5.0, c * 4.0));
        }
        col[k] = tmp.r;
        col[k + 1] = tmp.g;
        col[k + 2] = tmp.b;
        vi++;
      }
    }
  }
  const baseTop = 0;
  const baseBot = cols * rows;
  for (let side = 0; side < 2; side++) {
    const off = side === 0 ? baseTop : baseBot;
    for (let i = 0; i < NS; i++) {
      for (let j = 0; j < NC; j++) {
        const a = off + i * rows + j;
        const b = a + 1;
        const c = a + rows;
        const d = c + 1;
        if (side === 0) idx.push(a, b, c, b, d, c);
        else idx.push(a, c, b, b, c, d);
      }
    }
  }
  for (let j = 0; j < NC; j++) {
    const t0 = baseTop + j;
    const t1 = t0 + 1;
    const b0 = baseBot + j;
    const b1 = b0 + 1;
    idx.push(t0, b0, t1, t1, b0, b1);
    const k0 = baseTop + NS * rows + j;
    const k1 = k0 + 1;
    const m0 = baseBot + NS * rows + j;
    const m1 = m0 + 1;
    idx.push(k0, k1, m0, k1, m1, m0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function buildDorsalFin(darkMat) {
  const shape = new THREE.Shape();
  shape.moveTo(-0.62, -0.08);
  shape.quadraticCurveTo(0.05, -0.02, 0.52, -0.06);
  shape.quadraticCurveTo(0.3, 0.12, 0.02, 0.46);
  shape.quadraticCurveTo(-0.2, 0.24, -0.62, -0.08);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2, curveSegments: 10 });
  geo.translate(0, 0, -0.08);
  return new THREE.Mesh(geo, darkMat);
}

// ─────────────────────────────────────────────────────────────────────────────
// Whale choreography (pure functions of time)
// ─────────────────────────────────────────────────────────────────────────────

const BR = { tL: 11.14, tE: 14.62, xL: -3.0, xE: 13.0, zL: -22.0, zE: -19.0, bulge: 7.5, H: 7.4, baseY: -0.6, tHand: 10.86 };

// [t, x, y, z, pitch, roll, finSpread, arch, flukeUp]
const SURF_KEYS = [
  [4.2, -20.0, -2.9, -22.8, 0.02, 0.36, 0.1, 0.0, 0.0],
  [5.0, -18.9, -1.25, -22.5, 0.0, 0.38, 0.18, 0.12, 0.0],
  [7.2, -15.6, -1.12, -22.2, 0.03, 0.34, 0.3, 0.18, 0.0],
  [8.6, -13.0, -0.95, -22.0, 0.05, 0.26, 0.55, 0.12, 0.05],
  [9.7, -10.8, -0.7, -21.9, -0.16, 0.18, 0.88, 0.06, 0.35],
  [10.4, -8.4, -0.62, -22.1, -0.5, 0.1, 0.8, 0.0, 0.9],
  [10.86, -4.29, -3.17, -24.1, 1.057, 0.04, 0.78, -0.2, 0.3],
];

const WHALE_DT = BR.tE - BR.tL;

function whaleState(t) {
  const st = { x: 0, y: -16, z: -22, pitch: 0, roll: 0.2, yaw: 0, arch: 0, latAmp: 0.5, phase: t * 1.9, finSpread: 0.15, flukeUp: 0 };
  if (t < 4.2) {
    return st;
  }
  if (t < BR.tHand) {
    const k = sampleCurve(SURF_KEYS, t);
    st.x = k[0];
    st.y = k[1];
    st.z = k[2];
    st.pitch = k[3];
    st.roll = k[4];
    st.finSpread = k[5];
    st.arch = k[6];
    st.flukeUp = k[7] + 0.2 * Math.sin(t * 2.6 - 0.8) * smoothstep(8.4, 9.6, t);
    st.latAmp = 0.55;
    st.phase = t * 2.0;
    st.yaw = 0.06 * Math.sin(t * 0.8 + 0.5);
    return st;
  }
  const u = (t - BR.tL) / WHALE_DT;
  st.x = BR.xL + (BR.xE - BR.xL) * u;
  st.y = 4 * BR.H * u * (1 - u) + BR.baseY;
  st.z = BR.zL + (BR.zE - BR.zL) * u + BR.bulge * Math.sin(Math.PI * u);
  if (u <= 1) {
    st.pitch = 0.18 + 0.88 * Math.cos(Math.PI * u) - 0.1 * Math.sin(Math.PI * u);
  } else {
    st.pitch = -0.7 - (u - 1) * 1.5;
  }
  const pre = 1 - smoothstep(0, 0.12, u);
  st.roll = 0.04 * pre + 0.07 * Math.sin(u * Math.PI * 2.0) * (1 - smoothstep(0.9, 1.0, u));
  st.yaw = -0.04 * Math.sin(u * Math.PI);
  st.finSpread = lerp(0.78, 1.0, smoothstep(-0.05, 0.12, u));
  st.arch = lerp(-0.2, 0.55, smoothstep(0.05, 0.45, u)) - 0.85 * smoothstep(0.42, 0.72, u) + 0.3 * smoothstep(0.8, 1.0, u);
  st.flukeUp = 0.35 + 0.35 * Math.sin(u * Math.PI * 2.4 + 0.4) * (1 - 0.5 * smoothstep(0.6, 1.0, u));
  st.latAmp = 0.22;
  st.phase = t * 3.0;
  return st;
}

const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _quat = new THREE.Quaternion();
const _v3 = new THREE.Vector3();

function whalePoint(st, lx, ly, lz, out) {
  _euler.set(st.roll, st.yaw, st.pitch, 'YXZ');
  _quat.setFromEuler(_euler);
  out.set(lx, ly, lz).applyQuaternion(_quat);
  out.x += st.x;
  out.y += st.y;
  out.z += st.z;
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Pelican path
// ─────────────────────────────────────────────────────────────────────────────

const PELICAN_KEYS = [
  // t, x
  [0.0, -11.4],
  [0.86, -8.8],
  [4.0, -5.8],
  [8.0, -2.1],
  [11.14, 0.8],
  [13.0, 2.2],
  [15.2, 3.0],
  [15.9, 4.7],
  [16.5, 7.4],
  [16.84, 9.2],
];

function pelicanX(t) {
  return sampleCurve(PELICAN_KEYS, t)[0];
}

function pelicanZ(t) {
  return -1.2 + 0.45 * Math.sin(t * 0.36 + 0.4);
}

function pelicanYaw(t) {
  return -0.1 + 0.06 * Math.sin(t * 0.5 + 0.3);
}

// ─────────────────────────────────────────────────────────────────────────────
// Camera choreography
// ─────────────────────────────────────────────────────────────────────────────

const CAM_KEYS = [
  // t, px, py, pz, tx, ty, tz
  [0.0, 0.0, 2.1, 15.6, 0.0, 4.6, -22.0],
  [1.2, 0.2, 2.5, 14.6, 0.0, 3.6, -22.0],
  [3.5, 0.9, 2.9, 14.0, -0.6, 3.3, -23.0],
  [5.5, 0.6, 3.2, 13.8, -3.0, 3.3, -23.5],
  [7.5, -0.6, 3.5, 13.6, -7.0, 3.4, -23.0],
  [9.5, -1.4, 3.2, 13.2, -6.0, 3.8, -22.5],
  [10.9, -0.6, 2.9, 13.2, -2.5, 4.4, -22.0],
  [11.9, 1.6, 2.9, 13.2, 0.9, 5.0, -18.0],
  [12.9, 4.6, 3.1, 13.0, 1.1, 3.9, -13.0],
  [13.8, 6.0, 3.0, 13.4, 6.2, 4.0, -15.0],
  [14.6, 7.4, 2.8, 13.8, 10.8, 3.0, -17.5],
  [15.3, 5.6, 3.3, 13.2, 8.2, 1.4, -15.5],
  [15.8, 4.0, 4.2, 11.6, 4.4, 0.6, -8.0],
  [16.3, 1.8, 6.8, 7.6, 1.5, 0.1, -4.2],
  [16.84, 1.5, 10.2, 2.2, 1.5, 0.0, -4.0],
];

const MOON_POS = new THREE.Vector3(16, 30, -152);
const MOON_RADIUS = 13.5;
const RIPPLE_P = { x: 1.5, z: -4.0 };

// ─────────────────────────────────────────────────────────────────────────────
// createOcean
// ─────────────────────────────────────────────────────────────────────────────

export function createOcean(ctx) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.1, 800);
  scene.add(camera);

  // ── Lights (moon key from behind-right, cool fill from camera-left, hemisphere)
  const moonDir = MOON_POS.clone().normalize();
  const moonLight = new THREE.DirectionalLight(0xffe2b8, 1.55);
  moonLight.position.copy(moonDir).multiplyScalar(120);
  moonLight.target.position.set(0, 4, -12);
  scene.add(moonLight, moonLight.target);

  const coolFill = new THREE.DirectionalLight(0x6fb0ff, 0.62);
  coolFill.position.set(-26, 14, 34);
  coolFill.target.position.set(0, 4, -12);
  scene.add(coolFill, coolFill.target);

  const hemi = new THREE.HemisphereLight(0x3d63b0, 0x050b18, 0.55);
  scene.add(hemi);

  // ── Sky, stars, moon
  scene.add(createBackdrop({ top: '#03071a', bottom: '#0a1c40', accent: '#ffc98a', accentStrength: 0.15, radius: 260 }));

  const stars = createStarfield({
    count: 1500,
    radius: 190,
    innerRadius: 90,
    flat: 0.6,
    seed: 41,
    size: 2.0,
    opacity: 0.92,
    color: '#e6eeff',
    accent: '#ffd9a0',
    accentChance: 0.18,
    twinkle: 0.42,
  });
  scene.add(stars);

  const moon = new THREE.Mesh(
    new THREE.CircleGeometry(MOON_RADIUS, 72),
    new THREE.MeshBasicMaterial({ map: makeMoonTexture(), transparent: true, depthWrite: false, fog: false })
  );
  moon.position.copy(MOON_POS);
  moon.lookAt(0, 3, 10);
  moon.renderOrder = -50;
  scene.add(moon);

  const moonGlowA = glowSprite({ color: '#ffd9a0', size: 46, opacity: 0.44 });
  moonGlowA.position.copy(MOON_POS).multiplyScalar(0.995);
  const moonGlowB = glowSprite({ color: '#ffcf90', size: 120, opacity: 0.15 });
  moonGlowB.position.copy(MOON_POS).multiplyScalar(0.99);
  const moonGlowC = glowSprite({ color: '#8fb0ff', size: 260, opacity: 0.055 });
  moonGlowC.position.copy(MOON_POS).multiplyScalar(0.985);
  scene.add(moonGlowA, moonGlowB, moonGlowC);

  // horizon mist banks (soft additive, low opacity)
  const mistBanks = [];
  const mistDefs = [
    [-46, 5.0, -128, 130, 15, '#5f86d8', 0.1],
    [-8, 4.0, -118, 110, 12, '#7aa2e8', 0.09],
    [26, 5.5, -126, 120, 14, '#ffd3a0', 0.1],
    [62, 4.5, -122, 100, 12, '#6f95de', 0.08],
    [-80, 6.0, -120, 110, 14, '#4f74c4', 0.08],
  ];
  for (const [x, y, z, sx, sy, col, op] of mistDefs) {
    const sp = glowSprite({ color: col, size: 1, opacity: op });
    sp.position.set(x, y, z);
    sp.scale.set(sx, sy, 1);
    scene.add(sp);
    mistBanks.push({ sp, op, ph: x * 0.13 });
  }

  // ── Ocean
  const oceanGeo = new THREE.PlaneGeometry(440, 440, 160, 160);
  oceanGeo.rotateX(-Math.PI / 2);
  oceanGeo.translate(0, 0, -130);
  const oceanUniforms = {
    uTime: { value: 0 },
    uFreeze: { value: 0 },
    uMoonDir: { value: moonDir.clone() },
    uMoonCol: { value: new THREE.Color('#ffe0b0') },
    uDeep: { value: new THREE.Color('#081a42') },
    uMid: { value: new THREE.Color('#17437f') },
    uTeal: { value: new THREE.Color('#1f93ad') },
    uFog: { value: new THREE.Color('#071630') },
    uHorizon: { value: new THREE.Color('#1a3b74') },
    uEmeraldCol: { value: new THREE.Color('#2cf2c9') },
    uEmerald: { value: 1 },
    uP: { value: new THREE.Vector2(RIPPLE_P.x, RIPPLE_P.z) },
    uRipples: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 1, 0)) },
  };
  const oceanMat = new THREE.ShaderMaterial({
    uniforms: oceanUniforms,
    vertexShader: OCEAN_VERT,
    fragmentShader: OCEAN_FRAG,
  });
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.frustumCulled = false;
  scene.add(ocean);

  // ── Emerald crest at the horizon
  const crestUniforms = {
    uTime: { value: 0 },
    uCrest: { value: 1 },
    uCrestX: { value: -2.0 },
  };
  const crestMat = new THREE.ShaderMaterial({
    uniforms: crestUniforms,
    vertexShader: CREST_VERT,
    fragmentShader: CREST_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const crest = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 140, 16), crestMat);
  crest.frustumCulled = false;
  crest.renderOrder = 2;
  scene.add(crest);

  const crestGlows = [];
  const crestGlowDefs = [
    [-30, 2.6, 30, 0.26],
    [-14, 3.8, 40, 0.32],
    [1, 4.6, 46, 0.36],
    [15, 3.6, 38, 0.3],
    [30, 2.6, 30, 0.24],
    [0, 7.5, 150, 0.16],
  ];
  for (const [x, y, s, op] of crestGlowDefs) {
    const sp = glowSprite({ color: '#2cf2c9', size: s, opacity: op });
    sp.position.set(x, y, -47);
    if (s > 100) sp.scale.set(s * 2.1, s * 0.42, 1);
    else sp.scale.set(s * 1.9, s * 0.8, 1);
    scene.add(sp);
    crestGlows.push({ sp, op });
  }

  // ── Pelican rider
  const rider = createPelicanRider({ pose: 'surfboard' });
  scene.add(rider);

  // ── Whale
  const whale = new THREE.Group();
  whale.name = 'HumpbackWhale';
  whale.rotation.order = 'YXZ';
  scene.add(whale);

  const whaleMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.24,
    metalness: 0.06,
    clearcoat: 0.85,
    clearcoatRoughness: 0.2,
    sheen: 0.4,
    sheenRoughness: 0.5,
    sheenColor: new THREE.Color('#6fa6ff'),
  });
  const whaleDark = new THREE.MeshPhysicalMaterial({
    color: '#182742',
    roughness: 0.3,
    metalness: 0.08,
    clearcoat: 0.8,
    clearcoatRoughness: 0.24,
  });

  const bodyData = buildWhaleBody();
  const bodyMesh = new THREE.Mesh(bodyData.geo, whaleMat);
  bodyMesh.frustumCulled = false;
  whale.add(bodyMesh);
  const { NU, NV, base: bodyBase, count: bodyCount } = bodyData;
  const bdz = new Float32Array(NU + 1);
  const bdy = new Float32Array(NU + 1);

  // fluke
  const fluke = new THREE.Mesh(buildFluke(), whaleMat);
  fluke.rotation.order = 'YXZ';
  fluke.frustumCulled = false;
  whale.add(fluke);

  // pectoral fins
  const finGeo = buildPectoralFin();
  const fins = [];
  for (const s of [1, -1]) {
    const pivot = new THREE.Group();
    pivot.position.set(WHALE_L * (0.5 - 0.27), -0.05 * WHALE_L, s * 0.085 * WHALE_L);
    pivot.rotation.order = 'YXZ';
    const mesh = new THREE.Mesh(finGeo, whaleMat);
    mesh.frustumCulled = false;
    pivot.add(mesh);
    whale.add(pivot);
    fins.push({ pivot, mesh, sign: s });
  }

  // dorsal fin
  const dorsalU = 0.62;
  const dorsal = buildDorsalFin(whaleDark);
  const dorsalBase = new THREE.Vector3(WHALE_L * (0.5 - dorsalU), profRY(dorsalU) * 0.9, 0);
  whale.add(dorsal);

  // tubercles on the rostrum (single instanced draw)
  const tubGeo = new THREE.SphereGeometry(0.085, 8, 6);
  const tubRows = [0.03, 0.052, 0.074, 0.096, 0.118, 0.14];
  const tubCols = [0.0, 0.5, -0.5, 1.0, -1.0];
  const tubMesh = new THREE.InstancedMesh(tubGeo, whaleDark, tubRows.length * tubCols.length);
  {
    const rngT = mulberry32(5501);
    const dummy = new THREE.Object3D();
    let ti = 0;
    for (const u of tubRows) {
      const ry = profRY(u);
      const rz = profRZ(u);
      for (const ang of tubCols) {
        const th = ang * 0.62;
        const x = WHALE_L * (0.5 - u);
        const y = Math.cos(th) * ry * 0.97 + 0.02;
        const z = Math.sin(th) * rz * 0.97;
        const s = 0.7 + rngT() * 0.7;
        dummy.position.set(x, y, z);
        dummy.scale.set(s, s * 0.85, s);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        tubMesh.setMatrixAt(ti++, dummy.matrix);
      }
    }
    tubMesh.instanceMatrix.needsUpdate = true;
  }
  whale.add(tubMesh);

  // eyes
  for (const s of [1, -1]) {
    const eu = 0.128;
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 10), new THREE.MeshPhysicalMaterial({ color: '#05070c', roughness: 0.08, clearcoat: 1.0 }));
    eye.position.set(WHALE_L * (0.5 - eu), -0.12, s * profRZ(eu) * 0.97);
    whale.add(eye);
  }

  // ── Spray / foam / mist particles (precomputed, deterministic)
  const sprayParts = [];
  const rng = mulberry32(0x0cea2026);
  const tmpV = new THREE.Vector3();

  function addDroplet(tb, ox, oy, oz, vx, vy, vz, life, size, kind = 0, grav = 1) {
    // kind: 0 droplet, 1 mist, 2 ice
    let r = 0.7;
    let g = 0.84;
    let b = 0.95;
    if (kind === 1) {
      r = 0.4;
      g = 0.54;
      b = 0.76;
    } else if (kind === 2) {
      r = 0.62;
      g = 0.82;
      b = 1.0;
    }
    sprayParts.push({ tb, ox, oy, oz, vx, vy, vz, life, size, r, g, b, kill: kind === 0 ? 1 : 0, grav });
  }

  function pelicanYAt(x, z, t) {
    return waveHeight(x, z, t) + 0.06;
  }

  // 1) pelican landing splash
  {
    const tb = 0.86;
    const px0 = pelicanX(tb);
    const pz0 = pelicanZ(tb);
    for (let i = 0; i < 64; i++) {
      const a = rng() * TAU;
      const rr = 0.4 + rng() * 1.5;
      addDroplet(
        tb + rng() * 0.06,
        px0 + Math.cos(a) * rr,
        pelicanYAt(px0, pz0, tb) + 0.05,
        pz0 + Math.sin(a) * rr * 0.7,
        Math.cos(a) * (0.7 + rng() * 1.7) - 0.5,
        1.6 + rng() * 3.4,
        Math.sin(a) * (0.7 + rng() * 1.5),
        0.5 + rng() * 0.55,
        0.45 + rng() * 0.9
      );
    }
  }
  // 2) bow spray while riding
  for (let tb = 0.98; tb < 15.3; tb += 0.055) {
    const px0 = pelicanX(tb);
    const pz0 = pelicanZ(tb);
    const yaw = pelicanYaw(tb);
    const hx = Math.cos(yaw);
    const hz = -Math.sin(yaw);
    const bx = px0 + hx * 1.85;
    const bz = pz0 + hz * 1.85;
    const by = waveHeight(bx, bz, tb) + 0.1;
    for (let k = 0; k < 1; k++) {
      addDroplet(
        tb + rng() * 0.03,
        bx + (rng() - 0.5) * 0.3,
        by,
        bz + (rng() - 0.5) * 0.5,
        -hx * (0.9 + rng() * 1.6) + (rng() - 0.5) * 0.6,
        0.7 + rng() * 1.7,
        -hz * (0.9 + rng() * 1.6) + (rng() - 0.5) * 1.3,
        0.4 + rng() * 0.4,
        0.34 + rng() * 0.55
      );
    }
  }
  // 3) whale surfacing: water sheeting off the back
  for (let tb = 4.95; tb < 10.45; tb += 0.07) {
    const st = whaleState(tb);
    for (let k = 0; k < 3; k++) {
      const u = 0.12 + rng() * 0.74;
      const lx = WHALE_L * (0.5 - u);
      const ry = profRY(u);
      const rz = profRZ(u);
      const side = rng() < 0.5 ? -1 : 1;
      const ly = (rng() - 0.35) * ry * 0.9;
      const lz = side * rz * 0.94;
      whalePoint(st, lx, ly, lz, tmpV);
      addDroplet(tb + rng() * 0.05, tmpV.x, tmpV.y, tmpV.z, (rng() - 0.5) * 2.0, 0.9 + rng() * 2.2, side * (0.3 + rng() * 1.2) + (rng() - 0.5) * 0.8, 0.55 + rng() * 0.5, 0.5 + rng() * 1.0);
    }
  }
  // 4) blowhole mist
  for (const tb of [5.7, 7.1, 8.5, 9.7, 10.5]) {
    const st = whaleState(tb);
    const u = 0.105;
    const lx = WHALE_L * (0.5 - u);
    const ly = profRY(u) * 0.95;
    for (let k = 0; k < 14; k++) {
      whalePoint(st, lx + (rng() - 0.5) * 0.3, ly, (rng() - 0.5) * 0.4, tmpV);
      addDroplet(tb + rng() * 0.16, tmpV.x, tmpV.y + 0.1, tmpV.z, -0.5 + rng() * 1.0, 2.6 + rng() * 3.4, (rng() - 0.5) * 1.3, 1.0 + rng() * 0.9, 2.2 + rng() * 3.2, 1, 0.26);
    }
  }
  // 5) breach launch splash
  {
    const tb = 11.14;
    for (let i = 0; i < 180; i++) {
      const ox = -1.2 + (rng() - 0.5) * 7.5;
      const oz = -22.0 + (rng() - 0.5) * 6.5;
      addDroplet(tb + rng() * 0.12, ox, 0.2, oz, (rng() - 0.42) * 5.2, 3.6 + rng() * 8.6, (rng() - 0.5) * 5.6, 0.8 + rng() * 0.9, 0.55 + rng() * 1.7);
    }
    for (let i = 0; i < 18; i++) {
      addDroplet(tb + 0.05 + rng() * 0.25, -1.2 + (rng() - 0.5) * 6.5, 0.6, -22 + (rng() - 0.5) * 5.0, (rng() - 0.5) * 2.6, 2.6 + rng() * 4.2, (rng() - 0.5) * 2.6, 1.2 + rng() * 1.0, 2.6 + rng() * 3.8, 1, 0.26);
    }
  }
  // 6) breach water sheet trailing off the body in the air
  for (let tb = 11.18; tb < 14.36; tb += 0.06) {
    const st = whaleState(tb);
    const st2 = whaleState(tb + 0.04);
    const wvx = (st2.x - st.x) / 0.04;
    const wvy = (st2.y - st.y) / 0.04;
    for (let k = 0; k < 4; k++) {
      const u = 0.04 + rng() * 0.9;
      const th = rng() * TAU;
      const lx = WHALE_L * (0.5 - u);
      const ly = Math.cos(th) * profRY(u);
      const lz = Math.sin(th) * profRZ(u);
      whalePoint(st, lx, ly, lz, tmpV);
      addDroplet(
        tb + rng() * 0.04,
        tmpV.x,
        tmpV.y,
        tmpV.z,
        wvx * 0.28 + Math.cos(th) * (0.3 + rng() * 0.9) + (rng() - 0.5) * 0.8,
        wvy * 0.22 + Math.sin(th) * (0.4 + rng() * 1.0) + (rng() - 0.3) * 0.9,
        Math.sin(th) * (0.5 + rng() * 1.0) + (rng() - 0.5) * 0.9,
        0.45 + rng() * 0.55,
        0.34 + rng() * 0.8
      );
    }
  }
  // 7) entry splash (head-first crash)
  {
    const tb = 14.4;
    for (let i = 0; i < 240; i++) {
      const ox = 13.5 + (rng() - 0.5) * 8.5;
      const oz = -19.0 + (rng() - 0.5) * 7.5;
      addDroplet(tb + rng() * 0.14, ox, 0.25, oz, (rng() - 0.5) * 5.6, 4.0 + rng() * 10.4, (rng() - 0.5) * 7.0, 0.9 + rng() * 1.0, 0.6 + rng() * 2.0);
    }
    for (let i = 0; i < 22; i++) {
      addDroplet(tb + 0.04 + rng() * 0.3, 13.5 + (rng() - 0.5) * 7.0, 0.8, -19 + (rng() - 0.5) * 5.5, (rng() - 0.5) * 3.2, 3.0 + rng() * 4.6, (rng() - 0.5) * 3.0, 1.3 + rng() * 1.0, 3.0 + rng() * 4.6, 1, 0.26);
    }
  }
  // 8) tail slap
  {
    const tb = 14.92;
    for (let i = 0; i < 104; i++) {
      const ox = 8.6 + (rng() - 0.5) * 4.6;
      const oz = -19.0 + (rng() - 0.5) * 4.2;
      addDroplet(tb + rng() * 0.1, ox, 0.2, oz, (rng() - 0.5) * 3.6, 2.6 + rng() * 6.2, (rng() - 0.5) * 4.2, 0.7 + rng() * 0.7, 0.5 + rng() * 1.4);
    }
  }
  // 9) icy sparkles rising from the frozen ripple
  for (let i = 0; i < 44; i++) {
    const a = rng() * TAU;
    const rr = 0.3 + rng() * 2.4;
    addDroplet(15.72 + rng() * 0.7, RIPPLE_P.x + Math.cos(a) * rr, 0.15, RIPPLE_P.z + Math.sin(a) * rr, (rng() - 0.5) * 0.3, 0.45 + rng() * 0.9, (rng() - 0.5) * 0.3, 0.8 + rng() * 0.6, 0.35 + rng() * 0.55, 2, 0.05);
  }

  const sprayCount = sprayParts.length;
  const sprayPos = new Float32Array(sprayCount * 3);
  const sprayAlpha = new Float32Array(sprayCount);
  const spraySize = new Float32Array(sprayCount);
  const sprayCol = new Float32Array(sprayCount * 3);
  for (let i = 0; i < sprayCount; i++) {
    const p = sprayParts[i];
    sprayPos[i * 3 + 1] = -50;
    sprayCol[i * 3] = p.r;
    sprayCol[i * 3 + 1] = p.g;
    sprayCol[i * 3 + 2] = p.b;
  }
  const sprayGeo = new THREE.BufferGeometry();
  sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3));
  sprayGeo.setAttribute('aAlpha', new THREE.BufferAttribute(sprayAlpha, 1));
  sprayGeo.setAttribute('aSize', new THREE.BufferAttribute(spraySize, 1));
  sprayGeo.setAttribute('aColor', new THREE.BufferAttribute(sprayCol, 3));
  const sprayMat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 340 } },
    vertexShader: SPRAY_VERT,
    fragmentShader: SPRAY_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sprayPoints = new THREE.Points(sprayGeo, sprayMat);
  sprayPoints.frustumCulled = false;
  sprayPoints.renderOrder = 6;
  scene.add(sprayPoints);

  // ── Foam wake behind the surfboard
  const WAKE_N = 104;
  const wakeRng = mulberry32(0x5a4e2026);
  const wakeOff = new Float32Array(WAKE_N);
  const wakeLat = new Float32Array(WAKE_N);
  const wakeAmp = new Float32Array(WAKE_N);
  const wakePos = new Float32Array(WAKE_N * 3);
  const wakeAlpha = new Float32Array(WAKE_N);
  const wakeSize = new Float32Array(WAKE_N);
  const wakeCol = new Float32Array(WAKE_N * 3);
  for (let i = 0; i < WAKE_N; i++) {
    wakeOff[i] = wakeRng();
    wakeLat[i] = wakeRng() * 2 - 1;
    wakeAmp[i] = wakeRng();
    wakeCol[i * 3] = 0.58;
    wakeCol[i * 3 + 1] = 0.84;
    wakeCol[i * 3 + 2] = 0.92;
  }
  const wakeGeo = new THREE.BufferGeometry();
  wakeGeo.setAttribute('position', new THREE.BufferAttribute(wakePos, 3));
  wakeGeo.setAttribute('aAlpha', new THREE.BufferAttribute(wakeAlpha, 1));
  wakeGeo.setAttribute('aSize', new THREE.BufferAttribute(wakeSize, 1));
  wakeGeo.setAttribute('aColor', new THREE.BufferAttribute(wakeCol, 3));
  const wakeMat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 340 } },
    vertexShader: SPRAY_VERT,
    fragmentShader: SPRAY_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const wakePoints = new THREE.Points(wakeGeo, wakeMat);
  wakePoints.frustumCulled = false;
  wakePoints.renderOrder = 5;
  scene.add(wakePoints);

  // ───────────────────────────────────────────────────────────────────────────
  // Camera-attached overlay: data cards + MC3 dial
  // ───────────────────────────────────────────────────────────────────────────

  function makeFader(group) {
    const bases = new Map();
    const capture = () => {
      group.traverse((o) => {
        if (o.material && 'opacity' in o.material && !bases.has(o.material)) bases.set(o.material, o.material.opacity);
      });
    };
    capture();
    return {
      recapture() {
        bases.clear();
        capture();
      },
      set(k) {
        group.visible = k > 0.003;
        if (!group.visible) return;
        group.traverse((o) => {
          if (o.material && bases.has(o.material)) o.material.opacity = bases.get(o.material) * k;
        });
      },
    };
  }

  const overlay = new THREE.Group();
  overlay.name = 'OceanOverlay';
  camera.add(overlay);

  // ── Streak card (local 2.6 – 7.2)
  const SC = { cx: 385, cy: 315, w: 550, h: 326 };
  const streakGroup = new THREE.Group();
  streakGroup.position.set((SC.cx - 960) * PPU, (540 - SC.cy) * PPU, -OVERLAY_DIST);
  overlay.add(streakGroup);
  const scL = (x, y, z = 0) => new THREE.Vector3((x - SC.cx) * PPU, (SC.cy - y) * PPU, z);
  {
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(SC.w * PPU, SC.h * PPU),
      new THREE.MeshBasicMaterial({ map: makePanelTexture(SC.w, SC.h, '#2cf2c9'), transparent: true, depthTest: false, depthWrite: false })
    );
    panel.position.z = -0.012;
    panel.renderOrder = 1;
    streakGroup.add(panel);
  }
  const streakLabel = createLabel3D(' ', {
    height: 34 * PPU,
    color: '#eafff8',
    weight: 700,
    letterSpacing: 5,
    fontSize: 120,
    pill: { fill: 'rgba(8,46,44,0.74)', border: 'rgba(44,242,201,0.62)', borderWidth: 3.4, radius: 40 },
  });
  streakLabel.position.copy(scL(142, 190));
  streakGroup.add(streakLabel);
  const streakNum = createText3D('127', {
    height: 196 * PPU,
    depth: 44 * PPU,
    layers: 8,
    gradient: ['#f4fffb', '#2cf2c9'],
    stroke: '#ffe29a',
    strokeWidth: 0.05,
    sideColor: '#0b4a46',
    sideBright: '#35c9b4',
    glowColor: '#2cf2c9',
    glowOpacity: 0.22,
    weight: 800,
    letterSpacing: 2,
  });
  streakNum.position.copy(scL(136, 318));
  streakGroup.add(streakNum);
  const streakUnit = createLabel3D(' ', {
    height: 52 * PPU,
    color: '#ffe29a',
    weight: 700,
    letterSpacing: 2,
    stroke: 'rgba(50,32,4,0.6)',
    strokeWidth: 0.03,
  });
  streakGroup.add(streakUnit);
  const streakDate = createLabel3D(' ', {
    height: 22 * PPU,
    color: 'rgba(226,238,255,0.88)',
    weight: 600,
    letterSpacing: 2.4,
    fontSize: 96,
  });
  streakDate.position.copy(scL(SC.cx, 444));
  streakGroup.add(streakDate);
  const streakFader = makeFader(streakGroup);

  // ── Peak-day card (local 11.8 – 15.3)
  const PK = { cx: 415, cy: 340, w: 610, h: 380 };
  const peakGroup = new THREE.Group();
  peakGroup.position.set((PK.cx - 960) * PPU, (540 - PK.cy) * PPU, -OVERLAY_DIST);
  overlay.add(peakGroup);
  const pkL = (x, y, z = 0) => new THREE.Vector3((x - PK.cx) * PPU, (PK.cy - y) * PPU, z);
  {
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(PK.w * PPU, PK.h * PPU),
      new THREE.MeshBasicMaterial({ map: makePanelTexture(PK.w, PK.h, '#ffbe5c'), transparent: true, depthTest: false, depthWrite: false })
    );
    panel.position.z = -0.012;
    panel.renderOrder = 1;
    peakGroup.add(panel);
  }
  const peakLabel = createLabel3D(' ', {
    height: 34 * PPU,
    color: '#fff3d6',
    weight: 700,
    letterSpacing: 5,
    fontSize: 120,
    pill: { fill: 'rgba(56,36,8,0.74)', border: 'rgba(255,190,92,0.66)', borderWidth: 3.4, radius: 40 },
  });
  peakLabel.position.copy(pkL(142, 188));
  peakGroup.add(peakLabel);
  const peakDate = createText3D('2026-12-23', {
    height: 66 * PPU,
    depth: 14 * PPU,
    layers: 5,
    gradient: ['#fffaf0', '#dcd0b8'],
    stroke: 'rgba(10,16,30,0.55)',
    strokeWidth: 0.03,
    sideColor: '#27324d',
    sideBright: '#8a9cba',
    weight: 700,
    letterSpacing: 1.5,
  });
  peakDate.position.copy(pkL(142, 254));
  peakGroup.add(peakDate);
  const peakToken = createText3D('7.70亿', {
    height: 158 * PPU,
    depth: 40 * PPU,
    layers: 8,
    gradient: ['#fff8e2', '#ffbe5c'],
    stroke: '#ffe9b8',
    strokeWidth: 0.05,
    sideColor: '#7a4a1a',
    sideBright: '#e2a850',
    glowColor: '#ffbe5c',
    glowOpacity: 0.22,
    weight: 800,
    letterSpacing: 1,
  });
  peakToken.position.copy(pkL(136, 374));
  peakGroup.add(peakToken);
  const peakCalls = createLabel3D(' ', {
    height: 44 * PPU,
    color: '#fff4dc',
    weight: 700,
    letterSpacing: 1.5,
    stroke: 'rgba(30,18,4,0.6)',
    strokeWidth: 0.03,
  });
  peakGroup.add(peakCalls);
  const peakCallsUnit = createLabel3D(' ', {
    height: 30 * PPU,
    color: 'rgba(255,214,140,0.94)',
    weight: 600,
    letterSpacing: 1.5,
  });
  peakGroup.add(peakCallsUnit);
  const peakFader = makeFader(peakGroup);

  // ── MC3 darkening plane
  const darkMat = new THREE.MeshBasicMaterial({
    map: makeVignetteTexture(),
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
  });
  const darkPlane = new THREE.Mesh(new THREE.PlaneGeometry(2 * 2.6 * TAN_HALF * (16 / 9), 2 * 2.6 * TAN_HALF), darkMat);
  darkPlane.position.set(0, 0, -2.6);
  darkPlane.renderOrder = 11;
  darkPlane.visible = false;
  overlay.add(darkPlane);

  // ── MC3 silver guilloché dial (centre 960,540, radius ~150px)
  const dialPivot = new THREE.Group();
  dialPivot.position.set(0, 0, -OVERLAY_DIST);
  overlay.add(dialPivot);
  const dialTex = makeCanvasTexture(1024, 1024, (c, W, H) => drawDial(c, W, H), { anisotropy: 8 });
  const dialMat = new THREE.MeshBasicMaterial({ map: dialTex, transparent: true, opacity: 0, depthTest: false, depthWrite: false });
  const dialDisc = new THREE.Mesh(new THREE.CircleGeometry(150 * PPU, 96), dialMat);
  dialDisc.renderOrder = 14;
  dialPivot.add(dialDisc);

  const dialRingGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(440 * PPU, 440 * PPU),
    new THREE.MeshBasicMaterial({ map: ringTexture(), color: new THREE.Color('#8fd4ff'), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false })
  );
  dialRingGlow.position.z = -0.004;
  dialRingGlow.renderOrder = 13;
  dialPivot.add(dialRingGlow);

  const dialGlint = glowSprite({ color: '#eaf6ff', size: 150 * PPU, opacity: 0, depthTest: false });
  dialGlint.position.set(-52 * PPU, 56 * PPU, -0.008);
  dialGlint.renderOrder = 15;
  dialPivot.add(dialGlint);

  const dialFlash = glowSprite({ color: '#bfe8ff', size: 520 * PPU, opacity: 0, depthTest: false });
  dialFlash.position.set(0, 0, -0.02);
  dialFlash.renderOrder = 12;
  overlay.add(dialFlash);

  const iceRings = [];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: ringTexture(), color: new THREE.Color('#c4ecff'), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false })
    );
    m.position.set(0, 0, -OVERLAY_DIST - 0.03);
    m.renderOrder = 12;
    overlay.add(m);
    iceRings.push(m);
  }

  // ── Locale handling
  const localeState = { lang: null };

  function refreshLocale(lang) {
    const lg = lang === 'en' ? 'en' : 'zh';
    const v = ctx.view(lg);
    const facts = ctx.derived.facts;

    // streak card
    streakLabel.userData.setText(ctx.t('label_streak', lg));
    streakNum.userData.setText(v.streakDays);
    streakUnit.userData.setText(ctx.t('label_streakUnit', lg));
    streakDate.userData.setText(`${facts.streakStart} — ${facts.streakEnd}`);
    const numW = streakNum.userData.width / PPU;
    streakNum.position.copy(scL(136, 318));
    streakNum.position.x += streakNum.userData.width / 2;
    const unitX = 136 + numW + 20;
    streakUnit.position.copy(scL(unitX, 352));
    streakUnit.position.x += streakUnit.userData.width / 2;

    // peak card
    peakLabel.userData.setText(ctx.t('label_peakDay', lg));
    peakDate.userData.setText(v.peakDay);
    peakToken.userData.setText(v.peakDayToken);
    peakCalls.userData.setText(v.peakDayCalls);
    peakCallsUnit.userData.setText(ctx.t('label_callsUnit', lg));
    peakToken.position.copy(pkL(136, 374));
    peakToken.position.x += peakToken.userData.width / 2;
    peakDate.position.copy(pkL(142, 254));
    peakDate.position.x += peakDate.userData.width / 2;
    peakCalls.position.copy(pkL(144, 484));
    peakCalls.position.x += peakCalls.userData.width / 2;
    const callsX = 144 + peakCalls.userData.width / PPU + 12;
    peakCallsUnit.position.copy(pkL(callsX, 489));
    peakCallsUnit.position.x += peakCallsUnit.userData.width / 2;

    streakFader.recapture();
    peakFader.recapture();
    localeState.lang = lg;
  }

  refreshLocale(ctx.lang || 'zh');

  // ───────────────────────────────────────────────────────────────────────────
  // Per-frame update
  // ───────────────────────────────────────────────────────────────────────────

  const camTmp = new THREE.Vector3();
  const tgtTmp = new THREE.Vector3();
  const ripples = oceanUniforms.uRipples.value;

  function update(localT, duration, env) {
    const t = clamp(Number.isFinite(localT) ? localT : 0, 0, DUR);
    if (env && env.lang && env.lang !== localeState.lang) refreshLocale(env.lang);

    // ── global time uniforms
    oceanUniforms.uTime.value = t;
    crestUniforms.uTime.value = t;
    stars.material.uniforms.uTime.value = t;

    // ── emerald crest fade (MC2 → ocean)
    const crestK = 1 - smoothstep(1.25, 2.8, t);
    crestUniforms.uCrest.value = crestK;
    crest.visible = crestK > 0.003;
    oceanUniforms.uEmerald.value = crestK;
    for (const g of crestGlows) {
      g.sp.material.opacity = g.op * crestK * (0.86 + 0.14 * Math.sin(t * 2.2 + g.sp.position.x * 0.3));
      g.sp.visible = crestK > 0.003;
    }

    // ── moon & mist drift
    moonGlowA.material.opacity = 0.44 + 0.03 * Math.sin(t * 0.8);
    for (const m of mistBanks) {
      m.sp.material.opacity = m.op * (0.8 + 0.2 * Math.sin(t * 0.35 + m.ph));
    }

    // ── freeze (MC3)
    const freezeK = smoothstep(15.45, 16.7, t);
    oceanUniforms.uFreeze.value = freezeK;

    // ── ripples: [0] surfacing, [1] launch, [2] entry A, [3] entry B, [4] MC3 A, [5] MC3 B
    for (let i = 0; i < 6; i++) ripples[i].set(0, 0, 1, 0);
    if (t > 4.7 && t < 11.2) {
      const st = whaleState(Math.min(t, 11.1));
      const s = smoothstep(4.7, 5.7, t) * (1 - smoothstep(10.5, 11.15, t));
      ripples[0].set(st.x - 1.0, st.z + 0.4, 2.4 + 0.75 * (t - 4.7), 0.55 * s);
    }
    {
      const age = t - 11.12;
      if (age > 0 && age < 2.2) {
        const p = age / 2.2;
        ripples[1].set(-1.5, -21.5, 2.2 + 9.0 * easeOutCubic(p), 0.9 * Math.pow(1 - p, 1.25));
      }
    }
    {
      const age = t - 14.36;
      if (age > 0 && age < 2.4) {
        const p = age / 2.4;
        ripples[2].set(13.6, -19.0, 2.6 + 11.0 * easeOutCubic(p), 0.95 * Math.pow(1 - p, 1.15));
      }
    }
    {
      const age = t - 14.66;
      if (age > 0 && age < 2.1) {
        const p = age / 2.1;
        ripples[3].set(11.6, -19.2, 1.8 + 8.5 * easeOutCubic(p), 0.75 * Math.pow(1 - p, 1.25));
      }
    }
    {
      const age = t - 15.3;
      if (age > 0) {
        const p = clamp(age / 1.35, 0, 1);
        ripples[4].set(RIPPLE_P.x, RIPPLE_P.z, 0.45 + 1.9 * easeOutCubic(p), 0.85 * (1 - 0.55 * smoothstep(0.6, 1.0, p)));
      }
    }
    {
      const age = t - 15.72;
      if (age > 0) {
        const p = clamp(age / 1.0, 0, 1);
        ripples[5].set(RIPPLE_P.x, RIPPLE_P.z, 0.3 + 1.15 * easeOutCubic(p), 0.62 * (1 - 0.5 * smoothstep(0.5, 1.0, p)));
      }
    }

    // ── pelican rider
    const px = pelicanX(t);
    const pz = pelicanZ(t);
    const yaw = pelicanYaw(t);
    const hx = Math.cos(yaw);
    const hz = -Math.sin(yaw);
    const waveY = waveHeight(px, pz, t);
    const slopeX = (waveHeight(px + 0.9, pz, t) - waveHeight(px - 0.9, pz, t)) / 1.8;
    const slopeZ = (waveHeight(px, pz + 0.7, t) - waveHeight(px, pz - 0.7, t)) / 1.4;
    const air = 1 - smoothstep(0.0, 0.86, t);
    const drop = 7.6 * air * air;
    const airPitch = -0.34 * air;
    rider.position.set(px, waveY - 0.5 + drop, pz);
    rider.rotation.order = 'YXZ';
    rider.rotation.y = yaw + air * 0.25;
    rider.rotation.x = -Math.atan(slopeZ) * 0.85 + Math.sin(t * 1.1 + 0.4) * 0.03 + air * 0.2;
    rider.rotation.z = Math.atan(slopeX) + airPitch + 0.03 * Math.sin(t * 1.7);
    const ride = smoothstep(0.9, 1.4, t);
    updatePelicanRider(rider, t, {
      pose: 'surfboard',
      speed: 1.05 + 0.2 * Math.sin(t * 0.6),
      wingSpread: 0.94 + 0.06 * Math.sin(t * 1.3 + 0.5) - 0.1 * air,
      lean: -0.07 + Math.atan(slopeX) * 0.35 + Math.sin(t * 1.5 + 0.2) * 0.03,
      bob: 1.25,
    });
    // pelican fades into the dark push-down at the very end
    const riderVis = t < 16.5;
    rider.visible = riderVis;

    // ── foam wake
    {
      const active = smoothstep(0.9, 1.25, t) * (1 - smoothstep(15.25, 15.7, t));
      for (let i = 0; i < WAKE_N; i++) {
        const ph = (t * 0.6 + wakeOff[i]) % 1;
        const dist = 1.6 + ph * 7.4;
        const lat = wakeLat[i] * (0.25 + ph * 2.3);
        const x = px - hx * dist - hz * lat;
        const z = pz - hz * dist + hx * lat;
        const k = i * 3;
        wakePos[k] = x;
        wakePos[k + 1] = waveHeight(x, z, t) + 0.07;
        wakePos[k + 2] = z;
        wakeAlpha[i] = active * Math.pow(1 - ph, 1.5) * (0.34 + 0.4 * wakeAmp[i]) * smoothstep(0, 0.08, ph + 0.05);
        wakeSize[i] = 0.42 + ph * 1.55;
      }
      wakeGeo.attributes.position.needsUpdate = true;
      wakeGeo.attributes.aAlpha.needsUpdate = true;
      wakeGeo.attributes.aSize.needsUpdate = true;
      wakePoints.visible = active > 0.002;
    }

    // ── whale
    const wst = whaleState(t);
    const whaleOn = t > 4.1 && t < 15.42;
    whale.visible = whaleOn;
    if (whaleOn) {
      whale.position.set(wst.x, wst.y, wst.z);
      whale.rotation.set(wst.roll, wst.yaw, wst.pitch);

      // body undulation (lateral swim wave + vertical arch), grows toward the tail
      for (let i = 0; i <= NU; i++) {
        const u = i / NU;
        const w = smoothstep(0.28, 1.0, u);
        const w2 = w * w;
        bdz[i] = wst.latAmp * w2 * Math.sin(wst.phase - u * 3.3);
        bdy[i] = wst.arch * w2;
      }
      const bp = bodyData.geo.attributes.position.array;
      for (let i = 0; i <= NU; i++) {
        const dy = bdy[i];
        const dz = bdz[i];
        const rowStart = i * (NV + 1) * 3;
        for (let j = 0; j <= NV; j++) {
          const k = rowStart + j * 3;
          bp[k + 1] = bodyBase[k + 1] + dy;
          bp[k + 2] = bodyBase[k + 2] + dz;
        }
      }
      bodyData.geo.attributes.position.needsUpdate = true;
      bodyData.geo.computeVertexNormals();

      // fluke follows the bent tail tip
      const du = WHALE_L / NU;
      const dzd = (bdz[NU] - bdz[NU - 2]) / (2 * du);
      const dyd = (bdy[NU] - bdy[NU - 2]) / (2 * du);
      fluke.position.set(-WHALE_L * 0.5 + 0.12, bdy[NU], bdz[NU]);
      fluke.rotation.set(0, -Math.atan(dzd), Math.atan(dyd) - wst.flukeUp * 0.85);

      // pectoral fins
      const fs = clamp(wst.finSpread, 0, 1.1);
      for (const f of fins) {
        const s = f.sign;
        const flutter = Math.sin(t * 1.4 + s * 0.7) * 0.05;
        f.pivot.rotation.set(s * lerp(-0.12, 0.3, fs), s * lerp(0.1, 0.52, fs), lerp(0.62, -0.2, fs) + flutter + s * 0.0);
      }

      // dorsal fin rides the arch of the back
      const dIdx = Math.round(dorsalU * NU);
      dorsal.position.set(dorsalBase.x, dorsalBase.y + bdy[dIdx] - 0.06, bdz[dIdx]);
      dorsal.rotation.set(0, -Math.atan((bdz[dIdx] - bdz[Math.max(0, dIdx - 3)]) / (3 * du)), 0.2);
    }

    // ── spray particles
    {
      const sp = sprayGeo.attributes.position.array;
      for (let i = 0; i < sprayCount; i++) {
        const p = sprayParts[i];
        const age = t - p.tb;
        if (age <= 0 || age >= p.life) {
          sprayAlpha[i] = 0;
          continue;
        }
        const x = p.ox + p.vx * age;
        const y = p.oy + p.vy * age - 4.5 * p.grav * age * age;
        const z = p.oz + p.vz * age;
        if (p.kill && y < waveHeight(x, z, t) - 0.3) {
          sprayAlpha[i] = 0;
          continue;
        }
        const k = age / p.life;
        sp[i * 3] = x;
        sp[i * 3 + 1] = y;
        sp[i * 3 + 2] = z;
        sprayAlpha[i] = Math.min(1, age / 0.05) * Math.pow(1 - k, 1.25) * 0.82;
        spraySize[i] = p.size * (p.kill ? 0.8 + 0.55 * k : 0.8 + 1.9 * k);
      }
      sprayGeo.attributes.position.needsUpdate = true;
      sprayGeo.attributes.aAlpha.needsUpdate = true;
      sprayGeo.attributes.aSize.needsUpdate = true;
    }

    // ── cards
    {
      const appear = smoothstep(2.6, 3.15, t);
      const vanish = 1 - smoothstep(6.68, 7.2, t);
      const k = appear * vanish;
      streakGroup.visible = k > 0.003;
      if (streakGroup.visible) {
        const slide = (1 - appear) * -30 * PPU;
        streakGroup.position.set((SC.cx - 960) * PPU + slide, (540 - SC.cy) * PPU + (1 - appear) * 8 * PPU, -OVERLAY_DIST);
        streakFader.set(k);
      }
    }
    {
      const appear = smoothstep(11.8, 12.38, t);
      const vanish = 1 - smoothstep(14.82, 15.32, t);
      const k = appear * vanish;
      peakGroup.visible = k > 0.003;
      if (peakGroup.visible) {
        peakGroup.position.set((PK.cx - 960) * PPU - (1 - appear) * 26 * PPU, (540 - PK.cy) * PPU - (1 - appear) * 14 * PPU, -OVERLAY_DIST);
        peakFader.set(k);
      }
    }

    // ── MC3 dial
    {
      const dark = smoothstep(15.45, 16.45, t);
      darkMat.opacity = dark * 0.96;
      darkPlane.visible = dark > 0.002;

      const kd = smoothstep(15.52, 16.3, t);
      dialPivot.visible = kd > 0.002;
      if (dialPivot.visible) {
        const s = 0.58 + 0.42 * easeOutCubic(smoothstep(15.52, 16.38, t));
        dialPivot.scale.setScalar(s);
        dialPivot.rotation.z = (DUR - t) * 0.2;
        dialMat.opacity = kd;
        dialRingGlow.material.opacity = kd * 0.5;
        const settle = smoothstep(16.0, 16.84, t);
        dialGlint.material.opacity = kd * (0.28 + 0.42 * Math.sin(clamp((t - 15.9) / 0.6, 0, 1) * Math.PI) + 0.18 * settle);
      }
      dialFlash.material.opacity = 0.5 * Math.exp(-Math.pow((t - 16.3) / 0.17, 2));
      for (let i = 0; i < 3; i++) {
        const start = 15.4 + i * 0.2;
        const p = (t - start) / 0.82;
        const m = iceRings[i];
        if (p > 0 && p < 1) {
          const sc = (0.34 + 1.42 * easeOutCubic(p)) * 320 * PPU;
          m.scale.set(sc, sc, 1);
          m.material.opacity = 0.7 * Math.sin(p * Math.PI) * (1 - 0.3 * p);
          m.visible = true;
        } else {
          m.visible = false;
        }
      }
    }

    // ── camera
    {
      const c = sampleCurve(CAM_KEYS, t);
      const float = 1 - smoothstep(15.2, 16.0, t);
      camTmp.set(
        c[0] + Math.sin(t * 0.47 + 0.6) * 0.1 * float,
        c[1] + Math.sin(t * 0.63 + 1.1) * 0.06 * float,
        c[2]
      );
      tgtTmp.set(
        c[3] + Math.sin(t * 0.41 + 0.2) * 0.16 * float,
        c[4] + Math.sin(t * 0.55 + 2.0) * 0.08 * float,
        c[5]
      );
      camera.position.copy(camTmp);
      camera.lookAt(tgtTmp);
      camera.rotation.z += Math.sin(t * 0.38 + 0.9) * 0.006 * float;
    }
  }

  function onLocale(env) {
    refreshLocale(env && env.lang ? env.lang : 'zh');
  }

  update(0, DUR, { lang: ctx.lang || 'zh' });

  return { scene, camera, update, onLocale };
}

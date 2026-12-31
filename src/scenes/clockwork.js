import * as THREE from 'three';
import {
  mulberry32,
  clamp,
  lerp,
  smoothstep,
  smootherstep,
  easeOutExpo,
  easeInOutCubic,
  createStarfield,
  makeComposer,
} from '../shared/visual-kit.js';
import { createPelicanRig } from '../shared/pelican.js';
import { createOdometer, easeOutOdometer } from '../shared/odometer.js';
import { createHeroNumeral, heroSpeedRamp } from '../shared/hero-numerals.js';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

// ---------------------------------------------------------------------------
// V3 haute-horlogerie layout (world: +X = 3 o'clock, -Z = 12 o'clock, +Y = up)
//   mainplate top y = 0 | giants y 0.19..0.53 | mid train y 0.65..0.85
//   bridges y 0.97..1.19 | tourbillon @ 6 o'clock (0, 6.5) | hands y 2.10+
//   dial ring y 1.66 (aperture r<9.7) | phase rotors y 2.78
// ---------------------------------------------------------------------------
const CASE_R = 15.0;
const APERTURE_R = 9.7;
const CHAPTER_IN = 12.8;
const CHAPTER_OUT = 14.42;

const LAYER_MOD = { G: 0.125, M: 0.09, B: 0.06 };
const LAYER_Y = { G: 0.36, M: 0.75, B: 1.275 };
const LAYER_THICK = { G: 0.34, M: 0.2, B: 0.11 };
const BRIDGE_Y = 0.97;
const BRIDGE_T = 0.19;
const CAGE = { x: 0, z: 6.5 };
const RUBY_CENTER = new THREE.Vector3(0, 2.36, 0);
const PHASE_Y = 2.78;
const PHASE_SCALE = 0.94;
const PHASE_A_POS = new THREE.Vector3(-2.36, PHASE_Y, 3.1);
const PHASE_B_POS = new THREE.Vector3(2.28, PHASE_Y, 3.1);

// Phase puzzle constants
const PUZZLE_MODULE = 0.088;
const GEAR_A_TEETH = 32;
const GEAR_B_TEETH = 24;
const RP_A = (PUZZLE_MODULE * GEAR_A_TEETH) / 2;
const RP_B = (PUZZLE_MODULE * GEAR_B_TEETH) / 2;
const R_TIP_A = RP_A + PUZZLE_MODULE * 0.36;
const R_TIP_B = RP_B + PUZZLE_MODULE * 0.36;
const OFFSET_A = 90 * DEG;
const OFFSET_B = 135 * DEG;

// Going train tree. Same-layer "mesh" links are solved from exact pitch sums
// (module-identical), coax = pinion/ratchet riding the same arbor.
const TRAIN_DEFS = [
  { id: 'B', layer: 'G', n: 48, x: -4.4, z: -4.85, ratio: 0.22, dropAt: 1.95, spokes: 6, mat: 'rose', kind: 'barrel' },
  { id: 'C', layer: 'G', n: 38, mesh: 'B', ang: -8, dropAt: 2.45, spokes: 5, mat: 'rose' },
  { id: 'T', layer: 'G', n: 40, mesh: 'C', ang: 14, dropAt: 2.95, spokes: 5, mat: 'rose' },
  { id: 'tPin', layer: 'M', n: 10, coax: 'T', mat: 'blued', pinion: true },
  { id: 'M1', layer: 'M', n: 40, mesh: 'tPin', ang: 83.25, spokes: 5, mat: 'rh' },
  { id: 'M2', layer: 'M', n: 48, mesh: 'M1', ang: 126.75, spokes: 6, mat: 'rose' },
  { id: 'F', layer: 'M', n: 44, x: 1.493, z: 4.582, mesh: 'M2', spokes: 5, mat: 'rh' },
  { id: 'cPin', layer: 'M', n: 10, x: 0, z: 6.5, mesh: 'F', mat: 'blued', pinion: true },
  { id: 'ratchet', layer: 'B', n: 30, x: -4.4, z: -4.85, coax: 'B', spokes: 5, mat: 'steel' },
  { id: 'crownW', layer: 'B', n: 16, mesh: 'ratchet', ang: -128, spokes: 4, mat: 'rose' },
];

const TRAIN = (() => {
  const m = (a, n) => ((a % n) + n) % n;
  const map = {};
  const list = [];
  for (const d of TRAIN_DEFS) {
    const g = { ...d, mod: LAYER_MOD[d.layer] };
    g.rp = (g.mod * g.n) / 2;
    g.rTip = g.rp + g.mod * 0.36;
    if (g.coax) {
      const p = map[g.coax];
      g.x = p.x; g.z = p.z; g.phase = p.phase; g.ratio = p.ratio;
    } else if (g.mesh) {
      const p = map[g.mesh];
      if (g.x === undefined) {
        const r = (p.n + g.n) * g.mod / 2;
        const a = g.ang * DEG;
        g.x = p.x + r * Math.cos(a);
        g.z = p.z + r * Math.sin(a);
      }
      g.ratio = -p.ratio * p.n / g.n;
      const phi = Math.atan2(g.z - p.z, g.x - p.x);
      const stepP = TAU / p.n, stepC = TAU / g.n;
      const dp = m(phi + p.phase, stepP);
      const dc = m(TAU / (2 * g.n) - (dp * p.n) / g.n, stepC);
      g.phase = m(dc - (phi + Math.PI), stepC);
    } else {
      g.phase = 0;
    }
    map[g.id] = g;
    list.push(g);
  }
  return { map, list };
})();

// Pelican rail: arc at r = 9.0 (inside the 9.7 dial aperture, 7:45 -> 10:00), riding then launched
const RAIL_R = 9.0;
const RAIL_PHI0 = 231;
const RAIL_PHI1 = 297;
const PEL_U_TABLE = [
  [0.0, 0.045], [1.0, 0.07], [1.3, 0.14], [1.7, 0.24], [2.5, 0.44],
  [3.25, 0.58], [4.1, 0.72], [4.8, 0.87], [5.3, 0.96],
];

// Gear-train wake-up after solve (solveAt = 10.0s, duration = 12.13s): driveTime integrates a speed multiplier that
// ramps x17 at 10.0s and eases back near the ruby starburst leap into AGI (10.8-12.13s).
function smoothInt(a, b, x) {
  if (x <= a) return 0;
  const w = b - a;
  if (x >= b) return x - (a + b) * 0.5;
  const s = (x - a) / w;
  return w * (s * s * s - 0.5 * s * s * s * s);
}
function driveTime(t) {
  return t + 16 * smoothInt(10.0, 10.55, t) - 7 * smoothInt(11.45, 12.13, t);
}

const SPARK_VERT = `
attribute vec3 aVel;
attribute float aSeed;
uniform float uAge;
uniform float uPixelRatio;
varying float vAlpha;
void main() {
  float age = max(0.0, uAge);
  float damp = 1.0 - exp(-age * 5.0);
  vec3 p = position + aVel * damp * 1.35;
  p.y += age * 2.2 - age * age * 9.5;
  p.y = max(p.y, 0.02);
  vAlpha = (uAge >= 0.0 && age < 0.8) ? (1.0 - smoothstep(0.25, 0.8, age)) : 0.0;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp((3.5 + aSeed * 5.0) * uPixelRatio * (5.0 / max(0.6, -mv.z)), 1.5, 18.0);
}
`;

const SPARK_FRAG = `
varying float vAlpha;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r2 = dot(d, d);
  if (r2 > 0.25) discard;
  float g = exp(-r2 * 22.0);
  gl_FragColor = vec4(vec3(1.65, 1.08, 0.5), g * vAlpha);
}
`;

const FLARE_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FLARE_FRAG = `
uniform float uStrength;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float armX = exp(-abs(p.y) * 190.0) * exp(-abs(p.x) * 3.6);
  float armY = exp(-abs(p.x) * 190.0) * exp(-abs(p.y) * 3.6);
  float glow = exp(-dot(p, p) * 520.0) * 1.6 + exp(-dot(p, p) * 110.0) * 0.24;
  vec3 gold = vec3(1.35, 1.0, 0.55);
  vec3 col = gold * (armX + armY) * 1.5 + vec3(1.5, 1.28, 0.95) * glow;
  gl_FragColor = vec4(col * uStrength, 1.0);
}
`;

// Expanding concentric halo shockwave behind the flying pelican glider (pure function of uAge/uLife).
const HALO_RING_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const HALO_RING_FRAG = `
uniform float uAge;
uniform float uLife;
uniform float uSeed;
uniform float uTime;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;
  float prog = clamp(uAge / max(uLife, 1e-4), 0.0, 1.0);
  float ang = atan(p.y, p.x);

  // Subtle radial shimmer noise driven by angle & deterministic seed
  float shimmer = 0.80 + 0.20 * sin(ang * 14.0 + uSeed * 43.0 + uTime * 3.4)
                       * (0.65 + 0.35 * sin(ang * 29.0 - uSeed * 17.0));

  // Razor inner champagne-gold shock ring
  float r1 = 0.72 + 0.14 * prog;
  float w1 = mix(0.042, 0.018, prog);
  float d1 = (r - r1) / w1;
  float ring1 = exp(-(d1 * d1));

  // Trailing chromatic ion-cyan outer ripple
  float r2 = 0.56 + 0.26 * prog;
  float w2 = mix(0.068, 0.032, prog);
  float d2 = (r - r2) / w2;
  float ring2 = exp(-(d2 * d2));

  // Delicate outer whisper halo
  float r3 = 0.86 + 0.08 * prog;
  float d3 = (r - r3) / 0.038;
  float ring3 = exp(-(d3 * d3)) * 0.42;

  // Soft interior glow wake right after emission
  float dw = (r - r1 + 0.09) / 0.18;
  float wake = exp(-(dw * dw)) * (1.0 - prog) * 0.18;

  // Smooth fade-in and graceful decay, clipped cleanly before edge
  float edgeClip = 1.0 - smoothstep(0.90, 1.0, r);
  float lifeEnv = smoothstep(0.0, 0.07, prog) * pow(max(0.0, 1.0 - prog), 1.45);

  vec3 gold = vec3(1.55, 1.18, 0.58);
  vec3 cyan = vec3(0.42, 1.16, 1.48);
  vec3 hot = vec3(1.70, 1.54, 1.24);
  vec3 col = hot * (ring1 * 0.55)
           + gold * (ring1 * 0.85 + ring3 * 0.65 + wake)
           + cyan * (ring2 * 0.78 + ring3 * 0.42);
  float intensity = (ring1 + ring2 * 0.72 + ring3 * 0.48 + wake) * shimmer * lifeEnv * edgeClip;
  gl_FragColor = vec4(col * shimmer * lifeEnv * edgeClip, clamp(intensity, 0.0, 1.0));
}
`;

const DUST_VERT = `
attribute float aSeed;
attribute float aSize;
uniform float uTime;
uniform float uPixelRatio;
varying float vTone;
void main() {
  vec3 p = position;
  float ph = aSeed * 31.0;
  p.x += sin(uTime * 0.21 + ph) * 0.55;
  p.y += sin(uTime * 0.16 + ph * 1.7) * 0.42;
  p.z += cos(uTime * 0.19 + ph * 0.6) * 0.55;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.55 + 0.45 * sin(uTime * 0.9 + ph * 2.3);
  vTone = tw * (0.45 + 0.55 * aSeed);
  gl_PointSize = clamp(aSize * uPixelRatio * (26.0 / max(1.0, -mv.z)), 1.0, 9.0);
}
`;

const DUST_FRAG = `
varying float vTone;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r2 = dot(d, d);
  if (r2 > 0.25) discard;
  float g = exp(-r2 * 16.0) * (1.0 - r2 * 4.0);
  vec3 col = mix(vec3(0.55, 0.85, 1.15), vec3(1.2, 0.92, 0.6), vTone);
  gl_FragColor = vec4(col * vTone * 0.55, g * vTone * 0.6);
}
`;

function wrapPi(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function setText(el, value) {
  if (!el) return;
  const s = String(value);
  if (el.__lastText !== s) {
    el.textContent = s;
    el.__lastText = s;
  }
}

function sampleCameraTrack(keys, t, outPos, outLook) {
  if (t <= keys[0].t) {
    outPos.set(...keys[0].pos);
    outLook.set(...keys[0].look);
    return keys[0].fov;
  }
  const last = keys[keys.length - 1];
  if (t >= last.t) {
    outPos.set(...last.pos);
    outLook.set(...last.look);
    return last.fov;
  }
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  const k0 = keys[Math.max(0, i - 1)];
  const k1 = keys[i];
  const k2 = keys[i + 1];
  const k3 = keys[Math.min(keys.length - 1, i + 2)];
  const h = k2.t - k1.t;
  const s = clamp((t - k1.t) / h, 0, 1);
  const herm = (p0, p1, m1, m2) =>
    (2 * s * s * s - 3 * s * s + 1) * p0 + (s * s * s - 2 * s * s + s) * m1 + (-2 * s * s * s + 3 * s * s) * p1 + (s * s * s - s * s) * m2;
  for (let axis = 0; axis < 3; axis++) {
    const gp = (k) => k.pos[axis];
    const gl = (k) => k.look[axis];
    const m1p = ((gp(k2) - gp(k0)) / Math.max(1e-5, k2.t - k0.t)) * h;
    const m2p = ((gp(k3) - gp(k1)) / Math.max(1e-5, k3.t - k1.t)) * h;
    const m1l = ((gl(k2) - gl(k0)) / Math.max(1e-5, k2.t - k0.t)) * h;
    const m2l = ((gl(k3) - gl(k1)) / Math.max(1e-5, k3.t - k1.t)) * h;
    outPos.setComponent(axis, herm(gp(k1), gp(k2), m1p, m2p));
    outLook.setComponent(axis, herm(gl(k1), gl(k2), m1l, m2l));
  }
  return lerp(k1.fov, k2.fov, smootherstep(0, 1, s));
}

function lerpDigit10(a, b, t) {
  const d = ((b - a) % 10 + 15) % 10 - 5;
  return ((a + d * t) % 10 + 10) % 10;
}

function canvas2d(size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

// ---------- procedural texture painters (all deterministic) -----------------

// Engine-turned Perlage (fish-scale) + brushed indigo-titanium mainplate
function drawSand(colorMode) {
  const size = 512;
  const c = canvas2d(size);
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const d = img.data;
  const rng = mulberry32(1977);
  // Subtle dark brushed titanium-slate base
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const n = (rng() - 0.5) * 8;
      if (colorMode) {
        d[i] = clamp(24 + n, 0, 255);
        d[i + 1] = clamp(32 + n, 0, 255);
        d[i + 2] = clamp(48 + n * 1.2, 0, 255);
      } else {
        d[i] = d[i + 1] = d[i + 2] = clamp(118 + n * 2.5, 0, 255);
      }
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);

  // Overlapping circular Perlage grid (tileable wrap)
  const stepX = 48;
  const stepY = 42;
  const rMax = 30;
  for (let row = -1; row <= Math.ceil(size / stepY) + 1; row++) {
    const cy = row * stepY;
    const xOff = (row & 1) ? stepX * 0.5 : 0;
    for (let col = -1; col <= Math.ceil(size / stepX) + 1; col++) {
      const cx = col * stepX + xOff;
      const gr = g.createRadialGradient(cx - 5, cy - 5, 2, cx, cy, rMax);
      if (colorMode) {
        gr.addColorStop(0.0, 'rgba(92,110,138,0.52)');
        gr.addColorStop(0.45, 'rgba(42,54,74,0.42)');
        gr.addColorStop(0.78, 'rgba(72,88,112,0.34)');
        gr.addColorStop(1.0, 'rgba(18,24,38,0.55)');
      } else {
        gr.addColorStop(0.0, 'rgba(225,225,225,0.42)');
        gr.addColorStop(0.45, 'rgba(98,98,98,0.35)');
        gr.addColorStop(0.78, 'rgba(205,205,205,0.38)');
        gr.addColorStop(1.0, 'rgba(46,46,46,0.55)');
      }
      g.fillStyle = gr;
      g.beginPath();
      g.arc(cx, cy, rMax, 0, TAU);
      g.fill();

      // Fine engine-turned concentric swirl lines inside each fish scale
      for (let rr = 6; rr < rMax; rr += 4.2) {
        const ang0 = ((row * 7 + col * 13) % 10) * 0.6;
        g.strokeStyle = colorMode
          ? (rr % 8.4 < 4.2 ? 'rgba(175,198,228,0.16)' : 'rgba(10,14,24,0.28)')
          : (rr % 8.4 < 4.2 ? 'rgba(255,255,255,0.24)' : 'rgba(20,20,20,0.30)');
        g.lineWidth = 1.05;
        g.beginPath();
        g.arc(cx, cy, rr, ang0, ang0 + Math.PI * 1.45);
        g.stroke();
      }
      // Subtle rim highlight on upper-left arc
      g.strokeStyle = colorMode ? 'rgba(232,212,180,0.15)' : 'rgba(255,255,255,0.32)';
      g.lineWidth = 0.9;
      g.beginPath();
      g.arc(cx, cy, rMax - 0.8, Math.PI * 0.85, Math.PI * 1.65);
      g.stroke();
    }
  }
  return c;
}

// Cotes de Geneve (rhodium / palladium wave-polished parallel bands)
function drawGeneva(colorMode, bands = 5) {
  const size = 512;
  const c = canvas2d(size);
  const g = c.getContext('2d');
  const bw = size / bands;
  const rng = mulberry32(8821);
  for (let b = 0; b < bands; b++) {
    const x0 = b * bw;
    const gr = g.createLinearGradient(x0, 0, x0 + bw, 0);
    if (colorMode) {
      gr.addColorStop(0.0, '#333e4e');
      gr.addColorStop(0.1, '#5d6c7f');
      gr.addColorStop(0.31, '#b9c6d6');
      gr.addColorStop(0.52, '#8c9bad');
      gr.addColorStop(0.8, '#5a6879');
      gr.addColorStop(1.0, '#2c3644');
    } else {
      gr.addColorStop(0.0, '#1c1c1c');
      gr.addColorStop(0.1, '#5c5c5c');
      gr.addColorStop(0.31, '#f4f4f4');
      gr.addColorStop(0.52, '#b2b2b2');
      gr.addColorStop(0.8, '#565656');
      gr.addColorStop(1.0, '#161616');
    }
    g.fillStyle = gr;
    g.fillRect(x0, 0, bw + 0.6, size);
    g.save();
    g.beginPath();
    g.rect(x0, 0, bw, size);
    g.clip();
    for (let k = 0; k < 30; k++) {
      const yy = rng() * size;
      g.strokeStyle = colorMode
        ? `rgba(255,255,255,${(0.04 + rng() * 0.07).toFixed(3)})`
        : `rgba(255,255,255,${(0.08 + rng() * 0.12).toFixed(3)})`;
      g.lineWidth = 1 + rng() * 1.6;
      g.beginPath();
      g.moveTo(x0 + bw * 0.06, yy);
      g.quadraticCurveTo(x0 + bw * 0.5, yy + (rng() - 0.5) * 70, x0 + bw * 0.94, yy + (rng() - 0.5) * 26);
      g.stroke();
    }
    g.restore();
    g.fillStyle = colorMode ? 'rgba(26,33,46,0.9)' : 'rgba(16,16,16,0.92)';
    g.fillRect(x0, 0, 2.2, size);
    g.fillStyle = colorMode ? 'rgba(255,255,255,0.78)' : 'rgba(255,255,255,0.92)';
    g.fillRect(x0 + 2.2, 0, 1.8, size);
  }
  return c;
}

// Circular graining (colimacon) for the barrel drum cover
function drawColimacon(colorMode, tone = 'rose') {
  const size = 512;
  const c = canvas2d(size);
  const g = c.getContext('2d');
  const rng = mulberry32(tone === 'rose' ? 4411 : 9931);
  const gr = g.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size * 0.52);
  if (colorMode) {
    if (tone === 'rose') {
      gr.addColorStop(0, '#d9a074');
      gr.addColorStop(0.55, '#b67c55');
      gr.addColorStop(1, '#8d5a3d');
    } else {
      gr.addColorStop(0, '#c4cedb');
      gr.addColorStop(0.55, '#98a5b4');
      gr.addColorStop(1, '#697586');
    }
  } else {
    gr.addColorStop(0, '#cecece');
    gr.addColorStop(0.6, '#8c8c8c');
    gr.addColorStop(1, '#585858');
  }
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  for (let r = 5; r < size * 0.74; r += 3.1) {
    g.strokeStyle = rng() > 0.5
      ? `rgba(255,255,255,${(colorMode ? 0.045 + rng() * 0.075 : 0.09 + rng() * 0.15).toFixed(3)})`
      : `rgba(0,0,0,${(0.035 + rng() * 0.06).toFixed(3)})`;
    g.lineWidth = 1.7;
    g.beginPath();
    g.arc(size / 2, size / 2, r, 0, TAU);
    g.stroke();
  }
  for (let k = 0; k < 120; k++) {
    const a = rng() * TAU;
    g.strokeStyle = `rgba(255,255,255,${(0.03 + rng() * 0.05).toFixed(3)})`;
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(size / 2 + Math.cos(a) * 18, size / 2 + Math.sin(a) * 18);
    g.lineTo(size / 2 + Math.cos(a) * size * 0.62, size / 2 + Math.sin(a) * size * 0.62);
    g.stroke();
  }
  return c;
}

// Module-level canvas cache for deterministic procedural textures (built once across replays/re-inits)
const CW_TEX_CACHE = {};

// Ice-blue / gunmetal concentric guilloche dial face (planar, world radius 12.8).
// Fine engine-turned rings with a faint 12-lobe undulation; low contrast so the
// calibre stays the hero (deliberately dark: albedo peaks around 40%).
function drawDialGuilloche(worldR = 12.8) {
  const key = `dial_${worldR}`;
  if (CW_TEX_CACHE[key]) return CW_TEX_CACHE[key];
  const size = 1024;
  const c = canvas2d(size);
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const d = img.data;
  const rng = mulberry32(31415);
  const inv = (2 * worldR) / (size - 1);
  const maxR2 = (worldR + 0.12) * (worldR + 0.12);
  for (let y = 0; y < size; y++) {
    const wy = y * inv - worldR;
    const wy2 = wy * wy;
    for (let x = 0; x < size; x++) {
      const wx = x * inv - worldR;
      const r2 = wx * wx + wy2;
      const i = (y * size + x) * 4;
      if (r2 > maxR2) {
        d[i] = 10;
        d[i + 1] = 16;
        d[i + 2] = 27;
        d[i + 3] = 255;
        continue;
      }
      const r = Math.sqrt(r2);
      const a = Math.atan2(wy, wx);
      // fine concentric rings (period ~0.24 world) woven by a gentle 12-lobe wave
      const ring = Math.sin(r * 26.0 + 1.5 * Math.sin(a * 12.0 + r * 0.45));
      const weave = Math.sin(r * 7.5 + 2.2 * Math.cos(a * 12.0));
      const fine = Math.sin(r * 63.0 + 0.8 * Math.sin(a * 24.0));
      const n = (rng() - 0.5) * 0.035;
      const t = clamp(0.5 + 0.23 * ring + 0.11 * weave + 0.05 * fine + n, 0, 1);
      // gunmetal -> ice blue (dark, restrained)
      let cr = 15 + t * 62;
      let cg = 24 + t * 78;
      let cb = 41 + t * 88;
      const mid = Math.sin(t * Math.PI);
      cr -= mid * 5; cg += mid * 2; cb += mid * 9;
      const lip = 1 - 0.5 * (1 - smoothstep(9.72, 10.5, r));
      const edge = 1 - 0.35 * smoothstep(12.2, 12.8, r);
      const k = lip * edge;
      d[i] = clamp(cr * k, 0, 255);
      d[i + 1] = clamp(cg * k, 0, 255);
      d[i + 2] = clamp(cb * k, 0, 255);
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  CW_TEX_CACHE[key] = c;
  return c;
}

// Midnight-blue brushed chapter ring (planar, world radius 14.42)
function drawChapter(worldR = 14.42) {
  const key = `chapter_${worldR}`;
  if (CW_TEX_CACHE[key]) return CW_TEX_CACHE[key];
  const size = 512;
  const c = canvas2d(size);
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const d = img.data;
  const rng = mulberry32(60607);
  const inv = (2 * worldR) / (size - 1);
  for (let y = 0; y < size; y++) {
    const wy = y * inv - worldR;
    const wy2 = wy * wy;
    for (let x = 0; x < size; x++) {
      const wx = x * inv - worldR;
      const r = Math.sqrt(wx * wx + wy2);
      const a = Math.atan2(wy, wx);
      const brush = 0.5 + 0.5 * Math.sin(a * 190 + Math.sin(a * 9) * 2.2 + Math.sin(a * 37) * 1.3);
      const rings = 0.5 + 0.5 * Math.sin(r * 46);
      const n = (rng() - 0.5) * 0.06;
      const t = clamp(0.22 + 0.52 * brush + 0.08 * rings + n, 0, 1);
      const k = 0.86 + 0.14 * smoothstep(12.8, 13.4, r) - 0.18 * smoothstep(14.1, 14.45, r);
      const i = (y * size + x) * 4;
      d[i] = clamp((7 + t * 30) * k, 0, 255);
      d[i + 1] = clamp((13 + t * 46) * k, 0, 255);
      d[i + 2] = clamp((30 + t * 78) * k, 0, 255);
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  CW_TEX_CACHE[key] = c;
  return c;
}

// Moon-phase disc: midnight sky, stars, gold moon + crescent
function drawMoon() {
  const size = 256;
  const c = canvas2d(size);
  const g = c.getContext('2d');
  const rng = mulberry32(7741);
  const bg = g.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size * 0.52);
  bg.addColorStop(0, '#132a58');
  bg.addColorStop(0.6, '#0a1736');
  bg.addColorStop(1, '#050b1c');
  g.fillStyle = bg;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 90; i++) {
    const a = rng() * TAU;
    const r = Math.sqrt(rng()) * size * 0.48;
    g.fillStyle = `rgba(230,240,255,${(0.25 + rng() * 0.6).toFixed(2)})`;
    g.beginPath();
    g.arc(size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r, 0.6 + rng() * 1.1, 0, TAU);
    g.fill();
  }
  // full moon
  const m1 = g.createRadialGradient(74, 120, 2, 82, 128, 36);
  m1.addColorStop(0, '#fff3d2');
  m1.addColorStop(0.65, '#f0d193');
  m1.addColorStop(1, '#c99a58');
  g.fillStyle = m1;
  g.beginPath(); g.arc(82, 128, 33, 0, TAU); g.fill();
  g.fillStyle = 'rgba(150,104,52,0.45)';
  for (const [dx, dy, rr] of [[-9, -8, 6], [6, 4, 8], [-2, 12, 4], [12, -10, 4]]) {
    g.beginPath(); g.arc(82 + dx, 128 + dy, rr, 0, TAU); g.fill();
  }
  // crescent moon
  g.fillStyle = '#f6dfa8';
  g.beginPath(); g.arc(182, 128, 30, 0, TAU); g.fill();
  g.fillStyle = '#0a1736';
  g.beginPath(); g.arc(194, 121, 27, 0, TAU); g.fill();
  return c;
}

// Involute-style gear lying flat in XZ (axis +Y); tooth 0 centered on local +X.
function buildWatchGearGeometry({ teeth, module: mod, thickness, rimRatio = 0.8, spokes = 5 }) {
  const rp = (mod * teeth) / 2;
  const rTip = rp + mod * 0.36;
  const rRoot = rp - mod * 0.44;
  const pitch = TAU / teeth;
  const shape = new THREE.Shape();

  for (let k = 0; k < teeth; k++) {
    const a = k * pitch;
    const pts = [
      [rRoot, a - 0.31 * pitch],
      [rRoot, a - 0.24 * pitch],
      [rp, a - 0.19 * pitch],
      [rTip, a - 0.115 * pitch],
      [rTip, a + 0.115 * pitch],
      [rp, a + 0.19 * pitch],
      [rRoot, a + 0.24 * pitch],
      [rRoot, a + 0.31 * pitch],
    ];
    for (let i = 0; i < pts.length; i++) {
      const [r, ang] = pts[i];
      const x = Math.cos(ang) * r;
      const y = Math.sin(ang) * r;
      if (k === 0 && i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
  }
  shape.closePath();

  const holePath = new THREE.Path();
  holePath.absarc(0, 0, Math.max(0.04, rp * 0.085), 0, TAU, true);
  shape.holes.push(holePath);

  const rHub = Math.max(rp * 0.22, rp * 0.14);
  const rWinIn = Math.max(rHub * 1.45, rp * 0.28);
  const rWinOut = rRoot * rimRatio;
  if (rWinOut > rWinIn * 1.2 && teeth >= 18 && spokes >= 3) {
    const sector = TAU / spokes;
    for (let s = 0; s < spokes; s++) {
      const a0 = s * sector + sector * 0.15;
      const a1 = (s + 1) * sector - sector * 0.15;
      const path = new THREE.Path();
      const sub = 6;
      for (let j = 0; j <= sub; j++) {
        const ang = lerp(a0, a1, j / sub);
        const x = Math.cos(ang) * rWinIn;
        const y = Math.sin(ang) * rWinIn;
        if (j === 0) path.moveTo(x, y); else path.lineTo(x, y);
      }
      for (let j = sub; j >= 0; j--) {
        const ang = lerp(a0, a1, j / sub);
        path.lineTo(Math.cos(ang) * rWinOut, Math.sin(ang) * rWinOut);
      }
      path.closePath();
      shape.holes.push(path);
    }
  }

  const bevel = Math.min(mod * 0.17, thickness * 0.2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 2,
    steps: 1,
    curveSegments: 4,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, thickness / 2 - bevel, 0);
  geo.computeVertexNormals();
  return geo;
}

// Feuille (leaf) hand; shape +y maps to local -Z (12 o'clock)
function buildHandGeometry(len, width, tail, thickness) {
  const w = width;
  const s = new THREE.Shape();
  s.moveTo(-w * 0.5, -tail);
  s.lineTo(w * 0.5, -tail);
  s.bezierCurveTo(w * 0.68, len * 0.26, w * 0.52, len * 0.64, 0, len);
  s.bezierCurveTo(-w * 0.52, len * 0.64, -w * 0.68, len * 0.26, -w * 0.5, -tail);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.2,
    bevelSize: w * 0.06,
    bevelSegments: 1,
    curveSegments: 8,
  });
  g.rotateX(-Math.PI / 2);
  return g;
}

class ArchimedeanSpiral extends THREE.Curve {
  constructor(r0, r1, turns) {
    super();
    this.r0 = r0;
    this.r1 = r1;
    this.turns = turns;
  }
  getPoint(u, target = new THREE.Vector3()) {
    const a = u * this.turns * TAU;
    const r = lerp(this.r0, this.r1, u);
    return target.set(Math.cos(a) * r, 0, Math.sin(a) * r);
  }
}

export default class SceneClockwork {
  static id = 'clockwork';
  static duration = 12.13;
  static puzzleStart = 7.8;
  static solveAt = 10.0;

  constructor(ctx) {
    this.ctx = ctx;
    this.lang = ctx.lang || 'zh';
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060b18);
    this.scene.fog = new THREE.FogExp2(0x060b18, 0.0024);
    this.camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.3, 600);

    this.root = document.createElement('div');
    this.root.className = 'ckw-root';
    this.root.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;';

    this._lastT = 0;
    this._prevT = 0;
    this._mode = 'cinema';
    this._puzzleActive = false;
    this._puzzleSolved = false;
    this._hint = 0;
    this._disposed = false;

    this._stepRotA = OFFSET_A;
    this._stepRotB = OFFSET_B;
    this._fromA = OFFSET_A;
    this._fromB = OFFSET_B;
    this._animT0A = -10;
    this._animT0B = -10;

    this._solving = false;
    this._solvedNotified = false;
    this._lockSfxPlayed = false;
    this._solveStartT = 0;
    this._solveFromA = OFFSET_A;
    this._solveFromB = OFFSET_B;
    this._solveToA = 0;
    this._solveToB = 0;
    this._impactSfxPlayed = [false, false, false];

    this._domHandlers = [];
    this._textures = [];
    this._geos = [];
    this._mats = [];
    this._screwList = [];
    this._jewelList = [];

    this._vA = new THREE.Vector3();
    this._vB = new THREE.Vector3();
    this._vC = new THREE.Vector3();
    this._vD = new THREE.Vector3();
    this._camPos = new THREE.Vector3();
    this._camLook = new THREE.Vector3();
    this._pelPos = new THREE.Vector3();
    this._pelNext = new THREE.Vector3();
    this._pelDir = new THREE.Vector3();
    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2();
  }

  async init() {
    const { ctx } = this;
    ctx.renderer.toneMappingExposure = 0.82;
    this.scene.environment = ctx.assets?.envMap || null;

    this.clockGroup = new THREE.Group();
    this.scene.add(this.clockGroup);

    this._buildTextures();
    this._buildMaterials();
    this._buildLights();
    this._buildBackdrop();
    this._buildCaseAndDial();
    this._buildMovement();
    this._buildHandsAndFinale();
    this._buildRailAndPelican();
    this._buildPhasePuzzle();
    this._buildEffects();
    this._buildHeroNumerals();
    this._buildDOM();

    this.fx = makeComposer(ctx.renderer, this.scene, this.camera, {
      width: ctx.width || 1920,
      height: ctx.height || 1080,
      bloomStrength: 0.205,
      bloomRadius: 0.36,
      bloomThreshold: 0.98,
      exposure: 0.82,
    });

    ctx.renderer.compile(this.scene, this.camera);
    this.setLang(this.lang);
    this.resize(ctx.width || 1920, ctx.height || 1080);
    this.update(0, 0, {
      mode: 'cinema',
      puzzle: { active: false, solved: false, hint: 0, idleSec: 0 },
    });
  }

  _regTex(t) { this._textures.push(t); return t; }
  _regGeo(g) { this._geos.push(g); return g; }
  _regMat(m) { this._mats.push(m); return m; }

  _makeTex(canvas, opt = {}) {
    const { rx = 1, ry = rx, srgb = false, rotation = 0, wrap = true } = opt;
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.repeat.set(rx, ry);
    if (rotation) {
      t.center.set(0.5, 0.5);
      t.rotation = rotation;
    }
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return this._regTex(t);
  }

  _buildTextures() {
    const cached = (key, fn) => (CW_TEX_CACHE[key] ||= fn());
    const sandC = cached('sandC', () => drawSand(true));
    const sandB = cached('sandB', () => drawSand(false));
    const genevaC = cached('genevaC', () => drawGeneva(true));
    const genevaB = cached('genevaB', () => drawGeneva(false));
    const coliRoseC = cached('coliRoseC', () => drawColimacon(true, 'rose'));
    const coliSteelC = cached('coliSteelC', () => drawColimacon(true, 'steel'));
    const moonC = cached('moonC', () => drawMoon());

    this.texSandC = this._makeTex(sandC, { rx: 3.4, ry: 3.4, srgb: true });
    this.texSandB = this._makeTex(sandB, { rx: 3.4, ry: 3.4 });
    this.texGenevaC = this._makeTex(genevaC, { rx: 0.62, ry: 0.62, rotation: 0.42, srgb: true });
    this.texGenevaB = this._makeTex(genevaB, { rx: 0.62, ry: 0.62, rotation: 0.42 });
    this.texColiRose = this._makeTex(coliRoseC, { srgb: true });
    this.texColiSteel = this._makeTex(coliSteelC, { srgb: true });
    this.texDial = this._makeTex(drawDialGuilloche(12.8), { wrap: false, srgb: true });
    this.texChapter = this._makeTex(drawChapter(14.42), { wrap: false, srgb: true });
    this.texMoon = this._makeTex(moonC, { wrap: false, srgb: true });
  }

  _buildMaterials() {
    const reg = (m) => this._regMat(m);

    // mainplate (engine-turned Perlage slate titanium)
    this.matPlate = reg(new THREE.MeshStandardMaterial({
      map: this.texSandC, bumpMap: this.texSandB, bumpScale: 0.72,
      color: 0xffffff, metalness: 0.62, roughness: 0.44, envMapIntensity: 0.34,
    }));
    this.matPlateSide = reg(new THREE.MeshStandardMaterial({
      color: 0x162032, metalness: 0.82, roughness: 0.38, envMapIntensity: 0.28,
    }));

    // Geneva-striped rhodium / palladium bridges
    this.matBridge = reg(new THREE.MeshStandardMaterial({
      map: this.texGenevaC, bumpMap: this.texGenevaB, bumpScale: 0.68,
      color: 0xc8d4e3, metalness: 0.88, roughness: 0.28, envMapIntensity: 0.48,
    }));

    // 5N rose gold family
    this.matRose = reg(new THREE.MeshStandardMaterial({ color: 0xc8895a, metalness: 0.96, roughness: 0.25, envMapIntensity: 0.62 }));
    this.matRosePol = reg(new THREE.MeshStandardMaterial({ color: 0xe3a878, metalness: 1.0, roughness: 0.16, envMapIntensity: 0.68 }));
    this.matRoseColi = reg(new THREE.MeshStandardMaterial({
      map: this.texColiRose, bumpMap: this.texColiRose, bumpScale: 0.24,
      metalness: 0.96, roughness: 0.22, envMapIntensity: 0.58,
    }));
    this.matColiSteel = reg(new THREE.MeshStandardMaterial({
      map: this.texColiSteel, color: 0xd0d9e6, metalness: 0.96, roughness: 0.21, envMapIntensity: 0.56,
    }));

    // rhodium / polished steel family
    this.matRh = reg(new THREE.MeshStandardMaterial({ color: 0x95a5b9, metalness: 0.92, roughness: 0.29, envMapIntensity: 0.48 }));
    this.matRhPol = reg(new THREE.MeshStandardMaterial({ color: 0xbac7d7, metalness: 0.98, roughness: 0.19, envMapIntensity: 0.56 }));
    this.matSteel = reg(new THREE.MeshStandardMaterial({ color: 0xaab7c8, metalness: 0.97, roughness: 0.22, envMapIntensity: 0.54 }));
    this.matCase = reg(new THREE.MeshStandardMaterial({ color: 0x4b5769, metalness: 0.5, roughness: 0.6, envMapIntensity: 0.12, side: THREE.DoubleSide }));
    this.matRehaut = reg(new THREE.MeshStandardMaterial({ color: 0x1b2537, metalness: 0.22, roughness: 0.8, envMapIntensity: 0.06, side: THREE.DoubleSide }));

    // heat-blued steel
    this.matBlued = reg(new THREE.MeshStandardMaterial({ color: 0x1c43aa, metalness: 0.92, roughness: 0.18, envMapIntensity: 0.8, emissive: 0x071848, emissiveIntensity: 0.26 }));
    this.matBluedBright = reg(new THREE.MeshStandardMaterial({ color: 0x3260d0, metalness: 1.0, roughness: 0.13, envMapIntensity: 0.8, emissive: 0x0b2668, emissiveIntensity: 0.28 }));
    this.matBluedScrew = reg(new THREE.MeshStandardMaterial({ color: 0x1a3ea4, metalness: 0.95, roughness: 0.15, envMapIntensity: 0.8, emissive: 0x06163c, emissiveIntensity: 0.26 }));
    this.matBlueHand = reg(new THREE.MeshStandardMaterial({
      color: 0x2a57d2, metalness: 0.9, roughness: 0.17, envMapIntensity: 0.72,
      emissive: 0x0e2c7c, emissiveIntensity: 0.62, transparent: true, opacity: 1,
    }));

    // jewels
    this.matRuby = reg(new THREE.MeshStandardMaterial({ color: 0xc2102c, metalness: 0.1, roughness: 0.06, envMapIntensity: 0.8, emissive: 0x8a0a20, emissiveIntensity: 0.5 }));
    this.matSapphire = reg(new THREE.MeshStandardMaterial({ color: 0x1c46d6, metalness: 0.1, roughness: 0.06, envMapIntensity: 0.8, emissive: 0x0a2078, emissiveIntensity: 0.5 }));
    this.matHeroRuby = reg(new THREE.MeshStandardMaterial({ color: 0x9c0c20, metalness: 0.1, roughness: 0.07, envMapIntensity: 0.6, emissive: 0xe01e30, emissiveIntensity: 0.38, transparent: true, opacity: 1 }));
    this.matPostSteel = reg(new THREE.MeshStandardMaterial({ color: 0x97a3b4, metalness: 0.96, roughness: 0.27, envMapIntensity: 0.38, transparent: true, opacity: 1 }));
    this.matChaton = reg(new THREE.MeshStandardMaterial({
      color: 0xe8a876, metalness: 0.98, roughness: 0.2, envMapIntensity: 0.72,
      emissive: 0x4a260e, emissiveIntensity: 0.5, transparent: true, opacity: 1,
    }));
    this.matBlack = reg(new THREE.MeshStandardMaterial({ color: 0x04070d, metalness: 0.3, roughness: 0.7 }));

    // dial
    this.matDial = reg(new THREE.MeshStandardMaterial({ map: this.texDial, emissiveMap: this.texDial, emissive: 0xffffff, emissiveIntensity: 0.82, color: 0xffffff, metalness: 0.7, roughness: 0.36, envMapIntensity: 0.32 }));
    this.matDialGold = reg(new THREE.MeshStandardMaterial({
      color: 0xf2bb7c, metalness: 0.84, roughness: 0.24, envMapIntensity: 0.66,
      emissive: 0x6a3c12, emissiveIntensity: 0.95,
    }));
    this.matRoseBright = reg(new THREE.MeshStandardMaterial({
      color: 0xe8a876, metalness: 0.98, roughness: 0.2, envMapIntensity: 0.72,
      emissive: 0x4a260e, emissiveIntensity: 0.5,
    }));
    this.matChapter = reg(new THREE.MeshStandardMaterial({ map: this.texChapter, emissiveMap: this.texChapter, emissive: 0xffffff, emissiveIntensity: 1.7, metalness: 0.76, roughness: 0.32, envMapIntensity: 0.4 }));
    this.matMidnight = reg(new THREE.MeshStandardMaterial({ color: 0x0b1730, metalness: 0.6, roughness: 0.34, envMapIntensity: 0.5, side: THREE.DoubleSide }));
    this.matMoonSky = reg(new THREE.MeshStandardMaterial({ map: this.texMoon, metalness: 0.2, roughness: 0.48, envMapIntensity: 0.2, emissive: 0x0a1730, emissiveIntensity: 0.3 }));
    this.matCrystal = reg(new THREE.MeshBasicMaterial({ color: 0xa8dcff, transparent: true, opacity: 0.026, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.matSheen = reg(new THREE.MeshBasicMaterial({ color: 0xcfeaff, transparent: true, opacity: 0.055, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  }

  // ---- hardware lists (instanced at the end) ----
  _addScrew(x, y, z, rot = 0, s = 1) {
    this._screwList.push({ x, y, z, rot, s });
  }

  _addJewel(x, y, z, type = 'ruby', s = 1) {
    this._jewelList.push({ x, y, z, type, s });
  }

  _buildHardwareInstances() {
    const dummy = new THREE.Object3D();
    const S = this._screwList;
    if (S.length) {
      const mk = (geo, mat, fn) => {
        const im = new THREE.InstancedMesh(this._regGeo(geo), mat, S.length);
        for (let i = 0; i < S.length; i++) {
          fn(dummy, S[i]);
          dummy.updateMatrix();
          im.setMatrixAt(i, dummy.matrix);
        }
        im.instanceMatrix.needsUpdate = true;
        this.clockGroup.add(im);
        return im;
      };
      mk(new THREE.CylinderGeometry(1, 1, 1, 20), this.matBluedScrew, (d, s) => {
        d.position.set(s.x, s.y + 0.036 * s.s, s.z);
        d.rotation.set(0, s.rot, 0);
        d.scale.set(0.118 * s.s, 0.072 * s.s, 0.118 * s.s);
      });
      const ringG = new THREE.TorusGeometry(1, 0.13, 8, 28);
      ringG.rotateX(Math.PI / 2);
      mk(ringG, this.matRosePol, (d, s) => {
        d.position.set(s.x, s.y + 0.012 * s.s, s.z);
        d.rotation.set(0, 0, 0);
        d.scale.setScalar(0.145 * s.s);
      });
      mk(new THREE.BoxGeometry(1, 1, 1), this.matBlack, (d, s) => {
        d.position.set(s.x, s.y + 0.074 * s.s, s.z);
        d.rotation.set(0, s.rot, 0);
        d.scale.set(0.2 * s.s, 0.02 * s.s, 0.036 * s.s);
      });
    }

    const J = this._jewelList;
    if (J.length) {
      const mkJ = (list, geo, mat, fn) => {
        if (!list.length) return null;
        const im = new THREE.InstancedMesh(this._regGeo(geo), mat, list.length);
        for (let i = 0; i < list.length; i++) {
          fn(dummy, list[i]);
          dummy.updateMatrix();
          im.setMatrixAt(i, dummy.matrix);
        }
        im.instanceMatrix.needsUpdate = true;
        this.clockGroup.add(im);
        return im;
      };
      // gold chaton sleeve + ring for every jewel
      mkJ(J, new THREE.CylinderGeometry(1, 1.18, 1, 24, 1, true), this.matRosePol, (d, s) => {
        d.position.set(s.x, s.y + 0.036 * s.s, s.z);
        d.rotation.set(0, 0, 0);
        d.scale.set(0.17 * s.s, 0.086 * s.s, 0.17 * s.s);
      });
      const jrG = new THREE.TorusGeometry(1, 0.19, 8, 30);
      jrG.rotateX(Math.PI / 2);
      mkJ(J, jrG, this.matRosePol, (d, s) => {
        d.position.set(s.x, s.y + 0.056 * s.s, s.z);
        d.rotation.set(0, 0, 0);
        d.scale.setScalar(0.176 * s.s);
      });
      for (const type of ['ruby', 'sapphire']) {
        const list = J.filter((j) => j.type === type);
        const mat = type === 'ruby' ? this.matRuby : this.matSapphire;
        mkJ(list, new THREE.CylinderGeometry(1, 1.52, 1, 8), mat, (d, s) => {
          d.position.set(s.x, s.y + 0.058 * s.s, s.z);
          d.rotation.set(0, Math.PI / 8, 0);
          d.scale.set(0.105 * s.s, 0.086 * s.s, 0.105 * s.s);
        });
        mkJ(list, new THREE.CylinderGeometry(1, 1, 1, 8), mat, (d, s) => {
          d.position.set(s.x, s.y + 0.104 * s.s, s.z);
          d.rotation.set(0, Math.PI / 8, 0);
          d.scale.set(0.105 * s.s, 0.014 * s.s, 0.105 * s.s);
        });
      }
    }
  }

  _buildLights() {
    // Luxury dark-studio watchmaking rig: warm champagne key (top-left), ice-cyan rim (right), subtle warm bounce (low)
    this.scene.add(new THREE.HemisphereLight(0xb2ccf0, 0x1a1510, 0.255));

    this.keyLight = new THREE.DirectionalLight(0xffe4b8, 1.66);
    this.keyLight.position.set(-11, 21, 10);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x6cdbff, 1.20);
    this.rimLight.position.set(16, 7, -11);
    this.scene.add(this.rimLight);

    this.rakeLight = new THREE.DirectionalLight(0xffcb8c, 0.68);
    this.rakeLight.position.set(-16, 2.2, 4.5);
    this.scene.add(this.rakeLight);

    this.fillLight = new THREE.DirectionalLight(0xffdab0, 0.30);
    this.fillLight.position.set(5, 2.6, 17);
    this.scene.add(this.fillLight);

    this.spotA = new THREE.PointLight(0xffdba8, 1.45, 18, 1.85);
    this.spotB = new THREE.PointLight(0x88dcff, 1.05, 16, 1.9);
    this.spotC = new THREE.PointLight(0xffcf94, 0.95, 14, 1.9);
    this.scene.add(this.spotA, this.spotB, this.spotC);

    this.solveLight = new THREE.PointLight(0xffd27d, 0, 22, 1.8);
    this.scene.add(this.solveLight);

    this.finaleLight = new THREE.PointLight(0xffe2b8, 0, 28, 1.5);
    this.finaleLight.position.set(0, 3.6, 0);
    this.scene.add(this.finaleLight);
  }

  _buildBackdrop() {
    this.starfield = createStarfield({
      count: 3600,
      radius: 145,
      innerRadius: 34,
      seed: 2026,
      colorA: 0x9de0ff,
      colorB: 0xffe2b4,
      size: 0.48,
    });
    this.starfield.position.y = -10;
    this.scene.add(this.starfield);

    // Subtle Horological Cosmic Observatory Backdrop beneath the calibre (never competes with the watch & 60 gems!)
    this.timeBackdropGroup = new THREE.Group();
    this.timeBackdropGroup.position.set(0, -2.5, 0);
    this.scene.add(this.timeBackdropGroup);
    this._backdropMats = [];

    // 1. Soft radial deep-sapphire / champagne-gold ambient nebula wash lifting the watch off pure black
    {
      const nebC = document.createElement('canvas');
      nebC.width = 512; nebC.height = 512;
      const g = nebC.getContext('2d');
      const rg = g.createRadialGradient(256, 256, 12, 256, 256, 250);
      rg.addColorStop(0.0, 'rgba(30, 56, 108, 0.42)');
      rg.addColorStop(0.36, 'rgba(18, 38, 82, 0.28)');
      rg.addColorStop(0.68, 'rgba(12, 24, 56, 0.14)');
      rg.addColorStop(1.0, 'rgba(6, 11, 24, 0.0)');
      g.fillStyle = rg;
      g.fillRect(0, 0, 512, 512);
      // Faint warm amber glow mirroring the 01-06 peak-hour quadrant
      const wg = g.createRadialGradient(315, 165, 10, 315, 165, 155);
      wg.addColorStop(0.0, 'rgba(244, 184, 104, 0.18)');
      wg.addColorStop(0.55, 'rgba(180, 96, 62, 0.07)');
      wg.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
      g.fillStyle = wg;
      g.fillRect(0, 0, 512, 512);
      const nebTex = this._regTex(new THREE.CanvasTexture(nebC));
      nebTex.colorSpace = THREE.SRGBColorSpace;
      const nebMat = this._regMat(new THREE.MeshBasicMaterial({
        map: nebTex, transparent: true, opacity: 0.92,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      }));
      this._backdropMats.push({ mat: nebMat, baseOp: 0.92 });
      const nebMesh = new THREE.Mesh(this._regGeo(new THREE.PlaneGeometry(116, 116)), nebMat);
      nebMesh.rotation.x = -Math.PI / 2;
      nebMesh.position.y = -1.6;
      this.timeBackdropGroup.add(nebMesh);
    }

    // 2. High-res Astrolabe & Roman Numeral outer compass projection (r = 16.5 .. 38)
    {
      const sz = 2048;
      const c = document.createElement('canvas');
      c.width = sz; c.height = sz;
      const ctx = c.getContext('2d');
      const cx = sz / 2, cy = sz / 2;
      const toPx = (rWorld) => (rWorld / 40.0) * (sz * 0.49);

      // Subtle concentric celestial circles (champagne gold & slate cyan hairlines)
      const rings = [
        { r: 17.6, w: 1.8, col: 'rgba(240, 206, 140, 0.34)' },
        { r: 21.8, w: 2.2, col: 'rgba(128, 198, 255, 0.32)' },
        { r: 26.2, w: 1.4, col: 'rgba(240, 206, 140, 0.24)' },
        { r: 30.8, w: 1.8, col: 'rgba(116, 178, 240, 0.22)' },
        { r: 35.6, w: 1.2, col: 'rgba(240, 206, 140, 0.16)' },
      ];
      for (const rg of rings) {
        ctx.beginPath();
        ctx.arc(cx, cy, toPx(rg.r), 0, TAU);
        ctx.strokeStyle = rg.col;
        ctx.lineWidth = rg.w;
        ctx.stroke();
      }

      // Fine astronomical meridian rays (every 15° / 24h divisions)
      for (let h = 0; h < 24; h++) {
        const a = (h / 24) * TAU - Math.PI / 2;
        const isMajor = h % 6 === 0;
        const isEven = h % 2 === 0;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * toPx(16.6), cy + Math.sin(a) * toPx(16.6));
        ctx.lineTo(cx + Math.cos(a) * toPx(isMajor ? 36.8 : isEven ? 31.8 : 26.6), cy + Math.sin(a) * toPx(isMajor ? 36.8 : isEven ? 31.8 : 26.6));
        ctx.strokeStyle = isMajor ? 'rgba(244, 208, 138, 0.26)' : 'rgba(130, 190, 245, 0.14)';
        ctx.lineWidth = isMajor ? 2.2 : 1.1;
        ctx.stroke();
      }

      // Outer degree vernier ticks (180 fine ticks between r=21.8..22.8)
      for (let k = 0; k < 180; k++) {
        const a = (k / 180) * TAU;
        const major = k % 15 === 0;
        const mid = k % 5 === 0;
        const r0 = toPx(21.8);
        const r1 = toPx(major ? 23.3 : mid ? 22.8 : 22.35);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.strokeStyle = major ? 'rgba(255, 224, 160, 0.42)' : 'rgba(140, 206, 255, 0.22)';
        ctx.lineWidth = major ? 2.2 : 1.1;
        ctx.stroke();
      }

      // Ghostly Roman numerals halo circling outside the watch bezel (r = 19.7)
      const romans = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
      ctx.font = '600 44px "Times New Roman", "Georgia", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU - Math.PI / 2;
        const rx = cx + Math.cos(a) * toPx(19.7);
        const ry = cy + Math.sin(a) * toPx(19.7);
        ctx.save();
        ctx.translate(rx, ry);
        ctx.rotate(a + Math.PI / 2);
        ctx.fillStyle = (i === 0 || i === 3 || i === 6 || i === 9)
          ? 'rgba(248, 218, 158, 0.46)'
          : 'rgba(198, 220, 250, 0.28)';
        ctx.fillText(romans[i], 0, 0);
        ctx.restore();
      }

      // Subtle off-center orbital ellipses (celestial mechanics / time tracks)
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = 'rgba(160, 210, 255, 0.16)';
      ctx.lineWidth = 1.6;
      for (const [rxW, ryW, rot] of [[31.5, 22.8, 0.35], [29.4, 24.5, -0.58]]) {
        ctx.save();
        ctx.rotate(rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, toPx(rxW), toPx(ryW), 0, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();

      const astTex = this._regTex(new THREE.CanvasTexture(c));
      astTex.colorSpace = THREE.SRGBColorSpace;
      astTex.anisotropy = 8;
      const astMat = this._regMat(new THREE.MeshBasicMaterial({
        map: astTex, transparent: true, opacity: 0.78,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      }));
      this._backdropMats.push({ mat: astMat, baseOp: 0.78 });
      this.astrolabeMesh = new THREE.Mesh(this._regGeo(new THREE.PlaneGeometry(80, 80)), astMat);
      this.astrolabeMesh.rotation.x = -Math.PI / 2;
      this.astrolabeMesh.position.y = -0.1;
      this.timeBackdropGroup.add(this.astrolabeMesh);
    }

    // 3. Slowly counter-rotating phantom toothed gear halo ring (pure silhouette depth, very restrained!)
    {
      const gc = document.createElement('canvas');
      gc.width = 1024; gc.height = 1024;
      const ctx = gc.getContext('2d');
      const cx = 512, cy = 512;
      const teeth = 48;
      const rIn = 328, rOut = 352, rTip = 372;
      ctx.beginPath();
      for (let i = 0; i < teeth; i++) {
        const a0 = (i / teeth) * TAU;
        const da = TAU / teeth;
        ctx.lineTo(cx + Math.cos(a0) * rOut, cy + Math.sin(a0) * rOut);
        ctx.lineTo(cx + Math.cos(a0 + da * 0.18) * rTip, cy + Math.sin(a0 + da * 0.18) * rTip);
        ctx.lineTo(cx + Math.cos(a0 + da * 0.50) * rTip, cy + Math.sin(a0 + da * 0.50) * rTip);
        ctx.lineTo(cx + Math.cos(a0 + da * 0.68) * rOut, cy + Math.sin(a0 + da * 0.68) * rOut);
      }
      ctx.closePath();
      ctx.strokeStyle = 'rgba(240, 200, 128, 0.28)';
      ctx.lineWidth = 2.0;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, rIn, 0, TAU);
      ctx.strokeStyle = 'rgba(240, 200, 128, 0.18)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      const gTex = this._regTex(new THREE.CanvasTexture(gc));
      gTex.colorSpace = THREE.SRGBColorSpace;
      const gMat = this._regMat(new THREE.MeshBasicMaterial({
        map: gTex, transparent: true, opacity: 0.44,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      }));
      this._backdropMats.push({ mat: gMat, baseOp: 0.44 });
      this.phantomGearMesh = new THREE.Mesh(this._regGeo(new THREE.PlaneGeometry(78, 78)), gMat);
      this.phantomGearMesh.rotation.x = -Math.PI / 2;
      this.phantomGearMesh.position.y = -0.9;
      this.timeBackdropGroup.add(this.phantomGearMesh);
    }

    // 4. Crisp faint outer dashed arcs (subtle clockwork sweep hands echo)
    {
      const ac = document.createElement('canvas');
      ac.width = 1024; ac.height = 1024;
      const ctx = ac.getContext('2d');
      const cx = 512, cy = 512;
      ctx.setLineDash([16, 18]);
      ctx.beginPath();
      ctx.arc(cx, cy, 385, 0, TAU);
      ctx.strokeStyle = 'rgba(104, 212, 255, 0.26)';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.setLineDash([48, 60]);
      ctx.beginPath();
      ctx.arc(cx, cy, 438, 0, TAU);
      ctx.strokeStyle = 'rgba(255, 204, 120, 0.18)';
      ctx.lineWidth = 3.0;
      ctx.stroke();
      const aTex = this._regTex(new THREE.CanvasTexture(ac));
      aTex.colorSpace = THREE.SRGBColorSpace;
      const aMat = this._regMat(new THREE.MeshBasicMaterial({
        map: aTex, transparent: true, opacity: 0.56,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      }));
      this._backdropMats.push({ mat: aMat, baseOp: 0.56 });
      this.dashedArcMesh = new THREE.Mesh(this._regGeo(new THREE.PlaneGeometry(66, 66)), aMat);
      this.dashedArcMesh.rotation.x = -Math.PI / 2;
      this.dashedArcMesh.position.y = -0.5;
      this.timeBackdropGroup.add(this.dashedArcMesh);
    }

    // dust motes hovering over the calibre (visible in macro / mid shots)
    {
      const count = 380;
      const rng = mulberry32(40404);
      const pos = new Float32Array(count * 3);
      const seed = new Float32Array(count);
      const size = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        const a = rng() * TAU;
        const r = Math.sqrt(rng()) * 15.5;
        pos[i * 3] = Math.cos(a) * r;
        pos[i * 3 + 1] = 0.5 + rng() * rng() * 7.5;
        pos[i * 3 + 2] = Math.sin(a) * r;
        seed[i] = rng();
        size[i] = 0.5 + rng() * 1.3;
      }
      const geo = this._regGeo(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
      geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
      this.dustMat = this._regMat(new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1 } },
        vertexShader: DUST_VERT, fragmentShader: DUST_FRAG,
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      this.dust = new THREE.Points(geo, this.dustMat);
      this.dust.frustumCulled = false;
      this.scene.add(this.dust);
    }

    const glowTex = this.ctx.assets?.glowTexture || null;
    if (glowTex) {
      const nebDefs = [
        { pos: [-42, -26, -70], scale: 96, color: 0x18335a, op: 0.08 },
        { pos: [48, -22, -66], scale: 100, color: 0x42301a, op: 0.07 },
        { pos: [0, -40, -52], scale: 110, color: 0x0e1c3e, op: 0.1 },
      ];
      for (const nd of nebDefs) {
        const m = this._regMat(new THREE.SpriteMaterial({
          map: glowTex, color: nd.color, transparent: true, opacity: nd.op,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        const sp = new THREE.Sprite(m);
        sp.position.set(...nd.pos);
        sp.scale.set(nd.scale, nd.scale, 1);
        this.scene.add(sp);
      }
      // soft stage pool under the calibre (lifts the anchor dial off the black)
      const poolMat = this._regMat(new THREE.SpriteMaterial({
        map: glowTex, color: 0x1a2f49, transparent: true, opacity: 0.17,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      this.poolSprite = new THREE.Sprite(poolMat);
      this.poolSprite.position.set(0, -2.6, 0);
      this.poolSprite.scale.set(36, 36, 1);
      this.scene.add(this.poolSprite);
    }
  }

  // -------------------------------------------------------------------------
  // Case, bezel, coin edge, chapter ring, guilloche dial, markers, crown, moon
  // -------------------------------------------------------------------------
  _buildCaseAndDial() {
    const g = this.clockGroup;
    const flat = (m, y) => { m.rotation.x = -Math.PI / 2; m.position.y = y; return m; };
    const dummy = new THREE.Object3D();

    // guilloche dial ring (r 9.7 .. 12.8)
    const dialRing = new THREE.Mesh(this._regGeo(new THREE.RingGeometry(APERTURE_R, CHAPTER_IN, 192, 1)), this.matDial);
    g.add(flat(dialRing, 1.66));
    // polished aperture rim
    const apRim = new THREE.Mesh(this._regGeo(new THREE.TorusGeometry(APERTURE_R + 0.02, 0.045, 10, 180)), this.matRh);
    apRim.rotation.x = Math.PI / 2;
    apRim.position.y = 1.652;
    g.add(apRim);

    // midnight chapter ring (r 12.8 .. 14.42)
    const chapter = new THREE.Mesh(this._regGeo(new THREE.RingGeometry(CHAPTER_IN, CHAPTER_OUT, 192, 1)), this.matChapter);
    g.add(flat(chapter, 1.668));
    // inner chapter gold fillet -> the crisp r=128px circle at the anchor
    const fillet = new THREE.Mesh(this._regGeo(new THREE.TorusGeometry(CHAPTER_IN + 0.01, 0.07, 10, 192)), this.matRoseBright);
    fillet.rotation.x = Math.PI / 2;
    fillet.position.y = 1.70;
    g.add(fillet);

    // 12 gold hour markers (12 o'clock elongated)
    const boxGeo = this._regGeo(new THREE.BoxGeometry(1, 1, 1));
    const markers = new THREE.InstancedMesh(boxGeo, this.matDialGold, 12);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const is12 = i === 0;
      dummy.position.set(Math.sin(a) * (is12 ? 13.80 : 13.66), 1.735, -Math.cos(a) * (is12 ? 13.80 : 13.66));
      dummy.rotation.set(0, -a, 0);
      dummy.scale.set(is12 ? 0.34 : 0.3, 0.16, is12 ? 1.6 : 1.02);
      dummy.updateMatrix();
      markers.setMatrixAt(i, dummy.matrix);
    }
    markers.instanceMatrix.needsUpdate = true;
    g.add(markers);

    // 60 faceted bezel gems mapped clockwise to 00:00–24:00 real hourly activity curve
    const gemGeo = this._regGeo(new THREE.OctahedronGeometry(0.19, 0));
    const gemMat = this._regMat(new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
      transparent: true,
      opacity: 0.96,
      vertexColors: false,
    }));
    const bezelGems = new THREE.InstancedMesh(gemGeo, gemMat, 60);
    bezelGems.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    const prongGeo = this._regGeo(new THREE.CylinderGeometry(0.16, 0.20, 0.09, 6));
    const bezelProngs = new THREE.InstancedMesh(prongGeo, this.matDialGold, 60);
    const hoursRaw = Array.isArray(this.ctx.data?.hours) ? this.ctx.data.hours : [];
    const hourShares = new Float32Array(24);
    let maxHourShare = 0.01;
    for (let h = 0; h < 24; h++) {
      const rec = hoursRaw.find((x) => Number(x.hour) === h);
      const val = rec ? Math.max(0, Number(rec.share_pct) || 0) : 4.0;
      hourShares[h] = val;
      if (val > maxHourShare) maxHourShare = val;
    }
    this._hourShares = hourShares;
    this._maxHourShare = maxHourShare;
    const peakHrGem = Number.isFinite(this.ctx.data?.facts?.peakHour) ? Number(this.ctx.data.facts.peakHour) : 2;
    this._peakHourGem = peakHrGem;
    this._gemMeta = [];
    const initCol = new THREE.Color(0x162447);
    const cRed = new THREE.Color('#FF4D4D');
    const cGold = new THREE.Color('#F4C97A');
    const cCyan = new THREE.Color('#38BDF8');
    const cAmethyst = new THREE.Color('#A78BFA');
    const cIndigo = new THREE.Color('#1E3A8A');
    const cPeakHot = new THREE.Color('#FFF5D6');
    const cTmp = new THREE.Color();
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * TAU;
      const maj = i % 5 === 0;
      const hrF = (i / 60) * 24;
      const h0 = Math.floor(hrF) % 24;
      const h1 = (h0 + 1) % 24;
      const share = lerp(hourShares[h0], hourShares[h1], hrF - Math.floor(hrF));
      const normShare = clamp(share / maxHourShare, 0, 1);
      // Circular hour distance to real peakHour (e.g., 02:00 for 12.27 or 06:00 for 12.20)
      let dPeak = Math.abs(hrF - peakHrGem);
      dPeak = Math.min(dPeak, 24 - dPeak);
      const isPeak = dPeak < 0.55;
      const gx = Math.sin(a) * 13.98;
      const gz = -Math.cos(a) * 13.98;
      dummy.position.set(gx, 1.72, gz);
      dummy.rotation.set(0, -a, 0);
      dummy.scale.set(maj ? 1.05 : 0.86, 1.0, maj ? 1.05 : 0.86);
      dummy.updateMatrix();
      bezelProngs.setMatrixAt(i, dummy.matrix);

      dummy.position.set(gx, isPeak ? 1.90 : 1.83, gz);
      dummy.rotation.set(0, -a + Math.PI * 0.25, 0);
      const gs = (maj ? 1.24 : 0.96) * (isPeak ? 1.48 : 0.88 + 0.34 * normShare);
      dummy.scale.set(gs * 0.88, gs * 1.18, gs * 1.22);
      dummy.updateMatrix();
      bezelGems.setMatrixAt(i, dummy.matrix);
      bezelGems.setColorAt(i, initCol);

      // Three-zone spectral curve matching 00:00–24:00 rhythm
      const targetCol = new THREE.Color();
      if (hrF >= 1.0 && hrF <= 6.2) {
        // 01:00–06:00 blazing crimson + champagne gold
        targetCol.copy(cRed).lerp(cGold, 0.35 + 0.35 * (0.5 + 0.5 * Math.sin(i * 1.3)));
        targetCol.multiplyScalar(1.12 + 0.48 * normShare);
      } else if (hrF > 6.2 && hrF < 7.8) {
        // Smooth transition 06:00 -> 08:00
        const k = smoothstep(6.2, 7.8, hrF);
        cTmp.copy(cRed).lerp(cGold, 0.5).multiplyScalar(1.0 + 0.25 * normShare);
        targetCol.copy(cTmp).lerp(cIndigo.clone().multiplyScalar(0.55 + 0.45 * normShare), k);
      } else if (hrF >= 18.0 || hrF < 0.8) {
        // Evening 18:00–24:00 & 00:00 ion cyan + amethyst
        targetCol.copy(cCyan).lerp(cAmethyst, 0.5 + 0.5 * Math.sin((hrF + 1.0) * 1.15));
        targetCol.multiplyScalar(0.95 + 0.55 * normShare);
      } else if (hrF >= 0.8 && hrF < 1.0) {
        const k = smoothstep(0.8, 1.0, hrF);
        cTmp.copy(cAmethyst).lerp(cCyan, 0.5).multiplyScalar(1.0);
        targetCol.copy(cTmp).lerp(cRed.clone().multiplyScalar(1.25), k);
      } else {
        // Daytime 08:00–17:00 deep indigo subtle glow
        targetCol.copy(cIndigo).multiplyScalar(0.58 + 0.72 * normShare);
      }
      if (isPeak) {
        const pkBoost = Math.pow(1 - dPeak / 0.55, 1.4);
        targetCol.lerp(cPeakHot, 0.45 * pkBoost).multiplyScalar(1.45 + 0.9 * pkBoost);
      }
      this._gemMeta.push({ targetCol, normShare, isPeak, hrF, basePos: new THREE.Vector3(gx, 1.86, gz) });
    }
    bezelProngs.instanceMatrix.needsUpdate = true;
    bezelGems.instanceMatrix.needsUpdate = true;
    if (bezelGems.instanceColor) bezelGems.instanceColor.needsUpdate = true;
    g.add(bezelProngs);
    g.add(bezelGems);
    this._bezelGems = bezelGems;
    this._gemDimCol = new THREE.Color(0x162447);
    this._gemCurCol = new THREE.Color();

    // Starburst halo sprite at the real peakHour bezel gem (procedural 4-point diffraction star texture)
    const pkAng = (peakHrGem / 24) * TAU;
    const pkCanvas = document.createElement('canvas');
    pkCanvas.width = 256;
    pkCanvas.height = 256;
    const pkg = pkCanvas.getContext('2d');
    const pkGrad = pkg.createRadialGradient(128, 128, 0, 128, 128, 124);
    pkGrad.addColorStop(0.0, 'rgba(255,252,240,1)');
    pkGrad.addColorStop(0.18, 'rgba(255,216,136,0.92)');
    pkGrad.addColorStop(0.42, 'rgba(255,96,72,0.44)');
    pkGrad.addColorStop(1.0, 'rgba(255,70,50,0)');
    pkg.fillStyle = pkGrad;
    pkg.fillRect(0, 0, 256, 256);
    pkg.save();
    pkg.translate(128, 128);
    for (let r = 0; r < 2; r++) {
      pkg.rotate(r * Math.PI * 0.5);
      const rg = pkg.createLinearGradient(-118, 0, 118, 0);
      rg.addColorStop(0, 'rgba(255,230,170,0)');
      rg.addColorStop(0.45, 'rgba(255,245,215,0.88)');
      rg.addColorStop(0.5, 'rgba(255,255,255,1)');
      rg.addColorStop(0.55, 'rgba(255,245,215,0.88)');
      rg.addColorStop(1, 'rgba(255,230,170,0)');
      pkg.fillStyle = rg;
      pkg.beginPath();
      pkg.moveTo(-118, 0);
      pkg.lineTo(0, -6);
      pkg.lineTo(118, 0);
      pkg.lineTo(0, 6);
      pkg.closePath();
      pkg.fill();
    }
    pkg.restore();
    const pkTex = this._regTex(new THREE.CanvasTexture(pkCanvas));
    const pkMat = this._regMat(new THREE.SpriteMaterial({
      map: pkTex,
      color: 0xffdf9a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }));
    const pkSprite = new THREE.Sprite(pkMat);
    pkSprite.position.set(Math.sin(pkAng) * 13.98, 2.22, -Math.cos(pkAng) * 13.98);
    pkSprite.scale.set(3.8, 3.8, 1);
    pkSprite.renderOrder = 25;
    g.add(pkSprite);
    this._peakGemSprite = pkSprite;
    this._peakGemLight = new THREE.PointLight(0xff9a52, 0, 14, 1.6);
    this._peakGemLight.position.set(Math.sin(pkAng) * 13.98, 3.0, -Math.cos(pkAng) * 13.98);
    g.add(this._peakGemLight);

    // rehaut (polished inner bezel wall) + rose-gold bezel lip
    const rehaut = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(CHAPTER_OUT, 14.9, 0.62, 160, 1, true)), this.matRehaut);
    rehaut.position.y = 2.0;
    g.add(rehaut);
    const lip = new THREE.Mesh(this._regGeo(new THREE.TorusGeometry(14.84, 0.23, 14, 192)), this.matRoseBright);
    lip.rotation.x = Math.PI / 2;
    lip.position.y = 2.25;
    g.add(lip);
    const lip2 = new THREE.Mesh(this._regGeo(new THREE.TorusGeometry(15.03, 0.1, 10, 192)), this.matRoseBright);
    lip2.rotation.x = Math.PI / 2;
    lip2.position.y = 2.12;
    g.add(lip2);

    // coin-edge (fluted) bezel
    const fluteGeo = this._regGeo(new THREE.BoxGeometry(0.13, 0.46, 0.17));
    const flutes = new THREE.InstancedMesh(fluteGeo, this.matRoseBright, 128);
    for (let i = 0; i < 128; i++) {
      const a = (i / 128) * TAU;
      dummy.position.set(Math.sin(a) * 14.92, 1.94, -Math.cos(a) * 14.92);
      dummy.rotation.set(0, -a, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      flutes.setMatrixAt(i, dummy.matrix);
    }
    flutes.instanceMatrix.needsUpdate = true;
    g.add(flutes);

    // steel case band
    const band = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(14.96, 14.6, 2.3, 160, 1, true)), this.matCase);
    band.position.y = 0.55;
    g.add(band);

    // sapphire crystal hints
    const crystal = new THREE.Mesh(this._regGeo(new THREE.CircleGeometry(14.3, 96)), this.matCrystal);
    g.add(flat(crystal, 2.47));
    const sheen = new THREE.Mesh(this._regGeo(new THREE.RingGeometry(10.4, 13.4, 80, 1, Math.PI * 0.62, 0.74)), this.matSheen);
    g.add(flat(sheen, 2.48));

    // fluted crown at 3 o'clock
    const crownG = new THREE.Group();
    crownG.position.set(14.6, 0.62, 0);
    const crownMat = [this.matRosePol, this.matRose, this.matRose];
    const stem = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.2, 0.2, 0.95, 18)), this.matRose);
    stem.rotation.z = Math.PI / 2;
    stem.position.x = 0.42;
    const body = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.54, 0.54, 0.5, 32)), crownMat);
    body.rotation.z = Math.PI / 2;
    body.position.x = 1.0;
    const cap = new THREE.Mesh(this._regGeo(new THREE.SphereGeometry(0.54, 24, 16)), this.matRosePol);
    cap.scale.set(0.36, 1, 1);
    cap.position.x = 1.26;
    crownG.add(stem, body, cap);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * TAU;
      const ridge = new THREE.Mesh(this._regGeo(new THREE.BoxGeometry(0.44, 0.075, 0.1)), this.matRosePol);
      ridge.position.set(1.0, Math.cos(a) * 0.54, Math.sin(a) * 0.54);
      ridge.rotation.x = -a;
      crownG.add(ridge);
    }
    g.add(crownG);

    // moon-phase aperture at 7:30 on the dial ring
    const moonC = new THREE.Vector3(-7.95, 0, 7.95);
    this.moonDisc = new THREE.Mesh(this._regGeo(new THREE.CircleGeometry(1.36, 48)), this.matMoonSky);
    this.moonDisc.rotation.set(-Math.PI / 2, 0, 0);
    this.moonDisc.position.set(moonC.x, 1.695, moonC.z);
    g.add(this.moonDisc);
    const apShape = new THREE.Shape();
    apShape.absarc(0, 0, 1.6, 0, TAU, false);
    for (const ox of [-0.46, 0.46]) {
      const hole = new THREE.Path();
      hole.absarc(ox, 0.06, 0.45, 0, TAU, true);
      apShape.holes.push(hole);
    }
    const moonAp = new THREE.Mesh(this._regGeo(new THREE.ShapeGeometry(apShape, 24)), this.matMidnight);
    moonAp.rotation.x = -Math.PI / 2;
    moonAp.position.set(moonC.x, 1.745, moonC.z);
    g.add(moonAp);
    const moonRing = new THREE.Mesh(this._regGeo(new THREE.TorusGeometry(1.63, 0.055, 10, 64)), this.matRosePol);
    moonRing.rotation.x = Math.PI / 2;
    moonRing.position.set(moonC.x, 1.745, moonC.z);
    g.add(moonRing);
  }

  // -------------------------------------------------------------------------
  // Movement: mainplate, train, bridges, tourbillon, power reserve, hardware
  // -------------------------------------------------------------------------
  _buildMovement() {
    const g = this.clockGroup;
    const plate = new THREE.Mesh(
      this._regGeo(new THREE.CylinderGeometry(14.86, 14.56, 0.84, 160)),
      [this.matPlateSide, this.matPlate, this.matPlateSide],
    );
    plate.position.y = -0.42;
    g.add(plate);

    // Subtle engraved concentric grooves & rose-gold/rhodium fillet inlays on the mainplate
    for (const [r, thick, mat, y] of [
      [3.05, 0.022, this.matPlateSide, 0.004],
      [3.12, 0.014, this.matRosePol, 0.009],
      [5.95, 0.026, this.matPlateSide, 0.004],
      [6.03, 0.016, this.matRhPol, 0.009],
      [9.42, 0.028, this.matPlateSide, 0.004],
      [9.52, 0.018, this.matRosePol, 0.011],
    ]) {
      const ring = new THREE.Mesh(this._regGeo(new THREE.TorusGeometry(r, thick, 8, 160)), mat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      g.add(ring);
    }

    // Jewel sockets & solid base bearings where the giants and going-train arbors seat
    for (const id of ['B', 'C', 'T', 'M1', 'M2', 'F']) {
      const t = TRAIN.map[id];
      this._addJewel(t.x, 0.02, t.z, 'ruby', id === 'B' || id === 'C' || id === 'T' ? 1.55 : 1.25);
    }
    this._addJewel(CAGE.x, 0.02, CAGE.z, 'ruby', 1.45);

    this._buildTrain();
    this._buildBridges();
    this._buildTourbillon();
    this._buildPowerReserve();
    this._buildHardwareInstances();
  }

  _buildTrain() {
    const g = this.clockGroup;
    this.gears = [];
    const faceMat = { rose: this.matRose, rh: this.matRh, steel: this.matSteel, blued: this.matBlued };
    const bevelMat = { rose: this.matRosePol, rh: this.matRhPol, steel: this.matRhPol, blued: this.matBluedBright };

    const mkHolder = (sp) => {
      const holder = new THREE.Group();
      holder.position.set(sp.x, 0, sp.z);
      return holder;
    };

    for (const sp of TRAIN.list) {
      if (sp.id === 'cPin') continue;
      const thick = sp.pinion ? 0.2 : LAYER_THICK[sp.layer];
      const holder = mkHolder(sp);
      const geo = this._regGeo(buildWatchGearGeometry({
        teeth: sp.n, module: sp.mod, thickness: thick,
        rimRatio: sp.pinion ? 0.5 : 0.8, spokes: sp.pinion ? 0 : sp.spokes,
      }));
      const mesh = new THREE.Mesh(geo, [faceMat[sp.mat], bevelMat[sp.mat]]);
      holder.add(mesh);

      if (!sp.pinion) {
        const rRoot = sp.rp - sp.mod * 0.44;
        const groove = new THREE.Mesh(
          this._regGeo(new THREE.TorusGeometry(rRoot * 0.9, Math.max(0.016, sp.mod * 0.21), 8, Math.max(36, sp.n * 2))),
          bevelMat[sp.mat],
        );
        groove.rotation.x = Math.PI / 2;
        groove.position.y = thick / 2 + 0.012;
        holder.add(groove);
      }
      const hubMat = sp.mat === 'blued' ? this.matBluedBright : bevelMat[sp.mat];
      const hub = new THREE.Mesh(
        this._regGeo(new THREE.CylinderGeometry(Math.max(0.12, sp.rp * 0.14), Math.max(0.14, sp.rp * 0.16), thick + 0.09, 18)),
        hubMat,
      );
      holder.add(hub);

      sp.holder = holder;
      sp.thick = thick;

      if (sp.coax === 'T' || sp.coax === 'B') {
        // pinion / ratchet mounted on the parent's arbor (rotates & drops with it)
        const parent = TRAIN.map[sp.coax];
        holder.position.set(0, LAYER_Y[sp.layer] - LAYER_Y[parent.layer], 0);
        holder.rotation.y = 0;
        parent.holder.add(holder);
      } else {
        holder.position.y = LAYER_Y[sp.layer];
        holder.rotation.y = sp.phase;
        g.add(holder);
      }

      if (sp.layer === 'B') {
        this.crownHolder = holder;
        continue;
      }
      if (sp.coax) continue;

      this.gears.push({
        id: sp.id, holder, x: sp.x, z: sp.z, y: LAYER_Y[sp.layer],
        rp: sp.rp, rTip: sp.rTip, n: sp.n,
        dropAt: sp.dropAt ?? null, phase: sp.phase, ratio: sp.ratio, layer: sp.layer,
      });
    }

    // ---- barrel dressing (drum cover, ratchet wheel, click) ----
    const bSp = TRAIN.map.B;
    const bHolder = bSp.holder;
    const cover = new THREE.Mesh(this._regGeo(new THREE.RingGeometry(0.64, 2.36, 96, 1)), this.matRoseColi);
    cover.rotation.x = -Math.PI / 2;
    cover.position.y = 0.174;
    bHolder.add(cover);
    const coverRing = new THREE.Mesh(this._regGeo(new THREE.TorusGeometry(2.36, 0.04, 8, 96)), this.matRosePol);
    coverRing.rotation.x = Math.PI / 2;
    coverRing.position.y = 0.182;
    bHolder.add(coverRing);

    // Full-height vertical steel arbors anchored into the mainplate jewel bearings
    // (the three giants slide down directly along their fixed guide arbors!)
    this._addArbor(TRAIN.map.B.x, TRAIN.map.B.z, 0.0, LAYER_Y.B + LAYER_THICK.B * 0.5 + 0.02, 0.095, true);
    this._addArbor(TRAIN.map.C.x, TRAIN.map.C.z, 0.0, BRIDGE_Y + 0.06, 0.088, true);
    this._addArbor(TRAIN.map.T.x, TRAIN.map.T.z, 0.0, BRIDGE_Y + 0.08, 0.085, true);
    this._addArbor(TRAIN.map.M1.x, TRAIN.map.M1.z, 0.0, BRIDGE_Y + 0.06, 0.072, true);
    this._addArbor(TRAIN.map.M2.x, TRAIN.map.M2.z, 0.0, BRIDGE_Y + 0.06, 0.076, true);
    this._addArbor(TRAIN.map.F.x, TRAIN.map.F.z, 0.0, 1.72, 0.072, true);
    this._addArbor(CAGE.x, CAGE.z, 0.0, 0.94, 0.082, true);

    // blued screw pinning the great ratchet wheel (child of the dropping barrel)
    const rbSp = TRAIN.map.ratchet;
    const rbTopLocal = (LAYER_Y.B - LAYER_Y.G) + LAYER_THICK.B / 2;
    const rsHead = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.2, 0.2, 0.07, 20)), this.matBluedScrew);
    rsHead.position.set(0, rbTopLocal + 0.03, 0);
    bHolder.add(rsHead);
    const rsSlot = new THREE.Mesh(this._regGeo(new THREE.BoxGeometry(0.32, 0.02, 0.055)), this.matBlack);
    rsSlot.position.set(0, rbTopLocal + 0.07, 0);
    rsSlot.rotation.y = 0.5;
    bHolder.add(rsSlot);

    // click (pawl) resting on the ratchet, physically anchored by a curved steel cock arm down to the barrel bridge
    const clickA = 62 * DEG;
    const clPivX = bSp.x + Math.cos(clickA) * 1.92;
    const clPivZ = bSp.z + Math.sin(clickA) * 1.92;
    const click = new THREE.Mesh(this._regGeo(new THREE.BoxGeometry(1.0, 0.06, 0.13)), this.matBluedScrew);
    click.position.set(bSp.x + Math.cos(clickA) * 1.42, 1.365, bSp.z + Math.sin(clickA) * 1.42);
    click.rotation.y = -clickA;
    g.add(click);
    // Support post from barrel bridge top (y=1.18) up to click pivot + boss collar (never pierces barrel wheel below!)
    this._addSteppedPillar(clPivX, clPivZ, BRIDGE_Y + BRIDGE_T - 0.02, 1.335, 0.13, this.matRhPol, false);
    this._addScrew(clPivX, 1.36, clPivZ, 0.7, 0.85);
    // Horizontal steel bracket arm linking the click pivot straight back into the barrel bridge boss
    const clArmPts = [
      [clPivX, clPivZ],
      [lerp(clPivX, bSp.x, 0.35), lerp(clPivZ, -4.86, 0.65)],
      [-3.15, -4.86],
    ];
    this._makeBridge(clArmPts, 0.24, BRIDGE_Y + 0.02, 0.14, this.matRhPol, 0.018);

    // crown wheel supported by a stepped cock bridge anchored to the barrel bridge (zero floating, zero piercing barrel!)
    const cw = TRAIN.map.crownW;
    const cwArmPts = [
      [cw.x, cw.z],
      [lerp(cw.x, bSp.x, 0.55) - 0.25, lerp(cw.z, bSp.z, 0.45) - 0.18],
      [bSp.x - 0.12, bSp.z],
    ];
    this._makeBridge(cwArmPts, 0.28, BRIDGE_Y + 0.03, 0.13, this.matBridge, 0.018);
    this._addSteppedPillar(cw.x, cw.z, BRIDGE_Y + 0.14, LAYER_Y.B - LAYER_THICK.B * 0.5, 0.16, this.matRosePol, false);
    this._addScrew(cw.x, LAYER_Y.B + LAYER_THICK.B / 2 + 0.005, cw.z, 1.2, 0.8);
  }

  _addBoss(x, z, r, yBottom, thick, mat = this.matBridge) {
    const m = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(r, r, thick + 0.03, 40)), mat);
    m.position.set(x, yBottom + (thick + 0.03) / 2, z);
    this.clockGroup.add(m);
    // Fine bevelled chamfer ring on top edge of every boss
    const rim = new THREE.Mesh(this._regGeo(new THREE.TorusGeometry(r * 0.96, 0.022, 8, 40)), this.matRosePol);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(x, yBottom + thick + 0.026, z);
    this.clockGroup.add(rim);
    return yBottom + thick + 0.03;
  }

  // Turned haute-horlogerie stepped pillar: base flange + waist collar + main shaft + top chamfer shoulder + optional blued screw
  _addSteppedPillar(x, z, yBottom, yTop, rBase = 0.24, mat = this.matRhPol, addScrew = true, screwScale = 0.92, screwY = null) {
    const h = yTop - yBottom;
    if (h <= 0.02) return;
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);
    const flangeH = Math.min(0.065, h * 0.22);
    const stepH = Math.min(0.055, h * 0.16);
    const shaftR = rBase * 0.62;

    // 1) Wide base flange seated flush on lower plate (no floating gap!)
    const baseFlange = new THREE.Mesh(
      this._regGeo(new THREE.CylinderGeometry(rBase * 0.96, rBase * 1.12, flangeH, 28)),
      this.matRosePol,
    );
    baseFlange.position.y = yBottom + flangeH * 0.5;
    grp.add(baseFlange);

    // 2) Lower chamfered collar ring
    const lowCollar = new THREE.Mesh(
      this._regGeo(new THREE.CylinderGeometry(shaftR * 1.18, rBase * 0.92, stepH, 24)),
      mat,
    );
    lowCollar.position.y = yBottom + flangeH + stepH * 0.5;
    grp.add(lowCollar);

    // 3) Turned main shaft
    const shaftH = Math.max(0.02, h - (flangeH + stepH) * 2);
    const shaft = new THREE.Mesh(
      this._regGeo(new THREE.CylinderGeometry(shaftR, shaftR, shaftH + 0.02, 24)),
      this.matSteel,
    );
    shaft.position.y = yBottom + flangeH + stepH + shaftH * 0.5;
    grp.add(shaft);

    // 4) Fine midpoint accent ring for tall pillars
    if (h > 0.72) {
      const midRing = new THREE.Mesh(
        this._regGeo(new THREE.TorusGeometry(shaftR * 1.16, 0.018, 8, 24)),
        this.matRosePol,
      );
      midRing.rotation.x = Math.PI / 2;
      midRing.position.y = (yBottom + yTop) * 0.5;
      grp.add(midRing);
    }

    // 5) Upper chamfered collar + top shoulder flange pressing flush under bridge
    const topCollar = new THREE.Mesh(
      this._regGeo(new THREE.CylinderGeometry(rBase * 0.9, shaftR * 1.18, stepH, 24)),
      mat,
    );
    topCollar.position.y = yTop - flangeH - stepH * 0.5;
    grp.add(topCollar);

    const topFlange = new THREE.Mesh(
      this._regGeo(new THREE.CylinderGeometry(rBase * 1.06, rBase * 0.94, flangeH, 28)),
      this.matRosePol,
    );
    topFlange.position.y = yTop - flangeH * 0.5;
    grp.add(topFlange);

    this.clockGroup.add(grp);
    if (addScrew) {
      this._addScrew(x, screwY !== null ? screwY : yTop + 0.01, z, (x * 1.3 + z * 0.9), screwScale);
    }
  }

  // Continuous polished steel arbor passing straight from mainplate jewel up to bridge bearing
  _addArbor(x, z, yBot, yTop, r = 0.075, withCollar = true) {
    const h = yTop - yBot;
    if (h <= 0.02) return;
    const shaft = new THREE.Mesh(
      this._regGeo(new THREE.CylinderGeometry(r, r, h, 20)),
      this.matSteel,
    );
    shaft.position.set(x, yBot + h * 0.5, z);
    this.clockGroup.add(shaft);
    if (withCollar) {
      const foot = new THREE.Mesh(
        this._regGeo(new THREE.CylinderGeometry(r * 1.65, r * 2.05, 0.06, 20)),
        this.matRosePol,
      );
      foot.position.set(x, yBot + 0.03, z);
      this.clockGroup.add(foot);
      const neck = new THREE.Mesh(
        this._regGeo(new THREE.CylinderGeometry(r * 1.45, r * 1.45, 0.05, 20)),
        this.matRhPol,
      );
      neck.position.set(x, yTop - 0.04, z);
      this.clockGroup.add(neck);
    }
  }

  _makeBridge(ptsXZ, width, yBottom, thick, matFace, bevel = 0.03) {
    const curve = new THREE.CatmullRomCurve3(ptsXZ.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
    const N = 40;
    const left = [], right = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const p = curve.getPoint(u);
      const t = curve.getTangent(u);
      let nx = -t.z, nz = t.x;
      const nl = Math.hypot(nx, nz) || 1;
      nx /= nl; nz /= nl;
      const taper = 0.8 + 0.2 * Math.pow(Math.max(0, Math.sin(Math.PI * clamp(u, 0, 1))), 0.32);
      const hw = (width * 0.5) * taper;
      left.push([p.x + nx * hw, p.z + nz * hw]);
      right.push([p.x - nx * hw, p.z - nz * hw]);
    }
    const s = new THREE.Shape();
    s.moveTo(left[0][0], left[0][1]);
    for (let i = 1; i < left.length; i++) s.lineTo(left[i][0], left[i][1]);
    for (let i = right.length - 1; i >= 0; i--) s.lineTo(right[i][0], right[i][1]);
    s.closePath();
    const geo = this._regGeo(new THREE.ExtrudeGeometry(s, {
      depth: thick, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 1.25, bevelSegments: 2, curveSegments: 4, steps: 1,
    }));
    geo.rotateX(Math.PI / 2);
    const yTop = yBottom + thick + 2 * bevel;
    geo.translate(0, yTop - bevel, 0);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, [matFace, this.matRhPol]);
    this.clockGroup.add(mesh);
    return { curve, yTop };
  }

  _buildBridges() {
    const rng = mulberry32(55109);
    const B = TRAIN.map.B, C = TRAIN.map.C, T = TRAIN.map.T;
    const M1 = TRAIN.map.M1, M2 = TRAIN.map.M2, F = TRAIN.map.F;

    const addFoot = (pts, yBottom, thick, footX, footZ, mat = this.matBridge, rPillar = 0.25, screwScale = 0.95) => {
      const brFoot = this._makeBridge(pts, 0.44, yBottom, thick, mat, 0.022);
      this._addBoss(footX, footZ, 0.34, yBottom - 0.015, thick + 0.02, mat);
      this._addSteppedPillar(footX, footZ, 0.0, yBottom + 0.01, rPillar, this.matRhPol, true, screwScale, brFoot.yTop - 0.005);
    };

    // 1) barrel bridge  B -> C  (Geneva rhodium, jewel at C, grounded at B_foot & C_foot outside giant rTips!)
    {
      const br = this._makeBridge([[B.x, B.z], [-2.55, -4.86], [-0.75, -5.36], [C.x, C.z]], 0.66, BRIDGE_Y, BRIDGE_T, this.matBridge);
      this._addBoss(B.x, B.z, 0.68, BRIDGE_Y - 0.02, BRIDGE_T + 0.02);
      this._addBoss(C.x, C.z, 0.62, BRIDGE_Y - 0.02, BRIDGE_T + 0.02);
      this._addJewel(C.x, BRIDGE_Y + BRIDGE_T + 0.06, C.z, 'ruby', 1.18);
      // Grounded bridge feet clearing B (rTip=3.045) and C (rTip=2.42)
      addFoot([[B.x, B.z], [-6.15, -5.22], [-7.80, -5.55]], BRIDGE_Y, BRIDGE_T, -7.80, -5.55, this.matBridge, 0.26, 0.98);
      addFoot([[C.x, C.z], [0.80, -7.08], [0.65, -8.52]], BRIDGE_Y, BRIDGE_T, 0.65, -8.52, this.matBridge, 0.25, 0.95);
      for (const u of [0.3, 0.68]) {
        const p = br.curve.getPointAt(u);
        this._addScrew(p.x, br.yTop - 0.005, p.z, rng() * TAU, 1.0);
      }
    }
    // 2) train bridge  C -> T  (grounded at T_footL & T_footR outside C and T rTips!)
    {
      const br = this._makeBridge([[1.42, -5.24], [2.92, -6.06], [4.5, -5.66], [T.x, T.z]], 0.64, BRIDGE_Y + 0.035, BRIDGE_T - 0.02, this.matBridge);
      this._addBoss(1.42, -5.24, 0.6, BRIDGE_Y + 0.02, BRIDGE_T - 0.01);
      this._addBoss(T.x, T.z, 0.64, BRIDGE_Y + 0.02, BRIDGE_T + 0.02);
      this._addScrew(1.42, BRIDGE_Y + 0.035 + BRIDGE_T + 0.04, -5.24, 0.9, 0.95);
      this._addJewel(T.x, BRIDGE_Y + BRIDGE_T + 0.08, T.z, 'ruby', 1.18);
      addFoot([[1.42, -5.24], [1.66, -6.88], [1.88, -8.46]], BRIDGE_Y + 0.035, BRIDGE_T - 0.02, 1.88, -8.46, this.matBridge, 0.24, 0.92);
      addFoot([[T.x, T.z], [5.72, -5.92], [5.80, -7.40]], BRIDGE_Y + 0.035, BRIDGE_T - 0.02, 5.80, -7.40, this.matBridge, 0.25, 0.95);
      for (const u of [0.42, 0.72]) {
        const p = br.curve.getPointAt(u);
        this._addScrew(p.x, br.yTop - 0.005, p.z, rng() * TAU, 0.95);
      }
    }
    // 3) mid-train bridge  M1 -> M2 along the right flank (grounded at M1_foot & M2_foot!)
    {
      const br = this._makeBridge([[M1.x, M1.z], [5.74, -0.72], [5.06, 0.66], [M2.x, M2.z]], 0.62, BRIDGE_Y, BRIDGE_T, this.matBridge);
      this._addBoss(M1.x, M1.z, 0.62, BRIDGE_Y - 0.02, BRIDGE_T + 0.02);
      this._addBoss(M2.x, M2.z, 0.66, BRIDGE_Y - 0.02, BRIDGE_T + 0.02);
      this._addJewel(M1.x, BRIDGE_Y + BRIDGE_T + 0.06, M1.z, 'ruby', 1.15);
      this._addJewel(M2.x, BRIDGE_Y + BRIDGE_T + 0.06, M2.z, 'sapphire', 1.15);
      addFoot([[M1.x, M1.z], [7.06, -2.10], [8.18, -2.02]], BRIDGE_Y, BRIDGE_T, 8.18, -2.02, this.matBridge, 0.24, 0.92);
      addFoot([[M2.x, M2.z], [4.98, 1.44], [6.32, 1.88]], BRIDGE_Y, BRIDGE_T, 6.32, 1.88, this.matBridge, 0.24, 0.94);
      for (const u of [0.32, 0.66]) {
        const p = br.curve.getPointAt(u);
        this._addScrew(p.x, br.yTop - 0.005, p.z, rng() * TAU, 0.98);
      }
    }
    // 4) fixed full-span tourbillon bridge  F -> cage centre -> south/west grounded feet (zero floating!)
    {
      const br = this._makeBridge([[F.x, F.z], [1.14, 5.76], [0.56, 6.44], [CAGE.x, CAGE.z]], 0.54, 1.70, 0.13, this.matBridge, 0.026);
      this._addBoss(F.x, F.z, 0.58, 1.675, 0.165);
      this._addBoss(CAGE.x, CAGE.z, 0.6, 1.665, 0.185);
      this._addJewel(F.x, 1.675 + 0.165 + 0.035, F.z, 'ruby', 1.05);
      this._addJewel(CAGE.x, 1.665 + 0.185 + 0.035, CAGE.z, 'ruby', 1.42);
      // Three sculptural grounded feet framing the rotating tourbillon basket cleanly
      addFoot([[F.x, F.z], [2.85, 4.92], [4.10, 5.28]], 1.70, 0.13, 4.10, 5.28, this.matBridge, 0.25, 0.94);
      addFoot([[CAGE.x, CAGE.z], [0.0, 7.75], [0.0, 8.95]], 1.70, 0.13, 0.0, 8.95, this.matBridge, 0.26, 0.98);
      addFoot([[CAGE.x, CAGE.z], [-1.18, 7.36], [-2.20, 8.18]], 1.70, 0.13, -2.20, 8.18, this.matBridge, 0.24, 0.92);
      const p = br.curve.getPointAt(0.3);
      this._addScrew(p.x, br.yTop - 0.004, p.z, 2.1, 0.9);
    }
  }

  _buildTourbillon() {
    const cg = new THREE.Group();
    cg.position.set(CAGE.x, 0, CAGE.z);
    cg.rotation.y = TRAIN.map.cPin.phase;
    this.cageGroup = cg;
    this.clockGroup.add(cg);

    // cage pinion in the mid layer (meshes with F)
    const cp = new THREE.Mesh(
      this._regGeo(buildWatchGearGeometry({ teeth: 10, module: 0.09, thickness: 0.2, rimRatio: 0.5, spokes: 0 })),
      [this.matBlued, this.matBluedBright],
    );
    cp.position.y = LAYER_Y.M;
    cg.add(cp);
    const cpHub = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.17, 0.2, 0.26, 16)), this.matBluedBright);
    cpHub.position.y = LAYER_Y.M;
    cg.add(cpHub);

    // lower carriage: 3 arms + trunnion ring + boss
    const lower = new THREE.Group();
    const armGeo = this._regGeo(new THREE.BoxGeometry(1.7, 0.055, 0.24));
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU + Math.PI / 2;
      const arm = new THREE.Mesh(armGeo, this.matSteel);
      arm.position.set(Math.cos(a) * 1.13, 0.932, Math.sin(a) * 1.13);
      arm.rotation.y = -a;
      lower.add(arm);
    }
    const lowRing = new THREE.Mesh(this._regGeo(new THREE.TorusGeometry(2.0, 0.05, 10, 96)), this.matSteel);
    lowRing.rotation.x = Math.PI / 2;
    lowRing.position.y = 0.932;
    lower.add(lowRing);
    const lowBoss = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.4, 0.44, 0.1, 28)), this.matSteel);
    lowBoss.position.y = 0.935;
    lower.add(lowBoss);
    cg.add(lower);

    // escape wheel (stepped by the escapement beat) — local (-1.04, 0.70)
    this.escapeSpin = new THREE.Group();
    this.escapeSpin.position.set(-1.04, 0, 0.70);
    const esc = new THREE.Mesh(
      this._regGeo(buildWatchGearGeometry({ teeth: 18, module: 0.056, thickness: 0.07, rimRatio: 0.66, spokes: 4 })),
      [this.matSteel, this.matRhPol],
    );
    esc.position.y = 1.06;
    this.escapeSpin.add(esc);
    const escHub = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.09, 0.11, 0.16, 14)), this.matBluedBright);
    escHub.position.y = 1.04;
    this.escapeSpin.add(escHub);
    cg.add(this.escapeSpin);

    // pallet fork aimed from its pivot toward the escape wheel, horns under the balance roller
    const forkFrame = new THREE.Group();
    forkFrame.position.set(-0.68, 1.085, 0.42);
    forkFrame.rotation.y = -0.9;
    this.forkRock = new THREE.Group();
    forkFrame.add(this.forkRock);
    cg.add(forkFrame);
    {
      const fs = new THREE.Shape();
      fs.moveTo(-0.04, -0.34);
      fs.lineTo(0.04, -0.34);
      fs.lineTo(0.04, 0.5);
      fs.lineTo(0.15, 0.64);
      fs.lineTo(0.105, 0.84);
      fs.lineTo(0.06, 0.84);
      fs.lineTo(0.05, 0.66);
      fs.lineTo(0, 0.58);
      fs.lineTo(-0.05, 0.66);
      fs.lineTo(-0.06, 0.84);
      fs.lineTo(-0.105, 0.84);
      fs.lineTo(-0.15, 0.64);
      fs.lineTo(-0.04, 0.5);
      fs.closePath();
      const fg = new THREE.ExtrudeGeometry(fs, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1 });
      fg.rotateX(-Math.PI / 2);
      fg.translate(0, 0.06, 0);
      const lever = new THREE.Mesh(this._regGeo(fg), [this.matSteel, this.matRhPol]);
      this.forkRock.add(lever);
      const palGeo = this._regGeo(new THREE.BoxGeometry(0.07, 0.075, 0.2));
      for (const side of [-1, 1]) {
        const arm = new THREE.Mesh(this._regGeo(new THREE.BoxGeometry(0.07, 0.06, 0.36)), this.matSteel);
        arm.position.set(side * 0.13, 0.085, 0.5);
        arm.rotation.y = side * 0.62;
        this.forkRock.add(arm);
        const stone = new THREE.Mesh(palGeo, this.matRuby);
        stone.position.set(side * 0.25, 0.085, 0.63);
        stone.rotation.y = side * 0.62;
        this.forkRock.add(stone);
      }
    }

    // balance wheel (oscillates at 2.5 Hz)
    this.balanceSpin = new THREE.Group();
    this.balanceSpin.position.y = 1.38;
    cg.add(this.balanceSpin);
    {
      const rim = new THREE.Mesh(this._regGeo(new THREE.TorusGeometry(1.7, 0.085, 14, 128)), this.matRosePol);
      rim.rotation.x = Math.PI / 2;
      this.balanceSpin.add(rim);
      const inner = new THREE.Mesh(this._regGeo(new THREE.TorusGeometry(1.5, 0.022, 8, 96)), this.matRosePol);
      inner.rotation.x = Math.PI / 2;
      this.balanceSpin.add(inner);
      const spokeG = this._regGeo(new THREE.BoxGeometry(3.32, 0.05, 0.1));
      for (let k = 0; k < 3; k++) {
        const sp = new THREE.Mesh(spokeG, this.matRosePol);
        sp.rotation.y = (k / 3) * Math.PI;
        this.balanceSpin.add(sp);
      }
      const wGeo = this._regGeo(new THREE.CylinderGeometry(0.115, 0.115, 0.16, 14));
      wGeo.rotateZ(Math.PI / 2);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * TAU + Math.PI / 4;
        const w = new THREE.Mesh(wGeo, this.matRhPol);
        w.position.set(Math.cos(a) * 1.7, 0, Math.sin(a) * 1.7);
        w.rotation.y = -a;
        this.balanceSpin.add(w);
      }
      const sGeo = this._regGeo(new THREE.CylinderGeometry(0.042, 0.042, 0.15, 10));
      sGeo.rotateZ(Math.PI / 2);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU;
        const sc = new THREE.Mesh(sGeo, this.matRhPol);
        sc.position.set(Math.cos(a) * 1.8, 0, Math.sin(a) * 1.8);
        sc.rotation.y = -a;
        this.balanceSpin.add(sc);
      }
      const arbor = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.07, 0.07, 0.86, 12)), this.matSteel);
      arbor.position.y = -0.1;
      this.balanceSpin.add(arbor);
      const roller = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.27, 0.27, 0.05, 20)), this.matSteel);
      roller.position.y = -0.25;
      this.balanceSpin.add(roller);
      const pin = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.1, 10)), this.matRuby);
      pin.position.set(0.2, -0.25, 0);
      this.balanceSpin.add(pin);
    }

    // Archimedean hairspring (blued steel), breathes with the balance
    this.hairspring = new THREE.Mesh(
      this._regGeo(new THREE.TubeGeometry(new ArchimedeanSpiral(0.11, 1.03, 9.5), 560, 0.0105, 6, false)),
      this.matBluedBright,
    );
    this.hairspring.position.y = 1.535;
    cg.add(this.hairspring);
    const collet = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.13, 0.15, 0.07, 18)), this.matRosePol);
    collet.position.y = 1.535;
    cg.add(collet);
    const stud = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 10)), this.matRosePol);
    stud.position.set(1.07, 1.535, 0);
    stud.rotation.z = Math.PI / 2;
    cg.add(stud);

    // rotating upper cage (three-arm polished basket)
    const upper = new THREE.Group();
    const uArmG = this._regGeo(new THREE.BoxGeometry(1.72, 0.05, 0.17));
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU + Math.PI / 6;
      const arm = new THREE.Mesh(uArmG, this.matSteel);
      arm.position.set(Math.cos(a) * 1.14, 1.612, Math.sin(a) * 1.14);
      arm.rotation.y = -a;
      upper.add(arm);
    }
    const upRing = new THREE.Mesh(this._regGeo(new THREE.TorusGeometry(2.0, 0.042, 10, 96)), this.matSteel);
    upRing.rotation.x = Math.PI / 2;
    upRing.position.y = 1.612;
    upper.add(upRing);
    const upBoss = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.3, 0.34, 0.09, 24)), this.matSteel);
    upBoss.position.y = 1.612;
    upper.add(upBoss);
    this.cageUpper = upper;
    cg.add(upper);
  }

  _buildPowerReserve() {
    const g = this.clockGroup;
    const px = -6.2, pz = 0.6;
    // Turned stepped main column + outer arc support pillars (replaces bare tapered brass stump!)
    this._addSteppedPillar(px, pz, 0.0, 0.60, 0.25, this.matRhPol, false);
    this._addSteppedPillar(px + Math.cos(-46 * DEG) * 1.66, pz + Math.sin(-46 * DEG) * 1.66, 0.0, 0.60, 0.16, this.matRhPol, false);
    this._addSteppedPillar(px + Math.cos(46 * DEG) * 1.66, pz + Math.sin(46 * DEG) * 1.66, 0.0, 0.60, 0.16, this.matRhPol, false);
    // Fine bridge spoke connecting the central pivot column to the arc sector plate
    this._makeBridge([[px, pz], [px + Math.cos(-38 * DEG) * 1.38, pz + Math.sin(-38 * DEG) * 1.38]], 0.20, 0.50, 0.09, this.matBridge, 0.014);
    this._makeBridge([[px, pz], [px + Math.cos(38 * DEG) * 1.38, pz + Math.sin(38 * DEG) * 1.38]], 0.20, 0.50, 0.09, this.matBridge, 0.014);

    // annular sector plate (dark midnight, gold ticks)
    const a0 = -54 * DEG, a1 = 54 * DEG;
    const rIn = 1.04, rOut = 1.78;
    const sh = new THREE.Shape();
    const seg = 20;
    for (let i = 0; i <= seg; i++) {
      const a = lerp(a0, a1, i / seg);
      const x = Math.cos(a) * rOut, y = Math.sin(a) * rOut;
      if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y);
    }
    for (let i = seg; i >= 0; i--) {
      const a = lerp(a0, a1, i / seg);
      sh.lineTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
    }
    sh.closePath();
    const plateGeo = this._regGeo(new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.014, bevelSegments: 1 }));
    plateGeo.rotateX(-Math.PI / 2);
    const prPlate = new THREE.Mesh(plateGeo, [this.matMidnight, this.matRosePol]);
    prPlate.position.set(px, 0.6, pz);
    g.add(prPlate);

    // engraved ticks
    const tickG = this._regGeo(new THREE.BoxGeometry(0.075, 0.026, 1));
    const ticks = new THREE.InstancedMesh(tickG, this.matRosePol, 9);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 9; i++) {
      const a = lerp(-44, 44, i / 8) * DEG;
      const big = i === 0 || i === 4 || i === 8;
      dummy.position.set(px + Math.cos(a) * 1.46, 0.668, pz + Math.sin(a) * 1.46);
      dummy.rotation.set(0, Math.PI / 2 - a, 0);
      dummy.scale.set(1, 1, big ? 0.34 : 0.22);
      dummy.updateMatrix();
      ticks.setMatrixAt(i, dummy.matrix);
    }
    ticks.instanceMatrix.needsUpdate = true;
    g.add(ticks);

    // blued power-reserve hand
    this.prHand = new THREE.Group();
    this.prHand.position.set(px, 0.70, pz);
    const needle = new THREE.Mesh(this._regGeo(new THREE.BoxGeometry(0.07, 0.028, 1.46)), this.matBluedBright);
    needle.position.z = -0.6;
    this.prHand.add(needle);
    const prism = new THREE.Mesh(this._regGeo(new THREE.BoxGeometry(0.17, 0.028, 0.2)), this.matBluedBright);
    prism.position.z = -1.28;
    this.prHand.add(prism);
    const tail = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 18)), this.matBluedBright);
    tail.position.z = 0.24;
    this.prHand.add(tail);
    g.add(this.prHand);
    this._addScrew(px, 0.73, pz, 0.3, 0.62);
    this._addScrew(px + Math.cos(-46 * DEG) * 1.66, 0.655, pz + Math.sin(-46 * DEG) * 1.66, 1.1, 0.62);
    this._addScrew(px + Math.cos(46 * DEG) * 1.66, 0.655, pz + Math.sin(46 * DEG) * 1.66, 2.2, 0.62);
  }

  // -------------------------------------------------------------------------
  // Hands, centre ruby, finale flare + star SVG
  // -------------------------------------------------------------------------
  _buildHandsAndFinale() {
    const g = this.clockGroup;

    // centre column + canon (fades with the hands while the lens dives under them)
    this.postGroup = new THREE.Group();
    g.add(this.postGroup);
    const post = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.14, 0.18, 0.72, 18)), this.matPostSteel);
    post.position.y = 2.0;
    this.postGroup.add(post);
    const canon = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.23, 0.26, 0.1, 20)), this.matChaton);
    canon.position.y = 2.06;
    this.postGroup.add(canon);

    this.handsGroup = new THREE.Group();
    g.add(this.handsGroup);

    this.hourHand = new THREE.Group();
    this.hourHand.position.y = 2.10;
    this.hourHand.add(new THREE.Mesh(this._regGeo(buildHandGeometry(7.2, 0.54, 0.72, 0.032)), this.matBlueHand));
    const hubH = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.36, 0.38, 0.045, 24)), this.matBlueHand);
    this.hourHand.add(hubH);

    this.minuteHand = new THREE.Group();
    this.minuteHand.position.y = 2.19;
    this.minuteHand.add(new THREE.Mesh(this._regGeo(buildHandGeometry(9.65, 0.36, 0.85, 0.032)), this.matBlueHand));
    const hubM = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.26, 0.28, 0.045, 24)), this.matBlueHand);
    this.minuteHand.add(hubM);

    this.secondHand = new THREE.Group();
    this.secondHand.position.y = 2.28;
    const needle = new THREE.Mesh(this._regGeo(new THREE.BoxGeometry(0.085, 0.028, 12.0)), this.matBlueHand);
    needle.position.z = -5.0;
    this.secondHand.add(needle);
    const secTail = new THREE.Mesh(this._regGeo(new THREE.TorusGeometry(0.26, 0.04, 8, 28)), this.matBlueHand);
    secTail.rotation.x = Math.PI / 2;
    secTail.position.z = 1.12;
    const hubS = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.16, 0.18, 0.045, 20)), this.matBlueHand);
    this.secondHand.add(secTail, hubS);

    this.handsGroup.add(this.hourHand, this.minuteHand, this.secondHand);

    // hero ruby pivot (Match Cut 4 anchor heart)
    const chaton = new THREE.Mesh(this._regGeo(new THREE.TorusGeometry(0.56, 0.065, 12, 56)), this.matChaton);
    chaton.rotation.x = Math.PI / 2;
    chaton.position.y = 2.36;
    this.postGroup.add(chaton);
    const chatonCup = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.55, 0.45, 0.1, 32)), this.matChaton);
    chatonCup.position.y = 2.33;
    this.postGroup.add(chatonCup);
    this.heroRuby = new THREE.Mesh(this._regGeo(new THREE.SphereGeometry(0.44, 28, 16, 0, TAU, 0, Math.PI / 2)), this.matHeroRuby);
    this.heroRuby.position.y = 2.355;
    this.heroRuby.scale.y = 0.64;
    this.postGroup.add(this.heroRuby);

    // additive core flare
    this.flareMat = this._regMat(new THREE.ShaderMaterial({
      uniforms: { uStrength: { value: 0 } },
      vertexShader: FLARE_VERT, fragmentShader: FLARE_FRAG,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false,
    }));
    this.flareMesh = new THREE.Mesh(this._regGeo(new THREE.PlaneGeometry(32, 32)), this.flareMat);
    this.flareMesh.renderOrder = 50;
    this.flareMesh.visible = false;
    this.scene.add(this.flareMesh);
  }

  // -------------------------------------------------------------------------
  // Pelican rack rail along r = 9.0 (inside the dial aperture)
  // -------------------------------------------------------------------------
  _buildRailAndPelican() {
    this.railGroup = new THREE.Group();
    this.clockGroup.add(this.railGroup);
    const pts = [];
    for (let i = 0; i <= 30; i++) {
      const phi = lerp(RAIL_PHI0, RAIL_PHI1, i / 30) * DEG;
      pts.push(new THREE.Vector3(RAIL_R * Math.sin(phi), 0.5, -RAIL_R * Math.cos(phi)));
    }
    this.railCurve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');

    const bedCurve = this.railCurve;
    const N = 64, halfW = 0.44, thick = 0.13, bev = 0.02;
    const left = [], right = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const p = bedCurve.getPoint(u);
      const t = bedCurve.getTangent(u);
      let nx = -t.z, nz = t.x;
      const nl = Math.hypot(nx, nz) || 1;
      nx /= nl; nz /= nl;
      left.push([p.x + nx * halfW, p.z + nz * halfW]);
      right.push([p.x - nx * halfW, p.z - nz * halfW]);
    }
    const s = new THREE.Shape();
    s.moveTo(left[0][0], left[0][1]);
    for (let i = 1; i < left.length; i++) s.lineTo(left[i][0], left[i][1]);
    for (let i = right.length - 1; i >= 0; i--) s.lineTo(right[i][0], right[i][1]);
    s.closePath();
    const bedGeo = this._regGeo(new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelThickness: bev, bevelSize: bev * 1.2, bevelSegments: 2, curveSegments: 4 }));
    bedGeo.rotateX(Math.PI / 2);
    bedGeo.translate(0, 0.46 - bev, 0);
    bedGeo.computeVertexNormals();
    this.railGroup.add(new THREE.Mesh(bedGeo, [this.matBridge, this.matRosePol]));

    // rack teeth down the centreline
    const teethCount = 62;
    const rack = new THREE.InstancedMesh(this._regGeo(new THREE.BoxGeometry(0.2, 0.045, 0.075)), this.matRosePol, teethCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < teethCount; i++) {
      const u = (i + 0.5) / teethCount;
      const p = bedCurve.getPoint(u);
      const t = bedCurve.getTangent(u);
      dummy.position.set(p.x, 0.485, p.z);
      dummy.rotation.set(0, -Math.atan2(t.z, t.x), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      rack.setMatrixAt(i, dummy.matrix);
    }
    rack.instanceMatrix.needsUpdate = true;
    this.railGroup.add(rack);

    // twin polished rails
    for (const side of [-1, 1]) {
      const rp = [];
      for (let i = 0; i <= 60; i++) {
        const u = i / 60;
        const p = bedCurve.getPoint(u);
        const t = bedCurve.getTangent(u);
        let nx = -t.z, nz = t.x;
        const nl = Math.hypot(nx, nz) || 1;
        nx /= nl; nz /= nl;
        rp.push(new THREE.Vector3(p.x + side * nx * 0.34, 0.508, p.z + side * nz * 0.34));
      }
      const rc = new THREE.CatmullRomCurve3(rp);
      this.railGroup.add(new THREE.Mesh(this._regGeo(new THREE.TubeGeometry(rc, 110, 0.03, 8, false)), this.matRosePol));
    }
    // Turned stepped metal pillars with base flanges & top chamfer collars down to the mainplate
    for (const u of [0.06, 0.34, 0.64, 0.94]) {
      const p = bedCurve.getPoint(u);
      const pilGrp = new THREE.Group();
      pilGrp.position.set(p.x, 0, p.z);
      const bf = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.22, 0.26, 0.055, 22)), this.matRosePol);
      bf.position.y = 0.0275;
      const sh = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.115, 0.135, 0.23, 20)), this.matSteel);
      sh.position.y = 0.17;
      const tf = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.20, 0.15, 0.055, 22)), this.matRosePol);
      tf.position.y = 0.3125;
      pilGrp.add(bf, sh, tf);
      this.railGroup.add(pilGrp);
    }

    this.rig = createPelicanRig({ stage: 'pbr', vehicle: 'quantum-glider', envMap: this.ctx.assets?.envMap || null });
    this.rig.setVehicle?.('quantum-glider');
    this.rigScale = 1.0;
    this.rig.group.scale.setScalar(this.rigScale);
    this.scene.add(this.rig.group);

    // Low-altitude glider curve skimming cleanly between bridges & the three giant wheels
    this.gliderCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-6.8, 0.96, 5.2),
      new THREE.Vector3(-6.0, 1.40, 1.1),
      new THREE.Vector3(-4.4, 1.62, -4.1),
      new THREE.Vector3(0.6, 1.66, -5.0),
      new THREE.Vector3(4.8, 1.98, -3.5),
      new THREE.Vector3(8.8, 3.45, -1.2),
    ], false, 'centripetal');
  }

  _pelicanWorldAt(t, out) {
    // Decoupled smooth cruise speed (NEVER follows driveTime's 17x second-hand burst!).
    // During the second-hand surge (~77s / local 9.75s), the pelican calmly climbs upward.
    const smoothAngle = -t * 0.42 + 0.52;
    const orbitR = 10.6 + 0.45 * Math.sin(t * 0.9);
    const orbX = -orbitR * Math.sin(smoothAngle);
    const orbZ = -orbitR * Math.cos(smoothAngle);
    const climb = smoothstep(8.6, 11.45, t);
    const orbY = 3.25 + 0.14 * Math.sin(t * 2.0) + climb * climb * 5.2;

    if (t <= 0.60) {
      out.copy(this.gliderCurve.getPointAt(0));
      return out;
    }
    const uEntry = smootherstep(0.60, 2.80, t);
    if (uEntry < 0.999) {
      const pCurve = this.gliderCurve.getPointAt(clamp(uEntry * 0.65, 0, 1));
      out.set(
        lerp(pCurve.x, orbX, uEntry),
        lerp(Math.max(2.15, pCurve.y), orbY, uEntry),
        lerp(pCurve.z, orbZ, uEntry)
      );
    } else {
      out.set(orbX, orbY, orbZ);
    }
    return out;
  }

  // -------------------------------------------------------------------------
  // Phase puzzle (two real gears rising from the plate)
  // -------------------------------------------------------------------------
  _buildPhasePuzzle() {
    this.phaseAWorld = PHASE_A_POS.clone();
    this.phaseBWorld = PHASE_B_POS.clone();

    this.phaseGearA = this._makePhaseGear(GEAR_A_TEETH, RP_A, R_TIP_A, 'A', this.matRoseColi);
    this.phaseGearB = this._makePhaseGear(GEAR_B_TEETH, RP_B, R_TIP_B, 'B', this.matColiSteel);
    this.phaseGearA.position.copy(this.phaseAWorld);
    this.phaseGearB.position.copy(this.phaseBWorld);
    this.scene.add(this.phaseGearA, this.phaseGearB);

    // Telescoping steel arbors grounding the rising phase rotors to the mainplate (zero floating!)
    const mkArbor = (colorHex) => {
      const grp = new THREE.Group();
      const base = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.24, 0.30, 0.09, 22)), this.matRosePol);
      base.position.y = 0.045;
      const shaft = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.11, 0.11, 1.0, 20)), this.matSteel);
      shaft.position.y = 0.5;
      shaft.userData.isShaft = true;
      const collar = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.20, 0.16, 0.08, 20)), this._regMat(new THREE.MeshStandardMaterial({ color: colorHex, metalness: 0.92, roughness: 0.2 })));
      collar.position.y = 0.98;
      collar.userData.isCollar = true;
      grp.add(base, shaft, collar);
      grp.visible = false;
      this.scene.add(grp);
      return { grp, shaft, collar };
    };
    this.phaseArborA = mkArbor(0xffb848);
    this.phaseArborB = mkArbor(0x4adfff);

    this.gateGroup = new THREE.Group();
    this.scene.add(this.gateGroup);
    this.gateMat = this._regMat(new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.5, 1.02, 0.34), transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.targetMat = this._regMat(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.85, 1.22, 0.4), side: THREE.DoubleSide }));
    this.targetDarkMat = this._regMat(new THREE.MeshBasicMaterial({ color: 0x040912, side: THREE.DoubleSide }));

    const mkReticle = (rGearTip) => {
      const ret = new THREE.Group();
      const span = 0.54;
      const rIn = rGearTip * 1.04, rOut = rGearTip * 1.24;
      const bed = new THREE.Mesh(
        this._regGeo(new THREE.RingGeometry(rIn - 0.05, rOut + 0.05, 36, 1, Math.PI / 2 - span * 0.64, span * 1.28)),
        this.targetDarkMat,
      );
      bed.rotation.x = -Math.PI / 2;
      bed.position.y = -0.03;
      ret.add(bed);
      const goldArc = new THREE.Mesh(
        this._regGeo(new THREE.RingGeometry(rIn, rOut, 36, 1, Math.PI / 2 - span * 0.5, span)),
        this.targetMat,
      );
      goldArc.rotation.x = -Math.PI / 2;
      ret.add(goldArc);
      const triShape = new THREE.Shape();
      triShape.moveTo(-0.19, -0.28);
      triShape.lineTo(0.19, -0.28);
      triShape.lineTo(0, 0.2);
      triShape.closePath();
      const triGeo = this._regGeo(new THREE.ExtrudeGeometry(triShape, { depth: 0.02, bevelEnabled: false }));
      triGeo.rotateX(-Math.PI / 2);
      triGeo.rotateY(Math.PI);
      const arrow = new THREE.Mesh(triGeo, this.targetMat);
      arrow.position.set(0, 0.03, -(rOut + 0.42));
      ret.add(arrow);
      this.gateGroup.add(ret);
      return ret;
    };
    this.reticleA = mkReticle(R_TIP_A);
    this.reticleB = mkReticle(R_TIP_B);

    this.hintRingA = new THREE.Mesh(
      this._regGeo(new THREE.TorusGeometry(R_TIP_A + 0.32, 0.04, 12, 96)),
      this._regMat(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.0, 1.4, 0.42), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })),
    );
    this.hintRingB = new THREE.Mesh(
      this._regGeo(new THREE.TorusGeometry(R_TIP_B + 0.3, 0.04, 12, 96)),
      this._regMat(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.42, 1.72, 2.15), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })),
    );
    this.hintRingA.rotation.x = Math.PI / 2;
    this.hintRingB.rotation.x = Math.PI / 2;
    this.scene.add(this.hintRingA, this.hintRingB);

    this._phasePickMeshes = [];
    for (const root of [this.phaseGearA, this.phaseGearB]) {
      root.traverse((o) => {
        if (o.isMesh && o.userData.gearSide) this._phasePickMeshes.push(o);
      });
    }
  }

  _makePhaseGear(teeth, rp, rTip, side, faceMat) {
    const outer = new THREE.Group();
    const spin = new THREE.Group();
    outer.add(spin);
    const isA = side === 'A';

    const gearGeo = this._regGeo(buildWatchGearGeometry({
      teeth, module: PUZZLE_MODULE, thickness: 0.3, rimRatio: 0.76, spokes: isA ? 6 : 5,
    }));
    const bodyMat = this._regMat(new THREE.MeshStandardMaterial({
      map: faceMat.map || null, color: isA ? 0xffffff : 0xdff0ff,
      metalness: 0.92, roughness: 0.24, envMapIntensity: 0.9,
      emissive: isA ? 0x2a1a04 : 0x071838, emissiveIntensity: 0.42,
      bumpMap: faceMat.bumpMap || null, bumpScale: 0.16,
    }));
    const body = new THREE.Mesh(gearGeo, [bodyMat, isA ? this.matRosePol : this.matRhPol]);
    body.userData.gearSide = side;
    spin.add(body);

    // recessed marking channel so the glow notch reads from macro distance
    const chMat = this._regMat(new THREE.MeshStandardMaterial({
      color: isA ? 0x241705 : 0x061024, metalness: 0.7, roughness: 0.36, side: THREE.DoubleSide,
    }));
    const channel = new THREE.Mesh(this._regGeo(new THREE.RingGeometry(rp * 0.7, rTip * 0.985, 64)), chMat);
    channel.rotation.x = -Math.PI / 2;
    channel.position.y = 0.158;
    spin.add(channel);

    this._addJewel(spin, 0, 0.165, 0, isA ? 'ruby' : 'sapphire', 1.22);
    // re-project the jewel just added into local space of the spinning gear
    const j = this._jewelList.pop();
    const jewelG = new THREE.Group();
    jewelG.position.set(0, 0.165, 0);
    const sleeve = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.17, 0.2, 0.086, 24, 1, true)), this.matRosePol);
    sleeve.position.y = 0.044;
    const ring = new THREE.Mesh(this._regGeo(new THREE.TorusGeometry(0.176, 0.033, 8, 30)), this.matRosePol);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.068;
    const jMat = isA ? this.matRuby : this.matSapphire;
    const crown = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.128, 0.195, 0.105, 8)), jMat);
    crown.position.y = 0.074;
    crown.rotation.y = Math.PI / 8;
    const table = new THREE.Mesh(this._regGeo(new THREE.CylinderGeometry(0.128, 0.128, 0.02, 8)), jMat);
    table.position.y = 0.132;
    table.rotation.y = Math.PI / 8;
    jewelG.add(sleeve, ring, crown, table);
    jewelG.scale.setScalar(1.2);
    spin.add(jewelG);
    void j;

    // glowing notch wedge at local -Z (12 o'clock at rest) + outer tip fins + needle
    const wedgeSpan = 0.44;
    const notchMat = this._regMat(new THREE.MeshBasicMaterial({
      color: isA ? 0xffb020 : 0x1ae6ff, side: THREE.DoubleSide, toneMapped: false,
    }));
    const wedge = new THREE.Mesh(
      this._regGeo(new THREE.RingGeometry(rp * 0.52, rTip * 0.96, 28, 1, Math.PI / 2 - wedgeSpan * 0.5, wedgeSpan)),
      notchMat,
    );
    wedge.rotation.x = -Math.PI / 2;
    wedge.position.y = 0.176;
    wedge.userData.gearSide = side;
    spin.add(wedge);

    const notchTip = new THREE.Mesh(
      this._regGeo(new THREE.RingGeometry(rTip * 0.985, rTip * 1.1, 28, 1, Math.PI / 2 - wedgeSpan * 0.36, wedgeSpan * 0.72)),
      notchMat,
    );
    notchTip.rotation.x = -Math.PI / 2;
    notchTip.position.y = 0.178;
    notchTip.userData.gearSide = side;
    spin.add(notchTip);

    const needle = new THREE.Mesh(this._regGeo(new THREE.PlaneGeometry(0.13, rp * 0.46)), notchMat);
    needle.rotation.x = -Math.PI / 2;
    needle.position.set(0, 0.174, -rp * 0.27);
    needle.userData.gearSide = side;
    spin.add(needle);

    outer.userData.spin = spin;
    outer.userData.notchMat = notchMat;
    outer.userData.side = side;
    outer.visible = false;
    return outer;
  }

  _buildEffects() {
    this.impactRings = [];
    this.impactSparks = [];
    for (let k = 0; k < 3; k++) {
      const g = this.gears[k];
      const ringMat = this._regMat(new THREE.MeshBasicMaterial({
        color: new THREE.Color(2.0, 1.18, 0.52), transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }));
      const ring = new THREE.Mesh(this._regGeo(new THREE.RingGeometry(0.86, 1.0, 96)), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(g.x, 0.62, g.z);
      ring.visible = false;
      this.scene.add(ring);
      this.impactRings.push(ring);

      const count = 130;
      const rng = mulberry32(500 + k * 17);
      const pos = new Float32Array(count * 3);
      const vel = new Float32Array(count * 3);
      const seed = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        const a = rng() * TAU;
        const speed = 2.2 + rng() * 5.6;
        pos[i * 3] = Math.cos(a) * g.rTip * 0.92;
        pos[i * 3 + 1] = 0.56;
        pos[i * 3 + 2] = Math.sin(a) * g.rTip * 0.92;
        vel[i * 3] = Math.cos(a) * speed;
        vel[i * 3 + 1] = 1.6 + rng() * 2.6;
        vel[i * 3 + 2] = Math.sin(a) * speed;
        seed[i] = rng();
      }
      const sg = this._regGeo(new THREE.BufferGeometry());
      sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      sg.setAttribute('aVel', new THREE.BufferAttribute(vel, 3));
      sg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
      const sm = this._regMat(new THREE.ShaderMaterial({
        uniforms: { uAge: { value: -1 }, uPixelRatio: { value: 1 } },
        vertexShader: SPARK_VERT, fragmentShader: SPARK_FRAG,
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      const pts = new THREE.Points(sg, sm);
      pts.position.set(g.x, 0.1, g.z);
      pts.frustumCulled = false;
      pts.visible = false;
      this.scene.add(pts);
      this.impactSparks.push(pts);
    }

    // Deterministic pool of 15 concentric halo shockwaves behind the pelican glider (tEmit = 0.72..4.92s)
    this.pelicanRings = [];
    const ringGeo = this._regGeo(new THREE.PlaneGeometry(2, 2));
    const zFwd = new THREE.Vector3(0, 0, 1);
    const pNow = new THREE.Vector3();
    const pPrev = new THREE.Vector3();
    const pNext = new THREE.Vector3();
    const pDir = new THREE.Vector3();
    const ringCount = 15;
    for (let i = 0; i < ringCount; i++) {
      const tEmit = 0.72 + i * 0.30;
      const life = 1.45;
      this._pelicanWorldAt(tEmit, pNow);
      this._pelicanWorldAt(tEmit - 0.05, pPrev);
      this._pelicanWorldAt(tEmit + 0.05, pNext);
      pDir.copy(pNext).sub(pPrev);
      if (pDir.lengthSq() < 1e-6) pDir.set(1, 0, 0);
      pDir.normalize();

      const mat = this._regMat(new THREE.ShaderMaterial({
        uniforms: {
          uAge: { value: -1 },
          uLife: { value: life },
          uSeed: { value: (i + 1) * 0.371 },
          uTime: { value: 0 },
        },
        vertexShader: HALO_RING_VERT,
        fragmentShader: HALO_RING_FRAG,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }));
      const mesh = new THREE.Mesh(ringGeo, mat);
      // Anchor rings dead-on the pelican's ventral/aft glider center (+0.78m above ground origin!),
      // trailing smoothly along the flight direction vector.
      mesh.position.copy(pNow).addScaledVector(pDir, -0.56);
      mesh.position.y += 0.78;
      mesh.quaternion.setFromUnitVectors(zFwd, pDir);
      mesh.renderOrder = 22;
      mesh.visible = false;
      this.scene.add(mesh);
      this.pelicanRings.push({ mesh, mat, tEmit, life });
    }
  }

  _heroNumeralTextFor(idx) {
    void idx;
    const summary = this.ctx.data?.summary || {};
    return this._formatForIndex(0, summary.calls ?? 0);
  }

  _buildHeroNumerals() {
    // Focus exclusively on dynamic summary.calls (fracture pulse at 4.25–5.25s, clear with 60 bezel gems at 5.25–9.8s, implode into ruby core at 9.2–10.2s)
    this._heroNumWindows = [
      { start: 3.15, end: 10.25, size: 1.72, seed: 20261, yawFrom: -0.46, yawTo: 0.0, xOff: 0.0, yOff: 0.56 },
    ];
    this._heroNumerals = this._heroNumWindows.map((w) => {
      const h = createHeroNumeral(this._heroNumeralTextFor(0), {
        size: w.size,
        depth: 0.27,
        bevel: 0.030,
        tracking: 0.08,
        faceColor: 0xfff5e0,
        sideColor: 0xde9f52,
        edgeColor: 0xffe09c,
        emissiveColor: 0xffbd63,
        emissiveIntensity: 0.26,
        edgeOpacity: 0.84,
        withDust: true,
        dustCount: 185,
        seed: w.seed,
        envMap: this.ctx.assets?.envMap || null,
      });
      h.group.visible = false;
      h.group.renderOrder = 30;
      this.scene.add(h.group);
      return h;
    });
    // Dedicated warm/ruby grazing rim light so 3D numeral bevels gleam like machined watch indices
    this._heroNumLight = new THREE.PointLight(0xffe0a8, 0, 24, 1.8);
    this.scene.add(this._heroNumLight);
  }

  _updateHeroNumerals(t) {
    if (!this._heroNumerals || !this._heroNumerals.length) return;
    const right = this._vA.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const up = this._vB.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const fwd = this._vC.set(0, 0, -1).applyQuaternion(this.camera.quaternion);

    const w = this._heroNumWindows[0];
    const h = this._heroNumerals[0];
    const op = smoothstep(w.start, w.start + 0.32, t) * (1 - smoothstep(9.72, w.end, t));
    if (op <= 0.004) {
      h.group.visible = false;
      this._heroNumLight.intensity = 0;
      return;
    }
    const u = clamp((t - w.start) / (w.end - w.start), 0, 1);
    const reveal = easeOutExpo(clamp(u / 0.14, 0, 1));
    // Impact shatter pulse at 4.25–5.25s (full-blood drop hit!), reforms crisp for 5.25–8.9s gem dial showcase, then implodes into ruby core
    const hitPulse = smoothstep(4.20, 4.55, t) * (1 - smoothstep(4.85, 5.45, t));
    const finalImplode = clamp((t - 8.95) / 1.15, 0, 1);
    const shatter = Math.max(hitPulse * 0.42, finalImplode);
    const isImplode = finalImplode > 0.01;
    const ramp = heroSpeedRamp(u, { dipAt: 0.24, dipWidth: 0.20, minSpeed: 0.18 });
    const slowT = (t - w.start) * (0.30 + 0.70 * ramp);

    const arc = smootherstep(0.0, 0.35, u);
    const centerLock = smootherstep(8.6, 9.5, t);
    const dist = lerp(8.4, 13.8, arc) + smoothstep(5.4, 7.6, t) * 2.2;
    const yaw = lerp(w.yawFrom, w.yawTo, easeInOutCubic(arc)) * (1 - centerLock);
    const pitch = lerp(0.14, 0.0, arc);
    const yShift = lerp(w.yOff + 0.25, 0.0, centerLock) + smoothstep(5.4, 7.6, t) * 0.35;

    h.group.visible = true;
    h.group.position.copy(this.camera.position)
      .addScaledVector(fwd, dist)
      .addScaledVector(right, w.xOff)
      .addScaledVector(up, yShift);
    h.group.quaternion.copy(this.camera.quaternion);
    h.group.rotateY(yaw);
    h.group.rotateX(pitch);

    h.update(t, {
      opacity: op,
      reveal,
      slowTime: slowT,
      hoverAmp: 0.024 * (1 - shatter * 0.5),
      sweep: u,
      shatter,
      shatterMode: isImplode ? 'implode' : 'burst',
      shatterDir: [0, 0, -1],
    });

    this._heroNumLight.position.copy(h.group.position)
      .addScaledVector(right, -2.4)
      .addScaledVector(up, 2.2)
      .addScaledVector(fwd, -3.5);
    this._heroNumLight.color.setHex(shatter > 0.18 ? 0xff7b5c : 0xffe2ac);
    this._heroNumLight.intensity = 2.25 * op * (1 + shatter * 0.65);
  }

  _buildDOM() {
    const style = document.createElement('style');
    style.textContent = `
      .ckw-root, .ckw-root * { box-sizing: border-box; }
      .ckw-root { font-family: 'Inter', 'SF Pro Display', -apple-system, 'PingFang SC', 'Noto Sans SC', sans-serif; color: #f7fbff; }
      .ckw-vignette {
        position: absolute; inset: 0; pointer-events: none;
        background: radial-gradient(ellipse at 50% 52%, rgba(2,5,12,0) 50%, rgba(2,5,12,0.46) 100%);
      }
      .ckw-odo-stage {
        position: absolute; left: 960px; top: 524px; width: 560px; height: 320px;
        transform: translate(-50%, -50%); pointer-events: none; opacity: 0;
        will-change: opacity, transform; display: flex; flex-direction: column; align-items: center; justify-content: center;
      }
      .ckw-odo-bed {
        position: absolute; left: 50%; top: 50%; width: 600px; height: 320px;
        transform: translate(-50%, -50%); pointer-events: none;
        background: radial-gradient(ellipse at center, rgba(3,6,14,0.9) 0%, rgba(3,6,14,0.7) 44%, rgba(3,6,14,0) 76%);
      }
      .ckw-odo-holder { position: relative; display: flex; justify-content: center; align-items: center; min-height: 1.12em; }
      .ckw-odo-holder .v2-odo-ch { vertical-align: baseline; }
      .ckw-odo-label { position: relative; margin-bottom: 10px; }
      .ckw-puzzle-banner {
        position: absolute; left: 50%; top: 846px; transform: translateX(-50%);
        min-width: 700px; max-width: 1000px; padding: 14px 20px 14px 26px;
        display: none; align-items: center; justify-content: space-between; gap: 24px;
        background: linear-gradient(135deg, rgba(10,17,32,0.9), rgba(6,10,20,0.88));
        border: 1px solid rgba(255,204,112,0.44); border-radius: 20px;
        backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
        box-shadow: 0 14px 40px rgba(2,6,16,0.5), inset 0 1px 0 rgba(255,226,168,0.12);
        pointer-events: none; z-index: 6;
      }
      .ckw-banner-text { display: flex; flex-direction: column; gap: 4px; white-space: nowrap; }
      /* 9:16 portrait: keep the whole puzzle card + 3 buttons inside the 608px visible safe band */
      #stage.is-portrait .ckw-puzzle-banner { min-width: 0; width: 568px; max-width: 568px; box-sizing: border-box; padding: 12px 14px; gap: 8px; flex-direction: column; top: 792px; }
      #stage.is-portrait .ckw-banner-text { align-items: center; white-space: normal; text-align: center; }
      #stage.is-portrait .ckw-banner-zh { font-size: 19px; white-space: normal; }
      #stage.is-portrait .ckw-banner-en { font-size: 11.5px; white-space: normal; }
      #stage.is-portrait .ckw-btns { width: 100%; justify-content: center; gap: 7px; }
      #stage.is-portrait .ckw-btn { padding: 9px 12px; font-size: 15px; }
      #stage.is-portrait .ckw-puzzle-caption { top: 196px; }
      .ckw-banner-zh { font-size: 22px; line-height: 1.25; font-weight: 800; color: #fff5de; letter-spacing: 0.03em; text-shadow: 0 2px 10px rgba(4,10,24,0.9); }
      .ckw-banner-en { font-size: 13.5px; line-height: 1.2; font-weight: 600; letter-spacing: 0.11em; color: rgba(228,238,255,0.74); }
      .ckw-btns { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }
      .ckw-btn {
        pointer-events: auto; cursor: pointer; border-radius: 12px; padding: 11px 16px; font-size: 17px; font-weight: 700;
        font-family: inherit; color: #f2f8ff; white-space: nowrap;
        background: linear-gradient(135deg, rgba(30,58,96,0.9), rgba(15,30,54,0.94));
        border: 1px solid rgba(120,210,255,0.45);
      }
      .ckw-btn-a { border-color: rgba(255,182,50,0.85); color: #ffe1a6; }
      .ckw-btn-b { border-color: rgba(50,222,255,0.85); color: #c4f8ff; }
      .ckw-btn.is-aligned { background: rgba(120,84,24,0.88); border-color: #ffe29a; color: #fff8e6; }
      .ckw-btn.puzzle-auto-btn {
        background: linear-gradient(135deg, #ffe3ab, #ffbe5c); color: #1b1203;
        border-color: rgba(255,232,184,0.95);
      }
      .ckw-mini-pill {
        position: absolute; left: 0; top: 0; padding: 7px 14px; border-radius: 12px;
        font-size: 22px; font-weight: 800; letter-spacing: 0.06em;
        background: rgba(6,12,24,0.88); pointer-events: none; opacity: 0; white-space: nowrap;
        text-shadow: 0 2px 8px rgba(4,10,24,0.9);
      }
      .ckw-puzzle-caption {
        position: absolute; left: 50%; top: 108px; transform: translateX(-50%);
        pointer-events: none; opacity: 0; z-index: 5;
      }
      .ckw-finale-dim {
        position: absolute; inset: 0; pointer-events: none; opacity: 0;
        background: radial-gradient(ellipse at 50% 50%, rgba(3,5,12,0.92) 0%, rgba(3,5,12,0.97) 44%, rgba(3,5,12,0.992) 100%);
      }
      .ckw-subdial-badge {
        position: absolute; left: 50%; bottom: 168px;
        transform: translateX(-50%);
        display: flex; align-items: center; gap: 18px;
        padding: 13px 30px 13px 18px; border-radius: 999px;
        background: linear-gradient(135deg, rgba(10,16,32,0.88), rgba(22,18,40,0.82));
        border: 1.5px solid rgba(244,201,122,0.62);
        box-shadow: 0 12px 36px rgba(2,5,12,0.62), 0 0 28px rgba(255,112,86,0.20), inset 0 1px 0 rgba(255,232,184,0.22);
        backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
        pointer-events: none; opacity: 0; z-index: 4; will-change: opacity, transform;
      }
      .ckw-subdial-copy { display: flex; flex-direction: column; gap: 3px; font-variant-numeric: tabular-nums; }
      .ckw-subdial-main { font-size: 30px; font-weight: 800; letter-spacing: 0.03em; color: #fff4dc; white-space: nowrap; text-shadow: 0 2px 12px rgba(255,110,80,0.45); }
      .ckw-subdial-sub { font-size: 13px; font-weight: 600; letter-spacing: 0.16em; color: rgba(168,224,255,0.86); white-space: nowrap; text-transform: uppercase; }
    `;
    this._styleEl = style;
    this.root.appendChild(style);

    const vig = document.createElement('div');
    vig.className = 'ckw-vignette';
    this.root.appendChild(vig);

    const defs = [
      { zh: '年度总调用', en: 'TOTAL CALLS', fontSize: 142 },
    ];
    this.odoItems = [];
    for (let i = 0; i < defs.length; i++) {
      const stage = document.createElement('div');
      stage.className = 'ckw-odo-stage';
      const bed = document.createElement('div');
      bed.className = 'ckw-odo-bed';
      const label = document.createElement('div');
      label.className = 'ckw-odo-label';
      label.innerHTML = this.ctx.biStack(defs[i].zh, defs[i].en, { zhSize: 30, enSize: 15 });
      const holder = document.createElement('div');
      holder.className = 'ckw-odo-holder';
      holder.style.fontSize = defs[i].fontSize + 'px';
      stage.appendChild(bed);
      stage.appendChild(label);
      stage.appendChild(holder);
      this.root.appendChild(stage);
      this.odoItems.push({ stage, bed, label, holder, fontSize: defs[i].fontSize, odo: null });
    }
    this._odometers = this.odoItems;

    // Swiss complication sub-dial badge (enlarged peak hour + night share)
    const facts = this.ctx.data?.facts || {};
    const peakHr = Number.isFinite(facts.peakHour) ? facts.peakHour : 2;
    const peakStr = `${String(peakHr).padStart(2, '0')}:00`;
    const nightPct = Number.isFinite(facts.nightSharePct) ? Number(facts.nightSharePct).toFixed(1) : '33.3';
    this._subdialData = { peakHr, peakStr, nightPct };
    const needleAngle = (peakHr / 24) * 360;
    const subdial = document.createElement('div');
    subdial.className = 'ckw-subdial-badge';
    subdial.innerHTML = `
      <svg width="58" height="58" viewBox="0 0 46 46" aria-hidden="true">
        <circle cx="23" cy="23" r="20.5" fill="rgba(10,18,34,0.92)" stroke="rgba(244,201,122,0.82)" stroke-width="1.4"/>
        <circle cx="23" cy="23" r="17" fill="none" stroke="rgba(130,175,220,0.22)" stroke-width="0.9"/>
        <path d="M 23 5 A 18 18 0 0 1 39.2 15.2" fill="none" stroke="rgba(255,77,77,0.88)" stroke-width="2.6" stroke-linecap="round"/>
        <g transform="rotate(-120 23 23)">
          <path d="M 23 5 A 18 18 0 0 1 39.2 15.2" fill="none" stroke="rgba(167,139,250,0.85)" stroke-width="2.4" stroke-linecap="round"/>
        </g>
        <g transform="rotate(${needleAngle.toFixed(1)} 23 23)">
          <line x1="23" y1="23" x2="23" y2="8.0" stroke="#ffe7a8" stroke-width="1.9" stroke-linecap="round"/>
        </g>
        <circle cx="23" cy="23" r="2.5" fill="#ff6a55"/>
      </svg>
      <div class="ckw-subdial-copy">
        <div class="ckw-subdial-main"></div>
        <div class="ckw-subdial-sub"></div>
      </div>
    `;
    this.root.appendChild(subdial);
    this.subdialBadge = subdial;
    this.subdialMain = subdial.querySelector('.ckw-subdial-main');
    this.subdialSub = subdial.querySelector('.ckw-subdial-sub');

    this.banner = document.createElement('div');
    this.banner.className = 'ckw-puzzle-banner';
    const textWrap = document.createElement('div');
    textWrap.className = 'ckw-banner-text';
    const zhLine = document.createElement('div');
    zhLine.className = 'ckw-banner-zh';
    zhLine.textContent = '旋转齿轮，让发光缺口对准正上方';
    const enLine = document.createElement('div');
    enLine.className = 'ckw-banner-en';
    enLine.textContent = "Align both glowing notches at 12 o'clock";
    textWrap.appendChild(zhLine);
    textWrap.appendChild(enLine);

    const btns = document.createElement('div');
    btns.className = 'ckw-btns';
    this.btnA = document.createElement('button');
    this.btnA.type = 'button';
    this.btnA.className = 'ckw-btn ckw-btn-a hud-interactive';
    this.btnB = document.createElement('button');
    this.btnB.type = 'button';
    this.btnB.className = 'ckw-btn ckw-btn-b hud-interactive';
    this.btnAuto = document.createElement('button');
    this.btnAuto.type = 'button';
    this.btnAuto.className = 'puzzle-auto-btn hud-interactive ckw-btn';
    this.btnAuto.textContent = '自动穿越';
    btns.appendChild(this.btnA);
    btns.appendChild(this.btnB);
    btns.appendChild(this.btnAuto);
    this.banner.appendChild(textWrap);
    this.banner.appendChild(btns);
    this.root.appendChild(this.banner);

    this.badgeA = document.createElement('div');
    this.badgeA.className = 'ckw-mini-pill';
    this.badgeA.style.border = '1.5px solid rgba(255,186,50,0.8)';
    this.badgeA.style.color = '#ffd27a';
    this.badgeA.textContent = 'A';
    this.badgeB = document.createElement('div');
    this.badgeB.className = 'ckw-mini-pill';
    this.badgeB.style.border = '1.5px solid rgba(40,226,255,0.8)';
    this.badgeB.style.color = '#8cf4ff';
    this.badgeB.textContent = 'B';
    this.root.appendChild(this.badgeA);
    this.root.appendChild(this.badgeB);

    this.puzzleCaption = document.createElement('div');
    this.puzzleCaption.className = 'ckw-puzzle-caption';
    this.puzzleCaption.innerHTML = this.ctx.biStack('擒纵相位校准', 'ESCAPEMENT PHASE', { zhSize: 24, enSize: 12 });
    this.root.appendChild(this.puzzleCaption);

    // finale dim layer (sits under the star SVG, above the canvas)
    this.finaleDim = document.createElement('div');
    this.finaleDim.className = 'ckw-finale-dim';
    this.root.appendChild(this.finaleDim);

    this.starSvg = document.createElement('div');
    this.starSvg.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;will-change:opacity;';
    const z = '960,540';
    this.starSvg.innerHTML = `
      <svg viewBox="0 0 1920 1080" width="1920" height="1080" style="position:absolute;left:0;top:0;overflow:visible;">
        <defs>
          <radialGradient id="ckwStarCore2" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#fffdf6" stop-opacity="1"/>
            <stop offset="14%" stop-color="#ffe8b0" stop-opacity="0.92"/>
            <stop offset="40%" stop-color="#ffbe5c" stop-opacity="0.3"/>
            <stop offset="100%" stop-color="#ffbe5c" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="ckwRubyCore2" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#fff4e2" stop-opacity="1"/>
            <stop offset="24%" stop-color="#ff7256" stop-opacity="0.9"/>
            <stop offset="58%" stop-color="#d0162f" stop-opacity="0.48"/>
            <stop offset="100%" stop-color="#8a0620" stop-opacity="0"/>
          </radialGradient>
          <linearGradient id="ckwRayH2" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#ffb648" stop-opacity="0"/>
            <stop offset="4%" stop-color="#ffd070" stop-opacity="0.6"/>
            <stop offset="26%" stop-color="#ffe7ad" stop-opacity="0.92"/>
            <stop offset="50%" stop-color="#ffffff" stop-opacity="1"/>
            <stop offset="74%" stop-color="#ffe7ad" stop-opacity="0.92"/>
            <stop offset="96%" stop-color="#ffd070" stop-opacity="0.6"/>
            <stop offset="100%" stop-color="#ffb648" stop-opacity="0"/>
          </linearGradient>
          <linearGradient id="ckwRayV2" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#ffb648" stop-opacity="0"/>
            <stop offset="4%" stop-color="#ffd070" stop-opacity="0.6"/>
            <stop offset="26%" stop-color="#ffe7ad" stop-opacity="0.92"/>
            <stop offset="50%" stop-color="#ffffff" stop-opacity="1"/>
            <stop offset="74%" stop-color="#ffe7ad" stop-opacity="0.92"/>
            <stop offset="96%" stop-color="#ffd070" stop-opacity="0.6"/>
            <stop offset="100%" stop-color="#ffb648" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <g class="ckw-star-group">
          <circle class="ckw-star-halo" cx="960" cy="540" r="110" fill="url(#ckwStarCore2)"/>
          <circle class="ckw-ruby-halo" cx="960" cy="540" r="52" fill="url(#ckwRubyCore2)"/>
          <polygon class="ckw-ray-hg" fill="url(#ckwRayH2)" opacity="0.3" points="${z} ${z} ${z} ${z}"/>
          <polygon class="ckw-ray-vg" fill="url(#ckwRayV2)" opacity="0.3" points="${z} ${z} ${z} ${z}"/>
          <g transform="rotate(22.5 960 540)">
            <polygon class="ckw-ray-s1" fill="url(#ckwRayH2)" opacity="0.8" points="${z} ${z} ${z} ${z}"/>
            <polygon class="ckw-ray-s2" fill="url(#ckwRayV2)" opacity="0.8" points="${z} ${z} ${z} ${z}"/>
          </g>
          <g transform="rotate(45 960 540)">
            <polygon class="ckw-ray-d1" fill="url(#ckwRayH2)" opacity="0.9" points="${z} ${z} ${z} ${z}"/>
            <polygon class="ckw-ray-d2" fill="url(#ckwRayV2)" opacity="0.9" points="${z} ${z} ${z} ${z}"/>
          </g>
          <polygon class="ckw-ray-h2" fill="url(#ckwRayH2)" opacity="0.85" points="${z} ${z} ${z} ${z}"/>
          <polygon class="ckw-ray-v2" fill="url(#ckwRayV2)" opacity="0.85" points="${z} ${z} ${z} ${z}"/>
          <polygon class="ckw-ray-h" fill="url(#ckwRayH2)" points="${z} ${z} ${z} ${z}"/>
          <polygon class="ckw-ray-v" fill="url(#ckwRayV2)" points="${z} ${z} ${z} ${z}"/>
          <circle class="ckw-star-dot" cx="960" cy="540" r="9" fill="#fffef8"/>
        </g>
      </svg>
    `;
    this.root.appendChild(this.starSvg);
    this._starGroup = this.starSvg.querySelector('.ckw-star-group');
    this._starHalo = this.starSvg.querySelector('.ckw-star-halo');
    this._rubyHalo = this.starSvg.querySelector('.ckw-ruby-halo');
    this._starDot = this.starSvg.querySelector('.ckw-star-dot');
    this._starEls = {
      h: this.starSvg.querySelector('.ckw-ray-h'),
      v: this.starSvg.querySelector('.ckw-ray-v'),
      h2: this.starSvg.querySelector('.ckw-ray-h2'),
      v2: this.starSvg.querySelector('.ckw-ray-v2'),
      hg: this.starSvg.querySelector('.ckw-ray-hg'),
      vg: this.starSvg.querySelector('.ckw-ray-vg'),
      d1: this.starSvg.querySelector('.ckw-ray-d1'),
      d2: this.starSvg.querySelector('.ckw-ray-d2'),
      s1: this.starSvg.querySelector('.ckw-ray-s1'),
      s2: this.starSvg.querySelector('.ckw-ray-s2'),
    };

    const bindBtn = (el, fn) => {
      const onDown = (e) => e.stopPropagation();
      const onClick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        fn();
      };
      el.addEventListener('pointerdown', onDown);
      el.addEventListener('click', onClick);
      this._domHandlers.push(() => {
        el.removeEventListener('pointerdown', onDown);
        el.removeEventListener('click', onClick);
      });
    };
    bindBtn(this.btnA, () => this.rotateGear('A'));
    bindBtn(this.btnB, () => this.rotateGear('B'));
    bindBtn(this.btnAuto, () => this.triggerSolve(true));

    if (this.ctx.overlay && !this.root.parentNode) this.ctx.overlay.appendChild(this.root);
    this._applyLangText();
  }

  _applyLangText() {
    const zh = this.lang === 'zh';
    setText(this.btnA, zh ? '旋转 A ↻' : 'Rotate A ↻');
    setText(this.btnB, zh ? '旋转 B ↻' : 'Rotate B ↻');
    setText(this.btnAuto, zh ? '自动穿越' : 'Auto Cross');
    if (this._subdialData && this.subdialMain && this.subdialSub) {
      setText(
        this.subdialMain,
        zh ? `${this._subdialData.nightPct}% 夜间 / ${this._subdialData.peakStr} 峰值` : `${this._subdialData.nightPct}% Night / ${this._subdialData.peakStr} Peak`,
      );
      setText(this.subdialSub, zh ? '24H 昼夜节律宝石表圈 · 01–06 炽红金 / 18–24 离子青紫' : '24H BEZEL GEMS · 01–06 CRIMSON / 18–24 CYAN-VIOLET');
    }
  }

  resize(w, h) {
    const cw = this.ctx.width || w || 1920;
    const ch = this.ctx.height || h || 1080;
    this.camera.aspect = cw / ch;
    this.camera.updateProjectionMatrix();
    if (this.fx) this.fx.setSize(cw, ch);
    const pr = this.ctx.renderer.getPixelRatio ? this.ctx.renderer.getPixelRatio() : 1;
    if (this.impactSparks) {
      for (const sp of this.impactSparks) sp.material.uniforms.uPixelRatio.value = pr;
    }
    if (this.dustMat) this.dustMat.uniforms.uPixelRatio.value = pr;
  }

  setLang(lang) {
    this.lang = lang === 'en' ? 'en' : 'zh';
    if (this.btnA) this._applyLangText();
    if (this._heroNumerals) {
      for (let i = 0; i < this._heroNumerals.length; i++) this._heroNumerals[i].setText(this._heroNumeralTextFor(i));
    }
    if (this.odoItems) this._updateOdometers(this._lastT, 0);
  }

  _formatForIndex(idx, val) {
    const { ctx } = this;
    if (idx === 0) {
      if (ctx.formatCalls) return ctx.formatCalls(Math.max(0, val), this.lang);
      // same rules as shared/typo.js formatCalls (standalone probe harness fallback)
      const v = Math.max(0, val);
      if (this.lang === 'en') {
        if (v < 1000) return String(Math.round(v));
        if (v < 1e6) return (v / 1000).toFixed(v >= 100000 ? 0 : 1) + 'K';
        return (v / 1e6).toFixed(2) + 'M';
      }
      if (v < 10000) return Math.round(v).toLocaleString('en-US');
      if (v < 1e6) return (v / 10000).toFixed(1).replace(/\.0$/, '') + '万';
      return Math.round(v / 10000) + '万';
    }
    if (idx === 1) return ctx.formatInt(Math.max(0, Math.round(val)));
    return ctx.formatToken(Math.max(0, val), this.lang);
  }

  _displayScaleForIndex(idx) {
    if (idx === 0) return this.lang === 'zh' ? 10000 : 1000;
    if (idx === 1) return 1;
    return this.lang === 'zh' ? 1e8 : 1e9;
  }

  _updateOdometers(t, dt) {
    const summary = this.ctx.data.summary || {};
    const targets = [summary.calls ?? 0];
    const windows = [
      { start: 3.15, rollDur: 0.95, inA: 3.05, inB: 3.38, outA: 9.62, outB: 10.12 },
    ];
    for (let i = 0; i < windows.length; i++) {
      const item = this.odoItems[i];
      if (!item) continue;
      const w = windows[i];
      const hw = this._heroNumWindows?.[i];
      // Crossfade away the flat HTML big odometer & dark bed whenever the 3D sculpted hero numeral is on screen
      const heroOn = hw ? smoothstep(hw.start - 0.08, hw.start + 0.25, t) * (1 - smoothstep(hw.end - 0.28, hw.end + 0.05, t)) : 0;
      const op = smoothstep(w.inA, w.inB, t) * (1 - smoothstep(w.outA, w.outB, t));
      if (op > 0.002 && item.odo === null) {
        item.odo = createOdometer({
          parent: item.holder, value: 0,
          format: (v) => this._formatForIndex(i, v),
          fontSize: item.fontSize, color: '#FFFFFF',
          glow: 'rgba(255,196,96,0.22)',
          textShadow: '0 4px 20px rgba(3,8,20,0.98), 0 2px 4px rgba(4,12,30,0.95), 0 0 2px #0A192F',
          ctx: this.ctx,
        });
        item.odo.setOpacity(1);
      }
      if (!item.odo) {
        item.stage.style.opacity = '0';
        item.stage.style.visibility = 'hidden';
        continue;
      }
      item.stage.style.opacity = op.toFixed(4);
      item.stage.style.visibility = op <= 0.001 ? 'hidden' : 'visible';
      // Keep the bilingual subtitle visible below the 3D sculpted numeral; hide duplicate flat digits & oval bed
      const flatAlpha = (1 - heroOn);
      item.holder.style.opacity = flatAlpha.toFixed(3);
      if (item.bed) item.bed.style.opacity = flatAlpha.toFixed(3);
      const labelShiftY = heroOn * 108;
      item.label.style.transform = `translate3d(0, ${labelShiftY.toFixed(1)}px, 0)`;
      const dy = (1 - op) * 18 + heroOn * 88;
      item.stage.style.transform = `translate(-50%, -50%) translate3d(0, ${dy.toFixed(1)}px, 0)`;

      if (op <= 0.001) {
        item.odo.update(targets[i], { dt: 0, emitSound: false, settle: false });
        this._fixOdoColumns(i, item.odo, targets[i], 1, null, true);
        continue;
      }

      const p = clamp((t - w.start) / w.rollDur, 0, 1);
      const val = targets[i] * easeOutOdometer(p);
      const settle = p >= 0.995;
      const soundDt = i === this._activeOdoIndex(t) && dt > 0 ? dt : 0;
      const str = item.odo.update(val, {
        dt: soundDt, emitSound: soundDt > 0 && op > 0.5, settle: settle && soundDt > 0,
      });
      this._fixOdoColumns(i, item.odo, val, p, str, settle);
    }
    if (this.subdialBadge) {
      const sdOp = smoothstep(4.25, 4.75, t) * (1 - smoothstep(10.1, 10.65, t));
      this.subdialBadge.style.opacity = sdOp.toFixed(3);
      this.subdialBadge.style.visibility = sdOp <= 0.004 ? 'hidden' : 'visible';
      this.subdialBadge.style.transform = `translateX(-50%) translate3d(0, ${((1 - sdOp) * 12).toFixed(1)}px, 0)`;
    }
  }

  _activeOdoIndex() {
    return 0;
  }

  _fixOdoColumns(idx, odo, val, p, strOut = null, settle = false) {
    const str = strOut ?? this._formatForIndex(idx, val);
    let unitScale = this._displayScaleForIndex(idx);
    const firstDot = str.indexOf('.');
    const parsedStrNum = parseFloat(str.replace(/,/g, ''));
    if (Number.isFinite(parsedStrNum) && parsedStrNum > 0.001) {
      const ratio = val / parsedStrNum;
      unitScale = Math.pow(10, Math.round(Math.log10(Math.max(1e-9, ratio))));
    }
    const beforeDotCount = (firstDot >= 0 ? str.slice(0, firstDot) : str).replace(/[^0-9]/g, '').length;
    const vDisp = Number.isFinite(parsedStrNum) ? (settle ? parsedStrNum : Math.max(val / unitScale, 0)) : 0;

    const kids = odo.el.children;
    let k = 0;
    let digitIndex = 0;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      while (k < kids.length && !kids[k].classList.contains('v2-odo-col') && kids[k].classList.contains('v2-odo-ch') === false) k++;
      const node = kids[k++];
      if (!node) break;
      if (ch >= '0' && ch <= '9') {
        const weight = Math.pow(10, beforeDotCount - 1 - digitIndex);
        digitIndex++;
        const strip = node.firstChild || node.firstElementChild;
        if (!strip || !strip.style) continue;
        const raw = vDisp / weight;
        const fl = Math.floor(raw + 1e-9);
        const frac = raw - fl;
        const win = 0.22;
        const tf = frac > 1 - win ? (frac - (1 - win)) / win : 0;
        const sm = tf * tf * (3 - 2 * tf);
        const rollPos = (((fl % 10) + sm) % 10 + 10) % 10;
        const targetDigit = Number(ch);
        const blend = settle ? 1 : smoothstep(0.94, 1.0, p);
        const pos = blend >= 0.999 ? targetDigit : lerpDigit10(rollPos, targetDigit, blend);
        strip.style.transform = `translate3d(0, ${(-(pos + 10) * 1.12).toFixed(4)}em, 0)`;
      } else {
        node.style.fontSize = (ch === '.' || ch === ',') ? '0.78em' : '0.6em';
        node.style.fontWeight = '800';
        node.style.paddingLeft = ch === '万' || ch === '亿' ? '0.04em' : '0.01em';
      }
    }
  }

  // -------------------------------------------------------------------------
  // Camera choreography (Hermite-smoothed keys, pure function of local t)
  // -------------------------------------------------------------------------
  _cameraKeys() {
    return [
      // 0.0-0.30 icy silver guilloche dial anchor (from ocean ice-brake!)
      { t: 0.0, pos: [0, 117.5, 6.9], look: [0, 1.72, 0], fov: 50 },
      { t: 0.25, pos: [0, 110.0, 6.8], look: [0, 1.72, 0], fov: 50 },
      // 0.30-1.65 damped flare descent through sapphire crystal (zero below-dial overshoot!)
      { t: 0.55, pos: [-0.8, 58.0, 6.9], look: [-0.6, 1.65, 0.0], fov: 49 },
      { t: 0.85, pos: [-2.4, 24.5, 6.8], look: [-2.4, 1.50, 0.6], fov: 46 },
      { t: 1.15, pos: [-3.8, 9.8, 6.4], look: [-4.2, 1.35, 1.2], fov: 44 },
      { t: 1.48, pos: [-4.2, 4.6, 5.6], look: [-4.4, 1.25, -0.8], fov: 43 },
      // 1.48-3.22 Geneva-stripe macro gears + giant wheel locks (B @1.95, C @2.45, T @2.95)
      { t: 1.95, pos: [-2.6, 3.35, 4.4], look: [-2.2, 1.05, -4.4], fov: 42 },
      { t: 2.45, pos: [-1.1, 3.15, 4.0], look: [0.9, 1.0, -4.8], fov: 42 },
      { t: 2.95, pos: [1.1, 3.10, 3.6], look: [4.6, 1.0, -4.2], fov: 42 },
      // 3.22-5.25 smooth rise to hero stage for 3D calls drop-hit shatter pulse (4.25–5.25s)!
      { t: 3.75, pos: [1.2, 9.8, 12.6], look: [0, 1.0, -0.6], fov: 43 },
      { t: 4.55, pos: [0.2, 15.2, 17.8], look: [0, 1.1, 0.0], fov: 44 },
      { t: 5.25, pos: [0.0, 21.8, 22.8], look: [0, 1.4, 0.4], fov: 45 },
      // 5.25-9.55 WIDE HERO BEZEL STAGE — ALL 60 faceted gems (full 360°!) + 3D calls + enlarged night badge in ONE frame!
      { t: 6.4, pos: [0.0, 29.8, 23.2], look: [0, 1.8, 0.6], fov: 46 },
      { t: 8.25, pos: [0.0, 31.8, 22.4], look: [0, 1.8, 0.5], fov: 46 },
      { t: 9.4, pos: [0.0, 27.6, 19.2], look: [0, 2.1, 0.4], fov: 45 },
      // 9.55-12.13 escapement release & steep pull-up into ruby starburst leap -> AGI!
      { t: 10.1, pos: [1.2, 22.0, 15.6], look: [0, 2.2, 0.2], fov: 46 },
      { t: 10.85, pos: [0, 44.5, 14.8], look: [0, 2.36, 0], fov: 46 },
      { t: 12.13, pos: [0, 47.55, 14.35], look: [0, 2.36, 0], fov: 46 },
    ];
  }

  _interactiveAnglesAt(t) {
    const pa = clamp((t - this._animT0A) / 0.28, 0, 1);
    const pb = clamp((t - this._animT0B) / 0.28, 0, 1);
    return [lerp(this._fromA, this._stepRotA, easeOutExpo(pa)), lerp(this._fromB, this._stepRotB, easeOutExpo(pb))];
  }

  rotateGear(side) {
    if (!this._puzzleActive || this._puzzleSolved || this._solving || this._solvedNotified) return false;
    if (this._mode !== 'interactive') return false;
    const t = this._lastT;
    const [curA, curB] = this._interactiveAnglesAt(t);
    const step = Math.PI / 4;
    if (side === 'A') {
      this._fromA = curA;
      this._stepRotA -= step;
      this._animT0A = t;
      this.ctx.playSfx?.('tick');
    } else {
      this._fromB = curB;
      this._stepRotB -= step;
      this._animT0B = t;
      this.ctx.playSfx?.('tick');
    }
    if (Math.abs(wrapPi(this._stepRotA)) <= 12 * DEG && Math.abs(wrapPi(this._stepRotB)) <= 12 * DEG) {
      this.triggerSolve(false);
    }
    return true;
  }

  onPointerDown(x, y, nx, ny) {
    if (!this._puzzleActive || this._puzzleSolved || this._solving || this._solvedNotified || this._mode !== 'interactive') {
      return false;
    }
    this.pointerNDC.set(nx, ny);
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this._phasePickMeshes, false);
    if (hits.length > 0) {
      const side = hits[0].object.userData.gearSide;
      if (side === 'A' || side === 'B') return this.rotateGear(side);
    }
    const pA = this.ctx.project(this.phaseGearA.position, this.camera);
    const pB = this.ctx.project(this.phaseGearB.position, this.camera);
    const dA = Math.hypot(x - pA.x, y - pA.y);
    const dB = Math.hypot(x - pB.x, y - pB.y);
    if (dA < 135 && dA <= dB) return this.rotateGear('A');
    if (dB < 135) return this.rotateGear('B');
    return false;
  }

  onKeyDown(key) {
    if (!this._puzzleActive || this._puzzleSolved || this._mode !== 'interactive') return false;
    if (key === 'a' || key === 'A' || key === 'ArrowRight' || key === '1') return this.rotateGear('A');
    if (key === 'b' || key === 'B' || key === 'ArrowLeft' || key === '2') return this.rotateGear('B');
    return false;
  }

  triggerSolve(fromAuto = false) {
    void fromAuto;
    if (this._solving || this._solvedNotified) return;
    this._solving = true;
    this._solveStartT = this._lastT;
    const [curA, curB] = this._interactiveAnglesAt(this._lastT);
    this._solveFromA = this._mode === 'cinema' ? OFFSET_A : curA;
    this._solveFromB = this._mode === 'cinema' ? OFFSET_B : curB;
    const snap = (a) => Math.round(a / TAU) * TAU;
    this._solveToA = snap(this._solveFromA);
    this._solveToB = snap(this._solveFromB);

    if (!this._lockSfxPlayed) {
      this._lockSfxPlayed = true;
      if (this._mode !== 'cinema') this.ctx.playSfx?.('gear_lock');
    }
    if (this._mode !== 'cinema' && !this._solvedNotified) {
      this._solvedNotified = true;
      this.ctx.onPuzzleSolved?.();
    }
  }

  _solveCurve(t, state) {
    const solveAt = this.constructor.solveAt;
    const isCinema = (state?.mode || this._mode) === 'cinema';
    if (isCinema) {
      const uAlign = smootherstep(solveAt - 1.4, solveAt, t);
      const preSpin = t < this.constructor.puzzleStart ? (this.constructor.puzzleStart - t) * 0.25 : 0;
      const a = t < solveAt - 1.4 ? OFFSET_A + preSpin : lerp(OFFSET_A, 0, uAlign);
      const b = t < solveAt - 1.4 ? OFFSET_B - preSpin * 0.8 : lerp(OFFSET_B, 0, uAlign);
      const portalP = smoothstep(solveAt - 0.05, solveAt + 0.8, t);
      return { a, b, portalP, solvedVisual: t >= solveAt - 0.02 };
    }
    if (this._solving || this._puzzleSolved || state?.puzzle?.solved) {
      const st = this._solving ? this._solveStartT : t - 1;
      const e = easeInOutCubic(clamp((t - st) / 0.75, 0, 1));
      const a = lerp(this._solveFromA, this._solveToA, e);
      const b = lerp(this._solveFromB, this._solveToB, e);
      const portalP = smoothstep(0.1, 0.8, t - st);
      return { a, b, portalP, solvedVisual: true };
    }
    let a = OFFSET_A, b = OFFSET_B;
    if (t < this.constructor.puzzleStart) {
      const pre = (this.constructor.puzzleStart - t) * 0.25;
      a = OFFSET_A + pre;
      b = OFFSET_B - pre * 0.8;
    } else {
      [a, b] = this._interactiveAnglesAt(t);
    }
    return { a, b, portalP: 0, solvedVisual: false };
  }

  update(t, dt, state = {}) {
    const prevT = this._prevT;
    this._prevT = t;
    this._lastT = t;
    this._mode = state.mode || 'cinema';
    const puzzle = state.puzzle || {};
    const isCinema = this._mode === 'cinema';
    this._puzzleActive = !isCinema && !!puzzle.active && !this._solving && !puzzle.solved;
    this._puzzleSolved = !!puzzle.solved || (isCinema && t >= this.constructor.solveAt);
    this._hint = isCinema ? 0 : clamp(puzzle.hint || 0, 0, 1);

    const modeChanged = this._prevUpdateMode !== undefined && this._prevUpdateMode !== this._mode;
    this._prevUpdateMode = this._mode;
    if (!isCinema && ((modeChanged && t < this.constructor.solveAt) || t < this.constructor.puzzleStart - 0.05)) {
      this._solving = false;
      this._solvedNotified = false;
      this._lockSfxPlayed = false;
      this._stepRotA = OFFSET_A;
      this._stepRotB = OFFSET_B;
      this._fromA = OFFSET_A;
      this._fromB = OFFSET_B;
      this._animT0A = -10;
      this._animT0B = -10;
    }

    const drive = driveTime(t);
    const solvedBoost = smoothstep(10.0, 10.55, t);

    // ---- 60 bezel gems clockwise illumination (mapped to real 00:00–24:00 hourly curve) ----
    if (this._bezelGems && this._gemMeta) {
      // Starts sweeping at t=4.0s, completes full 60-gem ring by t=7.35s (100% lit at local 8.25s / global 75.5s!)
      const sweepProg = clamp((t - 4.0) / 3.35, 0, 1);
      const breath = 0.90 + 0.14 * Math.sin(t * 3.4);
      const dimOut = 1 - smoothstep(10.75, 11.75, t) * 0.65;
      for (let i = 0; i < 60; i++) {
        const meta = this._gemMeta[i];
        const threshold = i / 60;
        const lit = smoothstep(threshold - 0.03, threshold + 0.05, sweepProg);
        const shimmer = 0.92 + 0.12 * Math.sin(t * 4.2 + i * 0.62);
        this._gemCurCol.copy(this._gemDimCol).lerp(meta.targetCol, lit).multiplyScalar(lit > 0.02 ? shimmer * breath * dimOut : 0.72);
        this._bezelGems.setColorAt(i, this._gemCurCol);
      }
      if (this._bezelGems.instanceColor) this._bezelGems.instanceColor.needsUpdate = true;

      if (this._peakGemSprite) {
        const pkLit = smoothstep((this._peakHourGem / 24) - 0.05, (this._peakHourGem / 24) + 0.05, sweepProg);
        const pkPulse = 0.85 + 0.25 * Math.sin(t * 5.2);
        const pkOp = pkLit * dimOut * (0.78 + 0.22 * pkPulse);
        this._peakGemSprite.material.opacity = pkOp;
        this._peakGemSprite.scale.setScalar((3.4 + 1.15 * pkPulse) * (0.55 + 0.45 * pkLit));
        this._peakGemLight.intensity = 4.2 * pkOp;
      }
    }

    // ---- camera ----
    if (!this._camKeysCache) this._camKeysCache = this._cameraKeys();
    const fov = sampleCameraTrack(this._camKeysCache, t, this._camPos, this._camLook);
    if (Math.abs(this.camera.fov - fov) > 0.001) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    const settle = smoothstep(3.4, 5.2, t) * (1 - smoothstep(8.2, 9.4, t));
    this._camPos.x += Math.sin(t * 0.55) * 0.14 * settle;
    this._camPos.y += Math.cos(t * 0.47) * 0.09 * settle;
    // Hard damped floor cushion above sapphire/dial plane: NEVER plunge below the watch!
    const FLOOR_Y = 2.65;
    if (this._camPos.y < FLOOR_Y + 0.65) {
      const below = (FLOOR_Y + 0.65) - this._camPos.y;
      this._camPos.y = (FLOOR_Y + 0.65) - 0.65 * Math.tanh(below / 0.65);
    }
    this.camera.position.copy(this._camPos);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this._camLook);

    // controlled landing micro-shake + 0.14x slow-motion time ramp on giant wheel locks (1.95 / 2.45 / 2.95)
    let shake = 0;
    let lockSlow = 1.0;
    for (const landT of [1.95, 2.45, 2.95]) {
      const age = t - landT;
      if (age >= -0.04 && age < 0.52) {
        const u = clamp((age + 0.04) / 0.56, 0, 1);
        lockSlow = Math.min(lockSlow, heroSpeedRamp(u, { dipAt: 0.24, dipWidth: 0.30, minSpeed: 0.14 }));
      }
      if (age >= 0 && age < 0.36) shake += 0.036 * Math.exp(-age * 11) * Math.sin(age * 74);
    }
    if (shake !== 0) {
      const right = this._vA.setFromMatrixColumn(this.camera.matrixWorld, 0);
      this.camera.position.addScaledVector(right, shake);
      this.camera.position.y += shake * 0.55;
      this.camera.lookAt(this._camLook);
    }
    this.camera.updateMatrixWorld(true);
    const camY = this.camera.position.y;
    void lockSlow;

    // ---- lights tracking the look target ----
    this.spotA.position.set(this._camLook.x + 1.8, this._camLook.y + 3.4, this._camLook.z + 1.2);
    this.spotB.position.set(this._camLook.x - 2.4, this._camLook.y + 3.0, this._camLook.z - 1.0);
    this.spotC.position.set(this._camLook.x + 0.4, this._camLook.y + 2.4, this._camLook.z + 2.4);
    const implodeGlow = smoothstep(8.95, 9.85, t) * (1 - smoothstep(10.05, 10.55, t));
    const finalSurge = smoothstep(10.65, 11.45, t);
    this.solveLight.position.set(0, 3.8, 3.1);
    this.solveLight.intensity = (this.phaseGearA.visible ? 1.3 + 2.6 * solvedBoost + 0.6 * Math.sin(t * 4) * (1 - solvedBoost) : 0) + 3.4 * implodeGlow;
    this.finaleLight.intensity = 7.5 * finalSurge + 3.2 * implodeGlow;

    // ---- backdrop ----
    this.starfield.rotation.y = t * 0.005;
    if (this.starfield.material?.uniforms?.uTime) this.starfield.material.uniforms.uTime.value = t;
    if (this.timeBackdropGroup) {
      const bdFade = 1 - smoothstep(10.65, 11.75, t) * 0.88;
      if (this.astrolabeMesh) this.astrolabeMesh.rotation.z = t * 0.022;
      if (this.phantomGearMesh) this.phantomGearMesh.rotation.z = -t * 0.036;
      if (this.dashedArcMesh) this.dashedArcMesh.rotation.z = t * 0.058;
      for (const bm of this._backdropMats || []) {
        bm.mat.opacity = bm.baseOp * bdFade;
      }
      this.timeBackdropGroup.visible = bdFade > 0.02;
    }
    if (this.dust) {
      this.dust.visible = camY < 34;
      this.dustMat.uniforms.uTime.value = t;
    }
    if (this.poolSprite) {
      this.poolSprite.visible = camY > 40;
      this.poolSprite.material.opacity = 0.17 * (1 - smoothstep(10.9, 11.95, t) * 0.75);
    }

    // ---- train rotation & giant drops ----
    for (let i = 0; i < this.gears.length; i++) {
      const g = this.gears[i];
      g.holder.rotation.y = g.phase + drive * g.ratio;
      if (g.dropAt !== null) {
        const landT = g.dropAt;
        const fallDur = 0.72;
        const startT = landT - fallDur;
        const startH = g.y + 9.2;
        let y = g.y;
        if (t < startT) {
          y = startH + (startT - t) * 6;
          g.holder.visible = t > startT - 1.2;
        } else if (t < landT) {
          g.holder.visible = true;
          const u = clamp((t - startT) / fallDur, 0, 1);
          y = lerp(startH, g.y, smootherstep(0, 1, u));
        } else {
          g.holder.visible = true;
          const age = t - landT;
          const bounce = age < 0.34 ? Math.exp(-age * 15) * Math.abs(Math.sin(age * 46)) * 0.055 : 0;
          y = g.y + bounce;
        }
        g.holder.position.y = y;

        const age = t - landT;
        const ring = this.impactRings[i];
        const sparks = this.impactSparks[i];
        // 0.14x speed-ramp dilation so gold filings linger heroically in slow motion
        if (age >= 0 && age < 1.25) {
          const rp = age / 1.25;
          const rampAge = age * (0.14 + 0.86 * smoothstep(0.0, 0.78, rp));
          ring.visible = true;
          ring.scale.setScalar(g.rTip * (0.96 + rp * 1.45));
          ring.material.opacity = Math.pow(Math.max(0, 1 - rp), 1.65) * 0.76;
          sparks.visible = true;
          sparks.material.uniforms.uAge.value = rampAge;
        } else {
          ring.visible = false;
          sparks.visible = false;
        }
        if (dt > 0 && prevT < landT && t >= landT && t - prevT < 0.3 && !this._impactSfxPlayed[i]) {
          this._impactSfxPlayed[i] = true;
          this.ctx.playSfx?.('gear_lock', 0.85);
        }
        if (t < landT - 0.2) this._impactSfxPlayed[i] = false;
      } else {
        g.holder.visible = true;
      }
    }
    // crown wheel meshing with the great ratchet
    if (this.crownHolder) {
      const cw = TRAIN.map.crownW;
      this.crownHolder.rotation.y = cw.phase + drive * cw.ratio;
    }

    // ---- tourbillon, escapement & balance (2.5 Hz) ----
    const beat = t * 5.0;
    const osc = Math.sin(beat * Math.PI);
    const stepIdx = Math.floor(beat);
    const frac = beat - stepIdx;
    const snapStep = smoothstep(0, 0.3, frac);
    this.cageGroup.rotation.y = TRAIN.map.cPin.phase + drive * TRAIN.map.cPin.ratio;
    this.balanceSpin.rotation.y = osc * 1.02;
    const breathAmp = 1 + 0.85 * solvedBoost;
    const sp = 1 + osc * 0.075 * breathAmp;
    this.hairspring.scale.set(sp, 1, sp);
    this.hairspring.rotation.y = osc * 0.2;
    this.cageUpper.rotation.y = osc * 0.035;
    this.escapeSpin.rotation.y = -(stepIdx + snapStep) * TAU / (2 * 18);
    this.forkRock.rotation.y = 0.115 * Math.tanh(osc * 3.4);

    // ---- hands ----
    this.hourHand.rotation.y = -drive * 0.021;
    this.minuteHand.rotation.y = -drive * 0.115;
    this.secondHand.rotation.y = -drive * 0.42;
    const hAlpha = clamp((1 - smoothstep(0.45, 0.68, t)) + smoothstep(3.95, 4.30, t), 0, 1);
    this.handsGroup.visible = hAlpha > 0.012;
    this.postGroup.visible = hAlpha > 0.012;
    this.matBlueHand.opacity = hAlpha;
    this.matPostSteel.opacity = hAlpha;
    this.matChaton.opacity = hAlpha;
    this.matHeroRuby.opacity = hAlpha;

    // ---- power reserve (winds up 5.0-8.2, surges after solve) ----
    const charge = clamp(0.06 + 0.62 * smoothstep(5.0, 8.2, t) + 0.32 * smoothstep(9.6, 10.6, t), 0, 1);
    const prA = lerp(-46, 46, charge) * DEG;
    this.prHand.rotation.y = Math.atan2(-Math.cos(prA), -Math.sin(prA));

    // ---- moon phase ----
    this.moonDisc.rotation.set(-Math.PI / 2, 0, t * 0.045 + 0.6);

    // ---- phase puzzle rotors (rise during interactive window; stay subtle during 60-gem cinema showcase) ----
    const sol = this._solveCurve(t, state);
    const deploy = isCinema ? 0 : easeOutExpo(clamp((t - 7.3) / 0.85, 0, 1));
    const retract = isCinema ? 1 : (this._solving || this._puzzleSolved ? smoothstep(0.2, 1.0, t - (this._solveStartT || t)) : 0);
    const showPhase = deploy > 0.005 && retract < 0.995;
    this.phaseGearA.visible = showPhase;
    this.phaseGearB.visible = showPhase;

    const scaleP = Math.max(0.001, deploy * (1 - 0.8 * retract)) * PHASE_SCALE;
    this.phaseGearA.scale.setScalar(scaleP);
    this.phaseGearB.scale.setScalar(scaleP);
    this.phaseGearA.position.set(PHASE_A_POS.x - retract * 4.2, PHASE_A_POS.y + (deploy - 1) * 2.2, PHASE_A_POS.z);
    this.phaseGearB.position.set(PHASE_B_POS.x + retract * 4.2, PHASE_B_POS.y + (deploy - 1) * 2.2, PHASE_B_POS.z);
    this.phaseGearA.userData.spin.rotation.y = sol.a;
    this.phaseGearB.userData.spin.rotation.y = sol.b;

    // Update telescoping steel arbors underneath both phase gears (zero floating!)
    const syncArbor = (arb, gearPos) => {
      if (!arb) return;
      arb.grp.visible = showPhase && retract < 0.9;
      if (!arb.grp.visible) return;
      const h = Math.max(0.05, gearPos.y);
      arb.grp.position.set(gearPos.x, 0, gearPos.z);
      arb.shaft.scale.set(1, h, 1);
      arb.shaft.position.y = h * 0.5;
      arb.collar.position.y = Math.max(0.09, h - 0.12);
    };
    syncArbor(this.phaseArborA, this.phaseGearA.position);
    syncArbor(this.phaseArborB, this.phaseGearB.position);

    const alignedA = Math.abs(wrapPi(sol.a)) < 12 * DEG;
    const alignedB = Math.abs(wrapPi(sol.b)) < 12 * DEG;
    const breathe = 0.93 + 0.07 * Math.sin(t * 5);
    this.phaseGearA.userData.notchMat.color.setHex(alignedA ? 0xffe89a : 0xffb018).multiplyScalar((alignedA ? 2.0 : 1.65) * breathe);
    this.phaseGearB.userData.notchMat.color.setHex(alignedB ? 0xd8ffff : 0x18e8ff).multiplyScalar((alignedB ? 2.0 : 1.65) * breathe);

    const retVis = this._mode !== 'interactive' ? 0 : smoothstep(7.3, 8.0, t) * (1 - retract);
    this.gateGroup.visible = this._mode === 'interactive' && retVis > 0.01;
    this.reticleA.position.set(this.phaseGearA.position.x, this.phaseGearA.position.y + 0.2, this.phaseGearA.position.z);
    this.reticleB.position.set(this.phaseGearB.position.x, this.phaseGearB.position.y + 0.2, this.phaseGearB.position.z);
    this.reticleA.scale.setScalar(scaleP);
    this.reticleB.scale.setScalar(scaleP);
    this.gateMat.opacity = (0.72 + 0.2 * Math.sin(t * 4)) * retVis;

    const hintPulse = this._hint > 0 ? (0.5 + 0.5 * Math.sin(t * 6.5)) * this._hint : 0;
    this.hintRingA.visible = hintPulse > 0.01 && !alignedA && showPhase;
    this.hintRingB.visible = hintPulse > 0.01 && !alignedB && showPhase;
    this.hintRingA.position.set(this.phaseGearA.position.x, this.phaseGearA.position.y + 0.4, this.phaseGearA.position.z);
    this.hintRingB.position.set(this.phaseGearB.position.x, this.phaseGearB.position.y + 0.4, this.phaseGearB.position.z);
    this.hintRingA.scale.setScalar((1 + hintPulse * 0.06) * scaleP);
    this.hintRingB.scale.setScalar((1 + hintPulse * 0.06) * scaleP);
    this.hintRingA.material.opacity = hintPulse * 0.85;
    this.hintRingB.material.opacity = hintPulse * 0.85;

    // ---- pelican on brass mechanical quantum-glider skimming between the giant wheels ----
    this._pelicanWorldAt(t, this._pelPos);
    this._pelicanWorldAt(t + 0.05, this._pelNext);
    const pDir = this._pelDir.copy(this._pelNext).sub(this._pelPos);
    if (pDir.lengthSq() < 1e-6) pDir.set(0, 0, -1);
    pDir.normalize();
    this.rig.group.position.copy(this._pelPos);
    const upY = this._vC.set(0, 1, 0);
    const zAxis = new THREE.Vector3().crossVectors(pDir, upY).normalize();
    const yAxis = new THREE.Vector3().crossVectors(zAxis, pDir).normalize();
    const basis = new THREE.Matrix4().makeBasis(pDir, yAxis, zAxis);
    this.rig.group.quaternion.setFromRotationMatrix(basis);
    this.rig.group.visible = t >= 0.40 && t < 11.45;
    const pelScale = 1.0 - smoothstep(10.65, 11.40, t) * 0.45;
    this.rig.group.scale.setScalar(pelScale);
    this.rig.update(t, {
      vehicle: 'quantum-glider',
      feetOff: 1,
      speed: 1.65,
      travel: t * 5.2,
      wingSpread: clamp(0.96 + 0.08 * Math.sin(t * 1.9), 0.9, 1.1),
      wingFlap: 0.12 + 0.08 * Math.sin(t * 2.6) + 0.10 * smoothstep(8.6, 11.4, t),
      bank: -0.26 * (1 - 0.55 * smoothstep(8.6, 11.4, t)) + 0.06 * Math.sin(t * 1.25),
      pitch: 0.04 + 0.24 * smoothstep(8.6, 11.2, t),
      headlight: 0.85,
    });
    // rack rail sinks flush cleanly before 3D numerals dominate
    if (this.railGroup) {
      this.railGroup.position.y = -0.56 * smoothstep(4.2, 5.0, t);
      this.railGroup.visible = t < 5.1;
    }

    // ---- deterministic concentric halo shockwaves behind pelican glider ----
    if (this.pelicanRings) {
      for (let i = 0; i < this.pelicanRings.length; i++) {
        const ring = this.pelicanRings[i];
        const age = t - ring.tEmit;
        if (age >= 0 && age < ring.life) {
          const u = age / ring.life;
          const ease = 1 - Math.pow(1 - u, 2.2);
          const sc = lerp(0.28, 1.95, ease);
          ring.mesh.visible = true;
          ring.mesh.scale.setScalar(sc);
          ring.mat.uniforms.uAge.value = age;
          ring.mat.uniforms.uTime.value = t;
        } else {
          ring.mesh.visible = false;
        }
      }
    }

    // ---- 3D hero numerals, odometers / puzzle DOM ----
    this._updateHeroNumerals(t);
    this._updateOdometers(t, dt);
    this._updatePuzzleDOM(t, sol, alignedA, alignedB, puzzle);

    // ---- ruby core ignition (brief flash on calls implode + MC4 finale 10.7-12.13s into AGI) ----
    const starIn = smoothstep(10.82, 11.28, t);
    const starE = easeOutExpo(clamp((t - 10.82) / 0.65, 0, 1));
    const reach = lerp(26, 430, starE);
    const starStrength = starIn * (0.85 + 0.3 * smoothstep(11.35, 12.13, t));
    const flareMix = Math.max(starStrength, implodeGlow * 0.78);
    this.flareMesh.visible = flareMix > 0.004;
    if (this.flareMesh.visible) {
      if (starStrength >= implodeGlow * 0.78) {
        this.flareMesh.position.copy(RUBY_CENTER);
        this.flareMesh.scale.setScalar(lerp(0.22, 0.62, easeOutExpo(clamp((t - 10.80) / 0.70, 0, 1))));
      } else {
        // Place fiery ruby ignition directly behind the imploding center of calls numeral
        const fwdCam = this._vD.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
        this.flareMesh.position.copy(this.camera.position).addScaledVector(fwdCam, 12.2);
        this.flareMesh.scale.setScalar(lerp(0.14, 0.44, implodeGlow));
      }
      this.flareMesh.quaternion.copy(this.camera.quaternion);
      this.flareMat.uniforms.uStrength.value = flareMix;
    }
    this.matHeroRuby.emissiveIntensity = 0.55 + 3.4 * finalSurge + 2.2 * implodeGlow;
    if (this.finaleDim) this.finaleDim.style.opacity = (smoothstep(10.80, 11.60, t) * 0.97).toFixed(3);
    if (this.fx?.bloomPass) {
      this.fx.bloomPass.threshold = 0.98;
      this.fx.bloomPass.strength = 0.205 + 0.055 * implodeGlow + 0.082 * smoothstep(10.7, 11.65, t);
    }
    if (this._starGroup) {
      const p = this.ctx.project(RUBY_CENTER, this.camera);
      this._starSvgSetPos(p.x, p.y, starIn, reach);
    }
  }

  _starSvgSetPos(cx, cy, alpha, reach) {
    this.starSvg.style.opacity = alpha.toFixed(4);
    if (alpha <= 0.001) return;
    const E = this._starEls;
    const fx = (v) => v.toFixed(1);
    const ray = (el, x0, y0, r, w) => {
      if (el) el.setAttribute('points', `${fx(x0 - r)},${fx(y0)} ${fx(x0)},${fx(y0 - w)} ${fx(x0 + r)},${fx(y0)} ${fx(x0)},${fx(y0 + w)}`);
    };
    const rayV = (el, x0, y0, r, w) => {
      if (el) el.setAttribute('points', `${fx(x0)},${fx(y0 - r)} ${fx(x0 + w)},${fx(y0)} ${fx(x0)},${fx(y0 + r)} ${fx(x0 - w)},${fx(y0)}`);
    };
    // N/E/S/W main rays: needle-thin spindle, widest at the ruby, sharp ±430px tips
    ray(E.h, cx, cy, reach, 5.2);
    rayV(E.v, cx, cy, reach, 5.2);
    // soft golden under-glow along the main axes
    ray(E.hg, cx, cy, reach, 17);
    rayV(E.vg, cx, cy, reach, 17);
    // long thin secondary rays
    ray(E.h2, cx, cy, reach * 0.94, 1.9);
    rayV(E.v2, cx, cy, reach * 0.94, 1.9);
    // 45deg shorter, thinner rays + 22.5deg diffraction spikes (rotated groups around 960,540)
    ray(E.d1, 960, 540, reach * 0.34, 2.3);
    rayV(E.d2, 960, 540, reach * 0.34, 2.3);
    ray(E.s1, 960, 540, reach * 0.6, 1.7);
    rayV(E.s2, 960, 540, reach * 0.6, 1.7);
    const k = Math.min(1, reach / 430);
    if (this._starHalo) this._starHalo.setAttribute('r', lerp(36, 138, k).toFixed(1));
    if (this._rubyHalo) {
      this._rubyHalo.setAttribute('cx', fx(cx));
      this._rubyHalo.setAttribute('cy', fx(cy));
      this._rubyHalo.setAttribute('r', lerp(20, 58, Math.min(1, k * 1.6)).toFixed(1));
    }
    if (this._starDot) {
      this._starDot.setAttribute('cx', fx(cx));
      this._starDot.setAttribute('cy', fx(cy));
      this._starDot.setAttribute('r', lerp(6, 14, k).toFixed(1));
    }
  }

  _projectLabel(el, worldVec, alpha) {
    const p = this.ctx.project(worldVec, this.camera);
    if (alpha <= 0.004 || !p.visible || p.behind) {
      el.style.opacity = '0';
      return;
    }
    el.style.opacity = alpha.toFixed(3);
    el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
  }

  _updatePuzzleDOM(t, sol, alignedA, alignedB, puzzle) {
    if (this._mode !== 'interactive') {
      this.banner.style.display = 'none';
      this.banner.style.opacity = '0';
      this.banner.style.pointerEvents = 'none';
      this.badgeA.style.display = 'none';
      this.badgeA.style.opacity = '0';
      this.badgeB.style.display = 'none';
      this.badgeB.style.opacity = '0';
      this.puzzleCaption.style.display = 'none';
      this.puzzleCaption.style.opacity = '0';
      return;
    }

    const showBanner = !!(this._puzzleActive && !puzzle.solved && !this._solving) && t >= 7.6;
    this.banner.style.display = showBanner ? 'flex' : 'none';
    this.banner.style.opacity = showBanner ? '1' : '0';
    this.badgeA.style.display = 'block';
    this.badgeB.style.display = 'block';
    this.puzzleCaption.style.display = 'block';
    if (showBanner) {
      this.btnA.classList.toggle('is-aligned', alignedA);
      this.btnB.classList.toggle('is-aligned', alignedB);
      const hintOn = this._hint > 0.05;
      this.banner.style.borderColor = hintOn ? `rgba(255,214,120,${(0.72 + 0.25 * Math.sin(t * 6)).toFixed(2)})` : 'rgba(255,204,112,0.44)';
    }

    const chipAlpha = smoothstep(7.3, 8.0, t) * (1 - smoothstep(0.05, 0.4, sol.portalP));
    this._projectLabel(
      this.badgeA,
      this._vA.set(this.phaseGearA.position.x - R_TIP_A - 0.72, this.phaseGearA.position.y + 0.1, this.phaseGearA.position.z),
      chipAlpha,
    );
    this._projectLabel(
      this.badgeB,
      this._vB.set(this.phaseGearB.position.x + R_TIP_B + 0.72, this.phaseGearB.position.y + 0.1, this.phaseGearB.position.z),
      chipAlpha,
    );
    this.puzzleCaption.style.opacity = (smoothstep(7.4, 8.0, t) * (1 - smoothstep(9.7, 10.3, t)) * 0.92).toFixed(3);
  }

  render(t, dt) {
    this.ctx.renderer.toneMappingExposure = 0.82;
    this.fx.render(dt);
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    for (const off of this._domHandlers) {
      try { off(); } catch (_) {}
    }
    this._domHandlers = [];
    try { this.rig?.dispose(); } catch (_) {}
    for (const h of this._heroNumerals || []) {
      try { h.dispose(); } catch (_) {}
    }
    for (const o of this.odoItems || []) {
      try { o.odo?.dispose(); } catch (_) {}
    }
    const geos = new Set(this._geos);
    const mats = new Set(this._mats);
    this.scene.traverse((obj) => {
      if (obj.geometry) geos.add(obj.geometry);
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => mats.add(m));
        else mats.add(obj.material);
      }
    });
    geos.forEach((g) => g?.dispose?.());
    mats.forEach((m) => m?.dispose?.());
    this._textures.forEach((t) => t?.dispose?.());
    this.fx?.dispose?.();
    this._styleEl?.remove();
    this.root?.remove();
  }
}

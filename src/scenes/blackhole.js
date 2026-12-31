import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mulberry32, clamp, lerp, smoothstep, smootherstep } from '../shared/visual-kit.js';
import { createPelicanRig } from '../shared/pelican.js';
import { biStackHTML } from '../shared/typo.js';
import { createHeroNumeral, createBrandWordmark3D } from '../shared/hero-numerals.js';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const FOCAL_PX = 2400.0;
const B_CRIT = 2.598076211; // 3*sqrt(3)/2 in Schwarzschild radii

function setText(el, value) {
  if (!el) return;
  const s = String(value);
  if (el.__lastText !== s) {
    el.textContent = s;
    el.__lastText = s;
  }
}

function hexToRgbVec(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

// Linear-space conversion for shader colors authored in sRGB hex.
function srgbToLinearVec3(hex) {
  const rgb = hexToRgbVec(hex).map((c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return new THREE.Vector3(rgb[0], rgb[1], rgb[2]);
}

// Monotone cubic (PCHIP) keyframe track: C1 smooth, no overshoot, holds stay flat.
function track(t, keys, logMode = false) {
  const n = keys.length;
  if (n === 0) return 0;
  if (t <= keys[0][0]) return logMode ? Math.exp(keys[0][1]) : keys[0][1];
  if (t >= keys[n - 1][0]) return logMode ? Math.exp(keys[n - 1][1]) : keys[n - 1][1];
  let i = 1;
  while (i < n - 1 && t > keys[i][0]) i++;
  const t0 = keys[i - 1][0], p0 = keys[i - 1][1];
  const t1 = keys[i][0], p1 = keys[i][1];
  const h = t1 - t0;
  const tangent = (k) => {
    if (k <= 0 || k >= n - 1) return 0;
    const hl = keys[k][0] - keys[k - 1][0];
    const hr = keys[k + 1][0] - keys[k][0];
    const sl = (keys[k][1] - keys[k - 1][1]) / hl;
    const sr = (keys[k + 1][1] - keys[k][1]) / hr;
    if (sl * sr <= 0) return 0;
    const w1 = 2 * hr + hl;
    const w2 = hr + 2 * hl;
    return (w1 + w2) / (w1 / sl + w2 / sr);
  };
  const m0 = tangent(i - 1);
  const m1 = tangent(i);
  const u = (t - t0) / h;
  const u2 = u * u;
  const u3 = u2 * u;
  const v = (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * h * m0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * h * m1;
  return logMode ? Math.exp(v) : v;
}

const logKeys = (arr) => arr.map(([a, b]) => [a, Math.log(b)]);

// ---------------------------------------------------------------------------
// V6 camera / composition tracks (duration = 13.10s, pure functions of local t)
// ---------------------------------------------------------------------------
// 0.0-1.3s: MC0 arrival photon ring -> 0.75s BIG DROP / 1.28s transient #1 pullback
// 1.3-8.64s: Aurora plasma spectral halos + 3D wordmarks for the top-3 model families (from data)
//            hitting transients 1.28 / 2.95 / 5.18 / 7.41s (all 3 framed cleanly @ 7.55s!)
// 8.64-13.10s: Binary-star transition + horizon melts into pixel-exact MC1 twin pair
const T_SHADOW = [
  [0.0, 250], [0.42, 250], [0.75, 195], [1.28, 134], [2.10, 88], [2.95, 74],
  [4.30, 68], [5.18, 66], [7.41, 70], [8.55, 76], [9.45, 86], [10.05, 58],
  [10.55, 24], [11.05, 9.5], [11.55, 4.2], [12.10, 2.6], [13.10, 2.0],
];
const T_FOCAL = [
  [0.0, 2400], [0.45, 2400], [1.80, 3400], [3.20, 2900], [6.40, 2650],
  [9.20, 2550], [10.25, 1780], [10.85, 1460], [11.65, 2180], [13.10, 2500],
];
const T_ELEV = [
  [0.0, 9.0], [0.45, 9.2], [1.90, 22.0], [3.40, 26.0], [5.80, 28.5], [7.55, 26.5],
  [8.80, 22.5], [9.60, 24.5], [10.80, 31.5], [11.85, 34.5], [13.10, 35.0],
];
const T_TILT = [
  [0.0, 16.0], [0.55, 16.0], [2.10, 19.5], [4.40, 17.5], [6.80, 15.2],
  [8.80, 14.5], [10.80, 15.7], [13.10, 15.7],
];
// True astronomical scale pull-back: arms stay hidden off-frame until hyper-scale zoom starts at lt=9.55 (global 26.8s)!
const T_GALR = logKeys([
  [0.0, 7200], [9.45, 6800], [10.10, 2900], [10.75, 1120], [11.35, 440], [11.95, 215], [13.10, 225],
]);
const T_DISKOUT = [
  [0.0, 15.5], [0.55, 15.0], [1.95, 6.4], [3.60, 5.6], [7.55, 5.4], [9.35, 6.0], [10.45, 4.9], [11.55, 3.9], [13.10, 3.6],
];
const T_RINGPEAK = [
  [0.0, 3.50], [2.80, 3.48], [7.60, 3.52], [10.20, 3.46], [12.10, 3.35], [13.10, 3.35],
];
// Host center shifts cleanly from (960,540) to exact MC1 anchor (800,565)
const T_CX = [[0.0, 960], [8.80, 960], [10.60, 868], [11.95, 800], [13.10, 800]];
const T_CY = [[0.0, 540], [8.80, 540], [10.60, 554], [11.95, 565], [13.10, 565]];

// Companion approach -> exact MC1 anchor (1120,475) r=150->160px
const T_CCX = [[8.80, 1660], [10.30, 1340], [11.95, 1120], [13.10, 1120]];
const T_CCY = [[8.80, 260], [10.30, 386], [11.95, 475], [13.10, 475]];
const T_CCR = [[8.80, 76], [10.30, 118], [11.95, 150], [13.10, 160]];

// ---------------------------------------------------------------------------
// Model families (strictly derived from data/yearbook.json models[])
// Group models by m.family (fallback: vendor) → top 6 families own the 6 spectral rings,
// top 3 also get 3D wordmarks + legend. Ring geometry is positional; colors follow rank.
// ---------------------------------------------------------------------------
const SPECTRAL_SLOTS = [
  { slot: 'rose',   colA: '#E11D48', colB: '#FB7185', aPx: 186, bRatioMul: 1.03, rotDeg:  2.2, intensity: 0.90, phase0: 1.32, omega: 0.62 }, // rank 4
  { slot: 'teal',   colA: '#0D9488', colB: '#22D3EE', aPx: 228, bRatioMul: 1.01, rotDeg: -1.4, intensity: 0.95, phase0: 3.72, omega: 0.48 }, // rank 2
  { slot: 'blue',   colA: '#2563EB', colB: '#60A5FA', aPx: 278, bRatioMul: 1.00, rotDeg:  0.8, intensity: 1.08, phase0: 0.45, omega: 0.38 }, // rank 0
  { slot: 'purple', colA: '#7C3AED', colB: '#C084FC', aPx: 330, bRatioMul: 0.99, rotDeg: -1.1, intensity: 1.04, phase0: 2.15, omega: 0.31 }, // rank 1
  { slot: 'amber',  colA: '#D97706', colB: '#FDE68A', aPx: 378, bRatioMul: 0.98, rotDeg:  1.6, intensity: 0.92, phase0: 5.05, omega: 0.25 }, // rank 3
  { slot: 'indigo', colA: '#4F46E5', colB: '#A5B4FC', aPx: 422, bRatioMul: 0.97, rotDeg: -1.9, intensity: 0.88, phase0: 4.35, omega: 0.21 }, // rank 5
];
const RANK_TO_SLOT = [2, 3, 1, 4, 0, 5]; // share rank → ring slot (largest share owns the brightest ring)

function modelFamilyOf(m) {
  const explicit = String(m?.family || '').trim();
  if (explicit) return explicit;
  const vendor = String(m?.vendor || '').trim();
  if (vendor) return vendor;
  return String(m?.model || m?.name || 'Model').trim().split(/[\s\-/]/)[0] || 'Model';
}

function buildSpectralModelGroups(data) {
  const models = Array.isArray(data?.models) ? data.models : [];
  const famMap = new Map();
  for (const m of models) {
    const key = modelFamilyOf(m);
    const cur = famMap.get(key) || { key, share: 0, total: 0 };
    cur.share += Number(m.share_pct) || 0;
    cur.total += Number(m.total) || 0;
    famMap.set(key, cur);
  }
  const ranked = Array.from(famMap.values())
    .map((f) => ({ ...f, share: Number(f.share.toFixed(2)) }))
    .sort((a, b) => b.share - a.share || b.total - a.total)
    .slice(0, 6);

  // Always return 6 entries (shader uniforms uG0..uG5); unused rings collapse to zero width.
  const groups = new Array(6);
  for (let rank = 0; rank < 6; rank++) {
    const slotIdx = RANK_TO_SLOT[rank];
    const fam = ranked[rank];
    groups[slotIdx] = {
      ...SPECTRAL_SLOTS[slotIdx],
      id: fam ? `fam-${rank}` : `empty-${rank}`,
      rank,
      zh: fam ? fam.key : '',
      en: fam ? fam.key : '',
      share: fam ? fam.share : 0,
    };
  }

  const maxShare = Math.max(...groups.map((m) => m.share), 1);
  return groups.map((m) => {
    const ratio = clamp(m.share / maxShare, 0.0, 1.0);
    const shareNorm = m.share > 0 ? clamp(0.18 + 0.82 * Math.pow(ratio, 0.72), 0.18, 1.0) : 0;
    const widthPx = m.share > 0 ? Number((4.5 + 26.5 * Math.pow(ratio, 0.72)).toFixed(2)) : 0.01;
    return {
      ...m,
      bRatio: m.bRatioMul,
      shareNorm: Number(shareNorm.toFixed(4)),
      widthPx,
    };
  });
}

// ---------------------------------------------------------------------------
// Procedural periodic plasma noise texture (tileable value noise in R/G channels)
// ---------------------------------------------------------------------------
function makePlasmaNoiseTexture() {
  const N = 256;
  const data = new Uint8Array(N * N * 4);
  const rng = mulberry32(8821);
  const P = 32;
  const lat1 = new Float32Array(P * P);
  const lat2 = new Float32Array(P * P);
  for (let i = 0; i < P * P; i++) { lat1[i] = rng(); lat2[i] = rng(); }
  const sampleLat = (lat, x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % P) + P) % P, x1 = (x0 + 1) % P;
    const y0 = ((yi % P) + P) % P, y1 = (y0 + 1) % P;
    const a = lat[y0 * P + x0], b = lat[y0 * P + x1];
    const c = lat[y1 * P + x0], d = lat[y1 * P + x1];
    return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
  };
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const gx = (x / N) * P, gy = (y / N) * P;
      let v1 = 0, v2 = 0, amp = 0.52, freq = 1;
      for (let o = 0; o < 3; o++) {
        v1 += sampleLat(lat1, gx * freq, gy * freq) * amp;
        v2 += sampleLat(lat2, (gx + 11.3) * freq, (gy + 7.9) * freq) * amp;
        amp *= 0.5;
        freq *= 2;
      }
      const norm = 1.0 / 0.91;
      const idx = (y * N + x) * 4;
      data[idx] = clamp(Math.round(v1 * norm * 255), 0, 255);
      data[idx + 1] = clamp(Math.round(v2 * norm * 255), 0, 255);
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// Gargantua geodesic ray-tracing shader (GLSL ES 1.00, zero unsafe pow)
// ---------------------------------------------------------------------------
const GARGA_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const GARGA_FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uNoise;
uniform sampler2D uStarTex;
uniform float uTime;
uniform vec2 uCenter;
uniform float uFocalPx;
uniform float uCamDist;
uniform float uElev;
uniform float uAzim;
uniform float uTilt;
uniform float uShadowPx;
uniform float uDiskIn;
uniform float uDiskOut;
uniform float uRingPeak;
uniform float uIntensity;
uniform float uFlash;
uniform float uCoreMelt;
uniform float uStarLum;
uniform float uGalAmp;
uniform float uGalPx;
uniform float uGalRatio;
uniform float uGalSpin;
uniform float uGalWarp;
uniform float uLensR;

float sq(float x) { return x * x; }

vec3 hostGalaxy(vec2 p) {
  // Match galaxy.js / MC1_PAIR_FRAG handedness (screen y-up -> flip y to match y-down polar winding!),
  // warm golden-white bulge, deep blue-violet trailing arms, rose HII knots & crisp star clusters.
  float R = uGalPx;
  float rw = length(p);
  p *= 1.0 + uGalWarp * exp(-pow(max(rw / max(uLensR, 1.0), 1e-4), 2.2));

  vec2 q = vec2(p.x, -p.y); // convert to y-down screen frame matching galaxy.js & MC1_PAIR_FRAG
  float ct = cos(uTilt), st = sin(uTilt);
  q = vec2(ct * q.x + st * q.y, -st * q.x + ct * q.y);
  q.y /= max(uGalRatio, 0.24);
  float rr = length(q) / max(R, 1.0);
  if (rr > 1.48) return vec3(0.0);

  float a = atan(q.y, q.x);
  float lr = log(max(rr, 0.032));
  vec2 nA = texture2D(uNoise, q * 0.0022 + vec2(0.13, 0.57)).rg;
  vec2 nB = texture2D(uNoise, q * 0.0046 + vec2(0.61, 0.22)).rg;
  vec2 nC = texture2D(uNoise, q * 0.011 + vec2(0.37, 0.81)).rg;
  vec2 nH = texture2D(uNoise, q * 0.0085 + vec2(0.77, 0.19)).rg;

  // Same winding direction as MC1_PAIR_FRAG: ph = 2.0 * a - lr * 4.8 + spin
  float spin = uGalSpin;
  float nWarp = (nA.r - 0.5) * 0.44;
  float ph = 2.0 * a - lr * 4.8 + spin + nWarp;
  float c1 = 0.5 + 0.5 * cos(ph);
  float c2 = 0.5 + 0.5 * cos(ph + 2.45);
  float arm1 = pow(max(c1, 1e-4), 3.6);
  float arm2 = pow(max(c2, 1e-4), 4.2) * 0.65;
  float env = smoothstep(0.08, 0.24, rr) * exp(-pow(max(rr / 0.72, 1e-4), 2.25)) * (1.0 - smoothstep(0.95, 1.24, rr));
  float clumpy = 0.42 + 0.58 * smoothstep(0.28, 0.78, nB.r * 0.6 + nA.g * 0.4);
  float ridge = 0.56 + 0.44 * sin(ph * 4.0 + nB.g * 3.0 + rr * 5.0);
  float arms = (arm1 + arm2) * env * ridge * clumpy;

  // Warm golden-white bulge halo (tight & luminous so galactic arms read crisply during warp zoom-out!)
  float bulge = exp(-(rr * rr) * 38.0) * 0.56 + exp(-(rr * rr) * 14.0) * 0.16;
  float oldDisk = exp(-rr * 2.8) * (0.50 + 0.50 * nA.g);

  // Subtle dusty silk lanes hugging inside edge of main spiral arms
  float dustPh = 2.0 * a - lr * 4.8 + spin + nWarp - 0.65;
  float dust = pow(max(0.5 + 0.5 * cos(dustPh), 1e-4), 4.0) * smoothstep(0.14, 0.30, rr) * (1.0 - smoothstep(0.84, 1.0, rr)) * 0.42;
  float atten = 1.0 - dust * 0.58;

  // Crisp blue-violet & gold pinpoint star clusters along the trailing arms
  float starP1 = pow(max(nC.r - 0.58, 0.0) * 2.38 + 1e-4, 3.0);
  float starP2 = pow(max(nC.g - 0.62, 0.0) * 2.63 + 1e-4, 3.2);
  float hii = pow(max(nH.g - 0.62, 0.0) * 2.63 + 1e-4, 3.2) * arm1 * env;

  vec3 cCore = vec3(1.36, 0.96, 0.44);
  vec3 cArmA = vec3(0.24, 0.48, 1.18);
  vec3 cArmB = vec3(0.54, 0.36, 1.14);
  vec3 cHii = vec3(1.12, 0.28, 0.46);
  vec3 cDust = vec3(0.38, 0.22, 0.12);

  vec3 col = cCore * bulge * atten;
  col += cDust * oldDisk * 0.14;
  col += mix(cArmA, cArmB, clamp(rr * 1.08, 0.0, 1.0)) * arms * (0.48 + 0.52 * atten) * 0.88;
  col += cArmA * exp(-(rr * rr) * 2.6) * 0.095;
  col += cHii * hii * 0.78 * atten;
  col += mix(vec3(0.76, 0.88, 1.18), cArmB, 0.34) * (starP1 * 0.72 + starP2 * 0.48) * env * (0.28 + 1.25 * arms);
  return col;
}

vec3 sampleSky(vec3 dir, vec3 Rstar, vec3 Ustar, vec3 Fcam, float focal) {
  vec3 d = normalize(dir);
  float zC = max(dot(d, Fcam), 0.12);
  vec2 uv = vec2(
    0.5 + (dot(d, Rstar) / zC) * focal / 1920.0,
    0.5 + (dot(d, Ustar) / zC) * focal / 1080.0
  );
  vec2 uvC = clamp(uv, vec2(0.001), vec2(0.999));
  vec3 stars = texture2D(uStarTex, uvC).rgb * uStarLum;

  vec2 nUv = d.xy / (1.35 + abs(d.z)) * 0.5 + vec2(0.5);
  vec2 n1 = texture2D(uNoise, nUv).rg;
  vec2 n2 = texture2D(uNoise, nUv * 2.1 + vec2(0.31, 0.73)).rg;
  float cloud = smoothstep(0.36, 0.88, n1.r * 0.62 + n1.g * 0.38);
  vec3 neb = mix(vec3(0.0045, 0.0085, 0.022), vec3(0.016, 0.013, 0.036), n1.g * 0.65 + n2.r * 0.35) * cloud;
  vec3 sky = stars + vec3(0.0032, 0.0056, 0.0135) + neb * 0.92;

  if (uGalAmp > 0.002) {
    vec2 pxG = (vUv - uCenter) * vec2(1920.0, 1080.0);
    sky += hostGalaxy(pxG) * uGalAmp;
  }
  return sky;
}

vec3 diskRadiance(vec3 hp, float hr, vec3 camPos, out float cov) {
  float omega = 2.35 * pow(max(uDiskIn / max(hr, 1e-3), 0.05), 1.5);
  float lr = log(max(hr, 0.5));
  float uAng = atan(hp.z, hp.x) / 6.283185307;

  vec2 uv1 = vec2(lr * 1.45, uAng * 4.0 + lr * 2.0 - uTime * omega * 0.92);
  vec2 uv2 = vec2(lr * 4.4 + 0.31, uAng * 11.0 + lr * 4.4 - uTime * omega * 2.30);
  vec2 uv3 = vec2(lr * 8.6 + 0.67, uAng * 19.0 + lr * 7.0 - uTime * omega * 4.40);
  vec2 n1 = texture2D(uNoise, uv1).rg;
  float warp = (n1.r - 0.5) * 0.34;
  vec2 n2 = texture2D(uNoise, uv2 + vec2(warp, warp * 0.6)).rg;
  vec2 n3 = texture2D(uNoise, uv3 + vec2(warp * 0.5, 0.0)).rg;

  float f1 = n2.r;
  float f2 = n3.g;
  float cA = exp(-sq((f1 - 0.43) / 0.070)) + exp(-sq((f1 - 0.60) / 0.060)) * 0.75;
  float cB = exp(-sq((f2 - 0.42) / 0.065)) + exp(-sq((f2 - 0.58) / 0.055)) * 0.55;
  float swPh = 2.0 * (uAng * 6.283185307 - lr * 2.1 - uTime * 0.42);
  float sw = 0.5 + 0.5 * cos(swPh);
  float silk = 0.60 + cA * 0.62 + cB * 0.40 + (n1.g - 0.5) * 0.50;
  silk *= 0.76 + 0.42 * sw * sw;
  silk = clamp(silk, 0.12, 1.9);

  float groove = 0.88 + 0.12 * sin(hr * 14.0 + 5.0 * n1.g + 1.2);
  float th1 = exp(-sq((hr - 3.15) / 0.035));
  float th2 = exp(-sq((hr - 3.95) / 0.050));
  float th3 = exp(-sq((hr - 5.55) / 0.075));
  float th4 = exp(-sq((hr - 8.40) / 0.110));
  float th5 = exp(-sq((hr - 12.6) / 0.170));
  float threads = th1 * 0.90 + th2 * 0.75 + th3 * 0.62 + th4 * 0.46 + th5 * 0.30;

  float tr = clamp((hr - uDiskIn) / max(uDiskOut - uDiskIn, 1.0), 0.0, 1.0);
  vec3 cInner = vec3(1.55, 1.42, 1.18);
  vec3 cMid = vec3(1.54, 1.00, 0.44);
  vec3 cOuter = vec3(1.20, 0.50, 0.13);
  vec3 cFar = vec3(0.52, 0.10, 0.045);
  vec3 base = mix(cInner, cMid, smoothstep(0.0, 0.12, tr));
  base = mix(base, cOuter, smoothstep(0.10, 0.40, tr));
  base = mix(base, cFar, smoothstep(0.34, 0.92, tr));

  float edge = smoothstep(uDiskIn * 0.93, uDiskIn * 1.028, hr);
  float peak = exp(-sq((hr - uRingPeak) / max(uRingPeak * 0.30, 0.42)));
  float band = exp(-max(hr - uDiskIn, 0.0) * 0.24);
  float tail = exp(-max(hr - 5.0, 0.0) * 0.21);
  float outerFade = 1.0 - smoothstep(uDiskOut * 0.55, uDiskOut, hr);
  cov = edge * (1.0 - smoothstep(uDiskOut * 0.70, uDiskOut, hr)) * 0.93;
  float prof = edge * outerFade * (0.46 * band + 0.85 * peak + 0.20 * tail);

  vec3 vOrb = normalize(vec3(hp.z, 0.0, -hp.x));
  vec3 toCam = normalize(camPos - hp);
  float beta = 0.52;
  float dop = sqrt(1.0 - beta * beta) / max(1.0 - dot(vOrb, toCam) * beta, 0.22);
  float grav = sqrt(max(0.06, 1.0 - 1.0 / max(hr, 1.12)));
  float g = dop * grav;

  vec3 brightTint = vec3(1.40, 1.28, 1.02);
  vec3 dimTint = vec3(0.82, 0.30, 0.10);
  float appFac = smoothstep(0.98, 1.30, dop);
  float recFac = 1.0 - smoothstep(0.60, 0.96, dop);
  base = mix(base, brightTint, appFac * 0.52);
  base = mix(base, dimTint, recFac * 0.80);

  float beaming = clamp(pow(max(g, 0.22), 1.72) * 0.86, 0.26, 1.32);
  float lum = silk * groove * prof * beaming * grav * uIntensity * 1.00;

  vec3 threadCol = mix(base, vec3(1.55, 1.38, 1.05), 0.45);
  float threadBeam = clamp(pow(max(g, 0.22), 1.25) * 0.95, 0.34, 1.25);
  float tLum = threads * edge * outerFade * (0.70 + 0.30 * silk) * threadBeam * grav * uIntensity * 0.80;

  float ang = atan(hp.z, hp.x);
  float wA = 2.35 * pow(max(uDiskIn / 3.45, 1e-4), 1.5);
  float wB = 2.35 * pow(max(uDiskIn / 6.20, 1e-4), 1.5);
  float aA = mod(ang - (0.60 + uTime * wA) + 3.14159, 6.283185307) - 3.14159;
  float aB = mod(ang - (3.90 + uTime * wB) + 3.14159, 6.283185307) - 3.14159;
  float hot = exp(-sq((hr - 3.45) / 0.22)) * exp(-sq(aA * hr / 0.42)) * 1.55
            + exp(-sq((hr - 6.20) / 0.36)) * exp(-sq(aB * hr / 0.72)) * 0.85;

  vec3 col = base * lum + threadCol * tLum;
  col += vec3(1.65, 1.45, 1.15) * hot * beaming * grav * uIntensity * 0.9;
  return col;
}

void main() {
  vec2 px = vec2((vUv.x - uCenter.x) * 1920.0, (vUv.y - uCenter.y) * 1080.0);
  float rPix = length(px);

  vec2 eMaj = vec2(cos(uTilt), sin(uTilt));
  vec2 eMin = vec2(-sin(uTilt), cos(uTilt));
  float uOff = dot(px, eMaj);
  float vOff = dot(px, eMin);

  float ce = cos(uElev), se = sin(uElev);
  float sa = sin(uAzim), ca = cos(uAzim);
  vec3 camPos = uCamDist * vec3(sa * ce, se, ca * ce);
  vec3 F = normalize(-camPos);
  vec3 R = normalize(cross(F, vec3(0.0, 1.0, 0.0)));
  vec3 U = cross(R, F);

  vec3 p = camPos;
  vec3 v = normalize(R * uOff + U * vOff + F * uFocalPx);

  float bq = dot(p, v);
  float cq = dot(p, p) - 324.0;
  float disc = bq * bq - cq;
  vec3 L = cross(p, v);
  float h2 = dot(L, L);

  vec3 accum = vec3(0.0);
  float trans = 1.0;
  int status = 0;
  if (disc > 0.0) {
    float tEnter = max(0.0, -bq - sqrt(disc));
    p += v * tEnter;
  } else {
    status = 2;
  }

  for (int i = 0; i < 112; i++) {
    if (status != 0) break;
    float r2 = dot(p, p);
    if (r2 < 1.02) { status = 1; break; }
    if (r2 > 324.0 && dot(p, v) > 0.0) { status = 2; break; }
    float r = sqrt(r2);
    float h = clamp(0.075 * (r - 0.88), 0.022, 1.05);

    float invR = 1.0 / r;
    float invR5 = invR * invR * invR * invR * invR;
    vec3 acc = -1.5 * h2 * invR5 * p;

    vec3 pm = p + v * (0.5 * h) + acc * (0.125 * h * h);
    vec3 vm = v + acc * (0.5 * h);
    float rm2 = dot(pm, pm);
    float rm = sqrt(max(rm2, 0.001));
    float invRm = 1.0 / rm;
    float invRm5 = invRm * invRm * invRm * invRm * invRm;
    vec3 accm = -1.5 * h2 * invRm5 * pm;

    vec3 pn = p + vm * h;
    vec3 vn = v + accm * h;

    if (p.y * pn.y < 0.0) {
      float f = p.y / (p.y - pn.y);
      vec3 hp = mix(p, pn, clamp(f, 0.0, 1.0));
      float hr = length(hp.xz);
      if (hr >= uDiskIn * 0.84 && hr <= uDiskOut) {
        float cov = 0.0;
        vec3 dCol = diskRadiance(hp, hr, camPos, cov);
        float aCov = clamp(cov * 0.97, 0.0, 0.99);
        accum += trans * dCol * aCov;
        trans *= (1.0 - aCov);
        if (trans < 0.025) { status = 3; break; }
      }
    }
    p = pn;
    v = vn;
  }

  vec3 Rs_b = R * cos(uTilt) - U * sin(uTilt);
  vec3 Us_b = R * sin(uTilt) + U * cos(uTilt);
  vec3 sky = sampleSky(normalize(v), Rs_b, Us_b, F, uFocalPx);
  vec3 col = accum + (status == 2 ? trans * sky : vec3(0.0));

  // Razor-thin golden photon ring hugging the dark shadow edge
  float ringPos = uShadowPx + 1.2;
  float pr1 = exp(-sq((rPix - ringPos) / 0.82));
  float pr2 = exp(-sq((rPix - (uShadowPx + 3.8)) / 1.8));
  float outerGlow = exp(-max(rPix - uShadowPx, 0.0) / 20.0) * smoothstep(uShadowPx - 0.5, uShadowPx + 2.2, rPix);
  vec3 photonCol = vec3(1.55, 1.22, 0.66) * pr1 * 1.72
                 + vec3(1.0, 0.56, 0.20) * pr2 * 0.18
                 + vec3(0.85, 0.46, 0.15) * outerGlow * 0.07;
  col += photonCol * (1.0 + uFlash * 1.6) * (1.0 - uCoreMelt * 0.72);

  // During transition out of black hole into host galaxy, dissolve the dark core into warm gold starlight
  if (uCoreMelt > 0.002) {
    float cm = uCoreMelt;
    float qR = rPix / max(uShadowPx * 1.25, 18.0);
    vec3 moltenCore = vec3(1.65, 1.18, 0.58) * exp(-(qR * qR) * 1.45) * 1.05
                    + vec3(1.90, 1.56, 1.05) * exp(-(qR * qR) * 5.8) * 1.35;
    col += moltenCore * cm;
  }

  col += vec3(1.0, 0.74, 0.34) * uFlash * 0.08 * exp(-sq((rPix - uShadowPx * 1.5) / 92.0));

  gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`;

const BGQUAD_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.9999, 1.0);
}
`;

const BGQUAD_FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
void main() {
  gl_FragColor = texture2D(uTex, vUv);
}
`;

// ---------------------------------------------------------------------------
// V5 Volumetric Aurora Plasma Spectral Halos (2-pass true 3D front/back!)
// Broad feathered plasma rings on inclined 3D orbits that optically fuse at
// intersections with liquid northern-lights waves and gentle ACES shoulder roll.
// ---------------------------------------------------------------------------
const AURORA_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const AURORA_FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uNoise;
uniform float uTime;
uniform float uAlpha;
uniform float uScale;
uniform float uShadowPx;
uniform float uTilt;
uniform float uElev;
uniform float uPass;      // 0.0 = back pass (occluded by shadow), 1.0 = front pass
uniform float uDissolve;  // 0.0 -> 1.0 inward melt into galaxy
uniform vec2 uOrigin;     // logical px (y-down)

// Per-ring packed params:
// uGeom: (aPx, bRatioMul, rotOffRad, widthPxFromShare)
// uAnim: (phase0, omega, shareNorm, intensity)
uniform vec4 uG0, uG1, uG2, uG3, uG4, uG5;
uniform vec4 uA0, uA1, uA2, uA3, uA4, uA5;
uniform vec3 uC0A, uC0B, uC1A, uC1B, uC2A, uC2B, uC3A, uC3B, uC4A, uC4B, uC5A, uC5B;

float sq(float x) { return x * x; }
vec2 rot2(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }

// Accurate closest point on axis-aligned ellipse (a, b) via 4 Newton steps (zero NaN).
float ellipseDistTheta(vec2 p, float a, float b, out float theta) {
  vec2 pa = abs(p);
  float th = atan(pa.y * a, max(pa.x * b, 1e-4));
  for (int i = 0; i < 4; i++) {
    float cs = cos(th);
    float sn = sin(th);
    vec2 e = vec2(a * cs, b * sn);
    vec2 ep = vec2(-a * sn, b * cs);
    float f = dot(e - pa, ep);
    float df = dot(ep, ep) - dot(e - pa, e);
    float stepT = clamp(f / max(df, 1e-3), -0.45, 0.45);
    th = clamp(th - stepT, 0.0, 1.5707963);
  }
  vec2 ec = vec2(a * cos(th), b * sin(th));
  float dist = length(pa - ec);
  float sx = p.x >= 0.0 ? 1.0 : -1.0;
  float sy = p.y >= 0.0 ? 1.0 : -1.0;
  theta = atan(sin(th) * sy, cos(th) * sx);
  return dist;
}

vec3 evalHalo(vec2 px, float rPix, vec4 g, vec4 an, vec3 colA, vec3 colB, float seed, out float haloEnergy) {
  // Strictly keep every spectral halo orbit OUTSIDE the black hole event horizon & photon ring!
  float a = max(g.x * uScale, uShadowPx * 1.56);
  // Coplanar with the black hole's tilted accretion disk (sin(uElev) perspective squash)
  float diskSquash = clamp(sin(uElev), 0.24, 0.72);
  float b = max(a * diskSquash * g.y, uShadowPx * 0.62);
  // Gentle harmonic precession (±0.8°) keeping all bands unified inside the disk plane
  float precess = g.z + sin(uTime * 0.35 + seed * 6.2831853) * 0.014;
  float rotAng = uTilt + precess;
  float shareNorm = an.z;
  float wBase = g.w * mix(1.0, 0.62, clamp(uDissolve, 0.0, 1.0)) * mix(0.86, 1.06, shareNorm);
  vec2 q = rot2(px, -rotAng);

  // Quick reject far from ellipse bounding shell
  float rBound = max(length(q), 0.0);
  if (rBound > a + wBase * 3.8 || rBound < b * 0.42 - wBase * 3.8) {
    haloEnergy = 0.0;
    return vec3(0.0);
  }

  float theta = 0.0;
  float dRaw = ellipseDistTheta(q, a, b, theta);
  float normE = length(vec2(q.x / max(a, 1.0), q.y / max(b, 1.0)));
  float dSign = normE >= 1.0 ? 1.0 : -1.0;
  float dSigned = normE >= 1.0 ? dRaw : -dRaw;

  float ph = an.x;
  float om = an.y;
  // Rotating orbital phase (prograde counter-clockwise in y-up matches GARGA_FRAG approaching LEFT side)
  float rotPh = theta - (ph + uTime * om);
  vec2 nDir = vec2(cos(rotPh), sin(rotPh));
  vec2 nDir2 = vec2(cos(rotPh * 2.0 + seed * 4.1), sin(rotPh * 2.0 + seed * 4.1));

  // Periodic seamless noise along the rotating ring (zero ±PI branch cut seam)
  float nA = texture2D(uNoise, nDir * 0.52 + vec2(seed * 1.17, uTime * 0.032)).r;
  float nB = texture2D(uNoise, nDir2 * 0.46 + vec2(0.37 + dRaw * 0.008, seed * 0.83)).g;

  // Sweeping comet-like rotating arc structure: bright luminous head tapering into softer trailing filaments
  float arcPrimary = 0.5 + 0.5 * cos(rotPh);
  float arcSecond = 0.5 + 0.5 * cos(rotPh * 2.0 + 1.1 * sin(rotPh - uTime * 0.18));
  float arcHead = pow(max(arcPrimary, 1e-4), 1.55);
  float arcTail = pow(max(arcSecond, 1e-4), 2.10) * 0.52;
  // Subtle braided radial shimmer so ribbons breathe organically like magnetized plasma
  float wave = sin(rotPh * 2.0 + seed * 5.0) * 0.48
             + sin(rotPh * 3.0 - uTime * 0.55) * 0.28
             + (nA - 0.5) * 0.62;
  float d = abs(dSigned - wave * (wBase * 0.20));

  // Strong azimuth-dependent thickness variation (thick glowing head -> razor-thin trailing thread)
  float thickMod = 0.26 + 0.96 * arcHead + 0.34 * arcTail + (nA - 0.5) * 0.24;
  float w = max(wBase * clamp(thickMod, 0.24, 1.48), 1.8);

  // Strong azimuth-dependent bright/dark contrast (clearly spinning arc segments, never a flat static oval)
  float flow = 0.17 + 1.05 * arcHead + 0.34 * arcTail;
  float silk = 0.64 + 0.68 * nB;

  // Relativistic Doppler beaming matching black hole disk: approaching LEFT bright, receding RIGHT softer/dimmer
  float dopX = clamp(-q.x / max(a, 1.0), -1.0, 1.0);
  float doppler = mix(0.56, 1.32, smoothstep(-0.92, 0.92, dopX));

  // Physically accurate 3D depth split in y-up disk plane:
  // Back pass (top half) is ALWAYS occluded by the event horizon shadow.
  // Front pass (bottom half) NEVER slices through the center of the shadow sphere!
  // It only appears clearly outside the photon ring silhouette or cleanly on the lower foreground limb.
  float zVal = -sin(theta);
  float depthMask = uPass < 0.5
    ? (1.0 - smoothstep(-0.16, 0.16, zVal))
    : smoothstep(-0.16, 0.16, zVal);

  float horizonClip = smoothstep(uShadowPx * 0.96, uShadowPx * 1.14, rPix);
  float lowerLimbClear = smoothstep(uShadowPx * 0.72, uShadowPx * 1.04, b) * smoothstep(0.28, 0.72, zVal);
  float occ = uPass < 0.5
    ? horizonClip
    : max(horizonClip, lowerLimbClear * 0.92);

  // 3-layer volumetric Gaussian plasma profile: razor bright spine + rich body + delicate outer glow
  float core = exp(-sq(d / max(w * 0.16, 1.05)));
  float body = exp(-sq(d / max(w * 0.52, 2.6)));
  float aura = exp(-sq(d / max(w * 1.35, 6.2)));
  // Thin secondary braided filament tucked inside thicker high-share rings
  float braidOff = sin(rotPh * 3.0 + seed * 9.0) * w * 0.38;
  float braid = exp(-sq((dSigned - braidOff) / max(w * 0.11, 0.9))) * shareNorm * 0.45;

  // Rich spectral color shifting from deep primary tone -> luminous highlight on comet head & approaching side
  float gradT = clamp(0.45 * arcHead + 0.35 * (0.5 + 0.5 * dSign * smoothstep(0.0, w * 0.6, dRaw)) + 0.20 * (0.5 + 0.5 * dopX), 0.0, 1.0);
  vec3 hue = mix(colA, colB, gradT);
  // Subtle warm-white Doppler lift on the approaching side & head crest
  float hotLift = clamp(0.10 + 0.28 * arcHead * smoothstep(0.0, 1.0, dopX), 0.0, 0.38);
  vec3 coreHue = mix(hue, vec3(1.0, 0.96, 0.90), hotLift);

  // Delicate luminous plasma beads sweeping along the leading arc
  float beads = pow(max(0.5 + 0.5 * cos(rotPh * 5.0 + seed * 14.0), 1e-4), 18.0);
  float spark = beads * exp(-sq(d / max(w * 0.20, 1.4))) * (0.35 + 0.85 * arcHead) * 0.62;

  float wFac = flow * silk * doppler * an.w * depthMask * occ;
  float lum = (core * 0.92 + body * 0.58 + aura * 0.20 + braid * 0.50) * wFac;
  vec3 col = coreHue * ((core * 0.96 + braid * 0.55) * wFac)
           + hue * (body * 0.58 + aura * 0.22) * wFac
           + mix(colB, vec3(1.0, 0.97, 0.92), 0.24) * spark * doppler * an.w * depthMask * occ;

  haloEnergy = clamp(lum, 0.0, 2.5);
  return max(col, vec3(0.0));
}

void main() {
  if (uAlpha < 0.002) discard;
  vec2 scr = vec2(vUv.x * 1920.0, (1.0 - vUv.y) * 1080.0);
  vec2 px = scr - uOrigin;
  // Convert to y-up tilt frame matching Gargantua disk inclination
  vec2 pTilt = vec2(px.x, -px.y);
  float rPix = length(pTilt);

  // Quick frame-wide cull well outside all 6 halos
  if (rPix > 640.0 * max(uScale, 0.5)) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float e0, e1, e2, e3, e4, e5;
  vec3 c0 = evalHalo(pTilt, rPix, uG0, uA0, uC0A, uC0B, 0.11, e0);
  vec3 c1 = evalHalo(pTilt, rPix, uG1, uA1, uC1A, uC1B, 0.29, e1);
  vec3 c2 = evalHalo(pTilt, rPix, uG2, uA2, uC2A, uC2B, 0.47, e2);
  vec3 c3 = evalHalo(pTilt, rPix, uG3, uA3, uC3A, uC3B, 0.63, e3);
  vec3 c4 = evalHalo(pTilt, rPix, uG4, uA4, uC4A, uC4B, 0.79, e4);
  vec3 c5 = evalHalo(pTilt, rPix, uG5, uA5, uC5A, uC5B, 0.93, e5);

  vec3 accum = c0 + c1 + c2 + c3 + c4 + c5;
  float sumE = e0 + e1 + e2 + e3 + e4 + e5;
  float maxE = max(max(max(e0, e1), max(e2, e3)), max(e4, e5));
  float overlap = max(sumE - maxE, 0.0);
  float fuseGlow = smoothstep(0.06, 0.60, overlap);

  // Subtle disk-plane corona mist binding the concentric spectral rings seamlessly to the black hole disk
  // Strictly clipped outside the black hole event horizon shadow in BOTH passes!
  vec2 qDisk = rot2(pTilt, -uTilt);
  float sqEl = clamp(sin(uElev), 0.24, 0.72);
  float rEl = length(vec2(qDisk.x, qDisk.y / sqEl));
  float shadowSafe = smoothstep(uShadowPx * 0.98, uShadowPx * 1.32, rPix);
  float coronaEnv = exp(-sq((rEl - 285.0 * uScale) / max(128.0 * uScale, 32.0)))
                  * shadowSafe * (uPass < 0.5 ? 1.0 : 0.08);
  float dopMist = mix(0.55, 1.20, smoothstep(-1.0, 1.0, clamp(-qDisk.x / 320.0, -1.0, 1.0)));
  vec3 mistCol = mix(uC2A, uC3A, 0.5 + 0.5 * sin(atan(qDisk.y, qDisk.x) * 2.0 - uTime * 0.32));
  mistCol = mix(mistCol, uC1A, 0.25 + 0.20 * cos(atan(qDisk.y, qDisk.x) * 3.0 - uTime * 0.24));
  accum += mistCol * coronaEnv * dopMist * 0.075;

  // Chroma-preserving anti-whitening shoulder: overlapping rings glow richly without flat white blowout
  accum *= (1.0 + fuseGlow * 0.06);
  float lum = dot(accum, vec3(0.2126, 0.7152, 0.0722));
  vec3 chroma = max(mix(vec3(lum), accum, 1.22 + 0.24 * fuseGlow), vec3(0.0));
  float maxC = max(max(chroma.r, chroma.g), chroma.b);
  vec3 fused = chroma / (1.0 + maxC * (0.68 + 0.36 * fuseGlow));

  gl_FragColor = vec4(fused * uAlpha, 1.0);
}
`;

// ---------------------------------------------------------------------------
// Hyper-Scale Zoom-Out Warp VFX (radial star-streaks + metric shockwave rings)
// Plays across lt ∈ [9.35, 12.15s] (global 26.6–29.4s) as Sgr A* shrinks into the galactic core!
// ---------------------------------------------------------------------------
const WARP_ZOOM_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const WARP_ZOOM_FRAG = `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uPulse;     // 0 -> 1 -> 0 hyper-speed envelope
uniform float uProg;      // 0 -> 1 normalized zoom-out progress
uniform vec2 uOrigin;     // screen logical px (y-down)

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

void main() {
  if (uPulse < 0.002) discard;
  vec2 scr = vec2(vUv.x * 1920.0, (1.0 - vUv.y) * 1080.0);
  vec2 d = scr - uOrigin;
  float rPx = length(d);
  float rNorm = rPx / 1100.0;
  float ang = atan(d.y, d.x);

  // 1. Multi-layer radial hyper-warp star streaks streaming outward past camera!
  float streaks = 0.0;
  float warmMix = 0.0;
  for (int layer = 0; layer < 3; layer++) {
    float lf = float(layer);
    float segs = 54.0 + lf * 36.0;
    float aIdx = floor((ang + 3.14159265) / 6.2831853 * segs);
    float aFrac = fract((ang + 3.14159265) / 6.2831853 * segs) - 0.5;
    float rnd = hash11(aIdx * 17.3 + lf * 91.7);
    if (rnd > 0.52) {
      float width = mix(0.06, 0.16, hash11(aIdx + lf * 41.0));
      float angMask = exp(-(aFrac * aFrac) / max(width * width, 0.001));
      float travel = fract(rnd * 3.7 + uProg * (1.8 + lf * 1.1) + uTime * 0.25);
      float streakPos = mix(0.08, 1.35, travel * travel);
      float streakLen = (0.14 + 0.34 * uPulse) * (0.65 + 0.7 * hash11(aIdx * 7.1 + lf));
      float distHead = rNorm - streakPos;
      float radial = smoothstep(-streakLen, 0.0, distHead) * (1.0 - smoothstep(0.0, 0.05, distHead));
      float radFade = smoothstep(0.07, 0.28, rNorm);
      float intensity = radial * angMask * radFade * (0.45 + 0.55 * hash11(aIdx * 23.9 + lf));
      streaks += intensity * (layer == 0 ? 0.95 : (layer == 1 ? 0.65 : 0.42));
      warmMix += intensity * step(0.80, hash11(aIdx * 13.7 + lf));
    }
  }

  // 2. Soft diffused metric-expansion shockwave halos (feathered glow, zero crisp wireframe ring!)
  float ring1R = mix(0.05, 1.32, smoothstep(0.04, 0.72, uProg));
  float ring2R = mix(0.03, 1.18, smoothstep(0.20, 0.90, uProg));
  float rFade = 1.0 - smoothstep(0.55, 0.88, uProg);
  float r1 = exp(-((rNorm - ring1R) * (rNorm - ring1R)) / 0.018) * (1.0 - smoothstep(0.65, 1.25, ring1R)) * rFade;
  float r2 = exp(-((rNorm - ring2R) * (rNorm - ring2R)) / 0.028) * (1.0 - smoothstep(0.60, 1.20, ring2R)) * rFade;

  // 3. Soft center flare + peripheral optical warp glow
  float edgeRush = smoothstep(0.45, 1.15, rNorm) * uPulse;
  vec3 cCyan = vec3(0.42, 0.80, 1.0);
  vec3 cViolet = vec3(0.60, 0.42, 1.0);
  vec3 cGold = vec3(1.0, 0.82, 0.48);

  vec3 streakCol = mix(mix(cCyan, cViolet, clamp(rNorm * 0.85, 0.0, 1.0)), cGold, clamp(warmMix, 0.0, 0.75));
  vec3 col = streakCol * streaks * uPulse * 0.82;
  col += mix(cGold, cCyan, 0.45) * r1 * uPulse * 0.22;
  col += mix(cCyan, cViolet, 0.55) * r2 * uPulse * 0.16;
  col += mix(cCyan, cViolet, 0.5) * edgeRush * 0.06;

  float a = clamp((streaks * 0.55 + r1 * 0.32 + r2 * 0.22 + edgeRush * 0.08) * uPulse, 0.0, 0.88);
  gl_FragColor = vec4(col, a);
}
`;

// ---------------------------------------------------------------------------
// V5 Pixel-matched MC1 Twin Galaxy Layer (matches transition.js glassMC1 u=0
// AND galaxy.js t=0 down to screen coordinates, tilt -15.7°, colors & stars!)
// Host: (800, 565), r = 215->225px, warm golden-white core + blue/violet arms
// Comp: (1120, 475), r = 150->160px, cool cyan-white core + cyan/violet/rose arms
// ---------------------------------------------------------------------------
const MC1_PAIR_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const MC1_PAIR_FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uNoise;
uniform float uTime;
uniform float uAlpha;
uniform vec2 uHostC;     // screen y-down px offset from (960,540)
uniform vec2 uCompC;     // screen y-down px offset from (960,540)
uniform float uHostR;
uniform float uCompR;
uniform float uAxisAng;  // -0.274 rad (-15.7 deg)
uniform float uBridge;
uniform float uTail;

#define TAU 6.28318530718

float sq(float x) { return x * x; }
vec2 rot2(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
float h21(vec2 p) { p = fract(p * vec2(127.31, 311.7)); p += dot(p, p + 34.56); return fract(p.x * p.y); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
    mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p) { return 0.62 * vn(p) + 0.38 * vn(p * 2.07 + vec2(13.1, 7.7)); }

float starGrid(vec2 P, float cell, float dens, float seed) {
  vec2 g = P / cell;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float h = h21(id + seed);
  if (h < 1.0 - dens) return 0.0;
  vec2 o = (vec2(h21(id + seed + 3.7), h21(id + seed + 8.1)) - 0.5) * 0.68;
  float d = length(f - o) * cell;
  float amp = (h - (1.0 - dens)) / max(dens, 1e-3);
  float twk = 0.78 + 0.22 * sin(uTime * (1.1 + amp * 2.1) + h * 61.0);
  return exp(-(d * d) / (0.65 + amp * 1.15)) * (0.28 + 0.92 * amp) * twk;
}

float arcSeg(vec2 p, vec2 c, float rad, float midAng, float halfW, float w) {
  vec2 d = p - c;
  float rr = length(d);
  float a = atan(-d.y, d.x);
  float da = abs(atan(sin(a - midAng), cos(a - midAng)));
  float q = (rr - rad) / max(w, 1e-4);
  return exp(-(q * q)) * smoothstep(halfW, halfW * 0.40, da);
}

// Soft fine spiral star-cluster body matching galaxy.js & transition.js MC1 linear HDR colors
vec3 pairGalaxy(vec2 P, vec2 C, float R, float squash, float rot, float spin,
                vec3 cCore, vec3 cArmA, vec3 cArmB, vec3 cHii, vec3 cDustTint, float seed) {
  vec2 q = rot2(P - C, -rot);
  q.y /= max(squash, 0.2);
  float rr = length(q) / max(R, 1.0);
  if (rr > 1.55) return vec3(0.0);
  float a = atan(q.y, q.x);
  float lr = log(max(rr, 0.032));

  // Warm/cool luminous nucleus (soft exponential + tight cusp, ZERO black hole!)
  float nuc = exp(-(rr * rr) * 72.0) * 1.45 + exp(-(rr * rr) * 14.0) * 0.42 + exp(-(rr * rr) * 210.0) * 1.10;
  float oldDisk = exp(-rr * 3.1) * (0.55 + 0.45 * fbm(q * 0.025 + seed));

  // Grand-design trailing spiral arms + broken secondary arms
  float nWarp = vn(q * 0.015 + seed * 3.1) - 0.5;
  float ph = 2.0 * a - lr * 4.8 + spin + nWarp * 0.42;
  float c1 = 0.5 + 0.5 * cos(ph);
  float c2 = 0.5 + 0.5 * cos(ph + 2.45);
  float arm1 = pow(max(c1, 1e-4), 3.4);
  float arm2 = pow(max(c2, 1e-4), 4.0) * 0.62;
  float env = smoothstep(0.03, 0.20, rr) * exp(-pow(max(rr / 0.66, 1e-4), 2.35)) * (1.0 - smoothstep(0.96, 1.24, rr));
  float clumpy = 0.45 + 0.55 * fbm(vec2(ph * 1.4 + seed, rr * 6.5));
  float ridge = 0.55 + 0.45 * sin(ph * 6.0 + seed + rr * 4.5);
  float arms = (arm1 + arm2) * env * ridge * clumpy;

  // Delicate dusty silk knots + rose HII regions along arms
  float sH = 0.5 + 0.5 * sin(ph * 2.0 + 1.7 + seed);
  float hii = pow(max(sH, 1e-4), 5.0) * arm1 * env;

  // Thousands of fine pinpoint stars hugging the spiral arms & warm bulge halo
  float fineStars1 = starGrid(q + seed * 11.3, 8.5, 0.34, seed + 2.1);
  float fineStars2 = starGrid(q * 1.15 - seed * 5.7, 5.2, 0.28, seed + 7.4);
  float haloStars = starGrid(q + seed * 3.3, 12.0, 0.24, seed + 14.2);

  vec3 col = cCore * nuc;
  col += cDustTint * oldDisk * 0.085;
  col += mix(cArmA, cArmB, clamp(rr * 1.10, 0.0, 1.0)) * arms * 0.72;
  col += cArmA * exp(-(rr * rr) * 3.0) * 0.055;
  col += cHii * hii * 0.42;
  // Crisp stardust matching galaxy.js's sparkling particle softness
  col += mix(cCore, vec3(0.96, 0.90, 0.78), 0.35) * haloStars * exp(-(rr * rr) * 3.2) * 0.45;
  col += mix(vec3(0.76, 0.86, 1.0), cArmB, 0.30) * (fineStars1 * 0.82 + fineStars2 * 0.62) * env * (0.36 + 1.10 * arms);
  return col;
}

void main() {
  if (uAlpha < 0.002) discard;
  // y-down coordinates centered at (960,540), identical to transition.js glassMC1
  vec2 P = vec2((vUv.x - 0.5) * 1920.0, (0.5 - vUv.y) * 1080.0);
  vec2 M = (uHostC + uCompC) * 0.5;
  float rM = length(P - M);

  // Layer 1: deep-indigo linear space matching galaxy.js BG_FRAG & MC1 u=0
  float bgV = smoothstep(0.0, 920.0, length(P));
  vec3 col = mix(vec3(0.0024, 0.0038, 0.0115), vec3(0.0006, 0.0009, 0.0024), bgV);
  float neb = fbm(P * 0.0028 + vec2(2.3, 6.1));
  col += vec3(0.0055, 0.0048, 0.0175) * exp(-(rM * rM) / (410.0 * 410.0)) * 0.48;
  col += vec3(0.0026, 0.0048, 0.0125) * (neb * neb) * 0.55;

  // Multi-temperature deep-field starfield
  float s1 = starGrid(P, 22.0, 0.22, 17.0);
  float s2 = starGrid(P, 48.0, 0.16, 41.0);
  float s3 = starGrid(P, 14.0, 0.13, 9.5);
  col += vec3(0.66, 0.80, 1.0) * (s1 * 0.42 + s3 * 0.26);
  col += vec3(1.0, 0.88, 0.72) * s2 * 0.70;

  // Layer 2: twin spiral galaxies locked to MC1 anchor & galaxy.js palette
  float spinBase = uTime * 0.06;
  col += pairGalaxy(
    P, uHostC, uHostR, 0.62, uAxisAng, 0.35 + spinBase,
    vec3(1.48, 1.06, 0.48), vec3(0.24, 0.46, 1.06), vec3(0.46, 0.36, 1.02),
    vec3(1.08, 0.26, 0.38), vec3(0.42, 0.22, 0.09), 0.0
  );
  col += pairGalaxy(
    P, uCompC, uCompR, 0.74, uAxisAng + 0.22, 1.15 - spinBase * 1.1,
    vec3(0.76, 0.98, 1.28), vec3(0.18, 0.62, 1.06), vec3(0.48, 0.30, 1.10),
    vec3(1.06, 0.30, 0.52), vec3(0.20, 0.18, 0.44), 4.0
  );

  // Layer 3: soft gold-rose-violet tidal star bridge connecting both nuclei
  vec2 L = rot2(P - M, -uAxisAng);
  if (uBridge > 0.005) {
    float span = length(uCompC - uHostC) * 0.52;
    float brEnv = smoothstep(-span, -span * 0.55, L.x) * (1.0 - smoothstep(span * 0.55, span, L.x));
    float brY = L.y + 6.5 * sin(L.x * 0.015);
    float brGlow = (exp(-sq(brY / 13.0)) * 0.30 + exp(-sq(brY / 3.8)) * 0.42) * brEnv;
    float sBridge = starGrid(L * vec2(0.85, 1.1) + vec2(uTime * 10.0, 4.0), 8.0, 0.34, 29.0);
    float brDust = sBridge * exp(-sq(brY / 11.0)) * brEnv * 0.62;
    float kB = clamp((L.x / max(span, 1.0)) * 0.5 + 0.5, 0.0, 1.0);
    vec3 brCol = mix(vec3(1.05, 0.76, 0.48), vec3(0.54, 0.44, 1.06), smoothstep(0.08, 0.55, kB));
    brCol = mix(brCol, vec3(0.36, 0.78, 1.12), smoothstep(0.55, 0.96, kB));
    col += brCol * (brGlow * 0.62 + brDust * 0.72) * uBridge;
  }

  // Layer 4: emerging gentle diagonal tidal tails matching galaxy.js t=0 & MC1 u=1
  if (uTail > 0.005) {
    float tH = arcSeg(L, vec2(-166.0, 330.0), 330.0, 2.07, 0.56, 24.0) * 0.24
             + arcSeg(L, vec2(-166.0, 330.0), 330.0, 2.07, 0.56, 6.5) * 0.38;
    float tC = arcSeg(L, vec2(166.0, -330.0), 330.0, -1.07, 0.52, 24.0) * 0.20
             + arcSeg(L, vec2(166.0, -330.0), 330.0, -1.07, 0.52, 6.0) * 0.34;
    float tailStars = starGrid(L + vec2(3.1, 7.7), 7.5, 0.28, 53.0);
    col += vec3(0.34, 0.52, 1.08) * (tH + tH * tailStars * 0.85) * uTail * 0.76;
    col += vec3(0.30, 0.70, 1.08) * (tC + tC * tailStars * 0.85) * uTail * 0.72;
  }

  gl_FragColor = vec4(max(col, vec3(0.0)), uAlpha);
}
`;

// Trail ribbon shader (cyan-violet-gold plasma wake behind singularity-skiff)
const TRAIL_VERT = `
attribute float aFade;
attribute float aSide;
varying float vFade;
varying float vSide;
void main() {
  vFade = aFade;
  vSide = aSide;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const TRAIL_FRAG = `
precision highp float;
uniform float uAlpha;
varying float vFade;
varying float vSide;
void main() {
  float core = exp(-vSide * vSide * 3.2);
  vec3 cCyan = vec3(0.18, 0.86, 1.0);
  vec3 cViolet = vec3(0.65, 0.52, 1.0);
  vec3 cGold = vec3(1.0, 0.82, 0.45);
  vec3 col = mix(cViolet, cCyan, smoothstep(0.0, 0.55, vFade));
  col = mix(col, cGold, pow(max(vFade, 1e-4), 2.8));
  float a = pow(max(vFade, 1e-4), 1.35) * core * 0.78 * uAlpha;
  gl_FragColor = vec4(col * (1.28 + 0.92 * core), a);
}
`;

export class BlackHoleScene {
  static id = 'blackhole';
  static duration = 13.10;
  static puzzleStart = 8.6;
  static solveAt = 11.2;

  constructor(ctx) {
    this.ctx = ctx;
    this.lang = ctx.lang === 'en' ? 'en' : 'zh';
    this.w = 1920;
    this.h = 1080;
    this.root = document.createElement('div');
    this.root.className = 'bh-root';
    this.root.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;';
    this._trackedGeos = [];
    this._trackedMats = [];
    this._ui = {};
    this._disposed = false;

    this._solveLatched = false;
    this._lastT = 0;
    this._lastDt = 0;
    this._reticle = { x: 1180, y: 440 };
    this._reticleTarget = { x: 1180, y: 440 };
    this._pointerDown = false;
    this._followPointer = false;
    this._holdTime = 0;
    this._puzzleWasActive = false;
    this._focusScreen = { x: 960, y: 540 };
    this._cp = null;

    this._vA = new THREE.Vector3();
    this._vB = new THREE.Vector3();
  }

  _track(g, m) {
    if (g) this._trackedGeos.push(g);
    if (m) this._trackedMats.push(m);
  }

  async init() {
    const { ctx } = this;
    ctx.renderer.toneMappingExposure = 0.82;
    this.w = 1920;
    this.h = 1080;

    const s = ctx.data?.summary || {};
    this.sum = {
      cache_hit_rate: s.cache_hit_rate ?? 0,
      detail_total: s.detail_total ?? 0,
      total: s.total ?? 0,
    };
    this.modelGroups = buildSpectralModelGroups(ctx.data);

    this.scene = new THREE.Scene();
    this.scene.background = null;
    this.camera = new THREE.PerspectiveCamera(40, 1920 / 1080, 0.5, 400);
    this.camera.position.set(0, 0, 50);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();

    this._buildLights();
    this._buildGargantua();
    this._buildAuroraHalos();
    this._buildWarpZoomLayer();
    this._buildMC1PairLayer();
    this._buildPelican();
    this._buildBrandWordmarks();
    this._buildComposer();
    this._bi = (zh, en, opts) => (typeof ctx.biStack === 'function' ? ctx.biStack(zh, en, opts) : biStackHTML(zh, en, opts));
    this._buildHUD();
    this.setLang(this.lang);

    if (ctx.overlay && !this.root.parentNode) ctx.overlay.appendChild(this.root);
    this.update(0, 0, { mode: 'cinema', puzzle: { active: false, solved: false, idleSec: 0, hint: 0 } });
    this.render(0, 0);
  }

  _buildLights() {
    const amb = new THREE.AmbientLight(0x9fb6d8, 0.58);
    this.scene.add(amb);
    const key = new THREE.DirectionalLight(0xfff1dc, 2.5);
    key.position.set(-18, 26, 40);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x7cc8ff, 3.0);
    rim.position.set(22, -14, 25);
    this.scene.add(rim);
    this._bhWarmLight = new THREE.PointLight(0xffb45a, 65, 90, 1.6);
    this._bhWarmLight.position.set(0, 4, 18);
    this.scene.add(this._bhWarmLight);
  }

  _buildGargantua() {
    this.noiseTex = makePlasmaNoiseTexture();
    this._buildStarSky();
    this.gargaScale = 0.75;
    this.gargaRT = new THREE.WebGLRenderTarget(Math.round(1920 * this.gargaScale), Math.round(1080 * this.gargaScale), {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      depthBuffer: false,
      stencilBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.gargaScene = new THREE.Scene();
    this.gargaCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.gargaMat = new THREE.ShaderMaterial({
      uniforms: {
        uNoise: { value: this.noiseTex },
        uStarTex: { value: this.starRT.texture },
        uTime: { value: 0 },
        uCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uFocalPx: { value: FOCAL_PX },
        uCamDist: { value: 25.0 },
        uElev: { value: 9 * DEG },
        uAzim: { value: 0 },
        uTilt: { value: 16 * DEG },
        uShadowPx: { value: 250 },
        uDiskIn: { value: 2.95 },
        uDiskOut: { value: 15.5 },
        uRingPeak: { value: 3.5 },
        uIntensity: { value: 1.0 },
        uFlash: { value: 0 },
        uCoreMelt: { value: 0 },
        uStarLum: { value: 1.0 },
        uGalAmp: { value: 0.0 },
        uGalPx: { value: 6000 },
        uGalRatio: { value: 0.7 },
        uGalSpin: { value: 0.0 },
        uGalWarp: { value: 0.0 },
        uLensR: { value: 200.0 },
      },
      vertexShader: GARGA_VERT,
      fragmentShader: GARGA_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.gargaMat);
    quad.frustumCulled = false;
    this.gargaScene.add(quad);
    this._track(quad.geometry, this.gargaMat);

    this.bgQuadMat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: this.gargaRT.texture } },
      vertexShader: BGQUAD_VERT,
      fragmentShader: BGQUAD_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.bgQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bgQuadMat);
    this.bgQuad.frustumCulled = false;
    this.bgQuad.renderOrder = -10000;
    this.scene.add(this.bgQuad);
    this._track(this.bgQuad.geometry, this.bgQuadMat);
  }

  _buildStarSky() {
    this.starRT = new THREE.WebGLRenderTarget(1920, 1080, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      depthBuffer: false,
      stencilBuffer: false,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: true,
    });
    this.starRT.texture.anisotropy = Math.min(8, this.ctx.renderer.capabilities?.getMaxAnisotropy?.() || 4);

    this.starScene = new THREE.Scene();
    this.starScene.background = new THREE.Color(0x000000);
    const count = 5600;
    const rng = mulberry32(91517);
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const size = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const u = rng() * 2 - 1;
      const az = rng() * TAU;
      const rr = Math.sqrt(Math.max(0, 1 - u * u));
      const R = 600;
      pos[i * 3] = R * rr * Math.cos(az);
      pos[i * 3 + 1] = R * u;
      pos[i * 3 + 2] = R * rr * Math.sin(az);
      const lum = 0.40 + Math.pow(rng(), 5.0) * 2.2;
      const t = rng();
      let r = 0.90, g = 0.94, b = 1.0;
      if (t < 0.16) { r = 1.0; g = 0.82; b = 0.58; }
      else if (t < 0.52) { r = 0.66; g = 0.82; b = 1.0; }
      col[i * 3] = r * lum; col[i * 3 + 1] = g * lum; col[i * 3 + 2] = b * lum;
      size[i] = 1.3 + Math.pow(rng(), 2.6) * 1.5;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    this.starMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      vertexShader: `
        attribute vec3 aCol;
        attribute float aSize;
        varying vec3 vCol;
        void main() {
          vCol = aCol;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize;
        }
      `,
      fragmentShader: `
        varying vec3 vCol;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d2 = dot(c, c) * 4.0;
          float a = exp(-d2 * 5.2);
          if (a < 0.02) discard;
          gl_FragColor = vec4(vCol * a, 1.0);
        }
      `,
    });
    const pts = new THREE.Points(geo, this.starMat);
    pts.frustumCulled = false;
    this.starScene.add(pts);
    this._track(geo, this.starMat);

    this.starCam = new THREE.PerspectiveCamera(2 * Math.atan(540 / FOCAL_PX) / DEG, 1920 / 1080, 2, 2000);
    this.starCam.matrixAutoUpdate = false;
    this.starCam.updateProjectionMatrix();
    this._starM = new THREE.Matrix4();
    this._sCamPos = new THREE.Vector3();
    this._sF = new THREE.Vector3();
    this._sR = new THREE.Vector3();
    this._sU = new THREE.Vector3();
    this._sRs = new THREE.Vector3();
    this._sUs = new THREE.Vector3();
    this._sNegF = new THREE.Vector3();
    this._sUp = new THREE.Vector3(0, 1, 0);
  }

  _buildAuroraHalos() {
    const g = this.modelGroups;
    const makeUniforms = (passVal) => {
      const u = {
        uNoise: { value: this.noiseTex },
        uTime: { value: 0 },
        uAlpha: { value: 0 },
        uScale: { value: 1 },
        uShadowPx: { value: 70 },
        uTilt: { value: 16 * DEG },
        uElev: { value: 26 * DEG },
        uPass: { value: passVal },
        uDissolve: { value: 0 },
        uOrigin: { value: new THREE.Vector2(960, 540) },
      };
      for (let i = 0; i < 6; i++) {
        const m = g[i];
        u[`uG${i}`] = { value: new THREE.Vector4(m.aPx, m.bRatioMul ?? 1.0, m.rotDeg * DEG, m.widthPx) };
        u[`uA${i}`] = { value: new THREE.Vector4(m.phase0, m.omega, m.shareNorm ?? 0.5, m.intensity) };
        u[`uC${i}A`] = { value: srgbToLinearVec3(m.colA) };
        u[`uC${i}B`] = { value: srgbToLinearVec3(m.colB) };
      }
      return u;
    };

    const geo = new THREE.PlaneGeometry(2, 2);
    this.auroraBackMat = new THREE.ShaderMaterial({
      uniforms: makeUniforms(0.0),
      vertexShader: AURORA_VERT,
      fragmentShader: AURORA_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.auroraBackMesh = new THREE.Mesh(geo, this.auroraBackMat);
    this.auroraBackMesh.frustumCulled = false;
    this.auroraBackMesh.renderOrder = -5000;
    this.auroraBackMesh.visible = false;
    this.scene.add(this.auroraBackMesh);

    this.auroraFrontMat = new THREE.ShaderMaterial({
      uniforms: makeUniforms(1.0),
      vertexShader: AURORA_VERT,
      fragmentShader: AURORA_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.auroraFrontMesh = new THREE.Mesh(geo, this.auroraFrontMat);
    this.auroraFrontMesh.frustumCulled = false;
    this.auroraFrontMesh.renderOrder = 12;
    this.auroraFrontMesh.visible = false;
    this.scene.add(this.auroraFrontMesh);

    this._track(geo, this.auroraBackMat);
    this._track(null, this.auroraFrontMat);
  }

  _buildWarpZoomLayer() {
    const geo = new THREE.PlaneGeometry(2, 2);
    this.warpZoomMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPulse: { value: 0 },
        uProg: { value: 0 },
        uOrigin: { value: new THREE.Vector2(960, 540) },
      },
      vertexShader: WARP_ZOOM_VERT,
      fragmentShader: WARP_ZOOM_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.warpZoomMesh = new THREE.Mesh(geo, this.warpZoomMat);
    this.warpZoomMesh.frustumCulled = false;
    this.warpZoomMesh.renderOrder = 16;
    this.warpZoomMesh.visible = false;
    this.scene.add(this.warpZoomMesh);
    this._track(geo, this.warpZoomMat);
  }

  _buildMC1PairLayer() {
    const geo = new THREE.PlaneGeometry(2, 2);
    this.mc1PairMat = new THREE.ShaderMaterial({
      uniforms: {
        uNoise: { value: this.noiseTex },
        uTime: { value: 0 },
        uAlpha: { value: 0 },
        uHostC: { value: new THREE.Vector2(-160, 25) },
        uCompC: { value: new THREE.Vector2(160, -65) },
        uHostR: { value: 215 },
        uCompR: { value: 150 },
        uAxisAng: { value: -0.274 },
        uBridge: { value: 0 },
        uTail: { value: 0 },
      },
      vertexShader: MC1_PAIR_VERT,
      fragmentShader: MC1_PAIR_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.mc1PairMesh = new THREE.Mesh(geo, this.mc1PairMat);
    this.mc1PairMesh.frustumCulled = false;
    this.mc1PairMesh.renderOrder = -2000;
    this.mc1PairMesh.visible = false;
    this.scene.add(this.mc1PairMesh);
    this._track(geo, this.mc1PairMat);
  }

  _renderStarSky(cp) {
    const uCamDist = cp.camDist, uElev = cp.elev, uAzim = cp.azim, uTilt = cp.tilt;
    const fovDeg = 2 * Math.atan(540 / cp.focalPx) / DEG;
    if (Math.abs(this.starCam.fov - fovDeg) > 1e-4) {
      this.starCam.fov = fovDeg;
      this.starCam.updateProjectionMatrix();
    }
    const ce = Math.cos(uElev), se = Math.sin(uElev);
    const sa = Math.sin(uAzim), ca = Math.cos(uAzim);
    this._sCamPos.set(uCamDist * sa * ce, uCamDist * se, uCamDist * ca * ce);
    this._sF.copy(this._sCamPos).multiplyScalar(-1).normalize();
    this._sR.crossVectors(this._sF, this._sUp).normalize();
    this._sU.crossVectors(this._sR, this._sF).normalize();
    const ct = Math.cos(uTilt), st = Math.sin(uTilt);
    this._sRs.copy(this._sR).multiplyScalar(ct).addScaledVector(this._sU, -st);
    this._sUs.copy(this._sR).multiplyScalar(st).addScaledVector(this._sU, ct);
    this._sNegF.copy(this._sF).multiplyScalar(-1);

    this._starM.makeBasis(this._sRs, this._sUs, this._sNegF);
    this._starM.setPosition(this._sCamPos);
    this.starCam.matrix.copy(this._starM);
    this.starCam.matrixWorld.copy(this._starM);
    this.starCam.matrixWorldInverse.copy(this._starM).invert();
    this.starCam.updateMatrixWorld = function () {
      this.matrixWorld.copy(this.matrix);
      this.matrixWorldInverse.copy(this.matrixWorld).invert();
    };

    const r = this.ctx.renderer;
    r.setRenderTarget(this.starRT);
    r.render(this.starScene, this.starCam);
    r.setRenderTarget(null);
  }

  _pxToWorld(xPx, yPx, dist, out) {
    const halfH = dist * Math.tan(20 * DEG);
    const x = ((xPx - 960) / 540) * halfH;
    const y = ((540 - yPx) / 540) * halfH;
    out.set(x, y, 50 - dist);
    return out;
  }

  _pxSizeToWorld(pxSize, dist) {
    const halfH = dist * Math.tan(20 * DEG);
    return (pxSize / 1080) * 2 * halfH;
  }

  _buildPelican() {
    this.pelican = createPelicanRig({
      stage: 'pbr',
      vehicle: 'singularity-skiff',
      envMap: this.ctx.assets ? this.ctx.assets.envMap : null,
    });
    this.pelican.setVehicle?.('singularity-skiff');
    this.pelicanScale = 1.92;
    this.pelican.group.scale.setScalar(this.pelicanScale);
    this.pelican.group.traverse((o) => {
      if (o.isMesh && o.material && o.material.isMeshStandardMaterial) {
        o.material = o.material.clone();
        o.material.envMapIntensity = 0.48;
        o.material.roughness = Math.min(0.52, o.material.roughness ?? 0.38);
        this._trackedMats.push(o.material);
      }
    });
    this.pelican.group.renderOrder = 14;
    this.scene.add(this.pelican.group);

    // Spectral halo rim lighting on pelican + singularity-skiff (restrained to preserve feather detail)
    const cobaltRim = new THREE.PointLight(0x3b82f6, 9.0, 24, 2);
    cobaltRim.position.set(1.8, 3.0, 4.0);
    const violetRim = new THREE.PointLight(0xa855f7, 7.5, 22, 2);
    violetRim.position.set(-2.6, 2.2, -2.0);
    const goldKey = new THREE.PointLight(0xf59e0b, 6.0, 22, 2);
    goldKey.position.set(-1.0, -1.6, 3.2);
    this.pelican.group.add(cobaltRim, violetRim, goldKey);

    // Tapered cyan-violet-gold plasma wake
    this.trailSegs = 76;
    const segs = this.trailSegs;
    const pos = new Float32Array(segs * 2 * 3);
    const fade = new Float32Array(segs * 2);
    fade.fill(1);
    const side = new Float32Array(segs * 2);
    const idx = [];
    for (let i = 0; i < segs; i++) {
      const f = 1 - i / (segs - 1);
      fade[i * 2] = f; fade[i * 2 + 1] = f;
      side[i * 2] = -1; side[i * 2 + 1] = 1;
      if (i < segs - 1) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aFade', new THREE.BufferAttribute(fade, 1));
    geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    geo.setIndex(idx);
    this.trailMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uAlpha: { value: 0 } },
      vertexShader: TRAIL_VERT,
      fragmentShader: TRAIL_FRAG,
    });
    this.pelTrail = new THREE.Mesh(geo, this.trailMat);
    this.pelTrail.frustumCulled = false;
    this.pelTrail.renderOrder = 11;
    this.scene.add(this.pelTrail);
    this._track(geo, this.trailMat);
  }

  _buildBrandWordmarks() {
    // Top 3 families by share → center / left / right 3D wordmarks.
    const top3 = [...(this.modelGroups || [])]
      .filter((g) => g.share > 0)
      .sort((a, b) => b.share - a.share)
      .slice(0, 3);
    const ROLE_STYLES = [
      {
        role: 'center', color: '#38BDF8', accent: '#BAE6FD', face: 0xe0f2fe, side: 0x0284c7,
        edge: 0x38bdf8, emissive: 0x0ea5e9, wordH: 1.50, numSize: 0.90, numY: -1.16, depth: 0.28, order: 26,
      },
      {
        role: 'left', color: '#818CF8', accent: '#E0E7FF', face: 0xede9fe, side: 0x4f46e5,
        edge: 0x818cf8, emissive: 0x6366f1, wordH: 1.24, numSize: 0.74, numY: -0.98, depth: 0.22, order: 25,
      },
      {
        role: 'right', color: '#2DD4BF', accent: '#CCFBF1', face: 0xccfbf1, side: 0x0f766e,
        edge: 0x2dd4bf, emissive: 0x14b8a6, wordH: 1.24, numSize: 0.74, numY: -0.98, depth: 0.22, order: 25,
      },
    ];
    const specs = top3.map((g, i) => ({
      ...ROLE_STYLES[i],
      id: g.id,
      label: g.en || g.zh || '',
      share: g.share,
    }));

    this._brandEntries = specs.map((sp) => {
      const container = new THREE.Group();
      container.visible = false;
      container.renderOrder = sp.order;

      const wordmark = createBrandWordmark3D(sp.label, {
        height: sp.wordH,
        depth: sp.depth,
        layers: 12,
        color: sp.color,
        accent: sp.accent,
        emissive: 1.05,
        opacity: 0,
        renderOrder: sp.order,
      });
      container.add(wordmark.group);

      const pctText = `${sp.share.toFixed(2)}%`;
      const pctNum = createHeroNumeral(pctText, {
        size: sp.numSize,
        depth: sp.depth * 0.75,
        bevel: 0.020,
        tracking: 0.08,
        faceColor: sp.face,
        sideColor: sp.side,
        edgeColor: sp.edge,
        emissiveColor: sp.emissive,
        emissiveIntensity: 0.58,
        edgeOpacity: 0.92,
        withDust: false,
        envMap: this.ctx.assets?.envMap || null,
      });
      pctNum.group.position.set(0, sp.numY, 0.05);
      pctNum.group.renderOrder = sp.order + 0.5;
      pctNum.faceMat.depthTest = false;
      pctNum.sideMat.depthTest = false;
      pctNum.edgeMat.depthTest = false;
      container.add(pctNum.group);

      this.scene.add(container);
      return { ...sp, container, wordmark, pctNum };
    });

    // Dedicated 3D intro title shown BEFORE the 3 brand wordmarks emerge
    this._introLabel3D = createBrandWordmark3D(
      this.lang === 'en' ? 'Model Family Share' : '模型家族份额比',
      {
        height: 1.28,
        depth: 0.24,
        layers: 12,
        color: '#F59E0B',
        accent: '#FEF3C7',
        emissive: 1.08,
        opacity: 0,
        renderOrder: 28,
      }
    );
    this._introLabel3D.group.visible = false;
    this._introLabelLang = this.lang;
    this.scene.add(this._introLabel3D.group);
  }

  _updateBrandWordmarks(t) {
    if (!this._brandEntries?.length) return;
    // Rebuild 3D intro caption if user toggled language
    if (this._introLabel3D && this._introLabelLang !== this.lang) {
      this.scene.remove(this._introLabel3D.group);
      this._introLabel3D.dispose?.();
      this._introLabel3D = createBrandWordmark3D(
        this.lang === 'en' ? 'Model Family Share' : '模型家族份额比',
        {
          height: 1.28,
          depth: 0.24,
          layers: 12,
          color: '#F59E0B',
          accent: '#FEF3C7',
          emissive: 1.08,
          opacity: 0,
          renderOrder: 28,
        }
      );
      this._introLabelLang = this.lang;
      this.scene.add(this._introLabel3D.group);
    }

    // 3D intro caption '模型家族份额比' appears first (0.28 -> 2.15s) cleanly ahead of brand pop-ins
    if (this._introLabel3D) {
      const iIn = smoothstep(0.28, 0.72, t);
      const iOut = 1 - smoothstep(1.82, 2.32, t);
      const iOp = clamp(iIn * iOut, 0, 1);
      this._introLabel3D.group.visible = iOp > 0.004;
      if (this._introLabel3D.group.visible) {
        const py = lerp(295, 250, smootherstep(0.28, 2.25, t));
        this._pxToWorld(960, py, 21.5, this._vA);
        this._introLabel3D.group.position.copy(this._vA);
        this._introLabel3D.group.scale.setScalar(lerp(0.86, 1.06, smootherstep(0.28, 0.90, t)));
        this._introLabel3D.group.rotation.set(0.03 * Math.cos(t * 1.1), 0.05 * Math.sin(t * 0.9), 0, 'YXZ');
        this._introLabel3D.setOpacity(iOp);
      }
    }

    // Fade smoothly out into the binary-star transition (> 8.55..9.48s)
    const globalOut = 1 - smoothstep(8.55, 9.48, t);
    const Z_DIST = 22.0; // distance from camera at z=50 -> world z=28.0 (cleanly ahead of aurora & pelican)

    for (const b of this._brandEntries) {
      let inOp = 0;
      let px = 960;
      let py = 320;
      let sc = 1.0;
      let rotY = 0;
      let rotX = 0;

      if (b.role === 'center') {
        // Enters gracefully right AFTER the 3D '模型家族份额比' intro title, then crowns top at 7.55s
        inOp = smoothstep(1.55, 2.02, t);
        const dropPop = Math.exp(-Math.pow((t - 2.05) / 0.24, 2)) * 0.12
          + Math.exp(-Math.pow((t - 2.95) / 0.22, 2)) * 0.06;
        const liftU = smootherstep(3.35, 5.20, t);
        px = 960;
        py = lerp(475, 290, liftU);
        sc = lerp(1.26, 1.08, liftU) + dropPop;
        rotY = lerp(-0.18, 0.0, smootherstep(1.55, 2.35, t)) + 0.055 * Math.sin(t * 0.85);
        rotX = 0.03 * Math.cos(t * 0.72);
      } else if (b.role === 'left') {
        // Emerges on left wing aligned to transient #3 (5.18s, global 22.43s)
        inOp = smoothstep(4.55, 5.10, t);
        const pop = Math.exp(-Math.pow((t - 5.18) / 0.24, 2)) * 0.12
          + Math.exp(-Math.pow((t - 7.41) / 0.22, 2)) * 0.05;
        const glide = smootherstep(4.55, 5.65, t);
        px = lerp(690, 390, glide);
        py = lerp(520, 505, glide) + Math.sin(t * 1.1 + 0.8) * 6;
        sc = lerp(0.80, 1.04, glide) + pop;
        rotY = 0.20 + 0.04 * Math.sin(t * 0.9 + 1.2);
        rotX = 0.025 * Math.sin(t * 0.75);
      } else if (b.role === 'right') {
        // Emerges on right wing so transient #4 (7.41s, global 24.66s) pops it crisp & full alongside the other two wordmarks at 7.55s!
        inOp = smoothstep(6.65, 7.18, t);
        const pop = Math.exp(-Math.pow((t - 7.41) / 0.24, 2)) * 0.12;
        const glide = smootherstep(6.65, 7.45, t);
        px = lerp(1240, 1530, glide);
        py = lerp(520, 505, glide) + Math.sin(t * 1.1 + 2.4) * 6;
        sc = lerp(0.80, 1.04, glide) + pop;
        rotY = -0.20 + 0.04 * Math.sin(t * 0.9 + 2.8);
        rotX = 0.025 * Math.cos(t * 0.75);
      }

      const op = clamp(inOp * globalOut, 0, 1);
      b.container.visible = op > 0.004;
      if (!b.container.visible) continue;

      this._pxToWorld(px, py, Z_DIST, this._vA);
      b.container.position.copy(this._vA);
      b.container.scale.setScalar(sc);
      b.container.rotation.set(rotX, rotY, 0, 'YXZ');

      b.wordmark.setOpacity(op);
      b.pctNum.update(t, {
        opacity: op,
        reveal: smoothstep(0.0, 0.35, inOp),
        slowTime: t,
        hoverAmp: 0.012,
        sweep: (t * 0.45) % 1,
      });
    }
  }

  _buildComposer() {
    const renderer = this.ctx.renderer;
    const rt = new THREE.WebGLRenderTarget(this.w, this.h, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      stencilBuffer: false,
      samples: renderer.capabilities?.isWebGL2 ? Math.min(4, renderer.capabilities.maxSamples || 4) : 0,
    });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.setPixelRatio(1);
    this.composer.setSize(this.w, this.h);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(this.w, this.h), 0.24, 0.42, 0.96);
    this.composer.addPass(this.bloomPass);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  // -------------------------------------------------------------------------
  // Ultra-clean borderless cinema HUD (ZERO boxes, ZERO cards over black hole)
  // -------------------------------------------------------------------------
  _buildHUD() {
    const css = `
      .bh-root, .bh-root * { box-sizing: border-box; }
      .bh-root { font-family: 'Inter', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif; color: #F8FBFF; }
      .bh-mono { font-variant-numeric: tabular-nums; }

      .bh-title-halo {
        position: absolute; left: 960px; top: 158px; width: 620px; height: 150px;
        transform: translate(-50%, -50%); pointer-events: none; opacity: 0;
        background: radial-gradient(closest-side ellipse at center, rgba(2,5,14,0.82) 0%, rgba(2,6,16,0.48) 52%, rgba(3,8,20,0.0) 100%);
      }
      .bh-title-wrap { position: absolute; left: 700px; top: 118px; width: 520px; text-align: center; pointer-events: none; opacity: 0; }
      .bh-rule { width: 68px; height: 1.5px; margin: 12px auto 0; background: linear-gradient(90deg, rgba(255,200,110,0), rgba(255,214,136,0.88), rgba(255,200,110,0)); }

      /* Borderless airy single-row spectral legend floating cleanly near top edge */
      .bh-legend-wrap {
        position: absolute; left: 0; right: 0; top: 54px;
        display: flex; flex-direction: column; align-items: center; gap: 6px;
        pointer-events: none; opacity: 0;
      }
      .bh-legend-eyebrow {
        font-size: 11.5px; font-weight: 600; letter-spacing: 0.24em; text-transform: uppercase;
        color: rgba(214, 230, 255, 0.72);
        text-shadow: 0 1px 10px rgba(2, 6, 18, 0.96);
      }
      .bh-legend-row {
        display: flex; flex-direction: row; align-items: center; justify-content: center; gap: 28px;
        padding: 0 36px;
      }
      .bh-leg-item {
        display: flex; align-items: center; gap: 8px;
        white-space: nowrap;
        text-shadow: 0 1px 12px rgba(2, 6, 18, 0.98), 0 0 22px rgba(2, 6, 18, 0.85);
      }
      .bh-leg-dot {
        width: 9px; height: 9px; border-radius: 50%; flex: none;
      }
      .bh-leg-name {
        font-size: 13.5px; font-weight: 600; letter-spacing: 0.03em; color: rgba(244, 248, 255, 0.92);
      }
      .bh-leg-pct {
        font-size: 13px; font-weight: 700; letter-spacing: 0.02em; font-variant-numeric: tabular-nums;
      }

      /* Discreet borderless bottom-right footnote (strictly clear of center subtitles) */
      .bh-footnote {
        position: absolute; right: 48px; bottom: 72px;
        font-size: 13px; font-weight: 500; letter-spacing: 0.06em;
        color: rgba(235, 243, 255, 0.94);
        font-variant-numeric: tabular-nums;
        text-shadow: 0 1px 10px rgba(2, 6, 18, 0.98);
        pointer-events: none; opacity: 0; white-space: nowrap;
      }
      .bh-fn-hi { color: rgba(253, 224, 138, 0.98); font-weight: 700; }
      .bh-fn-sep { margin: 0 8px; color: rgba(196, 214, 248, 0.62); }

      /* Refined lensing focus puzzle banner */
      .bh-phase { position: absolute; left: 700px; width: 520px; text-align: center; pointer-events: none; opacity: 0; }
      .bh-phase .bi-en { text-shadow: 0 1px 8px rgba(2,6,18,0.98), 0 0 16px rgba(2,6,18,0.85) !important; }
      .bh-puzzle-txt-wrap { display: flex; justify-content: center; }
      .bh-puzzle-sub {
        margin: 10px auto 0; display: flex; align-items: center; justify-content: center; gap: 14px;
        width: 492px; padding: 7px 14px; border-radius: 999px;
        background: radial-gradient(closest-side, rgba(4,10,24,0.86) 30%, rgba(4,10,24,0.54) 78%, rgba(4,10,24,0.16) 100%);
      }
      .bh-lock-box { flex: 1; max-width: 210px; text-align: left; }
      .bh-lock-lbl { font-size: 12.5px; font-weight: 700; color: #FFE0A8; letter-spacing: 0.05em; margin-bottom: 4px; }
      .bh-lock-track { height: 5px; border-radius: 4px; background: rgba(255,255,255,0.13); overflow: hidden; }
      .bh-lock-fill { height: 100%; width: 0%; border-radius: 4px; background: linear-gradient(90deg, #59E3FF, #FFD166); box-shadow: 0 0 10px rgba(255,209,102,0.65); }
      .bh-auto-btn {
        pointer-events: auto; cursor: pointer; border: 1px solid rgba(255, 205, 116, 0.72);
        background: linear-gradient(180deg, rgba(44,30,12,0.92), rgba(20,16,12,0.94));
        color: #FFE2A8; border-radius: 999px; padding: 5px 15px 6px;
        box-shadow: 0 0 20px rgba(255,190,92,0.26), inset 0 1px 0 rgba(255,232,180,0.25);
        min-width: 150px; font-family: inherit;
      }
      .bh-auto-btn:hover { background: linear-gradient(180deg, rgba(68,44,14,0.95), rgba(32,22,12,0.96)); }
      .bh-auto-btn .bi-zh { font-size: 14px !important; color: #FFE6B8 !important; text-shadow: none !important; }
      .bh-auto-btn .bi-en { font-size: 9.5px !important; letter-spacing: 0.14em !important; color: rgba(255,224,170,0.78) !important; }
      .bh-auto-btn .bi-stack { gap: 1px !important; }

      .bh-guide { position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; pointer-events: none; overflow: visible; }
      .bh-focus { position: absolute; left: 0; top: 0; width: 0; height: 0; opacity: 0; pointer-events: none; }
      .bh-focus svg { filter: drop-shadow(0 0 7px rgba(255,196,90,0.55)); }
      .bh-reticle { position: absolute; left: 0; top: 0; width: 0; height: 0; opacity: 0; pointer-events: none; }
      .bh-reticle svg { filter: drop-shadow(0 0 8px currentColor); }
      .bh-focus-lbl-pill {
        position: absolute; left: 50%; top: 72px; transform: translateX(-50%);
        background: rgba(4, 10, 24, 0.78); border-radius: 12px; padding: 4px 11px; white-space: nowrap;
      }
      .bh-focus-lbl-pill .bi-zh { font-size: 13px !important; color: #FFE0A6 !important; }
      .bh-focus-lbl-pill .bi-en { font-size: 9px !important; }
    `;
    const style = document.createElement('style');
    style.textContent = css;
    this.root.appendChild(style);
    this._styleEl = style;

    // 0. Opening title high above photon ring
    const titleHalo = document.createElement('div');
    titleHalo.className = 'bh-title-halo';
    this.root.appendChild(titleHalo);
    this._titleHalo = titleHalo;

    const titleEl = document.createElement('div');
    titleEl.className = 'bh-title-wrap';
    titleEl.innerHTML = `
      ${this._bi('引力黑洞', 'GRAVITY SINGULARITY', { zhSize: 40, enSize: 17 })}
      <div class="bh-rule"></div>
    `;
    this.root.appendChild(titleEl);
    this._titleEl = titleEl;

    // 1. Minimalist borderless single-row Aurora Spectral Legend
    const legWrap = document.createElement('div');
    legWrap.className = 'bh-legend-wrap';
    const eyebrow = document.createElement('div');
    eyebrow.className = 'bh-legend-eyebrow';
    legWrap.appendChild(eyebrow);

    const row = document.createElement('div');
    row.className = 'bh-legend-row';
    this._legNameEls = [];
    // Legend stays focused on the Top 3 model families by share (same three as the 3D wordmarks)
    const legendOrder = [...this.modelGroups]
      .filter((m) => m.share > 0)
      .sort((a, b) => b.share - a.share)
      .slice(0, 3);
    for (const m of legendOrder) {
      const item = document.createElement('div');
      item.className = 'bh-leg-item';
      const dot = document.createElement('span');
      dot.className = 'bh-leg-dot';
      const barW = Math.round(6 + 10 * (m.shareNorm ?? 0.5));
      dot.style.width = `${barW}px`;
      dot.style.height = `${Math.round(5 + 5 * (m.shareNorm ?? 0.5))}px`;
      dot.style.borderRadius = '999px';
      dot.style.background = `linear-gradient(90deg, ${m.colA} 0%, ${m.colB} 100%)`;
      dot.style.boxShadow = `0 0 8px ${m.colB}, 0 0 16px ${m.colA}AA`;
      const nameEl = document.createElement('span');
      nameEl.className = 'bh-leg-name';
      const pctEl = document.createElement('span');
      pctEl.className = 'bh-leg-pct';
      pctEl.style.color = m.colB;
      pctEl.textContent = `${m.share.toFixed(2)}%`;
      item.appendChild(dot);
      item.appendChild(nameEl);
      item.appendChild(pctEl);
      row.appendChild(item);
      this._legNameEls.push({ el: nameEl, group: m });
    }
    legWrap.appendChild(row);
    this.root.appendChild(legWrap);
    this._legWrap = legWrap;
    this._legEyebrow = eyebrow;

    // 2. Discreet borderless bottom-right data footnote (t in [4.2, 9.8])
    const footnote = document.createElement('div');
    footnote.className = 'bh-footnote';
    this.root.appendChild(footnote);
    this._footnote = footnote;

    // 3. Puzzle banner (10.5 - 14.3s)
    const pb = document.createElement('div');
    pb.className = 'bh-phase';
    pb.style.top = '118px';
    pb.innerHTML = `
      <div class="bh-puzzle-txt-wrap" data-bh="puzzleTitle"></div>
      <div class="bh-puzzle-sub">
        <div class="bh-lock-box">
          <div class="bh-lock-lbl" data-u="lockLbl">锁定 0%</div>
          <div class="bh-lock-track"><div class="bh-lock-fill" data-bh="lockFill"></div></div>
        </div>
        <button type="button" class="puzzle-auto-btn hud-interactive bh-auto-btn" data-bh="autoBtn"></button>
      </div>
    `;
    this.root.appendChild(pb);
    this._pb = pb;
    const autoBtn = pb.querySelector('[data-bh="autoBtn"]');
    autoBtn.innerHTML = this._bi('自动对准焦点', 'AUTO-ALIGN', { zhSize: 14, enSize: 9.5 });
    autoBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
    autoBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.triggerSolve(true);
    });

    // Guide SVG overlay
    const svgNS = 'http://www.w3.org/2000/svg';
    const guide = document.createElementNS(svgNS, 'svg');
    guide.setAttribute('class', 'bh-guide');
    guide.setAttribute('viewBox', '0 0 1920 1080');
    guide.innerHTML = `
      <line data-bh="guideBg" x1="0" y1="0" x2="0" y2="0" stroke="rgba(3,8,20,0.86)" stroke-width="7" stroke-dasharray="7 9" opacity="0" stroke-linecap="round"></line>
      <line data-bh="guide" x1="0" y1="0" x2="0" y2="0" stroke="#FFD77A" stroke-width="2.8" stroke-dasharray="7 9" opacity="0" stroke-linecap="round"></line>
      <g data-bh="shockG" opacity="0"><circle data-bh="shockCircle" cx="0" cy="0" r="40" fill="none" stroke="#FFD166" stroke-width="2.5"></circle></g>
    `;
    this.root.appendChild(guide);

    // Golden focus beacon
    const focus = document.createElement('div');
    focus.className = 'bh-focus';
    focus.innerHTML = `
      <svg width="190" height="190" viewBox="-95 -95 190 190" style="position:absolute;left:-95px;top:-95px;overflow:visible">
        <defs>
          <radialGradient id="bhFocusHaloG" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="rgba(4,9,22,0.68)"/>
            <stop offset="65%" stop-color="rgba(4,9,22,0.42)"/>
            <stop offset="100%" stop-color="rgba(4,9,22,0)"/>
          </radialGradient>
        </defs>
        <circle cx="0" cy="0" r="74" fill="url(#bhFocusHaloG)"/>
        <circle data-bh="focusHintRing" cx="0" cy="0" r="68" fill="none" stroke="#FFE08A" stroke-width="2.4" opacity="0"/>
        <circle cx="0" cy="0" r="55" fill="rgba(4,10,22,0.34)" stroke="rgba(4,9,20,0.86)" stroke-width="5"/>
        <circle data-bh="focusPulse" cx="0" cy="0" r="44" fill="none" stroke="#FFCF6E" stroke-width="1.8" opacity="0.9"/>
        <circle data-bh="focusDash" cx="0" cy="0" r="56" fill="none" stroke="#FFBE5C" stroke-width="2.2" stroke-dasharray="7 8"/>
        <polygon points="0,-20 20,0 0,20 -20,0" fill="rgba(255,196,92,0.30)" stroke="#FFE29C" stroke-width="2.4"/>
        <line x1="-32" y1="0" x2="-12" y2="0" stroke="#FFE29C" stroke-width="1.8"/>
        <line x1="12" y1="0" x2="32" y2="0" stroke="#FFE29C" stroke-width="1.8"/>
        <line x1="0" y1="-32" x2="0" y2="-12" stroke="#FFE29C" stroke-width="1.8"/>
        <line x1="0" y1="12" x2="0" y2="32" stroke="#FFE29C" stroke-width="1.8"/>
      </svg>
      <div class="bh-focus-lbl-pill" data-bh="focusLblPill"></div>
    `;
    this.root.appendChild(focus);

    // Cyan reticle
    const ret = document.createElement('div');
    ret.className = 'bh-reticle';
    ret.innerHTML = `
      <svg width="170" height="170" viewBox="-85 -85 170 170" style="position:absolute;left:-85px;top:-85px;overflow:visible">
        <circle cx="0" cy="0" r="58" fill="none" stroke="rgba(4,10,22,0.72)" stroke-width="6"/>
        <circle data-bh="retRing" cx="0" cy="0" r="40" fill="none" stroke="#59E3FF" stroke-width="2.6"/>
        <g data-bh="retSpin" stroke="#59E3FF" stroke-width="2.4" stroke-linecap="round">
          <line x1="0" y1="-58" x2="0" y2="-44"/><line x1="0" y1="44" x2="0" y2="58"/>
          <line x1="-58" y1="0" x2="-44" y2="0"/><line x1="44" y1="0" x2="58" y2="0"/>
        </g>
        <circle data-bh="retInner" cx="0" cy="0" r="22" fill="none" stroke="currentColor" stroke-width="2" opacity="0.85"/>
        <circle cx="0" cy="0" r="3" fill="currentColor"/>
      </svg>
    `;
    this.root.appendChild(ret);

    const q = (sel) => this.root.querySelector(sel);
    this._ui = {
      puzzleTitle: q('[data-bh="puzzleTitle"]'),
      lockLbl: q('[data-u="lockLbl"]'),
      lockFill: q('[data-bh="lockFill"]'),
      guide: q('[data-bh="guide"]'),
      guideBg: q('[data-bh="guideBg"]'),
      shockG: q('[data-bh="shockG"]'),
      shockCircle: q('[data-bh="shockCircle"]'),
      focus,
      focusHintRing: q('[data-bh="focusHintRing"]'),
      focusPulse: q('[data-bh="focusPulse"]'),
      focusDash: q('[data-bh="focusDash"]'),
      focusLblPill: q('[data-bh="focusLblPill"]'),
      reticle: ret,
      retRing: q('[data-bh="retRing"]'),
      retInner: q('[data-bh="retInner"]'),
      retSpin: q('[data-bh="retSpin"]'),
      autoBtn,
    };
  }

  _refreshStaticText() {
    const en = this.lang === 'en';
    setText(
      this._legEyebrow,
      en ? 'TOP 3 MODEL FAMILIES · DETAIL SHARE' : 'TOP 3 模型家族 · 详单份额'
    );
    for (const item of this._legNameEls || []) {
      setText(item.el, en ? item.group.en : item.group.zh);
    }
    // U0-3 / U2-1: Remove cache hit rate display completely
    this._footnote.textContent = '';
    this._footnote.style.display = 'none';
    this._ui.focusLblPill.innerHTML = this._bi('引力透镜焦点', 'LENSING FOCUS', { zhSize: 13, enSize: 9 });
    this._lastPuzzleTitleKey = '';
  }

  setLang(lang) {
    this.lang = lang === 'en' ? 'en' : 'zh';
    if (this._legEyebrow) this._refreshStaticText();
  }

  // -------------------------------------------------------------------------
  // Deterministic camera / halo / MC1 anchor curves (pure function of local t)
  // -------------------------------------------------------------------------
  _cameraParams(t) {
    const rShadowPx = track(t, T_SHADOW);
    const focalPx = track(t, T_FOCAL);
    const camDist = B_CRIT * Math.sqrt(1 + (focalPx / rShadowPx) ** 2);
    const elev = track(t, T_ELEV) * DEG;
    const tilt = track(t, T_TILT) * DEG;
    const azim = 0.28 * Math.sin(t * 0.26) + 0.12 * Math.sin(t * 0.54);

    const galPx = track(t, T_GALR, true);
    // Delay halo fade-in slightly until black hole pulls back so halos expand strictly OUTSIDE the shadow!
    const haloEnv = smoothstep(1.18, 1.95, t) * (1 - smoothstep(8.75, 9.65, t));
    const haloScale = Math.max(
      (rShadowPx * 1.12) / 135,
      0.72 + 0.28 * smootherstep(1.18, 2.55, t) + 0.05 * Math.sin(Math.max(0, t - 2.2) * 0.55) - 0.34 * smoothstep(8.75, 9.65, t)
    );
    const haloDissolve = smoothstep(8.55, 9.60, t);

    // STRICT astronomical scale separation: NO galaxy spiral arms visible before hyper-scale zoom-out at lt=9.55 (T=26.8s)!
    const galAmp = smoothstep(9.55, 10.65, t);
    const galRatio = clamp(Math.abs(Math.sin(elev)), 0.34, 0.90);
    const galSpin = 0.16 * t + 0.12 * Math.sin(t * 0.34);

    // Hyper-scale zoom-out warp pulse (peaks sharply across lt=9.75..11.45s ≈ T=27.0..28.7s!)
    const warpProg = clamp((t - 9.35) / 2.65, 0, 1);
    const warpPulse = Math.pow(Math.sin(warpProg * Math.PI), 1.35) * (t >= 9.35 && t <= 12.05 ? 1 : 0);

    const cx = track(t, T_CX);
    const cy = track(t, T_CY);
    const ccx = track(t, T_CCX);
    const ccy = track(t, T_CCY);
    const ccR = track(t, T_CCR);

    const diskOut = track(t, T_DISKOUT);
    const ringPeak = track(t, T_RINGPEAK);
    const coreMelt = smoothstep(10.35, 11.90, t);
    const intensity = (1.0 - 0.14 * haloEnv) * (1.0 - 0.10 * smoothstep(10.8, 12.2, t));
    const solveFlash = t >= BlackHoleScene.solveAt ? Math.exp(-(t - BlackHoleScene.solveAt) * 1.65) : 0;

    // Pixel-exact MC1 crossfade (begins only after zoom-out pulls host galaxy into view; locked 12.10..13.10s!)
    const pairBlend = smootherstep(10.75, 12.20, t);
    const bridge = smootherstep(10.90, 12.15, t);
    const tail = smootherstep(11.00, 12.95, t);
    // Lock exact radii 215->225 (host) and 150->160 (comp) through MC1 window [12.0, 13.10]
    const mc1U = clamp((t - 12.0) / 1.1, 0, 1);
    const pairHostR = t < 12.0 ? lerp(galPx, 215, smoothstep(10.8, 12.0, t)) : lerp(215, 225, mc1U);
    const pairCompR = t < 12.0 ? ccR : lerp(150, 160, mc1U);

    return {
      rShadowPx, camDist, focalPx,
      galWarp: 0.44,
      lensR: clamp(2.4 * rShadowPx, 12, 420),
      elev, azim, tilt,
      ringPeak, diskIn: 2.95, diskOut, intensity,
      flash: solveFlash * 0.72,
      coreMelt,
      starLum: 2.05,
      galPx, galAmp, galRatio, galSpin,
      warpProg, warpPulse,
      cx, cy, ccx, ccy, ccR,
      haloEnv, haloScale, haloDissolve,
      pairBlend, bridge, tail, pairHostR, pairCompR,
    };
  }

  _focusAt(t) {
    const dt = Math.max(0, t - BlackHoleScene.puzzleStart);
    return {
      x: 960 + 114 * Math.sin(dt * 0.95) + 24 * Math.sin(dt * 1.85),
      y: 534 + 66 * Math.sin(dt * 1.25 + 0.42) - 14 * Math.cos(dt * 2.0),
    };
  }

  // Sweeping 3D skiff orbit path framing the luminous aurora halos with parallax
  // t=4.6s: hero close-up lower-left flank showing singularity-skiff & spread wings
  // t=7.6s: sweeping cleanly across lower-right foreground, halos 100% unobstructed
  // t=9.6s: banking dynamically up the right aurora wing
  _pelicanScreenPos(t) {
    const bez = (p0, p1, p2, p3, u) => {
      const iu = 1 - u;
      const a = iu * iu * iu, b = 3 * iu * iu * u, c = 3 * iu * u * u, d = u * u * u;
      return [
        a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
        a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
      ];
    };
    if (t >= 1.55 && t <= 8.55) {
      const raw = clamp((t - 1.55) / 7.0, 0, 1);
      // Segment 1: sweeps gracefully across lower foreground clear of 3D brand wordmarks
      if (raw < 0.60) {
        const u = raw / 0.60;
        const [x, y] = bez([-120, 790], [420, 725], [880, 825], [1405, 760], u);
        const depth = lerp(31, 24.5, Math.sin(u * Math.PI * 0.72)) + 5.5 * u;
        return { x, y, depth, vis: 1, raw };
      } else {
        // Segment 2: arcs out right flank below the right wordmark
        const u = (raw - 0.60) / 0.40;
        const [x, y] = bez([1405, 760], [1600, 745], [1765, 685], [2040, 620], u);
        const depth = lerp(29, 24.5, Math.sin(u * Math.PI)) + 7 * u;
        return { x, y, depth, vis: 1, raw };
      }
    }
    return { x: -340, y: -340, depth: 36, vis: 0, raw: 0 };
  }

  _updatePelican(t) {
    const cur = this._pelicanScreenPos(t);
    const ahead = this._pelicanScreenPos(t + 0.06);
    const onScreen = cur.vis > 0 && cur.x > -120 && cur.x < 2040 && cur.y > -120 && cur.y < 1200;
    this.pelican.group.visible = onScreen;

    if (onScreen) {
      this.pelican.setVehicle?.('singularity-skiff');
      const groupWorld = this._pxToWorld(cur.x, cur.y, cur.depth, this._vA);
      const yOff = this._pxSizeToWorld(44, cur.depth);
      this.pelican.group.position.set(groupWorld.x, groupWorld.y - yOff, groupWorld.z);

      const dx = ahead.x - cur.x;
      const dy = -(ahead.y - cur.y);
      const faceLeft = dx < -1.0;
      const slope = clamp(Math.atan2(dy, Math.abs(dx) + 1.0) * 0.52, -0.62, 0.62);
      this.pelican.group.rotation.set(0, faceLeft ? Math.PI - 0.16 : 0.16, slope, 'YXZ');

      const wingSpread = clamp(0.88 + 0.13 * Math.sin(t * 1.45), 0.78, 1.05);
      this.pelican.update(t, {
        vehicle: 'singularity-skiff',
        speed: 2.8,
        travel: t * 34 + 14 * Math.sin(t * 1.05),
        wingSpread,
        wingFlap: 0.24 + 0.14 * Math.sin(t * 2.2),
        bank: faceLeft ? 0.30 : -0.26,
        pitch: clamp(-Math.atan2(dy, Math.abs(dx) + 22) * 0.34, -0.28, 0.28),
        feetOff: true,
      });
      this._bhWarmLight.intensity = 65;
    } else {
      this.pelican.group.position.set(0, -500, 0);
    }

    // Plasma wake trail
    const posAttr = this.pelTrail.geometry.getAttribute('position');
    const fadeAttr = this.pelTrail.geometry.getAttribute('aFade');
    const arr = posAttr.array;
    const farr = fadeAttr.array;
    const dtBack = 0.022;
    let lastValidX = cur.x, lastValidY = cur.y, lastValidD = cur.depth;
    for (let i = 0; i < this.trailSegs; i++) {
      const tb = t - i * dtBack;
      const a = this._pelicanScreenPos(tb);
      const valid = a.vis > 0 && a.x > -100 && a.y > -110 && a.x < 2020 && a.y < 1180;
      let sx = a.x, sy = a.y, dep = a.depth;
      if (valid) {
        lastValidX = sx; lastValidY = sy; lastValidD = dep;
      } else {
        sx = lastValidX; sy = lastValidY; dep = lastValidD;
      }
      const b = this._pelicanScreenPos(tb + (valid ? 0.04 : -0.04));
      const dx = valid ? (b.x - a.x) : 1;
      const dy = valid ? -(b.y - a.y) : 0;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const pA = this._pxToWorld(sx, sy - 2, dep, this._vB);
      const taper = Math.pow(Math.max(0, 1 - i / (this.trailSegs - 1)), 1.2);
      const vf = valid ? taper * smoothstep(0.0, 0.05, a.raw) * (1 - smoothstep(0.92, 1.0, a.raw)) : 0;
      farr[i * 2] = vf; farr[i * 2 + 1] = vf;
      const wHalfPx = valid ? (1 - i / (this.trailSegs - 1)) * 7.5 + 0.45 : 0.0;
      const wHalfW = this._pxSizeToWorld(wHalfPx, dep);
      arr[i * 6] = pA.x + nx * wHalfW;
      arr[i * 6 + 1] = pA.y + ny * wHalfW;
      arr[i * 6 + 2] = pA.z;
      arr[i * 6 + 3] = pA.x - nx * wHalfW;
      arr[i * 6 + 4] = pA.y - ny * wHalfW;
      arr[i * 6 + 5] = pA.z;
    }
    posAttr.needsUpdate = true;
    fadeAttr.needsUpdate = true;
    const inWake = t >= 1.55 && t <= 9.10;
    this.pelTrail.visible = inWake;
    this.trailMat.uniforms.uAlpha.value = inWake ? smoothstep(1.55, 2.05, t) * (1 - smoothstep(8.35, 9.10, t)) : 0.0;
  }

  update(t, dt, state = {}) {
    if (this._disposed) return;
    this._lastDt = dt;
    if (t < BlackHoleScene.puzzleStart - 0.05 || t < this._lastT - 0.5) {
      this._solveLatched = false;
    }
    this._lastT = t;

    const puzzle = state.puzzle || {};
    const isCinema = state.mode !== 'interactive';
    const cp = this._cameraParams(t);
    this._cp = cp;

    // 1. Gargantua ray-traced backdrop uniforms
    this.bgQuad.visible = cp.pairBlend < 0.998;
    if (this.bgQuad.visible) {
      const gu = this.gargaMat.uniforms;
      gu.uTime.value = t;
      gu.uCenter.value.set(cp.cx / 1920, 1 - cp.cy / 1080);
      gu.uFocalPx.value = cp.focalPx;
      gu.uCamDist.value = cp.camDist;
      gu.uElev.value = cp.elev;
      gu.uAzim.value = cp.azim;
      gu.uTilt.value = cp.tilt;
      gu.uShadowPx.value = cp.rShadowPx;
      gu.uRingPeak.value = cp.ringPeak;
      gu.uDiskIn.value = cp.diskIn;
      gu.uDiskOut.value = cp.diskOut;
      gu.uIntensity.value = cp.intensity;
      gu.uFlash.value = cp.flash;
      gu.uCoreMelt.value = cp.coreMelt;
      gu.uStarLum.value = cp.starLum;
      gu.uGalAmp.value = cp.galAmp;
      gu.uGalPx.value = cp.galPx;
      gu.uGalRatio.value = cp.galRatio;
      gu.uGalSpin.value = cp.galSpin;
      gu.uGalWarp.value = cp.galWarp;
      gu.uLensR.value = cp.lensR;
    }

    // 2. Volumetric Aurora Plasma Spectral Halos (back + front passes)
    const haloVis = cp.haloEnv > 0.002;
    this.auroraBackMesh.visible = haloVis;
    this.auroraFrontMesh.visible = haloVis;
    if (haloVis) {
      for (const mat of [this.auroraBackMat, this.auroraFrontMat]) {
        const au = mat.uniforms;
        au.uTime.value = t;
        au.uAlpha.value = cp.haloEnv;
        au.uScale.value = cp.haloScale;
        au.uShadowPx.value = cp.rShadowPx;
        au.uTilt.value = cp.tilt;
        au.uElev.value = cp.elev;
        au.uDissolve.value = cp.haloDissolve;
        au.uOrigin.value.set(cp.cx, cp.cy);
      }
    }

    // 2B. Hyper-Scale Zoom-Out Warp VFX (radial star streaks & metric expansion rings across 26.6–29.4s)
    if (this.warpZoomMesh) {
      const warpVis = cp.warpPulse > 0.005;
      this.warpZoomMesh.visible = warpVis;
      if (warpVis) {
        const wu = this.warpZoomMat.uniforms;
        wu.uTime.value = t;
        wu.uPulse.value = cp.warpPulse;
        wu.uProg.value = cp.warpProg;
        wu.uOrigin.value.set(cp.cx, cp.cy);
      }
    }

    // 3. Pixel-matched MC1 twin galaxy layer (host (800,565) & companion (1120,475))
    const pairVis = cp.pairBlend > 0.002;
    this.mc1PairMesh.visible = pairVis;
    if (pairVis) {
      const pu = this.mc1PairMat.uniforms;
      pu.uTime.value = t;
      pu.uAlpha.value = cp.pairBlend;
      pu.uHostC.value.set(cp.cx - 960, cp.cy - 540);
      pu.uCompC.value.set(cp.ccx - 960, cp.ccy - 540);
      pu.uHostR.value = cp.pairHostR;
      pu.uCompR.value = cp.pairCompR;
      pu.uAxisAng.value = -0.274; // exact -15.7° axis angle
      pu.uBridge.value = cp.bridge;
      pu.uTail.value = cp.tail;
    }

    // Dynamic bloom tuning: crisp obsidian horizon & gold photon ring with jewel-like aurora glow
    if (this.bloomPass) {
      const auroraLift = cp.haloEnv;
      this.bloomPass.strength = lerp(0.22 + 0.04 * auroraLift, 0.19, cp.pairBlend);
      this.bloomPass.radius = lerp(0.38 + 0.06 * auroraLift, 0.34, cp.pairBlend);
      this.bloomPass.threshold = lerp(0.96 - 0.06 * auroraLift, 1.02, cp.pairBlend);
    }

    // 4. Pelican on singularity-skiff + 3 brand 3D wordmarks
    this._updatePelican(t);
    this._updateBrandWordmarks(t);

    // 5. Minimalist HUD opacity envelopes (soften legend slightly so 3D brands own the stage)
    const titleOp = smoothstep(0.05, 0.35, t) * (1 - smoothstep(0.68, 1.02, t));
    this._titleEl.style.opacity = titleOp.toFixed(3);
    this._titleHalo.style.opacity = (titleOp * 0.90).toFixed(3);

    const legOp = 0.72 * smoothstep(2.05, 2.65, t) * (1 - smoothstep(8.35, 9.15, t));
    this._legWrap.style.opacity = legOp.toFixed(3);

    // U0-3 / U2-1: Cache hit rate footnote completely disabled
    this._footnote.style.opacity = '0';
    this._footnote.style.display = 'none';

    // 6. Interactive lensing focus puzzle
    this._updateHUDAndPuzzle(t, dt, state, isCinema, puzzle);
  }

  _updateHUDAndPuzzle(t, dt, state, isCinema, puzzle) {
    const u = this._ui;
    const ps = BlackHoleScene.puzzleStart;
    const sa = BlackHoleScene.solveAt;
    const endUI = 12.15;

    const pointer = state.pointer || {};
    if (typeof pointer.down === 'boolean' && !this._customPointer) this._pointerDown = pointer.down;

    const puzzleActive = !isCinema && puzzle.active && !puzzle.solved && !this._solveLatched;
    const solvedState = puzzle.solved || this._solveLatched || (isCinema && t >= sa);

    const focus = this._focusAt(t);
    this._focusScreen = focus;

    // Autoplay / cinema mode: hide ALL interactive puzzle UI chrome completely!
    // Keep only the pure-visual cinematic lensing shockwave pulse inside the black hole at solveAt.
    if (isCinema) {
      this._puzzleWasActive = false;
      this._pb.style.opacity = '0';
      this._pb.style.display = 'none';
      this._pb.style.pointerEvents = 'none';
      u.autoBtn.style.display = 'none';
      u.autoBtn.style.pointerEvents = 'none';
      u.focus.style.opacity = '0';
      u.focus.style.display = 'none';
      u.focus.style.pointerEvents = 'none';
      u.focusHintRing.setAttribute('opacity', '0');
      u.reticle.style.opacity = '0';
      u.reticle.style.display = 'none';
      u.reticle.style.pointerEvents = 'none';
      u.guide.setAttribute('opacity', '0');
      u.guideBg.setAttribute('opacity', '0');

      let shockOp = 0, shockR = 40;
      if (t >= sa && t < sa + 0.78) {
        const p = (t - sa) / 0.78;
        shockR = 45 + 310 * (1 - Math.pow(1 - p, 2.5));
        shockOp = Math.pow(1 - p, 1.6) * 0.56;
      }
      u.shockG.setAttribute('opacity', shockOp.toFixed(3));
      u.shockCircle.setAttribute('cx', focus.x.toFixed(1));
      u.shockCircle.setAttribute('cy', focus.y.toFixed(1));
      u.shockCircle.setAttribute('r', shockR.toFixed(1));
      return;
    }

    // Restore interactive puzzle DOM visibility when in interactive mode
    this._pb.style.display = '';
    u.focus.style.display = '';
    u.reticle.style.display = '';

    const showPuzzleUI = puzzleActive || (puzzle.solved && t < endUI);

    let rx = this._reticle.x;
    let ry = this._reticle.y;
    let lockPct = 0;

    if (showPuzzleUI) {
      if (puzzleActive) {
        if (!this._puzzleWasActive) {
          this._reticleTarget.x = clamp(focus.x + 225, 760, 1160);
          this._reticleTarget.y = clamp(focus.y - 115, 330, 655);
          this._reticle.x = this._reticleTarget.x;
          this._reticle.y = this._reticleTarget.y;
          this._holdTime = 0;
        }
        if (pointer.down && typeof pointer.x === 'number') {
          this._reticleTarget.x = clamp(pointer.x, 700, 1220);
          this._reticleTarget.y = clamp(pointer.y, 310, 670);
        }
        const k = dt > 0 ? 1 - Math.exp(-Math.min(dt, 0.05) * 18) : 1;
        this._reticle.x += (this._reticleTarget.x - this._reticle.x) * k;
        this._reticle.y += (this._reticleTarget.y - this._reticle.y) * k;
        const dNow = Math.hypot(this._reticle.x - focus.x, this._reticle.y - focus.y);
        if (dNow < 38 && (pointer.down || this._followPointer || dNow < 26)) {
          this._holdTime += Math.max(0, dt);
          if (this._holdTime >= 0.35 && dt > 0) this.triggerSolve(false);
        } else {
          this._holdTime = Math.max(0, this._holdTime - Math.max(0, dt) * 2.5);
        }
      } else {
        const snapK = dt > 0 ? clamp(dt * 14, 0, 1) : 1;
        this._reticle.x += (focus.x - this._reticle.x) * snapK;
        this._reticle.y += (focus.y - this._reticle.y) * snapK;
      }
      rx = this._reticle.x; ry = this._reticle.y;
      lockPct = puzzle.solved || this._solveLatched ? 1 : clamp(1 - Math.hypot(rx - focus.x, ry - focus.y) / 300, 0, 1);
    }
    this._puzzleWasActive = puzzleActive;

    const bannerVis = puzzleActive || (puzzle.solved && t < endUI - 0.1);
    const bannerOp = bannerVis ? (1 - smoothstep(endUI - 0.55, endUI - 0.1, t)) : 0;
    this._pb.style.opacity = bannerOp.toFixed(3);
    this._pb.style.pointerEvents = 'none';
    u.autoBtn.style.display = bannerVis && !puzzle.solved && !this._solveLatched ? 'block' : 'none';
    u.autoBtn.style.pointerEvents = bannerVis && puzzleActive ? 'auto' : 'none';

    const lockedNow = puzzle.solved || this._solveLatched;
    const titleKey = lockedNow ? `pzt_lock_${this.lang}` : `pzt_align_${this.lang}`;
    if (this._lastPuzzleTitleKey !== titleKey) {
      this._lastPuzzleTitleKey = titleKey;
      u.puzzleTitle.innerHTML = lockedNow
        ? this._bi('引力焦点已锁定', 'SINGULARITY FOCUS LOCKED', { zhSize: 22, enSize: 12 })
        : this._bi('准星对准引力透镜焦点', 'ALIGN RETICLE TO FOCUS', { zhSize: 22, enSize: 12 });
    }
    const lockInt = Math.round(lockPct * 100);
    setText(u.lockLbl, `${this.lang === 'en' ? 'Lock' : '锁定'} ${lockInt}%`);
    u.lockFill.style.width = `${(lockPct * 100).toFixed(1)}%`;

    const beaconOp = showPuzzleUI ? (1 - smoothstep(endUI - 0.6, endUI, t)) : 0;
    u.focus.style.opacity = beaconOp.toFixed(3);
    u.focus.style.transform = `translate3d(${focus.x.toFixed(1)}px, ${focus.y.toFixed(1)}px, 0)`;

    const hint = Math.max(puzzle.hint || 0, puzzle.idleSec !== undefined ? clamp((puzzle.idleSec - 6) / 2, 0, 1) : 0);
    const hintActive = puzzleActive ? hint : 0;
    u.focusHintRing.setAttribute('r', (60 + ((t * 0.85) % 1) * 38).toFixed(1));
    u.focusHintRing.setAttribute('opacity', (hintActive * (1 - ((t * 0.85) % 1)) * 0.9).toFixed(3));
    u.focusPulse.setAttribute('r', (44 - lockPct * 6 + Math.sin(t * 4.4) * 3).toFixed(1));
    u.focusDash.setAttribute('transform', `rotate(${((t * 28) % 360).toFixed(1)})`);
    u.focusDash.setAttribute('stroke', lockedNow ? '#FFD166' : '#FFBE5C');

    const retOp = (puzzleActive || puzzle.solved) && t < endUI
      ? (1 - smoothstep(endUI - 0.55, endUI, t))
      : 0;
    u.reticle.style.opacity = retOp.toFixed(3);
    u.reticle.style.transform = `translate3d(${rx.toFixed(1)}px, ${ry.toFixed(1)}px, 0)`;
    const col = lockedNow ? '#FFD166' : (lockPct > 0.74 ? '#FFBE5C' : '#59E3FF');
    u.reticle.style.color = col;
    u.retRing.setAttribute('stroke', col);
    u.retSpin.setAttribute('stroke', col);
    u.retSpin.setAttribute('transform', `rotate(${((t * 34) % 360).toFixed(1)})`);
    u.retInner.setAttribute('r', (24 - lockPct * 10).toFixed(1));

    const dFocus = Math.hypot(rx - focus.x, ry - focus.y);
    const showGuide = puzzleActive && hintActive > 0.05 && dFocus > 85;
    u.guide.setAttribute('opacity', showGuide ? (hintActive * 0.98).toFixed(3) : '0');
    u.guideBg.setAttribute('opacity', showGuide ? (hintActive * 0.85).toFixed(3) : '0');
    if (showGuide) {
      for (const line of [u.guide, u.guideBg]) {
        line.setAttribute('x1', rx.toFixed(1)); line.setAttribute('y1', ry.toFixed(1));
        line.setAttribute('x2', focus.x.toFixed(1)); line.setAttribute('y2', focus.y.toFixed(1));
      }
      u.guide.setAttribute('stroke-dashoffset', (-t * 44).toFixed(1));
    }

    let shockOp = 0, shockR = 40;
    if (t >= sa && t < sa + 1.25) {
      const p = (t - sa) / 1.25;
      shockR = 45 + 320 * (1 - Math.pow(1 - p, 2.5));
      shockOp = (1 - p) * 0.85;
    } else if (solvedState && this._solveAge >= 0 && this._solveAge < 1.1) {
      const p = this._solveAge / 1.1;
      shockR = 45 + 290 * p;
      shockOp = (1 - p) * 0.8;
    }
    u.shockG.setAttribute('opacity', shockOp.toFixed(3));
    u.shockCircle.setAttribute('cx', focus.x.toFixed(1));
    u.shockCircle.setAttribute('cy', focus.y.toFixed(1));
    u.shockCircle.setAttribute('r', shockR.toFixed(1));
  }

  triggerSolve(fromAuto = true) {
    if (this._solveLatched) return false;
    this._solveLatched = true;
    this._solveAge = 0;
    if (this._lastDt > 0) {
      try { this.ctx.playSfx('warp', 0.85); } catch (_) {}
    }
    try { this.ctx.onPuzzleSolved(); } catch (_) {}
    void fromAuto;
    return true;
  }

  onPointerDown(x, y) {
    if (x === undefined || y === undefined) return;
    this._customPointer = true;
    this._pointerDown = true;
    this._reticleTarget.x = clamp(x, 700, 1220);
    this._reticleTarget.y = clamp(y, 310, 670);
  }

  onPointerMove(x, y) {
    if (x === undefined || y === undefined) return;
    this._customPointer = true;
    this._reticleTarget.x = clamp(x, 700, 1220);
    this._reticleTarget.y = clamp(y, 310, 670);
    if (!this._pointerDown) this._followPointer = true;
  }

  onPointerUp() {
    this._pointerDown = false;
  }

  onKeyDown(key) {
    const step = 22;
    const t = this._reticleTarget;
    if (key === 'ArrowLeft') { t.x = clamp(t.x - step, 700, 1220); this._customPointer = true; return true; }
    if (key === 'ArrowRight') { t.x = clamp(t.x + step, 700, 1220); this._customPointer = true; return true; }
    if (key === 'ArrowUp') { t.y = clamp(t.y - step, 310, 670); this._customPointer = true; return true; }
    if (key === 'ArrowDown') { t.y = clamp(t.y + step, 310, 670); this._customPointer = true; return true; }
    return false;
  }

  resize(w, h) {
    if (w === this.w && h === this.h && this._sizeInit) return;
    this._sizeInit = true;
    if (this.composer) {
      this.composer.setPixelRatio(1);
      this.composer.setSize(this.w, this.h);
    }
    if (this.camera) {
      this.camera.aspect = this.w / this.h;
      this.camera.updateProjectionMatrix();
    }
  }

  render(t, dt) {
    if (this._disposed) return;
    const r = this.ctx.renderer;
    r.toneMappingExposure = 0.82;
    if (this._solveLatched && this._lastDt > 0) {
      this._solveAge = (this._solveAge || 0) + Math.min(dt || 0, 0.05);
    }
    const cp = this._cp || this._cameraParams(t);
    if (cp.pairBlend < 0.998) {
      this._renderStarSky(cp);
      r.setRenderTarget(this.gargaRT);
      r.render(this.gargaScene, this.gargaCam);
      r.setRenderTarget(null);
    }
    this.composer.render(dt || 1 / 60);
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    for (const b of this._brandEntries || []) {
      b.wordmark?.dispose?.();
      b.pctNum?.dispose?.();
    }
    this._introLabel3D?.dispose?.();
    for (const m of this._trackedMats) m.dispose?.();
    for (const g of this._trackedGeos) g.dispose?.();
    try { this.pelican?.dispose?.(); } catch (_) {}
    this.gargaRT?.dispose?.();
    this.starRT?.dispose?.();
    this.noiseTex?.dispose?.();
    this.bloomPass?.dispose?.();
    this.composer?.dispose?.();
    this.root.remove();
  }
}

export default BlackHoleScene;

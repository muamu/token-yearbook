import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import {
  mulberry32,
  clamp,
  lerp,
  smoothstep,
  smootherstep,
  createGlowTexture,
  makeComposer,
} from '../shared/visual-kit.js';
import { createPelicanRig } from '../shared/pelican.js';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const ALPHA_LABELS = ['α', 'β', 'γ'];

// ---- Project display layer: purely derived from data/yearbook.json projects[] ----
// Optional per-project display names: zh / en (fallback: name). Never mutates the source data.
function normalizeProject(p) {
  return {
    name: p.name || '',
    zh: p.zh || '',
    en: p.en || '',
    total: Number(p.total) || 0,
    calls: Number(p.calls) || 0,
    sessions: Number(p.sessions) || 0,
    origin: p.origin || '',
  };
}

function aggregateDisplayProjects(rawProjects) {
  return (rawProjects || [])
    .filter((p) => p && p.name)
    .map(normalizeProject)
    .sort((a, b) => b.total - a.total);
}

function displayProjectName(proj, lang = 'zh') {
  if (proj && typeof proj === 'object') {
    const zh = proj.zh || proj.en || proj.name || '';
    const en = proj.en || proj.zh || proj.name || '';
    return lang === 'en' ? en : zh;
  }
  return String(proj || '');
}

// ---- 3 glowing Star-Ring Portals (visual specs are positional; the top-3 projects by total own them) ----
// Global anchors: Portal 1 @ 34.80–38.60s (check 36.5s / local 6.15s)
//                 Portal 2 @ 38.60–42.40s (check 40.5s / local 10.15s)
//                 Portal 3 @ 42.40–46.20s (check 44.5s / local 14.15s)
const PORTAL_SPECS = [
  {
    t0: 4.45,
    t1: 8.25,
    colA: '#FFB84D',
    colB: '#FFE4A3',
    rgb: [1.0, 0.72, 0.30],
    tiltX: 0.14,
    tiltY: -0.18,
  },
  {
    t0: 8.25,
    t1: 12.05,
    colA: '#FF5C8A',
    colB: '#FFC2D6',
    rgb: [1.0, 0.36, 0.54],
    tiltX: -0.06,
    tiltY: 0.12,
  },
  {
    t0: 12.05,
    t1: 15.85,
    colA: '#38E1FF',
    colB: '#C8F6FF',
    rgb: [0.22, 0.88, 1.0],
    tiltX: 0.08,
    tiltY: 0.22,
  },
];

// ---- five-band filter wheel (15.85 → 18.25, exact 2.40s total, proportionally scaled) ----
const BAND_T0 = 15.85;
const BAND_DURS = [0.76, 0.59, 0.45, 0.34, 0.26];
const BAND_EDGES = [BAND_T0];
for (let i = 0; i < BAND_DURS.length; i++) {
  BAND_EDGES.push(Number((BAND_EDGES[i] + BAND_DURS[i]).toFixed(4)));
}
const BAND_T1 = BAND_EDGES[BAND_EDGES.length - 1]; // 18.25
const BAND_TAGS = [
  { zh: '可见光', en: 'OPTICAL · 400–700 nm · 金蓝星族', col: '#ffd98e', rgb: [1.0, 0.78, 0.45] },
  { zh: '紫外', en: 'ULTRAVIOLET · 10–380 nm · 电紫星暴', col: '#b48bff', rgb: [0.66, 0.5, 1.0] },
  { zh: '红外', en: 'INFRARED · 0.8–350 μm · 尘埃发光', col: '#ff9a6b', rgb: [1.0, 0.55, 0.34] },
  { zh: '射电', en: 'RADIO · 21 cm H I · 中性氢与磁力线', col: '#5ff0c8', rgb: [0.32, 0.95, 0.78] },
  { zh: 'X 射线', en: 'X-RAY · 0.1–10 keV · 千万度热气泡', col: '#9fe9ff', rgb: [0.55, 0.9, 1.0] },
];

// ---- world constants (host / companion radii in world units, matching MC1 pixel anchor) ----
// At ENTRY_DIST=39.57, fov=46°, R_HOST=6.62 projects to r≈223.9px, R_COMP=5.30 projects to r≈160.2px
const R_HOST = 6.62;
const R_COMP = 5.3;
const ENTRY_DIST = 39.57;

// ---- Top 10 project orbital definitions relative to host / comp galaxies (positions are index-based) ----
// Balanced 3D heights & outer orbital radii: zero clipping with main disks, clear panoramic dispersion.
const MINI_ORBIT_DEFS = [
  { // 0: largest project (giant amber-gold grand spiral)
    parent: 'host', offset: [-10.8, 2.6, 8.6], tilt: [18, 24, -14], spin: 0.24, wind: 2.65,
    armPh: 0.4, secPh: 2.1, hex: '#ffbf58', armA: [1.0, 0.68, 0.22], armB: [0.95, 0.42, 0.14], bulge: [1.18, 0.96, 0.68],
    hii: [1.0, 0.36, 0.24], starCount: 2400, labelDir: [-1, 1], labelOff: [-28, 34],
  },
  { // 1: 2nd project (giant crimson rose-gold twin-arm spiral)
    parent: 'comp', offset: [10.6, 2.2, 7.6], tilt: [-16, -32, 18], spin: -0.27, wind: 2.95,
    armPh: 1.1, secPh: 2.8, hex: '#ff6f8e', armA: [1.0, 0.32, 0.50], armB: [1.0, 0.62, 0.42], bulge: [1.18, 0.88, 0.78],
    hii: [1.0, 0.48, 0.68], starCount: 2200, labelDir: [1, 1], labelOff: [28, 32],
  },
  { // 2: 3rd project (electric cyan-blue nebula)
    parent: 'host', offset: [-12.2, 4.8, -6.4], tilt: [26, 15, 22], spin: 0.31, wind: 2.50,
    armPh: 2.2, secPh: 0.6, hex: '#4dd8ff', armA: [0.18, 0.74, 1.0], armB: [0.36, 0.52, 1.0], bulge: [0.90, 0.98, 1.18],
    hii: [0.46, 0.96, 1.0], starCount: 1550, labelDir: [-1, -1], labelOff: [-24, -26],
  },
  { // 3: 4th project (emerald-gold spiral)
    parent: 'comp', offset: [10.4, 4.6, -7.2], tilt: [-22, 40, -16], spin: -0.29, wind: 2.75,
    armPh: 0.9, secPh: 2.4, hex: '#4ef0b4', armA: [0.16, 0.88, 0.62], armB: [0.88, 0.80, 0.32], bulge: [0.92, 1.08, 0.86],
    hii: [1.0, 0.88, 0.44], starCount: 1350, labelDir: [1, -1], labelOff: [24, -26],
  },
  { // 4: 5th project (lavender-violet twin cluster member A)
    parent: 'host', offset: [-4.4, -1.8, -14.6], tilt: [14, -18, 28], spin: 0.34, wind: 2.45,
    armPh: 1.6, secPh: 3.1, hex: '#b48bff', armA: [0.64, 0.40, 1.0], armB: [0.42, 0.64, 1.0], bulge: [0.98, 0.88, 1.18],
    hii: [1.0, 0.52, 0.88], starCount: 1200, labelDir: [-1, -1], labelOff: [-26, -34],
  },
  { // 5: 6th project (icy sapphire-teal twin cluster member B)
    parent: 'host', offset: [3.6, -0.8, -14.2], tilt: [-20, 26, -18], spin: -0.33, wind: 2.60,
    armPh: 2.7, secPh: 1.1, hex: '#63e8ff', armA: [0.22, 0.82, 0.96], armB: [0.40, 0.54, 0.96], bulge: [0.88, 0.98, 1.15],
    hii: [0.48, 1.0, 0.88], starCount: 1200, labelDir: [1, -1], labelOff: [26, -34],
  },
  { // 6: 7th project (silver-cerulean star jewel)
    parent: 'comp', offset: [16.0, 0.4, -0.6], tilt: [28, -24, 12], spin: 0.30, wind: 2.80,
    armPh: 0.2, secPh: 1.8, hex: '#9dc6ff', armA: [0.46, 0.68, 1.0], armB: [0.70, 0.78, 1.0], bulge: [1.0, 1.02, 1.12],
    hii: [0.78, 0.90, 1.0], starCount: 1050, labelDir: [1, 0], labelOff: [26, -4],
  },
  { // 7: 8th project (warm apricot amber cluster)
    parent: 'host', offset: [-2.6, -2.0, 10.6], tilt: [-14, 34, -24], spin: -0.32, wind: 2.55,
    armPh: 1.4, secPh: 0.1, hex: '#ffa65c', armA: [1.0, 0.54, 0.24], armB: [0.96, 0.72, 0.42], bulge: [1.14, 0.92, 0.72],
    hii: [1.0, 0.78, 0.40], starCount: 1000, labelDir: [-1, 1], labelOff: [-24, 24],
  },
  { // 8: 9th project (mint jade cluster)
    parent: 'comp', offset: [4.8, -2.2, 11.2], tilt: [24, -12, -26], spin: 0.36, wind: 2.40,
    armPh: 2.0, secPh: 0.5, hex: '#6af5d0', armA: [0.28, 0.94, 0.76], armB: [0.34, 0.72, 0.92], bulge: [0.90, 1.08, 0.98],
    hii: [0.68, 1.0, 0.88], starCount: 860, labelDir: [1, 1], labelOff: [24, 24],
  },
  { // 9: 10th project (rose-gold pearl jewel)
    parent: 'host', offset: [-16.6, 0.4, 0.4], tilt: [-18, 20, 20], spin: -0.38, wind: 2.35,
    armPh: 0.7, secPh: 2.3, hex: '#e8a2ff', armA: [0.84, 0.48, 0.98], armB: [1.0, 0.68, 0.78], bulge: [1.06, 0.92, 1.08],
    hii: [1.0, 0.76, 0.86], starCount: 760, labelDir: [-1, 0], labelOff: [-26, -4],
  },
];

// =====================================================================================
// GLSL
// =====================================================================================

const GLSL_NOISE = /* glsl */ `
  float h21(vec2 p){ p = fract(p * vec2(127.31, 311.7)); p += dot(p, p + 34.56); return fract(p.x * p.y); }
  float h11(float n){ return fract(sin(n * 127.1 + 7.3) * 43758.5453); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
  float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * vn(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; } return s; }
`;

// ---------- background (camera-locked deep field + gravitational lensing arcs) ----------
const BG_VERT = /* glsl */ `
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const BG_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime, uLens, uR0, uR1;
  uniform vec2 uHalo0, uHalo1;
  uniform float uW_opt, uW_uv, uW_ir, uW_rad, uW_x;
  ${GLSL_NOISE}
  float starLayer(vec2 p, float cell, float seed, float dens, float ps){
    vec2 gp = p / cell + seed;
    vec2 gi = floor(gp), gf = fract(gp);
    float rnd = h21(gi + seed);
    if (rnd > dens) return 0.0;
    vec2 off = vec2(h21(gi + 3.1), h21(gi + 7.7)) * 0.72 + 0.14;
    float d = length(gf - off) * cell;
    float bright = pow(max(h21(gi + 11.3), 1e-4), 4.0);
    float tw = 0.78 + 0.22 * sin(uTime * (0.8 + rnd * 2.4) + rnd * 63.0);
    return exp(-d * d * 0.72) * (0.22 + 1.15 * bright) * tw * ps;
  }
  vec3 starColor(vec2 p, float cell, float seed){
    vec2 gi = floor(p / cell + seed);
    float k = h21(gi + 23.7);
    return mix(vec3(0.62, 0.78, 1.0), vec3(1.0, 0.82, 0.62), smoothstep(0.6, 0.95, k));
  }
  float lensArcs(vec2 p, vec2 hc, float R, float seed){
    vec2 q = p - hc; float d = length(q); float a = atan(q.y, q.x);
    float seg = smoothstep(0.80, 0.98, 0.5 + 0.5 * sin(a * 1.0 + seed + 0.7));
    float _da = (d - R) / 1.0;
    float arcA = exp(-(_da * _da)) * seg;
    float _db = (d - R * 1.015) / (R * 0.03);
    float bead = pow(max(0.5 + 0.5 * sin(a * 26.0 + seed * 5.0), 1e-4), 5.0) * exp(-(_db * _db)) * seg * 0.30;
    return arcA + bead;
  }
  void main(){
    vec2 p = vec2(vUv.x * 1920.0, (1.0 - vUv.y) * 1080.0);
    float rr = length((p - vec2(960.0, 550.0)) * vec2(1.0 / 1150.0, 1.0 / 640.0));
    float mist = 0.5 + 0.5 * fbm(p * 0.0017 + vec2(3.1, 0.4));
    float ok = exp(-rr * rr * 2.2);
    vec3 baseO = vec3(0.0016, 0.0024, 0.0075) + vec3(0.0018, 0.0034, 0.0120) * ok + vec3(0.0008, 0.0012, 0.0040) * mist * ok;
    vec3 baseUV = vec3(0.0042, 0.0014, 0.0150) + vec3(0.0050, 0.0020, 0.0200) * ok + vec3(0.0022, 0.0012, 0.0070) * mist;
    vec3 baseIR = vec3(0.0042, 0.0019, 0.0012) + vec3(0.0058, 0.0024, 0.0014) * ok + vec3(0.0021, 0.0010, 0.0007) * mist;
    vec3 baseR  = vec3(0.0008, 0.0052, 0.0048) + vec3(0.0014, 0.0098, 0.0086) * ok + vec3(0.0006, 0.0030, 0.0030) * mist;
    vec3 baseX  = vec3(0.0010, 0.0028, 0.0075) + vec3(0.0020, 0.0056, 0.0130) * ok + vec3(0.0008, 0.0018, 0.0046) * mist;
    vec3 col = baseO * uW_opt + baseUV * uW_uv + baseIR * uW_ir + baseR * uW_rad + baseX * uW_x;

    float s1 = starLayer(p, 48.0, 1.7, 0.22, 0.42);
    float s2 = starLayer(p, 30.0, 5.3, 0.14, 0.40);
    float s3 = starLayer(p, 78.0, 9.1, 0.15, 0.80);
    float s4 = starLayer(p, 19.0, 13.3, 0.08, 0.26);
    vec3 sc = starColor(p, 46.0, 1.7) * s1 + starColor(p, 27.0, 5.3) * s2 + starColor(p, 74.0, 9.1) * s3 + starColor(p, 17.0, 13.3) * s4;
    float starW = uW_opt * 1.0 + uW_uv * 0.85 + uW_ir * 0.6 + uW_rad * 0.35 + uW_x * 0.55;
    col += sc * starW;

    if (uLens > 0.002) {
      vec3 lc = vec3(0.0);
      float la0 = lensArcs(p, uHalo0, uR0, 1.3);
      float la1 = lensArcs(p, uHalo1, uR1, 4.9);
      lc += vec3(0.58, 0.74, 1.0) * la0 + vec3(0.52, 0.60, 1.0) * la1 * 0.8;
      float lensW = uW_opt * 1.0 + uW_uv * 1.15 + uW_ir * 0.45 + uW_rad * 0.85 + uW_x * 0.25;
      col += lc * uLens * lensW * 0.24;
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

// ---------- procedural spiral disk (additive) ----------
const DISK_VERT = /* glsl */ `
  varying vec2 vQ;
  void main(){ vQ = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

const ARM_MATH = /* glsl */ `
  float foldArm(float ph, out float id){
    float dA = atan(sin(ph), cos(ph));
    float near = abs(dA) < 1.5707963 ? dA : dA - sign(dA) * 3.14159265;
    id = abs(dA) < 1.5707963 ? 0.0 : 1.0;
    return near;
  }
`;

const DISK_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vQ;
  uniform float uTime, uSpin, uSeed, uWind, uArmPh, uSecPh, uBulge, uInt;
  uniform vec3 uCArm, uCArm2, uCBulge, uCHII, uCShock, uCOld;
  uniform float uW_opt, uW_uv, uW_ir;
  ${GLSL_NOISE}
  ${ARM_MATH}
  void main(){
    vec2 q = vQ;
    float r = length(q);
    if (r > 1.30) discard;
    float a = atan(q.y, q.x);
    float rot = uSpin * uTime;
    float lr = log(r + 0.16);

    float bR = 0.118 * uBulge;
    float _bPow = pow(max(r / bR, 1e-4), 1.22);
    float bulge = exp(-_bPow) + 0.20 * exp(-r * 5.6) + 0.055 * exp(-r * 2.6);
    float bSpark = 0.72 + 0.56 * fbm(q * 26.0 + 3.0);
    vec3 compBulge = uCBulge * bulge * bSpark * 0.60;

    float id;
    float ph = a - (uArmPh + rot + uWind * lr);
    float sAng = foldArm(ph, id);
    float sArc = sAng * r + 0.020 * sin(r * 9.0 + id * 3.1 + uSeed) + 0.010 * sin(r * 21.0 + id * 1.7);
    float wM = (0.060 + 0.125 * r) * (id > 0.5 ? 1.12 : 0.92);
    float nBrk = vn(vec2(r * 4.6 + id * 7.3, id * 3.1 + uSeed * 0.37));
    float brk = mix(0.14, 1.0, smoothstep(0.30, 0.50, nBrk));
    float rTop = 0.965 + id * 0.045;
    float envM = smoothstep(0.115, 0.255, r) * (1.0 - smoothstep(rTop * 0.84, rTop, r));
    float jam = smoothstep(0.34, 0.72, fbm(vec2(r * 7.2 + id * 13.0, id * 4.0 + 1.0)));
    float _ac = sArc / wM;
    float armCore = exp(-(_ac * _ac) * 1.5);
    float _fl = sArc / (0.36 * wM + 0.004);
    float fLine = exp(-(_fl * _fl)) * envM * brk * (0.50 + 0.50 * jam);
    float armM = armCore * envM * brk * (0.30 + 0.95 * jam);
    float strandN = fbm(vec2((sArc / wM) * 2.1, r * 12.0 - id * 5.0 + uTime * 0.025));
    armM *= 0.42 + 1.05 * strandN;

    float id2;
    float ph2 = a - (uSecPh + rot * 0.93 + uWind * 0.80 * lr);
    float sAng2 = foldArm(ph2, id2);
    float sArc2 = sAng2 * r + 0.016 * sin(r * 11.0 + id2 * 2.2 + uSeed * 0.7);
    float rMax2 = id2 > 0.5 ? 0.88 : 0.58;
    float wS = (0.034 + 0.066 * r) * (id2 > 0.5 ? 1.06 : 0.82);
    float nB2 = vn(vec2(r * 5.3 + id2 * 3.7 + 2.0, uSeed + 1.7));
    float brk2 = mix(0.10, 1.0, smoothstep(0.33, 0.58, nB2));
    float envS = smoothstep(0.18, 0.32, r) * (1.0 - smoothstep(rMax2 * 0.70, rMax2, r));
    float jam2 = smoothstep(0.30, 0.70, fbm(vec2(r * 8.2 + id2 * 11.0 + 3.0, 2.3 + uSeed)));
    float _as = sArc2 / wS;
    float armS = exp(-(_as * _as) * 1.7) * envS * brk2 * (0.26 + 0.95 * jam2);
    armS *= 0.45 + 0.90 * fbm(vec2((sArc2 / wS) * 2.0, r * 14.0 + id2 * 4.0));

    float clump = smoothstep(0.62, 0.82, fbm(vec2(sArc * 34.0 + id * 9.0, r * 24.0 + id * 3.0))) * (armM + armS * 0.7);

    float hii = 0.0;
    for (int k = -1; k <= 1; k++) {
      float cell = floor(r * 10.0) + float(k);
      float hr = h11(cell * 1.7 + id * 17.0 + 0.5);
      if (hr > 0.30) {
        float rc = (cell + 0.25 + 0.5 * hr) / 10.0;
        float off = (h11(cell * 3.3 + id * 5.0) - 0.5) * 1.15 * wM * (rc + 0.16);
        float da = sArc - off;
        float dr = r - rc;
        hii += exp(-(da * da) / (0.0005 + 0.0014 * rc) - dr * dr / 0.0008);
      }
    }
    hii *= envM * brk * (0.45 + 0.55 * jam);

    float sIn = sArc + wM * 0.92;
    float _sl = sIn / (0.24 * wM + 0.006);
    float shockLine = exp(-(_sl * _sl));
    float shock = shockLine * envM * brk * (0.28 + 0.72 * vn(vec2(r * 15.0 + id * 3.0, uTime * 0.05 + uSeed)));

    float old = exp(-r * 3.3) * (0.45 + 0.22 * fbm(q * 6.5 + 1.0)) + 0.06 * exp(-r * 1.9);

    float _ah = sArc / (wM * 3.4);
    float armHalo = exp(-(_ah * _ah)) * envM * (0.30 + 0.70 * jam) * (0.55 + 0.45 * fbm(q * 5.0 + 2.0));
    vec3 cArm = mix(uCArm, uCArm2, smoothstep(0.18, 0.95, r)) * (armM * 0.40);
    cArm += mix(uCArm, vec3(0.46, 0.38, 0.98), 0.42) * armHalo * 0.17;
    cArm += mix(uCArm, vec3(0.68, 0.84, 1.0), 0.60) * fLine * 0.46;
    cArm += mix(uCArm2, uCArm, 0.35) * armS * 0.26;
    cArm *= 0.78 + 0.44 * fbm(q * 8.5 + vec2(uTime * 0.02, 0.0));
    vec3 cClump = vec3(0.55, 0.78, 1.0) * clump * 0.55;
    vec3 cHII = uCHII * hii * 0.62;
    vec3 cShock = uCShock * shock * 0.44;
    vec3 cOld = uCOld * old * 0.55;

    vec3 colO = compBulge + cArm + cClump + cHII + cShock + cOld;
    vec3 colUV = compBulge * vec3(0.30, 0.22, 0.85) * 0.42
               + cArm * vec3(0.56, 0.50, 1.38) * 1.22
               + cClump * vec3(0.56, 0.48, 1.25) * 1.90
               + cHII * vec3(0.85, 0.62, 1.08) * 1.85
               + cShock * vec3(0.55, 0.48, 1.0) * 1.75
               + cOld * vec3(0.18, 0.12, 0.36) * 0.22;
    vec3 colIR = compBulge * vec3(1.06, 0.84, 0.58) * 0.26
               + cArm * vec3(1.0, 0.50, 0.32) * 0.20
               + cClump * vec3(1.0, 0.74, 0.48) * 0.16
               + cHII * vec3(1.0, 0.42, 0.42) * 0.26
               + cOld * vec3(1.0, 0.54, 0.30) * 1.10;
    vec3 col = colO * uW_opt + colUV * uW_uv + colIR * uW_ir;
    gl_FragColor = vec4(max(col, vec3(0.0)) * uInt, 1.0);
  }
`;

// ---------- procedural mini-galaxy spiral disk (for the 10 real 3D project galaxies) ----------
const MINI_DISK_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vQ;
  uniform float uTime, uSpin, uSeed, uWind, uArmPh, uSecPh, uInt, uAlpha;
  uniform vec3 uCArm, uCArm2, uCBulge, uCHII;
  uniform float uW_opt, uW_uv, uW_ir, uW_rad, uW_x;
  ${GLSL_NOISE}
  ${ARM_MATH}
  void main(){
    vec2 q = vQ;
    float r = length(q);
    if (r > 1.24) discard;
    float a = atan(q.y, q.x);
    float rot = uSpin * uTime;
    float lr = log(r + 0.14);

    float _mbPow = pow(max(r / 0.155, 1e-4), 1.32);
    float bulge = exp(-_mbPow) + 0.28 * exp(-r * 4.4) + 0.08 * exp(-r * 2.1);
    float spark = 0.76 + 0.48 * fbm(q * 18.0 + uSeed);
    vec3 compBulge = uCBulge * bulge * spark * 0.88;

    float id;
    float sAng = foldArm(a - (uArmPh + rot + uWind * lr), id);
    float sArc = sAng * r + 0.018 * sin(r * 10.0 + id * 2.7 + uSeed);
    float wM = 0.072 + 0.145 * r;
    float envM = smoothstep(0.08, 0.22, r) * (1.0 - smoothstep(0.76, 1.08, r));
    float jam = 0.42 + 0.82 * fbm(vec2(r * 6.4 + id * 7.0, uSeed + 1.1));
    float _ac = sArc / wM;
    float armM = exp(-(_ac * _ac) * 1.35) * envM * jam;
    float _fl = sArc / (0.38 * wM + 0.006);
    float fLine = exp(-(_fl * _fl)) * envM * jam;

    float id2;
    float sAng2 = foldArm(a - (uSecPh + rot * 0.88 + uWind * 0.82 * lr), id2);
    float sArc2 = sAng2 * r;
    float wS = 0.048 + 0.088 * r;
    float envS = smoothstep(0.14, 0.28, r) * (1.0 - smoothstep(0.56, 0.88, r));
    float _as = sArc2 / wS;
    float armS = exp(-(_as * _as) * 1.55) * envS * (0.35 + 0.65 * vn(vec2(r * 8.0 + uSeed, id2 * 3.0)));

    float knot = smoothstep(0.58, 0.84, fbm(vec2(sArc * 22.0 + id * 5.0, r * 16.0 + uSeed))) * armM;
    float halo = exp(-r * r * 2.35) * 0.34;
    float edgeFade = 1.0 - smoothstep(0.84, 1.22, r);

    vec3 cArm = mix(uCArm, uCArm2, smoothstep(0.16, 0.90, r)) * (armM * 0.66 + armS * 0.38 + halo);
    cArm += mix(uCArm, vec3(1.0), 0.42) * fLine * 0.42;
    cArm += uCHII * knot * 0.68;

    vec3 colO = compBulge + cArm;
    vec3 colUV = compBulge * vec3(0.42, 0.32, 1.0) * 0.72 + cArm * vec3(0.68, 0.56, 1.45) * 1.32;
    vec3 colIR = compBulge * vec3(1.12, 0.78, 0.46) * 0.58 + cArm * vec3(1.15, 0.54, 0.28) * 0.92;
    vec3 colR  = vec3(0.10, 0.88, 0.68) * (bulge * 0.32 + armM * 0.88 + armS * 0.55 + halo * 0.45);
    vec3 colX  = vec3(0.42, 0.88, 1.12) * (bulge * 0.88 + halo * 0.65 + knot * 0.60);
    vec3 col = colO * uW_opt + colUV * uW_uv + colIR * uW_ir + colR * uW_rad + colX * uW_x;
    gl_FragColor = vec4(max(col, vec3(0.0)) * uInt * uAlpha * edgeFade, 1.0);
  }
`;

// ---------- mini-galaxy 3D spiral star points ----------
const MINI_STAR_VERT = /* glsl */ `
  uniform float uTime, uSpin, uRad, uFocal, uAlpha, uDim;
  uniform float uW_opt, uW_uv, uW_ir, uW_rad, uW_x;
  uniform vec3 uCArm, uCArm2, uCBulge;
  attribute vec4 aPolar; // r, theta0, yN, kind (0 arm, 1 bulge, 2 outer)
  attribute vec4 aSeed;  // bright, sizeN, tint, phase
  varying vec3 vCol;
  varying float vA;
  void main(){
    float r = aPolar.x;
    float kind = aPolar.w;
    float a = aPolar.y + uTime * uSpin * (kind > 1.5 ? 0.55 : 1.0);
    vec3 p = vec3(cos(a) * r, aPolar.z, sin(a) * r) * uRad;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSeed.y * uRad * uFocal / max(1.0, -mv.z), 1.4, 38.0);

    vec3 baseO;
    if (kind < 0.5) baseO = mix(uCArm, uCArm2, aSeed.z);
    else if (kind < 1.5) baseO = mix(uCBulge, vec3(1.0, 0.96, 0.90), aSeed.z * 0.55);
    else baseO = mix(uCArm2, vec3(0.75, 0.85, 1.0), aSeed.z);

    vec3 colUV = mix(baseO, vec3(0.68, 0.52, 1.15), 0.58) * 1.25;
    vec3 colIR = mix(baseO, vec3(1.05, 0.56, 0.30), 0.62) * 1.05;
    vec3 colR  = vec3(0.24, 0.95, 0.76) * (0.6 + 0.5 * aSeed.z);
    vec3 colX  = vec3(0.62, 0.92, 1.15) * (0.7 + 0.5 * aSeed.z);
    vCol = (baseO * uW_opt + colUV * uW_uv + colIR * uW_ir + colR * uW_rad + colX * uW_x) * (0.68 + 0.55 * aSeed.x);
    float tw = 0.80 + 0.20 * sin(uTime * (1.2 + aSeed.w * 2.6) + aSeed.w * 42.0);
    float bandW = uW_opt * 1.0 + uW_uv * 1.18 + uW_ir * 0.95 + uW_rad * 0.65 + uW_x * 0.72;
    vA = (0.34 + 0.52 * pow(max(aSeed.x, 1e-4), 1.15)) * tw * bandW * uAlpha * uDim;
  }
`;
const MINI_STAR_FRAG = /* glsl */ `
  varying vec3 vCol;
  varying float vA;
  void main(){
    vec2 c = gl_PointCoord - 0.5;
    float d2 = dot(c, c) * 4.0;
    if (d2 > 1.0) discard;
    float glow = exp(-d2 * 2.8);
    float core = exp(-d2 * 13.0);
    gl_FragColor = vec4(vCol * (glow * 0.55 + core * 1.05), vA * (glow * 0.55 + core * 0.78));
  }
`;

// ---------- dust lanes quad ----------
const DUSTQ_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vQ;
  uniform float uTime, uSpin, uSeed, uWind, uArmPh, uSecPh, uDustA;
  uniform float uW_opt, uW_uv, uW_ir;
  ${GLSL_NOISE}
  ${ARM_MATH}
  void main(){
    vec2 q = vQ;
    float r = length(q);
    if (r > 1.24) discard;
    float a = atan(q.y, q.x);
    float rot = uSpin * uTime;
    float lr = log(r + 0.16);
    float id;
    float sAng = foldArm(a - (uArmPh + rot + uWind * lr), id);
    float sArc = sAng * r + 0.020 * sin(r * 9.0 + id * 3.1 + uSeed);
    float wM = (0.088 + 0.165 * r) * (id > 0.5 ? 1.12 : 0.94);
    float rTop = 0.965 + id * 0.045;
    float envM = smoothstep(0.13, 0.30, r) * (1.0 - smoothstep(rTop * 0.78, rTop, r));
    float nBrk = vn(vec2(r * 4.6 + id * 7.3, id * 3.1 + uSeed * 0.37));
    float brk = mix(0.22, 1.0, smoothstep(0.26, 0.62, nBrk));
    float _l1 = (sArc + wM * 0.68) / (0.30 * wM + 0.008);
    float lane1 = exp(-(_l1 * _l1));
    float _l2 = (sArc + wM * 1.18) / (0.24 * wM + 0.010);
    float lane2 = exp(-(_l2 * _l2)) * 0.28;
    float feather = fbm(vec2(r * 8.5 + id * 5.0, (sArc / wM) * 2.1 + uSeed * 3.0));
    float wisps = 0.60 + 0.40 * vn(vec2(r * 16.0 - uSeed * 2.1, (sArc / wM) * 3.8 + id * 4.0));
    float dust = (lane1 + lane2) * envM * brk * smoothstep(0.26, 0.74, feather) * wisps;
    float aW = uW_opt * 1.0 + uW_uv * 0.72;
    float al = clamp(dust * 0.36, 0.0, 0.145) * uDustA * aW;
    vec3 dustWarm = vec3(0.165, 0.088, 0.056);
    vec3 dustCool = vec3(0.044, 0.060, 0.130);
    vec3 dustCol = mix(dustWarm, dustCool, smoothstep(0.24, 0.84, r));
    gl_FragColor = vec4(dustCol, al);
  }
`;

// ---------- galaxy stars (points) ----------
const STAR_VERT = /* glsl */ `
  uniform float uTime, uSpin, uRad, uFocal, uPal, uDim;
  uniform float uW_opt, uW_uv, uW_ir, uW_rad, uW_x;
  attribute vec4 aPolar;
  attribute vec4 aSeed;
  varying vec3 vCol;
  varying float vA;
  void main(){
    float r = aPolar.x;
    float kind = aPolar.w;
    float slow = (kind > 2.5 && kind < 4.5) ? 0.45 : 1.0;
    float a = aPolar.y + uTime * uSpin * slow;
    vec3 p = vec3(cos(a) * r, aPolar.z, sin(a) * r) * uRad;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSeed.y * uRad * uFocal / max(1.0, -mv.z), 1.3, 44.0);

    float tint = aSeed.z;
    float rnd = aSeed.x;
    vec3 cO, cUV, cIR;
    float uvA, irA;
    if (kind < 0.5) {
      vec3 hot = mix(vec3(0.38, 0.64, 1.0), vec3(1.0, 0.86, 0.58), tint * 0.45);
      vec3 cool = mix(vec3(0.64, 0.42, 1.0), vec3(0.38, 0.90, 1.0), tint);
      cO = mix(hot, cool, uPal) * (0.65 + 0.55 * rnd);
      cUV = mix(vec3(0.46, 0.38, 1.0), vec3(0.74, 0.66, 1.0), tint) * (1.5 + 0.8 * rnd);
      cIR = vec3(1.0, 0.52, 0.34) * 0.30;
      uvA = 1.3; irA = 0.55;
    } else if (kind < 1.5) {
      cO = mix(vec3(1.0, 0.74, 0.38), vec3(1.0, 0.95, 0.82), tint) * (0.78 + 0.4 * rnd);
      cIR = mix(vec3(1.0, 0.72, 0.40), vec3(1.0, 0.90, 0.66), tint) * (0.9 + 0.4 * rnd);
      cUV = vec3(0.36, 0.26, 0.95) * 0.45;
      uvA = 0.6; irA = 1.12;
    } else if (kind < 2.5) {
      cO = mix(vec3(1.0, 0.34, 0.52), vec3(1.0, 0.66, 0.68), tint) * (0.8 + 0.5 * rnd);
      cUV = mix(vec3(0.72, 0.46, 1.0), vec3(0.95, 0.80, 1.0), tint) * 2.0;
      cIR = vec3(1.0, 0.40, 0.40) * 0.9;
      uvA = 1.35; irA = 0.9;
    } else if (kind < 3.5) {
      cO = mix(vec3(1.0, 0.48, 0.24), vec3(1.0, 0.68, 0.40), tint) * (0.55 + 0.4 * rnd);
      cIR = mix(vec3(1.0, 0.48, 0.22), vec3(1.0, 0.64, 0.38), tint) * (0.85 + 0.45 * rnd);
      cUV = vec3(0.24, 0.14, 0.55) * 0.28;
      uvA = 0.42; irA = 1.25;
    } else if (kind < 4.5) {
      cO = mix(vec3(1.0, 0.82, 0.52), vec3(0.95, 0.86, 0.78), tint) * (0.65 + 0.35 * rnd);
      cIR = vec3(1.0, 0.70, 0.42) * 0.95;
      cUV = vec3(0.55, 0.48, 1.0) * 1.15;
      uvA = 1.0; irA = 1.1;
    } else {
      cO = mix(vec3(0.62, 0.44, 1.0), vec3(0.86, 0.74, 1.0), tint) * (0.65 + 0.4 * rnd);
      cUV = vec3(0.60, 0.50, 1.0) * 1.45;
      cIR = vec3(1.0, 0.45, 0.36) * 0.25;
      uvA = 1.35; irA = 0.35;
    }
    vec3 col = cO * uW_opt + cUV * uW_uv + cIR * uW_ir;
    float tw = 0.86 + 0.14 * sin(uTime * (0.9 + aSeed.w * 2.4) + aSeed.w * 37.0);
    float aW = uW_opt * 1.0 + uW_uv * uvA + uW_ir * irA + uW_rad * 0.02 + uW_x * 0.08;
    vA = (0.28 + 0.40 * pow(max(rnd, 1e-4), 1.3)) * tw * aW * uDim;
    vCol = col * (0.46 + 0.20 * rnd);
  }
`;
const STAR_FRAG = /* glsl */ `
  varying vec3 vCol;
  varying float vA;
  void main(){
    vec2 c = gl_PointCoord - 0.5;
    float d2 = dot(c, c) * 4.0;
    if (d2 > 1.0) discard;
    float glow = exp(-d2 * 3.0);
    float core = exp(-d2 * 13.0);
    gl_FragColor = vec4(vCol * (glow * 0.55 + core * 0.95), vA * (glow * 0.55 + core * 0.72));
  }
`;

// ---------- dust particles ----------
const DUST_VERT = /* glsl */ `
  uniform float uTime, uSpin, uRad, uFocal, uMode;
  uniform float uW_opt, uW_uv, uW_ir;
  attribute vec4 aPolar;
  attribute vec4 aSeed;
  varying vec3 vCol;
  varying float vA;
  void main(){
    float r = aPolar.x;
    float a = aPolar.y + uTime * uSpin;
    vec3 p = vec3(cos(a) * r, aPolar.z, sin(a) * r) * uRad;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float sm = uMode > 0.5 ? 1.30 : 1.0;
    gl_PointSize = clamp(aSeed.y * sm * uRad * uFocal / max(1.0, -mv.z), 2.0, 90.0);
    float al;
    if (uMode > 0.5) {
      al = uW_ir * 0.12;
      vCol = mix(vec3(1.0, 0.38, 0.16), vec3(1.0, 0.26, 0.36), aSeed.z) * (0.36 + 0.34 * aSeed.x);
    } else {
      al = uW_opt * 0.11 + uW_uv * 0.12;
      vCol = mix(vec3(0.18, 0.10, 0.068), vec3(0.055, 0.072, 0.145), aSeed.z);
    }
    vA = (0.22 + 0.46 * aSeed.x) * al;
  }
`;
const DUST_FRAG = /* glsl */ `
  varying vec3 vCol;
  varying float vA;
  void main(){
    vec2 c = gl_PointCoord - 0.5;
    float d2 = dot(c, c) * 4.0;
    if (d2 > 1.0) discard;
    float g = exp(-d2 * 2.2);
    gl_FragColor = vec4(vCol, vA * g);
  }
`;

// ---------- relativistic jets ----------
const JET_VERT = /* glsl */ `
  uniform float uTime, uFocal, uLenUp, uLenDn, uDim, uRadJet;
  uniform float uW_opt, uW_uv, uW_ir, uW_rad, uW_x;
  attribute vec4 aJet;
  attribute float aKind;
  varying vec3 vCol;
  varying float vA;
  void main(){
    float side = aJet.x, s = aJet.y, rho = aJet.z, sd = aJet.w;
    float L = side > 0.0 ? uLenUp : uLenDn;
    float ang = sd * 6.2831 + s * 7.0 + uTime * 0.5 * side;
    float rr = sqrt(rho);
    vec3 p; float sz, alpha; vec3 col;
    if (aKind < 0.5) {
      float w = 0.003 + 0.016 * pow(max(s, 1e-4), 1.2) + 0.034 * s * s * s;
      p = vec3(cos(ang) * rr * w + sin(s * 6.0 + side * 1.7) * 0.07 * s, side * (0.10 + s) * L, sin(ang) * rr * w + cos(s * 4.3 + side) * 0.05 * s);
      float knot = 0.22 + 0.78 * pow(max(0.5 + 0.5 * sin(s * 23.0 - side * uTime * 1.5 + sd * 1.1), 1e-4), 2.6);
      float env = smoothstep(0.0, 0.02, s) * pow(max(1.0 - smoothstep(0.26, 1.0, s), 1e-4), 1.35);
      alpha = env * (0.16 + 0.84 * knot) * (0.30 + 0.70 * (1.0 - rr)) * (0.70 + 0.45 * sd);
      float hot = exp(-rr * rr * 2.4);
      vec3 base = mix(vec3(0.36, 0.32, 0.92), vec3(0.60, 0.72, 1.0), smoothstep(0.45, 0.04, s));
      col = mix(base, vec3(0.92, 0.96, 1.0), hot * 0.8) * (0.70 + 0.65 * knot);
      sz = mix(0.0065, 0.0155, sd) * (1.0 + 2.2 * step(0.968, sd));
    } else {
      float w = 0.05 + 0.15 * (s - 0.6);
      p = vec3(cos(ang) * rr * w, side * (0.10 + s) * L, sin(ang) * rr * w);
      alpha = 0.30 * smoothstep(0.64, 0.84, s) * (1.0 - smoothstep(0.98, 1.16, s)) * (0.5 + 0.5 * sd);
      col = vec3(0.30, 0.95, 0.80);
      sz = mix(0.20, 0.44, sd);
    }
    vec3 cO = col;
    vec3 cUV = col * vec3(0.74, 0.66, 1.5) * 1.25;
    vec3 cIR = col * vec3(1.35, 0.72, 0.45) * 0.55;
    vec3 cR = vec3(0.14, 0.74, 0.62) * (aKind > 0.5 ? 1.0 : 0.62);
    vec3 cX = vec3(0.72, 0.94, 1.0) * 1.15;
    vCol = cO * uW_opt * 0.8 + cUV * uW_uv + cIR * uW_ir + cR * uW_rad + cX * uW_x;
    float aw;
    if (aKind > 0.5) aw = uW_opt * 0.03 + uW_uv * 0.10 + uW_ir * 0.03 + uW_rad * 0.72 + uW_x * 0.32;
    else aw = uW_opt * 0.66 + uW_uv * 1.0 + uW_ir * 0.42 + uW_rad * 0.50 + uW_x * 0.9;
    vA = alpha * aw * uDim * 1.15;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(sz * uRadJet * uFocal / max(1.0, -mv.z), 1.3, 70.0);
  }
`;
const JET_FRAG = /* glsl */ `
  varying vec3 vCol;
  varying float vA;
  void main(){
    vec2 c = gl_PointCoord - 0.5;
    float d2 = dot(c, c) * 4.0;
    if (d2 > 1.0) discard;
    float g = exp(-d2 * 3.0);
    float core = exp(-d2 * 14.0);
    gl_FragColor = vec4(vCol * (g * 0.55 + core * 0.95), vA * (g * 0.55 + core * 0.72));
  }
`;

// ---------- curve flow systems (bridge, tails, shock, CGM plumes) ----------
function makeCurveMaterial(P) {
  const v3 = (a) => `vec3(${a[0].toFixed(3)}, ${a[1].toFixed(3)}, ${a[2].toFixed(3)})`;
  const aj = P.aj;
  const soft = !!P.soft;
  const sMin = P.sMin ?? 0.26;
  const sMax = P.sMax ?? 0.85;
  const vertexShader = /* glsl */ `
    uniform float uTime, uFlow, uSpan, uWidth, uFlat, uFocal, uKnotProb, uDim;
    uniform float uW_opt, uW_uv, uW_ir, uW_rad, uW_x;
    uniform vec3 cP0, cP1, cP2, cP3;
    attribute vec4 aCurve;
    attribute vec4 aSeed;
    varying vec3 vCol;
    varying float vA;
    vec3 cubicB(vec3 p0, vec3 p1, vec3 p2, vec3 p3, float s){
      float u = 1.0 - s;
      return u * u * u * p0 + 3.0 * u * u * s * p1 + 3.0 * u * s * s * p2 + s * s * s * p3;
    }
    vec3 cubicT(vec3 p0, vec3 p1, vec3 p2, vec3 p3, float s){
      float u = 1.0 - s;
      return 3.0 * u * u * (p1 - p0) + 6.0 * u * s * (p2 - p1) + 3.0 * s * s * (p3 - p2);
    }
    void main(){
      float sRaw = fract(aCurve.x + uTime * uFlow * (0.55 + 0.9 * aSeed.x));
      float s = sRaw * uSpan;
      vec3 b = cubicB(cP0, cP1, cP2, cP3, s);
      vec3 T = normalize(cubicT(cP0, cP1, cP2, cP3, s) + vec3(1e-4, 0.0, 0.0));
      vec3 N1 = normalize(cross(T, vec3(0.0, 1.0, 0.0)) + vec3(0.0, 1e-3, 1e-4));
      vec3 N2 = normalize(cross(T, N1));
      float w = uWidth * (0.20 + 0.95 * pow(max(s, 1e-4), 0.85)) * (0.72 + 0.28 * sin(s * 3.14159));
      float env = smoothstep(0.0, 0.09, sRaw) * (1.0 - smoothstep(0.68, 1.0, sRaw));
      float lane = aCurve.y;
      float wob = sin(s * 10.0 - uTime * 1.1 + lane * 2.4 + aSeed.w * 6.0) * 0.35 + sin(s * 27.0 - uTime * 1.9 + aSeed.z * 5.0) * 0.14;
      float o1 = (lane * 0.60 + (aCurve.z - 0.5) * 0.58 + wob * 0.40) * w;
      float o2 = ((aCurve.w - 0.5) * 0.95 + wob * 0.28) * w * uFlat;
      vec3 pos = b + N1 * o1 + N2 * o2;
      float isKnot = step(uKnotProb, aSeed.z);
      vec4 mv = modelViewMatrix * vec4(pos, 1.0);
      gl_Position = projectionMatrix * mv;
      ${soft
        ? `float sz = mix(${sMin.toFixed(3)}, ${sMax.toFixed(3)}, aSeed.y) * (1.0 + 0.55 * isKnot);`
        : `float sz = mix(mix(${(P.starMin ?? 0.040).toFixed(4)}, ${(P.starMax ?? 0.095).toFixed(4)}, aSeed.x), mix(${(P.knotMin ?? 0.14).toFixed(4)}, ${(P.knotMax ?? 0.28).toFixed(4)}, aSeed.x), isKnot);`}
      gl_PointSize = clamp(sz * uFocal / max(1.0, -mv.z), 1.4, 120.0);

      float tint = aSeed.z;
      vec3 cA = ${v3(P.colA)};
      vec3 cB = ${v3(P.colB)};
      vec3 cK = ${v3(P.colK)};
      vec3 cOpt = mix(cA, cB, smoothstep(0.08, 0.92, s)) * (0.72 + 0.5 * aSeed.x);
      float _sm = (s - 0.5) / 0.13;
      cOpt = mix(cOpt, cK * 1.15, exp(-(_sm * _sm)) * ${(P.midMix ?? 0.4).toFixed(2)});
      cOpt = mix(cOpt, cK * (0.85 + 0.4 * tint), isKnot);
      vec3 cUV = cOpt * vec3(0.62, 0.62, 1.5) * 1.12 + isKnot * vec3(0.20, 0.16, 0.5);
      vec3 cIR = cOpt * vec3(1.28, 0.72, 0.5);
      vCol = cOpt * uW_opt + cUV * uW_uv + cIR * uW_ir;
      float aW = uW_opt * ${aj[0].toFixed(2)} + uW_uv * ${aj[1].toFixed(2)} + uW_ir * ${aj[2].toFixed(2)} + uW_rad * ${aj[3].toFixed(2)} + uW_x * ${aj[4].toFixed(2)};
      vA = env * (0.40 + 0.48 * aSeed.x) * aW * uDim * (1.0 + isKnot * 0.9) * ${(P.gain ?? 0.4).toFixed(3)};
    }
  `;
  const fragmentShader = /* glsl */ `
    varying vec3 vCol;
    varying float vA;
    void main(){
      vec2 c = gl_PointCoord - 0.5;
      float d2 = dot(c, c) * 4.0;
      if (d2 > 1.0) discard;
      ${soft
        ? `float g = exp(-d2 * 2.3); gl_FragColor = vec4(vCol * g, vA * g * 0.9);`
        : `float g = exp(-d2 * 3.0); float core = exp(-d2 * 12.0);
           gl_FragColor = vec4(vCol * (g * 0.55 + core * 0.9), vA * (g * 0.55 + core * 0.75));`}
    }
  `;
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFlow: { value: P.flow ?? 0.05 },
      uSpan: { value: 1 },
      uWidth: { value: P.width ?? 1.0 },
      uFlat: { value: P.flat ?? 0.85 },
      uFocal: { value: 1272 },
      uKnotProb: { value: P.knotProb ?? 0.95 },
      uDim: { value: 1 },
      uW_opt: null, uW_uv: null, uW_ir: null, uW_rad: null, uW_x: null,
      cP0: { value: new THREE.Vector3() },
      cP1: { value: new THREE.Vector3() },
      cP2: { value: new THREE.Vector3() },
      cP3: { value: new THREE.Vector3() },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

// ---------- radio (21cm H I) gas disk ----------
const RADIO_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vQ;
  uniform float uTime, uSpin, uWindR, uPhR, uSeed, uW_rad, uInt;
  ${GLSL_NOISE}
  void main(){
    vec2 q = vQ;
    float r = length(q);
    if (r > 1.3) discard;
    float a = atan(q.y, q.x);
    float rot = uSpin * uTime * 0.9;
    float ph = a - (uPhR + rot + uWindR * log(r + 0.16));
    float arms = pow(max(0.5 + 0.5 * cos(ph * 2.0), 1e-4), 2.0);
    float broad = pow(max(0.5 + 0.5 * cos(ph * 2.0 - 0.9), 1e-4), 1.1);
    float env = smoothstep(0.08, 0.30, r) * (1.0 - smoothstep(0.80, 1.08, r));
    float cloud = 0.55 + 0.55 * fbm(vec2(a * 2.6 + rot * 0.8, r * 6.5) + uSeed);
    float holes = smoothstep(0.62, 0.82, fbm(q * 4.2 + uSeed * 1.7));
    float D = (arms * 0.95 + broad * 0.32 + 0.36 * exp(-r * 3.4)) * env * cloud * (1.0 - 0.72 * holes);
    float cl = 0.0;
    for (int i = 1; i <= 5; i++) {
      float lv = float(i) * 0.17;
      float d = abs(D - lv);
      float _dlv = (D - lv) / 0.16;
      cl += (1.0 - smoothstep(0.0, 0.020, d)) * exp(-(_dlv * _dlv));
    }
    float fill = pow(max(D, 1e-4), 1.15);
    vec3 col = vec3(0.020, 0.42, 0.33) * fill * 1.05
             + vec3(0.06, 0.68, 0.52) * arms * env * cloud * 0.34
             + vec3(0.42, 1.0, 0.82) * cl * (0.20 + 0.42 * smoothstep(0.15, 0.55, D));
    float _hr = (r - 1.02) / 0.09;
    col += vec3(0.10, 0.55, 0.45) * 0.20 * exp(-(_hr * _hr)) * (0.5 + 0.5 * sin(a * 3.0 + uSeed));
    gl_FragColor = vec4(max(col, 0.0) * uW_rad * uInt, 1.0);
  }
`;

// ---------- X-ray hot gas & point sources ----------
const XRAY_VERT = /* glsl */ `
  uniform float uTime, uFocal, uW_x, uDim;
  attribute vec4 aSeed;
  attribute float aKind;
  varying vec3 vCol;
  varying float vA;
  void main(){
    vec3 p = position;
    float ph = aSeed.z * 6.2831;
    p += vec3(sin(uTime * 0.21 + ph), cos(uTime * 0.17 + ph * 1.7), sin(uTime * 0.19 + ph * 2.3)) * (aKind < 0.5 ? 0.24 : 0.05);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float fl = 0.68 + 0.32 * sin(uTime * (1.4 + aSeed.z * 3.2) + aSeed.z * 44.0);
    float alpha = aKind < 0.5 ? aSeed.w : aSeed.w * fl;
    gl_PointSize = clamp(aSeed.x * uFocal / max(1.0, -mv.z), 2.0, 460.0);
    vec3 c = mix(vec3(0.74, 0.96, 1.0), vec3(0.28, 0.80, 1.0), aSeed.y);
    c = mix(c, vec3(0.60, 0.64, 1.0), step(0.84, aSeed.y));
    vCol = c * (aKind < 0.5 ? 1.0 : 1.4);
    vA = alpha * uW_x * uDim;
  }
`;
const XRAY_FRAG = /* glsl */ `
  varying vec3 vCol;
  varying float vA;
  void main(){
    vec2 c = gl_PointCoord - 0.5;
    float d2 = dot(c, c) * 4.0;
    if (d2 > 1.0) discard;
    float g = exp(-d2 * 2.2);
    float core = exp(-d2 * 16.0);
    gl_FragColor = vec4(vCol * (g * 0.5 + core * 0.9), vA * (g * 0.55 + core * 0.7));
  }
`;

// ---------- soft additive burst/trail points ----------
const SPARK_VERT = /* glsl */ `
  uniform float uFocal, uOpacity;
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  varying vec3 vCol;
  varying float vA;
  void main(){
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * uFocal / max(0.8, -mv.z), 1.2, 46.0);
    vCol = aColor;
    vA = aAlpha * uOpacity;
  }
`;
const SPARK_FRAG = /* glsl */ `
  varying vec3 vCol;
  varying float vA;
  void main(){
    vec2 c = gl_PointCoord - 0.5;
    float d2 = dot(c, c) * 4.0;
    if (d2 > 1.0) discard;
    float g = exp(-d2 * 2.6);
    float core = exp(-d2 * 12.0);
    gl_FragColor = vec4(vCol * (g * 0.58 + core * 1.15), vA * (g * 0.58 + core * 0.85));
  }
`;

// ---------- star halo (solve burst, billboard) ----------
const HALO_STAR_VERT = /* glsl */ `
  uniform float uTime, uOpacity, uPixelScale;
  attribute vec4 aSeed;
  varying float vAlpha;
  varying vec3 vCol;
  void main(){
    float flow = fract(aSeed.x + uTime * 0.07);
    float r = mix(0.45, 4.6, pow(max(flow, 1e-4), 0.8));
    float arm = floor(aSeed.z * 3.0) * 2.0943951;
    float a = arm + r * 1.4 - uTime * 1.3 + (aSeed.w - 0.5) * 0.32;
    vec3 pos = vec3(cos(a) * r, sin(a) * r, (aSeed.y - 0.5) * 0.8);
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp((1.2 + aSeed.w * 2.0) * uPixelScale * (30.0 / max(1.0, -mv.z)), 1.2, 14.0);
    vAlpha = smoothstep(0.4, 0.9, r) * (1.0 - smoothstep(3.8, 4.7, r)) * uOpacity;
    vCol = mix(vec3(1.35, 0.9, 0.32), vec3(0.25, 0.88, 1.3), step(0.45, fract(aSeed.z * 7.31)));
  }
`;
const HALO_STAR_FRAG = /* glsl */ `
  varying float vAlpha;
  varying vec3 vCol;
  void main(){
    vec2 c = gl_PointCoord - 0.5;
    float d2 = dot(c, c);
    if (d2 > 0.25) discard;
    float core = exp(-d2 * 110.0);
    float g = exp(-d2 * 30.0);
    gl_FragColor = vec4(vCol * (g * 0.8 + core * 0.8), (g * 0.55 + core * 0.65) * vAlpha);
  }
`;

// ---------- post pass: filter wheel iris, MC2 tidal-band anchor ----------
const EXTRA_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uStyle: { value: -1 },
    uResolution: { value: new THREE.Vector2(1920, 1080) },
    uW_opt: { value: 1 },
    uW_uv: { value: 0 },
    uW_ir: { value: 0 },
    uW_rad: { value: 0 },
    uW_x: { value: 0 },
    uRing: { value: 0 },
    uRingR: { value: 0 },
    uRingCol: { value: new THREE.Vector3(1, 1, 1) },
    uEnd: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uTime, uStyle, uRing, uRingR, uEnd;
    uniform vec3 uRingCol;
    uniform vec2 uResolution;
    uniform float uW_opt, uW_uv, uW_ir, uW_rad, uW_x;
    varying vec2 vUv;

    float h11(float n){ return fract(sin(n * 127.1 + 3.7) * 43758.5453); }
    float h21(vec2 p){ p = fract(p * vec2(127.31, 311.7)); p += dot(p, p + 34.56); return fract(p.x * p.y); }
    float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
    float fbm2(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * vn(p); p = p * 2.07 + vec2(13.7, 7.1); a *= 0.5; } return s; }

    float dots(vec2 p, float cell, float seed, float dens){
      vec2 gp = p / cell + seed;
      vec2 gi = floor(gp);
      float rnd = h21(gi + 3.7);
      if (rnd > dens) return 0.0;
      vec2 gf = fract(gp);
      vec2 off = vec2(h21(gi + 1.3), h21(gi + 8.1)) * 0.7 + 0.15;
      float d = length(gf - off) * cell;
      return exp(-d * d * 1.7) * (0.35 + 0.65 * pow(max(h21(gi + 5.9), 1e-4), 2.0));
    }

    // MC2 exit anchor: thin tidal-tail star stream y = 430 + 0.00034 (x-960)^2 + closed vortex coil (760,490) r=140
    vec3 anchorCol(vec2 p, float t){
      float x = p.x, y = p.y;
      float dx = x - 960.0;
      float yc = 430.0 + 0.00034 * dx * dx;
      float halfW = 25.0 - 6.0 * (dx * dx) / (960.0 * 960.0);
      float tt = (y - yc) / halfW;
      float body = exp(-tt * tt * 1.25);
      float core = exp(-tt * tt * 6.0);
      float feather = smoothstep(2.0, 0.65, abs(tt));

      vec3 col = vec3(0.0007, 0.0011, 0.0052);
      col += vec3(0.0012, 0.0026, 0.0100) * exp(-tt * tt * 0.10);
      for (int i = 0; i < 2; i++) {
        float cell = i == 0 ? 52.0 : 31.0;
        vec2 gp = p / cell + float(i) * 17.3;
        vec2 gi = floor(gp);
        float rnd = h21(gi + 3.1);
        if (rnd > 0.17) {
          vec2 gf = fract(gp);
          vec2 off = vec2(h21(gi + 11.7), h21(gi + 23.9)) * 0.7 + 0.15;
          float d = length(gf - off) * cell;
          float br = pow(max(h21(gi + 31.3), 1e-4), 3.5);
          float tw = 0.72 + 0.28 * sin(t * (1.2 + rnd * 2.0) + rnd * 40.0);
          col += mix(vec3(0.30, 0.44, 0.86), vec3(0.75, 0.82, 1.0), h21(gi + 5.5)) * exp(-d * d * 1.7) * (0.025 + 0.16 * br) * tw;
        }
      }
      float w1 = 0.26 * sin(x * 0.0055 + 1.0) + 0.09 * sin(x * 0.016 + 2.0);
      float w2 = 0.30 * sin(x * 0.0075 + 3.4) + 0.10 * sin(x * 0.021 + 0.6);
      float w3 = 0.24 * sin(x * 0.0105 + 5.1);
      float l1 = pow(max(0.5 + 0.5 * cos(6.2831853 * (tt + w1) * 1.55), 1e-4), 16.0);
      float l2 = pow(max(0.5 + 0.5 * cos(6.2831853 * (tt + w2) * 2.55 + 1.1), 1e-4), 22.0);
      float l3 = pow(max(0.5 + 0.5 * cos(6.2831853 * (tt + w3) * 4.1 + 2.3), 1e-4), 30.0);
      float cA = fbm2(vec2(x * 0.0052 - t * 0.075, tt * 0.35 + 2.0));
      float cB = fbm2(vec2(x * 0.0085 - t * 0.15 + 5.0, tt * 0.45 + 7.0));
      float cC = fbm2(vec2(x * 0.0140 - t * 0.28 + 11.0, tt * 0.6 + 3.0));
      float along = 0.45 + 0.75 * fbm2(vec2(x * 0.0040 - t * 0.045, 1.3));
      float strands = (l1 * (0.25 + 1.15 * cA) + l2 * (0.20 + 1.05 * cB) * 0.80 + l3 * (0.15 + 0.95 * cC) * 0.55) * along * feather;
      float grain = 0.62 + 0.52 * fbm2(vec2(x * 0.013 + 3.0, tt * 2.0 - t * 0.11));
      float spark = dots(p, 3.3, 2.3, 0.58) * 0.85 + dots(p, 6.4, 9.1, 0.40) * 1.0;
      float spk = 0.22 + 1.55 * spark;
      col += vec3(0.0030, 0.010, 0.072) * body * 0.22 * grain;
      col += vec3(0.016, 0.044, 0.27) * body * strands * spk * 0.95 * grain;
      col += vec3(0.085, 0.17, 0.64) * pow(max(body, 1e-4), 1.6) * strands * spk * 0.58;
      col += vec3(0.50, 0.70, 1.0) * pow(max(core, 1e-4), 1.4) * clamp(strands * spk, 0.0, 1.2) * 0.46;
      col += vec3(0.62, 0.78, 1.0) * spark * body * 0.30;
      {
        float cell = 12.0;
        vec2 gp = p / cell + 31.7;
        vec2 gi = floor(gp);
        float rnd = h21(gi + 7.7);
        if (rnd > 0.46) {
          vec2 gf = fract(gp);
          vec2 off = vec2(h21(gi + 2.2), h21(gi + 9.1)) * 0.7 + 0.15;
          float d = length(gf - off) * cell;
          float sh = 0.55 + 0.45 * sin(t * 3.0 + rnd * 31.0);
          col += vec3(0.62, 0.78, 1.0) * exp(-d * d * 1.9) * (0.12 + 0.46 * pow(max(h21(gi + 17.0), 1e-4), 2.0)) * sh * clamp(body * 1.6 + strands * 0.5, 0.0, 1.0);
        }
      }
      for (int k = -1; k <= 1; k++) {
        float cell = floor(x / 124.0) + float(k);
        float h1 = h11(cell * 1.37 + 2.0);
        float h2 = h11(cell * 2.91 + 5.0);
        float xk = (cell + 0.5 + (h1 - 0.5) * 0.5) * 124.0;
        float yk = 430.0 + 0.00034 * (xk - 960.0) * (xk - 960.0) + (h2 - 0.5) * halfW * 1.3;
        vec2 dk = vec2((x - xk) / 12.0, (y - yk) / 7.5);
        float bl = exp(-dot(dk, dk));
        col += vec3(0.36, 0.22, 0.88) * bl * (0.30 + 0.16 * sin(t * 2.2 + cell * 1.7)) * (0.5 + 0.9 * h2);
        col += vec3(0.78, 0.70, 1.0) * exp(-dot(dk, dk) * 5.0) * 0.20 * (0.4 + 0.8 * h2);
      }

      // ---- closed vortex coil at (760, 490), radius 140 ----
      vec2 rq = p - vec2(760.0, 490.0);
      float rr = length(rq);
      float ra = atan(rq.y, rq.x);
      float beadA = fbm2(vec2(ra * 4.0 + 2.0, 5.0));
      float beadB = fbm2(vec2(ra * 6.0 + 9.0, 11.0));
      float _rgb = (rr - 140.0) / 5.5;
      float rGb = exp(-(_rgb * _rgb)) * 0.10 * beadA;
      col *= 1.0 - 0.12 * smoothstep(141.0, 118.0, rr);
      float raW = ra + 0.16 * sin(rr * 0.055 - t * 0.5) + 0.08 * sin(rr * 0.13 + 1.2);
      float a1 = raW * 3.0 + rr * 0.085 - t * 1.9;
      float a2 = raW * 2.0 - rr * 0.062 + t * 1.2 + 1.3;
      float a3 = raW * 4.0 + rr * 0.16 - t * 2.0 + 0.6;
      float sA = pow(max(0.5 + 0.5 * cos(a1), 1e-4), 13.0);
      float sB = pow(max(0.5 + 0.5 * cos(a2), 1e-4), 15.0);
      float sC = pow(max(0.5 + 0.5 * cos(a3), 1e-4), 20.0);
      float brk = 0.22 + 0.90 * fbm2(vec2(rr * 0.050 - t * 0.06, ra * 1.2 + 3.0));
      float maskV = smoothstep(139.0, 129.0, rr) * smoothstep(16.0, 36.0, rr);
      float sparkV = 0.14 + 1.75 * (dots(p, 3.2, 5.5, 0.60) * 0.85 + dots(p, 6.2, 1.9, 0.42));
      float strandA = sA * maskV * brk * sparkV;
      float strandB = sB * maskV * brk * sparkV;
      float strandC = sC * maskV * brk * sparkV;
      col += vec3(0.014, 0.038, 0.20) * (strandA + strandB * 0.75 + strandC * 0.5) * 0.56;
      col += vec3(0.22, 0.38, 0.94) * (pow(max(sA, 1e-4), 1.5) * brk + pow(max(sB, 1e-4), 1.5) * 0.7 * brk) * maskV * sparkV * 0.50;
      col += vec3(0.62, 0.78, 1.0) * (pow(max(sA, 1e-4), 2.4) * brk + pow(max(sB, 1e-4), 2.4) * 0.6) * maskV * sparkV * smoothstep(138.0, 96.0, rr) * 0.42;
      float rw = rr - (140.0 + 1.0 * sin(ra * 4.0 + 0.7 - t * 0.4) + 0.6 * sin(ra * 7.0 + 2.1));
      float ringSpk = 0.25 + 1.5 * (dots(p, 3.0, 8.8, 0.62) * 0.85 + dots(p, 5.8, 3.3, 0.42));
      float _rw1 = rw / 0.95;
      float ringLine = exp(-(_rw1 * _rw1)) * (0.30 + 1.05 * beadA) * ringSpk;
      col += vec3(0.42, 0.62, 1.0) * (ringLine * 0.62 + rGb * 1.3);
      float _rw2 = rw / 0.55;
      col += vec3(0.90, 0.95, 1.0) * exp(-(_rw2 * _rw2)) * (0.08 + 0.18 * beadB) * (0.35 + 0.9 * ringSpk * 0.5);
      float rw2 = rr - (123.0 + 0.8 * sin(ra * 3.0 + 1.9 + t * 0.3));
      float _rw3 = rw2 / 0.95;
      float inner = exp(-(_rw3 * _rw3)) * (0.3 + 0.8 * beadB) * pow(max(0.5 + 0.5 * sin(ra * 2.0 - t * 1.4), 1e-4), 2.0);
      col += vec3(0.42, 0.60, 1.0) * inner * 0.16;
      {
        float cell = 10.0;
        vec2 gp = p / cell + 7.3;
        vec2 gi = floor(gp);
        float rnd = h21(gi + 4.4);
        if (rnd > 0.50) {
          vec2 gf = fract(gp);
          vec2 off = vec2(h21(gi + 12.2), h21(gi + 18.6)) * 0.7 + 0.15;
          float d = length(gf - off) * cell;
          float sh = 0.55 + 0.45 * sin(t * 2.6 + rnd * 37.0);
          col += vec3(0.60, 0.78, 1.0) * exp(-d * d * 2.2) * (0.08 + 0.34 * pow(max(h21(gi + 21.0), 1e-4), 2.0)) * sh * clamp((strandA + strandB) * 2.2 + body * 1.1, 0.0, 1.0);
        }
      }
      for (int k = 0; k < 3; k++) {
        float ak = 1.15 + float(k) * 2.094 + 0.10 * sin(t * 0.6 + float(k) * 2.0);
        vec2 kp = vec2(760.0, 490.0) + 140.0 * vec2(cos(ak), sin(ak));
        vec2 dk = (p - kp) / vec2(7.0, 5.5);
        float bl = exp(-dot(dk, dk));
        col += vec3(0.40, 0.26, 0.92) * bl * 0.42 + vec3(0.90, 0.86, 1.0) * exp(-dot(dk, dk) * 5.0) * 0.16;
      }
      float vig = 1.0 - smoothstep(0.45, 1.15, length((vUv - 0.5) * vec2(1.05, 1.0)));
      col *= mix(0.82, 1.0, vig);
      return col;
    }

    void main(){
      vec3 scene = texture2D(tDiffuse, vUv).rgb;
      vec2 p = vec2(vUv.x * 1920.0, (1.0 - vUv.y) * 1080.0);
      vec3 col = scene;
      col *= uW_opt * vec3(1.0) + uW_uv * vec3(0.90, 0.88, 1.18) + uW_ir * vec3(1.08, 0.97, 0.90) + uW_rad * vec3(0.84, 1.10, 1.02) + uW_x * vec3(0.84, 0.98, 1.12);

      float vig = 1.0 - smoothstep(0.34, 1.22, length((vUv - 0.5) * vec2(1.18, 1.0)));
      col *= mix(0.80, 1.03, vig);

      if (uRing > 0.001) {
        vec2 q = p - vec2(960.0, 540.0);
        float r = length(q);
        float a = atan(q.y, q.x);
        float R = uRingR;
        float _r1 = (r - R) / 1.9;
        float _rOut = (r - (R + 24.0)) / 1.1;
        float _rIn = (r - (R - 20.0)) / 1.0;
        float _rg = (r - R) / 28.0;
        float ring = exp(-(_r1 * _r1));
        float ringOut = exp(-(_rOut * _rOut)) * 0.42;
        float ringIn = exp(-(_rIn * _rIn)) * 0.34;
        float glow = exp(-(_rg * _rg)) * 0.20;
        float inside = 1.0 - smoothstep(R - 2.0, R + 2.0, r);
        col *= mix(1.0 - 0.38 * uRing, 1.0, inside);
        float _rDisp = (r - (R + 4.5)) / 2.2;
        vec3 rimCol = uRingCol * (ring * 1.18 + ringOut + ringIn + glow)
                    + vec3(0.45, 0.85, 1.0) * exp(-(_rDisp * _rDisp)) * 0.16;
        col += rimCol * uRing;
        float _lx = q.y / 1.2;
        float _ly = q.x / 1.2;
        float lineX = exp(-(_lx * _lx));
        float lineY = exp(-(_ly * _ly));
        float ticks = pow(max(abs(cos(a * 36.0 + R * 0.005)), 1e-4), 56.0) * smoothstep(R - 18.0, R - 3.0, r) * (1.0 - smoothstep(R + 3.0, R + 18.0, r));
        float _r20 = (r - 22.0) / 1.5;
        float inner2 = exp(-(_r20 * _r20));
        col += uRingCol * ((lineX + lineY) * 0.18 + ticks * 0.92 + inner2 * 0.72) * uRing;
      }

      if (uEnd > 0.002) {
        vec3 anc = anchorCol(p, uTime);
        col = mix(col, anc, uEnd);
      }
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

function makeFlareTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  const grad = g.createRadialGradient(cx, cy, 0, cx, cy, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.12, 'rgba(255,242,205,0.95)');
  grad.addColorStop(0.28, 'rgba(255,198,95,0.42)');
  grad.addColorStop(0.55, 'rgba(255,160,70,0.10)');
  grad.addColorStop(1, 'rgba(255,140,40,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  g.globalCompositeOperation = 'lighter';
  const drawSpike = (angle, len, width) => {
    g.save();
    g.translate(cx, cy);
    g.rotate(angle);
    const sg = g.createLinearGradient(-len, 0, len, 0);
    sg.addColorStop(0, 'rgba(255,220,150,0)');
    sg.addColorStop(0.5, 'rgba(255,248,225,0.95)');
    sg.addColorStop(1, 'rgba(255,220,150,0)');
    g.fillStyle = sg;
    g.beginPath();
    g.moveTo(-len, 0);
    g.lineTo(0, -width);
    g.lineTo(len, 0);
    g.lineTo(0, width);
    g.closePath();
    g.fill();
    g.restore();
  };
  drawSpike(0, 122, 4.5);
  drawSpike(Math.PI / 2, 122, 4.5);
  drawSpike(Math.PI / 4, 72, 2.5);
  drawSpike(-Math.PI / 4, 72, 2.5);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function h1(n, seed = 0) {
  const x = Math.sin(n * 127.1 + seed * 37.7 + 7.3) * 43758.5453;
  return x - Math.floor(x);
}
function vn1(x, seed = 0) {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return h1(i, seed) * (1 - u) + h1(i + 1, seed) * u;
}

export default class GalaxyScene {
  static id = 'galaxy';
  static duration = 20.06;
  static puzzleStart = 15.6;
  static solveAt = 18.0;

  constructor(ctx) {
    this.ctx = ctx;
    this.lang = ctx.lang || 'zh';
    this.data = ctx.data || {};
    this.facts = ctx.facts || this.data.facts || {};
    this.summary = this.data.summary || {};

    this.lastT = 0;
    this._prevT = 0;
    this._lastMode = 'cinema';
    this._notified = false;
    this._solvedInteractive = false;
    this._solving = false;
    this._solveStart = 0;
    this._solveAnim = 0;
    this._cinemaManualSolveT = null;
    this._order = [];
    this._connectTimes = [null, null, null];
    this._starScreen = [
      { x: 830, y: 415 },
      { x: 1090, y: 415 },
      { x: 960, y: 700 },
    ];
    this._domCache = new Map();
    this._focal = 1272.2;
    this._projDist = 36;
    this._tmpUnproj = new THREE.Vector3();
    this._fwd = new THREE.Vector3();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#03050d');
    this.camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 900);
    this.scene.add(this.camera);

    if (ctx.assets?.envMap) this.scene.environment = ctx.assets.envMap;

    this.glowTex = createGlowTexture(128);
    this.flareTex = makeFlareTexture();

    this._tmpV = new THREE.Vector3();
    this._tmpV2 = new THREE.Vector3();
    this._tmpWorld = new THREE.Vector3();
    this._vC0 = new THREE.Vector3();
    this._vC1 = new THREE.Vector3();
    this._vDir = new THREE.Vector3();
    this._vPerp = new THREE.Vector3();
    this._vAway = new THREE.Vector3();
    this._vP = new THREE.Vector3();
    this._vPNext = new THREE.Vector3();
    this._vPPrev = new THREE.Vector3();
    this._vAhead = new THREE.Vector3();
    this._camPos = new THREE.Vector3();
    this._camTgt = new THREE.Vector3();
    this._ridePos = new THREE.Vector3();
    this._rideTgt = new THREE.Vector3();
    this._bridgeMid = new THREE.Vector3();

    // ---- shared band uniforms ----
    this.band = {
      wO: { value: 1 }, wUV: { value: 0 }, wIR: { value: 0 }, wR: { value: 0 }, wX: { value: 0 },
    };
    this.uDim = { value: 1 };
    this._timeMats = [];
    this._focalMats = [];
    this._dimMats = [];

    // ---- entry anchor: unproject through exact MC1 entry pose ----
    const el0 = 32 * DEG;
    this.camera.position.set(0, Math.sin(el0) * ENTRY_DIST, Math.cos(el0) * ENTRY_DIST);
    this.camera.lookAt(0, -0.62, 0);
    this.camera.updateMatrixWorld(true);
    this.camera.updateProjectionMatrix();
    const c0 = this._unprojToPlaneY(this.camera, 800, 565, 0);
    const c1 = this._unprojToPlaneY(this.camera, 1120, 475, 0);
    this._c0Base = c0.clone();
    this._c1Base = c1.clone();
    this.B0 = new THREE.Vector3(0, 0, 0);
    this._vC0.copy(c0);
    this._vC1.copy(c1);

    this._buildLights();
    this._buildBackground();
    this._buildGalaxySystem();
    this._buildProjectMiniGalaxies();
    this._buildCurveSystems();
    this._buildRadioAndXray();
    this._buildTourCameraPath();
    this._buildPelicanCurve();
    this._buildPelicanTrail();
    this._buildPuzzleStars();
    this._buildStarHalo();
    this._buildStarPortals();
    this._buildPost();

    this.fx = makeComposer(ctx.renderer, this.scene, this.camera, {
      width: ctx.width || 1920,
      height: ctx.height || 1080,
      bloomStrength: 0.26,
      bloomRadius: 0.36,
      bloomThreshold: 0.97,
      extraPass: this.extraPass,
      exposure: 0.80,
    });

    this._buildDOM();

    // ---- Pelican on astral-starboard (hidden until t>=0.75s to keep MC1 entry seamless) ----
    this.rig = createPelicanRig({ stage: 'pbr', vehicle: 'astral-starboard', envMap: ctx.assets?.envMap || null });
    this.rig.setVehicle?.('astral-starboard');
    this._rigTrail = this.rig.group.getObjectByName('QuantumTrail') || null;
    if (this._rigTrail) this._rigTrail.visible = false;
    this.rig.group.scale.setScalar(1.48);
    this.rig.group.visible = false;
    // Keep pelican tracking lights always visible in scene (intensity gated) so NUM_POINT_LIGHTS never changes at t=0.75s (zero shader recompile!).
    this._pKey = new THREE.PointLight(0xffe6ba, 0, 18, 2);
    this._pRim = new THREE.PointLight(0x7be0ff, 0, 20, 2);
    this.scene.add(this._pKey, this._pRim);
    this._pKeyOff = new THREE.Vector3(-1.6, 2.8, 3.2);
    this._pRimOff = new THREE.Vector3(2.4, 1.4, -2.2);
    this.rig.group.traverse((o) => {
      if (o.isMesh || o.isSprite) o.renderOrder = 22;
    });
    this.scene.add(this.rig.group);
  }

  async init() {
    // Pre-seed pelican rig material state before engine.prewarmScene() so t=0.75-1.0s causes zero shader recompile.
    if (this.rig) {
      this.rig.setVehicle?.('astral-starboard');
      this.rig.update(1.0, {
        vehicle: 'astral-starboard',
        speed: 1.8,
        travel: 7.8,
        wingSpread: 0.84,
        wingFlap: 0.18,
        bank: 0,
        pitch: 0,
        flightY: 0,
        bendDir: -1,
        feetOff: false,
        headlight: 1.0,
      });
    }
  }

  // ------------------------------------------------------------------ math helpers
  _sampleKey(keys, col, t) {
    const n = keys.length;
    if (t <= keys[0][0]) return keys[0][col];
    if (t >= keys[n - 1][0]) return keys[n - 1][col];
    let i = 0;
    while (i < n - 2 && t > keys[i + 1][0]) i++;
    const t0 = keys[i][0];
    const t1 = keys[i + 1][0];
    const p0 = keys[i][col];
    const p1 = keys[i + 1][col];
    const pm = keys[Math.max(0, i - 1)];
    const pn = keys[Math.min(n - 1, i + 2)];
    const m0 = i === 0 ? (p1 - p0) / (t1 - t0) : (p1 - pm[col]) / (t1 - pm[0]);
    const m1 = i + 1 === n - 1 ? (p1 - p0) / (t1 - t0) : (pn[col] - p0) / (pn[0] - t0);
    const h = t1 - t0;
    const u = (t - t0) / h;
    const u2 = u * u;
    const u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * h * m0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * h * m1;
  }

  // Compute exact world positions of host & comp nuclei at time t
  _nucleiAt(t, outC0, outC1) {
    const th = 0.30 * smootherstep(0, 1, clamp(t / 18.2, 0, 1));
    const cth = Math.cos(th);
    const sth = Math.sin(th);
    const sepScale = 1 - 0.05 * smoothstep(0.8, 17.5, t) + 0.018 * Math.sin(t * 0.44);
    const rx0 = this._c0Base.x - this.B0.x;
    const rz0 = this._c0Base.z - this.B0.z;
    const rx1 = this._c1Base.x - this.B0.x;
    const rz1 = this._c1Base.z - this.B0.z;
    const br = smoothstep(0.8, 3.2, t);
    outC0.set(
      this.B0.x + (rx0 * cth - rz0 * sth) * sepScale,
      this._c0Base.y + 0.20 * Math.sin(t * 0.5 + 0.6) * br,
      this.B0.z + (rx0 * sth + rz0 * cth) * sepScale
    );
    outC1.set(
      this.B0.x + (rx1 * cth - rz1 * sth) * sepScale,
      this._c1Base.y - 0.22 * Math.sin(t * 0.44) * br,
      this.B0.z + (rx1 * sth + rz1 * cth) * sepScale
    );
  }

  // Compute exact world position of mini-galaxy #idx at time t (mirrors local orbital tether)
  _miniWorldAt(idx, t, out) {
    const mg = this.miniGalaxies[idx];
    const tmp0 = new THREE.Vector3();
    const tmp1 = new THREE.Vector3();
    this._nucleiAt(t, tmp0, tmp1);
    const parentPos = mg.parent === 'host' ? tmp0 : tmp1;
    // Gentle orbital drift around parent galaxy (zero phase offset so sculpted constellation layout stays exact)
    const driftAng = 0.014 * t * (mg.parent === 'host' ? 1 : -1);
    const ox = mg.offset.x * Math.cos(driftAng) - mg.offset.z * Math.sin(driftAng);
    const oz = mg.offset.x * Math.sin(driftAng) + mg.offset.z * Math.cos(driftAng);
    const oy = mg.offset.y + Math.sin(t * 0.55 + mg.idx * 1.13) * 0.26;
    return out.set(parentPos.x + ox, parentPos.y + oy, parentPos.z + oz);
  }

  _unprojToPlaneY(cam, px, py, planeY, out) {
    const v = (out || new THREE.Vector3()).set((px / 1920) * 2 - 1, -(py / 1080) * 2 + 1, 0.5).unproject(cam);
    v.sub(cam.position).normalize();
    const t = (planeY - cam.position.y) / (Math.abs(v.y) < 1e-5 ? -1e-5 : v.y);
    return v.multiplyScalar(t).add(cam.position);
  }

  _unprojDepth(cam, px, py, depth, out) {
    const v = this._tmpUnproj.set((px / 1920) * 2 - 1, -(py / 1080) * 2 + 1, 0.5).unproject(cam);
    v.sub(cam.position).normalize();
    cam.getWorldDirection(this._fwd);
    const t = depth / Math.max(0.08, v.dot(this._fwd));
    return out.copy(cam.position).addScaledVector(v, t);
  }

  _gauss(rng) {
    return (rng() + rng() + rng() - 1.5) * 1.15;
  }

  _bez(pts, s, out) {
    const o = out || new THREE.Vector3();
    const u = 1 - s;
    o.x = u * u * u * pts[0].x + 3 * u * u * s * pts[1].x + 3 * u * s * s * pts[2].x + s * s * s * pts[3].x;
    o.y = u * u * u * pts[0].y + 3 * u * u * s * pts[1].y + 3 * u * s * s * pts[2].y + s * s * s * pts[3].y;
    o.z = u * u * u * pts[0].z + 3 * u * u * s * pts[1].z + 3 * u * s * s * pts[2].z + s * s * s * pts[3].z;
    return o;
  }

  _orbitOffset(azDeg, elDeg, dist, target) {
    const az = azDeg * DEG;
    const el = elDeg * DEG;
    const ce = Math.cos(el);
    return new THREE.Vector3(
      target.x + Math.sin(az) * ce * dist,
      target.y + Math.sin(el) * dist,
      target.z + Math.cos(az) * ce * dist
    );
  }

  _tailRide(t, outPos, outTgt) {
    const p = clamp(0.27 + (t - 18.25) * 0.32, 0.27, 0.84);
    const pts = this._tailPts;
    const a = this._bez(pts, p, this._tmpV2.clone());
    const b = this._bez(pts, p + 0.30, new THREE.Vector3());
    const tan = b.clone().sub(a).normalize();
    outPos.copy(a).addScaledVector(tan, -4.2);
    outPos.y += 6.8;
    outTgt.copy(b);
    outTgt.y += 0.3;
  }

  // ------------------------------------------------------------------ build: lights & background
  _buildLights() {
    this.scene.add(new THREE.AmbientLight(0x9cb4e6, 0.5));
    const key = new THREE.DirectionalLight(0xffdfae, 1.35);
    key.position.set(-8, 14, 20);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x48d8ff, 1.05);
    rim.position.set(12, -6, -14);
    this.scene.add(rim);
  }

  _buildBackground() {
    const u = {
      uTime: { value: 0 },
      uLens: { value: 1 },
      uHalo0: { value: new THREE.Vector2(800, 520) },
      uHalo1: { value: new THREE.Vector2(1120, 520) },
      uR0: { value: 300 },
      uR1: { value: 230 },
      uW_opt: this.band.wO, uW_uv: this.band.wUV, uW_ir: this.band.wIR, uW_rad: this.band.wR, uW_x: this.band.wX,
    };
    this.bgUniforms = u;
    const mat = new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: BG_VERT,
      fragmentShader: BG_FRAG,
      depthTest: false,
      depthWrite: false,
      transparent: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    mesh.scale.set(162, 94, 1);
    mesh.position.set(0, 0, -180);
    mesh.frustumCulled = false;
    mesh.renderOrder = -100;
    this.camera.add(mesh);
    this.bgMesh = mesh;
    this._timeMats.push(u);
  }

  // ------------------------------------------------------------------ build: colliding main galaxies (MC1 tuned)
  _galaxySpecs() {
    return {
      host: {
        name: 'host', R: R_HOST, pal: 0, int: 1.04,
        wind: 2.32, armPh: 0.55, secPh: 2.25, spin: 0.052, bulge: 1.04,
        tiltX: 4.5, tiltZ: -3.0, tiltY: 0.35,
        // Warm golden-white core + blue-gold spiral arms (pixel-matched with blackhole.js MC1 exit)
        disk: {
          uCArm: [0.30, 0.52, 0.98], uCArm2: [0.92, 0.72, 0.38], uCBulge: [1.08, 0.88, 0.56],
          uCHII: [1.0, 0.34, 0.36], uCShock: [0.58, 0.44, 1.0], uCOld: [0.46, 0.25, 0.11],
        },
        jet: { lenUp: 1.30, lenDn: 0.98, rotX: 0.10, rotZ: 0.07 },
        cores: { color: 0xffd792, scale: 2.55, opacity: 0.11 },
        radio: { wind: 2.3, ph: 1.2, int: 1.0, lines: 12 },
      },
      comp: {
        name: 'comp', R: R_COMP, pal: 1, int: 0.94,
        wind: 2.72, armPh: 1.75, secPh: 0.15, spin: -0.082, bulge: 0.94,
        tiltX: -7.0, tiltZ: 6.0, tiltY: 1.0,
        // Cool violet-cyan core + soft dusty rose bands (MC1 contract)
        disk: {
          uCArm: [0.22, 0.62, 0.98], uCArm2: [0.58, 0.38, 1.0], uCBulge: [0.76, 0.86, 1.08],
          uCHII: [1.0, 0.42, 0.66], uCShock: [0.64, 0.48, 1.0], uCOld: [0.24, 0.18, 0.42],
        },
        jet: { lenUp: 1.05, lenDn: 0.82, rotX: -0.22, rotZ: 0.30 },
        cores: { color: 0xb6d6ff, scale: 1.95, opacity: 0.082 },
        radio: { wind: 2.6, ph: 2.8, int: 0.9, lines: 8 },
      },
    };
  }

  _buildGalaxySystem() {
    const specs = this._galaxySpecs();
    this.galaxies = {};
    const quadGeo = new THREE.PlaneGeometry(2.64, 2.64);
    quadGeo.rotateX(-Math.PI / 2);

    for (const key of ['host', 'comp']) {
      const sp = specs[key];
      const R = sp.R;
      const group = new THREE.Group();
      group.position.copy(key === 'host' ? this._c0Base : this._c1Base);
      group.rotation.order = 'YXZ';
      group.rotation.set(sp.tiltX * DEG, sp.tiltY * DEG, sp.tiltZ * DEG);
      group.updateMatrixWorld(true);
      this.scene.add(group);

      const diskU = {
        uTime: { value: 0 }, uSpin: { value: sp.spin }, uSeed: { value: key === 'host' ? 1.3 : 7.9 },
        uWind: { value: sp.wind }, uArmPh: { value: sp.armPh }, uSecPh: { value: sp.secPh }, uBulge: { value: sp.bulge },
        uInt: { value: sp.int },
        uCArm: { value: new THREE.Vector3(...sp.disk.uCArm) }, uCArm2: { value: new THREE.Vector3(...sp.disk.uCArm2) },
        uCBulge: { value: new THREE.Vector3(...sp.disk.uCBulge) }, uCHII: { value: new THREE.Vector3(...sp.disk.uCHII) },
        uCShock: { value: new THREE.Vector3(...sp.disk.uCShock) }, uCOld: { value: new THREE.Vector3(...sp.disk.uCOld) },
        uW_opt: this.band.wO, uW_uv: this.band.wUV, uW_ir: this.band.wIR,
      };
      const diskMat = new THREE.ShaderMaterial({
        uniforms: diskU, vertexShader: DISK_VERT, fragmentShader: DISK_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      });
      const disk = new THREE.Mesh(quadGeo, diskMat);
      disk.scale.setScalar(R);
      disk.renderOrder = 6;
      disk.frustumCulled = false;
      group.add(disk);
      this._timeMats.push(diskU);

      const dustQU = {
        uTime: diskU.uTime, uSpin: diskU.uSpin, uSeed: diskU.uSeed, uWind: diskU.uWind, uArmPh: diskU.uArmPh, uSecPh: diskU.uSecPh,
        uDustA: { value: 0.70 },
        uW_opt: this.band.wO, uW_uv: this.band.wUV, uW_ir: this.band.wIR,
      };
      const dustQMat = new THREE.ShaderMaterial({
        uniforms: dustQU, vertexShader: DISK_VERT, fragmentShader: DUSTQ_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
      });
      const dustQ = new THREE.Mesh(quadGeo, dustQMat);
      dustQ.scale.setScalar(R);
      dustQ.position.y = 0.02 * R;
      dustQ.renderOrder = 8;
      dustQ.frustumCulled = false;
      group.add(dustQ);

      const starData = this._genGalaxyStars(sp, key === 'host' ? 20261224 : 771203);
      const sGeo = new THREE.BufferGeometry();
      sGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(starData.count * 3), 3));
      sGeo.setAttribute('aPolar', new THREE.BufferAttribute(starData.polar, 4));
      sGeo.setAttribute('aSeed', new THREE.BufferAttribute(starData.seed, 4));
      sGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
      const starU = {
        uTime: { value: 0 }, uSpin: { value: sp.spin }, uRad: { value: R }, uFocal: { value: 1272 },
        uPal: { value: sp.pal }, uDim: this.uDim,
        uW_opt: this.band.wO, uW_uv: this.band.wUV, uW_ir: this.band.wIR, uW_rad: this.band.wR, uW_x: this.band.wX,
      };
      const starMat = new THREE.ShaderMaterial({
        uniforms: starU, vertexShader: STAR_VERT, fragmentShader: STAR_FRAG,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const stars = new THREE.Points(sGeo, starMat);
      stars.frustumCulled = false;
      stars.renderOrder = 5;
      group.add(stars);
      this._timeMats.push(starU);
      this._focalMats.push(starU);
      this._dimMats.push(starU);

      const dustData = this._genDustParticles(sp, key === 'host' ? 331 : 977);
      const dGeo = new THREE.BufferGeometry();
      dGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(dustData.count * 3), 3));
      dGeo.setAttribute('aPolar', new THREE.BufferAttribute(dustData.polar, 4));
      dGeo.setAttribute('aSeed', new THREE.BufferAttribute(dustData.seed, 4));
      dGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
      const mkDustMat = (mode) => {
        const u = {
          uTime: diskU.uTime, uSpin: diskU.uSpin, uRad: { value: R }, uFocal: { value: 1272 }, uMode: { value: mode },
          uW_opt: this.band.wO, uW_uv: this.band.wUV, uW_ir: this.band.wIR,
        };
        this._focalMats.push(u);
        return new THREE.ShaderMaterial({
          uniforms: u, vertexShader: DUST_VERT, fragmentShader: DUST_FRAG,
          transparent: true, depthWrite: false,
          blending: mode > 0.5 ? THREE.AdditiveBlending : THREE.NormalBlending,
        });
      };
      const dustDark = new THREE.Points(dGeo, mkDustMat(0));
      dustDark.frustumCulled = false;
      dustDark.renderOrder = 7;
      group.add(dustDark);
      const dustIR = new THREE.Points(dGeo, mkDustMat(1));
      dustIR.frustumCulled = false;
      dustIR.renderOrder = 7;
      group.add(dustIR);

      const jetData = this._genJetParticles(sp.jet, key === 'host' ? 551 : 883);
      const jGeo = new THREE.BufferGeometry();
      jGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(jetData.count * 3), 3));
      jGeo.setAttribute('aJet', new THREE.BufferAttribute(jetData.jet, 4));
      jGeo.setAttribute('aKind', new THREE.BufferAttribute(jetData.kind, 1));
      jGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
      const jetU = {
        uTime: diskU.uTime, uFocal: { value: 1272 }, uLenUp: { value: sp.jet.lenUp }, uLenDn: { value: sp.jet.lenDn },
        uRadJet: { value: R }, uDim: this.uDim,
        uW_opt: this.band.wO, uW_uv: this.band.wUV, uW_ir: this.band.wIR, uW_rad: this.band.wR, uW_x: this.band.wX,
      };
      const jetMat = new THREE.ShaderMaterial({
        uniforms: jetU, vertexShader: JET_VERT, fragmentShader: JET_FRAG,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const jets = new THREE.Points(jGeo, jetMat);
      jets.frustumCulled = false;
      jets.renderOrder = 9;
      const jetHolder = new THREE.Group();
      jetHolder.rotation.set(sp.jet.rotX, 0, sp.jet.rotZ);
      jetHolder.add(jets);
      group.add(jetHolder);
      this._focalMats.push(jetU);
      this._dimMats.push(jetU);

      const coreSprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.glowTex, color: sp.cores.color, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, opacity: sp.cores.opacity,
      }));
      coreSprite.scale.setScalar(sp.cores.scale);
      coreSprite.position.copy(key === 'host' ? this._c0Base : this._c1Base);
      coreSprite.renderOrder = 10;
      this.scene.add(coreSprite);

      const radioU = {
        uTime: diskU.uTime, uSpin: diskU.uSpin, uWindR: { value: sp.radio.wind }, uPhR: { value: sp.radio.ph },
        uSeed: { value: key === 'host' ? 2.7 : 8.3 }, uW_rad: this.band.wR, uInt: { value: sp.radio.int },
      };
      const radioMat = new THREE.ShaderMaterial({
        uniforms: radioU, vertexShader: DISK_VERT, fragmentShader: RADIO_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      });
      const radioQuad = new THREE.Mesh(quadGeo, radioMat);
      radioQuad.scale.setScalar(R);
      radioQuad.renderOrder = 6;
      radioQuad.frustumCulled = false;
      radioQuad.visible = false;
      group.add(radioQuad);

      const fieldLines = this._buildFieldLines(sp, R);
      fieldLines.visible = false;
      group.add(fieldLines);

      this.galaxies[key] = {
        group, disk, dustQ, stars, dustDark, dustIR, jets, coreSprite, radioQuad, fieldLines, spec: sp,
        uniforms: { diskU, dustQU, starU, jetU, radioU },
      };
    }
  }

  // ------------------------------------------------------------------ build: real world-space 3D project mini-galaxies (aggregated display layer)
  _buildProjectMiniGalaxies() {
    const projects = aggregateDisplayProjects(this.data.projects || []).slice(0, 10);
    const maxProjTotal = Math.max(...projects.map((p) => p.total || 1), 1);

    const miniQuadGeo = new THREE.PlaneGeometry(2.48, 2.48);
    miniQuadGeo.rotateX(-Math.PI / 2);

    this.miniGroup = new THREE.Group();
    this.scene.add(this.miniGroup);

    this.tetherGroup = new THREE.Group();
    this.scene.add(this.tetherGroup);

    // Pooled flowing tidal-ribbon particles across all 10 gravitational tethers (18 sparks × 10 = 180 pts)
    const TETHER_SPARKS = 18;
    const totalTS = projects.length * TETHER_SPARKS;
    this._tetherSparkPos = new Float32Array(totalTS * 3);
    this._tetherSparkSize = new Float32Array(totalTS);
    this._tetherSparkAlpha = new Float32Array(totalTS);
    this._tetherSparkCol = new Float32Array(totalTS * 3);
    this._tetherSparkSeeds = new Float32Array(totalTS);
    const tsRng = mulberry32(42077);
    for (let i = 0; i < totalTS; i++) {
      this._tetherSparkSeeds[i] = tsRng();
      this._tetherSparkSize[i] = 0.22 + tsRng() * 0.28;
      this._tetherSparkAlpha[i] = 0.35 + tsRng() * 0.55;
    }
    const tsGeo = new THREE.BufferGeometry();
    tsGeo.setAttribute('position', new THREE.BufferAttribute(this._tetherSparkPos, 3));
    tsGeo.setAttribute('aSize', new THREE.BufferAttribute(this._tetherSparkSize, 1));
    tsGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this._tetherSparkAlpha, 1));
    tsGeo.setAttribute('aColor', new THREE.BufferAttribute(this._tetherSparkCol, 3));
    tsGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.tetherSparkMat = new THREE.ShaderMaterial({
      uniforms: { uFocal: { value: 1272 }, uOpacity: { value: 0.7 } },
      vertexShader: SPARK_VERT,
      fragmentShader: SPARK_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.tetherSparks = new THREE.Points(tsGeo, this.tetherSparkMat);
    this.tetherSparks.frustumCulled = false;
    this.tetherSparks.renderOrder = 6;
    this.tetherGroup.add(this.tetherSparks);
    this._focalMats.push(this.tetherSparkMat.uniforms);
    this._tetherSparksPer = TETHER_SPARKS;

    this.miniGalaxies = projects.map((proj, idx) => {
      const def = MINI_ORBIT_DEFS[idx % MINI_ORBIT_DEFS.length];
      const ratio = clamp((proj.total || 1) / maxProjTotal, 0.001, 1);
      // Power-law physical radius scaling by real Token usage
      const rScale = 0.65 + 2.4 * Math.pow(ratio, 0.48);
      const brightness = 0.78 + 0.52 * Math.pow(ratio, 0.35);

      const group = new THREE.Group();
      group.rotation.order = 'YXZ';
      group.rotation.set(def.tilt[0] * DEG, def.tilt[1] * DEG, def.tilt[2] * DEG);
      this.miniGroup.add(group);

      // 1) Procedural spiral disk quad (multi-band aware)
      const diskU = {
        uTime: { value: 0 }, uSpin: { value: def.spin }, uSeed: { value: 11.7 + idx * 5.3 },
        uWind: { value: def.wind }, uArmPh: { value: def.armPh }, uSecPh: { value: def.secPh },
        uInt: { value: brightness }, uAlpha: { value: 1 },
        uCArm: { value: new THREE.Vector3(...def.armA) },
        uCArm2: { value: new THREE.Vector3(...def.armB) },
        uCBulge: { value: new THREE.Vector3(...def.bulge) },
        uCHII: { value: new THREE.Vector3(...def.hii) },
        uW_opt: this.band.wO, uW_uv: this.band.wUV, uW_ir: this.band.wIR, uW_rad: this.band.wR, uW_x: this.band.wX,
      };
      const diskMat = new THREE.ShaderMaterial({
        uniforms: diskU, vertexShader: DISK_VERT, fragmentShader: MINI_DISK_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      });
      const disk = new THREE.Mesh(miniQuadGeo, diskMat);
      disk.scale.setScalar(rScale);
      disk.renderOrder = 7;
      disk.frustumCulled = false;
      group.add(disk);
      this._timeMats.push(diskU);

      // 2) Rotating 3D spiral star points
      const rng = mulberry32(9001 + idx * 1733);
      const count = def.starCount;
      const polar = new Float32Array(count * 4);
      const seeds = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        const roll = rng();
        let r, th, y, kind, sz;
        if (roll < 0.66) {
          // main + secondary spiral arms
          r = 0.12 + Math.pow(rng(), 0.88) * 0.94;
          const arm = rng() < 0.5 ? 0 : Math.PI;
          const sec = rng() < 0.30;
          const w = (sec ? 0.06 : 0.11) + 0.14 * r;
          const sArc = this._gauss(rng) * w;
          th = (sec ? def.secPh : def.armPh) + def.wind * (sec ? 0.82 : 1.0) * Math.log(r + 0.14) + arm + sArc / Math.max(0.08, r);
          y = this._gauss(rng) * (0.025 + 0.03 * r);
          kind = 0;
          sz = 0.024 + Math.pow(rng(), 2.0) * 0.048;
        } else if (roll < 0.88) {
          // bright glowing bulge core
          r = Math.pow(rng(), 1.8) * 0.34 + 0.01;
          th = rng() * TAU;
          y = this._gauss(rng) * 0.42 * r;
          kind = 1;
          sz = 0.022 + Math.pow(rng(), 1.8) * 0.042;
        } else {
          // outer star halo
          r = 0.42 + rng() * 0.78;
          th = rng() * TAU;
          y = this._gauss(rng) * (0.14 + 0.18 * rng());
          kind = 2;
          sz = 0.018 + Math.pow(rng(), 2.2) * 0.036;
        }
        polar[i * 4] = r; polar[i * 4 + 1] = th; polar[i * 4 + 2] = y; polar[i * 4 + 3] = kind;
        seeds[i * 4] = 0.42 + rng() * 0.58; seeds[i * 4 + 1] = sz; seeds[i * 4 + 2] = rng(); seeds[i * 4 + 3] = rng();
      }
      const sGeo = new THREE.BufferGeometry();
      sGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      sGeo.setAttribute('aPolar', new THREE.BufferAttribute(polar, 4));
      sGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
      sGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
      const starU = {
        uTime: diskU.uTime, uSpin: diskU.uSpin, uRad: { value: rScale }, uFocal: { value: 1272 },
        uAlpha: { value: 1 }, uDim: this.uDim,
        uCArm: diskU.uCArm, uCArm2: diskU.uCArm2, uCBulge: diskU.uCBulge,
        uW_opt: this.band.wO, uW_uv: this.band.wUV, uW_ir: this.band.wIR, uW_rad: this.band.wR, uW_x: this.band.wX,
      };
      const starMat = new THREE.ShaderMaterial({
        uniforms: starU, vertexShader: MINI_STAR_VERT, fragmentShader: MINI_STAR_FRAG,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const stars = new THREE.Points(sGeo, starMat);
      stars.frustumCulled = false;
      stars.renderOrder = 8;
      group.add(stars);
      this._focalMats.push(starU);
      this._dimMats.push(starU);

      // 3) Dual soft core sprites (theme aura + crisp white nucleus)
      const colObj = new THREE.Color(def.hex);
      const haloSprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.glowTex, color: colObj, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.42 * brightness,
      }));
      haloSprite.scale.setScalar(rScale * 1.42);
      haloSprite.renderOrder = 9;
      group.add(haloSprite);

      const coreSprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.glowTex, color: 0xfff8ea, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.80,
      }));
      coreSprite.scale.setScalar(rScale * 0.56);
      coreSprite.renderOrder = 10;
      group.add(coreSprite);

      // 4) Fine 3D gravitational tidal tether line to parent galaxy
      const SEG = 28;
      const linePos = new Float32Array((SEG + 1) * 3);
      const lineCol = new Float32Array((SEG + 1) * 3);
      const parentCol = new THREE.Color(def.parent === 'host' ? '#ffd485' : '#8ed6ff');
      const tmpC = new THREE.Color();
      for (let s = 0; s <= SEG; s++) {
        const u = s / SEG;
        tmpC.copy(parentCol).lerp(colObj, u);
        lineCol[s * 3] = tmpC.r; lineCol[s * 3 + 1] = tmpC.g; lineCol[s * 3 + 2] = tmpC.b;
      }
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
      lineGeo.setAttribute('color', new THREE.BufferAttribute(lineCol, 3));
      const lineMat = new THREE.LineBasicMaterial({
        vertexColors: true, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const tetherLine = new THREE.Line(lineGeo, lineMat);
      tetherLine.frustumCulled = false;
      tetherLine.renderOrder = 5;
      this.tetherGroup.add(tetherLine);

      // Assign spark RGBs once
      for (let k = 0; k < TETHER_SPARKS; k++) {
        const si = idx * TETHER_SPARKS + k;
        this._tetherSparkCol[si * 3] = colObj.r * 0.8 + 0.2;
        this._tetherSparkCol[si * 3 + 1] = colObj.g * 0.8 + 0.2;
        this._tetherSparkCol[si * 3 + 2] = colObj.b * 0.8 + 0.2;
      }

      return {
        idx,
        proj,
        parent: def.parent,
        offset: new THREE.Vector3(...def.offset),
        driftPhase: idx * 0.628,
        rScale,
        brightness,
        hex: def.hex,
        color: colObj,
        labelDir: def.labelDir,
        labelOff: def.labelOff,
        group,
        diskU,
        starU,
        haloSprite,
        coreSprite,
        tetherLine,
        tetherPos: linePos,
        tetherMat: lineMat,
        tetherSeg: SEG,
        parentRadius: def.parent === 'host' ? R_HOST : R_COMP,
        worldPos: new THREE.Vector3(),
        ctrlPts: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
      };
    });
    tsGeo.attributes.aColor.needsUpdate = true;
  }

  // ------------------------------------------------------------------ build: continuous orbital tour camera path
  _portalMiniIdx(portalNum) {
    // Portals follow the top-3 projects by total, which are also miniGalaxies[0..2].
    if (!this.miniGalaxies?.length) return portalNum;
    return Math.min(portalNum, this.miniGalaxies.length - 1);
  }

  _buildTourCameraPath() {
    const tmpM = new THREE.Vector3();
    const tmpM2 = new THREE.Vector3();
    const tmpC0 = new THREE.Vector3();
    const tmpC1 = new THREE.Vector3();

    const makeAnchor = (t, posFn, tgtFn, roll, fov) => {
      const tgt = tgtFn(t);
      const pos = posFn(t, tgt);
      return { t, pos, tgt, roll, fov };
    };

    const el0 = 32 * DEG;
    const entryPos = new THREE.Vector3(0, Math.sin(el0) * ENTRY_DIST, Math.cos(el0) * ENTRY_DIST);
    const entryTgt = new THREE.Vector3(0, -0.62, 0);

    // Continuous camera choreography for 0.00–20.06s:
    // 0.00–4.45s: MC1 pixel-exact entry -> sweeping binary-star collision
    // 4.45–8.25s: Portal 1 (largest project) dive-orbit
    // 8.25–12.05s: Portal 2 (2nd project) first-person nebula pass
    // 12.05–15.85s: Portal 3 (3rd project) flank pull-back
    // 15.85–18.25s: 5-band escalating filter wheel (exact 2.40s)
    // 18.25–20.06s: Tidal tail wave dive -> MC2 anchor
    this._tourKeys = [
      // MC1 pixel-exact entry hold (0.0 → 0.92s)
      { t: 0.00, pos: entryPos.clone(), tgt: entryTgt.clone(), roll: 0.0, fov: 46 },
      { t: 0.60, pos: entryPos.clone().add(new THREE.Vector3(0.4, -0.5, -1.2)), tgt: entryTgt.clone().add(new THREE.Vector3(-0.2, 0.0, 0.0)), roll: -0.4, fov: 46 },
      // Binary-star collision sweeping orbit (0.92 → 4.45s)
      { t: 1.85, pos: new THREE.Vector3(-3.8, 17.6, 31.2), tgt: new THREE.Vector3(-2.6, 0.3, 1.4), roll: 2.2, fov: 47 },
      { t: 3.35, pos: new THREE.Vector3(3.4, 21.8, 33.4), tgt: new THREE.Vector3(0.2, 0.2, 0.4), roll: -1.4, fov: 48 },
      { t: 4.45, pos: new THREE.Vector3(-1.4, 15.6, 26.8), tgt: new THREE.Vector3(-3.2, 0.4, 2.0), roll: 3.2, fov: 49 },

      // Portal 1 window (4.45–8.25s): U3-2 Dive-Orbit
      makeAnchor(5.20, (t, tgt) => this._orbitOffset(-42, 34, 13.4, tgt), (t) => this._miniWorldAt(this._portalMiniIdx(0), t, tmpM).clone(), 5.8, 50),
      makeAnchor(6.15, (t, tgt) => this._orbitOffset(-6, 17, 10.6, tgt), (t) => this._miniWorldAt(this._portalMiniIdx(0), t, tmpM).clone(), 2.2, 46),
      makeAnchor(7.75, (t, tgt) => this._orbitOffset(30, 14, 9.6, tgt), (t) => this._miniWorldAt(this._portalMiniIdx(0), t, tmpM).clone(), -3.6, 48),

      // Portal 2 window (8.25–12.05s): U3-2 First-Person Nebula Run
      makeAnchor(9.10, (t, tgt) => this._orbitOffset(24, 7, 11.8, tgt), (t) => this._miniWorldAt(this._portalMiniIdx(1), t, tmpM).clone(), 2.8, 56),
      makeAnchor(10.15, (t, tgt) => this._orbitOffset(4, 5, 7.6, tgt), (t) => this._miniWorldAt(this._portalMiniIdx(1), t, tmpM).clone(), 0.4, 58),
      makeAnchor(11.65, (t, tgt) => this._orbitOffset(-22, 8, 8.2, tgt), (t) => this._miniWorldAt(this._portalMiniIdx(1), t, tmpM).clone(), -2.2, 54),

      // Portal 3 window (12.05–15.85s): U3-2 Flank Tracking Pull-Back
      makeAnchor(12.95, (t, tgt) => this._orbitOffset(122, 22, 9.4, tgt), (t) => this._miniWorldAt(this._portalMiniIdx(2), t, tmpM).clone(), -2.6, 47),
      makeAnchor(14.15, (t, tgt) => this._orbitOffset(160, 24, 13.6, tgt), (t) => this._miniWorldAt(this._portalMiniIdx(2), t, tmpM).clone(), -0.6, 46),
      { t: 15.25, pos: new THREE.Vector3(-4.0, 26.8, 35.6), tgt: new THREE.Vector3(0.0, 0.2, 0.0), roll: 0.4, fov: 48 },

      // 5-band escalating spectral filter wheel (15.85 → 18.25s, exact 2.40s)
      { t: BAND_T0, pos: new THREE.Vector3(-0.6, 23.6, 36.6), tgt: new THREE.Vector3(0.0, 0.2, 0.0), roll: 0.0, fov: 47 },
      { t: BAND_T1, pos: new THREE.Vector3(4.6, 23.2, 36.4), tgt: new THREE.Vector3(0.0, 0.2, 0.0), roll: 0.0, fov: 47 },

      // Tidal tail dive → MC2 wave anchor (18.25 → 20.06s)
      { t: 19.10, pos: new THREE.Vector3(14.8, 12.6, 22.8), tgt: new THREE.Vector3(0.4, 0.2, -0.2), roll: 0.0, fov: 46 },
      { t: 20.06, pos: new THREE.Vector3(14.8, 6.2, 13.8), tgt: new THREE.Vector3(0.8, 0.3, -0.5), roll: 0.0, fov: 46 },
    ];

    this._tourTimes = this._tourKeys.map((k) => k.t);
    this._tourRolls = this._tourKeys.map((k) => [k.t, k.roll]);
    this._tourFovs = this._tourKeys.map((k) => [k.t, k.fov]);
    this._camPosCurve = new THREE.CatmullRomCurve3(this._tourKeys.map((k) => k.pos), false, 'centripetal', 0.5);
    this._camTgtCurve = new THREE.CatmullRomCurve3(this._tourKeys.map((k) => k.tgt), false, 'centripetal', 0.5);
  }

  _sampleTourU(t) {
    const times = this._tourTimes;
    const N = times.length;
    if (t <= times[0]) return 0;
    if (t >= times[N - 1]) return 1;
    for (let i = 0; i < N - 1; i++) {
      if (t <= times[i + 1]) {
        const span = Math.max(1e-5, times[i + 1] - times[i]);
        let local = (t - times[i]) / span;
        // Stronger ease-in-out dwell curve during project stops so camera visibly settles onto each nebula
        if (i >= 2 && i <= 17) {
          local = lerp(local, smootherstep(0, 1, local), 0.62);
        }
        return (i + local) / (N - 1);
      }
    }
    return 1;
  }

  _tourCamAt(t, outPos, outTgt) {
    const u = this._sampleTourU(t);
    this._camPosCurve.getPoint(u, outPos);
    this._camTgtCurve.getPoint(u, outTgt);
  }

  // ------------------------------------------------------------------ build: main galaxy stars/dust/jets/field lines
  _genGalaxyStars(sp, seed) {
    const rng = mulberry32(seed);
    const host = sp.pal === 0;
    const N = { young: host ? 10500 : 5200, bulge: host ? 4300 : 2100, old: host ? 7600 : 3900, glob: host ? 210 : 140, shock: host ? 1300 : 420, hii: host ? 560 : 360 };
    const total = N.young + N.bulge + N.old + N.glob + N.shock + N.hii + (host ? 0 : 46);
    const polar = new Float32Array(total * 4);
    const seeds = new Float32Array(total * 4);
    let idx = 0;
    const push = (r, th, y, kind, size, tint, bright) => {
      polar[idx * 4] = r; polar[idx * 4 + 1] = th; polar[idx * 4 + 2] = y; polar[idx * 4 + 3] = kind;
      seeds[idx * 4] = bright; seeds[idx * 4 + 1] = size; seeds[idx * 4 + 2] = tint; seeds[idx * 4 + 3] = rng();
      idx++;
    };
    const armW = (r, mul = 1) => (0.080 + 0.150 * r) * mul;

    for (let i = 0; i < N.young; i++) {
      const secondary = rng() < (host ? 0.30 : 0.38);
      let r, th;
      if (!secondary) {
        r = 0.13 + Math.pow(rng(), 0.92) * 0.92;
        const k = rng() < 0.5 ? 0 : 1;
        const brk = 0.16 + 0.84 * smoothstep(0.30, 0.50, vn1(r * 4.6 + k * 7.3, seed % 97));
        if (rng() > brk) r = 0.13 + Math.pow(rng(), 0.92) * 0.92;
        const w = armW(r) * (k === 1 ? 1.12 : 0.92);
        const sArc = this._gauss(rng) * 0.70 * w;
        th = sp.armPh + sp.wind * Math.log(r + 0.16) + k * Math.PI + sArc / Math.max(0.06, r) + (rng() - 0.5) * 0.06;
      } else {
        const k = rng() < 0.5 ? 0 : 1;
        const rMax = k === 1 ? 0.88 : 0.58;
        r = 0.18 + Math.pow(rng(), 0.85) * (rMax - 0.18);
        const w = (0.045 + 0.082 * r) * (k === 1 ? 1.06 : 0.82);
        const sArc = this._gauss(rng) * 0.70 * w;
        th = sp.secPh + sp.wind * 0.80 * Math.log(r + 0.16) + k * Math.PI + sArc / Math.max(0.06, r) + (rng() - 0.5) * 0.08;
      }
      const y = this._gauss(rng) * (0.016 + 0.014 * r);
      push(r, th, y, 0, 0.011 + Math.pow(rng(), 2.2) * 0.022, rng(), 0.45 + rng() * 0.55);
    }
    for (let i = 0; i < N.bulge; i++) {
      const rr = Math.pow(rng(), 1.9) * 0.36 + 0.008;
      const th = rng() * TAU;
      const y = this._gauss(rng) * 0.42 * rr;
      push(rr, th, y, 1, 0.011 + Math.pow(rng(), 2.0) * 0.020, rng(), 0.4 + rng() * 0.6);
    }
    for (let i = 0; i < N.old; i++) {
      const halo = rng() < 0.24;
      const r = halo ? 0.45 + Math.pow(rng(), 0.8) * 0.95 : 0.22 + Math.pow(rng(), 0.72) * 0.90;
      const th = rng() * TAU;
      const thick = halo ? 0.32 + 0.30 * rng() : 0.085 + 0.17 * Math.exp(-r * 1.2) + 0.05 * rng();
      const y = this._gauss(rng) * 0.62 * thick;
      push(r, th, y, 3, 0.010 + Math.pow(rng(), 2.2) * 0.020, rng(), 0.35 + rng() * 0.65);
    }
    for (let i = 0; i < N.glob; i++) {
      const r = 0.28 + Math.pow(rng(), 0.7) * 1.45;
      const th = rng() * TAU;
      const y = this._gauss(rng) * (0.12 + 0.34 * rng()) * (r < 0.8 ? 1.0 : 1.3);
      push(r, th, y, 4, 0.030 + Math.pow(rng(), 1.8) * 0.055, rng(), 0.55 + rng() * 0.45);
    }
    for (let i = 0; i < N.shock; i++) {
      const k = rng() < 0.5 ? 0 : 1;
      const r = 0.16 + Math.pow(rng(), 0.9) * 0.86;
      const w = armW(r) * (k === 1 ? 1.12 : 0.92);
      const sArc = -w * (0.92 + this._gauss(rng) * 0.16);
      const th = sp.armPh + sp.wind * Math.log(r + 0.16) + k * Math.PI + sArc / Math.max(0.06, r);
      push(r, th, this._gauss(rng) * 0.02, 5, 0.009 + Math.pow(rng(), 2.0) * 0.014, rng(), 0.4 + rng() * 0.6);
    }
    for (let i = 0; i < N.hii; i++) {
      const k = rng() < 0.5 ? 0 : 1;
      const r = 0.20 + Math.pow(rng(), 0.85) * 0.74;
      const w = armW(r) * (k === 1 ? 1.10 : 0.90);
      const sArc = this._gauss(rng) * 0.42 * w;
      const th = sp.armPh + sp.wind * Math.log(r + 0.16) + k * Math.PI + sArc / Math.max(0.06, r);
      push(r, th, this._gauss(rng) * 0.018, 2, 0.028 + Math.pow(rng(), 1.6) * 0.050, rng(), 0.6 + rng() * 0.4);
    }
    if (!host) {
      for (let i = 0; i < 46; i++) {
        const r = 0.24 + rng() * 0.55;
        const k = rng() < 0.5 ? 0 : 1;
        const th = sp.armPh + sp.wind * Math.log(r + 0.16) + k * Math.PI + this._gauss(rng) * 0.12;
        polar[idx * 4] = r; polar[idx * 4 + 1] = th; polar[idx * 4 + 2] = 0; polar[idx * 4 + 3] = 2;
        seeds[idx * 4] = 1.0; seeds[idx * 4 + 1] = 0.075 + rng() * 0.05; seeds[idx * 4 + 2] = 0.92 + rng() * 0.08; seeds[idx * 4 + 3] = rng();
        idx++;
      }
    }
    return { count: idx, polar: polar.subarray(0, idx * 4), seed: seeds.subarray(0, idx * 4) };
  }

  _genDustParticles(sp, seed) {
    const rng = mulberry32(seed);
    const host = sp.pal === 0;
    const count = host ? 2400 : 1200;
    const polar = new Float32Array(count * 4);
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const k = rng() < 0.5 ? 0 : 1;
      const r = 0.2 + Math.pow(rng(), 0.9) * 0.82;
      const w = (0.080 + 0.150 * r) * (k === 1 ? 1.12 : 0.92);
      const sArc = -w * (0.62 + rng() * 0.55) + this._gauss(rng) * 0.10 * w;
      const th = sp.armPh + sp.wind * Math.log(r + 0.16) + k * Math.PI + sArc / Math.max(0.06, r);
      polar[i * 4] = r; polar[i * 4 + 1] = th; polar[i * 4 + 2] = this._gauss(rng) * 0.012; polar[i * 4 + 3] = 0;
      seeds[i * 4] = rng(); seeds[i * 4 + 1] = 0.06 + Math.pow(rng(), 1.6) * 0.13; seeds[i * 4 + 2] = rng(); seeds[i * 4 + 3] = rng();
    }
    return { count, polar, seed: seeds };
  }

  _genJetParticles(jetCfg, seed) {
    void jetCfg;
    const rng = mulberry32(seed);
    const nKnots = 900;
    const nLobes = 54;
    const count = nKnots + nLobes;
    const jet = new Float32Array(count * 4);
    const kind = new Float32Array(count);
    for (let i = 0; i < nKnots; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const s = Math.pow(rng(), 0.82) * 0.99;
      jet[i * 4] = side; jet[i * 4 + 1] = s; jet[i * 4 + 2] = Math.pow(rng(), 3.0); jet[i * 4 + 3] = rng();
      kind[i] = 0;
    }
    for (let i = 0; i < nLobes; i++) {
      const idx = nKnots + i;
      const side = i % 2 === 0 ? 1 : -1;
      jet[idx * 4] = side; jet[idx * 4 + 1] = 0.72 + rng() * 0.42; jet[idx * 4 + 2] = Math.pow(rng(), 1.3); jet[idx * 4 + 3] = rng();
      kind[idx] = 1;
    }
    return { count, jet, kind };
  }

  _buildFieldLines(sp, R) {
    const rng = mulberry32(sp.pal === 0 ? 4441 : 9191);
    const pos = [];
    const col = [];
    const cA = new THREE.Color('#2dd4bf');
    const cB = new THREE.Color('#6fe3ff');
    const cC = new THREE.Color('#9bf4e6');
    const pushLine = (fn, n) => {
      let prev = null;
      for (let i = 0; i <= n; i++) {
        const s = i / n;
        const p = fn(s);
        const c = new THREE.Color().copy(cA).lerp(cB, Math.sin(s * Math.PI)).lerp(cC, s * 0.35);
        if (prev) {
          pos.push(prev.p.x, prev.p.y, prev.p.z, p.x, p.y, p.z);
          col.push(prev.c.r, prev.c.g, prev.c.b, c.r * 0.55, c.g * 0.55, c.b * 0.55);
        }
        prev = { p, c };
      }
    };
    for (let l = 0; l < sp.radio.lines; l++) {
      const th0 = (l / sp.radio.lines) * TAU + rng() * 0.3;
      const wind = sp.radio.wind * (0.92 + rng() * 0.16);
      const wig = 0.10 + rng() * 0.12;
      pushLine((s) => {
        const r = 0.16 + s * 0.92;
        const th = th0 + wind * Math.log(r + 0.16) + wig * Math.sin(r * 13.0 + th0 * 3.0);
        const y = 0.018 * Math.sin(r * 18.0 + th0 * 2.0);
        return new THREE.Vector3(Math.cos(th) * r * R, y * R, Math.sin(th) * r * R);
      }, 46);
    }
    for (let l = 0; l < 4; l++) {
      const th0 = (l / 4) * TAU + 0.4;
      const tilt = 0.25 + rng() * 0.3;
      pushLine((s) => {
        const ang = s * Math.PI;
        const r = 0.28 + Math.sin(ang) * 0.55;
        const th = th0 + ang * 0.7;
        return new THREE.Vector3(Math.cos(th) * r * R, Math.sin(ang) * tilt * 1.25 * R, Math.sin(th) * r * R);
      }, 30);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const mat = new THREE.LineBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    lines.renderOrder = 9;
    lines.userData.mat = mat;
    return lines;
  }

  // ------------------------------------------------------------------ build: intergalactic curves
  _buildCurveSystems() {
    this.interGroup = new THREE.Group();
    this.scene.add(this.interGroup);
    this.curveSystems = {};
    const rng = mulberry32(880021);

    const defs = {
      bridgeGas: {
        count: 620, soft: true, sMin: 0.22, sMax: 0.70, width: 0.88, flat: 0.60, flow: 0.042, knotProb: 0.82, midMix: 0.30, gain: 0.11,
        colA: [1.0, 0.78, 0.44], colB: [0.46, 0.62, 1.0], colK: [0.95, 0.62, 0.82], aj: [0.58, 0.72, 0.54, 0.26, 0.72],
      },
      bridgeStars: {
        count: 3800, soft: false, width: 0.66, flat: 0.85, flow: 0.055, knotProb: 0.952, midMix: 0.25, gain: 0.28, starMin: 0.028, starMax: 0.062, knotMin: 0.09, knotMax: 0.17,
        colA: [1.0, 0.82, 0.50], colB: [0.54, 0.68, 1.0], colK: [1.0, 0.72, 0.86], aj: [0.98, 1.12, 0.78, 0.36, 0.62],
      },
      shock: {
        count: 2600, soft: false, width: 0.82, flat: 0.80, flow: 0.07, knotProb: 0.88, midMix: 0.0, gain: 0.52, starMin: 0.026, starMax: 0.058, knotMin: 0.075, knotMax: 0.15,
        colA: [1.0, 0.28, 0.40], colB: [1.0, 0.55, 0.48], colK: [1.0, 0.62, 0.78], aj: [0.95, 1.15, 0.85, 0.20, 0.76],
      },
      tailLong: {
        count: 12000, soft: false, width: 2.35, flat: 0.55, flow: 0.05, knotProb: 0.975, midMix: 0.0, gain: 0.74, starMin: 0.014, starMax: 0.036, knotMin: 0.032, knotMax: 0.068,
        colA: [0.62, 0.80, 1.0], colB: [0.22, 0.20, 0.88], colK: [0.64, 0.48, 1.0], aj: [0.95, 1.1, 0.50, 0.14, 0.34],
      },
      tailShort: {
        count: 7400, soft: false, width: 2.00, flat: 0.55, flow: 0.06, knotProb: 0.976, midMix: 0.0, gain: 0.74, starMin: 0.013, starMax: 0.032, knotMin: 0.030, knotMax: 0.062,
        colA: [0.55, 0.80, 1.0], colB: [0.20, 0.32, 0.90], colK: [0.55, 0.50, 1.0], aj: [0.95, 1.1, 0.50, 0.14, 0.34],
      },
      plumeUp: {
        count: 760, soft: true, sMin: 0.13, sMax: 0.40, width: 1.55, flat: 0.9, flow: 0.034, knotProb: 0.80, midMix: 0.0, gain: 0.075,
        colA: [0.40, 0.74, 1.0], colB: [0.58, 0.45, 1.0], colK: [0.66, 0.56, 1.0], aj: [0.50, 0.62, 0.42, 0.08, 0.62],
      },
      plumeDn: {
        count: 560, soft: true, sMin: 0.12, sMax: 0.36, width: 1.35, flat: 0.9, flow: 0.04, knotProb: 0.8, midMix: 0.0, gain: 0.07,
        colA: [0.40, 0.80, 1.0], colB: [0.52, 0.48, 1.0], colK: [0.62, 0.58, 1.0], aj: [0.46, 0.58, 0.40, 0.08, 0.58],
      },
    };

    const lanesOf = { bridgeGas: 4, bridgeStars: 5, shock: 4, tailLong: 7, tailShort: 6, plumeUp: 1, plumeDn: 1 };
    for (const name of Object.keys(defs)) {
      const P = defs[name];
      const mat = makeCurveMaterial(P);
      mat.uniforms.uW_opt = this.band.wO;
      mat.uniforms.uW_uv = this.band.wUV;
      mat.uniforms.uW_ir = this.band.wIR;
      mat.uniforms.uW_rad = this.band.wR;
      mat.uniforms.uW_x = this.band.wX;
      mat.uniforms.uDim = this.uDim;
      const n = P.count;
      const pos = new Float32Array(n * 3);
      const curve = new Float32Array(n * 4);
      const seeds = new Float32Array(n * 4);
      const lanes = lanesOf[name];
      for (let i = 0; i < n; i++) {
        const s0 = rng();
        const lane = lanes === 1 ? this._gauss(rng) * 0.25 : (Math.floor(rng() * lanes) / (lanes - 1)) * 2 - 1;
        curve[i * 4] = s0; curve[i * 4 + 1] = lane; curve[i * 4 + 2] = rng(); curve[i * 4 + 3] = rng();
        seeds[i * 4] = rng(); seeds[i * 4 + 1] = rng(); seeds[i * 4 + 2] = rng(); seeds[i * 4 + 3] = rng();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aCurve', new THREE.BufferAttribute(curve, 4));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      pts.renderOrder = name.startsWith('plume') || name === 'bridgeGas' ? 4 : 6;
      this.interGroup.add(pts);
      this.curveSystems[name] = { points: pts, mat, uniforms: mat.uniforms };
      this._timeMats.push(mat.uniforms);
      this._focalMats.push(mat.uniforms);
      this._dimMats.push(mat.uniforms);
    }
  }

  // ------------------------------------------------------------------ build: X-ray hot gas & point sources
  _buildRadioAndXray() {
    const rng = mulberry32(606061);
    const c0 = this._c0Base;
    const c1 = this._c1Base;
    const dir = new THREE.Vector3().subVectors(c1, c0).normalize();
    const perp = new THREE.Vector3(dir.z, 0, -dir.x);
    const sep = c0.distanceTo(c1);
    const away = dir.clone().negate();

    const bridgeP = this._bridgeCtrl(c0, c1, dir, perp);
    const shockP = this._shockCtrl(c0, c1, dir, perp, sep);
    const plumeUP = this._plumeCtrl(c0, away, perp, 1);
    const plumeDP = this._plumeCtrl(c1, dir, perp, -1);
    const tailLP = this._tailLCtrl(c0, dir, perp);
    const tailSP = this._tailSCtrl(c1, dir, perp);

    const bubbles = 1150;
    const sources = 52;
    const count = bubbles + sources;
    const pos = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 4);
    const kind = new Float32Array(count);
    const tmp = new THREE.Vector3();
    const sampleBezier = (pts, s) => this._bez(pts, clamp(s, 0, 1), tmp).clone();
    const addBubble = (i, p, size, tint, alpha) => {
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      seeds[i * 4] = size; seeds[i * 4 + 1] = tint; seeds[i * 4 + 2] = rng(); seeds[i * 4 + 3] = alpha;
      kind[i] = 0;
    };
    for (let i = 0; i < bubbles; i++) {
      const pick = rng();
      let p = new THREE.Vector3();
      let size = 0.5 + Math.pow(rng(), 1.6) * 1.5;
      if (pick < 0.30) {
        p.copy(sampleBezier(shockP, rng()));
        p.x += this._gauss(rng) * 1.5; p.y += this._gauss(rng) * 0.9; p.z += this._gauss(rng) * 1.5;
        size *= 0.9;
      } else if (pick < 0.48) {
        p.copy(sampleBezier(bridgeP, rng()));
        p.x += this._gauss(rng) * 1.1; p.y += this._gauss(rng) * 0.8; p.z += this._gauss(rng) * 1.1;
      } else if (pick < 0.62) {
        p.set(c0.x + this._gauss(rng) * 2.2, c0.y + this._gauss(rng) * 1.3, c0.z + this._gauss(rng) * 2.2);
      } else if (pick < 0.72) {
        p.set(c1.x + this._gauss(rng) * 1.8, c1.y + this._gauss(rng) * 1.0, c1.z + this._gauss(rng) * 1.8);
      } else if (pick < 0.90) {
        const up = rng() < 0.62;
        p.copy(sampleBezier(up ? plumeUP : plumeDP, rng()));
        p.x += this._gauss(rng) * 1.1; p.y += this._gauss(rng) * 1.1; p.z += this._gauss(rng) * 1.1;
        size *= 0.85;
      } else {
        p.copy(sampleBezier(rng() < 0.6 ? tailLP : tailSP, rng() * 0.8));
        p.x += this._gauss(rng) * 1.2; p.y += this._gauss(rng) * 0.6; p.z += this._gauss(rng) * 1.2;
      }
      addBubble(i, p, size, rng(), 0.045 + rng() * 0.085);
    }
    const srcPos = [
      [c0.clone().add(new THREE.Vector3(0, 0.12, 0)), 0.72, 1.0],
      [c1.clone().add(new THREE.Vector3(0, 0.10, 0)), 0.56, 1.0],
    ];
    for (let i = 0; i < 12; i++) {
      const r = 0.2 + rng() * 0.72; const th = rng() * TAU;
      srcPos.push([new THREE.Vector3(c0.x + Math.cos(th) * r * R_HOST, c0.y + this._gauss(rng) * 0.2, c0.z + Math.sin(th) * r * R_HOST), 0.13 + rng() * 0.12, 0.85]);
    }
    for (let i = 0; i < 8; i++) {
      const r = 0.2 + rng() * 0.66; const th = rng() * TAU;
      srcPos.push([new THREE.Vector3(c1.x + Math.cos(th) * r * R_COMP, c1.y + this._gauss(rng) * 0.2, c1.z + Math.sin(th) * r * R_COMP), 0.12 + rng() * 0.10, 0.85]);
    }
    for (let i = 0; i < 10; i++) {
      const p = sampleBezier(shockP, rng());
      p.x += this._gauss(rng) * 0.5; p.y += this._gauss(rng) * 0.4; p.z += this._gauss(rng) * 0.5;
      srcPos.push([p, 0.14 + rng() * 0.14, 0.9]);
    }
    for (let i = 0; i < 10; i++) {
      const onHost = rng() < 0.55;
      const base = onHost ? c0 : c1;
      const side = rng() < 0.5 ? 1 : -1;
      const len = (onHost ? 8.4 : 5.4) * (0.35 + rng() * 0.68);
      srcPos.push([new THREE.Vector3(base.x + this._gauss(rng) * 0.3, base.y + side * len, base.z + this._gauss(rng) * 0.3), 0.15 + rng() * 0.16, 0.85]);
    }
    let si = bubbles;
    for (let k = 0; k < srcPos.length && si < count; k++, si++) {
      const [p, size, alpha] = srcPos[k];
      pos[si * 3] = p.x; pos[si * 3 + 1] = p.y; pos[si * 3 + 2] = p.z;
      seeds[si * 4] = size; seeds[si * 4 + 1] = rng() * 0.9; seeds[si * 4 + 2] = rng(); seeds[si * 4 + 3] = alpha;
      kind[si] = 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    geo.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.xrayUniforms = {
      uTime: { value: 0 }, uFocal: { value: 1272 }, uW_x: this.band.wX, uDim: this.uDim,
    };
    const xrayMat = new THREE.ShaderMaterial({
      uniforms: this.xrayUniforms, vertexShader: XRAY_VERT, fragmentShader: XRAY_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.xrayPoints = new THREE.Points(geo, xrayMat);
    this.xrayPoints.frustumCulled = false;
    this.xrayPoints.renderOrder = 12;
    this.xrayPoints.visible = false;
    this.scene.add(this.xrayPoints);
    this._timeMats.push(this.xrayUniforms);
    this._focalMats.push(this.xrayUniforms);
    this._dimMats.push(this.xrayUniforms);
  }

  _bridgeCtrl(c0, c1, dir, perp) {
    const a = c0.clone().addScaledVector(dir, R_HOST * 0.44); a.y += 0.15;
    const b = c1.clone().addScaledVector(dir, -R_COMP * 0.50); b.y += 0.10;
    const p1 = a.clone().addScaledVector(dir, 1.5).addScaledVector(perp, -0.45); p1.y += 1.0;
    const p2 = b.clone().addScaledVector(dir, -1.5).addScaledVector(perp, 0.35); p2.y += 0.32;
    return [a, p1, p2, b];
  }
  _shockCtrl(c0, c1, dir, perp, sep) {
    const m = c0.clone().addScaledVector(dir, sep * 0.60);
    const p0 = m.clone().addScaledVector(dir, 0.6).addScaledVector(perp, 2.9); p0.y -= 0.9;
    const p1 = m.clone().addScaledVector(dir, 2.0).addScaledVector(perp, 1.7); p1.y += 0.2;
    const p2 = m.clone().addScaledVector(dir, 1.8).addScaledVector(perp, -1.1); p2.y += 0.9;
    const p3 = m.clone().addScaledVector(dir, 0.2).addScaledVector(perp, -3.0); p3.y += 1.5;
    return [p0, p1, p2, p3];
  }
  _tailLCtrl(c0, dir, perp) {
    const away = dir.clone().negate();
    const p0 = c0.clone().addScaledVector(away, R_HOST * 0.52); p0.y += 0.12;
    const p1 = c0.clone().addScaledVector(away, 5.6).addScaledVector(perp, 1.5); p1.y += 0.9;
    const p2 = c0.clone().addScaledVector(away, 13.5).addScaledVector(perp, 5.2); p2.y += 2.5;
    const p3 = c0.clone().addScaledVector(away, 21.5).addScaledVector(perp, 11.0); p3.y += 3.2;
    return [p0, p1, p2, p3];
  }
  _tailSCtrl(c1, dir, perp) {
    const p0 = c1.clone().addScaledVector(dir, R_COMP * 0.5); p0.y -= 0.1;
    const p1 = c1.clone().addScaledVector(dir, 4.2).addScaledVector(perp, -1.6); p1.y -= 0.7;
    const p2 = c1.clone().addScaledVector(dir, 9.6).addScaledVector(perp, -4.4); p2.y -= 1.8;
    const p3 = c1.clone().addScaledVector(dir, 15.5).addScaledVector(perp, -8.0); p3.y -= 2.3;
    return [p0, p1, p2, p3];
  }
  _plumeCtrl(base, outDir, perp, sign) {
    const p0 = base.clone().addScaledVector(outDir, (sign > 0 ? R_HOST : R_COMP) * 0.40); p0.y += sign * 0.30;
    const p1 = base.clone().addScaledVector(outDir, 3.0).addScaledVector(perp, sign * 0.6); p1.y += sign * 2.6;
    const p2 = base.clone().addScaledVector(outDir, 6.5).addScaledVector(perp, sign * 1.6); p2.y += sign * 5.6;
    const p3 = base.clone().addScaledVector(outDir, 11.0).addScaledVector(perp, sign * 3.4); p3.y += sign * 8.6;
    return [p0, p1, p2, p3];
  }

  // ------------------------------------------------------------------ build: pelican astral-starboard curve & stardust wake
  _buildPelicanCurve() {
    const scratch = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 900);
    const pos = new THREE.Vector3();
    const tgt = new THREE.Vector3();
    // Starts cleanly off-screen bottom-left, glides along foreground edges during collision & portals
    const keys = [
      [0.65, -240, 1220, 16.0],
      [1.40, 280, 910, 13.8],
      [2.85, 440, 815, 12.2],
      [4.45, 1320, 845, 12.8],
      [6.15, 1580, 775, 13.6],
      [8.25, 360, 825, 13.4],
      [10.15, 330, 795, 13.6],
      [12.05, 1480, 845, 13.8],
      [14.15, 1610, 810, 14.4],
      [15.65, 1860, 880, 17.0],
      [16.80, 1680, 835, 17.4],
      [18.15, 1630, 785, 17.2],
      [19.20, 2060, 940, 18.8],
    ];
    const wPts = keys.map(([tt, sx, sy, depth]) => {
      this._tourCamAt(tt, pos, tgt);
      scratch.position.copy(pos);
      scratch.lookAt(tgt);
      scratch.fov = this._sampleKey(this._tourFovs, 1, tt);
      scratch.updateProjectionMatrix();
      scratch.updateMatrixWorld(true);
      return this._unprojDepth(scratch, sx, sy, depth, new THREE.Vector3());
    });
    this._pelCurve = new THREE.CatmullRomCurve3(wPts, false, 'centripetal');
    this._pelTimes = keys.map((s) => s[0]);
  }

  _pelicanPos(t) {
    const times = this._pelTimes;
    const N = times.length;
    let u = 1;
    if (t <= times[0]) u = 0;
    else if (t >= times[N - 1]) u = 1;
    else {
      for (let i = 0; i < N - 1; i++) {
        if (t <= times[i + 1]) {
          const f = smootherstep(0, 1, (t - times[i]) / (times[i + 1] - times[i]));
          u = (i + f) / (N - 1);
          break;
        }
      }
    }
    return this._pelCurve.getPoint(clamp(u, 0, 1));
  }

  _buildPelicanTrail() {
    const N = 112;
    const rng = mulberry32(73311);
    this._ptPos = new Float32Array(N * 3);
    this._ptSize = new Float32Array(N);
    this._ptAlpha = new Float32Array(N);
    const col = new Float32Array(N * 3);
    this._ptJitter = new Float32Array(N * 3);
    const cGold = new THREE.Color('#ffd98c');
    const cCyan = new THREE.Color('#64ebff');
    const tmpC = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const f = i / (N - 1);
      tmpC.copy(cGold).lerp(cCyan, f);
      col[i * 3] = tmpC.r; col[i * 3 + 1] = tmpC.g; col[i * 3 + 2] = tmpC.b;
      this._ptSize[i] = lerp(0.24, 0.045, f);
      this._ptAlpha[i] = Math.pow(1 - f, 1.35) * (0.42 + 0.36 * rng());
      this._ptJitter[i * 3] = (rng() - 0.5) * 0.14 * f;
      this._ptJitter[i * 3 + 1] = (rng() - 0.5) * 0.10 * f;
      this._ptJitter[i * 3 + 2] = (rng() - 0.5) * 0.14 * f;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this._ptPos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this._ptSize, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this._ptAlpha, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.pelTrailMat = new THREE.ShaderMaterial({
      uniforms: { uFocal: { value: 1272 }, uOpacity: { value: 0 } },
      vertexShader: SPARK_VERT,
      fragmentShader: SPARK_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.pelTrail = new THREE.Points(geo, this.pelTrailMat);
    this.pelTrail.frustumCulled = false;
    this.pelTrail.renderOrder = 21;
    this.pelTrail.visible = false;
    this.scene.add(this.pelTrail);
    this._focalMats.push(this.pelTrailMat.uniforms);
    this._ptCount = N;
  }

  // ------------------------------------------------------------------ build: puzzle stars & halo
  _buildPuzzleStars() {
    this._starTargets = [
      [830, 415], [1090, 415], [960, 700],
    ];
    this.puzzleStarBase = this._starTargets.map(([x, y]) => this._unprojToPlaneY(this.camera, x, y, 0));
    this.puzzleStarPositions = this.puzzleStarBase.map((v) => v.clone());
    this.puzzleStarGroups = [];
    this.puzzleStarSprites = [];

    for (let i = 0; i < 3; i++) {
      const group = new THREE.Group();
      group.position.copy(this.puzzleStarBase[i]);

      const core = new THREE.Mesh(
        new THREE.SphereGeometry(0.26, 20, 16),
        new THREE.MeshBasicMaterial({ color: 0xfff5d6 })
      );
      group.add(core);

      const spriteMat = new THREE.SpriteMaterial({
        map: this.flareTex, color: 0xffe1a1, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, opacity: 0,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.scale.setScalar(4.8);
      group.add(sprite);
      this.puzzleStarSprites.push(sprite);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffcf70, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.018, 8, 72), ringMat);
      group.add(ring);

      group.visible = false;
      group.renderOrder = 25;
      this.scene.add(group);
      this.puzzleStarGroups.push({ group, core, ring, ringMat });
    }
  }

  _buildStarHalo() {
    this.haloGroup = new THREE.Group();
    this.haloGroup.visible = false;
    this.scene.add(this.haloGroup);

    const n = 6500;
    const rng = mulberry32(9941);
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const seeds = new Float32Array(n * 4);
    for (let i = 0; i < n * 4; i++) seeds[i] = rng();
    sGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    this.haloStarUniforms = { uTime: { value: 0 }, uOpacity: { value: 0 }, uPixelScale: { value: 1 } };
    this.haloStarMat = new THREE.ShaderMaterial({
      uniforms: this.haloStarUniforms, vertexShader: HALO_STAR_VERT, fragmentShader: HALO_STAR_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.haloStars = new THREE.Points(sGeo, this.haloStarMat);
    this.haloStars.frustumCulled = false;
    this.haloGroup.add(this.haloStars);

    this.haloRingMatA = new THREE.MeshBasicMaterial({
      color: 0xffcf70, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.haloRingMatB = new THREE.MeshBasicMaterial({
      color: 0x48d8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.haloTorusA = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.035, 12, 160), this.haloRingMatA);
    this.haloTorusB = new THREE.Mesh(new THREE.TorusGeometry(5.95, 0.022, 12, 160), this.haloRingMatB);
    this.haloGroup.add(this.haloTorusA, this.haloTorusB);
  }

  _buildPost() {
    this.extraPass = new ShaderPass(EXTRA_SHADER);
    this.extraPass.uniforms.uResolution.value.set(this.ctx.width || 1920, this.ctx.height || 1080);
    const eu = this.extraPass.uniforms;
    eu.uW_opt = this.band.wO;
    eu.uW_uv = this.band.wUV;
    eu.uW_ir = this.band.wIR;
    eu.uW_rad = this.band.wR;
    eu.uW_x = this.band.wX;
  }

  // ------------------------------------------------------------------ V6 3D glowing star-ring portals (4.45 → 15.85s)
  _buildStarPortals() {
    const portalVert = /* glsl */ `
      varying vec3 vNormalV;
      varying vec3 vPosV;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vPosV = -mv.xyz;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `;
    const ringFrag = /* glsl */ `
      precision highp float;
      varying vec3 vNormalV;
      varying vec3 vPosV;
      varying vec2 vUv;
      uniform float uTime, uAlpha, uEnergy;
      uniform vec3 uColA, uColB;
      void main() {
        if (uAlpha < 0.002) discard;
        vec3 N = normalize(vNormalV);
        vec3 V = normalize(vPosV);
        float fres = pow(max(1.0 - abs(dot(N, V)), 1e-4), 2.2);
        float ang = vUv.x * 6.2831853;
        float flow1 = 0.55 + 0.45 * sin(ang * 4.0 - uTime * 3.8);
        float flow2 = 0.60 + 0.40 * sin(ang * 9.0 + uTime * 5.2 + vUv.y * 6.2831);
        float pulse = 0.85 + 0.15 * sin(uTime * 4.5 + ang * 2.0);
        vec3 col = mix(uColA, uColB, clamp(fres * 0.72 + flow2 * 0.28, 0.0, 1.0));
        col *= (0.72 + 1.45 * fres + 0.52 * flow1) * pulse * uEnergy;
        gl_FragColor = vec4(col, clamp((0.36 + 0.64 * fres) * uAlpha, 0.0, 1.0));
      }
    `;
    const runeFrag = /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float uTime, uAlpha;
      uniform vec3 uColA, uColB;
      void main() {
        if (uAlpha < 0.002) discard;
        float ang = vUv.x * 6.2831853;
        float seg = smoothstep(0.42, 0.78, sin(ang * 6.0 + uTime * 2.2));
        float fine = smoothstep(0.55, 0.90, sin(ang * 24.0 - uTime * 3.4));
        float mask = max(seg * 0.95, fine * 0.55);
        vec3 col = mix(uColA, uColB, fine) * (1.25 + 0.5 * seg);
        gl_FragColor = vec4(col * mask, mask * uAlpha * 0.9);
      }
    `;
    const veilFrag = /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float uTime, uAlpha;
      uniform vec3 uColA, uColB;
      void main() {
        if (uAlpha < 0.002) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float a = atan(p.y, p.x);
        float rim = smoothstep(0.62, 0.99, r) * (1.0 - smoothstep(0.98, 1.0, r));
        float swirl = 0.5 + 0.5 * sin(a * 5.0 - log(max(r, 0.06)) * 6.5 - uTime * 3.2);
        vec3 col = mix(uColA, uColB, swirl * 0.55 + rim * 0.45);
        float alpha = (rim * (0.28 + 0.24 * swirl) + (1.0 - smoothstep(0.15, 0.85, r)) * 0.03) * uAlpha;
        gl_FragColor = vec4(col * (1.0 + rim * 0.8), alpha);
      }
    `;

    const allProjects = aggregateDisplayProjects(this.data.projects || []);
    const mainGeo = new THREE.TorusGeometry(3.45, 0.145, 24, 128);
    const runeGeo = new THREE.TorusGeometry(2.96, 0.048, 12, 128);
    const haloGeo = new THREE.TorusGeometry(3.98, 0.024, 12, 128);
    const veilGeo = new THREE.CircleGeometry(2.95, 64);

    this.portalRoot = new THREE.Group();
    this.camera.add(this.portalRoot);

    this.portals = PORTAL_SPECS.map((spec, idx) => {
      const proj = allProjects[idx]
        || this.miniGalaxies[idx]?.proj
        || { name: '', zh: '', en: '', total: 0, calls: 0, sessions: 0 };

      const grp = new THREE.Group();
      grp.visible = false;
      this.portalRoot.add(grp);

      const cA = new THREE.Color(spec.colA);
      const cB = new THREE.Color(spec.colB);

      const ringU = {
        uTime: { value: 0 },
        uAlpha: { value: 0 },
        uEnergy: { value: 1.0 },
        uColA: { value: cA.clone() },
        uColB: { value: cB.clone() },
      };
      const ringMat = new THREE.ShaderMaterial({
        uniforms: ringU, vertexShader: portalVert, fragmentShader: ringFrag,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const mainRing = new THREE.Mesh(mainGeo, ringMat);
      mainRing.renderOrder = 26;
      grp.add(mainRing);

      const runeU = {
        uTime: { value: 0 },
        uAlpha: { value: 0 },
        uColA: { value: cA.clone() },
        uColB: { value: cB.clone() },
      };
      const runeMat = new THREE.ShaderMaterial({
        uniforms: runeU, vertexShader: portalVert, fragmentShader: runeFrag,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const runeRing = new THREE.Mesh(runeGeo, runeMat);
      runeRing.renderOrder = 27;
      grp.add(runeRing);

      const haloMat = new THREE.MeshBasicMaterial({
        color: cB, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const haloRing = new THREE.Mesh(haloGeo, haloMat);
      haloRing.renderOrder = 25;
      grp.add(haloRing);

      const veilU = {
        uTime: { value: 0 },
        uAlpha: { value: 0 },
        uColA: { value: cA.clone() },
        uColB: { value: cB.clone() },
      };
      const veilMat = new THREE.ShaderMaterial({
        uniforms: veilU, vertexShader: portalVert, fragmentShader: veilFrag,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      });
      const veil = new THREE.Mesh(veilGeo, veilMat);
      veil.position.z = -0.05;
      veil.renderOrder = 24;
      grp.add(veil);

      // 4 cardinal glowing star nodes on outer halo
      const nodes = [0, 1, 2, 3].map((k) => {
        const ang = k * Math.PI * 0.5;
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: this.glowTex, color: cB, transparent: true, opacity: 0,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        sp.position.set(Math.cos(ang) * 3.98, Math.sin(ang) * 3.98, 0.08);
        sp.scale.setScalar(0.85);
        sp.renderOrder = 28;
        grp.add(sp);
        return sp;
      });

      // Orbiting particle stream ringing the portal aperture
      const PCOUNT = 160;
      const rng = mulberry32(55001 + idx * 7919);
      const pPos = new Float32Array(PCOUNT * 3);
      const pSize = new Float32Array(PCOUNT);
      const pAlpha = new Float32Array(PCOUNT);
      const pCol = new Float32Array(PCOUNT * 3);
      const pSeeds = new Float32Array(PCOUNT * 3);
      const tmpC = new THREE.Color();
      for (let i = 0; i < PCOUNT; i++) {
        pSeeds[i * 3] = rng() * TAU;           // angle
        pSeeds[i * 3 + 1] = 2.95 + rng() * 1.35; // radius
        pSeeds[i * 3 + 2] = (rng() - 0.5) * 1.8; // z depth
        pSize[i] = 0.09 + Math.pow(rng(), 1.8) * 0.22;
        pAlpha[i] = 0.42 + rng() * 0.58;
        tmpC.copy(cA).lerp(cB, rng());
        pCol[i * 3] = tmpC.r; pCol[i * 3 + 1] = tmpC.g; pCol[i * 3 + 2] = tmpC.b;
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
      pGeo.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1));
      pGeo.setAttribute('aAlpha', new THREE.BufferAttribute(pAlpha, 1));
      pGeo.setAttribute('aColor', new THREE.BufferAttribute(pCol, 3));
      pGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 20);
      const pMat = new THREE.ShaderMaterial({
        uniforms: { uFocal: { value: 1272 }, uOpacity: { value: 0 } },
        vertexShader: SPARK_VERT, fragmentShader: SPARK_FRAG,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const pPts = new THREE.Points(pGeo, pMat);
      pPts.frustumCulled = false;
      pPts.renderOrder = 29;
      grp.add(pPts);
      this._focalMats.push(pMat.uniforms);

      return {
        idx, spec, proj, grp,
        mainRing, runeRing, haloRing, veil, nodes,
        ringU, runeU, veilU, haloMat,
        pPts, pPos, pSeeds, pCount: PCOUNT, pMat,
      };
    });
  }

  _updateStarPortals(t) {
    if (!this.portals?.length) return;
    let activePortal = null;
    let activeAlpha = 0;

    for (const p of this.portals) {
      const { t0, t1 } = p.spec;
      if (t < t0 - 0.15 || t > t1 + 0.15) {
        p.grp.visible = false;
        continue;
      }
      const span = t1 - t0;
      const u = clamp((t - t0) / span, 0, 1);

      // 0..0.24 approach -> 0.24..0.72 decelerated hover framing -> 0.72..1.0 fly-through warp!
      const inFade = smoothstep(0.0, 0.16, u);
      const outFade = 1 - smoothstep(0.82, 1.0, u);
      const alpha = clamp(inFade * outFade, 0, 1);
      p.grp.visible = alpha > 0.004;
      if (!p.grp.visible) continue;

      let z;
      if (u < 0.24) {
        z = lerp(-23.0, -11.4, smootherstep(0.0, 0.24, u));
      } else if (u < 0.72) {
        const hv = (u - 0.24) / 0.48;
        z = lerp(-11.4, -10.5, hv);
      } else {
        const wz = (u - 0.72) / 0.28;
        z = lerp(-10.5, 1.6, wz * wz);
      }

      const breath = 1.0 + 0.025 * Math.sin(t * 2.4 + p.idx * 1.9);
      const warpPop = smoothstep(0.72, 1.0, u) * 0.28;
      p.grp.position.set(0, -0.32 + Math.sin(t * 0.9 + p.idx) * 0.08, z);
      p.grp.scale.setScalar(breath + warpPop);
      p.grp.rotation.set(
        p.spec.tiltX * (1 - 0.45 * smoothstep(0.24, 0.72, u)) + 0.04 * Math.sin(t * 0.7),
        p.spec.tiltY * (1 - 0.45 * smoothstep(0.24, 0.72, u)) + 0.05 * Math.cos(t * 0.65),
        0,
        'YXZ'
      );

      const energy = 1.0 + 0.35 * Math.exp(-Math.pow((u - 0.45) / 0.22, 2)) + 0.65 * smoothstep(0.74, 0.95, u);
      p.ringU.uTime.value = t;
      p.ringU.uAlpha.value = alpha;
      p.ringU.uEnergy.value = energy;
      p.runeU.uTime.value = t;
      p.runeU.uAlpha.value = alpha;
      p.veilU.uTime.value = t;
      p.veilU.uAlpha.value = alpha * (1 - 0.5 * smoothstep(0.75, 1.0, u));
      p.haloMat.opacity = alpha * 0.52;
      p.runeRing.rotation.z = -t * (0.48 + 0.25 * p.idx);
      p.haloRing.rotation.z = t * 0.24;
      for (let k = 0; k < p.nodes.length; k++) {
        const ang = k * Math.PI * 0.5 + t * 0.24;
        p.nodes[k].position.set(Math.cos(ang) * 3.98, Math.sin(ang) * 3.98, 0.08);
        p.nodes[k].material.opacity = alpha * (0.72 + 0.28 * Math.sin(t * 3.8 + k * 1.57));
      }

      // Orbiting portal particle stream
      const pp = p.pPos;
      const ps = p.pSeeds;
      for (let i = 0; i < p.pCount; i++) {
        const a0 = ps[i * 3] + t * (0.75 + 0.35 * (i % 3));
        const r0 = ps[i * 3 + 1] + Math.sin(t * 1.8 + i) * 0.14;
        const z0 = ps[i * 3 + 2] + Math.sin(t * 2.2 + i * 0.4) * 0.18;
        pp[i * 3] = Math.cos(a0) * r0;
        pp[i * 3 + 1] = Math.sin(a0) * r0;
        pp[i * 3 + 2] = z0;
      }
      p.pPts.geometry.attributes.position.needsUpdate = true;
      p.pMat.uniforms.uOpacity.value = alpha * 0.90;

      // Crisp centered HUD title card during hover plateau (keeps 6.15 / 10.15 / 14.15s ultra-sharp!)
      const hudAlpha = smoothstep(0.08, 0.22, u) * (1 - smoothstep(0.76, 0.92, u));
      if (hudAlpha > activeAlpha) {
        activeAlpha = hudAlpha;
        activePortal = p;
      }
    }

    if (this.portalHud) {
      this.portalHud.style.opacity = activeAlpha.toFixed(3);
      this.portalHud.style.visibility = activeAlpha > 0.004 ? 'visible' : 'hidden';
      if (activePortal && activeAlpha > 0.004) {
        const zh = this.lang !== 'en';
        const p = activePortal;
        const tokStr = this._formatTok(p.proj.total);
        const titleStr = `${displayProjectName(p.proj, this.lang)} · ${tokStr}`;
        const calls = Number(p.proj.calls || 0).toLocaleString('en-US');
        const sess = Number(p.proj.sessions || 0);
        const kickerStr = zh
          ? `0${p.idx + 1} / 03 · 星门跃迁`
          : `0${p.idx + 1} / 03 · STAR GATE`;
        const subStr = zh
          ? `${calls} 次调用 · ${sess} 个会话`
          : `${calls} calls · ${sess} sessions`;
        this._setText(this.portalKicker, 'pk' + p.idx + this.lang, kickerStr);
        this._setText(this.portalTitle, 'ptl' + p.idx + this.lang, titleStr);
        this._setText(this.portalSub, 'psb' + p.idx + this.lang, subStr);
        this.portalHud.style.setProperty('--gx-portal-c', p.spec.colA);
        this.portalHud.style.setProperty('--gx-portal-cb', p.spec.colB);
        const lift = (1 - activeAlpha) * 14;
        this.portalHud.style.transform = `translateX(-50%) translate3d(0, ${lift.toFixed(1)}px, 0)`;
      }
    }
  }

  // ------------------------------------------------------------------ DOM (NO fixed 2D overlay boxes, NO center black card!)
  _buildDOM() {
    const style = document.createElement('style');
    style.textContent = `
      .gx-root, .gx-root * { box-sizing: border-box; }
      .gx-root {
        font-family: 'Inter', 'SF Pro Display', -apple-system, 'PingFang SC', 'Noto Sans SC', sans-serif;
        color: #f4f7ff;
      }
      .gx-mono { font-family: 'JetBrains Mono', 'SF Mono', Menlo, monospace; }
      .gx-mini-svg, .gx-puzzle-svg {
        position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; pointer-events: none;
      }

      .gx-intro-title {
        position: absolute; left: 730px; top: 146px; width: 460px;
        pointer-events: none; will-change: opacity, transform;
      }

      /* Minimal frameless 3D-tracked galaxy callout labels with subtle dark veil for crisp readability */
      .gx-mini-tag {
        position: absolute; left: 0; top: 0; pointer-events: none; will-change: transform, opacity;
        white-space: nowrap;
        background: rgba(3, 8, 22, 0.56); padding: 4px 10px; border-radius: 6px;
        text-shadow: 0 2px 10px rgba(0, 0, 0, 0.96), 0 0 18px rgba(1, 5, 16, 0.92);
      }
      .gx-mini-tag.is-hero {
        background: rgba(3, 8, 22, 0.64); padding: 8px 14px; border-radius: 8px;
        backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
      }
      .gx-mini-head {
        display: flex; align-items: center; gap: 7px;
        font-size: 16px; font-weight: 700; color: #f8fbff; letter-spacing: 0.02em; line-height: 1.15;
      }
      .gx-mini-dot {
        width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0;
        box-shadow: 0 0 10px currentColor;
      }
      .gx-mini-rank {
        font-family: 'JetBrains Mono', 'SF Mono', Menlo, monospace;
        font-size: 11px; font-weight: 700; letter-spacing: 0.08em; opacity: 0.78;
      }
      .gx-mini-val {
        margin-top: 2px; font-size: 15px; font-weight: 750;
        font-variant-numeric: tabular-nums; line-height: 1.15; letter-spacing: 0.01em;
      }
      .gx-mini-sub {
        margin-top: 2px; font-size: 11.5px; color: rgba(214, 232, 255, 0.78);
        font-variant-numeric: tabular-nums; display: none;
      }
      .gx-mini-tag.is-hero .gx-mini-head { font-size: 27px; font-weight: 800; letter-spacing: 0.01em; }
      .gx-mini-tag.is-hero .gx-mini-dot { width: 10px; height: 10px; }
      .gx-mini-tag.is-hero .gx-mini-rank { font-size: 13px; }
      .gx-mini-tag.is-hero .gx-mini-val { font-size: 22px; margin-top: 4px; }
      .gx-mini-tag.is-hero .gx-mini-sub { display: block; font-size: 13px; margin-top: 3px; }
      .gx-mini-tag.align-r { text-align: right; }
      .gx-mini-tag.align-r .gx-mini-head { justify-content: flex-end; flex-direction: row-reverse; }

      /* Centered airy star-ring portal title card */
      .gx-portal-hud {
        position: absolute; left: 50%; top: 76px; transform: translateX(-50%);
        display: flex; flex-direction: column; align-items: center; text-align: center;
        padding: 9px 26px 10px; border-radius: 999px;
        background: rgba(4, 10, 24, 0.62);
        border: 1px solid var(--gx-portal-c, #ffb84d);
        box-shadow: 0 10px 38px rgba(0, 0, 0, 0.45), 0 0 28px rgba(255, 255, 255, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.22);
        backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
        pointer-events: none; opacity: 0; white-space: nowrap;
        will-change: opacity, transform;
      }
      .gx-portal-kicker {
        font-family: 'JetBrains Mono', 'SF Mono', Menlo, monospace;
        font-size: 12px; font-weight: 700; letter-spacing: 0.24em;
        color: var(--gx-portal-cb, #ffe4a3); opacity: 0.92;
      }
      .gx-portal-title {
        margin-top: 3px; font-size: 38px; font-weight: 800; letter-spacing: 0.03em; line-height: 1.15;
        color: #ffffff;
        text-shadow: 0 2px 16px rgba(10, 25, 47, 0.95), 0 0 24px var(--gx-portal-c, #ffb84d);
        font-variant-numeric: tabular-nums;
      }
      .gx-portal-sub {
        margin-top: 3px; font-size: 13px; font-weight: 600; letter-spacing: 0.06em;
        color: rgba(218, 234, 255, 0.86); font-variant-numeric: tabular-nums;
      }

      .gx-star-btn {
        position: absolute; left: 0; top: 0; width: 96px; height: 96px;
        background: transparent; border: none; padding: 0; cursor: pointer;
        pointer-events: auto; outline: none; will-change: transform, opacity; z-index: 5;
      }
      .gx-star-btn::before {
        content: ''; position: absolute; inset: 4px; border-radius: 50%;
        background: radial-gradient(circle, rgba(3, 6, 16, 0.78) 0%, rgba(3, 6, 16, 0.56) 40%, rgba(3, 6, 16, 0.0) 72%);
      }
      .gx-star-ring {
        position: absolute; left: 20px; top: 20px; width: 56px; height: 56px; border-radius: 50%;
        border: 1.8px solid rgba(255, 214, 120, 0.88);
        box-shadow: 0 0 18px rgba(255, 190, 80, 0.42), inset 0 0 12px rgba(255, 210, 120, 0.25);
      }
      .gx-star-alpha {
        position: absolute; left: 74px; top: 6px; min-width: 32px; height: 28px; padding: 0 8px;
        border-radius: 8px; background: rgba(8, 16, 34, 0.88); border: 1px solid rgba(255, 210, 120, 0.55);
        color: #ffe29a; font-size: 17px; font-weight: 700; line-height: 26px; text-align: center;
        text-shadow: 0 2px 8px rgba(10, 25, 47, 0.8);
      }
      .gx-star-btn.gx-picked .gx-star-ring { border-color: #fff1c2; background: rgba(255, 200, 90, 0.24); box-shadow: 0 0 28px rgba(255, 200, 90, 0.85); }
      .gx-star-btn.gx-picked .gx-star-alpha { background: rgba(255, 196, 90, 0.96); color: #1a1002; border-color: #fff1c2; }

      .gx-puzzle-banner {
        position: absolute; top: 202px; left: 730px; width: 460px; min-height: 62px; padding: 10px 14px 10px 20px;
        display: flex; align-items: center; justify-content: space-between; gap: 10px;
        background: linear-gradient(135deg, rgba(14, 24, 46, 0.92), rgba(8, 14, 28, 0.88));
        border: 1px solid rgba(255, 206, 112, 0.40); border-radius: 20px;
        backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
        box-shadow: 0 12px 34px rgba(2, 6, 16, 0.45); pointer-events: none; will-change: opacity;
      }
      .gx-puzzle-text { font-size: 17px; font-weight: 700; color: #fff2d6; white-space: nowrap; }
      .gx-puzzle-sub { margin-top: 3px; font-size: 11.5px; color: rgba(210, 228, 255, 0.74); white-space: nowrap; }
      .gx-puzzle-right { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }
      .gx-dots { display: flex; gap: 5px; }
      .gx-pdot { width: 9px; height: 9px; border-radius: 50%; border: 1.5px solid rgba(255, 214, 120, 0.75); background: rgba(255, 214, 120, 0.08); }
      .gx-pdot.on { background: #ffd166; box-shadow: 0 0 10px rgba(255, 209, 102, 0.9); border-color: #fff4d6; }
      .gx-root .puzzle-auto-btn {
        pointer-events: auto; cursor: pointer; border: 1px solid rgba(255, 210, 120, 0.65);
        background: linear-gradient(135deg, rgba(255, 190, 92, 0.26), rgba(255, 150, 60, 0.16));
        color: #ffe8b8; font-size: 13.5px; font-weight: 700; padding: 8px 13px; border-radius: 99px;
        font-family: inherit; white-space: nowrap;
      }
      .gx-root .puzzle-auto-btn:hover { background: rgba(255, 190, 92, 0.38); color: #fff; }

      .gx-style-tag {
        position: absolute; left: 706px; top: 800px; min-width: 330px; max-width: 560px;
        padding: 9px 16px 10px 18px; border-radius: 14px; pointer-events: none;
        background: rgba(4, 8, 20, 0.84); border: 1px solid rgba(140, 225, 255, 0.5);
        backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
        text-align: left; white-space: nowrap; will-change: opacity;
        box-shadow: 0 12px 34px rgba(1, 4, 12, 0.5), inset 3px 0 0 0 var(--gx-band-c, #ffd98e);
      }
      .gx-style-tag-zh { font-size: 22px; font-weight: 800; letter-spacing: 0.10em; color: var(--gx-band-c, #ffd98e); }
      .gx-style-tag-en { margin-top: 3px; font-size: 12.5px; font-weight: 600; letter-spacing: 0.14em; font-family: 'JetBrains Mono', 'SF Mono', Menlo, monospace; color: rgba(228, 238, 255, 0.80); }

      .gx-gate-caption {
        position: absolute; top: 292px; left: 50%; transform: translateX(-50%);
        padding: 8px 24px; border-radius: 18px; pointer-events: none;
        background: rgba(6, 12, 26, 0.86); border: 1px solid rgba(255, 206, 110, 0.52);
        box-shadow: 0 8px 28px rgba(2, 5, 14, 0.5); white-space: nowrap;
      }
    `;

    this.root = document.createElement('div');
    this.root.className = 'gx-root';
    this.root.style.cssText = 'position:absolute; inset:0; pointer-events:none; overflow:hidden; z-index:2;';
    this.root.appendChild(style);
    this._styleEl = style;

    const NS = 'http://www.w3.org/2000/svg';
    const mkSvg = (cls) => {
      const s = document.createElementNS(NS, 'svg');
      s.setAttribute('class', cls);
      s.setAttribute('viewBox', '0 0 1920 1080');
      s.setAttribute('width', '1920');
      s.setAttribute('height', '1080');
      this.root.appendChild(s);
      return s;
    };

    // Leader lines SVG for the 10 world-projected mini-galaxies
    this.miniSvg = mkSvg('gx-mini-svg');
    this.miniLeaders = this.miniGalaxies.map((mg) => {
      const g = document.createElementNS(NS, 'g');
      const dot = document.createElementNS(NS, 'circle');
      dot.setAttribute('r', '3.2');
      dot.setAttribute('fill', mg.hex);
      const line = document.createElementNS(NS, 'polyline');
      line.setAttribute('fill', 'none');
      line.setAttribute('stroke', mg.hex);
      line.setAttribute('stroke-width', '1.25');
      line.setAttribute('stroke-opacity', '0.72');
      g.appendChild(line);
      g.appendChild(dot);
      g.style.opacity = '0';
      this.miniSvg.appendChild(g);
      return { g, dot, line };
    });

    // Frameless transparent callout labels anchored directly beside projected 3D galaxies
    this.miniTags = this.miniGalaxies.map((mg) => {
      const el = document.createElement('div');
      el.className = 'gx-mini-tag';
      el.style.opacity = '0';
      const head = document.createElement('div');
      head.className = 'gx-mini-head';
      const dot = document.createElement('span');
      dot.className = 'gx-mini-dot';
      dot.style.background = mg.hex;
      dot.style.color = mg.hex;
      const rank = document.createElement('span');
      rank.className = 'gx-mini-rank';
      rank.style.color = mg.hex;
      rank.textContent = String(mg.idx + 1).padStart(2, '0');
      const name = document.createElement('span');
      name.textContent = displayProjectName(mg.proj, this.lang);
      head.appendChild(dot);
      head.appendChild(rank);
      head.appendChild(name);
      const val = document.createElement('div');
      val.className = 'gx-mini-val';
      val.style.color = mg.hex;
      const sub = document.createElement('div');
      sub.className = 'gx-mini-sub';
      el.appendChild(head);
      el.appendChild(val);
      el.appendChild(sub);
      this.root.appendChild(el);
      return { el, name, val, sub, mg };
    });

    // Centered star-ring portal HUD title card
    this.portalHud = document.createElement('div');
    this.portalHud.className = 'gx-portal-hud';
    this.portalHud.style.opacity = '0';
    this.portalKicker = document.createElement('div');
    this.portalKicker.className = 'gx-portal-kicker';
    this.portalTitle = document.createElement('div');
    this.portalTitle.className = 'gx-portal-title';
    this.portalSub = document.createElement('div');
    this.portalSub.className = 'gx-portal-sub';
    this.portalHud.appendChild(this.portalKicker);
    this.portalHud.appendChild(this.portalTitle);
    this.portalHud.appendChild(this.portalSub);
    this.root.appendChild(this.portalHud);

    // Constellation puzzle SVG
    this.puzzleSvg = mkSvg('gx-puzzle-svg');
    const defs = document.createElementNS(NS, 'defs');
    defs.innerHTML = `
      <linearGradient id="gxTriGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ffcf70" stop-opacity="0.24"/>
        <stop offset="50%" stop-color="#7ce4ff" stop-opacity="0.10"/>
        <stop offset="100%" stop-color="#48d8ff" stop-opacity="0.22"/>
      </linearGradient>
    `;
    this.puzzleSvg.appendChild(defs);

    const mkLine = (stroke, width, opacity, dash = '') => {
      const l = document.createElementNS(NS, 'line');
      l.setAttribute('stroke', stroke);
      l.setAttribute('stroke-width', String(width));
      l.setAttribute('stroke-linecap', 'round');
      if (dash) l.setAttribute('stroke-dasharray', dash);
      l.style.opacity = String(opacity);
      this.puzzleSvg.appendChild(l);
      return l;
    };

    this.triFill = document.createElementNS(NS, 'polygon');
    this.triFill.setAttribute('fill', 'url(#gxTriGrad)');
    this.triFill.setAttribute('points', '830,415 1090,415 960,700');
    this.triFill.style.opacity = '0';
    this.puzzleSvg.appendChild(this.triFill);

    this.guideLines = [0, 1, 2].map(() => mkLine('#ffe08a', 2.6, 0, '11 9'));
    this.beamGlow = [0, 1, 2].map(() => mkLine('rgba(255,186,80,0.28)', 11, 0));
    this.beamMid = [0, 1, 2].map(() => mkLine('#ffc86b', 4.6, 0));
    this.beamCore = [0, 1, 2].map(() => mkLine('#fff3d1', 1.7, 0));

    this.introTitle = document.createElement('div');
    this.introTitle.className = 'gx-intro-title';
    this.introTitle.style.opacity = '0';
    this.root.appendChild(this.introTitle);

    this.starButtons = [];
    for (let i = 0; i < 3; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gx-star-btn hud-interactive';
      btn.style.pointerEvents = 'none';
      btn.style.opacity = '0';
      const ring = document.createElement('div');
      ring.className = 'gx-star-ring';
      const hintRing = document.createElement('div');
      hintRing.style.cssText = 'position:absolute; left:8px; top:8px; width:80px; height:80px; border-radius:50%; border:2px solid rgba(255,210,110,.85); opacity:0; pointer-events:none;';
      const al = document.createElement('div');
      al.className = 'gx-star-alpha';
      al.textContent = ALPHA_LABELS[i];
      btn.appendChild(hintRing);
      btn.appendChild(ring);
      btn.appendChild(al);
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this._clickStar(i);
      });
      this.root.appendChild(btn);
      this.starButtons.push({ btn, ring, hintRing, al });
    }

    this.banner = document.createElement('div');
    this.banner.className = 'gx-puzzle-banner';
    this.banner.style.opacity = '0';
    this.banner.style.visibility = 'hidden';
    this.bannerTextWrap = document.createElement('div');
    this.bannerText = document.createElement('div');
    this.bannerText.className = 'gx-puzzle-text';
    this.bannerSub = document.createElement('div');
    this.bannerSub.className = 'gx-puzzle-sub';
    this.bannerTextWrap.appendChild(this.bannerText);
    this.bannerTextWrap.appendChild(this.bannerSub);
    this.bannerRight = document.createElement('div');
    this.bannerRight.className = 'gx-puzzle-right';
    this.bannerRight.innerHTML = `
      <div class="gx-dots">
        <div class="gx-pdot gx-pd0"></div>
        <div class="gx-pdot gx-pd1"></div>
        <div class="gx-pdot gx-pd2"></div>
      </div>
      <button type="button" class="puzzle-auto-btn hud-interactive"></button>
    `;
    this.banner.appendChild(this.bannerTextWrap);
    this.banner.appendChild(this.bannerRight);
    this.banner.querySelector('.puzzle-auto-btn').addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.triggerSolve(true);
    });
    this.root.appendChild(this.banner);
    this.autoBtn = this.banner.querySelector('.puzzle-auto-btn');
    this.bannerDots = [0, 1, 2].map((i) => this.banner.querySelector('.gx-pd' + i));

    this.styleTag = document.createElement('div');
    this.styleTag.className = 'gx-style-tag';
    this.styleTag.innerHTML = `<div class="gx-style-tag-zh"></div><div class="gx-style-tag-en"></div>`;
    this.root.appendChild(this.styleTag);
    this.styleTagZh = this.styleTag.querySelector('.gx-style-tag-zh');
    this.styleTagEn = this.styleTag.querySelector('.gx-style-tag-en');

    this.gateCaption = document.createElement('div');
    this.gateCaption.className = 'gx-gate-caption';
    this.gateCaption.style.opacity = '0';
    this.root.appendChild(this.gateCaption);

    if (this.ctx.overlay) this.ctx.overlay.appendChild(this.root);

    this._applyStaticTexts(true);
  }

  _setText(el, key, value) {
    if (this._domCache.get(key) !== value) {
      el.textContent = value;
      this._domCache.set(key, value);
    }
  }

  _setHTML(el, key, html) {
    if (this._domCache.get(key) !== html) {
      el.innerHTML = html;
      this._domCache.set(key, html);
    }
  }

  _formatTok(n) {
    if (this.ctx.formatToken) return this.ctx.formatToken(n, this.lang);
    const v = Number(n) || 0;
    if (this.lang === 'en') {
      if (v >= 1e9) return (v / 1e9).toFixed(2) + 'B';
      if (v >= 1e6) return (v / 1e6).toFixed(1) + 'M';
      return Math.round(v / 1e3) + 'K';
    }
    if (v >= 1e8) return (v / 1e8).toFixed(v >= 1e9 ? 1 : 2) + '亿';
    return (v / 1e4).toFixed(0) + '万';
  }

  _applyStaticTexts(force = false) {
    void force;
    const zh = this.lang === 'zh';
    const biStack = this.ctx.biStack || ((z, e, o) => `<div class="bi-stack" style="--zh-size:${o?.zhSize || 24}px;--en-size:${o?.enSize || 13}px"><div class="bi-zh">${z}</div><div class="bi-en">${e}</div></div>`);

    this._setHTML(this.introTitle, 'introHtml', biStack('星系碰撞', 'GALACTIC COLLISION', { zhSize: 44, enSize: 19 }));
    this._setHTML(this.gateCaption, 'gateCapHtml', biStack('星门绽放', 'GATE OF STARS', { zhSize: 20, enSize: 11 }));

    for (let i = 0; i < this.miniTags.length; i++) {
      const mt = this.miniTags[i];
      this._setText(mt.name, 'mn' + i + this.lang, displayProjectName(mt.mg.proj, this.lang));
      const tokStr = this._formatTok(mt.mg.proj.total);
      this._setText(mt.val, 'mv' + i + this.lang, tokStr);
      const calls = Number(mt.mg.proj.calls || 0).toLocaleString('en-US');
      const sess = Number(mt.mg.proj.sessions || 0);
      this._setText(
        mt.sub,
        'ms' + i + this.lang,
        zh ? `${calls} 次调用 · ${sess} 个会话` : `${calls} calls · ${sess} sessions`
      );
    }
  }

  setLang(lang) {
    this.lang = lang || 'zh';
    if (this.ctx) this.ctx.lang = this.lang;
    this._applyStaticTexts(true);
  }

  resize(w, h) {
    this.camera.aspect = 16 / 9;
    this.camera.updateProjectionMatrix();
    if (this.fx) this.fx.setSize(w, h);
    const pr = this.ctx?.renderer?.getPixelRatio ? this.ctx.renderer.getPixelRatio() : 1;
    const scale = (h / 1080) * pr;
    if (this.haloStarUniforms) this.haloStarUniforms.uPixelScale.value = scale;
    if (this.extraPass) this.extraPass.uniforms.uResolution.value.set(w, h);
  }

  _clickStar(i) {
    if (this._solvedInteractive || this._lastMode === 'cinema') return;
    if (this.lastT < this.constructor.puzzleStart - 0.3) return;
    if (this._order.includes(i)) return;
    this._order.push(i);
    this._connectTimes[i] = this.lastT;
    this.ctx.playSfx?.('tick');
    if (this._order.length >= 3) this.triggerSolve(false);
  }

  triggerSolve(fromAuto = false) {
    void fromAuto;
    if (this._lastMode === 'cinema') {
      return;
    }
    if (this._solvedInteractive) return;
    this._solvedInteractive = true;
    this._solving = true;
    this._solveStart = this.lastT;
    this._solveAnim = 0;

    let addIdx = 0;
    for (const idx of [0, 1, 2]) {
      if (!this._order.includes(idx)) {
        this._order.push(idx);
        this._connectTimes[idx] = this._solveStart + 0.12 * addIdx + 0.06;
        addIdx++;
      }
    }
    this.ctx.playSfx?.('starlink');
    if (!this._notified) {
      this._notified = true;
      if (typeof this.ctx.onPuzzleSolved === 'function') this.ctx.onPuzzleSolved();
    }
  }

  onPointerDown(x, y) {
    if (this._solvedInteractive || this._lastMode === 'cinema') return false;
    if (this.lastT < this.constructor.puzzleStart - 0.3) return false;
    let best = -1;
    let bestD = 55;
    for (let i = 0; i < 3; i++) {
      const p = this._starScreen[i];
      const d = Math.hypot(x - p.x, y - p.y);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best >= 0) { this._clickStar(best); return true; }
    return false;
  }

  onKeyDown(key) {
    if (key === '1' || key === '2' || key === '3') {
      const idx = Number(key) - 1;
      if (!this._solvedInteractive && this.lastT >= this.constructor.puzzleStart - 0.3) {
        this._clickStar(idx);
        return true;
      }
    }
    return false;
  }

  // ------------------------------------------------------------------ 5-band spectral filter wheel state (15.85 → 18.25, exact 2.40s)
  _bandState(t) {
    const b = this.band;
    const bounds = BAND_EDGES.slice(1, 5); // [16.61, 17.20, 17.65, 17.99]
    // Crossfade half-width scales proportionally with each band's pace: silky early, crisp late
    const s = bounds.map((tb, i) => {
      const stepDur = Math.min(BAND_DURS[i], BAND_DURS[i + 1]);
      const hw = Math.min(0.11, stepDur * 0.24);
      return smoothstep(tb - hw, tb + hw, t);
    });
    const exitHw = Math.min(0.12, BAND_DURS[4] * 0.36);
    const sExit = smoothstep(BAND_T1, BAND_T1 + exitHw, t);
    b.wO.value = (1 - s[0]) + sExit;
    b.wUV.value = s[0] - s[1];
    b.wIR.value = s[1] - s[2];
    b.wR.value = s[2] - s[3];
    b.wX.value = s[3] * (1 - sExit);
    let idx = -1;
    if (t >= BAND_T0 && t < BAND_T1) {
      for (let i = 0; i < BAND_DURS.length; i++) {
        if (t < BAND_EDGES[i + 1]) {
          idx = i;
          break;
        }
      }
      if (idx < 0) idx = 4;
    }
    const tbs = [...BAND_EDGES.slice(0, 5), BAND_T1 + 0.04];
    let ring = 0;
    let ringIdx = 0;
    let ringDt = 99;
    let ringLead = 0.08;
    let ringDur = 0.21;
    for (let k = 0; k < tbs.length; k++) {
      const dur = k < BAND_DURS.length ? BAND_DURS[k] : BAND_DURS[4];
      const lead = Math.min(0.11, dur * 0.24);
      const trail = Math.min(0.22, dur * 0.44);
      const dt = t - tbs[k];
      if (dt > -lead - 0.02 && dt < trail + 0.02) {
        const amp = smoothstep(-lead, -0.012, dt) * (1 - smoothstep(0.01, trail, dt));
        if (amp > ring) {
          ring = amp;
          ringDt = dt;
          ringIdx = k < 5 ? k : 0;
          ringLead = lead;
          ringDur = lead + trail;
        }
      }
    }
    return { idx, ring, ringIdx, ringDt, ringLead, ringDur };
  }

  // ------------------------------------------------------------------ update
  update(t, dt, state) {
    this.lastT = t;
    const prevT = this._prevT;
    this._prevT = t;
    this._lastMode = state?.mode || 'cinema';
    const zh = this.lang === 'zh';
    const solveAt = this.constructor.solveAt;
    const puzzleStart = this.constructor.puzzleStart;
    const cinema = this._lastMode === 'cinema';

    if (this._solving && dt > 0) this._solveAnim += dt;
    if (!cinema && this._solvedInteractive && !state?.puzzle?.solved && t < this._solveStart - 0.05 && this._solveAnim < 0.4) {
      this._solvedInteractive = false;
      this._solving = false;
      this._notified = false;
      this._solveAnim = 0;
      this._order = [];
      this._connectTimes = [null, null, null];
    }

    // ---------------- 0. colliding galaxy nuclei & intergalactic curves ----------------
    const c0 = this._vC0;
    const c1 = this._vC1;
    this._nucleiAt(t, c0, c1);
    this.galaxies.host.group.position.copy(c0);
    this.galaxies.comp.group.position.copy(c1);

    const dir = this._vDir.subVectors(c1, c0).normalize();
    const perp = this._vPerp.set(dir.z, 0, -dir.x);
    const sep = c0.distanceTo(c1);
    const bridgeP = this._bridgeCtrl(c0, c1, dir, perp);
    const shockP = this._shockCtrl(c0, c1, dir, perp, sep);
    const away = this._vAway.copy(dir).negate();
    const plumeUP = this._plumeCtrl(c0, away, perp, 1);
    const plumeDP = this._plumeCtrl(c1, dir, perp, -1);
    const tailLP = this._tailLCtrl(c0, dir, perp);
    const tailSP = this._tailSCtrl(c1, dir, perp);
    this._tailPts = tailLP;
    this._bez(bridgeP, 0.5, this._bridgeMid);

    const setPts = (name, pts, extra) => {
      const sys = this.curveSystems[name];
      if (!sys) return;
      const u = sys.uniforms;
      u.cP0.value.copy(pts[0]); u.cP1.value.copy(pts[1]); u.cP2.value.copy(pts[2]); u.cP3.value.copy(pts[3]);
      if (extra) Object.keys(extra).forEach((k) => { u[k].value = extra[k]; });
    };
    const surge = smoothstep(18.10, 18.90, t);
    const tailGrow = smoothstep(17.90, 19.30, t);
    const earlyTide = smootherstep(1.0, 4.45, t);
    setPts('bridgeStars', bridgeP, { uFlow: 0.055 + 0.28 * surge });
    setPts('bridgeGas', bridgeP, { uFlow: 0.042 + 0.20 * surge });
    setPts('shock', shockP, { uFlow: 0.07 + 0.05 * surge });
    setPts('tailLong', tailLP, { uSpan: lerp(0.52, 1.0, earlyTide) + 0.10 * tailGrow, uFlow: 0.05 + 0.26 * surge, uWidth: (1.15 + 1.20 * earlyTide) * (1 + 0.42 * tailGrow) });
    setPts('tailShort', tailSP, { uSpan: lerp(0.50, 1.0, earlyTide) + 0.10 * tailGrow, uFlow: 0.06 + 0.26 * surge, uWidth: (1.0 + 1.0 * earlyTide) * (1 + 0.42 * tailGrow) });
    setPts('plumeUp', plumeUP, { uSpan: 1, uFlow: 0.034 + 0.04 * surge });
    setPts('plumeDn', plumeDP, { uSpan: 1, uFlow: 0.04 + 0.04 * surge });

    // ---------------- 1. update 10 real world-space 3D project mini-galaxies & gravitational tethers ----------------
    const miniVis = lerp(0.06, 1.0, smootherstep(0.55, 1.85, t));
    const endFade = 1 - smoothstep(18.25, 19.35, t);
    const mAlpha = miniVis * endFade;
    const tSparks = this._tetherSparksPer;
    const pArr = this._tetherSparkPos;
    this.tetherSparkMat.uniforms.uOpacity.value = mAlpha * 0.72 * this.uDim.value;

    for (let i = 0; i < this.miniGalaxies.length; i++) {
      const mg = this.miniGalaxies[i];
      const parentPos = mg.parent === 'host' ? c0 : c1;
      const driftAng = 0.014 * t * (mg.parent === 'host' ? 1 : -1);
      const ox = mg.offset.x * Math.cos(driftAng) - mg.offset.z * Math.sin(driftAng);
      const oz = mg.offset.x * Math.sin(driftAng) + mg.offset.z * Math.cos(driftAng);
      const oy = mg.offset.y + Math.sin(t * 0.55 + mg.idx * 1.13) * 0.26;

      mg.worldPos.set(parentPos.x + ox, parentPos.y + oy, parentPos.z + oz);
      mg.group.position.copy(mg.worldPos);
      mg.group.visible = mAlpha > 0.008;
      mg.diskU.uAlpha.value = mAlpha * this.uDim.value;
      mg.starU.uAlpha.value = mAlpha;
      mg.haloSprite.material.opacity = 0.42 * mg.brightness * mAlpha * this.uDim.value;
      mg.coreSprite.material.opacity = 0.80 * mAlpha * this.uDim.value;

      // Update curved 3D gravitational tidal tether connecting parent disk edge -> mini-galaxy core
      const toMini = this._tmpV.subVectors(mg.worldPos, parentPos);
      const dLen = Math.max(0.01, toMini.length());
      toMini.divideScalar(dLen);
      const p0 = mg.ctrlPts[0].copy(parentPos).addScaledVector(toMini, mg.parentRadius * 0.52);
      const p3 = mg.ctrlPts[3].copy(mg.worldPos).addScaledVector(toMini, -mg.rScale * 0.28);
      const side = this._tmpV2.set(-toMini.z, 0, toMini.x);
      mg.ctrlPts[1].copy(p0).lerp(p3, 0.34).addScaledVector(side, 1.35 * (i % 2 === 0 ? 1 : -1));
      mg.ctrlPts[1].y += 0.65;
      mg.ctrlPts[2].copy(p0).lerp(p3, 0.70).addScaledVector(side, -0.85 * (i % 2 === 0 ? 1 : -1));
      mg.ctrlPts[2].y -= 0.35;

      const lp = mg.tetherPos;
      const seg = mg.tetherSeg;
      for (let s = 0; s <= seg; s++) {
        this._bez(mg.ctrlPts, s / seg, this._tmpWorld);
        lp[s * 3] = this._tmpWorld.x; lp[s * 3 + 1] = this._tmpWorld.y; lp[s * 3 + 2] = this._tmpWorld.z;
      }
      mg.tetherLine.geometry.attributes.position.needsUpdate = true;
      mg.tetherLine.visible = mAlpha > 0.015;
      mg.tetherMat.opacity = 0.26 * mAlpha * this.uDim.value;

      // Flowing stardust along each tether ribbon
      for (let k = 0; k < tSparks; k++) {
        const si = i * tSparks + k;
        const sf = (this._tetherSparkSeeds[si] + t * (0.09 + 0.04 * (i % 3))) % 1;
        this._bez(mg.ctrlPts, sf, this._tmpWorld);
        pArr[si * 3] = this._tmpWorld.x;
        pArr[si * 3 + 1] = this._tmpWorld.y + Math.sin(t * 1.8 + si) * 0.08;
        pArr[si * 3 + 2] = this._tmpWorld.z;
      }
    }
    this.tetherSparks.geometry.attributes.position.needsUpdate = true;
    this.tetherSparks.visible = mAlpha > 0.015;

    // ---------------- 2. continuous spline orbital tour camera ----------------
    this._tourCamAt(t, this._camPos, this._camTgt);
    const ride = smootherstep(18.25, 19.05, t);
    if (ride > 0.0005) {
      this._tailRide(t, this._ridePos, this._rideTgt);
      this._camPos.lerp(this._ridePos, ride);
      this._camTgt.lerp(this._rideTgt, ride);
    }
    const roll = this._sampleKey(this._tourRolls, 1, t) + ride * -6.0 * Math.sin((t - 18.25) * 1.45);
    const fov = this._sampleKey(this._tourFovs, 1, t);
    const nx = state?.pointer?.nx || 0;
    const ny = state?.pointer?.ny || 0;
    if (t > 1.2 && t < 15.6) {
      const settle = smoothstep(1.2, 2.5, t) * (1 - smoothstep(14.5, 15.6, t));
      this._camPos.x += nx * 0.50 * settle;
      this._camPos.y += -ny * 0.36 * settle;
    }
    this.camera.position.copy(this._camPos);
    this.camera.up.set(0, 1, 0);
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this._camTgt);
    if (Math.abs(roll) > 0.005) this.camera.rotateZ(roll * DEG);
    this.camera.updateMatrixWorld(true);

    this._focal = 540 / Math.tan(fov * DEG * 0.5);
    this._projDist = this._camPos.distanceTo(this.B0);
    for (const u of this._focalMats) u.uFocal.value = this._focal;
    for (const u of this._timeMats) u.uTime.value = t;

    // ---------------- 3. 5-band spectral filter wheel ----------------
    const band = this._bandState(t);
    const inWheel = t >= BAND_T0 - 0.04 && t < BAND_T1 + 0.14;

    const { host, comp } = this.galaxies;
    const wR = this.band.wR.value;
    const wX = this.band.wX.value;
    host.radioQuad.visible = wR > 0.004;
    comp.radioQuad.visible = wR > 0.004;
    host.fieldLines.visible = wR > 0.004;
    comp.fieldLines.visible = wR > 0.004;
    host.fieldLines.userData.mat.opacity = wR * 0.55;
    comp.fieldLines.userData.mat.opacity = wR * 0.55;
    host.fieldLines.rotation.y = t * 0.052 * 0.6;
    comp.fieldLines.rotation.y = -t * 0.082 * 0.6;
    this.xrayPoints.visible = wX > 0.004;

    const coreBand = this.band.wO.value * 1.0 + this.band.wUV.value * 0.5 + this.band.wIR.value * 1.15 + this.band.wX.value * 0.55;
    host.coreSprite.position.set(c0.x, c0.y + 0.05, c0.z);
    comp.coreSprite.position.set(c1.x, c1.y + 0.04, c1.z);
    host.coreSprite.material.opacity = host.spec.cores.opacity * coreBand * this.uDim.value;
    comp.coreSprite.material.opacity = comp.spec.cores.opacity * coreBand * this.uDim.value;
    host.coreSprite.visible = coreBand > 0.01;
    comp.coreSprite.visible = coreBand > 0.01;

    // ---------------- 4. background lensing ----------------
    const bgU = this.bgUniforms;
    const pH0 = this.ctx.project(c0, this.camera);
    const pH1 = this.ctx.project(c1, this.camera);
    bgU.uHalo0.value.set(pH0.x, pH0.y);
    bgU.uHalo1.value.set(pH1.x, pH1.y);
    this._vP.setFromMatrixColumn(this.camera.matrixWorld, 0).normalize();
    const r0p = this.ctx.project(this._tmpV2.copy(c0).addScaledVector(this._vP, R_HOST * 1.26), this.camera);
    const r1p = this.ctx.project(this._tmpV2.copy(c1).addScaledVector(this._vP, R_COMP * 1.32), this.camera);
    bgU.uR0.value = Math.max(30, Math.hypot(r0p.x - pH0.x, r0p.y - pH0.y));
    bgU.uR1.value = Math.max(24, Math.hypot(r1p.x - pH1.x, r1p.y - pH1.y));
    bgU.uLens.value = smoothstep(BAND_EDGES[3] - 0.10, BAND_EDGES[3] + 0.06, t)
      * (1 - smoothstep(BAND_EDGES[5] - 0.14, BAND_EDGES[5], t))
      * clamp(1.0 - (Math.max(bgU.uR0.value, bgU.uR1.value) - 400) / 220, 0, 1);

    // ---------------- 5. puzzle & billing calm dimming ----------------
    let selectedCount = 0;
    let lastConnectTime = Infinity;
    let order = [0, 1, 2];
    let connectTimes = [Infinity, Infinity, Infinity];
    let haloProgress = 0;

    if (cinema) {
      const ct = [16.55, 17.25, 17.90];
      if (this._cinemaManualSolveT !== null && this._cinemaManualSolveT < solveAt - 1.2) {
        const base = this._cinemaManualSolveT;
        ct[0] = Math.min(ct[0], base);
        ct[1] = Math.min(ct[1], base + 0.3);
        ct[2] = Math.min(ct[2], base + 0.6);
      }
      connectTimes = ct;
      order = [0, 1, 2];
      selectedCount = (t >= ct[0] ? 1 : 0) + (t >= ct[1] ? 1 : 0) + (t >= ct[2] ? 1 : 0);
      lastConnectTime = ct[2];
      haloProgress = smootherstep(17.90, 18.60, t) * (1 - smoothstep(18.95, 19.35, t));
      if (prevT < ct[2] && t >= ct[2] && t - prevT < 0.25 && dt > 0) this.ctx.playSfx?.('starlink');
    } else {
      let solveElapsed = 0;
      if (this._solvedInteractive) {
        solveElapsed = Math.max(this._solveAnim, t - this._solveStart);
        haloProgress = smootherstep(0.15, 0.85, solveElapsed) * (1 - smoothstep(0.85, 1.65, solveElapsed));
      }
      order = this._order.slice();
      connectTimes = this._connectTimes.slice();
      for (let i = 0; i < 3; i++) {
        if (connectTimes[i] !== null && t >= connectTimes[i]) selectedCount++;
      }
      lastConnectTime = selectedCount >= 3 ? Math.max(connectTimes[0], connectTimes[1], connectTimes[2]) : Infinity;
    }

    const domHide = 1 - smoothstep(18.45, 18.95, t);
    this.uDim.value = 1 - 0.12 * smoothstep(15.65, 16.35, t) * domHide;
    for (const u of this._dimMats) u.uDim.value = this.uDim.value;

    // ---------------- 6. brief panoramic mini-galaxy labels during collision (hidden inside star-ring portals!) ----------------
    const panoAlpha = smoothstep(1.65, 2.35, t) * (1 - smoothstep(3.85, 4.35, t));
    const tourActive = panoAlpha > 0.008;

    if (tourActive) {
      let anyLead = false;
      for (let i = 0; i < this.miniGalaxies.length; i++) {
        const mg = this.miniGalaxies[i];
        const mt = this.miniTags[i];
        const ld = this.miniLeaders[i];
        const alpha = panoAlpha;
        const p = this.ctx.project(mg.worldPos, this.camera);
        if (!p.visible || p.behind || p.x < -80 || p.x > 2000 || p.y < -80 || p.y > 1160) {
          mt.el.style.opacity = '0';
          ld.g.style.opacity = '0';
          continue;
        }
        anyLead = true;
        mt.el.classList.remove('is-hero');
        const ox = mg.labelOff[0] * 1.45;
        const oy = mg.labelOff[1] * 1.15;
        const nearRight = p.x > 1580;
        const lx = clamp(nearRight ? p.x - Math.abs(ox) : p.x + ox, 160, 1760);
        const ly = clamp(p.y + oy, 108, 920);
        const alignRight = nearRight || lx < p.x;
        if (alignRight) mt.el.classList.add('align-r');
        else mt.el.classList.remove('align-r');
        const tx = clamp(alignRight ? lx - 14 : lx + 14, 180, 1740);
        const ty = ly - 20;
        mt.el.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)${alignRight ? ' translateX(-100%)' : ''}`;
        mt.el.style.opacity = String(alpha);
        const sx = p.x + (alignRight ? -1 : 1) * 16;
        const sy = p.y + Math.sign(oy || -1) * 10;
        const elbowX = lx + (alignRight ? 8 : -8);
        ld.dot.setAttribute('cx', sx.toFixed(1));
        ld.dot.setAttribute('cy', sy.toFixed(1));
        ld.line.setAttribute('points', `${sx.toFixed(1)},${sy.toFixed(1)} ${elbowX.toFixed(1)},${ly.toFixed(1)} ${lx.toFixed(1)},${ly.toFixed(1)}`);
        ld.g.style.opacity = String(alpha * 0.72);
      }
      this.miniSvg.style.opacity = anyLead ? '1' : '0';
    } else {
      this.miniSvg.style.opacity = '0';
      for (let i = 0; i < this.miniTags.length; i++) {
        this.miniTags[i].el.style.opacity = '0';
        this.miniLeaders[i].g.style.opacity = '0';
      }
    }

    // ---------------- 7. intro title + 3 glowing star-ring portals ----------------
    const introAlpha = smoothstep(0, 0.25, t) * (1 - smoothstep(1.05, 1.55, t));
    this.introTitle.style.opacity = String(introAlpha);
    this.introTitle.style.transform = `translate3d(0, ${((1 - introAlpha) * -8).toFixed(1)}px, 0)`;

    this._updateStarPortals(t);

    // ---------------- 8. 5-band spectral filter plate ----------------
    const plateAlpha = inWheel ? smoothstep(BAND_T0 - 0.02, BAND_T0 + 0.10, t) * (1 - smoothstep(BAND_T1 - 0.08, BAND_T1 + 0.06, t)) : 0;
    this.styleTag.style.opacity = String(plateAlpha);
    if (plateAlpha > 0.005) {
      const bi = band.idx < 0 ? 0 : band.idx;
      const tag = BAND_TAGS[bi];
      this._setText(this.styleTagZh, 'tagZh' + bi, tag.zh);
      this._setText(this.styleTagEn, 'tagEn' + bi, tag.en);
      this.styleTag.style.setProperty('--gx-band-c', tag.col);
      this.styleTag.style.borderColor = `rgba(${Math.round(tag.rgb[0] * 255)},${Math.round(tag.rgb[1] * 255)},${Math.round(tag.rgb[2] * 255)},0.55)`;
    }

    // ---------------- 9. pelican riding astral-starboard (hidden t < 0.75s, smooth offscreen glide-in!) ----------------
    if (this.rig) {
      const pelAlpha = smoothstep(0.75, 1.38, t) * (1 - smoothstep(14.85, 15.55, t))
        + smoothstep(16.10, 16.80, t) * (1 - smoothstep(18.25, 18.85, t));
      const pelVis = t >= 0.75 && pelAlpha > 0.01;
      this.rig.group.visible = pelVis;
      if (this._rigTrail) this._rigTrail.visible = false;

      if (pelVis) {
        const pPos = this._pelicanPos(t);
        this._vP.copy(pPos);
        this._vPNext.copy(this._pelicanPos(t + 0.12));
        this._vPPrev.copy(this._pelicanPos(Math.max(0.65, t - 0.12)));
        this._vDir.copy(this._vPNext).sub(this._vPPrev);
        if (this._vDir.lengthSq() < 1e-6) this._vDir.set(1, 0, 0);
        this._vDir.normalize();
        this._vAhead.copy(this._pelicanPos(t + 0.3));
        const curveBank = clamp((this._vAhead.x - this._vPPrev.x * 2 + this._vP.x) * 0.28, -0.55, 0.55);
        const heroBoost = smoothstep(2.0, 3.2, t) * (1 - smoothstep(12.2, 13.8, t));
        const pScale = lerp(1.38, 1.72, heroBoost) * Math.max(0.05, pelAlpha);
        this.rig.group.scale.setScalar(pScale);
        this.rig.group.position.copy(this._vP);
        this.rig.group.rotation.order = 'YZX';
        this.rig.group.rotation.y = Math.atan2(-this._vDir.z, this._vDir.x);
        this.rig.group.rotation.z = Math.asin(clamp(this._vDir.y, -0.8, 0.8)) * 0.65;
        this.rig.group.rotation.x = 0;

        if (this._pKey && this._pRim) {
          this.rig.group.updateMatrixWorld();
          this._pKey.position.copy(this._pKeyOff).applyMatrix4(this.rig.group.matrixWorld);
          this._pRim.position.copy(this._pRimOff).applyMatrix4(this.rig.group.matrixWorld);
          this._pKey.intensity = 10;
          this._pRim.intensity = 12;
        }

        this.rig.setVehicle?.('astral-starboard');
        this.rig.update(t, {
          vehicle: 'astral-starboard',
          speed: 1.8 + heroBoost * 0.6,
          travel: t * 7.8,
          wingSpread: 0.84 + 0.12 * Math.sin(t * 1.15) + 0.10 * heroBoost,
          wingFlap: 0.18 + 0.10 * Math.sin(t * 2.5),
          bank: curveBank + 0.16 * Math.sin(t * 0.9),
          pitch: 0.05 * Math.sin(t * 1.3),
          flightY: 0.07 * Math.sin(t * 3.1),
          bendDir: -1,
          feetOff: false,
          headlight: 1.0,
        });

        // Update astral-starboard fine stardust wake veil
        this.pelTrail.visible = true;
        this.pelTrailMat.uniforms.uOpacity.value = pelAlpha * 0.56;
        const tp = this._ptPos;
        const tj = this._ptJitter;
        for (let i = 0; i < this._ptCount; i++) {
          const age = (i / (this._ptCount - 1)) * 0.68;
          const sp = this._pelicanPos(Math.max(0.65, t - age));
          tp[i * 3] = sp.x + tj[i * 3];
          tp[i * 3 + 1] = sp.y - 0.12 + tj[i * 3 + 1] + Math.sin(t * 3.2 + i * 0.35) * 0.04;
          tp[i * 3 + 2] = sp.z + tj[i * 3 + 2];
        }
        this.pelTrail.geometry.attributes.position.needsUpdate = true;
      } else {
        this.pelTrail.visible = false;
        if (this._pKey && this._pRim) {
          this._pKey.intensity = 0;
          this._pRim.intensity = 0;
        }
      }
    }

    // ---------------- 10. puzzle stars, buttons, beams, halo ----------------
    // U0-4: Hide ALL puzzle UI/beacons/beams/triangle completely in cinema mode (only interactive mode displays them)
    if (this.puzzleSvg) this.puzzleSvg.style.display = cinema ? 'none' : 'block';
    const beaconAppear = cinema
      ? 0
      : smoothstep(puzzleStart - 0.32, puzzleStart + 0.32, t);
    const endHide = 1 - smoothstep(18.45, 18.95, t);
    if (cinema) {
      haloProgress = 0;
      selectedCount = 0;
    }
    const starDepth = this._projDist * 0.80;
    const depthK = starDepth / 30;

    for (let i = 0; i < 3; i++) {
      const tx = this._starTargets[i][0] + Math.sin(t * 0.72 + i * 2.1) * 5.0;
      const ty = this._starTargets[i][1] + Math.cos(t * 0.64 + i * 1.7) * 4.0;
      const pos = this.puzzleStarPositions[i];
      this._unprojDepth(this.camera, tx, ty, starDepth, pos);
      this.puzzleStarBase[i].copy(pos);
      const p = this.ctx.project(pos, this.camera);
      this._starScreen[i] = { x: p.x, y: p.y, visible: p.visible && !p.behind };

      const lit = connectTimes[i] !== null && t >= connectTimes[i] ? smoothstep(connectTimes[i], connectTimes[i] + 0.2, t) : 0;
      const groups = this.puzzleStarGroups[i];
      const gv = beaconAppear > 0.002 && endHide > 0.01;
      groups.group.visible = gv;
      groups.group.position.copy(pos);
      const pop = 1 + lit * 0.25 + 0.05 * Math.sin(t * 4.5 + i);
      groups.group.scale.setScalar(Math.max(0.001, beaconAppear * pop * depthK * (0.6 + 0.4 * endHide)));
      this.puzzleStarSprites[i].scale.setScalar(4.6 + lit * 1.4);
      this.puzzleStarSprites[i].material.opacity = beaconAppear * (0.86 + lit * 0.12) * endHide;
      groups.ring.rotation.x = t * 0.9 + i;
      groups.ring.rotation.y = t * 1.2;
      groups.ringMat.opacity = beaconAppear * (0.5 + lit * 0.45) * endHide;

      const b = this.starButtons[i];
      const onScreen = this._starScreen[i].visible && p.x > 0 && p.x < 1920 && p.y > 0 && p.y < 920;
      b.btn.style.transform = `translate3d(${(p.x - 48).toFixed(1)}px, ${(p.y - 48).toFixed(1)}px, 0)`;
      const btnAlpha = !cinema && onScreen ? beaconAppear * endHide : 0;
      b.btn.style.opacity = String(btnAlpha);
      b.btn.style.visibility = btnAlpha > 0.005 ? 'visible' : 'hidden';
      b.btn.style.pointerEvents = btnAlpha > 0.5 && !cinema ? 'auto' : 'none';
      b.btn.setAttribute('aria-label', zh ? `连接恒星 ${ALPHA_LABELS[i]}` : `Connect star ${['alpha', 'beta', 'gamma'][i]}`);
      if (lit > 0.5) b.btn.classList.add('gx-picked');
      else b.btn.classList.remove('gx-picked');
      b.ring.style.transform = `scale(${(1 + lit * 0.18 + (1 - lit) * 0.06 * Math.sin(t * 4 + i)).toFixed(3)})`;

      const hintVal = !cinema ? (state?.puzzle?.hint || 0) : 0;
      if (hintVal > 0.01 && lit < 0.5 && btnAlpha > 0.5) {
        const ph = (t * 0.85 + i * 0.31) % 1;
        b.hintRing.style.transform = `scale(${(1 + ph * 1.5).toFixed(3)})`;
        b.hintRing.style.opacity = String((1 - ph) * 0.85 * hintVal);
      } else {
        b.hintRing.style.opacity = '0';
      }
    }

    const chainPairs = cinema ? [null, null, null] : [
      order.length > 1 ? [order[0], order[1], connectTimes[order[1]]] : null,
      order.length > 2 ? [order[1], order[2], connectTimes[order[2]]] : null,
      selectedCount >= 3 ? [order[2], order[0], lastConnectTime + 0.08] : null,
    ];
    for (let e = 0; e < 3; e++) {
      const def = chainPairs[e];
      const glowL = this.beamGlow[e];
      const midL = this.beamMid[e];
      const coreL = this.beamCore[e];
      if (!def || def[0] === undefined || def[1] === undefined || def[2] === null || def[2] === Infinity || t < def[2] - 0.01) {
        glowL.style.opacity = '0'; midL.style.opacity = '0'; coreL.style.opacity = '0';
        continue;
      }
      const draw = smoothstep(def[2], def[2] + 0.22, t);
      const pa = this._starScreen[def[0]];
      const pb = this._starScreen[def[1]];
      if (!pa.visible || !pb.visible) {
        glowL.style.opacity = '0'; midL.style.opacity = '0'; coreL.style.opacity = '0';
        continue;
      }
      const x2 = lerp(pa.x, pb.x, draw);
      const y2 = lerp(pa.y, pb.y, draw);
      for (const line of [glowL, midL, coreL]) {
        line.setAttribute('x1', pa.x.toFixed(1)); line.setAttribute('y1', pa.y.toFixed(1));
        line.setAttribute('x2', x2.toFixed(1)); line.setAttribute('y2', y2.toFixed(1));
      }
      glowL.style.opacity = String(endHide * 0.82);
      midL.style.opacity = String(endHide * 0.86);
      coreL.style.opacity = String(endHide);
    }

    const closeProg = selectedCount >= 3 ? smoothstep(lastConnectTime + 0.05, lastConnectTime + 0.4, t) : 0;
    if (closeProg > 0.005 && endHide > 0.005) {
      const s0 = this._starScreen[order[0]];
      const s1 = this._starScreen[order[1]];
      const s2 = this._starScreen[order[2]];
      const cx = (s0.x + s1.x + s2.x) / 3;
      const cy = (s0.y + s1.y + s2.y) / 3;
      const pts = [s0, s1, s2].map((sp) => `${(cx + (sp.x - cx) * 1.06).toFixed(1)},${(cy + (sp.y - cy) * 1.06).toFixed(1)}`).join(' ');
      this.triFill.setAttribute('points', pts);
      this.triFill.style.opacity = String(closeProg * endHide * 0.8);
    } else {
      this.triFill.style.opacity = '0';
    }

    const hintVal = !cinema && !this._solvedInteractive ? (state?.puzzle?.hint || 0) : 0;
    for (let g = 0; g < 3; g++) {
      const gl = this.guideLines[g];
      if (hintVal > 0.01) {
        const a = this._starScreen[g];
        const b = this._starScreen[(g + 1) % 3];
        gl.setAttribute('x1', a.x.toFixed(1)); gl.setAttribute('y1', a.y.toFixed(1));
        gl.setAttribute('x2', b.x.toFixed(1)); gl.setAttribute('y2', b.y.toFixed(1));
        gl.setAttribute('stroke-dashoffset', String((-t * 55).toFixed(1)));
        gl.style.opacity = String(hintVal * (0.62 + 0.28 * Math.sin(t * 5)));
      } else {
        gl.style.opacity = '0';
      }
    }

    this.haloStarUniforms.uTime.value = t;
    this.haloStarUniforms.uOpacity.value = haloProgress * 0.62 * endHide;
    this.haloGroup.visible = haloProgress > 0.01 && endHide > 0.02;
    if (this.haloGroup.visible) {
      const d = this._projDist;
      const hk = (150 * (d - 7)) / (1272.2 * 5.6);
      this._fwd.copy(this._camPos).sub(this.B0).normalize();
      this.haloGroup.position.copy(this.B0).addScaledVector(this._fwd, 7.0);
      this.haloGroup.quaternion.copy(this.camera.quaternion);
      this.haloGroup.scale.setScalar((0.7 + 0.3 * smootherstep(0, 1, haloProgress)) * hk);
      this.haloTorusA.rotation.z = t * 0.3;
      this.haloTorusB.rotation.z = -t * 0.24;
      this.haloRingMatA.opacity = 0;
      this.haloRingMatB.opacity = 0;
    }

    const bannerAllowed = !cinema && !!state?.puzzle?.active && !state?.puzzle?.solved;
    const bannerAlpha = bannerAllowed
      ? smoothstep(puzzleStart - 0.28, puzzleStart + 0.28, t) * (1 - smoothstep(18.45, 18.95, t))
      : 0;
    this.banner.style.opacity = String(bannerAlpha);
    this.banner.style.visibility = bannerAlpha > 0.005 ? 'visible' : 'hidden';
    this.banner.style.pointerEvents = bannerAlpha > 0.05 ? 'auto' : 'none';
    this.autoBtn.style.pointerEvents = bannerAlpha > 0.05 ? 'auto' : 'none';
    if (bannerAlpha > 0.005) {
      this._setText(this.bannerText, 'pt' + (zh ? 'z' : 'e'), zh ? '连接三颗高亮恒星' : 'Connect three bright stars');
      this._setText(this.bannerSub, 'ps' + (zh ? 'z' : 'e'), zh ? '点击恒星按钮或按 1–3 键连线' : 'Click star buttons or press 1–3');
      this._setText(this.autoBtn, 'ab' + (zh ? 'z' : 'e'), zh ? '自动穿越' : 'Auto');
      for (let i = 0; i < 3; i++) {
        const lit = connectTimes[i] !== null && t >= connectTimes[i];
        if (lit) this.bannerDots[i].classList.add('on');
        else this.bannerDots[i].classList.remove('on');
      }
      const h = state?.puzzle?.hint || 0;
      this.banner.style.borderColor = h > 0.1 ? `rgba(255,210,110,${(0.4 + 0.4 * Math.sin(t * 5) * h).toFixed(2)})` : 'rgba(255,206,112,.4)';
    }
    this.gateCaption.style.opacity = String(smoothstep(0.5, 0.95, haloProgress) * endHide);

    // ---------------- 11. post uniforms / bloom (MC2 tidal tail anchor at 18.25 → 20.06s) ----------------
    const eu = this.extraPass.uniforms;
    eu.uTime.value = t;
    eu.uStyle.value = inWheel ? (band.idx < 0 ? 0 : band.idx) : -1;
    eu.uRing.value = band.ring;
    eu.uRingR.value = lerp(40, 1280, clamp((band.ringDt + band.ringLead) / Math.max(0.08, band.ringDur), 0, 1));
    const ringTag = BAND_TAGS[band.ringIdx];
    eu.uRingCol.value.set(ringTag.rgb[0], ringTag.rgb[1], ringTag.rgb[2]);
    eu.uEnd.value = smoothstep(18.55, 19.35, t);

    if (this.fx?.bloomPass) {
      const b = this.band;
      let bs = 0.26 + Math.sin(clamp((t - solveAt) / 1.2, 0, 1) * Math.PI) * 0.06;
      bs += b.wUV.value * 0.05 + b.wIR.value * 0.02 + b.wX.value * 0.06;
      this.fx.bloomPass.strength = bs;
      this.fx.bloomPass.threshold = 0.97 - b.wX.value * 0.07;
      this.fx.bloomPass.radius = 0.36;
    }
  }

  render(t, dt, state) {
    void t;
    void state;
    this.fx.render(dt);
  }

  dispose() {
    try { this.rig?.dispose(); } catch (_) { /* ignore */ }
    const geos = new Set();
    const mats = new Set();
    this.scene.traverse((obj) => {
      if (obj.geometry) geos.add(obj.geometry);
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => mats.add(m));
        else mats.add(obj.material);
      }
    });
    geos.forEach((g) => g.dispose?.());
    mats.forEach((m) => m.dispose?.());
    this.glowTex?.dispose();
    this.flareTex?.dispose();
    this.extraPass?.material?.dispose?.();
    this.fx?.dispose?.();
    if (this._styleEl) this._styleEl.remove();
    this.root?.remove();
  }
}

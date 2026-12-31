// AGI Dawn — 4D hypercube hyper-web → stepped obsidian dawn monument →
// calm, dimmed golden backdrop for the Ledger & Star Map poster gallery.
//
// localT timeline (chapter starts at 79.38 s, duration 15.47 s):
//   0.00 – 4.00  tesseract / hyper-web fly-through, pre-dawn sky warms up from 1.4 s
//   3.35 – 4.60  obsidian monument rises out of the mirror plain
//   3.15 – end   quantum-glider pelican glides along a glowing arc in the lower-left
//   4.00 – 9.20  dawn monument hero shot (total tokens, amount, note, halo ring)
//   9.20 – 15.47 gentle pull-back; last 2.2 s the scene dims under the DOM gallery
//
// Everything is a pure function of localT (deterministic, seeded PRNG only).

import * as THREE from 'three';
import {
  TAU,
  clamp,
  lerp,
  smoothstep,
  easeOutCubic,
  easeOutBack,
  easeInOutSine,
  mulberry32,
} from '../shared/utils.js';
import { makeCanvasTexture, softDotTexture, glowSprite, createStarfield } from '../shared/materials.js';
import { createText3D, createLabel3D } from '../shared/text3d.js';
import { createPelicanRider, updatePelicanRider } from '../shared/pelican.js';

const DUR = 15.47;
const SUN_X = 36.0;
const SUN_Y = 4.4;
const SUN_Z = -66.0;
const SUN_DIR = new THREE.Vector3(SUN_X, SUN_Y - 2.85, SUN_Z - 9.6).normalize();

// ── Camera path (position, look-at target, vertical FOV) ────────────────────
const CAM_KEYS = [
  { t: 0.0, p: [0.0, 1.05, 11.4], q: [0.0, 1.05, 0.0], f: [46] },
  { t: 0.95, p: [1.15, 0.5, 5.1], q: [0.0, 1.0, 0.0], f: [50] },
  { t: 1.85, p: [3.2, 1.55, 2.5], q: [-0.5, 1.1, -1.6], f: [52] },
  { t: 2.75, p: [2.3, 2.15, 8.0], q: [0.0, 1.55, 0.0], f: [48] },
  { t: 3.9, p: [1.0, 1.9, 13.3], q: [0.0, 2.6, 0.0], f: [42] },
  { t: 5.3, p: [-2.1, 2.45, 11.2], q: [0.0, 2.7, -0.2], f: [42] },
  { t: 7.2, p: [-0.9, 2.68, 10.0], q: [0.0, 2.72, -0.2], f: [42] },
  { t: 9.2, p: [0.5, 2.76, 9.65], q: [0.0, 2.74, -0.2], f: [42] },
  { t: 11.3, p: [0.35, 3.16, 10.3], q: [0.0, 2.72, 0.0], f: [42] },
  { t: 13.4, p: [0.1, 3.56, 11.2], q: [0.0, 2.65, 0.0], f: [42] },
  { t: 15.47, p: [0.0, 3.86, 12.2], q: [0.0, 2.58, 0.0], f: [42] },
];

// Cubic Hermite sampling through time-stamped keyframes (C1 continuous).
function sampleKeys(keys, field, t) {
  const n = keys.length;
  if (t <= keys[0].t) return keys[0][field].slice();
  if (t >= keys[n - 1].t) return keys[n - 1][field].slice();
  let i = 0;
  while (i < n - 2 && t > keys[i + 1].t) i++;
  const k0 = keys[i];
  const k1 = keys[i + 1];
  const km = keys[Math.max(0, i - 1)];
  const kp = keys[Math.min(n - 1, i + 2)];
  const h = k1.t - k0.t;
  const u = (t - k0.t) / h;
  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  const out = [];
  for (let c = 0; c < k0[field].length; c++) {
    const v0 = k0[field][c];
    const v1 = k1[field][c];
    const m0 = i === 0 ? (v1 - v0) / h : (v1 - km[field][c]) / (k1.t - km.t);
    const m1 = i === n - 2 ? (v1 - v0) / h : (kp[field][c] - v0) / (kp.t - k0.t);
    out[c] = h00 * v0 + h10 * h * m0 + h01 * v1 + h11 * h * m1;
  }
  return out;
}

// ── Canvas textures ─────────────────────────────────────────────────────────
function makeCloudTexture(seed) {
  return makeCanvasTexture(
    512,
    256,
    (c, w, h) => {
      const rng = mulberry32(seed);
      c.clearRect(0, 0, w, h);
      c.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 54; i++) {
        const x = rng() * w;
        const y = h * 0.52 + (rng() - 0.5) * h * 0.44;
        const rx = 30 + rng() * 76;
        const ry = 9 + rng() * 22;
        const a = 0.1 + rng() * 0.24;
        const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, `rgba(255,255,255,${a.toFixed(3)})`);
        g.addColorStop(0.5, `rgba(255,255,255,${(a * 0.45).toFixed(3)})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        c.save();
        c.translate(x, y);
        c.scale(rx, ry);
        c.fillStyle = g;
        c.beginPath();
        c.arc(0, 0, 1, 0, TAU);
        c.fill();
        c.restore();
      }
      // Soft horizontal + vertical vignette so the plane never shows hard edges.
      c.globalCompositeOperation = 'destination-in';
      const gh = c.createLinearGradient(0, 0, w, 0);
      gh.addColorStop(0, 'rgba(255,255,255,0)');
      gh.addColorStop(0.14, 'rgba(255,255,255,1)');
      gh.addColorStop(0.86, 'rgba(255,255,255,1)');
      gh.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = gh;
      c.fillRect(0, 0, w, h);
      const gv = c.createLinearGradient(0, 0, 0, h);
      gv.addColorStop(0, 'rgba(255,255,255,0)');
      gv.addColorStop(0.26, 'rgba(255,255,255,1)');
      gv.addColorStop(0.72, 'rgba(255,255,255,1)');
      gv.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = gv;
      c.fillRect(0, 0, w, h);
    },
    { linear: true, anisotropy: 2 }
  );
}

function makeRayTexture() {
  return makeCanvasTexture(
    64,
    256,
    (c, w, h) => {
      const img = c.createImageData(w, h);
      for (let y = 0; y < h; y++) {
        const v = 1 - y / (h - 1); // 0 at the bottom (sun) → 1 at the top
        const along = smoothstep(0, 0.16, v) * Math.pow(Math.max(1 - v, 0), 1.35);
        for (let x = 0; x < w; x++) {
          const dx = (x / (w - 1) - 0.5) * 2;
          const across = Math.exp(-dx * dx * 5.2);
          const a = clamp(along * across);
          const o = (y * w + x) * 4;
          img.data[o] = 255;
          img.data[o + 1] = 255;
          img.data[o + 2] = 255;
          img.data[o + 3] = Math.round(a * 255);
        }
      }
      c.putImageData(img, 0, 0);
    },
    { linear: true, anisotropy: 1 }
  );
}

// ── Hypercube (real 4D tesseract: 16 vertices, 32 edges, 4D rotation + perspective) ──
const TESSERACT_VERTS = [];
for (let i = 0; i < 16; i++) {
  TESSERACT_VERTS.push([i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1, i & 8 ? 1 : -1]);
}
const TESSERACT_EDGES = [];
for (let i = 0; i < 16; i++) {
  for (let j = i + 1; j < 16; j++) {
    const d = i ^ j;
    if ((d & (d - 1)) === 0) TESSERACT_EDGES.push([i, j, Math.round(Math.log2(d))]);
  }
}

function buildHypercube(S, bright, opacity, nodeSize) {
  const palette = [
    [1.42, 1.0, 0.44], // x → gold
    [0.5, 1.12, 1.34], // y → ion cyan
    [1.36, 0.44, 0.64], // z → rose
    [0.94, 0.74, 1.28], // w → violet ivory
  ];
  const linePos = new Float32Array(TESSERACT_EDGES.length * 6);
  const lineCol = new Float32Array(TESSERACT_EDGES.length * 6);
  for (let e = 0; e < TESSERACT_EDGES.length; e++) {
    const c = palette[TESSERACT_EDGES[e][2]];
    for (let k = 0; k < 2; k++) {
      lineCol[e * 6 + k * 3] = c[0] * bright;
      lineCol[e * 6 + k * 3 + 1] = c[1] * bright;
      lineCol[e * 6 + k * 3 + 2] = c[2] * bright;
    }
  }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
  lineGeo.setAttribute('color', new THREE.BufferAttribute(lineCol, 3));
  const lineMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(lineGeo, lineMat);
  lines.frustumCulled = false;

  const nodePos = new Float32Array(16 * 3);
  const nodeCol = new Float32Array(16 * 3);
  for (let i = 0; i < 16; i++) {
    nodeCol[i * 3] = 1.5 * bright;
    nodeCol[i * 3 + 1] = 1.28 * bright;
    nodeCol[i * 3 + 2] = 0.96 * bright;
  }
  const nodeGeo = new THREE.BufferGeometry();
  nodeGeo.setAttribute('position', new THREE.BufferAttribute(nodePos, 3));
  nodeGeo.setAttribute('color', new THREE.BufferAttribute(nodeCol, 3));
  const nodeMat = new THREE.PointsMaterial({
    size: nodeSize,
    map: softDotTexture(),
    vertexColors: true,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const nodes = new THREE.Points(nodeGeo, nodeMat);
  nodes.frustumCulled = false;

  const out = new Float32Array(48);

  function update(angXW, angYZ, angZW) {
    const ca = Math.cos(angXW);
    const sa = Math.sin(angXW);
    const cb = Math.cos(angYZ);
    const sb = Math.sin(angYZ);
    const cc = Math.cos(angZW);
    const sc = Math.sin(angZW);
    for (let i = 0; i < 16; i++) {
      const v = TESSERACT_VERTS[i];
      const x = v[0];
      const y = v[1];
      const z = v[2];
      const w = v[3];
      // XW plane
      const x1 = x * ca - w * sa;
      const w1 = x * sa + w * ca;
      // YZ plane
      const y1 = y * cb - z * sb;
      const z1 = y * sb + z * cb;
      // ZW plane
      const z2 = z1 * cc - w1 * sc;
      const w2 = z1 * sc + w1 * cc;
      // 4D → 3D perspective projection (denominator stays in [2.05, 3.15])
      const f = 1 / (2.6 - w2 * 0.55);
      out[i * 3] = x1 * f * S;
      out[i * 3 + 1] = y1 * f * S;
      out[i * 3 + 2] = z2 * f * S;
    }
    for (let e = 0; e < TESSERACT_EDGES.length; e++) {
      const a = TESSERACT_EDGES[e][0] * 3;
      const b = TESSERACT_EDGES[e][1] * 3;
      const o = e * 6;
      linePos[o] = out[a];
      linePos[o + 1] = out[a + 1];
      linePos[o + 2] = out[a + 2];
      linePos[o + 3] = out[b];
      linePos[o + 4] = out[b + 1];
      linePos[o + 5] = out[b + 2];
    }
    nodePos.set(out);
    lineGeo.attributes.position.needsUpdate = true;
    nodeGeo.attributes.position.needsUpdate = true;
  }

  return { lines, nodes, lineMat, nodeMat, update };
}

// ── Surrounding light network (seeded nodes on a shell + nearest-neighbour links) ──
function buildNetwork() {
  const rng = mulberry32(0x5eed61);
  const N = 90;
  const nodes = [];
  for (let i = 0; i < N; i++) {
    const th = rng() * TAU;
    const cosP = 1 - 2 * rng();
    const sp = Math.sqrt(Math.max(0, 1 - cosP * cosP));
    const r = 3.9 + 3.9 * Math.pow(rng(), 0.85);
    nodes.push(new THREE.Vector3(Math.cos(th) * sp * r, cosP * r * 0.82, Math.sin(th) * sp * r));
  }
  const palette = [
    [1.28, 0.88, 0.4],
    [0.46, 1.04, 1.26],
    [0.84, 0.62, 1.2],
  ];
  const nCol = [];
  for (let i = 0; i < N; i++) nCol.push(palette[i % 3]);

  const seen = new Set();
  const edges = [];
  for (let i = 0; i < N; i++) {
    const near = [];
    for (let j = 0; j < N; j++) if (j !== i) near.push([nodes[i].distanceToSquared(nodes[j]), j]);
    near.sort((a, b) => a[0] - b[0]);
    for (let k = 0; k < 2; k++) {
      const j = near[k][1];
      const key = Math.min(i, j) * 1000 + Math.max(i, j);
      if (near[k][0] < 13.0 && !seen.has(key)) {
        seen.add(key);
        edges.push([i, j, 1.0]);
      }
    }
  }
  // Long-range filaments for a denser hyper-web feel.
  for (let k = 0; k < 34; k++) {
    const i = Math.floor(rng() * N);
    const j = Math.floor(rng() * N);
    if (i === j) continue;
    const key = Math.min(i, j) * 1000 + Math.max(i, j);
    if (!seen.has(key)) {
      seen.add(key);
      edges.push([i, j, 0.4]);
    }
  }

  const linePos = new Float32Array(edges.length * 6);
  const lineCol = new Float32Array(edges.length * 6);
  for (let e = 0; e < edges.length; e++) {
    const a = edges[e][0];
    const b = edges[e][1];
    const dim = edges[e][2];
    const ca = nCol[a];
    const cb = nCol[b];
    const o = e * 6;
    linePos[o] = nodes[a].x;
    linePos[o + 1] = nodes[a].y;
    linePos[o + 2] = nodes[a].z;
    linePos[o + 3] = nodes[b].x;
    linePos[o + 4] = nodes[b].y;
    linePos[o + 5] = nodes[b].z;
    lineCol[o] = ((ca[0] + cb[0]) * 0.5) * dim;
    lineCol[o + 1] = ((ca[1] + cb[1]) * 0.5) * dim;
    lineCol[o + 2] = ((ca[2] + cb[2]) * 0.5) * dim;
    lineCol[o + 3] = ((ca[0] + cb[0]) * 0.5) * dim;
    lineCol[o + 4] = ((ca[1] + cb[1]) * 0.5) * dim;
    lineCol[o + 5] = ((ca[2] + cb[2]) * 0.5) * dim;
  }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
  lineGeo.setAttribute('color', new THREE.BufferAttribute(lineCol, 3));
  const lineMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.6,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(lineGeo, lineMat);
  lines.frustumCulled = false;

  const nodePos = new Float32Array(N * 3);
  const nodeColArr = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    nodePos[i * 3] = nodes[i].x;
    nodePos[i * 3 + 1] = nodes[i].y;
    nodePos[i * 3 + 2] = nodes[i].z;
    const c = nCol[i];
    nodeColArr[i * 3] = c[0] * 1.35;
    nodeColArr[i * 3 + 1] = c[1] * 1.35;
    nodeColArr[i * 3 + 2] = c[2] * 1.35;
  }
  const nodeGeo = new THREE.BufferGeometry();
  nodeGeo.setAttribute('position', new THREE.BufferAttribute(nodePos, 3));
  nodeGeo.setAttribute('color', new THREE.BufferAttribute(nodeColArr, 3));
  const nodeMat = new THREE.PointsMaterial({
    size: 0.28,
    map: softDotTexture(),
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const pts = new THREE.Points(nodeGeo, nodeMat);
  pts.frustumCulled = false;

  const group = new THREE.Group();
  group.add(lines, pts);
  return { group, lineMat, nodeMat };
}

// ── Floating gold embers (Points + shader, wrap upward over time) ───────────
function buildEmbers() {
  const COUNT = 230;
  const rng = mulberry32(0xebe2);
  const pos = new Float32Array(COUNT * 3);
  const seed = new Float32Array(COUNT * 4);
  for (let i = 0; i < COUNT; i++) {
    pos[i * 3] = (rng() - 0.5) * 23;
    pos[i * 3 + 1] = rng() * 10.5;
    pos[i * 3 + 2] = -6 + rng() * 13.5;
    seed[i * 4] = rng();
    seed[i * 4 + 1] = rng();
    seed[i * 4 + 2] = 0.5 + rng() * 1.6;
    seed[i * 4 + 3] = rng();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.6 },
      uScale: { value: 36 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime;
      uniform float uScale;
      varying float vAlpha;
      varying float vHue;
      void main() {
        float ph = aSeed.x * 6.2831853;
        float sp = aSeed.y;
        float y = mod(position.y + uTime * (0.2 + sp * 0.42), 10.5) - 0.2;
        float drift = uTime * 0.2 + ph;
        vec3 p = vec3(
          position.x + sin(drift) * 0.9 + sin(drift * 2.3 + sp * 9.0) * 0.25,
          y,
          position.z + cos(drift * 0.8) * 0.55
        );
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float tw = 0.55 + 0.45 * sin(uTime * (1.1 + sp * 1.8) + ph * 3.0);
        vAlpha = smoothstep(0.0, 0.9, y) * (1.0 - smoothstep(8.4, 10.3, y)) * tw;
        vHue = aSeed.w;
        gl_PointSize = clamp(aSeed.z * uScale / max(-mv.z, 0.6), 1.5, 26.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vAlpha;
      varying float vHue;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float d = length(p) * 2.0;
        float core = exp(-d * d * 6.0);
        float halo = exp(-d * d * 1.8) * 0.35;
        float a = (core + halo) * vAlpha * uOpacity;
        if (a < 0.004) discard;
        vec3 warm = mix(vec3(1.0, 0.62, 0.26), vec3(1.0, 0.36, 0.40), vHue);
        gl_FragColor = vec4(warm * (0.85 + core * 0.7), a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, mat };
}

// ── Scene ───────────────────────────────────────────────────────────────────
export function createAgi(ctx) {
  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 1000);
  camera.position.set(0, 1.05, 11.4);
  camera.lookAt(0, 1.05, 0);
  scene.add(camera);

  // ── Sky dome: pre-dawn indigo → warm champagne-gold horizon ──
  const skyUni = {
    uDawn: { value: 0 },
    uDim: { value: 1 },
    uSunDir: { value: SUN_DIR.clone() },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(320, 48, 28),
    new THREE.ShaderMaterial({
      uniforms: skyUni,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uDawn;
        uniform float uDim;
        uniform vec3 uSunDir;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          float up = clamp(h, 0.0, 1.0);
          vec3 zen = mix(vec3(0.006, 0.008, 0.034), vec3(0.010, 0.012, 0.052), uDawn);
          vec3 mid = mix(vec3(0.028, 0.022, 0.115), vec3(0.075, 0.040, 0.200), uDawn);
          vec3 col = mix(mid, zen, smoothstep(0.04, 0.62, up));

          vec2 dh = normalize(d.xz + vec2(1e-5, 0.0));
          vec2 sh = normalize(uSunDir.xz + vec2(1e-5, 0.0));
          float az = dot(dh, sh);
          float sunAz = smoothstep(-0.55, 1.0, az);

          float band = exp(-abs(h - 0.012) * 9.0);
          float bandWide = exp(-abs(h - 0.03) * 3.2);
          float hb = band * 0.8 + bandWide * 0.4;

          vec3 coolBand = vec3(0.065, 0.045, 0.19);
          vec3 dawnBand = mix(vec3(0.95, 0.26, 0.30), vec3(1.0, 0.54, 0.20), smoothstep(-0.25, 0.78, az));
          dawnBand = mix(dawnBand, vec3(1.0, 0.70, 0.33), smoothstep(0.78, 1.0, az));
          vec3 bandCol = mix(coolBand, dawnBand, uDawn * (0.28 + 0.72 * sunAz));
          col += bandCol * hb * (0.30 + 0.24 * uDawn);

          col = mix(col, mix(vec3(0.07, 0.04, 0.16), vec3(0.42, 0.16, 0.18), uDawn * sunAz), bandWide * 0.38 * (0.35 + 0.65 * uDawn));

          float below = 1.0 - smoothstep(-0.22, 0.0, h);
          col = mix(col, mix(vec3(0.014, 0.016, 0.05), vec3(0.10, 0.05, 0.085), uDawn * (0.4 + 0.6 * sunAz)), below);

          vec3 sd3 = normalize(uSunDir);
          float sd = clamp(dot(d, sd3), -1.0, 1.0);
          float glow1 = exp(-(1.0 - sd) * 34.0);
          float glow2 = exp(-(1.0 - sd) * 8.0);
          float disc = smoothstep(0.99975, 0.99993, sd);
          col += (vec3(1.0, 0.78, 0.48) * glow1 * 0.70 + vec3(1.0, 0.45, 0.30) * glow2 * 0.16) * uDawn;
          col += vec3(1.0, 0.92, 0.78) * disc * 1.10 * uDawn;

          col *= uDim;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
    })
  );
  sky.renderOrder = -100;
  sky.frustumCulled = false;
  scene.add(sky);

  // ── Fading stars ──
  const stars = createStarfield({
    count: 1500,
    radius: 120,
    innerRadius: 24,
    seed: 0xa61,
    size: 1.55,
    opacity: 0.85,
    color: '#dfe9ff',
    accent: '#ffd9a0',
    accentChance: 0.2,
    twinkle: 0.4,
  });
  scene.add(stars);

  // ── Sun glow sprites, horizon mist ──
  const sunBig = glowSprite({ color: '#ffb466', size: 30, opacity: 0 });
  sunBig.position.set(SUN_X, SUN_Y - 0.1, SUN_Z - 4.5);
  const sunCore = glowSprite({ color: '#ffe0ae', size: 7.2, opacity: 0 });
  sunCore.position.set(SUN_X, SUN_Y, SUN_Z);
  const sunHot = glowSprite({ color: '#fff0d2', size: 2.8, opacity: 0 });
  sunHot.position.set(SUN_X, SUN_Y, SUN_Z + 0.2);
  const mist = glowSprite({ color: '#ff9a66', size: 1, opacity: 0 });
  mist.position.set(6, 2.0, -58);
  mist.scale.set(180, 15, 1);
  scene.add(sunBig, sunCore, sunHot, mist);

  // ── God rays fanning up from the sun ──
  const rayTex = makeRayTexture();
  const rayGeo = new THREE.PlaneGeometry(1, 1);
  rayGeo.translate(0, 0.5, 0);
  const rays = [];
  {
    const rng = mulberry32(0x51a7);
    const rayCols = ['#ffcf8a', '#ff9a86', '#ffbe6a'];
    for (let i = 0; i < 9; i++) {
      const k = i / 8;
      const mat = new THREE.MeshBasicMaterial({
        map: rayTex,
        color: new THREE.Color(rayCols[i % 3]),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      });
      const mesh = new THREE.Mesh(rayGeo, mat);
      mesh.position.set(SUN_X - 1.5, SUN_Y - 1.2, -61);
      mesh.frustumCulled = false;
      scene.add(mesh);
      rays.push({
        mesh,
        mat,
        angle: -0.86 + k * 1.72 + (rng() - 0.5) * 0.14,
        len: 24 + rng() * 20,
        width: 0.9 + rng() * 1.9,
        op: 0.1 + rng() * 0.12,
        phase: rng() * TAU,
        speed: 0.25 + rng() * 0.35,
      });
    }
  }

  // ── Layered dawn clouds ──
  const cloudTexA = makeCloudTexture(0xc10d);
  const cloudTexB = makeCloudTexture(0xc10e);
  const cloudDefs = [
    { tex: cloudTexB, w: 210, h: 34, pos: [-14, 23, -80], color: '#3a2a6e', op: 0.62, add: false, phase: 0.4, drift: 8 },
    { tex: cloudTexA, w: 185, h: 27, pos: [7, 11.8, -60], color: '#e0624c', op: 0.5, add: true, phase: 2.1, drift: 10 },
    { tex: cloudTexB, w: 230, h: 30, pos: [22, 31, -84], color: '#2b2158', op: 0.55, add: false, phase: 4.0, drift: 7 },
    { tex: cloudTexA, w: 96, h: 12, pos: [24, 7.6, -58], color: '#ffb060', op: 0.55, add: true, phase: 5.2, drift: 6 },
  ];
  const clouds = cloudDefs.map((d) => {
    const mat = new THREE.MeshBasicMaterial({
      map: d.tex,
      color: new THREE.Color(d.color),
      transparent: true,
      opacity: 0,
      blending: d.add ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
      fog: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(d.w, d.h), mat);
    mesh.position.set(d.pos[0], d.pos[1], d.pos[2]);
    mesh.renderOrder = -40;
    scene.add(mesh);
    return { mesh, mat, def: d };
  });

  // ── Mirror plain: dark reflective water with a warm light path under the sun ──
  const plainUni = {
    uTime: { value: 0 },
    uDawn: { value: 0 },
    uDim: { value: 1 },
    uMonu: { value: 0 },
    uSun: { value: new THREE.Vector2(SUN_X, SUN_Z) },
  };
  const plainGeo = new THREE.PlaneGeometry(520, 300, 1, 1);
  plainGeo.rotateX(-Math.PI / 2);
  const plain = new THREE.Mesh(
    plainGeo,
    new THREE.ShaderMaterial({
      uniforms: plainUni,
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uDawn;
        uniform float uDim;
        uniform float uMonu;
        uniform vec2 uSun;
        varying vec3 vWorld;
        void main() {
          float x = vWorld.x;
          float z = vWorld.z;
          vec3 cam = cameraPosition;
          float span = max(cam.z - uSun.y, 1.0);
          float tRay = (cam.z - z) / span;
          float tc = clamp(tRay, 0.0, 1.0);
          float nearK = 1.0 - tc;

          float px = cam.x + (uSun.x - cam.x) * tRay;
          float dx = x - px;
          float width = 0.9 + 6.0 * nearK;
          float core = exp(-(dx * dx) / (width * width));
          float rippleA = 0.60 + 0.40 * sin(z * 2.4 + uTime * 0.85 + sin(x * 0.55 + uTime * 0.35) * 1.6);
          float rippleB = 0.70 + 0.30 * sin(z * 6.1 - uTime * 1.25 + x * 0.8);
          float path = core * rippleA * (0.55 + 0.45 * rippleB) * mix(1.0, 0.42, nearK) * smoothstep(-0.05, 0.08, tRay);

          float az = exp(-(dx * dx) / 260.0);
          float farK = smoothstep(0.30, 0.98, tc);

          vec3 base = mix(vec3(0.008, 0.012, 0.032), vec3(0.030, 0.020, 0.062), smoothstep(0.05, 0.6, tc));
          vec3 horizonCol = mix(vec3(0.05, 0.04, 0.12), mix(vec3(0.70, 0.24, 0.26), vec3(0.95, 0.52, 0.22), az), uDawn);
          base = mix(base, horizonCol, farK * (0.40 + 0.60 * az) * (0.35 + 0.65 * uDawn));

          vec3 col = base;
          col += vec3(1.0, 0.56, 0.24) * path * uDawn * 0.95;
          col += vec3(1.0, 0.78, 0.45) * core * core * uDawn * 0.30;
          col += vec3(0.85, 0.30, 0.28) * az * farK * uDawn * 0.28;

          float sheen = smoothstep(0.90, 1.0, sin(z * 3.1 + uTime * 0.5 + sin(x * 0.35 + 0.7) * 2.2));
          col += vec3(0.30, 0.38, 0.72) * sheen * 0.045 * (0.25 + 0.75 * tc);

          float r = length(vec2(x, z));
          float under = 1.0 - smoothstep(4.4, 7.2, r);
          col *= 1.0 - 0.42 * under * (1.0 - 0.6 * core);
          float ringG = exp(-(r - 4.78) * (r - 4.78) * 1.1) + 0.5 * exp(-(r - 4.05) * (r - 4.05) * 2.4);
          col += vec3(1.0, 0.68, 0.32) * ringG * 0.16 * uMonu * uDawn;

          col *= 1.0 - 0.42 * (1.0 - smoothstep(0.0, 0.42, tc));
          col *= uDim;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      fog: false,
    })
  );
  plain.position.set(0, 0, -110); // spans z ∈ [-260, +40]
  scene.add(plain);

  // ── Tesseract + ghost + gyroscope rings + network ──
  const hyperGroup = new THREE.Group();
  hyperGroup.position.set(0, 1.05, 0);
  scene.add(hyperGroup);

  const mainCube = buildHypercube(3.55, 1.0, 0.95, 0.45);
  hyperGroup.add(mainCube.lines, mainCube.nodes);

  const ghostGroup = new THREE.Group();
  ghostGroup.scale.setScalar(1.42);
  ghostGroup.rotation.set(0.5, 0.7, 0.2);
  hyperGroup.add(ghostGroup);
  const ghostCube = buildHypercube(3.55, 0.55, 0.4, 0.32);
  ghostGroup.add(ghostCube.lines, ghostCube.nodes);

  const gyroMatA = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.42, 0.95, 1.15),
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const gyroMatB = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.25, 0.82, 0.4),
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const gyroA = new THREE.Mesh(new THREE.TorusGeometry(4.7, 0.014, 6, 140), gyroMatA);
  gyroA.rotation.set(1.15, 0.25, 0);
  const gyroB = new THREE.Mesh(new THREE.TorusGeometry(5.4, 0.012, 6, 150), gyroMatB);
  gyroB.rotation.set(0.55, -0.7, 0.3);
  hyperGroup.add(gyroA, gyroB);

  const coreGlow = glowSprite({ color: '#ffcf8a', size: 3.4, opacity: 0.22 });
  hyperGroup.add(coreGlow);

  const network = buildNetwork();
  scene.add(network.group);

  // ── Monument ──
  const monument = new THREE.Group();
  scene.add(monument);

  const obsidianMat = new THREE.MeshStandardMaterial({
    color: '#121c3a',
    metalness: 0.32,
    roughness: 0.34,
    emissive: new THREE.Color('#0a1430'),
    emissiveIntensity: 0.6,
  });
  const obsidianDeep = new THREE.MeshStandardMaterial({
    color: '#0b1226',
    metalness: 0.28,
    roughness: 0.42,
    emissive: new THREE.Color('#060c1e'),
    emissiveIntensity: 0.5,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#ffcf7a',
    metalness: 0.72,
    roughness: 0.28,
    emissive: new THREE.Color('#ff9d3c'),
    emissiveIntensity: 1.15,
  });

  const STEPS = [
    { r: 4.75, h: 0.26, top: 0.26 },
    { r: 4.0, h: 0.26, top: 0.52 },
    { r: 3.25, h: 0.28, top: 0.8 },
    { r: 2.5, h: 0.28, top: 1.08 },
  ];
  const ringGeoCache = new Map();
  function goldRing(radius, tube, y) {
    const key = `${radius}|${tube}`;
    let geo = ringGeoCache.get(key);
    if (!geo) {
      geo = new THREE.TorusGeometry(radius, tube, 8, 112);
      ringGeoCache.set(key, geo);
    }
    const ring = new THREE.Mesh(geo, goldMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    return ring;
  }
  for (const s of STEPS) {
    const step = new THREE.Mesh(new THREE.CylinderGeometry(s.r, s.r + 0.04, s.h, 80, 1, false), s.top < 0.5 ? obsidianDeep : obsidianMat);
    step.position.y = s.top - s.h / 2;
    monument.add(step);
    monument.add(goldRing(s.r - 0.04, 0.022, s.top + 0.006));
  }
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.78, 1.86, 0.46, 72, 1, false), obsidianDeep);
  plinth.position.y = 1.31;
  monument.add(plinth);
  monument.add(goldRing(1.74, 0.024, 1.546));
  monument.add(goldRing(1.84, 0.016, 1.086));

  // Two slender golden spires framing the monument (stand on the first step).
  const spireOrbs = [];
  for (const sx of [-4.25, 4.25]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.06, 4.4, 14, 1, false), goldMat);
    col.position.set(sx, 2.46, -0.25);
    monument.add(col);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.24), goldMat);
    cap.position.set(sx, 4.7, -0.25);
    monument.add(cap);
    const orb = glowSprite({ color: '#ffd28a', size: 1.1, opacity: 0.85 });
    orb.position.set(sx, 4.82, -0.25);
    monument.add(orb);
    spireOrbs.push(orb);
  }

  // Halo orbit behind the total text.
  const halo = new THREE.Group();
  halo.position.set(0, 3.5, -0.78);
  monument.add(halo);
  const orbitA = new THREE.Group();
  orbitA.rotation.x = 0.16;
  const orbitB = new THREE.Group();
  orbitB.rotation.x = -0.3;
  orbitB.rotation.y = 0.22;
  halo.add(orbitA, orbitB);

  const ringGoldMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.25, 0.82, 0.36),
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ringOuterMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.5, 0.82, 1.12),
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  orbitA.add(new THREE.Mesh(new THREE.TorusGeometry(2.62, 0.026, 10, 160), ringGoldMat));
  orbitB.add(new THREE.Mesh(new THREE.TorusGeometry(3.08, 0.014, 8, 170), ringOuterMat));
  const orbitDots = [];
  const dotDefs = [
    [orbitA, 2.62, 0.0, '#ffd28a', 0.4],
    [orbitA, 2.62, 2.1, '#8fe9ff', 0.32],
    [orbitA, 2.62, 4.2, '#ff8aa6', 0.3],
    [orbitB, 3.08, 0.9, '#9fe4ff', 0.26],
    [orbitB, 3.08, 3.9, '#ffd28a', 0.26],
  ];
  for (const [parent, radius, ang, color, size] of dotDefs) {
    const dot = glowSprite({ color, size, opacity: 0.9 });
    dot.position.set(Math.cos(ang) * radius, Math.sin(ang) * radius, 0);
    parent.add(dot);
    orbitDots.push(dot);
  }

  // ── Runtime-formatted 3D typography ──
  const lang0 = ctx.lang || 'zh';
  const cur0 = ctx.currency || 'CNY';
  const view0 = ctx.view(lang0);

  const totalText = createText3D(view0.totalToken, {
    height: 1.62,
    depth: 0.46,
    layers: 14,
    fontSize: 180,
    weight: 800,
    letterSpacing: 2,
    gradient: ['#fff3d8', '#f0bb68'],
    stroke: '#ffe2a6',
    strokeWidth: 0.045,
    sideColor: '#6e3f12',
    sideBright: '#d99b45',
    glowColor: '#ffb055',
    glowOpacity: 0.22,
  });
  totalText.position.set(0, 3.48, 0.06);
  monument.add(totalText);

  const moneyText = createText3D(view0.money(cur0), {
    height: 0.92,
    depth: 0.28,
    layers: 10,
    fontSize: 180,
    weight: 800,
    letterSpacing: 2,
    gradient: ['#fff5da', '#ffc660'],
    stroke: '#ffe8b4',
    strokeWidth: 0.05,
    sideColor: '#7a4610',
    sideBright: '#e6a845',
    glowColor: '#ffbe5c',
    glowOpacity: 0.3,
  });
  moneyText.position.set(0, 2.06, 1.2);
  monument.add(moneyText);

  const noteText = createLabel3D(view0.apiNote, {
    height: 0.25,
    color: '#ffeccd',
    weight: 600,
    letterSpacing: 3,
    fontSize: 128,
    opacity: 1,
    glowColor: '#ffbe5c',
    glowOpacity: 0.1,
  });
  // Inscription on the front face of the plinth (below the amount, above the first step).
  noteText.position.set(0, 1.3, 1.9);
  noteText.renderOrder = 3;
  monument.add(noteText);

  // Measured period line on the top step riser (language-neutral dates from data).
  const summary = (ctx.derived && ctx.derived.summary) || (ctx.data && ctx.data.derived && ctx.data.derived.summary) || {};
  const periodStr = summary.first_day && summary.last_day ? `${summary.first_day} — ${summary.last_day}` : '';
  let periodText = null;
  if (periodStr) {
    periodText = createLabel3D(periodStr, {
      height: 0.15,
      color: '#ecd3a2',
      weight: 500,
      letterSpacing: 5,
      fontSize: 128,
      opacity: 0.88,
      glowColor: '#ffbe5c',
      glowOpacity: 0.06,
    });
    periodText.position.set(0, 1.0, 2.52);
    monument.add(periodText);
  }

  function fitWidth(obj, maxW) {
    const w = obj.userData.width || 1;
    obj.scale.setScalar(Math.min(1, maxW / w));
  }
  fitWidth(totalText, 5.3);
  fitWidth(moneyText, 3.25);
  fitWidth(noteText, 2.95);
  if (periodText) fitWidth(periodText, 1.9);

  let lastLang = lang0;
  let lastCurrency = cur0;
  function refreshText(env) {
    const lang = (env && env.lang) || lastLang;
    const currency = (env && env.currency) || lastCurrency;
    if (lang === lastLang && currency === lastCurrency) return;
    lastLang = lang;
    lastCurrency = currency;
    const view = ctx.view(lang);
    totalText.userData.setText(view.totalToken);
    moneyText.userData.setText(view.money(currency));
    noteText.userData.setText(view.apiNote);
    fitWidth(totalText, 5.3);
    fitWidth(moneyText, 3.25);
    fitWidth(noteText, 2.95);
  }

  // ── Pelican on a glowing arc (lower-left foreground) ──
  const PHI0 = (-106 * Math.PI) / 180;
  const PHI1 = (-42 * Math.PI) / 180;
  const PEL_T0 = 3.15;
  const PEL_SCALE = 0.36;

  const ARC = { cx: -0.5, rx: 3.55, rz: 3.3, cz: 0.95, y0: 1.46 };
  function arcPos(phi, out) {
    const u = clamp((phi - PHI0) / (PHI1 - PHI0));
    out.set(
      ARC.cx + ARC.rx * Math.sin(phi),
      ARC.y0 + 0.26 * Math.sin(u * Math.PI),
      ARC.cz + ARC.rz * Math.cos(phi)
    );
    return out;
  }
  function pelicanAngle(t) {
    const u = clamp((t - PEL_T0) / (DUR - PEL_T0));
    return lerp(PHI0, PHI1, easeInOutSine(u));
  }

  const arcPtsA = [];
  const arcPtsB = [];
  for (let i = 0; i <= 26; i++) {
    const phi = lerp(PHI0, PHI1, i / 26);
    const p = arcPos(phi, new THREE.Vector3());
    arcPtsA.push(p.clone());
    arcPtsB.push(new THREE.Vector3(p.x, p.y - 0.11, p.z));
  }
  const trailMatA = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.3, 0.86, 0.4),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const trailMatB = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.45, 1.0, 1.2),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const trailGroup = new THREE.Group();
  trailGroup.add(
    new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arcPtsA), 72, 0.03, 8, false), trailMatA),
    new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arcPtsB), 72, 0.015, 6, false), trailMatB)
  );
  scene.add(trailGroup);

  const rider = createPelicanRider({ pose: 'quantum-glider' });
  rider.scale.setScalar(PEL_SCALE);
  rider.rotation.order = 'YXZ';
  rider.visible = false;
  scene.add(rider);

  const wakeSprites = [];
  for (let i = 0; i < 9; i++) {
    const sp = glowSprite({ color: i % 3 === 0 ? '#7fe6ff' : '#ffc470', size: 0.55, opacity: 0 });
    scene.add(sp);
    wakeSprites.push(sp);
  }

  // ── Embers ──
  const embers = buildEmbers();
  scene.add(embers.points);

  // ── Full-frame dim / fade plane attached to the camera ──
  const overlayMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#03060f'),
    transparent: true,
    opacity: 0.7,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const overlay = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), overlayMat);
  overlay.position.set(0, 0, -0.9);
  overlay.renderOrder = 9999;
  overlay.frustumCulled = false;
  camera.add(overlay);

  // ── Lights (physically based r188) ──
  const hemi = new THREE.HemisphereLight(0x8a7cff, 0x3a2418, 0.62);
  const keyLight = new THREE.DirectionalLight(0xffd29a, 2.1);
  keyLight.position.set(SUN_X * 0.4, 6, -9);
  const fillLight = new THREE.DirectionalLight(0xffe0b8, 0.75);
  fillLight.position.set(-5, 6, 9);
  const rimLight = new THREE.DirectionalLight(0x8fa8ff, 0.62);
  rimLight.position.set(-7, 4.5, -6);
  const plinthGlow = new THREE.PointLight(0xffc27a, 16, 18, 1.8);
  plinthGlow.position.set(0, 2.4, 3.3);
  scene.add(hemi, keyLight, fillLight, rimLight, plinthGlow);

  // ── Per-frame update ──
  const tmpV = new THREE.Vector3();

  function update(localT, duration, env) {
    const t = clamp(Number(localT) || 0, 0, DUR);
    if (env) refreshText(env);

    // Global beats
    const dawn = smoothstep(1.4, 4.4, t); // pre-dawn → full dawn
    const breath = 0.5 + 0.5 * Math.sin(t * 0.55 + 0.4);
    const galleryDim = smoothstep(9.2, 10.8, t) * 0.3 + smoothstep(13.28, DUR, t) * 0.7; // 0..1
    const uDim = 1 - 0.3 * galleryDim;
    const fadeIn = 0.72 * (1 - smoothstep(0.0, 0.5, t));

    // Camera
    const p = sampleKeys(CAM_KEYS, 'p', t);
    const q = sampleKeys(CAM_KEYS, 'q', t);
    const fov = sampleKeys(CAM_KEYS, 'f', t)[0];
    camera.position.set(
      p[0] + Math.sin(t * 0.5 + 1.0) * 0.035,
      p[1] + Math.sin(t * 0.78) * 0.025,
      p[2]
    );
    camera.lookAt(q[0], q[1], q[2]);
    if (Math.abs(camera.fov - fov) > 1e-4) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    sky.position.copy(camera.position);

    // Sky / plain / stars
    skyUni.uDawn.value = dawn;
    skyUni.uDim.value = uDim;
    plainUni.uTime.value = t;
    plainUni.uDawn.value = dawn;
    plainUni.uDim.value = uDim;
    stars.material.uniforms.uTime.value = t;
    stars.material.uniforms.uOpacity.value = (0.9 - 0.72 * dawn) * (0.55 + 0.45 * (1 - galleryDim));

    // Sun, mist, rays, clouds
    const sunPulse = 0.92 + 0.08 * breath;
    sunBig.material.opacity = 0.5 * dawn * sunPulse;
    sunCore.material.opacity = 0.92 * dawn * sunPulse;
    sunHot.material.opacity = 0.95 * dawn * (0.9 + 0.1 * Math.sin(t * 1.7));
    mist.material.opacity = 0.26 * dawn * (0.8 + 0.2 * breath) * uDim;

    for (const r of rays) {
      const pulse = 0.72 + 0.28 * Math.sin(t * r.speed * 2.0 + r.phase);
      r.mat.opacity = r.op * dawn * pulse * uDim;
      r.mesh.rotation.z = r.angle + Math.sin(t * 0.22 + r.phase) * 0.03;
      r.mesh.scale.set(r.width * (0.82 + 0.22 * Math.sin(t * 0.45 + r.phase)), r.len * (0.92 + 0.08 * Math.sin(t * 0.3 + r.phase * 1.3)), 1);
    }

    for (const c of clouds) {
      const d = c.def;
      c.mesh.position.x = d.pos[0] + Math.sin(t * 0.05 + d.phase) * d.drift;
      c.mesh.position.y = d.pos[1] + Math.sin(t * 0.17 + d.phase * 1.7) * 0.45;
      const baseOp = d.add ? d.op * (0.25 + 0.75 * dawn) : d.op;
      c.mat.opacity = baseOp * (0.85 + 0.15 * Math.sin(t * 0.4 + d.phase)) * uDim;
    }

    // Tesseract + hyper-web (phase A)
    const hyperFade = 1 - smoothstep(3.25, 4.15, t);
    const hyperOn = t < 4.2;
    hyperGroup.visible = hyperOn;
    network.group.visible = t < 4.3;
    if (hyperOn) {
      const intro = 0.55 + 0.45 * easeOutCubic(clamp(t / 0.6));
      const burst = 1 + 0.65 * smoothstep(2.9, 4.15, t);
      hyperGroup.scale.setScalar(intro * burst);
      hyperGroup.position.y = 1.05 + Math.sin(t * 0.9) * 0.08 + smoothstep(2.8, 4.1, t) * 0.9;
      hyperGroup.rotation.y = Math.sin(t * 0.3) * 0.22;
      hyperGroup.rotation.x = Math.sin(t * 0.23 + 1.0) * 0.1;

      mainCube.update(0.55 + t * 0.62, 0.35 + t * 0.45, 0.2 + t * 0.33);
      ghostCube.update(-0.3 - t * 0.35, 0.6 + t * 0.28, -0.5 - t * 0.22);
      mainCube.lineMat.opacity = 0.95 * hyperFade;
      mainCube.nodeMat.opacity = 0.95 * hyperFade;
      ghostCube.lineMat.opacity = 0.42 * hyperFade;
      ghostCube.nodeMat.opacity = 0.42 * hyperFade;
      ghostGroup.rotation.y = 0.7 + t * 0.12;
      ghostGroup.rotation.x = 0.5 - t * 0.08;
      gyroA.rotation.z = t * 0.5;
      gyroB.rotation.z = -t * 0.36;
      gyroMatA.opacity = 0.5 * hyperFade;
      gyroMatB.opacity = 0.5 * hyperFade;
      coreGlow.material.opacity = (0.2 + 0.08 * Math.sin(t * 2.2)) * hyperFade;
      coreGlow.scale.setScalar(3.2 + 0.5 * Math.sin(t * 1.4));
    }
    if (network.group.visible) {
      const netFade = 1 - smoothstep(3.2, 4.15, t);
      network.group.rotation.y = 0.25 + t * 0.1;
      network.group.rotation.x = 0.15 * Math.sin(t * 0.35 + 0.4);
      network.group.rotation.z = t * 0.03;
      network.group.scale.setScalar(0.86 + 0.1 * t + 0.5 * smoothstep(2.6, 4.2, t));
      network.lineMat.opacity = 0.6 * netFade;
      network.nodeMat.opacity = 0.95 * netFade;
    }

    // Monument rise
    const rise = easeOutCubic(clamp((t - 3.35) / 1.15));
    const monuVis = smoothstep(3.3, 4.5, t);
    monument.visible = t > 3.3;
    monument.position.y = -4.6 * (1 - rise);
    plainUni.uMonu.value = monuVis;

    if (monument.visible) {
      orbitA.rotation.z = t * 0.22;
      orbitB.rotation.z = -t * 0.16;
      const glowPulse = 0.88 + 0.12 * Math.sin(t * 1.3);
      ringGoldMat.opacity = 0.9 * monuVis * glowPulse;
      ringOuterMat.opacity = 0.42 * monuVis * glowPulse;
      for (let i = 0; i < orbitDots.length; i++) {
        orbitDots[i].material.opacity = 0.85 * monuVis * (0.7 + 0.3 * Math.sin(t * 2.1 + i * 1.4));
      }
      for (let i = 0; i < spireOrbs.length; i++) {
        spireOrbs[i].material.opacity = 0.8 * monuVis * (0.78 + 0.22 * Math.sin(t * 1.9 + i * 2.1));
        spireOrbs[i].scale.setScalar(1.05 + 0.12 * Math.sin(t * 1.5 + i));
      }
      // Subtle float on the hero typography (text layers keep depth; tiny bob only).
      totalText.position.y = 3.48 + Math.sin(t * 1.1) * 0.025;
      moneyText.position.y = 2.06 + Math.sin(t * 1.25 + 0.8) * 0.015;
    }

    // Pelican on the arc
    const phi = pelicanAngle(t);
    arcPos(phi, tmpV);
    const showPel = t > PEL_T0;
    rider.visible = showPel;
    if (showPel) {
      const sc = PEL_SCALE * Math.max(0.001, easeOutBack(clamp((t - PEL_T0) / 1.0)));
      rider.scale.setScalar(sc);
      const dx = ARC.rx * Math.cos(phi);
      const dz = -ARC.rz * Math.sin(phi);
      rider.position.set(tmpV.x, tmpV.y + Math.sin(t * 1.6) * 0.06, tmpV.z);
      rider.rotation.y = Math.atan2(-dz, dx);
      rider.rotation.x = 0.16 + 0.05 * Math.sin(t * 1.2);
      rider.rotation.z = -0.05 + 0.03 * Math.sin(t * 1.5 + 0.6);
      updatePelicanRider(rider, t, {
        pose: 'quantum-glider',
        speed: 1.12,
        wheelAngle: -t * 5.4,
        crankAngle: -t * 3.4,
        lean: 0.02,
        bob: 0.5,
      });
    }

    // Arc trail + wake
    const trailVis = smoothstep(3.55, 4.6, t);
    trailMatA.opacity = 0.58 * trailVis * (0.8 + 0.2 * Math.sin(t * 1.7)) * (1 - 0.35 * galleryDim);
    trailMatB.opacity = 0.36 * trailVis * (0.75 + 0.25 * Math.sin(t * 2.1 + 1.2)) * (1 - 0.35 * galleryDim);
    for (let i = 0; i < wakeSprites.length; i++) {
      const sp = wakeSprites[i];
      const back = phi - (i + 1) * 0.03;
      arcPos(back, tmpV);
      sp.position.set(tmpV.x, tmpV.y + 0.62 + Math.sin(t * 2.4 + i) * 0.05, tmpV.z);
      const a = trailVis * (0.42 - i * 0.042) * (0.7 + 0.3 * Math.sin(t * 5.0 + i * 1.3));
      sp.material.opacity = Math.max(0, a) * (1 - 0.4 * galleryDim);
      sp.scale.setScalar(Math.max(0.05, 0.5 - i * 0.04));
    }

    // Embers
    embers.mat.uniforms.uTime.value = t;
    embers.mat.uniforms.uOpacity.value = (0.22 + 0.68 * dawn) * (0.82 + 0.18 * breath) * uDim;

    // Lights: follow dawn, then dim with the gallery
    const lightK = (0.3 + 0.7 * dawn) * (1 - 0.4 * galleryDim);
    hemi.intensity = 0.62 * lightK;
    keyLight.intensity = 2.1 * lightK;
    fillLight.intensity = 0.75 * lightK;
    rimLight.intensity = 0.62 * lightK;
    plinthGlow.intensity = 16 * monuVis * (0.85 + 0.15 * breath) * (1 - 0.4 * galleryDim);
    plinthGlow.position.y = 2.4 + monument.position.y;

    // Frame overlay: intro fade from dark + gallery dim in the last seconds
    const dimOp = 0.08 * smoothstep(9.2, 10.8, t) + 0.3 * smoothstep(13.28, DUR, t);
    overlayMat.opacity = Math.max(fadeIn, dimOp);
  }

  return {
    scene,
    camera,
    update,
    onLocale(env) {
      refreshText(env);
    },
  };
}

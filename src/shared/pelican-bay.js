// Procedural Pelican Bay Rig (extracted & adapted with user authorization from docs/GPT-6.3-Astra-Ultra-Codex.html)
// - Smooth-union Surface-Net plush feather coat (zero protruding primitive spheres!)
// - Multi-shell sculpted golden-amber bill, tomial seam, lower mandible & hooked upper bill
// - Expressive cartoon eyes (golden ring, cream sclera, brown iris, twin catchlights, blinking)
// - Double-ribbon striped vermilion scarf with travelling cloth wave
// - Articulated sculpted wings (gripping bars on bicycle; gracefully spread/flapping in flight/surfing)
// - Red Riviera bicycle (cream-wall tires, rolled fenders w/ gold pinstripes, 28 spokes, brass bell, spring saddle, 96-link chain)
// - Uniform scale BAY_SCALE = 0.368 / 0.72 matches Token Yearbook RIG_SPEC outer tire radius (0.368m) exactly!
// - Exports clean svgParts descriptors for 0.000px-drift real-time 3D-projected SVG stroke-draw opening.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const BAY_SCALE = 0.368 / 0.72; // 0.511111... => exact 0.368m outer wheel radius!
export const BAY_SPEC = {
  R: 1.12,
  H: 0.72,
  bbX: -0.12,
  bbY: 0.66,
  crankLen: 0.34,
  gearRatio: 2.5, // 40/16
  hipLocal: [-0.316, 1.945, 0.344],
  shoulderLocal: [-0.023, 2.374, 0.432],
  gripLocal: [0.79, 1.992, 0.47],
  thighLen: 0.693,
  shinLen: 0.849,
  headPivot: [-0.09, 2.84, 0],
};

const PI = Math.PI;
const TAU = PI * 2;
const { sin, cos, abs, sqrt, max, min, pow, exp } = Math;

// Cross-scene shared static geometry cache (avoids re-running 4 Surface-Net voxel extractions per chapter)
const SHARED_BAY_GEOS = new Set();
let _sharedGeos = null;
function getSharedBayGeos(bodyParts, headParts) {
  if (_sharedGeos) return _sharedGeos;
  const torsoGeo = buildPlumage(bodyParts, 0.032, true);
  const headGeo = buildPlumage(headParts, 0.025, true);
  const torsoSilGeo = buildPlumage(bodyParts, 0.085, false);
  const headSilGeo = buildPlumage(headParts, 0.075, false);
  const sphere = new THREE.SphereGeometry(1, 32, 22);
  const smallSphere = new THREE.SphereGeometry(1, 16, 10);
  _sharedGeos = { torsoGeo, headGeo, torsoSilGeo, headSilGeo, sphere, smallSphere };
  for (const g of Object.values(_sharedGeos)) SHARED_BAY_GEOS.add(g);
  return _sharedGeos;
}
const V = (...args) => new THREE.Vector3(...args);
const C = (c) => new THREE.Color(c);
const clamp = (x, a = 0, b = 1) => max(a, min(x, b));
const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));
const mix = (a, b, f) => a + (b - a) * f;
const wrap = (x, w) => x - w * Math.floor(x / w);

function makeSurface(pos, indices, colors) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (colors) g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function splineRow(rows, t) {
  const a = clamp(t) * (rows.length - 1);
  const b = min(Math.floor(a), rows.length - 2);
  const s = a - b;
  const A = rows[max(0, b - 1)];
  const B = rows[b];
  const D = rows[min(rows.length - 1, b + 2)];
  const E = rows[b + 1];
  return B.map((v, i) => v + 0.5 * s * ((E[i] - A[i]) + s * (2 * A[i] - 5 * v + 4 * E[i] - D[i] + s * (3 * (v - E[i]) + D[i] - A[i]))));
}

function buildForm(rows, shade, steps = 7, n = 28, exponent = 1) {
  const pos = [];
  const idx = [];
  const cols = [];
  const N = (rows.length - 1) * steps;
  const sp = (x) => Math.sign(x) * pow(abs(x), exponent);
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const [x, y0, y1, w, z = 0] = splineRow(rows, t);
    for (let j = 0; j < n; j++) {
      const a = TAU * j / n;
      const v = sp(cos(a));
      const u = sp(sin(a));
      const y = mix(y0, y1, 0.5 + 0.5 * v);
      pos.push(x, y, z + max(w, 0.0001) * u);
      if (shade) {
        const col = shade(x, y, u, v, t);
        cols.push(col.r, col.g, col.b);
      }
      if (i < N) {
        const b = i * n + j;
        const c = i * n + (j + 1) % n;
        idx.push(b, c, b + n, c, c + n, b + n);
      }
    }
  }
  for (let j = 1; j < n - 1; j++) idx.push(0, j + 1, j, N * n, N * n + j, N * n + j + 1);
  return makeSurface(pos, idx, shade ? cols : null);
}

// Smooth union of swept ellipsoids sampled with a surface net.
function buildPlumage(parts, step = 0.032, withColors = true) {
  const lo = [9, 9, 9];
  const hi = [-9, -9, -9];
  for (const e of parts) {
    for (let j = 0; j < 3; j++) {
      const r = (j === 2 ? e[5] : max(e[3], e[4])) + 0.14;
      lo[j] = min(lo[j], e[j] - r);
      hi[j] = max(hi[j], e[j] + r);
    }
  }
  const [nx, ny, nz] = hi.map((a, j) => Math.ceil((a - lo[j]) / step) + 1);
  const slice = nx * ny;
  const field = new Float32Array(slice * nz).fill(50);
  const ids = new Int32Array(field.length);
  for (const [cx, cy, cz, w, h, d, ang = 0, blend = 0.12] of parts) {
    const c = cos(ang);
    const s = sin(ang);
    const r = min(w, h, d);
    for (let z = 0, k = 0; z < nz; z++) {
      const Z = (lo[2] + z * step - cz) / d;
      for (let y = 0; y < ny; y++) {
        const Y = lo[1] + y * step - cy;
        for (let x = 0; x < nx; x++, k++) {
          const X = lo[0] + x * step - cx;
          const A = (X * c + Y * s) / w;
          const B = (Y * c - X * s) / h;
          const f = (sqrt(A * A + B * B + Z * Z) - 1) * r;
          const q = field[k];
          field[k] = min(f, q) - max(blend - abs(f - q), 0) ** 2 / (4 * blend);
        }
      }
    }
  }
  const off = [1, nx, slice];
  const corners = [0, 1, nx, nx + 1, slice, slice + 1, slice + nx, slice + nx + 1];
  const pos = [];
  const idx = [];
  const cols = withColors ? [] : null;
  for (let z = 0; z < nz - 1; z++) {
    for (let y = 0; y < ny - 1; y++) {
      for (let x = 0; x < nx - 1; x++) {
        const k = x + y * nx + z * slice;
        const f = field[k];
        let mask = 0;
        for (let j = 0; j < 8; j++) if (field[k + corners[j]] < 0) mask |= 1 << j;
        if (!mask || mask === 255) continue;
        const p = [0, 0, 0];
        let m = 0;
        for (let j = 0; j < 7; j++) {
          for (let a = 0; a < 3; a++) {
            if (j & (1 << a)) continue;
            const v = field[k + corners[j]];
            const u = field[k + corners[j] + off[a]];
            if ((v < 0) === (u < 0)) continue;
            p[0] += j & 1;
            p[1] += (j >> 1) & 1;
            p[2] += j >> 2;
            p[a] += v / (v - u);
            m++;
          }
        }
        const X = lo[0] + (x + p[0] / m) * step;
        const Y = lo[1] + (y + p[1] / m) * step;
        const Z = lo[2] + (z + p[2] / m) * step;
        const a = ids[k] = pos.length / 3;
        pos.push(X, Y, Z);
        if (withColors) {
          const col = C(0xfffdf2).lerp(C(0xd3c6bd), 0.52 * smooth((2.1 - Y) * 3) + 0.32 * smooth(1 - abs(Y - 2.85) * 6));
          cols.push(col.r, col.g, col.b);
        }
        for (let i = 0; i < 3; i++) {
          if ((f < 0) === (field[k + off[i]] < 0)) continue;
          const j = off[(i + 1) % 3];
          const l = off[(i + 2) % 3];
          const b = ids[k - j];
          const c = ids[k - j - l];
          const d = ids[k - l];
          if (f < 0) idx.push(a, b, c, a, c, d);
          else idx.push(a, d, c, a, c, b);
        }
      }
    }
  }
  return makeSurface(pos, idx, cols);
}

function circlePts(cx, cy, cz, r, segs = 40, plane = 'xy') {
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * TAU;
    const c = cos(a) * r;
    const s = sin(a) * r;
    if (plane === 'xy') pts.push([cx + c, cy + s, cz]);
    else if (plane === 'xz') pts.push([cx + c, cy, cz + s]);
    else pts.push([cx, cy + c, cz + s]);
  }
  return pts;
}

function arcPts(cx, cy, cz, r, startA, endA, segs = 28) {
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const a = mix(startA, endA, i / segs);
    pts.push([cx + cos(a) * r, cy + sin(a) * r, cz]);
  }
  return pts;
}

function sampleCurvePts(pts, n = 20) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => V(...p)));
  const out = [];
  for (let i = 0; i <= n; i++) {
    const p = curve.getPointAt(i / n);
    out.push([p.x, p.y, p.z]);
  }
  return out;
}

export function createPelicanBayRig({ envMap = null } = {}) {
  const root = new THREE.Group();
  root.name = 'PelicanBayRoot';
  root.scale.setScalar(BAY_SCALE);

  const geometries = new Set();
  const materials = new Set();
  const trackedStdMats = [];
  const basicEyeMeshes = [];
  const svgParts = [];

  const trackGeo = (g) => {
    if (!SHARED_BAY_GEOS.has(g)) geometries.add(g);
    return g;
  };
  const trackMat = (m) => {
    materials.add(m);
    if (m.isMeshStandardMaterial) {
      trackedStdMats.push({
        mat: m,
        baseColor: m.color.clone(),
        baseEmissive: m.emissive.clone(),
        baseEmissiveIntensity: m.emissiveIntensity ?? 0,
        baseRoughness: m.roughness ?? 0.6,
        baseMetalness: m.metalness ?? 0,
        baseOpacity: m.opacity ?? 1,
        baseTransparent: m.transparent ?? false,
      });
    }
    return m;
  };
  const addSvgPart = (layer, node, opts) => { svgParts.push({ layer, node, ...opts }); };

  function group(parent, x = 0, y = 0, z = 0) {
    const o = new THREE.Group();
    o.position.set(x, y, z);
    parent?.add(o);
    return o;
  }

  function paint(color, roughness = 0.67, metalness = 0, extra = {}) {
    return trackMat(new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      envMap: envMap || null,
      envMapIntensity: extra.envMapIntensity ?? 0.28,
      ...extra,
    }));
  }

  const colorCache = new Map();
  function mesh(parent, g, m, x = 0, y = 0, z = 0) {
    trackGeo(g);
    let mat = m;
    if (!m.isMaterial) {
      if (!colorCache.has(m)) colorCache.set(m, paint(m));
      mat = colorCache.get(m);
    }
    const o = new THREE.Mesh(g, mat);
    o.position.set(x, y, z);
    parent?.add(o);
    return o;
  }

  const bodyParts = [
    [-0.405, 2.272, 0, 0.865, 0.603, 0.564, 0.04],
    [-0.96, 2.36, 0, 0.59, 0.35, 0.397, -0.22, 0.18],
    [0.04, 2.47, 0, 0.44, 0.492, 0.418, 0.31, 0.21],
    [-0.065, 2.724, 0, 0.298, 0.364, 0.295, 0.31, 0.12],
  ];
  const headParts = [
    [-0.107, 2.866, 0, 0.278, 0.505, 0.29, 0.065],
    [0.012, 3.309, 0, 0.422, 0.428, 0.387, -0.33, 0.142],
    [0.218, 3.55, 0, 0.563, 0.527, 0.483, 0.08, 0.18],
    [0.338, 3.363, 0, 0.427, 0.33, 0.446, -0.18, 0.135],
  ];
  const shared = getSharedBayGeos(bodyParts, headParts);
  const sphere = shared.sphere;
  const smallSphere = shared.smallSphere;

  function oval(p, m, x, y, z, w, h, d, rot = 0, g = sphere) {
    const o = new THREE.Mesh(g, m.isMaterial ? m : (colorCache.get(m) || (() => { const nm = paint(m); colorCache.set(m, nm); return nm; })()));
    o.position.set(x, y, z);
    o.scale.set(w, h, d);
    o.rotation.z = rot;
    p?.add(o);
    return o;
  }

  function tube(p, m, points, r = 0.01, n = 18, k = 8) {
    const path = new THREE.CatmullRomCurve3(points.map((a) => V(...a)));
    return mesh(p, new THREE.TubeGeometry(path, n, r, k, false), m);
  }

  // =========================================================================
  // 1. RED RIVIERA BICYCLE (exact Pelican Bay geometry & 40/16 chain!)
  // =========================================================================
  const bikeGroup = group(root);
  bikeGroup.name = 'PelicanBike';
  const { R, H, bbX: X, bbY: Y } = BAY_SPEC;

  const enamel = paint(0xffffff, 0.275, 0.12, { vertexColors: true, envMapIntensity: 0.42 });
  const metal = paint(0xffffff, 0.245, 0.38, { vertexColors: true, envMapIntensity: 0.50 });
  const matte = paint(0xffffff, 0.74, 0, { vertexColors: true, envMapIntensity: 0.18 });
  const red = [enamel, 0xe63420];
  const ivory = [enamel, 0xffefd0];
  const gold = [metal, 0xffb64a];
  const steel = [metal, 0xd9e6e8];
  const dark = [metal, 0x596474];
  const spoke = [metal, 0x9dacb6];
  const rubber = [matte, 0x172333];
  const tireBand = [matte, 0xffe9bb];
  const cord = [matte, 0x242739];
  const leather = [matte, 0x893819];
  const welt = [matte, 0xc46934];
  const sole = [matte, 0x45201d];

  const vColor = new THREE.Color();
  const upVec = V(0, 1, 0);
  const parts = new Map();

  function put(g, [finishMat, color], pos, turn = 0) {
    if (turn) g.rotateZ(turn);
    if (pos) g.translate(...pos);
    const n = g.attributes.position.count;
    if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i));
    g.deleteAttribute('uv');
    const rgb = new Float32Array(n * 3);
    vColor.set(color);
    for (let i = 0; i < n; i++) vColor.toArray(rgb, 3 * i);
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    if (!parts.has(finishMat)) parts.set(finishMat, []);
    parts.get(finishMat).push(g);
  }

  function finishBatch(p) {
    for (const [mat, list] of parts) {
      const merged = mergeGeometries(list, false);
      if (merged) {
        trackGeo(merged);
        const m = new THREE.Mesh(merged, mat);
        p.add(m);
      }
      for (const g of list) g.dispose();
    }
    parts.clear();
    return p;
  }

  function bOval(c, p, x, y, z, turn = 0, n = 18) {
    put(new THREE.SphereGeometry(1, n, Math.ceil(n * 0.6)).scale(x, y, z), c, p, turn);
  }
  function bStrut(c, a, b, r, s = r, n = 14) {
    const A = V(...a);
    const B = V(...b);
    const delta = B.clone().sub(A);
    const g = new THREE.CylinderGeometry(s, r, delta.length(), n);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(upVec, delta.normalize()));
    put(g, c, A.lerp(B, 0.5).toArray());
  }
  function bAxle(c, x, y, z, length, r, n = 20) {
    bStrut(c, [x, y, z - length / 2], [x, y, z + length / 2], r, r, n);
  }
  function bRail(c, pts, r, n = 16, k = 10) {
    const path = new THREE.CatmullRomCurve3(pts.map((pt) => V(...pt)));
    put(new THREE.TubeGeometry(path, n, r, k, false), c);
  }
  function bRounded(c, center, w, h, d, r, angle = 0) {
    put(new RoundedBoxGeometry(w, h, d, 1, r), c, center, angle);
  }
  function bBead(c, x, y, z, r, d, n = 72) {
    put(new THREE.TorusGeometry(r, d, 6, n), c, [x, y, z]);
  }
  function bHoop(c, x, y, profile, from = 0, to = TAU, steps = 80) {
    const pts = [];
    const indices = [];
    const stride = profile.length;
    for (let i = 0; i <= steps; i++) {
      const t = from + (to - from) * i / steps;
      profile.forEach(([r, z], j) => {
        pts.push(x + r * cos(t), y + r * sin(t), z);
        const k = i * stride + j;
        if (i < steps && j + 1 < stride) indices.push(k, k + stride, k + 1, k + 1, k + stride, k + stride + 1);
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    put(g, c);
  }

  function makeWheel(isFront) {
    const w = group(bikeGroup, isFront ? R : -R, H);
    w.name = isFront ? 'FrontWheel' : 'RearWheel';
    const band = (c, a, b, n) => bHoop(c, 0, 0, Array.from({ length: n + 1 }, (_, j) => {
      const t = a + (b - a) * j / n;
      return [0.656 + 0.064 * cos(t), 0.064 * sin(t)];
    }));
    band(rubber, -0.86, 0.86, 10);
    band(rubber, 2.24, TAU - 2.24, 7);
    for (const s of [-1, 1]) {
      band(tireBand, s === 1 ? 0.86 : -2.24, s === 1 ? 2.24 : -0.86, 8);
      bBead([matte, 0xc09966], 0, 0, s * 0.059, 0.681, 0.0022);
      bBead(cord, 0, 0, s * 0.055, 0.623, 0.003);
      bBead(dark, 0, 0, s * 0.044, 0.595, 0.004);
    }
    bHoop(steel, 0, 0, [[0.568, -0.022], [0.582, -0.04], [0.604, -0.045], [0.608, -0.042], [0.608, 0.042], [0.604, 0.045], [0.582, 0.04], [0.568, 0.022], [0.566, 0], [0.568, -0.022]]);
    bAxle(steel, 0, 0, 0, 0.189, 0.039);
    for (const s of [-1, 1]) {
      bAxle(dark, 0, 0, 0.065 * s, 0.015, 0.072);
      bAxle(steel, 0, 0, 0.076 * s, 0.009, 0.067);
      bAxle(gold, 0, 0, 0.082 * s, 0.008, 0.053);
    }
    const spokeLines = [];
    for (let i = 0; i < 28; i++) {
      const s = i % 2 ? -1 : 1;
      const a = TAU * i / 28;
      const b = a + ((i & 2) ? 0.64 : -0.64);
      const inner = [0.059 * cos(b), 0.059 * sin(b), s * 0.064];
      const outer = [0.568 * cos(a), 0.568 * sin(a), s * 0.011];
      bStrut(spoke, inner, outer, 0.0056, 0.0056, 6);
      bStrut(dark, outer, V(...outer).lerp(V(...inner), 0.061).toArray(), 0.009, 0.007, 6);
      if (i % 2 === 0) spokeLines.push([inner, outer]);
    }
    const tVal = PI / 28;
    bStrut(dark, [0.575 * cos(tVal), 0.575 * sin(tVal), 0], [0.513 * cos(tVal), 0.513 * sin(tVal), 0], 0.009);
    bStrut(gold, [0.528 * cos(tVal), 0.528 * sin(tVal), 0], [0.501 * cos(tVal), 0.501 * sin(tVal), 0], 0.012);
    finishBatch(w);

    addSvgPart('wheels', w, {
      type: 'polylines', order: 0.0, dur: 0.24, width: 2.3, color: '#78e0ff',
      polylines: [
        circlePts(0, 0, 0, 0.720, 48, 'xy'),
        circlePts(0, 0, 0, 0.592, 44, 'xy'),
      ],
    });
    addSvgPart('wheels', w, {
      type: 'polylines', order: 0.08, dur: 0.20, width: 1.0, color: 'rgba(130,220,255,0.68)',
      polylines: [circlePts(0, 0, 0, 0.072, 16, 'xy'), ...spokeLines],
    });
    return w;
  }

  const frontWheel = makeWheel(true);
  const rearWheel = makeWheel(false);

  function addFender(isFront) {
    const x = isFront ? R : -R;
    const a = isFront ? 0.82 : 0.36;
    const b = isFront ? 3.59 : 3.47;
    const profile = [];
    for (let i = -6; i <= 6; i++) profile.push([0.737 + 0.053 * cos(i * PI / 12), 0.086 * sin(i * PI / 12)]);
    for (let i = 6; i >= -6; i--) profile.push([0.735 + 0.045 * cos(i * PI / 12), 0.081 * sin(i * PI / 12)]);
    profile.push(profile[0]);
    const panel = (c, u, v) => bHoop(c, x, H, profile, u, v, Math.max(2, Math.ceil((v - u) * 13)));
    panel(red, a, b - 0.253);
    panel(gold, b - 0.253, b - 0.231);
    panel(red, b - 0.231, b - 0.196);
    panel(ivory, b - 0.196, b - 0.02);
    panel(steel, b - 0.02, b);
    const support = isFront ? 3.15 : 3.02;
    for (const s of [-1, 1]) {
      const z = s * 0.086;
      bHoop(gold, x, H, [[0.751, z * 0.999], [0.76, z * 0.978]].sort((pa, pb) => pa[1] - pb[1]), a, b, 44);
      const bolt = [x + 0.759 * cos(support), H + 0.759 * sin(support), z];
      bStrut(steel, [x, H, 0.115 * s], bolt, 0.011, 0.011, 8);
      bOval(steel, bolt, 0.021, 0.021, 0.014);
    }
    if (!isFront) {
      bOval(dark, [x - 0.79, H + 0.074, 0], 0.026, 0.087, 0.072, -0.095);
      bOval(steel, [x - 0.812, H + 0.077, 0], 0.022, 0.077, 0.065, -0.095);
      bOval([enamel, 0xff190b], [x - 0.825, H + 0.078, 0], 0.032, 0.062, 0.051, -0.095);
    }
  }
  addFender(false);
  addFender(true);

  const downTubePts = [[X, Y, 0], [0.092, 0.925, 0], [0.31, 1.174, 0], [0.597, 1.419, 0], [0.896, 1.556, 0]];
  const seatLine = (y) => [X - (y - Y) * 0.27 / 1.04, y, 0];
  const headLine = (y) => [0.902 - (y - 1.499) * 0.27, y, 0];
  const forkPts = [[R, H, 0.105], [1.053, 0.83, 0.105], [0.972, 1.09, 0.102], [0.91, 1.376, 0.095], [0.903, 1.45, 0.071], [0.903, 1.474, 0.015]];
  const chainStayPts = [[-R, H, 0.108], [-0.796, 0.695, 0.105], [-0.425, 0.674, 0.084], [X, Y, 0.061]];
  const seatStayPts = [[-R, H, 0.107], [-0.809, 1.013, 0.105], [-0.537, 1.275, 0.083], [-0.336, 1.465, 0.012]];
  const barPts = [[0.906, 1.922, 0], [0.912, 1.926, 0.183], [0.884, 1.94, 0.278], [0.802, 1.96, 0.365], [0.78, 1.96, 0.585]];

  for (const s of [-1, 1]) {
    for (const x of [-R, R]) {
      bAxle(red, x, H, 0.107 * s, 0.038, 0.062);
      bAxle(dark, x, H, 0.13 * s, 0.017, 0.045);
      bAxle(steel, x, H, 0.146 * s, 0.022, 0.039, 6);
      bAxle(gold, x, H, 0.159 * s, 0.012, 0.021, 12);
    }
    bRail(red, [[-R, H, 0.108 * s], [-0.796, 0.695, 0.105 * s], [-0.425, 0.674, 0.084 * s], [X, Y, 0.061 * s]], 0.026, 16, 12);
    bRail(red, [[-R, H, 0.107 * s], [-0.809, 1.013, 0.105 * s], [-0.537, 1.275, 0.083 * s], [-0.336, 1.465, 0.012 * s]], 0.023, 17, 12);
    bRail(red, [[R, H, 0.105 * s], [1.053, 0.83, 0.105 * s], [0.972, 1.09, 0.102 * s], [0.91, 1.376, 0.095 * s], [0.903, 1.45, 0.071 * s], [0.903, 1.474, 0.015 * s]], 0.035, 23, 14);
    bStrut(gold, [0.954, 1.162, 0.102 * s], [0.948, 1.185, 0.102 * s], 0.0385);
    bStrut(ivory, [0.943, 1.21, 0.102 * s], [0.921, 1.313, 0.101 * s], 0.0385);
  }
  bOval(red, [0.904, 1.474, 0], 0.065, 0.055, 0.11);
  bRail(red, downTubePts, 0.048, 34, 18);
  bStrut(steel, seatLine(1.40), seatLine(1.612), 0.032);
  bStrut(red, seatLine(Y), seatLine(1.474), 0.046);
  bStrut(ivory, seatLine(0.963), seatLine(1.18), 0.0472);
  for (const y of [0.938, 1.187, 1.382]) bStrut(gold, seatLine(y), seatLine(y + 0.016), 0.048);
  bStrut(dark, seatLine(1.458), seatLine(1.488), 0.054);
  bAxle(steel, -0.392, 1.468, 0, 0.085, 0.022, 6);
  const topA = seatLine(1.367);
  const topB = headLine(1.672);
  const topLine = (t) => V(...topA).lerp(V(...topB), t).toArray();
  bStrut(red, topA, topB, 0.0385);
  bStrut(ivory, topLine(0.56), topLine(0.875), 0.0405);
  for (const t of [0.536, 0.554, 0.87, 0.889]) bStrut(gold, topLine(t), topLine(t + 0.009), 0.0415);
  bStrut(red, headLine(1.483), headLine(1.739), 0.058);
  bStrut(ivory, headLine(1.555), headLine(1.671), 0.059);
  for (const y of [1.496, 1.68]) bStrut(gold, headLine(y), headLine(y + 0.017), 0.061);
  for (const y of [1.472, 1.729]) bStrut(steel, headLine(y), headLine(y + 0.024), 0.066);
  bStrut(steel, headLine(1.743), headLine(1.893), 0.033);
  bStrut(dark, headLine(1.758), headLine(1.798), 0.045, 0.045, 6);
  bRail(steel, [headLine(1.877), [0.837, 1.914, 0], [0.903, 1.924, 0]], 0.034);
  bAxle(steel, 0.906, 1.922, 0, 0.095, 0.055);
  bAxle(dark, 0.906, 1.922, 0, 0.056, 0.058);
  bAxle(gold, 0.906, 1.922, 0, 0.027, 0.059);
  for (const s of [-1, 1]) {
    bRail(steel, [[0.906, 1.922, 0], [0.912, 1.926, 0.183 * s], [0.884, 1.94, 0.278 * s], [0.802, 1.96, 0.365 * s], [0.78, 1.96, 0.585 * s]], 0.025, 23, 12);
    bAxle(leather, 0.79, 1.96, 0.47 * s, 0.212, 0.04);
    for (const z of [0.366, 0.572]) bAxle(gold, 0.79, 1.96, z * s, 0.016, 0.042);
    for (const z of [0.382, 0.555]) bAxle(welt, 0.79, 1.96, z * s, 0.009, 0.041);
    bAxle(sole, 0.79, 1.96, 0.58 * s, 0.009, 0.033);
    bAxle(dark, 0.827, 1.949, 0.337 * s, 0.035, 0.036);
    bRail(steel, [[0.839, 1.95, 0.339 * s], [0.895, 1.928, 0.364 * s], [0.884, 1.918, 0.482 * s], [0.872, 1.921, 0.523 * s]], 0.011, 14, 8);
    bOval(steel, [0.872, 1.921, 0.523 * s], 0.016, 0.016, 0.016);
  }
  bRail(cord, [[0.875, 1.932, 0.332], [1.068, 1.898, 0.301], [1.16, 1.681, 0.225], [1.045, 1.477, 0.14], [0.91, 1.47, 0.082]], 0.0085, 34, 7);
  bRail(cord, [[0.872, 1.933, -0.332], [1.047, 1.931, -0.211], [1.093, 1.82, -0.095], [0.832, 1.68, -0.062], [0.663, 1.609, -0.043], [-0.218, 1.378, -0.041], [-0.389, 1.328, -0.073], [-0.56, 1.27, -0.072]], 0.0075, 38, 7);

  for (const s of [-1, 1]) {
    bRail(steel, [[-0.556, 1.545, 0.095 * s], [-0.428, 1.55, 0.056 * s], [-0.342, 1.558, 0.041 * s], [-0.201, 1.622, 0.024 * s]], 0.012);
    const coil = Array.from({ length: 37 }, (_, i) => [-0.551 + 0.043 * cos(i * TAU / 12), 1.545 + 0.073 * i / 36, 0.098 * s + 0.043 * sin(i * TAU / 12)]);
    bRail(dark, coil, 0.009, 48, 6);
    bOval(steel, [-0.55, 1.544, 0.098 * s], 0.054, 0.01, 0.053);
  }
  bAxle(dark, -0.362, 1.558, 0, 0.112, 0.037);
  const saddleProfile = [[-0.681, 0.007, 1.668], [-0.639, 0.14, 1.659], [-0.534, 0.17, 1.646], [-0.423, 0.141, 1.634], [-0.297, 0.077, 1.638], [-0.191, 0.058, 1.645], [-0.135, 0.004, 1.641]];
  function buildSeat(c, dy, thick, width) {
    const curve = new THREE.CatmullRomCurve3(saddleProfile.map((p) => V(...p)));
    const pts = [];
    const ids = [];
    const n = 18;
    curve.getPoints(30).forEach(({ x, y, z }, i) => {
      for (let j = 0; j < n; j++) {
        const f = TAU * j / n;
        pts.push(x, z + dy + thick * sin(f) * Math.min(1, y * 12 + 0.32), width * y * cos(f));
        const p = i * n + j;
        const q = i * n + (j + 1) % n;
        if (i < 30) ids.push(p, p + n, q, q, p + n, q + n);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.setIndex(ids);
    g.computeVertexNormals();
    put(g, c);
  }
  buildSeat(sole, -0.025, 0.031, 0.98);
  buildSeat(welt, -0.012, 0.021, 1.024);
  buildSeat(leather, 0, 0.048, 1);
  for (const s of [-1, 1]) {
    for (const [x, zOff, y] of saddleProfile.slice(1, 4)) {
      bOval(gold, [x, y + 0.005, zOff * s], 0.012, 0.012, 0.01, 0, 10);
    }
  }

  // Headlamp and brass thumb bell
  bStrut(dark, [0.954, 1.603, 0], [1.039, 1.631, 0], 0.019);
  bOval(red, [1.039, 1.64, 0], 0.095, 0.097, 0.097);
  bStrut(steel, [1.072, 1.641, 0], [1.11, 1.641, 0], 0.101, 0.102, 30);
  bStrut(gold, [1.106, 1.641, 0], [1.122, 1.641, 0], 0.098, 0.098, 30);
  bAxle(dark, 0.89, 1.942, 0.264, 0.044, 0.035);
  bStrut(dark, [0.89, 1.955, 0.264], [0.89, 2.001, 0.264], 0.018);
  bStrut(dark, [0.89, 1.991, 0.264], [0.89, 2.011, 0.264], 0.077);
  bAxle(red, X, Y, 0, 0.156, 0.081);
  bAxle(dark, X, Y, 0, 0.323, 0.058);
  bAxle(steel, X, Y, 0, 0.437, 0.039);
  finishBatch(bikeGroup);

  const lensMat = paint(0xffefbc, 0.17, 0, { emissive: 0xffd681, emissiveIntensity: 0.45 });
  const lens = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(1, 22, 14)), lensMat);
  lens.scale.set(0.032, 0.086, 0.086);
  lens.position.set(1.119, 1.641, 0);
  bikeGroup.add(lens);

  const bell = group(bikeGroup, 0.89, 2.009, 0.264);
  bOval(gold, [0, 0.012, 0], 0.077, 0.059, 0.077);
  bStrut(gold, [0, 0, 0], [0, 0.023, 0], 0.081, 0.075, 24);
  bOval(dark, [0, 0.069, 0], 0.013, 0.008, 0.013);
  bRail(dark, [[-0.015, 0, 0], [-0.086, 0, 0.014], [-0.095, 0.033, 0.042]], 0.009, 8, 6);
  bOval(sole, [-0.095, 0.033, 0.042], 0.017, 0.02, 0.023);
  finishBatch(bell);

  // Open 96-link chain solving exact 40/16 tangents
  const distance = Math.hypot(X + R, Y - H);
  const heading = Math.atan2(Y - H, X + R);
  const count = 96;
  const gear = 40 / 16;
  const driveZ = 0.184;
  let lo = 0.16;
  let hi = 0.22;
  for (let i = 0; i < 30; i++) {
    const r = (lo + hi) / 2;
    const d = r - r / gear;
    const a = Math.acos(-d / distance);
    const length = 2 * (sqrt(distance * distance - d * d) + r * a + (PI - a) * r / gear);
    if (length > count * TAU * r / 40) lo = r;
    else hi = r;
  }
  const big = (lo + hi) / 2;
  const small = big / gear;
  const pitch = TAU * big / 40;
  const slope = Math.acos(-(big - small) / distance);
  const upper = heading + slope;
  const lower = heading - slope;
  const tangent = distance * sin(slope);
  const wrapLen = 2 * big * slope;
  const backWrap = 2 * small * (PI - slope);

  function addSprocket(p, r, n, start) {
    const isFrontSp = n === 40;
    const z = driveZ;
    bAxle(dark, 0, 0, z - 0.007, 0.04, r * (isFrontSp ? 0.29 : 0.67));
    for (let i = 0; i < n; i++) {
      const a = start - TAU * (i + 0.5) / n;
      put(new THREE.BoxGeometry(0.019, 0.016, 0.012), steel, [(r - 0.004) * cos(a), (r - 0.004) * sin(a), z], a);
    }
    if (isFrontSp) {
      for (let i = 0; i < 5; i++) {
        const a = TAU * i / 5 + 0.14;
        bStrut(steel, [0.035 * cos(a), 0.035 * sin(a), z], [0.169 * cos(a), 0.169 * sin(a), z], 0.022, 0.012, 8);
        bAxle(gold, 0.131 * cos(a), 0.131 * sin(a), z + 0.014, 0.007, 0.011, 8);
      }
      bHoop(steel, 0, 0, [[r - 0.048, z - 0.005], [r - 0.009, z - 0.008], [r - 0.009, z + 0.009], [r - 0.023, z + 0.016], [r - 0.047, z + 0.012], [r - 0.048, z - 0.005]], 0, TAU, 48);
      bBead(dark, 0, 0, z + 0.015, r - 0.036, 0.004, 48);
    } else {
      bAxle(steel, 0, 0, z, 0.016, r - 0.007);
      bAxle(dark, 0, 0, z + 0.009, 0.011, r - 0.023);
      bAxle(steel, 0, 0, z + 0.017, 0.018, 0.033, 6);
    }
    finishBatch(p);
  }

  const crank = group(bikeGroup, X, Y, 0);
  crank.name = 'CrankSpindle';
  addSprocket(crank, big, 40, upper);
  addSprocket(rearWheel, small, 16, lower + (wrapLen + tangent) / small);

  const pedals = [];
  for (const s of [1, -1]) {
    const z = 0.226 * s;
    bAxle(steel, 0, 0, z, 0.035, 0.048);
    bAxle(dark, 0, 0, z + 0.019 * s, 0.009, 0.03, 6);
    bAxle(gold, 0, 0, z + 0.026 * s, 0.009, 0.014, 6);
    bStrut(steel, [0, 0, z], [0.34 * s, 0, z], 0.028, 0.019, 12);
    bAxle(steel, 0.34 * s, 0, z, 0.043, 0.029);
    bAxle(dark, 0.34 * s, 0, 0.258 * s, 0.082, 0.015);
    finishBatch(crank);
    const p = group(bikeGroup);
    bRounded(rubber, [0, 0, 0], 0.218, 0.068, 0.166, 0.014);
    bRounded(steel, [0, -0.002, 0], 0.224, 0.044, 0.17, 0.011);
    bRounded(dark, [0, -0.002, s * 0.086], 0.185, 0.034, 0.007, 0.003);
    bRounded([enamel, 0xff960d], [0, -0.002, s * 0.091], 0.15, 0.022, 0.008, 0.003);
    for (let j = -2; j <= 2; j++) put(new THREE.BoxGeometry(0.013, 0.008, 0.15), rubber, [j * 0.041, 0.036, 0]);
    pedals.push(finishBatch(p));
  }

  bAxle(dark, 0, 0, 0, 0.029, 0.012, 8);
  for (const s of [-1, 1]) {
    put(new THREE.BoxGeometry(pitch, 0.015, 0.006), dark, [pitch / 2, 0, 0.014 * s]);
    bAxle(steel, 0, 0, 0.018 * s, 0.005, 0.007, 6);
  }
  const linkGeo = trackGeo(mergeGeometries(parts.get(metal), false));
  parts.clear();
  const chainInst = new THREE.InstancedMesh(linkGeo, metal, count);
  chainInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  chainInst.frustumCulled = false;
  bikeGroup.add(chainInst);
  const chainMx = new THREE.Matrix4();

  function moveChain(angle) {
    const phase = ((angle * big) % pitch + pitch) % pitch;
    for (let i = 0; i < count; i++) {
      const d = i * pitch + phase;
      let x;
      let y;
      let a;
      if (d < wrapLen) {
        const t = upper - d / big;
        x = X + big * cos(t);
        y = Y + big * sin(t);
        a = t - PI / 2;
      } else if (d < wrapLen + tangent) {
        a = lower - PI / 2;
        x = X + big * cos(lower) + (d - wrapLen) * cos(a);
        y = Y + big * sin(lower) + (d - wrapLen) * sin(a);
      } else if (d < wrapLen + tangent + backWrap) {
        const t = lower - (d - wrapLen - tangent) / small;
        x = -R + small * cos(t);
        y = H + small * sin(t);
        a = t - PI / 2;
      } else {
        a = upper - PI / 2;
        const left = d - (wrapLen + tangent + backWrap);
        x = -R + small * cos(upper) + left * cos(a);
        y = H + small * sin(upper) + left * sin(a);
      }
      chainMx.makeRotationZ(a).setPosition(x, y, driveZ);
      chainInst.setMatrixAt(i, chainMx);
    }
    chainInst.instanceMatrix.needsUpdate = true;
  }

  // Register crisp structural SVG polylines for the Riviera bicycle frame/fenders/saddle/bell/headlamp
  addSvgPart('frame', bikeGroup, {
    type: 'polylines', order: 0.14, dur: 0.24, width: 2.1, color: '#9ce8ff',
    polylines: [
      sampleCurvePts(downTubePts, 18),
      sampleCurvePts(forkPts, 14),
      sampleCurvePts(chainStayPts, 10),
      sampleCurvePts(seatStayPts, 10),
      [seatLine(Y), seatLine(1.612)],
      [topA, topB],
      [headLine(1.483), headLine(1.893)],
      sampleCurvePts(barPts, 16),
      arcPts(R, H, 0, 0.775, 0.82, 3.59, 26),
      arcPts(-R, H, 0, 0.775, 0.36, 3.47, 28),
      [[-0.68, 1.66, 0], [-0.53, 1.69, 0], [-0.29, 1.68, 0], [-0.14, 1.64, 0], [-0.55, 1.62, 0], [-0.68, 1.66, 0]],
      circlePts(X, Y, driveZ, big, 28, 'xy'),
      circlePts(1.04, 1.64, 0, 0.098, 20, 'xy'),
      [[-R + small * cos(upper), H + small * sin(upper), driveZ], [X + big * cos(upper), Y + big * sin(upper), driveZ]],
      [[-R + small * cos(lower), H + small * sin(lower), driveZ], [X + big * cos(lower), Y + big * sin(lower), driveZ]],
    ],
  });

  // =========================================================================
  // 2. PELICAN BAY CHARACTER (Surface-Net Plush Feather Coat + Multi-Shell Bill)
  // =========================================================================
  const bird = group(root);
  bird.name = 'PelicanBird';
  const head = group(bird, -0.09, 2.84, 0);
  head.name = 'HeadGroup';
  const face = group(head, 0.09, -2.601, 0);

  const soft = paint(0xffffff, 0.82, 0, { vertexColors: true, envMapIntensity: 0.22 });
  const cream = paint(0xfffcef, 0.73, 0, { envMapIntensity: 0.22 });
  const frost = paint(0xe4e6df, 0.72, 0, { envMapIntensity: 0.20 });
  const darkM = paint(0x28384b, 0.65, 0, { envMapIntensity: 0.25 });
  const ink = paint(0x16243b, 0.5, 0, { envMapIntensity: 0.25 });
  const redM = paint(0xe92d27, 0.66, 0, { envMapIntensity: 0.22 });
  const carmine = paint(0xbc181c, 0.66, 0, { envMapIntensity: 0.20 });
  const footGold = paint(0xff922b, 0.51, 0, { envMapIntensity: 0.25 });
  const toeM = paint(0xffaa37, 0.49, 0, { envMapIntensity: 0.25 });
  const orangeM = paint(0xee701d, 0.6, 0, { envMapIntensity: 0.22 });

  // Full cinema-res surface-net meshes for rendering (cached across scenes)
  const torsoMesh = mesh(bird, shared.torsoGeo, soft);
  const headMesh = mesh(face, shared.headGeo, soft);
  // Coarser identical-SDF proxy geometries strictly for crisp, fast 60fps SVG silhouette projection!
  const torsoSilGeo = shared.torsoSilGeo;
  const headSilGeo = shared.headSilGeo;

  addSvgPart('body', torsoMesh, {
    type: 'silhouette', mesh: { geometry: torsoSilGeo, matrixWorld: torsoMesh.matrixWorld },
    order: 0.28, dur: 0.26, width: 2.3, color: '#f2faff',
  });
  addSvgPart('head', headMesh, {
    type: 'silhouette', mesh: { geometry: headSilGeo, matrixWorld: headMesh.matrixWorld },
    order: 0.44, dur: 0.24, width: 2.2, color: '#f4fbff',
  });

  // Small, wind-combed occipital plumes
  for (const [x, y, z, l, h, w, rz, ry] of [
    [-0.117, 3.921, 0, 0.352, 0.119, 0.163, -0.36, 0.04],
    [-0.186, 3.791, 0.129, 0.324, 0.098, 0.117, -0.185, 0.25],
    [-0.188, 3.747, -0.129, 0.31, 0.098, 0.117, -0.1, -0.25],
    [-0.201, 3.642, 0.173, 0.282, 0.078, 0.096, 0.025, 0.26],
  ]) {
    const pm = oval(face, cream, x, y, z, l, h, w, rz);
    pm.rotation.y = ry;
    if (z >= 0 && z < 0.14) {
      addSvgPart('head', pm, {
        type: 'polylines', order: 0.56, dur: 0.14, width: 1.35, color: '#e2f4ff',
        polylines: [arcPts(0, 0, 0, 0.98, 0.4, PI * 1.15, 14)],
      });
    }
  }

  // Distinct multi-shell pouch, lower mandible, tomial seam & hooked upper bill
  const bill = group(face, 0.39, 3.42, 0);
  bill.name = 'BeakGroup';
  const jaw = group(bill, -0.39, -3.42, 0);
  const pouchRows = [
    [0.295, 3.435, 3.45, 0.112], [0.449, 3.19, 3.467, 0.314],
    [0.655, 2.994, 3.428, 0.362], [0.914, 2.896, 3.397, 0.358],
    [1.169, 2.891, 3.375, 0.317], [1.47, 2.959, 3.348, 0.245],
    [1.746, 3.073, 3.318, 0.166], [1.927, 3.177, 3.295, 0.104], [2.018, 3.247, 3.278, 0.025],
  ];
  const yell = paint(0xffffff, 0.46, 0, { vertexColors: true, envMapIntensity: 0.26 });
  const pouchMesh = mesh(jaw, buildForm(pouchRows, (x, y, u, v) =>
    C(0xffad28).lerp(C(0xff7325), smooth((3.18 - y) * 3.1) * 0.98)
      .lerp(C(0xdc461b), 0.54 * smooth((0.78 - x) * 1.9) + 0.57 * smooth((v - 0.38) * 2)), 8, 48), yell);

  const seamRows = [
    [0.345, 3.50, 0.273], [0.50, 3.448, 0.348], [0.68, 3.414, 0.368], [0.95, 3.378, 0.36],
    [1.28, 3.35, 0.302], [1.62, 3.316, 0.217], [1.86, 3.292, 0.142], [1.99, 3.271, 0.085], [2.038, 3.264, 0.016],
  ];
  mesh(jaw, buildForm(seamRows.map(([x, y, w]) => [x, y - 0.066, y + 0.012, w + 0.003]), (x, y, u, v) =>
    C(0xffad2a).lerp(C(0xff7324), 0.38).lerp(C(0x9c341b), smooth((v - 0.3) * 1.8)), 6, 32), yell);
  mesh(face, buildForm(seamRows.map(([x, y, w]) => [x, y - 0.012, y + 0.013, w + 0.012]), null, 6, 40, 0.85), paint(0x8b381c, 0.64));

  const topRows = [
    [0.302, 3.465, 3.53, 0.24], [0.49, 3.429, 3.55, 0.354], [0.68, 3.392, 3.592, 0.377],
    [0.95, 3.36, 3.566, 0.37], [1.28, 3.33, 3.514, 0.308], [1.62, 3.297, 3.45, 0.222],
    [1.86, 3.277, 3.392, 0.15], [1.99, 3.248, 3.357, 0.092], [2.043, 3.177, 3.298, 0.052], [2.058, 3.193, 3.229, 0.013],
  ];
  const topBeakMesh = mesh(face, buildForm(topRows, (x, y, u, v) =>
    C(0xffcb41).lerp(C(0xff9225), smooth((0.29 - v) * 0.95) * 0.96)
      .lerp(C(0xff672a), smooth((x - 1.81) * 4.9)).lerp(C(0xff8d21), smooth((0.83 - x) * 3.3) * 0.78), 8, 52, 0.67), yell);
  for (const s of [1, -1]) {
    tube(face, 0x813219, seamRows.slice(1, -1).map(([x, y, w]) => [x, y + 0.002, s * (w + 0.009)]), 0.011, 36, 8);
  }

  // Exact SVG side-profile bill & pouch contours directly from topRows/seamRows/pouchRows
  addSvgPart('beak', topBeakMesh, {
    type: 'polylines', order: 0.60, dur: 0.20, width: 2.2, color: '#ffd67a',
    polylines: [
      topRows.map(([x, , y1]) => [x, y1, 0]),
      seamRows.map(([x, y, w]) => [x, y, w * 0.92]),
    ],
  });
  addSvgPart('beak', pouchMesh, {
    type: 'polylines', order: 0.66, dur: 0.22, width: 2.15, color: '#ffa94c',
    polylines: [pouchRows.map(([x, y0]) => [x, y0, 0])],
  });

  // Expressive cartoon eyes + twin white catchlights + eyebrow + freckles
  const eyes = [];
  const shineMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  for (const s of [1, -1]) {
    const mirror = group(face);
    mirror.scale.z = s;
    const eye = group(mirror, 0.473, 3.642, 0.408);
    eye.rotation.y = 0.536;
    eye.rotation.x = -0.116;
    eyes.push(eye);
    oval(eye, paint(0xf7c357), 0.021, -0.013, -0.007, 0.152, 0.153, 0.041, -0.1);
    oval(eye, paint(0xffedc8), 0, 0, 0.013, 0.132, 0.146, 0.058);
    oval(eye, paint(0x392827, 0.28), 0.018, 0.001, 0.045, 0.108, 0.123, 0.063);
    oval(eye, paint(0x121b2a, 0.19), 0.026, 0.006, 0.066, 0.092, 0.109, 0.06);
    const s1 = oval(eye, shineMat, 0.003, 0.059, 0.119, 0.027, 0.029, 0.012, 0, smallSphere);
    const s2 = oval(eye, shineMat, 0.071, -0.027, 0.116, 0.011, 0.012, 0.007, 0, smallSphere);
    basicEyeMeshes.push(s1, s2);
    tube(mirror, 0x473430, [[0.327, 3.851, 0.386], [0.41, 3.871, 0.348], [0.497, 3.852, 0.302]], 0.017, 14);
    oval(mirror, paint(0xb66123), 0.98, 3.509, 0.354, 0.069, 0.012, 0.019, -0.127).rotation.y = 0.101;
    for (let i = 0; i < 3; i++) {
      oval(mirror, 0xf4ac77, 0.179 + i * 0.073, 3.438 + 0.016 * sin(i * 2), 0.491 - 0.003 * i, 0.024, 0.013, 0.018, 0.46, smallSphere);
    }
    if (s === 1) {
      addSvgPart('head', eye, {
        type: 'polylines', order: 0.58, dur: 0.14, width: 1.55, color: '#eefcff',
        polylines: [circlePts(0.01, 0, 0.08, 0.145, 22, 'xy'), circlePts(0.024, 0.004, 0.095, 0.095, 18, 'xy')],
      });
      addSvgPart('head', mirror, {
        type: 'polylines', order: 0.60, dur: 0.12, width: 1.6, color: '#d8eeff',
        polylines: [[[0.327, 3.851, 0.386], [0.41, 3.871, 0.348], [0.497, 3.852, 0.302]]],
      });
    }
  }

  // Tapered rectrices tail fan
  const tail = group(bird, -0.97, 2.284, 0);
  for (let i = -2; i <= 2; i++) {
    const f = group(tail);
    f.rotation.y = i * 0.218;
    f.rotation.z = -0.224 + 0.028 * abs(i);
    const tip = oval(f, ink, -0.343, 0.062, 0, 0.593 - 0.028 * abs(i), 0.084, 0.135);
    oval(f, i % 2 === 0 ? cream : frost, -0.226, 0.107, 0, 0.46 - 0.029 * abs(i), 0.097, 0.143);
    if (i === 0 || abs(i) === 2) {
      addSvgPart('body', tip, {
        type: 'polylines', order: 0.36, dur: 0.14, width: 1.25, color: '#bfe6ff',
        polylines: [arcPts(0, 0, 0, 0.98, PI * 0.45, PI * 1.55, 14)],
      });
    }
  }

  // Collar, knot & double striped vermilion scarf ribbons with travelling cloth wave
  const collar = group(bird, -0.083, 2.851, 0);
  oval(collar, carmine, -0.004, -0.042, 0, 0.411, 0.117, 0.39, -0.21);
  const collarTop = oval(collar, redM, -0.002, 0.041, 0, 0.425, 0.143, 0.409, -0.08);
  oval(collar, redM, -0.38, 0.057, 0.13, 0.157, 0.146, 0.158, 0.29);
  addSvgPart('scarf', collarTop, {
    type: 'polylines', order: 0.72, dur: 0.14, width: 1.75, color: '#ff967a',
    polylines: [circlePts(0, 0, 0, 1.0, 24, 'xz')],
  });

  const stripUpdaters = [];
  for (let j = 0; j < 2; j++) {
    const N = 60;
    const n = 12;
    const pos = [];
    const cols = [];
    const idx = [];
    for (let i = 0; i <= N; i++) {
      for (let k = 0; k < n; k++) {
        pos.push(0, 0, 0);
        const b = i * n + k;
        const c = i * n + (k + 1) % n;
        if (i < N) idx.push(b, b + n, c, c, b + n, c + n);
        const stripe = (i >= 49 && i < 52) || (i >= 54 && i < 56);
        const col = C(stripe ? 0xffeacc : j ? 0xd82024 : 0xf9312a);
        cols.push(col.r, col.g, col.b);
      }
    }
    const g = makeSurface(pos, idx, cols);
    trackGeo(g);
    const cloth = new THREE.Mesh(g, paint(0xffffff, 0.8, 0, { vertexColors: true, side: THREE.DoubleSide }));
    cloth.frustumCulled = false;
    collar.add(cloth);
    stripUpdaters.push((t, kph) => {
      const att = clamp(kph / 16, 0.35, 1.3);
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const f = 7 * u - t * 5 + j * 0.78;
        const a = 0.254 * sin(f * 0.74) + j * 0.59;
        const y = 0.05 + u * (j ? -0.055 : 0.18) + (0.064 + 0.055 * u) * sin(f) * min(u * 5, 1) * att - 0.21 * u * u * (1 - att);
        for (let k = 0; k < n; k++) {
          const ang = k / n * TAU;
          const w = (j ? 0.081 : 0.116) * cos(ang) * (1 - 0.28 * u);
          const d = 0.025 * sin(ang) + 0.012 * cos(ang * 2);
          g.attributes.position.setXYZ(
            i * n + k,
            -0.402 - u * (j ? 1.118 : 1.54) - 0.017 * cos(f) + 0.06 * u ** 16 * abs(cos(ang)),
            y + w * cos(a) - d * sin(a),
            0.1 + (j ? -0.25 : 0.099) * u + 0.086 * u * cos(f * 0.94) + w * sin(a) + d * cos(a),
          );
        }
      }
      g.attributes.position.needsUpdate = true;
      g.computeVertexNormals();
    });
    if (j === 0) {
      addSvgPart('scarf', cloth, {
        type: 'scarfTube', geo: g, N, n,
        order: 0.76, dur: 0.20, width: 1.95, color: '#ff8a6e',
      });
    }
  }

  // Sculpted wings & articulated legs/webbed feet
  const wings = [];
  const legs = [];
  const coverRows = [
    [-0.73, -0.024, 0.004, 0.012, 0.086], [-0.58, -0.152, 0.144, 0.106, 0.125], [-0.29, -0.193, 0.246, 0.154, 0.134],
    [-0.018, -0.21, 0.243, 0.17, 0.116], [0.25, -0.178, 0.17, 0.142, 0.076], [0.52, -0.111, 0.089, 0.092, 0.032], [0.69, -0.046, 0.022, 0.036, 0.006],
  ];

  for (const s of [1, -1]) {
    const side = group(root);
    side.scale.z = s;
    const arm = group(side);
    const wing = group(arm);
    const coverMesh = mesh(wing, buildForm(coverRows, (x, y, u, v) => C(0xfffdf2).lerp(C(0xbfc8ce), 0.76 * smooth(-v * 0.91 + 0.12))), soft);
    for (let i = 0; i < 4; i++) {
      const plume = oval(wing, i % 2 ? 0x34465b : darkM, -0.477 + 0.085 * i, -0.053 - 0.059 * i, 0.121 - i * 0.009, 0.448 - 0.039 * i, 0.084, 0.09, 0.268 - i * 0.089);
      plume.rotation.y = 0.12 * i;
      if (s === 1 && i < 3) {
        addSvgPart('wing', plume, {
          type: 'polylines', order: 0.46 + i * 0.02, dur: 0.15, width: 1.35, color: '#7ad2ff',
          polylines: [arcPts(0, 0, 0, 0.98, PI * 0.55, PI * 1.65, 14)],
        });
      }
    }
    for (let i = 0; i < 4; i++) {
      oval(wing, i === 0 ? cream : 0xf0f0e9, -0.393 + 0.124 * i, 0.053 - 0.059 * i, 0.226, 0.267, 0.069, 0.068, 0.39 - i * 0.19);
    }
    for (let i = 0; i < 3; i++) {
      const z = 0.045 + (i - 1) * 0.081;
      mesh(wing, buildForm([
        [0.269, -0.05, 0.082, 0.026, z], [0.541, -0.085, 0.085, 0.069, z], [0.776, -0.084, 0.041, 0.064, z - 0.025],
        [0.893 - i * 0.011, -0.068, 0.05, 0.055, z - 0.045], [0.956 - i * 0.012, -0.083, 0.02, 0.046, z - 0.048], [0.978 - i * 0.011, -0.092, -0.063, 0.022, z - 0.048],
      ], null, 6, 18), i === 1 ? 0xf5f4eb : frost);
    }
    if (s === 1) {
      addSvgPart('wing', coverMesh, {
        type: 'polylines', order: 0.42, dur: 0.20, width: 1.9, color: '#d4f0ff',
        polylines: [
          coverRows.map(([x, , y1, , z]) => [x, y1, z]),
          coverRows.map(([x, y0, , , z]) => [x, y0, z]),
        ],
      });
    }
    wings.push(arm);

    const foot = group(side);
    const thigh = group(side);
    const shin = group(side);
    mesh(foot, buildForm([
      [-0.238, 0.103, 0.119, 0.01], [-0.16, 0.054, 0.202, 0.088], [-0.048, 0.04, 0.154, 0.129],
      [0.095, 0.04, 0.119, 0.156], [0.202, 0.04, 0.088, 0.164], [0.25, 0.049, 0.066, 0.14],
    ], null, 5, 24, 0.79), footGold);
    for (let i = -1; i <= 1; i++) {
      const x = 0.28 - 0.027 * abs(i);
      tube(foot, toeM, [[-0.167, 0.142, i * 0.029], [-0.063, 0.122, i * 0.061], [0.103, 0.091, i * 0.126], [x, 0.057, i * 0.169]], 0.034, 13, 9);
      oval(foot, toeM, x, 0.057, i * 0.169, 0.041, 0.034, 0.035, -0.13, smallSphere);
    }
    oval(foot, footGold, -0.153, 0.157, 0, 0.09, 0.084, 0.088);

    const addBone = (parent, len, r1, r2, m) => {
      const g = new THREE.CylinderGeometry(r1, r2, len, 18);
      g.translate(0, -len / 2, 0);
      mesh(parent, g, m);
    };
    addBone(thigh, 0.693, 0.106, 0.082, orangeM);
    const thighPuff = oval(thigh, cream, 0, -0.175, 0, 0.192, 0.324, 0.177);
    oval(thigh, cream, 0.051, -0.332, 0.069, 0.116, 0.159, 0.094, -0.1);
    addBone(shin, 0.849, 0.078, 0.057, footGold);
    oval(shin, footGold, 0, 0, 0, 0.09, 0.098, 0.087);
    for (let i = 0; i < 3; i++) oval(shin, 0xf38b24, 0, -0.68 - i * 0.04, 0, 0.066, 0.016, 0.066, 0, smallSphere);

    addSvgPart('leg', thigh, {
      type: 'polylines', order: 0.38, dur: 0.14, width: s > 0 ? 1.7 : 1.25, color: s > 0 ? '#ffc478' : 'rgba(255,196,120,0.58)',
      polylines: [[[-0.08, -0.35, 0], [-0.07, -0.69, 0]], [[0.08, -0.35, 0], [0.07, -0.69, 0]]],
    });
    addSvgPart('leg', thighPuff, {
      type: 'polylines', order: 0.36, dur: 0.12, width: s > 0 ? 1.25 : 0.9, color: s > 0 ? '#e6f5ff' : 'rgba(230,245,255,0.42)',
      polylines: [arcPts(0, 0, 0, 0.98, -PI * 0.15, PI * 1.15, 14)],
    });
    addSvgPart('leg', shin, {
      type: 'polylines', order: 0.42, dur: 0.14, width: s > 0 ? 1.65 : 1.2, color: s > 0 ? '#ffb866' : 'rgba(255,184,102,0.55)',
      polylines: [[[-0.072, 0, 0], [-0.052, -0.84, 0]], [[0.072, 0, 0], [0.052, -0.84, 0]]],
    });
    addSvgPart('leg', foot, {
      type: 'polylines', order: 0.46, dur: 0.12, width: s > 0 ? 1.55 : 1.1, color: '#ffd080',
      polylines: [[[-0.22, 0.11, 0], [0.27, 0.05, 0.16], [0.27, 0.05, -0.16], [-0.22, 0.11, 0]]],
    });
    legs.push({ thigh, shin, foot, s });
  }

  // Scratch vectors to avoid per-frame allocations
  const _downY = V(0, -1, 0);
  const _posX = V(1, 0, 0);
  const _hip = V();
  const _ankle = V();
  const _d = V();
  const _fwd = V();
  const _out = V();
  const _knee = V();
  const _armP = V();
  const _reach = V();
  const _quatTmp = new THREE.Quaternion();
  const _eulTmp = new THREE.Euler(0, 0, 0, 'YXZ');

  function update(t, opts = {}) {
    const mode = opts.mode || 'bicycle';
    const isBike = mode === 'bicycle';
    const isSurf = mode === 'surfboard';
    const isStar = mode === 'astral-starboard';
    const isSkiff = mode === 'singularity-skiff';
    const travel = opts.travel ?? t * 3;
    const speed = Math.max(0, opts.speed ?? 1);
    const kph = clamp(speed * 16, 6, 28);
    const wingSpread = clamp(opts.wingSpread ?? (isBike ? 0 : 0.9), 0, 1.2);
    const wingFlap = clamp(opts.wingFlap ?? (isBike ? 0 : 0.2), 0, 1.2);
    const feetOff = clamp(opts.feetOff ?? 0, 0, 1);
    const headlight = opts.headlight ?? 1;
    const lookYaw = opts.lookYaw ?? 0;
    const lookPitch = opts.lookPitch ?? 0;
    const billOpen = clamp(opts.billOpen ?? 0, 0, 1);
    const surfBank = clamp(opts.bank ?? 0, -0.8, 0.8);
    const waveEnergy = clamp(opts.waveEnergy ?? 0.5, 0, 1.5);
    const bendDirOverride = opts.bendDir;
    const surfCrouch = clamp(opts.crouch ?? 0, 0, 1.2);
    const airTuck = clamp(opts.airTuck ?? 0, 0, 1);
    const airGrab = clamp(opts.grab ?? 0, 0, 1);
    const stanceYaw = opts.stanceYaw ?? (isSurf ? 1.02 : 0);
    const surfAir = clamp(opts.airborne ?? 0, 0, 1);

    // Exact Riviera 40/16 crank & wheel kinematics from travel distance
    const wheelAngle = travel / 0.368; // rad
    const angle = 1.07 + wheelAngle / 2.5;
    const tilts = [0.128 * sin(angle + 0.32) - 0.037, -0.128 * sin(angle + 0.32) - 0.037];

    bikeGroup.visible = isBike;
    if (isBike) {
      frontWheel.rotation.z = rearWheel.rotation.z = -wheelAngle;
      crank.rotation.z = -angle;
      const cx = 0.34 * cos(angle);
      const cy = -0.34 * sin(angle);
      pedals[0].position.set(X + cx, Y + cy, 0.32);
      pedals[1].position.set(X - cx, Y - cy, -0.32);
      pedals[0].rotation.z = tilts[0];
      pedals[1].rotation.z = tilts[1];
      moveChain(angle);
      lensMat.emissiveIntensity = 0.12 + clamp(headlight, 0, 2) * 1.15;
    }

    // Bird body pose (authentic skateboard-surf side stance, crouch-compress -> launch-extend -> air-tuck -> stomp-absorb!)
    const surfAbsB = abs(surfBank);
    const surfPump = isSurf ? sin(t * 2.6) * 0.03 * waveEnergy * (1 - surfAir) : 0;
    const crouchDrop = isSurf ? (surfCrouch * 0.54 + airTuck * 0.30) : 0;
    const baseDrop = isSurf
      ? (-0.30 - crouchDrop - surfAbsB * 0.16 - surfPump)
      : isStar ? -0.34 : isSkiff ? -0.22 : !isBike ? -0.14 : 0.0;
    const baseLean = isSkiff
      ? -0.12
      : isSurf
        ? (-0.08 - surfCrouch * 0.24 - airGrab * 0.20 - surfAbsB * 0.12 + sin(t * 2.6) * 0.03 * (1 - surfAir))
        : 0.0;
    const bob = isBike ? -0.015 * cos(2 * angle - 0.32) : isSurf ? 0.014 * sin(t * 3.1) * (0.4 + 0.6 * waveEnergy) * (1 - surfAir) : 0.025 * sin(t * 2.1);
    const lean = (isBike ? -0.018 * sin(2 * angle + 0.55) - 0.0029 * (kph - 16) : baseLean);
    const birdX = isBike ? 0.022 * sin(2 * angle) : isSurf ? (-0.05 + surfCrouch * 0.10 - surfBank * 0.12) : 0.04;
    const birdZ = isBike ? 0.017 * sin(angle - 0.51) : isSurf ? (-surfBank * 0.16 + airGrab * 0.10) : 0;
    bird.position.set(birdX, bob + 0.014 + baseDrop, birdZ);
    bird.rotation.set(
      isBike ? 0.019 * sin(angle) : isSurf ? (surfBank * 0.56 + airGrab * 0.22) : 0,
      isSurf ? (stanceYaw + surfBank * 0.24 - airGrab * 0.18) : isStar ? 0.09 : 0,
      lean
    );
    head.rotation.z = (isBike ? 0.027 * sin(angle * 2 - 0.42) - lean * 0.45 : isSurf ? (-lean * 0.68 - surfAbsB * 0.05 + airTuck * 0.10) : 0) + 0.021 * sin(t * 2.4) + lookPitch;
    // Counter-rotate head toward board nose & landing line (authentic skater look-ahead!)
    head.rotation.y = (isSurf ? (-stanceYaw * 0.52 + surfBank * 0.48) : 0) + 0.053 * sin(t * 1.6) - 0.14 * pow(max(0, cos(t * 0.85 + 0.84)), 12) + lookYaw;
    head.position.x = -0.09 + (isBike ? 0.027 * sin(2 * angle - 0.4) : isSurf ? (0.04 + surfCrouch * 0.04) : 0);
    bill.rotation.z = -0.006 - 0.092 * billOpen;
    tail.rotation.z = 0.045 * sin(2 * angle + 0.2) + 0.06 * wingSpread + (isSurf ? (surfAbsB * 0.12 + surfAir * 0.22) : 0);

    const blink = wrap(t + 0.48, 4.73);
    for (const e of eyes) {
      e.scale.y = 1 - 0.966 * max(exp(-(((blink - 3.1) / 0.067) ** 2)), 0.92 * exp(-(((blink - 3.39) / 0.066) ** 2)));
    }
    for (const fn of stripUpdaters) fn(t, kph);
    bird.updateMatrix();

    // Articulated legs + wings
    for (let i = 0; i < 2; i++) {
      const { thigh, shin, foot, s } = legs[i];
      _hip.set(-0.316, 1.945, 0.344 * s).applyMatrix4(bird.matrix);
      _hip.z *= s;

      let px;
      let py;
      let pz;
      let r;
      if (isBike) {
        const p = angle + i * PI;
        r = tilts[i];
        px = -0.12 + 0.34 * cos(p);
        py = 0.66 - 0.34 * sin(p);
        pz = 0.32;
      } else if (isSurf) {
        // Staggered skateboard/shortboard stance: front foot braced near sweet spot, rear foot locked on tail pad
        // Mid-air tuck lifts knees dynamically closer to board body while keeping feet planted on deck!
        const tuckLift = airTuck * 0.06;
        px = (i === 0 ? 0.62 - airTuck * 0.10 : -0.62 + surfBank * 0.08 + airTuck * 0.08);
        py = (i === 0 ? 0.40 : 0.42) + tuckLift;
        pz = (i === 0 ? 0.19 : 0.15);
        r = (i === 0 ? 0.06 + surfBank * 0.08 - airTuck * 0.12 : -0.05 + surfBank * 0.10 + airTuck * 0.14);
      } else if (isStar) {
        px = (i === 0 ? 0.50 : -0.48);
        py = 0.56;
        pz = 0.14;
        r = 0.02;
      } else if (isSkiff) {
        px = (i === 0 ? 0.34 : -0.44);
        py = 0.70;
        pz = 0.22;
        r = -0.02;
      } else {
        px = (i === 0 ? -0.10 : -0.25);
        py = 0.85;
        pz = 0.22;
        r = -0.40;
      }
      if (feetOff > 0.001) {
        px = mix(px, _hip.x - 0.68, feetOff);
        py = mix(py, _hip.y - 0.30 + 0.04 * sin(t * 2.2 + s), feetOff);
        pz = mix(pz, 0.18, feetOff);
        r = mix(r, -0.78, feetOff);
      }

      foot.position.set(px, py, pz);
      foot.rotation.z = r;
      const ax = px - 0.153 * cos(r) - 0.157 * sin(r);
      const ay = py - 0.153 * sin(r) + 0.157 * cos(r);
      _ankle.set(ax, ay, pz);
      _d.subVectors(_ankle, _hip);
      const rawLen = Math.max(0.05, _d.length());
      const L1 = 0.693;
      const L2 = 0.849;
      const len = clamp(rawLen, Math.abs(L1 - L2) + 0.02, L1 + L2 - 0.02);
      const l = (L1 * L1 + len * len - L2 * L2) / (2 * len);
      const h = sqrt(max(0, L1 * L1 - l * l));
      _fwd.set(-_d.y, _d.x, 0).normalize();
      _out.crossVectors(_d, _fwd).normalize();
      const bendSign = bendDirOverride !== undefined ? bendDirOverride : ((isBike && feetOff < 0.5) ? 1 : -1);
      _d.multiplyScalar(len / rawLen);
      _knee.copy(_hip).addScaledVector(_d, l / len).addScaledVector(_fwd, h * cos(0.187) * bendSign).addScaledVector(_out, h * sin(0.187));
      thigh.position.copy(_hip);
      thigh.quaternion.setFromUnitVectors(_downY, _knee.clone().sub(_hip).normalize());
      shin.position.copy(_knee);
      shin.quaternion.setFromUnitVectors(_downY, _ankle.clone().sub(_knee).normalize());

      // Wings: ALWAYS grip the red Riviera handlebars cleanly when cycling!
      // On surfboard: asymmetric counter-balancing gull-wings (inside wing dips near wave face, outside wing lifts!)
      const arm = wings[i];
      _armP.set(-0.023, 2.374, 0.432 * s).applyMatrix4(bird.matrix);
      _armP.z *= s;
      arm.position.copy(_armP);

      if (isBike) {
        _reach.set(0.79, 1.992, 0.47).sub(_armP);
        arm.scale.set(_reach.length() / 0.889, 1, 1);
        arm.quaternion.setFromUnitVectors(_posX, _reach.normalize());
      } else if (isSurf) {
        const sW = smooth(clamp(wingSpread, 0.5, 1.08));
        const insideDip = surfBank * s * 0.62;
        const flap = wingFlap * sin(t * 4.2 + (s > 0 ? 0 : 0.6)) * (0.18 + 0.14 * waveEnergy) * (1 - airGrab * 0.85) * sW;
        arm.scale.set(mix(1.0, 1.32, sW), mix(1.0, 1.10, sW), mix(1.0, 1.22, sW));
        // Skate-style rail grab: front wing (s > 0) reaches down hard to grab board rail, rear wing whips skyward!
        const isGrabWing = i === 0;
        if (airGrab > 0.005) {
          const baseEx = (-0.24 - insideDip * 0.48) * sW;
          const baseEy = (-1.32 + surfBank * s * 0.24) * sW;
          const baseEz = (0.42 - insideDip * 0.68) * sW + flap;
          const grabEx = isGrabWing ? -0.92 : 0.34;
          const grabEy = isGrabWing ? -0.62 : -1.18;
          const grabEz = isGrabWing ? -1.18 : 1.02;
          _eulTmp.set(
            mix(baseEx, grabEx, airGrab),
            mix(baseEy, grabEy, airGrab),
            mix(baseEz, grabEz, airGrab)
          );
        } else {
          // Asymmetric surf stance wings: crouch leads forward, inside wing grazes wave wall
          const crouchLead = surfCrouch * (isGrabWing ? 0.28 : -0.22);
          _eulTmp.set(
            (-0.22 - insideDip * 0.48 + crouchLead * 0.35) * sW,
            (-1.26 + surfBank * s * 0.24 + crouchLead) * sW,
            (0.40 - insideDip * 0.64 - surfCrouch * 0.10) * sW + flap
          );
        }
        arm.quaternion.setFromEuler(_eulTmp);
      } else {
        const sW = smooth(clamp(wingSpread, 0.45, 1.0));
        const flap = wingFlap * sin(t * 4.4) * 0.30 * sW;
        arm.scale.set(mix(1.0, 1.28, sW), mix(1.0, 1.08, sW), mix(1.0, 1.18, sW));
        // Raise wing UP & OUT laterally (+Z in mirrored space) without dipping down into the board!
        _eulTmp.set(-0.22 * sW, -1.35 * sW, 0.38 * sW + flap);
        arm.quaternion.setFromEuler(_eulTmp);
      }
    }
  }

  function applyBlend(wL, wP, wQ) {
    const cyan = C(0x45d8ff);
    const darkBlue = C(0x162b4e);
    for (const item of trackedStdMats) {
      const m = item.mat;
      // Preserve crisp original Pelican Bay vertex/base colors in PBR mode!
      if (wQ > 0.01 || wL > 0.01) {
        m.color.copy(item.baseColor).lerp(darkBlue, clamp(wL * 0.72 + wQ * 0.38, 0, 0.85));
        m.emissive.copy(item.baseEmissive).lerp(cyan, clamp(wQ * 0.82 + wL * 0.35, 0, 0.9));
        m.emissiveIntensity = item.baseEmissiveIntensity * wP + wL * 0.42 + wQ * 0.46;
      } else {
        m.color.copy(item.baseColor);
        m.emissive.copy(item.baseEmissive);
        m.emissiveIntensity = item.baseEmissiveIntensity;
      }
      const op = clamp(item.baseOpacity * (1 - wQ * 0.22), 0.15, 1.0);
      m.opacity = op;
      m.transparent = item.baseTransparent || op < 0.995;
      m.depthWrite = op > 0.55;
    }
  }

  function setEyesVisible(v) {
    const show = Boolean(v);
    for (const m of basicEyeMeshes) m.visible = show;
  }

  function dispose() {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    geometries.clear();
    materials.clear();
  }

  update(0, { mode: 'bicycle' });

  return {
    root,
    bikeGroup,
    birdGroup: bird,
    frontWheel,
    rearWheel,
    headGroup: head,
    beakGroup: bill,
    svgParts,
    update,
    applyBlend,
    setEyesVisible,
    dispose,
  };
}

// V5 shared procedural 3D cinema numerals (zero external fonts, deterministic, 60fps).
// Builds bevelled ExtrudeGeometry glyphs for digits, punctuation, Latin units, and bold architectural CJK units (亿/万).
// Dual-material faces + brushed metallic sides + crisp glowing edge lines + optional hero slow-mo dust.
// V5 upgrade: GPU-driven deterministic Voronoi 3D shatter/fracture system (burst / implode / drift)
// with zero runtime allocations, conformant Red-Green subdivision, cleaved inner fracture facets,
// glowing hairline cracks, synchronized shard outlines, and angular micro-debris flecks.
import * as THREE from 'three';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Helper: rectangle shape from (x0, y0) to (x1, y1)
function rectShape(x0, y0, x1, y1) {
  const s = new THREE.Shape();
  s.moveTo(x0, y0);
  s.lineTo(x1, y0);
  s.lineTo(x1, y1);
  s.lineTo(x0, y1);
  s.closePath();
  return s;
}

function rectPath(x0, y0, x1, y1) {
  const p = new THREE.Path();
  p.moveTo(x0, y0);
  p.lineTo(x0, y1);
  p.lineTo(x1, y1);
  p.lineTo(x1, y0);
  p.closePath();
  return p;
}

// Helper: rounded bar / stroke polygon along polyline with thickness t
function polyStroke(pts, halfW, closed = false) {
  const shape = new THREE.Shape();
  const n = pts.length;
  const left = [];
  const right = [];
  const norm = (ax, ay, bx, by) => {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    return [-dy / len, dx / len];
  };
  for (let i = 0; i < n; i++) {
    let nx = 0;
    let ny = 0;
    let count = 0;
    if (i > 0 || closed) {
      const prev = pts[(i - 1 + n) % n];
      const [px, py] = norm(prev[0], prev[1], pts[i][0], pts[i][1]);
      nx += px; ny += py; count++;
    }
    if (i < n - 1 || closed) {
      const next = pts[(i + 1) % n];
      const [qx, qy] = norm(pts[i][0], pts[i][1], next[0], next[1]);
      nx += qx; ny += qy; count++;
    }
    if (count === 0) { nx = 0; ny = 1; }
    else {
      const l = Math.hypot(nx, ny) || 1;
      nx /= l; ny /= l;
    }
    // Miter clamp to prevent huge spikes on sharp corners
    let miter = halfW;
    if (i > 0 && i < n - 1) {
      const prev = pts[i - 1];
      const [px, py] = norm(prev[0], prev[1], pts[i][0], pts[i][1]);
      const dot = Math.max(0.45, nx * px + ny * py);
      miter = Math.min(halfW * 1.55, halfW / dot);
    }
    left.push([pts[i][0] + nx * miter, pts[i][1] + ny * miter]);
    right.push([pts[i][0] - nx * miter, pts[i][1] - ny * miter]);
  }
  shape.moveTo(left[0][0], left[0][1]);
  for (let i = 1; i < n; i++) shape.lineTo(left[i][0], left[i][1]);
  for (let i = n - 1; i >= 0; i--) shape.lineTo(right[i][0], right[i][1]);
  shape.closePath();
  return shape;
}

// Helper: rounded outer/inner ring using ellipses (for 0, 8, 6, 9, %)
function superEllipsePts(cx, cy, rx, ry, exp = 2.6, segs = 36) {
  const pts = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const p = 2 / exp;
    pts.push([
      cx + Math.sign(ca) * Math.pow(Math.abs(ca), p) * rx,
      cy + Math.sign(sa) * Math.pow(Math.abs(sa), p) * ry,
    ]);
  }
  return pts;
}

function ptsToShape(pts) {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  return s;
}

function ptsToHole(pts) {
  const p = new THREE.Path();
  p.moveTo(pts[0][0], pts[0][1]);
  for (let i = pts.length - 1; i >= 1; i--) p.lineTo(pts[i][0], pts[i][1]);
  p.closePath();
  return p;
}

// Glyph definitions in normalized height [0, 1], centered vertically at y=0.5.
// Returns { width, shapes: THREE.Shape[] }
function buildGlyphShapes(ch) {
  const T = 0.145; // stroke thickness
  const H = 1.0;

  switch (ch) {
    case '0': {
      const w = 0.64;
      const outer = ptsToShape(superEllipsePts(w / 2, 0.5, w * 0.48, 0.5, 2.7, 40));
      outer.holes.push(ptsToHole(superEllipsePts(w / 2, 0.5, w * 0.48 - T, 0.5 - T * 0.96, 2.5, 32)));
      return { width: w, shapes: [outer] };
    }
    case '1': {
      const w = 0.42;
      const s = new THREE.Shape();
      s.moveTo(0.06, 0.78);
      s.lineTo(0.24, 1.0);
      s.lineTo(0.36, 1.0);
      s.lineTo(0.36, 0.0);
      s.lineTo(0.21, 0.0);
      s.lineTo(0.21, 0.81);
      s.lineTo(0.06, 0.67);
      s.closePath();
      return { width: w, shapes: [s] };
    }
    case '2': {
      const w = 0.62;
      const s = polyStroke([
        [0.06, 0.76], [0.14, 0.90], [0.31, 0.94], [0.47, 0.90], [0.54, 0.76],
        [0.52, 0.60], [0.38, 0.42], [0.12, 0.12], [0.12, 0.075], [0.57, 0.075],
      ], T * 0.49);
      return { width: w, shapes: [s] };
    }
    case '3': {
      const w = 0.62;
      const s1 = polyStroke([
        [0.08, 0.81], [0.22, 0.93], [0.42, 0.93], [0.53, 0.80],
        [0.52, 0.62], [0.38, 0.51], [0.21, 0.51],
      ], T * 0.47);
      const s2 = polyStroke([
        [0.24, 0.51], [0.42, 0.49], [0.54, 0.36], [0.54, 0.19],
        [0.42, 0.075], [0.21, 0.075], [0.06, 0.18],
      ], T * 0.47);
      return { width: w, shapes: [s1, s2] };
    }
    case '4': {
      const w = 0.66;
      const vBar = rectShape(0.41, 0.0, 0.56, 1.0);
      const hBar = rectShape(0.03, 0.25, 0.63, 0.39);
      const diag = polyStroke([[0.09, 0.33], [0.46, 0.93]], T * 0.48);
      return { width: w, shapes: [vBar, hBar, diag] };
    }
    case '5': {
      const w = 0.62;
      const top = rectShape(0.08, 0.855, 0.55, 1.0);
      const left = rectShape(0.08, 0.46, 0.225, 1.0);
      const bowl = polyStroke([
        [0.14, 0.53], [0.34, 0.58], [0.49, 0.50], [0.55, 0.32],
        [0.48, 0.13], [0.30, 0.072], [0.10, 0.15],
      ], T * 0.48);
      return { width: w, shapes: [top, left, bowl] };
    }
    case '6': {
      const w = 0.62;
      const bowl = ptsToShape(superEllipsePts(0.32, 0.31, 0.285, 0.31, 2.5, 32));
      bowl.holes.push(ptsToHole(superEllipsePts(0.32, 0.31, 0.285 - T * 0.92, 0.31 - T * 0.92, 2.4, 26)));
      const spine = polyStroke([[0.095, 0.34], [0.11, 0.65], [0.22, 0.86], [0.42, 0.93], [0.53, 0.86]], T * 0.47);
      return { width: w, shapes: [bowl, spine] };
    }
    case '7': {
      const w = 0.60;
      const top = rectShape(0.04, 0.855, 0.57, 1.0);
      const diag = polyStroke([[0.48, 0.92], [0.20, 0.03]], T * 0.51);
      return { width: w, shapes: [top, diag] };
    }
    case '8': {
      const w = 0.63;
      const top = ptsToShape(superEllipsePts(0.315, 0.74, 0.26, 0.26, 2.5, 30));
      top.holes.push(ptsToHole(superEllipsePts(0.315, 0.74, 0.26 - T * 0.86, 0.26 - T * 0.84, 2.4, 24)));
      const bot = ptsToShape(superEllipsePts(0.315, 0.28, 0.29, 0.28, 2.5, 30));
      bot.holes.push(ptsToHole(superEllipsePts(0.315, 0.28, 0.29 - T * 0.9, 0.28 - T * 0.86, 2.4, 24)));
      return { width: w, shapes: [top, bot] };
    }
    case '9': {
      const w = 0.62;
      const bowl = ptsToShape(superEllipsePts(0.30, 0.69, 0.285, 0.31, 2.5, 32));
      bowl.holes.push(ptsToHole(superEllipsePts(0.30, 0.69, 0.285 - T * 0.92, 0.31 - T * 0.92, 2.4, 26)));
      const spine = polyStroke([[0.525, 0.66], [0.51, 0.35], [0.40, 0.14], [0.20, 0.072], [0.09, 0.14]], T * 0.47);
      return { width: w, shapes: [bowl, spine] };
    }
    case '.': {
      const w = 0.22;
      const s = ptsToShape(superEllipsePts(0.11, 0.09, 0.088, 0.088, 2.4, 18));
      return { width: w, shapes: [s] };
    }
    case ',': {
      const w = 0.22;
      const s = new THREE.Shape();
      s.moveTo(0.05, 0.18);
      s.lineTo(0.19, 0.18);
      s.lineTo(0.19, 0.04);
      s.lineTo(0.09, -0.14);
      s.lineTo(0.02, -0.12);
      s.lineTo(0.09, 0.03);
      s.lineTo(0.05, 0.03);
      s.closePath();
      return { width: w, shapes: [s] };
    }
    case '%': {
      const w = 0.78;
      const slash = polyStroke([[0.11, 0.06], [0.67, 0.94]], T * 0.38);
      const o1 = ptsToShape(superEllipsePts(0.19, 0.77, 0.15, 0.18, 2.2, 22));
      o1.holes.push(ptsToHole(superEllipsePts(0.19, 0.77, 0.07, 0.09, 2.2, 16)));
      const o2 = ptsToShape(superEllipsePts(0.59, 0.23, 0.15, 0.18, 2.2, 22));
      o2.holes.push(ptsToHole(superEllipsePts(0.59, 0.23, 0.07, 0.09, 2.2, 16)));
      return { width: w, shapes: [slash, o1, o2] };
    }
    case 'B': {
      const w = 0.64;
      const stem = rectShape(0.05, 0.0, 0.20, 1.0);
      const topB = ptsToShape([
        [0.14, 1.0], [0.40, 1.0], [0.54, 0.91], [0.57, 0.76], [0.54, 0.61], [0.39, 0.52], [0.14, 0.52],
      ]);
      topB.holes.push(rectPath(0.20, 0.635, 0.41, 0.875));
      const botB = ptsToShape([
        [0.14, 0.55], [0.43, 0.55], [0.58, 0.44], [0.60, 0.27], [0.57, 0.11], [0.42, 0.0], [0.14, 0.0],
      ]);
      botB.holes.push(rectPath(0.20, 0.125, 0.44, 0.425));
      return { width: w, shapes: [stem, topB, botB] };
    }
    case 'M': {
      const w = 0.84;
      const l = rectShape(0.05, 0.0, 0.19, 1.0);
      const r = rectShape(0.65, 0.0, 0.79, 1.0);
      const v1 = polyStroke([[0.12, 0.93], [0.42, 0.26]], T * 0.46);
      const v2 = polyStroke([[0.72, 0.93], [0.42, 0.26]], T * 0.46);
      return { width: w, shapes: [l, r, v1, v2] };
    }
    case 'K': {
      const w = 0.66;
      const l = rectShape(0.05, 0.0, 0.20, 1.0);
      const u = polyStroke([[0.16, 0.46], [0.57, 0.94]], T * 0.47);
      const d = polyStroke([[0.27, 0.54], [0.59, 0.05]], T * 0.48);
      return { width: w, shapes: [l, u, d] };
    }
    case '¥': {
      const w = 0.66;
      const l = polyStroke([[0.09, 0.95], [0.33, 0.46]], T * 0.44);
      const r = polyStroke([[0.57, 0.95], [0.33, 0.46]], T * 0.44);
      const s = rectShape(0.26, 0.0, 0.40, 0.50);
      const b1 = rectShape(0.11, 0.36, 0.55, 0.465);
      const b2 = rectShape(0.11, 0.18, 0.55, 0.285);
      return { width: w, shapes: [l, r, s, b1, b2] };
    }
    case '$': {
      const w = 0.60;
      const s = polyStroke([
        [0.49, 0.79], [0.36, 0.89], [0.19, 0.86], [0.11, 0.72],
        [0.18, 0.57], [0.44, 0.45], [0.51, 0.28], [0.42, 0.14],
        [0.23, 0.11], [0.09, 0.21],
      ], T * 0.45);
      const bar = rectShape(0.265, -0.05, 0.335, 1.05);
      return { width: w, shapes: [s, bar] };
    }
    case '亿': {
      // Architectural CJK '亿' (亻 + 乙)
      const w = 0.92;
      const renTop = polyStroke([[0.27, 0.92], [0.07, 0.45]], 0.056);
      const renVert = rectShape(0.14, 0.03, 0.255, 0.62);
      const yi = polyStroke([
        [0.37, 0.80], [0.76, 0.80], [0.44, 0.20], [0.47, 0.10],
        [0.80, 0.10], [0.85, 0.26],
      ], 0.056);
      return { width: w, shapes: [renTop, renVert, yi] };
    }
    case '万': {
      // Architectural CJK '万'
      const w = 0.92;
      const top = rectShape(0.06, 0.76, 0.86, 0.885);
      const pie = polyStroke([[0.43, 0.80], [0.31, 0.34], [0.10, 0.06]], 0.056);
      const hook = polyStroke([[0.36, 0.54], [0.74, 0.54], [0.68, 0.12], [0.50, 0.08]], 0.056);
      return { width: w, shapes: [top, pie, hook] };
    }
    case ' ':
      return { width: 0.28, shapes: [] };
    default:
      return { width: 0.4 * H, shapes: [] };
  }
}

// Speed-ramp / time-dilation helper for cinema slow-motion shots.
// Returns speed multiplier in [minSpeed, 1] and integrated warped time factor.
export function heroSpeedRamp(u, { dipAt = 0.5, dipWidth = 0.22, minSpeed = 0.14 } = {}) {
  const x = (u - dipAt) / Math.max(0.04, dipWidth);
  const bell = Math.exp(-x * x);
  return 1 - (1 - minSpeed) * bell;
}

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function quantKey(p) {
  return `${Math.round(p[0] * 1e4)},${Math.round(p[1] * 1e4)},${Math.round(p[2] * 1e4)}`;
}

function undirEdgeKey(ka, kb) {
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
}

function dist3(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function mid3(a, b) {
  return [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5];
}

function norm3(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-6 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 1];
}

function faceNormal3(a, b, c) {
  const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2];
  const bx = c[0] - a[0], by = c[1] - a[1], bz = c[2] - a[2];
  const nx = ay * bz - az * by;
  const ny = az * bx - ax * bz;
  const nz = ax * by - ay * bx;
  const area2 = Math.hypot(nx, ny, nz);
  if (area2 < 1e-8) return { n: [0, 0, 1], area: 0 };
  return { n: [nx / area2, ny / area2, nz / area2], area: area2 * 0.5 };
}

function smoothstepJS(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / Math.max(e1 - e0, 1e-6)));
  return t * t * (3 - 2 * t);
}

// Conformant Red-Green midpoint subdivision so long straight bars/caps break into crisp chunks
// without creating T-junctions or false internal crack walls.
function subdivideShapeTriangles(rawTris, maxEdgeLen, maxPasses = 3, maxTris = 2200) {
  let tris = rawTris;
  for (let pass = 0; pass < maxPasses; pass++) {
    if (tris.length >= maxTris) break;
    const splitEdges = new Set();
    for (let i = 0; i < tris.length; i++) {
      const t = tris[i];
      const k0 = quantKey(t.p[0]);
      const k1 = quantKey(t.p[1]);
      const k2 = quantKey(t.p[2]);
      if (dist3(t.p[0], t.p[1]) > maxEdgeLen) splitEdges.add(undirEdgeKey(k0, k1));
      if (dist3(t.p[1], t.p[2]) > maxEdgeLen) splitEdges.add(undirEdgeKey(k1, k2));
      if (dist3(t.p[2], t.p[0]) > maxEdgeLen) splitEdges.add(undirEdgeKey(k2, k0));
    }
    if (splitEdges.size === 0) break;

    const next = [];
    for (let i = 0; i < tris.length; i++) {
      const t = tris[i];
      const p = t.p;
      const n = t.n;
      const k = [quantKey(p[0]), quantKey(p[1]), quantKey(p[2])];
      const s = [
        splitEdges.has(undirEdgeKey(k[0], k[1])),
        splitEdges.has(undirEdgeKey(k[1], k[2])),
        splitEdges.has(undirEdgeKey(k[2], k[0])),
      ];
      const cnt = (s[0] ? 1 : 0) + (s[1] ? 1 : 0) + (s[2] ? 1 : 0);
      if (cnt === 0) {
        next.push(t);
      } else if (cnt === 3) {
        const m0 = mid3(p[0], p[1]), m1 = mid3(p[1], p[2]), m2 = mid3(p[2], p[0]);
        const mn0 = norm3(mid3(n[0], n[1])), mn1 = norm3(mid3(n[1], n[2])), mn2 = norm3(mid3(n[2], n[0]));
        next.push(
          { p: [p[0], m0, m2], n: [n[0], mn0, mn2], matIdx: t.matIdx },
          { p: [m0, p[1], m1], n: [mn0, n[1], mn1], matIdx: t.matIdx },
          { p: [m2, m1, p[2]], n: [mn2, mn1, n[2]], matIdx: t.matIdx },
          { p: [m0, m1, m2], n: [mn0, mn1, mn2], matIdx: t.matIdx },
        );
      } else if (cnt === 2) {
        // Rotate so unsplit edge is (2 -> 0), split edges are (0 -> 1) and (1 -> 2)
        const rot = !s[2] ? 0 : (!s[0] ? 1 : 2);
        const a = p[rot], b = p[(rot + 1) % 3], c = p[(rot + 2) % 3];
        const na = n[rot], nb = n[(rot + 1) % 3], nc = n[(rot + 2) % 3];
        const m0 = mid3(a, b), m1 = mid3(b, c);
        const mn0 = norm3(mid3(na, nb)), mn1 = norm3(mid3(nb, nc));
        next.push(
          { p: [m0, b, m1], n: [mn0, nb, mn1], matIdx: t.matIdx },
          { p: [a, m0, c], n: [na, mn0, nc], matIdx: t.matIdx },
          { p: [m0, m1, c], n: [mn0, mn1, nc], matIdx: t.matIdx },
        );
      } else {
        // Rotate so single split edge is (0 -> 1)
        const rot = s[0] ? 0 : (s[1] ? 1 : 2);
        const a = p[rot], b = p[(rot + 1) % 3], c = p[(rot + 2) % 3];
        const na = n[rot], nb = n[(rot + 1) % 3], nc = n[(rot + 2) % 3];
        const m0 = mid3(a, b);
        const mn0 = norm3(mid3(na, nb));
        next.push(
          { p: [a, m0, c], n: [na, mn0, nc], matIdx: t.matIdx },
          { p: [m0, b, c], n: [mn0, nb, nc], matIdx: t.matIdx },
        );
      }
    }
    tris = next;
  }
  return tris;
}

function extractTrianglesFromGeo(geo) {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  const posAttr = nonIdx.attributes.position;
  const nrmAttr = nonIdx.attributes.normal;
  const vertCount = posAttr.count;
  const groups = nonIdx.groups && nonIdx.groups.length
    ? nonIdx.groups
    : [{ start: 0, count: vertCount, materialIndex: 0 }];

  const matPerVert = new Uint8Array(vertCount);
  for (let i = 0; i < groups.length; i++) {
    const gr = groups[i];
    const end = Math.min(vertCount, gr.start + gr.count);
    const mi = gr.materialIndex === 1 ? 1 : 0;
    for (let v = gr.start; v < end; v++) matPerVert[v] = mi;
  }

  const tris = [];
  for (let v = 0; v + 2 < vertCount; v += 3) {
    const p0 = [posAttr.getX(v), posAttr.getY(v), posAttr.getZ(v)];
    const p1 = [posAttr.getX(v + 1), posAttr.getY(v + 1), posAttr.getZ(v + 1)];
    const p2 = [posAttr.getX(v + 2), posAttr.getY(v + 2), posAttr.getZ(v + 2)];
    const n0 = nrmAttr ? [nrmAttr.getX(v), nrmAttr.getY(v), nrmAttr.getZ(v)] : [0, 0, 1];
    const n1 = nrmAttr ? [nrmAttr.getX(v + 1), nrmAttr.getY(v + 1), nrmAttr.getZ(v + 1)] : [0, 0, 1];
    const n2 = nrmAttr ? [nrmAttr.getX(v + 2), nrmAttr.getY(v + 2), nrmAttr.getZ(v + 2)] : [0, 0, 1];
    tris.push({ p: [p0, p1, p2], n: [n0, n1, n2], matIdx: matPerVert[v] });
  }
  if (nonIdx !== geo) nonIdx.dispose();
  return tris;
}

// Pre-bake deterministic solid 3D Voronoi shard clusters for a single glyph's shapes.
// Stores flat typed arrays per glyph (zero runtime allocations in update()).
function buildGlyphFractureData(ch, geos, sc, baseSeed) {
  if (!geos.length) return null;
  const rng = mulberry32((baseSeed ^ hashString(ch) ^ 0x51a77e1d) >>> 0);
  const isCjk = ch === '亿' || ch === '万';
  const isPunct = ch === '.' || ch === ',';
  const targetTotalShards = isPunct ? 10 : (isCjk ? 32 : 24);
  const maxEdgeLen = 0.235 * sc;

  const shapeRecords = [];
  let totalArea = 0;
  for (let gi = 0; gi < geos.length; gi++) {
    const raw = extractTrianglesFromGeo(geos[gi]);
    const tris = subdivideShapeTriangles(raw, maxEdgeLen, 3, 1800);
    let areaSum = 0;
    const centroids = new Array(tris.length);
    const fNormals = new Array(tris.length);
    const areas = new Float32Array(tris.length);
    for (let ti = 0; ti < tris.length; ti++) {
      const p = tris[ti].p;
      centroids[ti] = [
        (p[0][0] + p[1][0] + p[2][0]) / 3,
        (p[0][1] + p[1][1] + p[2][1]) / 3,
        (p[0][2] + p[1][2] + p[2][2]) / 3,
      ];
      const { n, area } = faceNormal3(p[0], p[1], p[2]);
      fNormals[ti] = n;
      areas[ti] = area;
      areaSum += area;
    }
    shapeRecords.push({ tris, centroids, fNormals, areas, areaSum });
    totalArea += areaSum;
  }

  // Output dynamic arrays (converted to Float32Array once per glyph cache entry)
  const outPos = [];
  const outNrm = [];
  const outCen = [];
  const outAxis = [];
  const outLocalOut = [];
  const outRand = []; // spinSpeed, delaySeed, sizeHint, glowSeed
  const outType = []; // 0=face, 1=side/bevel, 2=cleaved inner crack wall

  const edgePos = [];
  const edgeNrm = [];
  const edgeCen = [];
  const edgeAxis = [];
  const edgeLocalOut = [];
  const edgeRand = [];
  const edgeIsCrack = [];

  const crackMidpoints = [];

  // Glyph overall bounding center (used for per-glyph outward impulse component)
  let gxSum = 0, gySum = 0, gzSum = 0, gArea = 0;
  for (const sr of shapeRecords) {
    for (let i = 0; i < sr.tris.length; i++) {
      const w = Math.max(sr.areas[i], 1e-6);
      gxSum += sr.centroids[i][0] * w;
      gySum += sr.centroids[i][1] * w;
      gzSum += sr.centroids[i][2] * w;
      gArea += w;
    }
  }
  const glyphMid = gArea > 0 ? [gxSum / gArea, gySum / gArea, gzSum / gArea] : [0, 0, 0];

  const pushTriVert = (p, n, c, axis, localOut, rand, type) => {
    outPos.push(p[0], p[1], p[2]);
    outNrm.push(n[0], n[1], n[2]);
    outCen.push(c[0], c[1], c[2]);
    outAxis.push(axis[0], axis[1], axis[2]);
    outLocalOut.push(localOut[0], localOut[1], localOut[2]);
    outRand.push(rand[0], rand[1], rand[2], rand[3]);
    outType.push(type);
  };

  const pushEdgeVert = (p, n, c, axis, localOut, rand, isCrack) => {
    edgePos.push(p[0], p[1], p[2]);
    edgeNrm.push(n[0], n[1], n[2]);
    edgeCen.push(c[0], c[1], c[2]);
    edgeAxis.push(axis[0], axis[1], axis[2]);
    edgeLocalOut.push(localOut[0], localOut[1], localOut[2]);
    edgeRand.push(rand[0], rand[1], rand[2], rand[3]);
    edgeIsCrack.push(isCrack);
  };

  for (let si = 0; si < shapeRecords.length; si++) {
    const sr = shapeRecords[si];
    if (!sr.tris.length) continue;

    // Proportional shard count per disconnected stroke so shards never fuse across air
    const share = totalArea > 1e-6 ? sr.areaSum / totalArea : 1 / shapeRecords.length;
    const desiredK = Math.max(
      sr.tris.length >= 16 ? 3 : 1,
      Math.min(sr.tris.length, Math.round(targetTotalShards * share)),
    );

    // Slight diagonal fracture shear per shape for crystalline lightning-like planes
    const shearAng = (rng() - 0.5) * 0.72;
    const shearCs = Math.cos(shearAng), shearSn = Math.sin(shearAng);
    const project = (pt) => [
      pt[0] * shearCs - pt[1] * shearSn,
      pt[0] * shearSn + pt[1] * shearCs,
      pt[2] * 0.12, // keep front cap, bevel, and back cap fused as thick solid 3D wedges
    ];

    const projC = sr.centroids.map(project);
    const seeds = [];
    const seedWeights = [];
    const firstIdx = Math.floor(rng() * sr.tris.length);
    seeds.push(projC[firstIdx]);
    seedWeights.push(0.76 + rng() * 0.54); // multiplicatively-weighted Voronoi for varied shard sizes

    for (let k = 1; k < desiredK; k++) {
      let bestIdx = Math.floor(rng() * sr.tris.length);
      let bestScore = -1;
      const samples = Math.min(12, sr.tris.length);
      for (let s = 0; s < samples; s++) {
        const cand = Math.floor(rng() * sr.tris.length);
        const cp = projC[cand];
        let minD2 = Infinity;
        for (let j = 0; j < seeds.length; j++) {
          const sp = seeds[j];
          const dx = cp[0] - sp[0], dy = cp[1] - sp[1], dz = cp[2] - sp[2];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < minD2) minD2 = d2;
        }
        const score = minD2 * (0.68 + 0.64 * rng());
        if (score > bestScore) {
          bestScore = score;
          bestIdx = cand;
        }
      }
      seeds.push(projC[bestIdx]);
      seedWeights.push(0.76 + rng() * 0.54);
    }

    // Assign each triangle to nearest weighted Voronoi site
    const rawCid = new Int32Array(sr.tris.length);
    const activeMap = new Map();
    let clusterCount = 0;
    for (let ti = 0; ti < sr.tris.length; ti++) {
      const cp = projC[ti];
      let bestC = 0;
      let bestW = Infinity;
      for (let k = 0; k < seeds.length; k++) {
        const sp = seeds[k];
        const dx = cp[0] - sp[0], dy = cp[1] - sp[1], dz = cp[2] - sp[2];
        const wd = Math.sqrt(dx * dx + dy * dy + dz * dz) * seedWeights[k];
        if (wd < bestW) {
          bestW = wd;
          bestC = k;
        }
      }
      let compact = activeMap.get(bestC);
      if (compact === undefined) {
        compact = clusterCount++;
        activeMap.set(bestC, compact);
      }
      rawCid[ti] = compact;
    }

    // Compute area-weighted 3D centroid and deterministic kinematics per shard cluster
    const cSumX = new Float64Array(clusterCount);
    const cSumY = new Float64Array(clusterCount);
    const cSumZ = new Float64Array(clusterCount);
    const cArea = new Float64Array(clusterCount);
    for (let ti = 0; ti < sr.tris.length; ti++) {
      const cid = rawCid[ti];
      const w = Math.max(sr.areas[ti], 1e-6);
      cSumX[cid] += sr.centroids[ti][0] * w;
      cSumY[cid] += sr.centroids[ti][1] * w;
      cSumZ[cid] += sr.centroids[ti][2] * w;
      cArea[cid] += w;
    }

    const clusters = new Array(clusterCount);
    for (let cid = 0; cid < clusterCount; cid++) {
      const a = Math.max(cArea[cid], 1e-6);
      const cen = [cSumX[cid] / a, cSumY[cid] / a, cSumZ[cid] / a];
      // Random unit rotation axis
      const u1 = rng() * 2 - 1;
      const th = rng() * Math.PI * 2;
      const rr = Math.sqrt(Math.max(0, 1 - u1 * u1));
      const axis = norm3([rr * Math.cos(th), u1, rr * Math.sin(th)]);
      // Local outward vector away from glyph center + scatter
      const gx = cen[0] - glyphMid[0];
      const gy = (cen[1] - glyphMid[1]) * 1.1;
      const gz = (cen[2] - glyphMid[2]) * 0.65;
      const localOut = norm3([
        gx + (rng() - 0.5) * 0.45,
        gy + (rng() - 0.5) * 0.45,
        gz + (rng() - 0.5) * 0.72,
      ]);
      const rand = [
        0.55 + rng() * 1.35, // spinSpeed
        rng(),               // delaySeed
        0.75 + rng() * 0.45, // sizeHint
        rng(),               // glowSeed
      ];
      clusters[cid] = { cen, axis, localOut, rand };
    }

    // Build undirected edge map for crack detection & sharp exterior creases (zero T-junctions!)
    const edgeMap = new Map();
    for (let ti = 0; ti < sr.tris.length; ti++) {
      const t = sr.tris[ti];
      const cid = rawCid[ti];
      const fn = sr.fNormals[ti];
      const ks = [quantKey(t.p[0]), quantKey(t.p[1]), quantKey(t.p[2])];
      for (let e = 0; e < 3; e++) {
        const i0 = e;
        const i1 = (e + 1) % 3;
        const ek = undirEdgeKey(ks[i0], ks[i1]);
        let rec = edgeMap.get(ek);
        if (!rec) {
          rec = { cids: new Set(), refs: [] };
          edgeMap.set(ek, rec);
        }
        rec.cids.add(cid);
        rec.refs.push({ cid, fn, pA: t.p[i0], pB: t.p[i1] });
      }
    }

    // Emit original sculpted shard triangles
    for (let ti = 0; ti < sr.tris.length; ti++) {
      const t = sr.tris[ti];
      const cl = clusters[rawCid[ti]];
      const sType = t.matIdx === 1 ? 1.0 : 0.0;
      for (let v = 0; v < 3; v++) {
        pushTriVert(t.p[v], t.n[v], cl.cen, cl.axis, cl.localOut, cl.rand, sType);
      }
    }

    // Emit cleaved solid 3D inner fracture facets (watertight wedge fan to shard centroid) + glowing crack edges
    const emittedSharp = new Set();
    const emittedCrack = new Set();
    for (const [ek, rec] of edgeMap.entries()) {
      if (rec.cids.size > 1) {
        // Genuine inter-cluster Voronoi fault line!
        for (let ri = 0; ri < rec.refs.length; ri++) {
          const ref = rec.refs[ri];
          const cl = clusters[ref.cid];
          const pA = ref.pA;
          const pB = ref.pB;
          if (dist3(pA, pB) < 1e-5) continue;

          // Single faceted crystal-cleavage triangle closing the cut edge to the shard's 3D centroid
          const c = cl.cen;
          const w1 = faceNormal3(pA, pB, c);
          if (w1.area > 1e-7) {
            const em = mid3(pA, pB);
            const dotOut = w1.n[0] * (em[0] - c[0]) + w1.n[1] * (em[1] - c[1]) + w1.n[2] * (em[2] - c[2]);
            if (dotOut >= 0) {
              pushTriVert(pA, w1.n, c, cl.axis, cl.localOut, cl.rand, 2.0);
              pushTriVert(pB, w1.n, c, cl.axis, cl.localOut, cl.rand, 2.0);
              pushTriVert(c, w1.n, c, cl.axis, cl.localOut, cl.rand, 2.0);
            } else {
              const negN = [-w1.n[0], -w1.n[1], -w1.n[2]];
              pushTriVert(pA, negN, c, cl.axis, cl.localOut, cl.rand, 2.0);
              pushTriVert(c, negN, c, cl.axis, cl.localOut, cl.rand, 2.0);
              pushTriVert(pB, negN, c, cl.axis, cl.localOut, cl.rand, 2.0);
            }
          }

          // Deduplicate crack boundary edge per shard cluster
          const ck = `${ref.cid}|${ek}`;
          if (!emittedCrack.has(ck)) {
            emittedCrack.add(ck);
            pushEdgeVert(pA, ref.fn, c, cl.axis, cl.localOut, cl.rand, 1.0);
            pushEdgeVert(pB, ref.fn, c, cl.axis, cl.localOut, cl.rand, 1.0);
            if (crackMidpoints.length < 48) crackMidpoints.push(mid3(pA, pB));
          }
        }
      } else if (rec.refs.length === 2 && !emittedSharp.has(ek)) {
        // Sharp exterior crease inside the same shard (replaces separate EdgesGeometry!)
        const r0 = rec.refs[0], r1 = rec.refs[1];
        const dot = r0.fn[0] * r1.fn[0] + r0.fn[1] * r1.fn[1] + r0.fn[2] * r1.fn[2];
        if (dot < 0.883) { // ~28 deg crease angle
          emittedSharp.add(ek);
          const cl = clusters[r0.cid];
          const avgN = norm3(mid3(r0.fn, r1.fn));
          pushEdgeVert(r0.pA, avgN, cl.cen, cl.axis, cl.localOut, cl.rand, 0.0);
          pushEdgeVert(r0.pB, avgN, cl.cen, cl.axis, cl.localOut, cl.rand, 0.0);
        }
      }
    }
  }

  return {
    pos: new Float32Array(outPos),
    nrm: new Float32Array(outNrm),
    cen: new Float32Array(outCen),
    axis: new Float32Array(outAxis),
    localOut: new Float32Array(outLocalOut),
    rand: new Float32Array(outRand),
    surfType: new Float32Array(outType),
    vertCount: outType.length,

    edgePos: new Float32Array(edgePos),
    edgeNrm: new Float32Array(edgeNrm),
    edgeCen: new Float32Array(edgeCen),
    edgeAxis: new Float32Array(edgeAxis),
    edgeLocalOut: new Float32Array(edgeLocalOut),
    edgeRand: new Float32Array(edgeRand),
    edgeIsCrack: new Float32Array(edgeIsCrack),
    edgeVertCount: edgeIsCrack.length,

    crackMidpoints,
  };
}

// Shared GLSL vertex kinematics so solid shards and their glowing outlines stay mathematically locked.
// Zero NaN guardrails: pow(max(x, 1e-4), y), safeNorm() everywhere.
const SHATTER_KINEMATICS_GLSL = /* glsl */ `
uniform float uShatter;
uniform float uMode;
uniform float uTime;
uniform float uHoverAmp;
uniform float uReveal;
uniform float uGlyphCount;
uniform vec3 uDir;
uniform vec3 uTarget;

attribute vec3 aCentroid;
attribute vec3 aAxis;
attribute vec3 aVel;
attribute vec4 aRand;     // x: spinSpeed, y: delaySeed, z: sizeHint, w: glowSeed
attribute vec2 aGlyph;    // x: glyphIdx, y: glyphBaseX

vec3 rotateAxisAngle(vec3 v, vec3 axis, float angle) {
  float c = cos(angle);
  float s = sin(angle);
  return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}

vec3 safeNorm(vec3 v, vec3 fallback) {
  float l = length(v);
  return l > 1e-4 ? (v / l) : fallback;
}

struct ShatterState {
  vec3 pos;
  vec3 nrm;
  float fly;
  float crackPhase;
  float shardScale;
  float revealVis;
};

ShatterState evalShatter(vec3 basePos, vec3 baseNrm, float extraNormalOffset) {
  ShatterState st;
  float gIdx = aGlyph.x;
  float gBaseX = aGlyph.y;

  float count = max(1.0, uGlyphCount);
  float revU = count < 1.5
    ? uReveal
    : clamp(uReveal * (count + 1.2) - gIdx * 0.55, 0.0, 1.0);
  float invRev = 1.0 - revU;
  float revEase = 1.0 - invRev * invRev * invRev;
  float hoverY = sin(uTime * 1.4 + gIdx * 0.72) * uHoverAmp * revEase;
  float revY = -0.35 * (1.0 - revEase) + hoverY;
  float revZ = -0.8 * (1.0 - revEase);
  float revRotY = (1.0 - revEase) * 0.35;

  vec3 relGlyphPos = basePos - vec3(gBaseX, 0.0, 0.0);
  vec3 relGlyphCen = aCentroid - vec3(gBaseX, 0.0, 0.0);
  vec3 rotAxisY = vec3(0.0, 1.0, 0.0);
  vec3 p0 = rotateAxisAngle(relGlyphPos, rotAxisY, revRotY) + vec3(gBaseX, revY, revZ);
  vec3 c0 = rotateAxisAngle(relGlyphCen, rotAxisY, revRotY) + vec3(gBaseX, revY, revZ);
  vec3 n0 = rotateAxisAngle(baseNrm, rotAxisY, revRotY);

  // Phase 1 (0.012 .. 0.24): hairline crack awakening, micro tremor & slight gap separation
  float crackPhase = smoothstep(0.012, 0.22, uShatter);
  float tremorEnv = smoothstep(0.008, 0.08, uShatter) * (1.0 - smoothstep(0.18, 0.34, uShatter));
  vec3 tremor = vec3(
    sin(uTime * 51.0 + aRand.w * 43.1 + aCentroid.x * 19.0),
    cos(uTime * 46.0 + aRand.x * 31.7 + aCentroid.y * 23.0),
    sin(uTime * 57.0 + aRand.y * 37.3)
  ) * (0.011 * tremorEnv);

  vec3 outDir = safeNorm(aVel, vec3(0.0, 1.0, 0.0));
  vec3 preSplit = outDir * (0.052 * crackPhase * sqrt(max(crackPhase, 1e-4)));

  // Phase 2 (0.14..0.26 -> 1.0): staggered shard launch/implosion/drift
  float pStart = 0.14 + aRand.y * 0.12;
  float fly = clamp((uShatter - pStart) / max(1.0 - pStart, 0.15), 0.0, 1.0);

  vec3 targetCen = c0;
  float rotAngle = 0.0;
  float shardScale = 1.0;

  if (uMode < 0.5) {
    // burst: fast outward impulse + drag coast + subtle gravity + optional shatterDir
    float oneMinus = max(1.0 - fly, 1e-4);
    float burstCurve = 1.0 - pow(oneMinus, 2.45);
    vec3 flutter = vec3(
      sin(fly * 6.2 + aRand.w * 12.566),
      cos(fly * 5.1 + aRand.x * 9.424),
      sin(fly * 4.7 + aRand.y * 15.707)
    ) * (0.085 * fly);
    vec3 dirPush = uDir * (1.95 * pow(max(fly, 1e-4), 1.3));
    float gravity = -0.66 * fly * fly;
    targetCen = c0 + preSplit + tremor
      + aVel * (2.55 * burstCurve + 0.52 * fly)
      + dirPush + flutter + vec3(0.0, gravity, 0.0);
    rotAngle = aRand.x * (crackPhase * 0.16 + fly * 5.2);
    shardScale = mix(1.0, 0.68, smoothstep(0.72, 1.0, fly));
  } else if (uMode < 1.5) {
    // implode: brief crack recoil -> accelerating vortex-spiral suction into uTarget
    float pull = fly * fly * (1.18 - 0.18 * fly);
    vec3 toC = c0 - uTarget;
    float swirlAngle = fly * fly * (3.9 + aRand.x * 2.1);
    float cs = cos(swirlAngle);
    float sn = sin(swirlAngle);
    vec2 swirledXY = vec2(toC.x * cs - toC.y * sn, toC.x * sn + toC.y * cs) * (1.0 - pull);
    float flare = sin(fly * 3.14159265) * (1.0 - fly) * 0.34;
    vec3 flareDir = safeNorm(vec3(toC.xy, outDir.z * 0.45), outDir);
    vec3 dirArc = uDir * (0.45 * sin(fly * 3.14159265));
    targetCen = uTarget + vec3(swirledXY, toC.z * (1.0 - pull))
      + flareDir * flare + dirArc
      + (preSplit * 1.1 + tremor) * (1.0 - pull);
    rotAngle = aRand.x * (crackPhase * 0.18 + fly * 6.8);
    shardScale = mix(1.0, 0.05, smoothstep(0.42, 1.0, fly));
  } else {
    // drift: weightless slow-motion suspension + buoyant orbital sway
    float driftEase = fly * (1.35 - 0.35 * fly);
    vec3 bob = vec3(
      sin(uTime * 0.85 + aRand.w * 6.28318),
      cos(uTime * 0.72 + aRand.x * 6.28318),
      sin(uTime * 0.61 + aRand.y * 6.28318)
    ) * (0.11 * driftEase);
    targetCen = c0 + preSplit * 0.9 + tremor
      + aVel * (1.28 * driftEase)
      + uDir * (1.15 * fly)
      + bob;
    rotAngle = aRand.x * (crackPhase * 0.12 + fly * 1.95 + uTime * 0.18 * driftEase);
    shardScale = mix(1.0, 0.88, smoothstep(0.84, 1.0, fly));
  }

  vec3 localOff = (p0 - c0) * shardScale + n0 * extraNormalOffset;
  vec3 rAxis = safeNorm(aAxis, vec3(0.0, 0.0, 1.0));
  st.pos = targetCen + rotateAxisAngle(localOff, rAxis, rotAngle);
  st.nrm = safeNorm(rotateAxisAngle(n0, rAxis, rotAngle), n0);
  st.fly = fly;
  st.crackPhase = crackPhase;
  st.shardScale = shardScale;
  st.revealVis = revU > 0.01 ? 1.0 : 0.0;
  return st;
}
`;

const SHARD_VERT = /* glsl */ `
attribute float aSurfaceType;
varying vec3 vNormalW;
varying vec3 vWorldPos;
varying float vSurfaceType;
varying float vFly;
varying float vCrackPhase;
varying float vRevealVis;
varying vec4 vRand;

${SHATTER_KINEMATICS_GLSL}

void main() {
  ShatterState st = evalShatter(position, normal, 0.0);
  vec4 wp = modelMatrix * vec4(st.pos, 1.0);
  vWorldPos = wp.xyz;
  vNormalW = safeNorm(mat3(modelMatrix) * st.nrm, vec3(0.0, 0.0, 1.0));
  vSurfaceType = aSurfaceType;
  vFly = st.fly;
  vCrackPhase = st.crackPhase;
  vRevealVis = st.revealVis;
  vRand = aRand;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const SHARD_FRAG = /* glsl */ `
uniform float uShatter;
uniform float uMode;
uniform float uTime;
uniform float uOpacity;
uniform vec3 uFaceColor;
uniform vec3 uSideColor;
uniform vec3 uEdgeColor;
uniform vec3 uEmissiveColor;
uniform float uBaseEmissive;
uniform vec3 uCrackColor;

varying vec3 vNormalW;
varying vec3 vWorldPos;
varying float vSurfaceType;
varying float vFly;
varying float vCrackPhase;
varying float vRevealVis;
varying vec4 vRand;

vec3 safeNormF(vec3 v, vec3 fb) {
  float l = length(v);
  return l > 1e-4 ? (v / l) : fb;
}

void main() {
  if (vRevealVis < 0.5) discard;
  float implodeFade = uMode > 0.5 && uMode < 1.5 ? (1.0 - smoothstep(0.84, 1.0, vFly)) : 1.0;
  float alpha = uOpacity * implodeFade;
  if (alpha < 0.004) discard;

  vec3 N = safeNormF(gl_FrontFacing ? vNormalW : -vNormalW, vec3(0.0, 0.0, 1.0));
  vec3 V = safeNormF(cameraPosition - vWorldPos, vec3(0.0, 0.0, 1.0));

  // Studio PBR-inspired analytical lighting (safe across all scenes & Metal WebGL)
  vec3 L1 = normalize(vec3(0.42, 0.68, 0.60));
  vec3 L2 = normalize(vec3(-0.62, 0.28, 0.52));
  vec3 L3 = normalize(vec3(0.08, -0.42, -0.88));
  vec3 H1 = safeNormF(L1 + V, N);
  vec3 H2 = safeNormF(L2 + V, N);

  float isSide = smoothstep(0.35, 0.65, vSurfaceType) * (1.0 - smoothstep(1.35, 1.65, vSurfaceType));
  float isCrack = smoothstep(1.35, 1.75, vSurfaceType);

  vec3 albedo = mix(uFaceColor, uSideColor, isSide);
  float metal = mix(0.68, 0.92, isSide);

  float ndl1 = max(dot(N, L1), 0.0);
  float ndl2 = max(dot(N, L2), 0.0);
  float ndl3 = max(dot(N, L3), 0.0);
  float ndv = max(dot(N, V), 0.0);
  float fres = pow(max(1.0 - ndv, 1e-4), 3.0);

  // Studio softbox gradient reflection so metallic shards catch crisp flashes while tumbling
  vec3 R = reflect(-V, N);
  float band = exp(-((R.y - 0.18) * (R.y - 0.18)) * 7.5);
  float rimBand = exp(-((R.y + 0.35) * (R.y + 0.35)) * 10.0);
  vec3 envCol = mix(vec3(0.14, 0.16, 0.22), vec3(0.88, 0.85, 0.82), smoothstep(-0.45, 0.65, R.y))
    + uEdgeColor * (0.34 * band + 0.14 * rimBand);

  float diff = ndl1 * 0.82 + ndl2 * 0.38 + ndl3 * 0.24 + 0.18;
  float spec1 = pow(max(dot(N, H1), 1e-4), mix(46.0, 28.0, isSide));
  float spec2 = pow(max(dot(N, H2), 1e-4), 22.0);
  vec3 f0 = mix(vec3(0.05), albedo, metal);
  vec3 specCol = mix(vec3(1.0), albedo, metal) * (spec1 * 0.92 + spec2 * 0.34);

  vec3 baseCol = albedo * (1.0 - metal * 0.62) * diff
    + envCol * f0 * (0.58 + 0.42 * fres)
    + specCol
    + uEmissiveColor * (uBaseEmissive * mix(1.0, 0.35, isSide));

  // Molten / theme fracture energy pulse peaking right at shatter separation then cooling
  float ignite = smoothstep(0.008, 0.14, uShatter);
  float cool = mix(1.0, 0.36, smoothstep(0.26, 0.96, uShatter));
  float crackPulse = ignite * cool * (0.86 + 0.14 * sin(uTime * 5.2 + vRand.w * 12.566));

  // Subtle molten rim bleed on outer sculpted faces, luminous cleaved interior on crack facets
  baseCol += uCrackColor * (0.26 * fres * crackPulse);
  vec3 innerFacet = albedo * 0.22 + uCrackColor * ((0.56 + 0.48 * fres) * (0.45 + 0.72 * crackPulse));
  vec3 col = mix(baseCol, innerFacet, isCrack);

  // Soft ACES-friendly HDR shoulder to prevent dead-white bloom blowout
  col = col / (vec3(1.0) + max(vec3(0.0), col - vec3(1.02)) * 0.68);
  col = min(col, vec3(1.55));

  gl_FragColor = vec4(col, alpha);
}
`;

const SHARD_EDGE_VERT = /* glsl */ `
attribute float aIsCrackEdge;
varying float vIsCrackEdge;
varying float vFly;
varying float vRevealVis;
varying vec4 vRand;

${SHATTER_KINEMATICS_GLSL}

void main() {
  // Lift glowing hairline cracks slightly over the intact sculpture during early fracture phase
  float lift = aIsCrackEdge * 0.0038 * (1.0 - smoothstep(0.05, 0.14, uShatter));
  ShatterState st = evalShatter(position, normal, lift);
  vIsCrackEdge = aIsCrackEdge;
  vFly = st.fly;
  vRevealVis = st.revealVis;
  vRand = aRand;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(st.pos, 1.0);
}
`;

const SHARD_EDGE_FRAG = /* glsl */ `
uniform float uShatter;
uniform float uMode;
uniform float uTime;
uniform float uOpacity;
uniform float uBaseEdgeOpacity;
uniform vec3 uEdgeColor;
uniform vec3 uCrackColor;

varying float vIsCrackEdge;
varying float vFly;
varying float vRevealVis;
varying vec4 vRand;

void main() {
  if (vRevealVis < 0.5) discard;
  float implodeFade = uMode > 0.5 && uMode < 1.5 ? (1.0 - smoothstep(0.84, 1.0, vFly)) : 1.0;

  float ignite = smoothstep(0.005, 0.06, uShatter);
  float cool = mix(1.0, 0.38, smoothstep(0.26, 0.96, uShatter));
  float pulse = 0.85 + 0.15 * sin(uTime * 6.5 + vRand.w * 15.7);

  // Exterior shard edges fade in right as Track B replaces Track A; fracture seams ignite immediately
  float extGate = smoothstep(0.024, 0.065, uShatter);
  float isCrack = step(0.5, vIsCrackEdge);
  vec3 col = mix(uEdgeColor * 1.05, uCrackColor * (1.12 * (0.68 + 0.52 * cool * pulse)), isCrack);
  col = min(col, vec3(1.45));

  float edgeOp = mix(uBaseEdgeOpacity * extGate, min(0.88, 0.34 + 0.56 * ignite * cool), isCrack);
  float alpha = uOpacity * implodeFade * edgeOp;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

const DEBRIS_VERT = /* glsl */ `
uniform float uShatter;
uniform float uMode;
uniform float uTime;
uniform float uPointSize;
uniform vec3 uDir;
uniform vec3 uTarget;

attribute vec3 aVel;
attribute vec4 aRand; // x: spin, y: delay, z: scale, w: phase

varying float vAngle;
varying float vLife;
varying float vGlow;

vec3 safeNormD(vec3 v, vec3 fb) {
  float l = length(v);
  return l > 1e-4 ? (v / l) : fb;
}

void main() {
  float pStart = 0.05 + aRand.y * 0.22;
  float fly = clamp((uShatter - pStart) / max(1.0 - pStart, 0.15), 0.0, 1.0);
  vec3 p = position;

  if (uMode < 0.5) {
    float oneMinus = max(1.0 - fly, 1e-4);
    float burst = 1.0 - pow(oneMinus, 2.2);
    p += aVel * (3.2 * burst + 0.9 * fly)
      + uDir * (2.35 * pow(max(fly, 1e-4), 1.25))
      + vec3(0.0, -0.82 * fly * fly, 0.0);
  } else if (uMode < 1.5) {
    float pull = fly * fly * (1.15 - 0.15 * fly);
    vec3 toC = p - uTarget;
    float ang = fly * fly * (4.6 + aRand.x * 2.8);
    float cs = cos(ang), sn = sin(ang);
    vec2 sw = vec2(toC.x * cs - toC.y * sn, toC.x * sn + toC.y * cs) * (1.0 - pull);
    float flare = sin(fly * 3.14159265) * (1.0 - fly) * 0.42;
    p = uTarget + vec3(sw, toC.z * (1.0 - pull))
      + safeNormD(vec3(toC.xy, aVel.z * 0.5), vec3(0.0, 1.0, 0.0)) * flare
      + uDir * (0.38 * sin(fly * 3.14159265));
  } else {
    float drift = fly * (1.3 - 0.3 * fly);
    p += aVel * (1.65 * drift) + uDir * (1.25 * fly)
      + vec3(sin(uTime * 0.9 + aRand.w * 6.283), cos(uTime * 0.78 + aRand.x * 6.283), sin(uTime * 0.65 + aRand.y * 6.283)) * (0.16 * drift);
  }

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float dist = max(-mv.z, 0.35);
  float lifeIn = smoothstep(0.0, 0.08, fly);
  float lifeOut = uMode > 0.5 && uMode < 1.5
    ? (1.0 - smoothstep(0.76, 1.0, fly))
    : (1.0 - smoothstep(0.68, 1.0, fly));
  vLife = lifeIn * lifeOut;
  vAngle = aRand.w * 6.28318 + aRand.x * (fly * 8.5 + uTime * 1.1);
  vGlow = 0.65 + 0.35 * sin(uTime * 9.0 + aRand.w * 29.0);
  gl_PointSize = clamp((uPointSize * (0.55 + 0.85 * aRand.z) * (0.6 + 0.4 * vLife)) / dist, 1.0, 32.0);
  gl_Position = projectionMatrix * mv;
}
`;

const DEBRIS_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vAngle;
varying float vLife;
varying float vGlow;

void main() {
  if (vLife < 0.01) discard;
  vec2 uv = gl_PointCoord - 0.5;
  float cs = cos(vAngle), sn = sin(vAngle);
  vec2 rp = vec2(uv.x * cs - uv.y * sn, uv.x * sn + uv.y * cs);
  // Crisp elongated diamond/crystal splinter SDF (never flat square pixels)
  float d = abs(rp.x) * 2.55 + abs(rp.y) * 1.35;
  float mask = 1.0 - smoothstep(0.32, 0.52, d);
  if (mask < 0.02) discard;
  float core = 1.0 - smoothstep(0.0, 0.28, d);
  vec3 col = min(uColor * (0.85 + 0.55 * core) * vGlow, vec3(1.48));
  gl_FragColor = vec4(col, mask * vLife * uOpacity);
}
`;

// Deterministic radial bokeh texture so floating hero dust renders as soft circular lights (not squares).
function createSoftDustTexture() {
  if (typeof document === 'undefined') return null;
  const size = 64;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.28, 'rgba(255,248,228,0.85)');
  g.addColorStop(0.62, 'rgba(255,232,188,0.28)');
  g.addColorStop(1.0, 'rgba(255,220,160,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(cv);
  tex.needsUpdate = true;
  return tex;
}

// Deterministic radial glow disc texture for per-glyph platform landing lamps.
function createLandingLampTexture() {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255,252,236,1.0)');
  g.addColorStop(0.24, 'rgba(255,218,128,0.88)');
  g.addColorStop(0.56, 'rgba(92,216,255,0.34)');
  g.addColorStop(1.0, 'rgba(40,140,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(cv);
  tex.needsUpdate = true;
  return tex;
}

const SHATTER_MODE_MAP = { burst: 0, implode: 1, drift: 2 };
const DEBRIS_POOL = 200;

/**
 * Create a reusable, deterministic 3D sculpted numeral group.
 * @param {string} text - initial string, e.g. '126.8亿' or '88.79%'
 * @param {object} opts
 */
export function createHeroNumeral(text = '0.0亿', opts = {}) {
  const {
    size = 1.0,
    depth = 0.22,
    bevel = 0.022,
    tracking = 0.085,
    faceColor = 0xe9dcc2,
    sideColor = 0xba8238,
    edgeColor = 0xf4c97a,
    emissiveColor = 0xd99b43,
    emissiveIntensity = 0.09,
    edgeOpacity = 0.42,
    withDust = true,
    dustCount = 120,
    seed = 2026,
    envMap = null,
    cjkScale = 0.78,
    perGlyphGlow = false,
    withLandingLamps = false,
    landingY = -1.66,
  } = opts;

  // Clamp emissive to keep sculpted bevels crisp under ACES + UnrealBloom across all chapters.
  const baseFaceEmissive = Math.min(emissiveIntensity * 0.34, 0.12);
  const baseEdgeOpacity = Math.min(edgeOpacity * 0.62, 0.44);

  const group = new THREE.Group();
  group.name = `HeroNumeral_${text}`;
  const glyphWrap = new THREE.Group();
  group.add(glyphWrap);

  const faceMat = new THREE.MeshPhysicalMaterial({
    color: faceColor,
    metalness: 0.66,
    roughness: 0.24,
    clearcoat: 0.85,
    clearcoatRoughness: 0.16,
    emissive: emissiveColor,
    emissiveIntensity: baseFaceEmissive,
    envMap: envMap || null,
    envMapIntensity: 0.52,
    transparent: true,
    opacity: 1,
  });

  const sideMat = new THREE.MeshPhysicalMaterial({
    color: sideColor,
    metalness: 0.94,
    roughness: 0.24,
    clearcoat: 0.55,
    clearcoatRoughness: 0.22,
    emissive: emissiveColor,
    emissiveIntensity: baseFaceEmissive * 0.35,
    envMap: envMap || null,
    envMapIntensity: 0.68,
    transparent: true,
    opacity: 1,
  });

  const edgeMat = new THREE.LineBasicMaterial({
    color: edgeColor,
    transparent: true,
    opacity: baseEdgeOpacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Shared GPU uniforms for V5 shatter layers (zero allocations inside update())
  const sharedShatterUniforms = {
    uShatter: { value: 0 },
    uMode: { value: 0 },
    uTime: { value: 0 },
    uHoverAmp: { value: 0.02 },
    uReveal: { value: 1 },
    uGlyphCount: { value: 1 },
    uDir: { value: new THREE.Vector3(0, 0, 0) },
    uTarget: { value: new THREE.Vector3(0, 0, 0) },
    uOpacity: { value: 1 },
  };

  const shardMat = new THREE.ShaderMaterial({
    uniforms: {
      ...sharedShatterUniforms,
      uFaceColor: { value: faceMat.color.clone() },
      uSideColor: { value: sideMat.color.clone() },
      uEdgeColor: { value: edgeMat.color.clone() },
      uEmissiveColor: { value: faceMat.emissive.clone() },
      uBaseEmissive: { value: baseFaceEmissive },
      uCrackColor: { value: edgeMat.color.clone() },
    },
    vertexShader: SHARD_VERT,
    fragmentShader: SHARD_FRAG,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const shardEdgeMat = new THREE.ShaderMaterial({
    uniforms: {
      ...sharedShatterUniforms,
      uBaseEdgeOpacity: { value: baseEdgeOpacity },
      uEdgeColor: { value: edgeMat.color.clone() },
      uCrackColor: { value: edgeMat.color.clone() },
    },
    vertexShader: SHARD_EDGE_VERT,
    fragmentShader: SHARD_EDGE_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const debrisPosArr = new Float32Array(DEBRIS_POOL * 3);
  const debrisVelArr = new Float32Array(DEBRIS_POOL * 3);
  const debrisRandArr = new Float32Array(DEBRIS_POOL * 4);
  const debrisGeo = new THREE.BufferGeometry();
  debrisGeo.setAttribute('position', new THREE.BufferAttribute(debrisPosArr, 3));
  debrisGeo.setAttribute('aVel', new THREE.BufferAttribute(debrisVelArr, 3));
  debrisGeo.setAttribute('aRand', new THREE.BufferAttribute(debrisRandArr, 4));
  const debrisMat = new THREE.ShaderMaterial({
    uniforms: {
      uShatter: sharedShatterUniforms.uShatter,
      uMode: sharedShatterUniforms.uMode,
      uTime: sharedShatterUniforms.uTime,
      uDir: sharedShatterUniforms.uDir,
      uTarget: sharedShatterUniforms.uTarget,
      uPointSize: { value: 26 * size },
      uColor: { value: edgeMat.color.clone() },
      uOpacity: { value: 0 },
    },
    vertexShader: DEBRIS_VERT,
    fragmentShader: DEBRIS_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const debrisPoints = new THREE.Points(debrisGeo, debrisMat);
  debrisPoints.frustumCulled = false;
  debrisPoints.visible = false;
  glyphWrap.add(debrisPoints);

  let shardMesh = null;
  let shardEdgeMesh = null;
  let shardGeo = null;
  let shardEdgeGeo = null;
  let lastTintKey = undefined;
  let hasShatterData = false;

  let glyphMeshes = [];
  let glyphMaterials = [];
  let landingLamps = [];
  let lampGroup = null;
  let lampTex = null;
  let lampDiskGeo = null;
  let lampRingGeo = null;
  if (withLandingLamps) {
    lampGroup = new THREE.Group();
    group.add(lampGroup);
    lampTex = createLandingLampTexture();
    lampDiskGeo = new THREE.PlaneGeometry(2, 2);
    lampRingGeo = new THREE.RingGeometry(0.72, 1.0, 48);
  }
  let cachedText = null;
  let totalWidth = 1;
  const geoCache = new Map();
  const edgeCache = new Map();

  function getGlyphGeo(ch) {
    if (geoCache.has(ch)) return geoCache.get(ch);
    const def = buildGlyphShapes(ch);
    if (!def.shapes.length) {
      const entry = { width: def.width, geos: [], edges: [], fracture: null };
      geoCache.set(ch, entry);
      return entry;
    }
    const isCjk = ch === '亿' || ch === '万';
    const sc = isCjk ? cjkScale : 1;
    const geos = [];
    const edges = [];
    for (const sh of def.shapes) {
      const g = new THREE.ExtrudeGeometry(sh, {
        depth: depth / Math.max(0.5, sc),
        bevelEnabled: true,
        bevelThickness: bevel / Math.max(0.5, sc),
        bevelSize: bevel * 0.75 / Math.max(0.5, sc),
        bevelSegments: 2,
        curveSegments: 14,
      });
      g.scale(sc, sc, sc);
      g.translate(0, -0.5 * sc + (isCjk ? 0.04 : 0), -depth * 0.5);
      geos.push(g);
      edges.push(new THREE.EdgesGeometry(g, 28));
    }
    const fracture = buildGlyphFractureData(ch, geos, sc, seed);
    const entry = { width: def.width * sc, geos, edges, fracture };
    geoCache.set(ch, entry);
    edgeCache.set(ch, edges);
    return entry;
  }

  function clearMergedShatterMeshes() {
    if (shardMesh) {
      glyphWrap.remove(shardMesh);
      shardMesh = null;
    }
    if (shardEdgeMesh) {
      glyphWrap.remove(shardEdgeMesh);
      shardEdgeMesh = null;
    }
    if (shardGeo) {
      shardGeo.dispose();
      shardGeo = null;
    }
    if (shardEdgeGeo) {
      shardEdgeGeo.dispose();
      shardEdgeGeo = null;
    }
    hasShatterData = false;
  }

  function rebuildMergedShatter(entries, basePositions) {
    clearMergedShatterMeshes();
    let totalVerts = 0;
    let totalEdgeVerts = 0;
    const allCrackPts = [];
    for (let i = 0; i < entries.length; i++) {
      const f = entries[i].fracture;
      if (!f) continue;
      totalVerts += f.vertCount;
      totalEdgeVerts += f.edgeVertCount;
      const ox = basePositions[i];
      for (let m = 0; m < f.crackMidpoints.length; m++) {
        const mp = f.crackMidpoints[m];
        allCrackPts.push([mp[0] + ox, mp[1], mp[2]]);
      }
    }
    if (totalVerts === 0) return;

    const pos = new Float32Array(totalVerts * 3);
    const nrm = new Float32Array(totalVerts * 3);
    const cen = new Float32Array(totalVerts * 3);
    const axis = new Float32Array(totalVerts * 3);
    const vel = new Float32Array(totalVerts * 3);
    const rand = new Float32Array(totalVerts * 4);
    const glyphAttr = new Float32Array(totalVerts * 2);
    const surfType = new Float32Array(totalVerts);

    const ePos = new Float32Array(totalEdgeVerts * 3);
    const eNrm = new Float32Array(totalEdgeVerts * 3);
    const eCen = new Float32Array(totalEdgeVerts * 3);
    const eAxis = new Float32Array(totalEdgeVerts * 3);
    const eVel = new Float32Array(totalEdgeVerts * 3);
    const eRand = new Float32Array(totalEdgeVerts * 4);
    const eGlyphAttr = new Float32Array(totalEdgeVerts * 2);
    const eCrack = new Float32Array(totalEdgeVerts);

    const wordRng = mulberry32((seed + 0x9e3779b9 + hashString(cachedText || '')) >>> 0);
    // Helper mapping shard centroid -> cohesive word-level explosion velocity (cached per centroid)
    const velFromCen = (cx, cy, cz, lox, loy, loz) => {
      const wl = Math.hypot(cx, cy * 1.15, cz * 0.55) || 1;
      const wx = cx / wl, wy = (cy * 1.15) / wl, wz = (cz * 0.55) / wl;
      const bx = wx * 0.56 + lox * 0.44;
      const by = wy * 0.56 + loy * 0.44;
      const bz = wz * 0.56 + loz * 0.44;
      const bl = Math.hypot(bx, by, bz) || 1;
      // Vary speed deterministically based on centroid hash so triangles of one shard move identically
      const h = Math.sin(cx * 37.13 + cy * 73.91 + cz * 19.37) * 43758.5453;
      const frac = h - Math.floor(h);
      const spd = 0.56 + 0.92 * frac;
      return [(bx / bl) * spd, (by / bl) * spd, (bz / bl) * spd];
    };

    let vOff = 0;
    let eOff = 0;
    for (let gi = 0; gi < entries.length; gi++) {
      const f = entries[gi].fracture;
      if (!f) continue;
      const ox = basePositions[gi];

      for (let k = 0; k < f.vertCount; k++) {
        const dst3 = (vOff + k) * 3;
        const dst4 = (vOff + k) * 4;
        const dst2 = (vOff + k) * 2;
        const s3 = k * 3;
        const s4 = k * 4;

        pos[dst3] = f.pos[s3] + ox;
        pos[dst3 + 1] = f.pos[s3 + 1];
        pos[dst3 + 2] = f.pos[s3 + 2];

        nrm[dst3] = f.nrm[s3];
        nrm[dst3 + 1] = f.nrm[s3 + 1];
        nrm[dst3 + 2] = f.nrm[s3 + 2];

        const cx = f.cen[s3] + ox, cy = f.cen[s3 + 1], cz = f.cen[s3 + 2];
        cen[dst3] = cx;
        cen[dst3 + 1] = cy;
        cen[dst3 + 2] = cz;

        axis[dst3] = f.axis[s3];
        axis[dst3 + 1] = f.axis[s3 + 1];
        axis[dst3 + 2] = f.axis[s3 + 2];

        const vv = velFromCen(cx, cy, cz, f.localOut[s3], f.localOut[s3 + 1], f.localOut[s3 + 2]);
        vel[dst3] = vv[0];
        vel[dst3 + 1] = vv[1];
        vel[dst3 + 2] = vv[2];

        rand[dst4] = f.rand[s4];
        rand[dst4 + 1] = f.rand[s4 + 1];
        rand[dst4 + 2] = f.rand[s4 + 2];
        rand[dst4 + 3] = f.rand[s4 + 3];

        glyphAttr[dst2] = gi;
        glyphAttr[dst2 + 1] = ox;
        surfType[vOff + k] = f.surfType[k];
      }
      vOff += f.vertCount;

      for (let k = 0; k < f.edgeVertCount; k++) {
        const dst3 = (eOff + k) * 3;
        const dst4 = (eOff + k) * 4;
        const dst2 = (eOff + k) * 2;
        const s3 = k * 3;
        const s4 = k * 4;

        ePos[dst3] = f.edgePos[s3] + ox;
        ePos[dst3 + 1] = f.edgePos[s3 + 1];
        ePos[dst3 + 2] = f.edgePos[s3 + 2];

        eNrm[dst3] = f.edgeNrm[s3];
        eNrm[dst3 + 1] = f.edgeNrm[s3 + 1];
        eNrm[dst3 + 2] = f.edgeNrm[s3 + 2];

        const cx = f.edgeCen[s3] + ox, cy = f.edgeCen[s3 + 1], cz = f.edgeCen[s3 + 2];
        eCen[dst3] = cx;
        eCen[dst3 + 1] = cy;
        eCen[dst3 + 2] = cz;

        eAxis[dst3] = f.edgeAxis[s3];
        eAxis[dst3 + 1] = f.edgeAxis[s3 + 1];
        eAxis[dst3 + 2] = f.edgeAxis[s3 + 2];

        const vv = velFromCen(cx, cy, cz, f.edgeLocalOut[s3], f.edgeLocalOut[s3 + 1], f.edgeLocalOut[s3 + 2]);
        eVel[dst3] = vv[0];
        eVel[dst3 + 1] = vv[1];
        eVel[dst3 + 2] = vv[2];

        eRand[dst4] = f.edgeRand[s4];
        eRand[dst4 + 1] = f.edgeRand[s4 + 1];
        eRand[dst4 + 2] = f.edgeRand[s4 + 2];
        eRand[dst4 + 3] = f.edgeRand[s4 + 3];

        eGlyphAttr[dst2] = gi;
        eGlyphAttr[dst2 + 1] = ox;
        eCrack[eOff + k] = f.edgeIsCrack[k];
      }
      eOff += f.edgeVertCount;
    }

    shardGeo = new THREE.BufferGeometry();
    shardGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    shardGeo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    shardGeo.setAttribute('aCentroid', new THREE.BufferAttribute(cen, 3));
    shardGeo.setAttribute('aAxis', new THREE.BufferAttribute(axis, 3));
    shardGeo.setAttribute('aVel', new THREE.BufferAttribute(vel, 3));
    shardGeo.setAttribute('aRand', new THREE.BufferAttribute(rand, 4));
    shardGeo.setAttribute('aGlyph', new THREE.BufferAttribute(glyphAttr, 2));
    shardGeo.setAttribute('aSurfaceType', new THREE.BufferAttribute(surfType, 1));

    shardMesh = new THREE.Mesh(shardGeo, shardMat);
    shardMesh.frustumCulled = false;
    shardMesh.visible = false;
    glyphWrap.add(shardMesh);

    if (totalEdgeVerts > 0) {
      shardEdgeGeo = new THREE.BufferGeometry();
      shardEdgeGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3));
      shardEdgeGeo.setAttribute('normal', new THREE.BufferAttribute(eNrm, 3));
      shardEdgeGeo.setAttribute('aCentroid', new THREE.BufferAttribute(eCen, 3));
      shardEdgeGeo.setAttribute('aAxis', new THREE.BufferAttribute(eAxis, 3));
      shardEdgeGeo.setAttribute('aVel', new THREE.BufferAttribute(eVel, 3));
      shardEdgeGeo.setAttribute('aRand', new THREE.BufferAttribute(eRand, 4));
      shardEdgeGeo.setAttribute('aGlyph', new THREE.BufferAttribute(eGlyphAttr, 2));
      shardEdgeGeo.setAttribute('aIsCrackEdge', new THREE.BufferAttribute(eCrack, 1));

      shardEdgeMesh = new THREE.LineSegments(shardEdgeGeo, shardEdgeMat);
      shardEdgeMesh.frustumCulled = false;
      shardEdgeMesh.visible = false;
      glyphWrap.add(shardEdgeMesh);
    }

    // Refill pre-allocated micro-debris pool directly from crack midpoints (zero reallocation!)
    for (let i = 0; i < DEBRIS_POOL; i++) {
      let sx, sy, sz;
      if (allCrackPts.length > 0) {
        const mp = allCrackPts[Math.floor(wordRng() * allCrackPts.length)];
        sx = mp[0] + (wordRng() - 0.5) * 0.08;
        sy = mp[1] + (wordRng() - 0.5) * 0.08;
        sz = mp[2] + (wordRng() - 0.5) * 0.08;
      } else {
        sx = (wordRng() - 0.5) * totalWidth;
        sy = (wordRng() - 0.5) * 0.9;
        sz = (wordRng() - 0.5) * depth;
      }
      debrisPosArr[i * 3] = sx;
      debrisPosArr[i * 3 + 1] = sy;
      debrisPosArr[i * 3 + 2] = sz;

      const wl = Math.hypot(sx, sy * 1.15, sz * 0.55) || 1;
      const spd = 0.45 + wordRng() * 1.35;
      const rx = sx / wl + (wordRng() - 0.5) * 0.85;
      const ry = (sy * 1.15) / wl + (wordRng() - 0.5) * 0.85;
      const rz = (sz * 0.55) / wl + (wordRng() - 0.5) * 1.05;
      const rl = Math.hypot(rx, ry, rz) || 1;
      debrisVelArr[i * 3] = (rx / rl) * spd;
      debrisVelArr[i * 3 + 1] = (ry / rl) * spd;
      debrisVelArr[i * 3 + 2] = (rz / rl) * spd;

      debrisRandArr[i * 4] = 0.6 + wordRng() * 1.6;
      debrisRandArr[i * 4 + 1] = wordRng();
      debrisRandArr[i * 4 + 2] = wordRng();
      debrisRandArr[i * 4 + 3] = wordRng();
    }
    debrisGeo.attributes.position.needsUpdate = true;
    debrisGeo.attributes.aVel.needsUpdate = true;
    debrisGeo.attributes.aRand.needsUpdate = true;
    hasShatterData = true;
  }

  function clearPerGlyphResources() {
    for (let i = 0; i < glyphMaterials.length; i++) {
      const gm = glyphMaterials[i];
      gm.face?.dispose?.();
      gm.side?.dispose?.();
      gm.edge?.dispose?.();
    }
    glyphMaterials = [];
    if (lampGroup) {
      for (let i = 0; i < landingLamps.length; i++) {
        const l = landingLamps[i];
        lampGroup.remove(l.holder);
        l.diskMat?.dispose?.();
        l.ringMat?.dispose?.();
      }
    }
    landingLamps = [];
  }

  function setText(nextText) {
    const str = String(nextText ?? '');
    if (str === cachedText) return;
    cachedText = str;
    for (let i = 0; i < glyphMeshes.length; i++) {
      glyphWrap.remove(glyphMeshes[i]);
    }
    glyphMeshes = [];
    clearPerGlyphResources();

    const entries = Array.from(str).map((ch) => ({ ch, ...getGlyphGeo(ch) }));
    const rawW = entries.reduce((acc, e, i) => acc + e.width + (i > 0 ? tracking : 0), 0);
    totalWidth = Math.max(0.1, rawW);

    let cursorX = -totalWidth * 0.5;
    const basePositions = [];
    entries.forEach((entry, idx) => {
      const isCjk = entry.ch === '亿' || entry.ch === '万';
      const gScale = isCjk ? cjkScale : 1;
      const gFaceMat = perGlyphGlow ? faceMat.clone() : faceMat;
      const gSideMat = perGlyphGlow ? sideMat.clone() : sideMat;
      const gEdgeMat = perGlyphGlow ? edgeMat.clone() : edgeMat;
      if (perGlyphGlow) glyphMaterials.push({ face: gFaceMat, side: gSideMat, edge: gEdgeMat });

      const chGroup = new THREE.Group();
      chGroup.position.x = cursorX;
      chGroup.userData.baseX = cursorX;
      chGroup.userData.index = idx;
      chGroup.userData.centerOffsetX = entry.width * 0.5;
      chGroup.userData.glyphScale = gScale;
      chGroup.userData.faceMat = gFaceMat;
      chGroup.userData.sideMat = gSideMat;
      chGroup.userData.edgeMat = gEdgeMat;

      for (let j = 0; j < entry.geos.length; j++) {
        const mesh = new THREE.Mesh(entry.geos[j], [gFaceMat, gSideMat]);
        chGroup.add(mesh);
        const line = new THREE.LineSegments(entry.edges[j], gEdgeMat);
        chGroup.add(line);
      }
      glyphWrap.add(chGroup);
      glyphMeshes.push(chGroup);
      basePositions.push(cursorX);

      if (withLandingLamps && lampGroup && lampDiskGeo && lampRingGeo) {
        const holder = new THREE.Group();
        const wx = (cursorX + entry.width * 0.5) * size;
        holder.position.set(wx, landingY, 0);
        const baseR = Math.max(0.46, entry.width * 0.62) * size;

        const diskMat = new THREE.MeshBasicMaterial({
          map: lampTex,
          color: 0xffd27a,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const disk = new THREE.Mesh(lampDiskGeo, diskMat);
        disk.rotation.x = -Math.PI / 2;
        disk.scale.setScalar(baseR);
        holder.add(disk);

        const ringMat = new THREE.MeshBasicMaterial({
          color: idx % 2 === 0 ? 0xffd888 : 0x72e6ff,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const ring = new THREE.Mesh(lampRingGeo, ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.008;
        ring.scale.setScalar(baseR * 0.4);
        holder.add(ring);

        lampGroup.add(holder);
        landingLamps.push({ holder, disk, ring, diskMat, ringMat, baseX: wx, baseR });
      }

      cursorX += entry.width + tracking;
    });
    glyphWrap.scale.setScalar(size);
    rebuildMergedShatter(entries, basePositions);
  }

  // Optional deterministic drifting golden dust orbiting the numeral (great for slow-mo hero shots!)
  let dust = null;
  let dustSeeds = null;
  let dustPos = null;
  let dustMat = null;
  let dustTex = null;
  if (withDust && dustCount > 0) {
    const rng = mulberry32(seed);
    dustPos = new Float32Array(dustCount * 3);
    dustSeeds = new Float32Array(dustCount * 4);
    for (let i = 0; i < dustCount; i++) {
      dustSeeds[i * 4] = rng();
      dustSeeds[i * 4 + 1] = rng();
      dustSeeds[i * 4 + 2] = rng();
      dustSeeds[i * 4 + 3] = rng();
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    dustTex = createSoftDustTexture();
    dustMat = new THREE.PointsMaterial({
      color: edgeColor,
      map: dustTex,
      size: 0.11 * size,
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    dust = new THREE.Points(dg, dustMat);
    dust.frustumCulled = false;
    group.add(dust);
  }

  setText(text);

  function update(t, options = {}) {
    const opacity = options.opacity ?? 1;
    const reveal = options.reveal ?? 1; // 0..1 staggered glyph entrance
    const slowTime = options.slowTime ?? t;
    const hoverAmp = options.hoverAmp ?? 0.02;
    const sweepPos = options.sweep ?? ((t * 0.45) % 1); // shimmer sweep

    const shatterRaw = options.shatter ?? 0;
    const shatter = Math.max(0, Math.min(1, shatterRaw));
    const shatterMode = options.shatterMode ?? 'burst';
    const modeIdx = SHATTER_MODE_MAP[shatterMode] ?? 0;
    const shatterDir = options.shatterDir;
    const shatterTarget = options.shatterTarget;
    const shatterTint = options.shatterTint;

    const op = Math.max(0, Math.min(1, opacity));
    const useShatter = hasShatterData && shatter > 0.001;

    // Dual-track handoff: Track A stays 100% intact for shatter === 0 and smoothly yields over 0.035..0.08
    const intactFactor = useShatter ? (1 - smoothstepJS(0.035, 0.08, shatter)) : 1;
    const intactOp = op * intactFactor;

    faceMat.opacity = intactOp;
    sideMat.opacity = intactOp;
    edgeMat.opacity = intactOp * baseEdgeOpacity;
    faceMat.emissiveIntensity = baseFaceEmissive * (0.9 + 0.18 * Math.sin(slowTime * 2.2));
    sideMat.emissiveIntensity = baseFaceEmissive * 0.34 * (0.85 + 0.25 * Math.sin(slowTime * 2.2 + sweepPos * 6.283));
    // Fade depthWrite cleanly when semi-transparent to avoid grey shells during fade-out
    faceMat.depthWrite = intactOp > 0.85;
    sideMat.depthWrite = intactOp > 0.85;

    const sequentialJump = !!options.sequentialJump;
    const jumpTime = options.jumpTime ?? t;
    const jumpStart = options.jumpStart ?? 3.25;
    const jumpStagger = options.jumpStagger ?? 0.36;
    const jumpDuration = options.jumpDuration ?? 0.78;
    const jumpHeightWorld = options.jumpHeight ?? 2.1;
    const jumpPeakScale = options.jumpPeakScale ?? 1.48;
    const jumpRestScale = options.jumpRestScale ?? 0.78;

    const count = Math.max(1, glyphMeshes.length);
    const tremorA = useShatter
      ? smoothstepJS(0.008, 0.075, shatter) * (1 - smoothstepJS(0.08, 0.12, shatter)) * 0.011
      : 0;

    for (let i = 0; i < glyphMeshes.length; i++) {
      const g = glyphMeshes[i];
      const u = count === 1 ? reveal : Math.max(0, Math.min(1, (reveal * (count + 1.2) - i * 0.55)));
      const ease = 1 - Math.pow(1 - u, 3);
      const halfW = g.userData.centerOffsetX ?? 0;
      const gScale = g.userData.glyphScale ?? 1;

      let posX = g.userData.baseX + (tremorA > 0 ? Math.sin(slowTime * 53.0 + i * 17.3) * tremorA : 0);
      let posY = -0.35 * (1 - ease)
        + Math.sin(slowTime * 1.4 + i * 0.72) * hoverAmp * ease
        + (tremorA > 0 ? Math.cos(slowTime * 47.0 + i * 29.1) * tremorA : 0);
      let posZ = -0.8 * (1 - ease);
      let rotY = (1 - ease) * 0.35;
      let rotZ = 0;
      let scX = 1;
      let scY = 1;
      let scZ = 1;

      let gEmissive = baseFaceEmissive * (0.9 + 0.18 * Math.sin(slowTime * 2.2));
      let gEdgeOp = intactOp * baseEdgeOpacity;
      let gFaceOp = intactOp;
      const lamp = landingLamps[i] || null;

      if (sequentialJump) {
        const gStart = jumpStart + i * jumpStagger;
        const gEnd = gStart + jumpDuration;
        const ju = (jumpTime - gStart) / Math.max(0.01, jumpDuration);

        if (ju < 0) {
          // Anticipation crouch just before launching; gently resting before that
          const pre = smoothstepJS(-0.22, 0.0, ju);
          const crouch = Math.sin(pre * Math.PI);
          scX = jumpRestScale + crouch * 0.08;
          scY = jumpRestScale - crouch * 0.10;
          scZ = jumpRestScale;
          const idleGlow = 0.72 + 0.18 * Math.sin(jumpTime * 2.4 + i * 0.8);
          gEmissive = baseFaceEmissive * idleGlow + crouch * 0.25;
          gEdgeOp = intactOp * baseEdgeOpacity * (0.65 + 0.35 * pre);
          posY += (1 - scY) * (-0.5 * gScale);
          if (lamp) {
            lamp.diskMat.opacity = intactOp * (0.12 + 0.18 * pre);
            lamp.disk.scale.setScalar(lamp.baseR * (0.72 + 0.25 * pre));
            lamp.ringMat.opacity = 0;
          }
        } else if (ju <= 1) {
          // Joyful parabolic leap upward, scaling up brightly toward apex!
          const arc = Math.pow(Math.max(0, 4 * ju * (1 - ju)), 0.90);
          const swell = Math.sin(ju * Math.PI);
          const sc = jumpRestScale + (jumpPeakScale - jumpRestScale) * swell;
          // Smoothly approach 1.0 right at landing (ju -> 1)
          const endBlend = smoothstepJS(0.75, 1.0, ju);
          const scBase = sc * (1 - endBlend) + 1.0 * endBlend;
          scX = scBase * (1 - 0.05 * arc);
          scY = scBase * (1 + 0.08 * arc);
          scZ = scBase;
          posY = (jumpHeightWorld / Math.max(size, 1e-4)) * arc + (1 - scY) * (-0.5 * gScale) * (1 - arc);
          rotZ = Math.sin(ju * Math.PI * 2) * 0.075 * (i % 2 === 0 ? 1 : -1);
          rotY = (1 - ease) * 0.35 + Math.sin(ju * Math.PI) * 0.16 * (i % 2 === 0 ? -1 : 1);
          gEmissive = baseFaceEmissive + 1.15 * Math.pow(swell, 0.72);
          gEdgeOp = intactOp * Math.min(1.0, baseEdgeOpacity + 0.56 * swell);
          if (lamp) {
            // Pedestal lamp charges underneath while the digit is soaring overhead
            lamp.diskMat.opacity = intactOp * (0.30 + 0.42 * swell);
            lamp.disk.scale.setScalar(lamp.baseR * (0.85 + 0.45 * swell));
            lamp.ringMat.opacity = 0;
          }
        } else {
          // Impact touchdown with squash-and-stretch, persistent glowing lamp & expanding shock ring!
          const age = jumpTime - gEnd;
          const decay = Math.exp(-age * 7.2);
          const squash = Math.cos(age * 20.0) * decay;
          const microHop = age < 0.55 ? Math.abs(Math.sin(age * 14.0)) * Math.exp(-age * 8.5) * 0.065 : 0;
          scY = Math.max(0.78, 1 - 0.17 * squash);
          scX = 1 + 0.19 * squash;
          scZ = 1 + 0.08 * squash;
          posY = microHop + (1 - scY) * (-0.5 * gScale) + Math.sin(slowTime * 1.4 + i * 0.72) * hoverAmp * 0.45 * smoothstepJS(0.35, 1.1, age);
          const impactFlash = Math.exp(-age * 4.2);
          const steadyGlow = 1.35 + 0.28 * Math.sin(jumpTime * 2.6 + i * 0.85);
          gEmissive = baseFaceEmissive * steadyGlow + 1.25 * impactFlash;
          gEdgeOp = intactOp * Math.min(1.0, baseEdgeOpacity * 1.25 + 0.50 * impactFlash);
          if (lamp) {
            const lampSteady = 0.46 + 0.10 * Math.sin(jumpTime * 2.5 + i * 0.9);
            lamp.diskMat.opacity = intactOp * (lampSteady + 0.50 * impactFlash);
            lamp.disk.scale.setScalar(lamp.baseR * (1.12 + 0.42 * impactFlash));
            if (age < 0.92) {
              const rp = age / 0.92;
              const re = 1 - Math.pow(1 - rp, 2.3);
              lamp.ringMat.opacity = intactOp * Math.pow(Math.max(0, 1 - rp), 1.4) * 0.92;
              lamp.ring.scale.setScalar(lamp.baseR * (0.42 + 1.85 * re));
            } else {
              lamp.ringMat.opacity = 0;
            }
          }
        }
        // Keep optical center locked horizontally as each digit swells/squashes
        posX = g.userData.baseX + halfW * (1 - scX);
      } else if (lamp) {
        lamp.diskMat.opacity = 0;
        lamp.ringMat.opacity = 0;
      }

      g.position.set(posX, posY, posZ);
      g.rotation.set(0, rotY, rotZ);
      g.scale.set(scX, scY, scZ);
      g.visible = intactOp > 0.004 && u > 0.01 && opacity > 0.01;

      if (perGlyphGlow && g.userData.faceMat) {
        g.userData.faceMat.opacity = gFaceOp;
        g.userData.faceMat.depthWrite = gFaceOp > 0.85;
        g.userData.faceMat.emissiveIntensity = gEmissive;
        g.userData.sideMat.opacity = gFaceOp;
        g.userData.sideMat.depthWrite = gFaceOp > 0.85;
        g.userData.sideMat.emissiveIntensity = gEmissive * 0.42;
        g.userData.edgeMat.opacity = gEdgeOp;
      }
    }

    // Track B: pre-baked GPU Voronoi solid shards + synchronized edges + diamond micro-debris
    if (useShatter) {
      const invSize = 1 / Math.max(size, 1e-4);
      sharedShatterUniforms.uShatter.value = shatter;
      sharedShatterUniforms.uMode.value = modeIdx;
      sharedShatterUniforms.uTime.value = slowTime;
      sharedShatterUniforms.uHoverAmp.value = hoverAmp;
      sharedShatterUniforms.uReveal.value = reveal;
      sharedShatterUniforms.uGlyphCount.value = count;
      sharedShatterUniforms.uOpacity.value = op * smoothstepJS(0.015, 0.055, shatter);

      if (shatterDir && shatterDir.length >= 3) {
        sharedShatterUniforms.uDir.value.set(shatterDir[0] * invSize, shatterDir[1] * invSize, shatterDir[2] * invSize);
      } else {
        sharedShatterUniforms.uDir.value.set(0, 0, 0);
      }

      if (shatterTarget && shatterTarget.length >= 3) {
        sharedShatterUniforms.uTarget.value.set(
          shatterTarget[0] * invSize,
          shatterTarget[1] * invSize,
          shatterTarget[2] * invSize,
        );
      } else {
        sharedShatterUniforms.uTarget.value.set(0, 0, 0);
      }

      // Sync material palette & optional shatterTint with zero allocations
      shardMat.uniforms.uFaceColor.value.copy(faceMat.color);
      shardMat.uniforms.uSideColor.value.copy(sideMat.color);
      shardMat.uniforms.uEdgeColor.value.copy(edgeMat.color);
      shardMat.uniforms.uEmissiveColor.value.copy(faceMat.emissive);
      shardMat.uniforms.uBaseEmissive.value = faceMat.emissiveIntensity;
      shardEdgeMat.uniforms.uEdgeColor.value.copy(edgeMat.color);
      shardEdgeMat.uniforms.uBaseEdgeOpacity.value = baseEdgeOpacity;

      if (shatterTint !== lastTintKey) {
        lastTintKey = shatterTint;
        if (shatterTint !== undefined && shatterTint !== null) {
          shardMat.uniforms.uCrackColor.value.set(shatterTint);
          shardEdgeMat.uniforms.uCrackColor.value.set(shatterTint);
          debrisMat.uniforms.uColor.value.set(shatterTint);
        } else {
          shardMat.uniforms.uCrackColor.value.copy(edgeMat.color);
          shardEdgeMat.uniforms.uCrackColor.value.copy(edgeMat.color);
          debrisMat.uniforms.uColor.value.copy(edgeMat.color);
        }
      } else if (shatterTint === undefined || shatterTint === null) {
        shardMat.uniforms.uCrackColor.value.copy(edgeMat.color);
        shardEdgeMat.uniforms.uCrackColor.value.copy(edgeMat.color);
        debrisMat.uniforms.uColor.value.copy(edgeMat.color);
      }

      const shardOp = sharedShatterUniforms.uOpacity.value;
      shardMat.depthWrite = shardOp > 0.65 && modeIdx !== 1;
      if (shardMesh) shardMesh.visible = shardOp > 0.004 && op > 0.004;
      if (shardEdgeMesh) shardEdgeMesh.visible = op > 0.004 && shatter > 0.005;

      debrisPoints.visible = op > 0.004 && shatter > 0.05;
      debrisMat.uniforms.uOpacity.value = op * smoothstepJS(0.05, 0.18, shatter) * 0.85;
      debrisMat.uniforms.uPointSize.value = 26 * size;
    } else {
      if (shardMesh) shardMesh.visible = false;
      if (shardEdgeMesh) shardEdgeMesh.visible = false;
      debrisPoints.visible = false;
    }

    if (dust && dustPos && dustSeeds) {
      const spanW = totalWidth * size * 0.62;
      const spanH = size * 0.78;
      dust.visible = op > 0.02;

      if (!useShatter) {
        // Exact V4 path when shatter === 0
        dustMat.opacity = op * 0.52;
        for (let i = 0; i < dustCount; i++) {
          const s0 = dustSeeds[i * 4];
          const s1 = dustSeeds[i * 4 + 1];
          const s2 = dustSeeds[i * 4 + 2];
          const s3 = dustSeeds[i * 4 + 3];
          const ph = slowTime * (0.18 + s2 * 0.35) + s3 * 6.28318;
          dustPos[i * 3] = (s0 - 0.5) * 2.15 * spanW + Math.cos(ph) * 0.18 * size;
          dustPos[i * 3 + 1] = (s1 - 0.5) * 1.85 * spanH + Math.sin(ph * 0.8 + s0 * 5.0) * 0.16 * size;
          dustPos[i * 3 + 2] = (s2 - 0.5) * 1.4 * size + Math.sin(ph * 0.6) * 0.15 * size;
        }
      } else {
        // Accelerated burst / vortex implode / buoyant slow-mo drift synchronized with shard shatter
        const tx = shatterTarget && shatterTarget.length >= 3 ? shatterTarget[0] : 0;
        const ty = shatterTarget && shatterTarget.length >= 3 ? shatterTarget[1] : 0;
        const tz = shatterTarget && shatterTarget.length >= 3 ? shatterTarget[2] : 0;
        const dx = shatterDir && shatterDir.length >= 3 ? shatterDir[0] : 0;
        const dy = shatterDir && shatterDir.length >= 3 ? shatterDir[1] : 0;
        const dz = shatterDir && shatterDir.length >= 3 ? shatterDir[2] : 0;
        const burstEnv = Math.sin(Math.min(1, shatter) * Math.PI);
        const implodeFade = modeIdx === 1 ? (1 - smoothstepJS(0.84, 1.0, shatter)) : 1;
        dustMat.opacity = Math.min(0.82, op * (0.52 + 0.28 * burstEnv) * implodeFade);

        for (let i = 0; i < dustCount; i++) {
          const s0 = dustSeeds[i * 4];
          const s1 = dustSeeds[i * 4 + 1];
          const s2 = dustSeeds[i * 4 + 2];
          const s3 = dustSeeds[i * 4 + 3];
          const ph = slowTime * (0.18 + s2 * 0.35) + s3 * 6.28318 + shatter * 2.6 * (0.5 + s2);
          const bx = (s0 - 0.5) * 2.15 * spanW + Math.cos(ph) * 0.18 * size;
          const by = (s1 - 0.5) * 1.85 * spanH + Math.sin(ph * 0.8 + s0 * 5.0) * 0.16 * size;
          const bz = (s2 - 0.5) * 1.4 * size + Math.sin(ph * 0.6) * 0.15 * size;

          if (modeIdx === 0) {
            const spread = 1 + shatter * (1.8 + 1.4 * s2);
            const push = Math.pow(Math.max(shatter, 0), 1.3);
            dustPos[i * 3] = bx * spread + dx * push * (1.2 + s0);
            dustPos[i * 3 + 1] = by * spread + dy * push * (1.2 + s1) - 0.45 * shatter * shatter * size;
            dustPos[i * 3 + 2] = bz * spread + dz * push * (1.2 + s2);
          } else if (modeIdx === 1) {
            const pull = shatter * shatter * (1.12 - 0.12 * shatter);
            const ang = shatter * shatter * (4.2 + s3 * 2.6);
            const cs = Math.cos(ang), sn = Math.sin(ang);
            const rx = bx - tx, ry = by - ty, rz = bz - tz;
            dustPos[i * 3] = tx + (rx * cs - ry * sn) * (1 - pull);
            dustPos[i * 3 + 1] = ty + (rx * sn + ry * cs) * (1 - pull);
            dustPos[i * 3 + 2] = tz + rz * (1 - pull);
          } else {
            const spread = 1 + shatter * (0.9 + 0.8 * s2);
            dustPos[i * 3] = bx * spread + dx * shatter * 0.9;
            dustPos[i * 3 + 1] = by * spread + dy * shatter * 0.9;
            dustPos[i * 3 + 2] = bz * spread + dz * shatter * 0.9;
          }
        }
      }
      dust.geometry.attributes.position.needsUpdate = true;
    }
  }

  function setPalette(p = {}) {
    const syncMat = (fm, sm, em) => {
      if (p.face !== undefined) fm.color.setHex(p.face);
      if (p.side !== undefined) sm.color.setHex(p.side);
      if (p.edge !== undefined) em.color.setHex(p.edge);
      if (p.emissive !== undefined) {
        fm.emissive.setHex(p.emissive);
        sm.emissive.setHex(p.emissive);
      }
      if (p.emissiveIntensity !== undefined) {
        fm.emissiveIntensity = p.emissiveIntensity;
        sm.emissiveIntensity = p.emissiveIntensity * 0.45;
      }
    };
    syncMat(faceMat, sideMat, edgeMat);
    for (let i = 0; i < glyphMaterials.length; i++) {
      syncMat(glyphMaterials[i].face, glyphMaterials[i].side, glyphMaterials[i].edge);
    }
    if (p.edge !== undefined) {
      if (dustMat) dustMat.color.setHex(p.edge);
      if (lastTintKey === undefined || lastTintKey === null) {
        shardMat.uniforms.uCrackColor.value.setHex(p.edge);
        shardEdgeMat.uniforms.uCrackColor.value.setHex(p.edge);
        debrisMat.uniforms.uColor.value.setHex(p.edge);
      }
    }
  }

  function dispose() {
    clearPerGlyphResources();
    clearMergedShatterMeshes();
    for (const entry of geoCache.values()) {
      entry.geos.forEach((g) => g.dispose());
      entry.edges.forEach((e) => e.dispose());
    }
    geoCache.clear();
    edgeCache.clear();
    faceMat.dispose();
    sideMat.dispose();
    edgeMat.dispose();
    shardMat.dispose();
    shardEdgeMat.dispose();
    debrisGeo.dispose();
    debrisMat.dispose();
    lampDiskGeo?.dispose?.();
    lampRingGeo?.dispose?.();
    lampTex?.dispose?.();
    if (dust) {
      dust.geometry.dispose();
      dustMat.dispose();
      dustTex?.dispose();
    }
  }

  return {
    group,
    get glyphMeshes() { return glyphMeshes; },
    get landingLamps() { return landingLamps; },
    faceMat,
    sideMat,
    edgeMat,
    get width() { return totalWidth * size; },
    setText,
    setPalette,
    update,
    dispose,
  };
}

// ---------------------------------------------------------------------------
// Lightweight 3D mixed-case brand wordmarks (top-3 model families from data).
// Uses high-res offscreen canvas + stacked Z-extruded PlaneGeometry layers
// with darkened metallic side depth and crisp luminous front highlight.
// Does NOT expand buildGlyphShapes().
// ---------------------------------------------------------------------------
export function createBrandWordmark3D(text, opts = {}) {
  const {
    height = 1.2,
    depth = 0.24,
    layers = 12,
    color = '#38BDF8',
    accent = '#E0F2FE',
    emissive = 1.0,
    opacity = 1.0,
    renderOrder = 26,
    fontFamily = "'Inter', 'SF Pro Display', 'Helvetica Neue', 'PingFang SC', sans-serif",
  } = opts;

  const str = String(text || '');
  const group = new THREE.Group();
  const canvasW = 1024;
  const canvasH = 256;
  const layerCount = Math.max(2, Math.floor(layers));

  let curColor = color;
  let curAccent = accent;
  let curOpacity = opacity;

  const frontCanvas = document.createElement('canvas');
  frontCanvas.width = canvasW;
  frontCanvas.height = canvasH;
  const frontCtx = frontCanvas.getContext('2d');

  const sideCanvas = document.createElement('canvas');
  sideCanvas.width = canvasW;
  sideCanvas.height = canvasH;
  const sideCtx = sideCanvas.getContext('2d');

  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 512;
  glowCanvas.height = 128;
  const glowCtx = glowCanvas.getContext('2d');

  const hexToRgb = (hex) => {
    const c = new THREE.Color(hex);
    return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)];
  };

  let aspect = canvasW / canvasH;

  function paintTextures(hex, acc) {
    const [cr, cg, cb] = hexToRgb(hex);
    const [ar, ag, ab] = hexToRgb(acc || '#FFFFFF');

    const drawWord = (ctx, w, h, fontPx) => {
      ctx.font = `800 ${fontPx}px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
    };

    // Fit font size cleanly inside canvas width with generous glow margin
    frontCtx.clearRect(0, 0, canvasW, canvasH);
    let fontPx = 152;
    drawWord(frontCtx, canvasW, canvasH, fontPx);
    const measured = frontCtx.measureText(str).width;
    const maxW = canvasW - 120;
    if (measured > maxW && measured > 0) {
      fontPx = Math.floor(fontPx * (maxW / measured));
      drawWord(frontCtx, canvasW, canvasH, fontPx);
    }

    const cx = canvasW * 0.5;
    const cy = canvasH * 0.52;

    // 1) Front metallic face with bright vertical gradient + crisp colored rim stroke
    const grad = frontCtx.createLinearGradient(0, cy - fontPx * 0.52, 0, cy + fontPx * 0.48);
    grad.addColorStop(0.0, '#FFFFFF');
    grad.addColorStop(0.28, `rgb(${Math.min(255, Math.round(ar * 0.72 + 72))}, ${Math.min(255, Math.round(ag * 0.72 + 72))}, ${Math.min(255, Math.round(ab * 0.72 + 72))})`);
    grad.addColorStop(0.68, `rgb(${ar}, ${ag}, ${ab})`);
    grad.addColorStop(1.0, `rgb(${Math.round(cr * 0.85)}, ${Math.round(cg * 0.85)}, ${Math.round(cb * 0.85)})`);

    frontCtx.save();
    frontCtx.shadowColor = `rgba(${cr}, ${cg}, ${cb}, 0.78)`;
    frontCtx.shadowBlur = 22;
    frontCtx.lineWidth = Math.max(4, fontPx * 0.048);
    frontCtx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, 0.92)`;
    frontCtx.strokeText(str, cx, cy);
    frontCtx.restore();

    frontCtx.fillStyle = grad;
    frontCtx.fillText(str, cx, cy);

    // Inner specular highlight hairline on top rim
    frontCtx.save();
    frontCtx.lineWidth = Math.max(1.5, fontPx * 0.014);
    frontCtx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    frontCtx.strokeText(str, cx, cy - 0.5);
    frontCtx.restore();

    // 2) Extrusion body / side silhouette (solid white/neutral tinted per-layer material color)
    sideCtx.clearRect(0, 0, canvasW, canvasH);
    drawWord(sideCtx, canvasW, canvasH, fontPx);
    sideCtx.lineWidth = Math.max(5, fontPx * 0.056);
    sideCtx.strokeStyle = '#FFFFFF';
    sideCtx.strokeText(str, cx, cy);
    sideCtx.fillStyle = '#FFFFFF';
    sideCtx.fillText(str, cx, cy);

    // 3) Soft emissive bloom halo behind the wordmark
    glowCtx.clearRect(0, 0, 512, 128);
    drawWord(glowCtx, 512, 128, Math.round(fontPx * 0.5));
    glowCtx.save();
    glowCtx.shadowColor = `rgba(${cr}, ${cg}, ${cb}, 0.95)`;
    glowCtx.shadowBlur = 28;
    glowCtx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, 0.55)`;
    glowCtx.fillText(str, 256, 66);
    glowCtx.fillText(str, 256, 66);
    glowCtx.restore();
  }

  paintTextures(curColor, curAccent);

  const frontTex = new THREE.CanvasTexture(frontCanvas);
  frontTex.colorSpace = THREE.SRGBColorSpace;
  frontTex.minFilter = THREE.LinearMipmapLinearFilter;
  frontTex.magFilter = THREE.LinearFilter;
  frontTex.anisotropy = 4;

  const sideTex = new THREE.CanvasTexture(sideCanvas);
  sideTex.colorSpace = THREE.SRGBColorSpace;
  sideTex.minFilter = THREE.LinearMipmapLinearFilter;
  sideTex.magFilter = THREE.LinearFilter;
  sideTex.anisotropy = 4;

  const glowTex = new THREE.CanvasTexture(glowCanvas);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  glowTex.minFilter = THREE.LinearFilter;
  glowTex.magFilter = THREE.LinearFilter;

  const planeW = height * aspect;
  const planeGeo = new THREE.PlaneGeometry(planeW, height);
  const mats = [];

  // Rear soft additive glow halo
  const glowMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    color: 0xffffff,
    transparent: true,
    opacity: curOpacity * 0.55 * emissive,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const glowMesh = new THREE.Mesh(planeGeo, glowMat);
  glowMesh.position.z = -depth * 0.65;
  glowMesh.renderOrder = renderOrder - 1;
  group.add(glowMesh);
  mats.push(glowMat);

  // Stacked darkened metallic extrusion layers (back -> just behind front)
  const layerMats = [];
  const sideBaseCol = new THREE.Color(curColor);
  for (let i = 0; i < layerCount - 1; i++) {
    const f = i / Math.max(1, layerCount - 2); // 0 = deepest back, 1 = just behind front
    const z = -depth * (1 - f * 0.92);
    const shade = 0.14 + 0.54 * Math.pow(f, 1.35);
    const lCol = sideBaseCol.clone().multiplyScalar(shade);
    const mat = new THREE.MeshBasicMaterial({
      map: sideTex,
      color: lCol,
      transparent: true,
      opacity: curOpacity * (0.68 + 0.28 * f),
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(planeGeo, mat);
    m.position.z = z;
    m.renderOrder = renderOrder + i * 0.01;
    group.add(m);
    layerMats.push({ mat, f, shade });
    mats.push(mat);
  }

  // Front specular face
  const frontMat = new THREE.MeshBasicMaterial({
    map: frontTex,
    color: 0xffffff,
    transparent: true,
    opacity: curOpacity,
    depthWrite: false,
    toneMapped: false,
  });
  const frontMesh = new THREE.Mesh(planeGeo, frontMat);
  frontMesh.position.z = 0;
  frontMesh.renderOrder = renderOrder + 0.2;
  group.add(frontMesh);
  mats.push(frontMat);

  function setColor(hex, acc) {
    if (hex) curColor = hex;
    if (acc !== undefined) curAccent = acc;
    paintTextures(curColor, curAccent);
    frontTex.needsUpdate = true;
    sideTex.needsUpdate = true;
    glowTex.needsUpdate = true;
    const base = new THREE.Color(curColor);
    for (const lm of layerMats) {
      lm.mat.color.copy(base).multiplyScalar(lm.shade);
    }
  }

  function setOpacity(a) {
    curOpacity = Math.max(0, Math.min(1, Number(a) || 0));
    frontMat.opacity = curOpacity;
    glowMat.opacity = curOpacity * 0.55 * emissive;
    for (const lm of layerMats) {
      lm.mat.opacity = curOpacity * (0.68 + 0.28 * lm.f);
    }
    group.visible = curOpacity > 0.002;
  }

  function dispose() {
    planeGeo.dispose();
    frontTex.dispose();
    sideTex.dispose();
    glowTex.dispose();
    for (const m of mats) m.dispose();
  }

  return {
    group,
    setColor,
    setOpacity,
    dispose,
  };
}

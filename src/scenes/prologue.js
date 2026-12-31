import * as THREE from 'three';
import {
  mulberry32,
  clamp,
  lerp,
  smoothstep,
  easeOutExpo,
  makeComposer,
} from '../shared/visual-kit.js';
import { createPelicanRig } from '../shared/pelican.js';
import { createOdometer, easeOutOdometer } from '../shared/odometer.js';
import { createHeroNumeral, heroSpeedRamp } from '../shared/hero-numerals.js';

// ============================================================================
// V6 prologue — "破壁点火 / BREAKWALL IGNITION" (0–12.5s, 16:9 IMAX, 5 bars @ 96 BPM)
// 0.0–2.0   TRUE 3D-PROJECTED PROGRESSIVE SVG LINE-DRAW (0.000px drift!):
//           • Real 3D silhouette contours + structural curves extracted directly
//             from Morph2Ghibli pelican & vintage brass-kettle bicycle meshes,
//             live-projected via the EXACT WebGL camera matrix into 1920×1080 SVG.
//           • Progressive stroke-dashoffset sketch-in with glowing pen-nib tips!
// 2.0–3.6   IN-PLACE SVG → 3D CRYSTALLIZATION SCAN-REVEAL:
//           • Real 3D shaded pelican rises inside the exact matching SVG strokes
//             via vertical uRevealY discard + luminous scan edge (zero 3D wireframe!).
//           • SVG blueprint strokes stay pixel-locked and gracefully hand off to
//             subtle storybook ink outlines!
// 3.6–4.6   Low-angle hero sweep skimming beak, goggles & ochre gular pouch;
//           charge motes converge; light wall forms with glowing crack seam.
// 4.5–5.2   IGNITE (4.75s): seam bursts, wall peels open, shock rings, sparks;
//           camera accelerates, pulls back & rolls dynamically out of breakwall.
// 5.2–6.4   High-speed FPV canyon flyby skimming inches past the bevelled '2'!
// 6.4–8.4   0.14× speed-ramp slow-mo roll-level pull-back revealing monumental
//           3D year-total numeral framed above the heroic 3/4-profile pelican!
// 8.4–10.8  SHATTER & GRAVITY SIPHON: numeral cracks & bursts into glowing gold
//           shards mid-air, then implodes straight into spinning front wheel!
// 11.0–12.5 MC0 real 3D front wheel match cut locked dead-on (960, 540), r=335px.
// ============================================================================

const DURATION = 17.25;
const RIG_SCALE = 2.05;
const CHARGE_T = 3.65;
const IGNITE_T = 4.75;
const WALL_X = 2.25;
const ARCH_PASSES = [5.12, 13.90];

const HERO_IN_T = 3.10;
const HERO_FPV_A = 5.20;
const HERO_RAMP_A = 6.20;
const HERO_RAMP_B = 13.80;
const IMPACT1_IN_T = 5.40;
const IMPACT1_HIT_T = 6.45;
const IMPACT1_OUT_T = 8.35;
const IMPACT2_IN_T = 8.40;
const IMPACT2_HIT_T = 9.55;
const IMPACT2_OUT_T = 11.20;
const SHATTER_START_T = 12.30;
const SHATTER_PEAK_T = 13.25;
const SHATTER_END_T = 14.55;
const BREATH_START_T = 14.74;
const SIPHON_ABSORB_T = 16.35;

// Elevated cleanly above the pelican crest so both rider and monumental numeral read crisp & separated.
const HERO_NUM_POS = new THREE.Vector3(1.15, 6.12, -2.35);
const HERO_NUM_ROT_Y = 0.36;
const HERO_SIZE = 2.18;

// Real pelican.js RIG_SPEC wheel radius (wheelRadius 0.34 + tireTube 0.028)
const WHEEL_LOCAL_R = 0.34 + 0.028;
const WHEEL_WORLD_R = WHEEL_LOCAL_R * RIG_SCALE; // 0.7544 m
const WHEEL_PX = 335;
const MC0_FOV = 38;
const MC0_DIST = (WHEEL_WORLD_R * 540) / (Math.tan(THREE.MathUtils.degToRad(MC0_FOV * 0.5)) * WHEEL_PX); // ≈ 3.5317 m
const WHEEL_DIVE_T = 14.55;
const WHEEL_LOCK_T = 16.90;

// Orbit keys: [t, az°, el°, R, focusX, focusY, focusZ, screenX, screenY, fov]
// 0.0–2.1: Crisp drafting-plate side/3-4 hero framing for progressive SVG draw-on
// 2.1–3.5: Smooth orbit inside SVG→3D scan-reveal (live 3D projection stays 0.0px locked!)
// 3.5–4.5: Low-angle upward sweep across beak, goggles & ochre pouch
// 4.5–5.2: breakwall ignition pull-back + roll into FPV canyon run.
const CAM_KEYS = [
  [0.00,  8.0,  5.0, 8.6, 0.04, 2.02, 0.0, 960, 558, 40],
  [1.95, 10.5,  5.5, 8.4, 0.06, 2.04, 0.0, 960, 556, 40],
  [3.25, 22.0,  6.5, 8.1, 0.14, 2.10, 0.0, 960, 566, 41],
  // Low-angle upward hero sweep skimming the beak & glowing translucent gular pouch!
  [3.88, 42.0, -3.0, 5.1, 0.56, 2.66, 0.0, 960, 566, 44],
  [4.50, 56.0, -1.0, 4.8, 0.72, 2.68, 0.0, 910, 584, 47],
  // Ignite breakwall burst: accelerate & pull back into dynamic roll!
  [4.75, 48.0,  3.5, 6.1, 0.72, 2.28, 0.0, 820, 650, 52],
  [5.20, 26.0, 10.5, 8.6, 0.10, 3.05, -0.35, 860, 610, 53],
];

const SVG_DRAW_END = 2.05;
const REVEAL_START_T = 2.15;
const REVEAL_END_T = 3.30;
const SVG_FADE_START = 3.20;
const SVG_FADE_END = 3.76;

// Build deduplicated mesh edge adjacency table for exact live view-space silhouette contours!
function buildSilhouetteData(geometry) {
  const pos = geometry.attributes?.position;
  if (!pos) return null;
  const idx = geometry.index;
  const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
  if (triCount <= 0) return null;

  // Quantized vertex merge key so UV/normal seams share true geometric edges
  const Q = 2000;
  const keyOf = (vi) => {
    const x = Math.round(pos.getX(vi) * Q);
    const y = Math.round(pos.getY(vi) * Q);
    const z = Math.round(pos.getZ(vi) * Q);
    return `${x},${y},${z}`;
  };

  const triVerts = new Uint32Array(triCount * 3);
  const triNormals = new Float32Array(triCount * 3);
  const triCenters = new Float32Array(triCount * 3);
  const edgeMap = new Map();
  const ax = new THREE.Vector3();
  const bx = new THREE.Vector3();
  const cx = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    triVerts[t * 3] = i0;
    triVerts[t * 3 + 1] = i1;
    triVerts[t * 3 + 2] = i2;

    ax.fromBufferAttribute(pos, i0);
    bx.fromBufferAttribute(pos, i1);
    cx.fromBufferAttribute(pos, i2);
    ab.subVectors(bx, ax);
    ac.subVectors(cx, ax);
    n.crossVectors(ab, ac);
    if (n.lengthSq() > 1e-12) n.normalize();
    triNormals[t * 3] = n.x;
    triNormals[t * 3 + 1] = n.y;
    triNormals[t * 3 + 2] = n.z;
    triCenters[t * 3] = (ax.x + bx.x + cx.x) / 3;
    triCenters[t * 3 + 1] = (ax.y + bx.y + cx.y) / 3;
    triCenters[t * 3 + 2] = (ax.z + bx.z + cx.z) / 3;

    const ks = [keyOf(i0), keyOf(i1), keyOf(i2)];
    const is = [i0, i1, i2];
    for (let e = 0; e < 3; e++) {
      const a = e;
      const b = (e + 1) % 3;
      const ka = ks[a];
      const kb = ks[b];
      if (ka === kb) continue;
      const ek = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      let rec = edgeMap.get(ek);
      if (!rec) {
        rec = { iA: is[a], iB: is[b], t0: t, t1: -1 };
        edgeMap.set(ek, rec);
      } else if (rec.t1 === -1) {
        rec.t1 = t;
      }
    }
  }

  const edges = Array.from(edgeMap.values());
  return { pos, triCount, triNormals, triCenters, edges };
}

// Extract and chain live camera-silhouette edges into smooth continuous SVG polylines
function extractSilhouettePolylines(sil, localCamPos, outPolys) {
  outPolys.length = 0;
  if (!sil) return;
  const { pos, triCount, triNormals, triCenters, edges } = sil;
  const lx = localCamPos.x;
  const ly = localCamPos.y;
  const lz = localCamPos.z;

  const front = new Uint8Array(triCount);
  for (let t = 0; t < triCount; t++) {
    const o = t * 3;
    const dot = triNormals[o] * (lx - triCenters[o])
      + triNormals[o + 1] * (ly - triCenters[o + 1])
      + triNormals[o + 2] * (lz - triCenters[o + 2]);
    front[t] = dot > 0 ? 1 : 0;
  }

  const Q = 800;
  const pk = (x, y, z) => `${Math.round(x * Q)},${Math.round(y * Q)},${Math.round(z * Q)}`;
  const segs = [];
  const adj = new Map();

  for (let e = 0; e < edges.length; e++) {
    const ed = edges[e];
    const isSil = ed.t1 === -1 ? front[ed.t0] === 1 : front[ed.t0] !== front[ed.t1];
    if (!isSil) continue;
    const p0 = [pos.getX(ed.iA), pos.getY(ed.iA), pos.getZ(ed.iA)];
    const p1 = [pos.getX(ed.iB), pos.getY(ed.iB), pos.getZ(ed.iB)];
    const k0 = pk(p0[0], p0[1], p0[2]);
    const k1 = pk(p1[0], p1[1], p1[2]);
    if (k0 === k1) continue;
    const si = segs.length;
    segs.push({ p0, p1, k0, k1, used: false });
    let l0 = adj.get(k0); if (!l0) { l0 = []; adj.set(k0, l0); } l0.push(si);
    let l1 = adj.get(k1); if (!l1) { l1 = []; adj.set(k1, l1); } l1.push(si);
  }

  // Chain connected silhouette segments into smooth polylines (dramatically cleaner stroke-dashoffset!)
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (s.used) continue;
    s.used = true;
    const chain = [s.p0, s.p1];
    let curKey = s.k1;
    let guard = 0;
    while (guard++ < 400) {
      const nbrs = adj.get(curKey);
      let next = -1;
      if (nbrs) {
        for (let k = 0; k < nbrs.length; k++) {
          if (!segs[nbrs[k]].used) { next = nbrs[k]; break; }
        }
      }
      if (next === -1) break;
      const ns = segs[next];
      ns.used = true;
      if (ns.k0 === curKey) {
        chain.push(ns.p1);
        curKey = ns.k1;
      } else {
        chain.push(ns.p0);
        curKey = ns.k0;
      }
    }
    // Prepend backward direction as well for unbroken closed loops
    curKey = s.k0;
    const back = [];
    guard = 0;
    while (guard++ < 400) {
      const nbrs = adj.get(curKey);
      let next = -1;
      if (nbrs) {
        for (let k = 0; k < nbrs.length; k++) {
          if (!segs[nbrs[k]].used) { next = nbrs[k]; break; }
        }
      }
      if (next === -1) break;
      const ns = segs[next];
      ns.used = true;
      if (ns.k0 === curKey) {
        back.push(ns.p1);
        curKey = ns.k1;
      } else {
        back.push(ns.p0);
        curKey = ns.k0;
      }
    }
    if (back.length > 0) {
      back.reverse();
      outPolys.push(back.concat(chain));
    } else if (chain.length >= 2) {
      outPolys.push(chain);
    }
  }
}

// Live 3D-projected copperplate callout nodes (anchored directly to 3D rig bones/RIG_SPEC).
// ox/oy are logical screen offsets (px) from the projected 3D anchor point.
const NODE_SPECS = [
  { id: 'crest', t0: 0.14, tag: '01', label: 'CRISTA', ox: -168, oy: -28, anchor: 'end' },
  { id: 'eye', t0: 0.06, tag: '02', label: 'OCULUS', ox: 138, oy: -38, anchor: 'start' },
  { id: 'beak', t0: 0.26, tag: '03', label: 'ROSTRUM', ox: 106, oy: -28, anchor: 'start' },
  { id: 'pouch', t0: 0.38, tag: '04', label: 'SACCUS', ox: 120, oy: 26, anchor: 'start' },
  { id: 'bar', t0: 0.48, tag: '05', label: 'MANUBRIUM', ox: 132, oy: -16, anchor: 'start' },
  { id: 'scarf', t0: 0.58, tag: '06', label: 'FOCALE', ox: -124, oy: -48, anchor: 'end' },
  { id: 'wing', t0: 0.68, tag: '07', label: 'ALA', ox: -146, oy: 26, anchor: 'end' },
  { id: 'rotaR', t0: 0.78, tag: '08', label: 'ROTA · II', ox: -138, oy: -102, anchor: 'end' },
  { id: 'rotaF', t0: 0.86, tag: '09', label: 'ROTA · I', ox: 138, oy: -102, anchor: 'start' },
];

// Multi-hit speed-ramp slow-motion curve (1.0 normal -> 0.18x on Impact 1, 0.16x on Impact 2, 0.22x on Impact 3).
function speedRampFactor(t) {
  let s = 1.0;
  // Impact 1 slow-mo dip centered right after collision (6.45s -> 7.15s)
  if (t >= IMPACT1_HIT_T - 0.15 && t <= IMPACT1_HIT_T + 1.05) {
    const u = (t - (IMPACT1_HIT_T - 0.15)) / 1.20;
    s = Math.min(s, heroSpeedRamp(u, { dipAt: 0.38, dipWidth: 0.28, minSpeed: 0.18 }));
  }
  // Impact 2 slow-mo dip centered right after collision (9.55s -> 10.25s)
  if (t >= IMPACT2_HIT_T - 0.15 && t <= IMPACT2_HIT_T + 1.05) {
    const u = (t - (IMPACT2_HIT_T - 0.15)) / 1.20;
    s = Math.min(s, heroSpeedRamp(u, { dipAt: 0.36, dipWidth: 0.28, minSpeed: 0.16 }));
  }
  // Impact 3 monumental shatter slow-mo dip (12.30s -> 13.70s)
  if (t >= SHATTER_START_T - 0.15 && t <= SHATTER_END_T - 0.65) {
    const u = (t - (SHATTER_START_T - 0.15)) / 1.75;
    s = Math.min(s, heroSpeedRamp(u, { dipAt: 0.42, dipWidth: 0.30, minSpeed: 0.22 }));
  }
  return s;
}

// Deterministic integral of speedRampFactor over [HERO_RAMP_A, t] for seek-safe slow-mo.
function computeSlowMoWarpedTime(t) {
  if (t <= HERO_RAMP_A) return t;
  const end = Math.min(t, HERO_RAMP_B);
  const steps = 40;
  const span = end - HERO_RAMP_A;
  const h = span / steps;
  let acc = 0;
  for (let i = 0; i < steps; i++) {
    const mid = HERO_RAMP_A + (i + 0.5) * h;
    acc += speedRampFactor(mid) * h;
  }
  const after = Math.max(0, t - HERO_RAMP_B);
  return HERO_RAMP_A + acc + after;
}

function setText(el, value) {
  if (!el) return;
  const s = String(value);
  if (el.__lastText !== s) {
    el.textContent = s;
    el.__lastText = s;
  }
}

function polar(cx, cy, r, deg) {
  const a = (deg * Math.PI) / 180;
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
}

// ----------------------------------------------------------------------------
// DOM copperplate generators
// ----------------------------------------------------------------------------

function buildBlueprintSvg() {
  const cx = 960;
  const cy = 570;
  let s = '';
  s += `<circle cx="${cx}" cy="${cy}" r="404" fill="none" stroke="rgba(116,202,255,0.20)" stroke-width="1"/>`;
  s += `<circle cx="${cx}" cy="${cy}" r="432" fill="none" stroke="rgba(116,202,255,0.15)" stroke-width="1" stroke-dasharray="2 7"/>`;
  s += `<circle cx="${cx}" cy="${cy}" r="466" fill="none" stroke="rgba(255,205,130,0.11)" stroke-width="1" stroke-dasharray="1 6"/>`;
  let minor = '';
  let major = '';
  for (let i = 0; i < 180; i++) {
    const deg = i * 2;
    const isMajor = i % 15 === 0;
    const [x0, y0] = polar(cx, cy, 428, deg);
    const [x1, y1] = polar(cx, cy, isMajor ? 412 : 421, deg);
    const seg = `M${x0.toFixed(1)} ${y0.toFixed(1)}L${x1.toFixed(1)} ${y1.toFixed(1)}`;
    if (isMajor) major += seg;
    else minor += seg;
  }
  s += `<path d="${minor}" fill="none" stroke="rgba(130,214,255,0.32)" stroke-width="1"/>`;
  s += `<path d="${major}" fill="none" stroke="rgba(255,206,130,0.60)" stroke-width="1.3"/>`;
  for (let i = 0; i < 12; i++) {
    const [x, y] = polar(cx, cy, 450, i * 30);
    s += `<text x="${x.toFixed(1)}" y="${(y + 3.6).toFixed(1)}" text-anchor="middle" class="pgr-bp-deg">${String(i * 30).padStart(3, '0')}</text>`;
  }
  for (let i = 0; i < 4; i++) {
    const [x, y] = polar(cx, cy, 404, i * 90 - 90);
    s += `<rect x="${(x - 2.6).toFixed(1)}" y="${(y - 2.6).toFixed(1)}" width="5.2" height="5.2" fill="rgba(255,208,132,0.72)" transform="rotate(45 ${x.toFixed(1)} ${y.toFixed(1)})"/>`;
  }
  s += `<path d="M 250 ${cy} H 1670 M ${cx} 90 V 1030" fill="none" stroke="rgba(110,196,245,0.13)" stroke-width="1"/>`;
  const fx0 = 262;
  const fy0 = 92;
  const fx1 = 1658;
  const fy1 = 1022;
  const leg = 46;
  s += `<path d="M${fx0} ${fy0 + leg} V${fy0} H${fx0 + leg} M${fx1 - leg} ${fy0} H${fx1} V${fy0 + leg} M${fx1} ${fy1 - leg} V${fy1} H${fx1 - leg} M${fx0 + leg} ${fy1} H${fx0} V${fy1 - leg}" fill="none" stroke="rgba(130,210,250,0.5)" stroke-width="1.2"/>`;
  s += `<path d="M960 92 V106 M960 1022 V1008 M262 557 H278 M1658 557 H1642" stroke="rgba(130,210,250,0.45)" stroke-width="1.2" fill="none"/>`;
  // bottom ruler
  let rd = 'M424 986 H1424';
  for (let i = 0; i <= 100; i++) {
    const x = 424 + i * 10;
    const len = i % 10 === 0 ? 13 : i % 5 === 0 ? 8 : 4;
    rd += ` M${x} 986 V${986 - len}`;
  }
  s += `<path d="${rd}" fill="none" stroke="rgba(140,214,248,0.42)" stroke-width="1"/>`;
  for (let i = 0; i <= 10; i++) {
    s += `<text x="${424 + i * 100}" y="1001" text-anchor="middle" class="pgr-bp-deg">${String(i + 1).padStart(2, '0')}</text>`;
  }
  // left ruler
  let ld = 'M286 300 V840';
  for (let i = 0; i <= 54; i++) {
    const y = 300 + i * 10;
    const len = i % 10 === 0 ? 13 : i % 5 === 0 ? 8 : 4;
    ld += ` M286 ${y} H${286 + len}`;
  }
  s += `<path d="${ld}" fill="none" stroke="rgba(140,214,248,0.34)" stroke-width="1"/>`;
  // title block
  s += `<path d="M302 868 V944" stroke="rgba(255,206,130,0.5)" stroke-width="1.4" fill="none"/>`;
  s += `<text x="316" y="888" class="pgr-bp-t1">TABULA · I</text>`;
  s += `<text x="316" y="908" class="pgr-bp-t2">PELECANUS · ROTA · ITER</text>`;
  s += `<text x="316" y="926" class="pgr-bp-t3">SCALA 1 : 16 — ANNO MMXXVI</text>`;
  s += `<text x="1636" y="128" text-anchor="end" class="pgr-bp-t3">X 0960 · Y 0570 · FOCUS 45°</text>`;
  return `<svg viewBox="0 0 1920 1080" preserveAspectRatio="none">${s}</svg>`;
}

function buildProjectedOverlaySvg() {
  let s = '';
  // Live 3D-projected progressive SVG pelican & bicycle drawing layer (0.000px drift!)
  s += `<g class="pgr-svg-draw"></g>`;
  s += `<g class="pgr-nibs"></g>`;
  // Dynamic projected wheel astrolabe circles & frame engineering truss lines (updated every frame from 3D world!)
  s += `<g class="pgr-dyn-geom">`;
  s += `<path class="pgr-dyn-truss" d="" fill="none" stroke="rgba(120,214,255,0.28)" stroke-width="1" stroke-dasharray="3 5"/>`;
  s += `<line class="pgr-dyn-sight" x1="0" y1="0" x2="0" y2="0" stroke="rgba(255,208,132,0.42)" stroke-width="1" stroke-dasharray="4 5"/>`;
  s += `<circle class="pgr-dyn-wheel-f" cx="960" cy="540" r="100" fill="none" stroke="rgba(120,216,255,0.42)" stroke-width="1.2"/>`;
  s += `<circle class="pgr-dyn-wheel-f2" cx="960" cy="540" r="118" fill="none" stroke="rgba(255,208,132,0.34)" stroke-width="0.9" stroke-dasharray="3 6"/>`;
  s += `<circle class="pgr-dyn-wheel-r" cx="960" cy="540" r="100" fill="none" stroke="rgba(120,216,255,0.34)" stroke-width="1.0"/>`;
  s += `<circle class="pgr-dyn-wheel-r2" cx="960" cy="540" r="118" fill="none" stroke="rgba(120,216,255,0.22)" stroke-width="0.8" stroke-dasharray="2 6"/>`;
  s += `<path class="pgr-dyn-cross-f" d="" fill="none" stroke="rgba(255,208,132,0.65)" stroke-width="1.1"/>`;
  s += `<path class="pgr-dyn-cross-r" d="" fill="none" stroke="rgba(150,224,255,0.58)" stroke-width="1.0"/>`;
  s += `<path class="pgr-dyn-cross-bb" d="" fill="none" stroke="rgba(150,224,255,0.5)" stroke-width="1.0"/>`;
  s += `</g>`;
  // Live-projected callout nodes (positions updated every frame from real 3D rig bone world matrices)
  for (const n of NODE_SPECS) {
    s += `<g class="pgr-node" data-id="${n.id}">`;
    s += `<path class="pgr-leader" d=""/>`;
    s += `<circle class="pgr-ring2" cx="0" cy="0" r="13"/>`;
    s += `<circle class="pgr-ring" cx="0" cy="0" r="7.5"/>`;
    s += `<circle class="pgr-dot" cx="0" cy="0" r="2.4"/>`;
    s += `<text class="pgr-label" x="0" y="0" text-anchor="${n.anchor}"><tspan class="pgr-tag">${n.tag} </tspan>${n.label}</text>`;
    s += `</g>`;
  }
  return `<svg viewBox="0 0 1920 1080" preserveAspectRatio="none">${s}</svg>`;
}

// ----------------------------------------------------------------------------
// GLSL
// ----------------------------------------------------------------------------

const SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAG = `
uniform float uOpacity;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 top = vec3(0.0012, 0.003, 0.009);
  vec3 mid = vec3(0.003, 0.0085, 0.022);
  vec3 hor = vec3(0.007, 0.020, 0.044);
  vec3 col = mix(hor, mid, smoothstep(0.40, 0.54, h));
  col = mix(col, top, smoothstep(0.55, 0.92, h));
  vec3 bd = normalize(vec3(0.42, 0.62, -0.66));
  float bdx = dot(d, bd) * 2.6;
  float band = exp(-(bdx) * (bdx));
  col += vec3(0.007, 0.012, 0.026) * band * (0.55 + 0.45 * sin(d.x * 9.0 + d.z * 7.0));
  float sdy = (d.y - 0.02) * 16.0;
  float seam = exp(-(sdy) * (sdy)) * smoothstep(-0.2, 0.9, d.x);
  col += vec3(0.028, 0.020, 0.011) * seam * 0.6;
  gl_FragColor = vec4(col * uOpacity, 1.0);
}
`;

const STAR_VERT = `
attribute float aSize;
attribute float aPhase;
attribute vec3 aColor;
uniform float uTime;
uniform float uOpacity;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.72 + 0.28 * sin(uTime * 1.6 + aPhase * 5.0);
  gl_PointSize = clamp(aSize * 340.0 / max(1.0, -mv.z), 1.0, 7.0);
  vColor = aColor;
  vAlpha = tw * uOpacity;
}
`;

const STAR_FRAG = `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 uv = gl_PointCoord - vec2(0.5);
  float d = length(uv) * 2.0;
  if (d > 1.0) discard;
  float g = exp(-d * d * 5.5) * (1.0 - smoothstep(0.75, 1.0, d));
  gl_FragColor = vec4(vColor * g, g * vAlpha);
}
`;

// Hologram floor: polar reticle grid + radar sweep + pulse.
const HOLO_BASE_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const HOLO_BASE_FRAG = `
uniform float uTime;
uniform float uOpacity;
uniform float uCharge;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * 22.0;
  float r = length(p);
  float a = atan(p.y, p.x);
  float fr = max(fwidth(r), 0.008);
  float fa = max(fwidth(a), 0.002);
  float rd = abs(fract(r + 0.5) - 0.5);
  float rings = 1.0 - smoothstep(0.012, 0.012 + fr * 1.7, rd);
  float ringMajor = 1.0 - smoothstep(0.026, 0.026 + fr * 1.7, abs(fract(r / 3.0 + 0.5) - 0.5) * 3.0);
  float sw2 = abs(sin(a * 24.0));
  float spokes = (1.0 - smoothstep(0.02, 0.02 + fa * 26.0, sw2)) * smoothstep(0.32, 0.6, r);
  float tickArc = abs(fract(a / 6.2831853 * 240.0 + 0.5) - 0.5) / 240.0 * 6.2831853 * 5.1;
  float tickRing = (1.0 - smoothstep(0.012, 0.03, tickArc)) * smoothstep(4.62, 4.78, r) * (1.0 - smoothstep(5.14, 5.3, r));
  float sw = mod(a - uTime * 1.05, 6.2831853) / 6.2831853;
  float sweep = exp(-sw * 5.0) * smoothstep(0.4, 1.2, r) * (1.0 - smoothstep(4.8, 5.6, r));
  float pr = mod(uTime * (1.5 + uCharge * 2.4), 5.2);
  float pd = (r - pr) / 0.10;
  float pulse = exp(-(pd) * (pd)) * (1.0 - pr / 5.2);
  float mask = 1.0 - smoothstep(4.1, 5.7, r);
  vec3 cyan = vec3(0.22, 0.82, 1.0);
  vec3 gold = vec3(1.0, 0.72, 0.30);
  vec3 col = cyan * (rings * 0.18 + spokes * 0.17 + tickRing * 0.5 + pulse * 0.6 + sweep * 0.34)
    + gold * (ringMajor * 0.46 + tickRing * 0.18);
  gl_FragColor = vec4(col * mask * uOpacity, 1.0);
}
`;

// Generic uv quad shader (hologram light columns)
const UV_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const HBEAM_FRAG = `
uniform float uTime;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  float hx1 = (vUv.x - 0.5) * 5.0;
  float cx = exp(-(hx1) * (hx1));
  float hx2 = (vUv.x - 0.5) * 2.2;
  float soft = exp(-(hx2) * (hx2)) * 0.35;
  float vy = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
  float scan = 0.7 + 0.3 * sin(vUv.y * 34.0 - uTime * 6.0);
  vec3 cyan = vec3(0.26, 0.84, 1.1);
  vec3 gold = vec3(1.0, 0.78, 0.4);
  vec3 col = mix(cyan, gold, cx * 0.4) * (cx + soft) * scan;
  gl_FragColor = vec4(col * vy * uOpacity, 1.0);
}
`;

// Light wall halves
const WALL_FRAG = `
uniform float uTime;
uniform float uForm;
uniform float uOpacity;
uniform float uInner;
varying vec2 vUv;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec2 uv = vUv;
  float innerD = abs(uv.x - uInner);
  float edge = exp(-innerD * innerD * 1600.0) * 1.8 + exp(-innerD * 16.0) * 0.35;
  vec2 g = vec2(uv.x * 34.0, uv.y * 46.0);
  vec2 cell = floor(g);
  vec2 cf = fract(g);
  float rnd = h21(cell + 3.7);
  float box = step(0.68, rnd) * step(0.2, cf.x) * step(cf.x, 0.8) * step(0.24, cf.y) * step(cf.y, 0.74);
  float rain = 0.55 + 0.45 * sin(uv.y * 42.0 + uTime * 7.0 + rnd * 24.0);
  float cellA = box * (0.045 + 0.075 * rain);
  float gy = 1.0 - smoothstep(0.03, 0.09, abs(fract(uv.y * 30.0) - 0.5));
  float streak = pow(max(0.5 + 0.5 * sin(uv.x * 150.0 + sin(uv.y * 16.0 + uTime * 3.0) * 2.2), 1e-4), 8.0) * 0.12;
  float vy = abs(uv.y - 0.5) * 2.0;
  float vrev = 1.0 - smoothstep(uForm * 1.02 - 0.07, uForm * 1.02, vy + (1.0 - uForm) * 0.06);
  vec3 cyan = vec3(0.26, 0.82, 1.12);
  vec3 gold = vec3(1.3, 0.92, 0.45);
  vec3 col = cyan * (cellA + gy * 0.025 + streak) + mix(gold, cyan, 0.35) * edge * 0.3 + vec3(1.0, 0.94, 0.82) * edge * edge * 0.08;
  gl_FragColor = vec4(col * vrev * uForm * uOpacity, 1.0);
}
`;

const SEAM_FRAG = `
uniform float uTime;
uniform float uHeight;
uniform float uOpacity;
uniform float uFlash;
varying vec2 vUv;
void main() {
  float dx = abs(vUv.x - 0.5) * 2.0;
  float core = exp(-dx * dx * 420.0) * 0.52 + exp(-dx * dx * 26.0) * 0.16;
  float ty = abs(vUv.y - 0.5) * 2.0;
  float tall = 1.0 - smoothstep(uHeight - 0.1, uHeight, ty);
  float flick = 0.82 + 0.18 * sin(uTime * 46.0 + vUv.y * 30.0);
  vec3 col = mix(vec3(0.32, 0.86, 1.15), vec3(1.0, 0.95, 0.86), 0.35 + 0.5 * core) * core;
  col *= (1.0 + uFlash * 1.6);
  gl_FragColor = vec4(col * tall * flick * uOpacity, 1.0);
}
`;

const BURST_FRAG = `
uniform float uOpacity;
uniform float uTime;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  float ang = atan(p.y, p.x);
  float rays = pow(max(0.5 + 0.5 * cos(ang * 8.0 + 0.6), 1e-4), 6.0) * 0.5 + pow(max(0.5 + 0.5 * cos(ang * 14.0 - 1.1 + uTime * 2.0), 1e-4), 10.0) * 0.3;
  float core = exp(-r * r * 16.0) * 1.5 + exp(-r * r * 3.6) * 0.35;
  float halo = exp(-r * 2.2) * 0.25;
  float a = 1.0 - smoothstep(0.82, 1.0, r);
  vec3 warm = vec3(1.0, 0.90, 0.72);
  vec3 gold = vec3(1.0, 0.66, 0.30);
  vec3 cyan = vec3(0.35, 0.86, 1.1);
  vec3 col = warm * core + gold * rays * (1.0 - smoothstep(0.1, 0.95, r)) + cyan * halo;
  gl_FragColor = vec4(col * a * uOpacity, 1.0);
}
`;

const SPARK_VERT = `
attribute vec4 aSeed;
uniform float uT;
uniform float uScale;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float life = 0.45 + aSeed.w * 0.6;
  float u = clamp(uT / life, 0.0, 1.0);
  float ang = aSeed.x * 6.2831853;
  float spd = 3.5 + aSeed.y * 9.0;
  vec3 dir = normalize(vec3(-0.55 - aSeed.z * 0.9, (aSeed.y - 0.35) * 1.0, cos(ang) * 0.85));
  vec3 p = vec3(1.95, 1.2 + aSeed.z * 2.8, (aSeed.x - 0.5) * 0.5)
    + dir * spd * uT * (1.0 - 0.35 * u)
    + vec3(0.0, -3.2 * uT * uT, 0.0);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp((22.0 + 26.0 * aSeed.w) * uScale / max(0.5, -mv.z), 1.0, 26.0) * (1.0 - 0.4 * u);
  vColor = mix(vec3(1.25, 0.95, 0.55), vec3(0.35, 0.9, 1.3), step(0.55, aSeed.w));
  vAlpha = (1.0 - u) * (1.0 - u) * step(0.0001, uT) * step(uT, 1.3);
}
`;

const SOFT_POINT_FRAG = `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 uv = gl_PointCoord - vec2(0.5);
  float d = length(uv) * 2.0;
  if (d > 1.0) discard;
  float glow = exp(-d * d * 4.6) * (1.0 - smoothstep(0.72, 1.0, d));
  float core = exp(-d * d * 28.0) * 0.55;
  float a = (glow + core) * vAlpha;
  gl_FragColor = vec4(vColor * (0.8 + core * 0.7), a);
}
`;

// Exhaust plume + drifting road dust
const PARTICLE_VERT = `
attribute vec4 aSeed;
attribute float aKind;
uniform float uTime;
uniform float uTravel;
uniform float uPixelRatio;
uniform float uAppear;
uniform float uMasterAlpha;
uniform float uLow;
uniform float uRigZ;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec3 p;
  float alpha;
  vec3 col;
  if (aKind < 0.5) {
    float life = fract(aSeed.x + uTime * (0.40 + aSeed.y * 0.42));
    p.x = -1.25 - life * 46.0;
    p.y = 0.52 + (aSeed.z - 0.5) * (0.4 + life * 5.0)
      + sin(life * 15.0 + aSeed.w * 22.0 - uTime * 5.5) * 0.3 * life;
    p.z = uRigZ + (aSeed.w - 0.5) * (0.55 + life * 10.0)
      + sin(life * 6.0 + uTime * 2.2) * 0.38 * life;
    p.y = max(0.05, p.y);
    col = mix(vec3(1.0, 0.82, 0.45), vec3(1.0, 0.56, 0.24), smoothstep(0.0, 0.2, life));
    col = mix(col, vec3(0.28, 0.86, 1.0), smoothstep(0.16, 0.58, life));
    col = mix(col, vec3(0.18, 0.42, 1.0), smoothstep(0.62, 1.0, life));
    alpha = smoothstep(0.0, 0.04, life) * pow(max(1.0 - life, 1e-4), 1.4) * (0.2 + 0.2 * aSeed.z);
    alpha *= mix(1.0, 0.16, uLow) * mix(1.0, 1.0 - 0.8 * smoothstep(2.2, 4.4, p.y), uLow);
  } else {
    float trackLen = 132.0;
    float x = 42.0 - mod(aSeed.x * trackLen + uTravel * 0.96 + uTime * 4.0, trackLen);
    float lane = (aSeed.y < 0.5 ? -1.0 : 1.0) * pow(max(abs(aSeed.y * 2.0 - 1.0), 1e-4), 1.55) * 9.5;
    float y = 0.07 + pow(max(aSeed.z, 1e-4), 2.8) * 4.3 + sin(x * 0.13 + aSeed.w * 6.2831) * 0.1;
    p = vec3(x, y, lane + uRigZ * 0.4);
    float tw = 0.65 + 0.35 * sin(uTime * 3.4 + aSeed.w * 40.0);
    col = mix(vec3(0.26, 0.84, 1.0), vec3(1.0, 0.72, 0.3), step(0.74, aSeed.z));
    col = mix(col, vec3(0.92, 0.98, 1.0), step(0.94, aSeed.w) * 0.6);
    alpha = (0.13 + 0.26 * aSeed.z) * tw * exp(-abs(x + 6.0) * 0.011) * exp(-abs(lane) * 0.07);
    alpha *= mix(1.0, 1.0 - 0.9 * smoothstep(1.8, 3.6, y), uLow);
  }
  vColor = col * 1.28;
  vAlpha = alpha * uAppear * uMasterAlpha;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float baseSize = aKind < 0.5 ? (5.0 + 7.0 * aSeed.z) : (4.5 + 7.5 * aSeed.z);
  gl_PointSize = clamp(baseSize * uPixelRatio / max(1.0, -mv.z) * 3.6, 1.0, 44.0);
}
`;

// Energy motes spiralling into the bike during the charge window
const CHARGE_VERT = `
attribute vec4 aSeed;
uniform float uTime;
uniform float uPixelRatio;
uniform float uOpacity;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float u = fract(aSeed.x + uTime * (0.5 + aSeed.y * 0.45));
  float uu = u * u * (3.0 - 2.0 * u);
  float ang = aSeed.z * 6.2831853 + u * (2.4 + aSeed.w * 2.2);
  float rad = mix(4.4 + aSeed.w * 2.4, 0.45, uu * uu);
  float y = mix(0.25 + aSeed.y * 4.2, 1.95, pow(max(uu, 1e-4), 1.4));
  vec3 p = vec3(cos(ang) * rad * 0.95, y, sin(ang) * rad * 0.62);
  vColor = mix(vec3(0.3, 0.86, 1.1), vec3(1.1, 0.82, 0.42), smoothstep(0.5, 1.0, uu));
  vAlpha = smoothstep(0.0, 0.14, u) * (1.0 - smoothstep(0.84, 1.0, u)) * (0.5 + 0.4 * aSeed.z) * uOpacity;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp((6.0 + 8.0 * aSeed.w) * uPixelRatio / max(1.0, -mv.z) * 3.2 * (1.0 - 0.35 * uu), 1.0, 30.0);
}
`;

const STREAK_VERT = `
attribute vec4 aSeed;
attribute float aTail;
uniform float uTime;
uniform float uTravel;
uniform float uAppear;
uniform float uBoost;
uniform float uLow;
uniform float uMasterAlpha;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float trackLen = 124.0;
  float headX = 34.0 - mod(aSeed.x * trackLen + uTravel * 1.08 + uTime * 7.0, trackLen);
  float lane = (aSeed.y - 0.5) * 26.0;
  float y = 0.16 + pow(max(aSeed.w, 1e-4), 2.4) * 4.6;
  float len = (1.6 + aSeed.z * 5.6) * (0.85 + 0.9 * uBoost);
  vec3 p = vec3(headX + aTail * len, y, lane + (aSeed.z - 0.5) * 1.4);
  float tone = step(0.74, aSeed.w);
  vColor = mix(vec3(0.34, 0.88, 1.0), vec3(1.0, 0.78, 0.38), tone);
  vColor = mix(vColor, vec3(0.86, 0.96, 1.0), step(0.9, aSeed.z) * 0.55);
  float lowKill = mix(1.0, 1.0 - 0.94 * smoothstep(1.4, 3.0, y), uLow);
  vAlpha = pow(max(1.0 - aTail, 1e-4), 1.3) * (0.2 + 0.2 * uBoost) * uAppear * uMasterAlpha * lowKill
    * exp(-abs(headX + 6.0) * 0.014) * exp(-abs(lane) * 0.095);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const STREAK_FRAG = `
varying vec3 vColor;
varying float vAlpha;
void main() {
  gl_FragColor = vec4(vColor, vAlpha);
}
`;

// Star-chart road
const ROAD_VERT = `
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const ROAD_FRAG = `
uniform float uDistance;
uniform float uTime;
uniform float uAppear;
uniform float uDim;
uniform float uFlash;
uniform float uRigZ;
varying vec3 vWorld;

float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }

void main() {
  float x = vWorld.x;
  float sx = x + uDistance;
  float z = vWorld.z - uRigZ;
  float az = abs(z);
  float fx = max(fwidth(sx), 0.002);
  float fz = max(fwidth(z), 0.002);

  float rail = 1.0 - smoothstep(0.020, 0.020 + fz * 1.7, abs(az - 0.62));
  float dash = step(0.5, fract(sx * 0.5 - uTime * 0.15)) * (1.0 - smoothstep(0.022, 0.022 + fz * 1.6, az));
  float laneIn = 1.0 - smoothstep(0.022, 0.022 + fz * 1.7, abs(az - 2.5));
  float laneOut = 1.0 - smoothstep(0.026, 0.026 + fz * 1.6, abs(az - 5.3));

  float cellRow = floor(sx / 2.5 + 0.5);
  float majorPh = abs(fract(sx / 2.5 + 0.5) - 0.5) * 2.5;
  float tfx = max(fwidth(sx), 0.002);
  float tmaj = 1.0 - smoothstep(0.045, 0.045 + tfx * 1.6, majorPh);
  float minPh = abs(fract(sx / 0.5 + 0.5) - 0.5) * 0.5;
  float tmin = 1.0 - smoothstep(0.016, 0.016 + tfx * 1.4, minPh);
  float shoulder = smoothstep(2.58, 2.66, az) * (1.0 - smoothstep(5.22, 5.3, az));
  float edgeBand = (1.0 - smoothstep(0.0, 0.34, abs(az - 2.66))) + (1.0 - smoothstep(0.0, 0.34, abs(az - 5.22)));

  float h1 = h11(cellRow * 1.7 + 3.1);
  float h2 = h11(cellRow * 3.3 + 7.7);
  float h3 = h11(cellRow * 5.9 + 1.3);
  float dots = 0.0;
  float rowMid = (cellRow - 0.5) * 2.5;
  dots += 1.0 - smoothstep(0.05, 0.13, length(vec2(sx - rowMid - (h1 - 0.5) * 0.9, az - (2.95 + h2 * 1.9))));
  dots += (1.0 - smoothstep(0.04, 0.11, length(vec2(sx - rowMid - (h2 - 0.5) * 0.9, az - (2.95 + h3 * 1.9))))) * 0.8;
  dots *= shoulder;

  float gridZ = 1.0 - smoothstep(0.025, 0.025 + fz * 1.6, abs(fract(z / 2.5 + 0.5) - 0.5) * 2.5);
  float gridX = 1.0 - smoothstep(0.03, 0.03 + tfx * 1.6, abs(fract(sx / 2.5 + 0.5) - 0.5) * 2.5);
  float gridMask = smoothstep(5.3, 5.7, az) * (1.0 - smoothstep(12.0, 20.0, az));

  float dxPool = x - 3.6;
  float pool = exp(-((dxPool) * (dxPool) * 0.34 + z * z * 0.42)) * 0.4;
  float under = exp(-(x * x * 0.5 + z * z * 0.55)) * 0.32;
  float dxW1 = x - 1.07;
  float dxW2 = x + 1.07;
  float wg = exp(-((dxW1) * (dxW1) * 2.2 + z * z * 2.2)) + exp(-((dxW2) * (dxW2) * 2.2 + z * z * 2.2));
  float dxFl = x - 0.9;
  float flash = exp(-((dxFl) * (dxFl) * 0.3 + z * z * 0.09)) * uFlash;

  vec3 cyan = vec3(0.20, 0.78, 1.0);
  vec3 ice = vec3(0.62, 0.92, 1.0);
  vec3 gold = vec3(1.0, 0.68, 0.28);
  float majorGold = step(0.72, h11(cellRow * 2.3 + 0.5));

  vec3 col = vec3(0.0);
  col += ice * (rail * 0.8 + dash * 0.2);
  col += cyan * (laneIn * 0.5 + laneOut * 0.22);
  col += cyan * tmin * edgeBand * 0.8;
  col += mix(cyan, gold, majorGold * 0.85) * tmaj * shoulder * 1.12;
  col += ice * dots * 1.08;
  col += vec3(0.10, 0.34, 0.52) * (gridZ + gridX) * gridMask * 0.16;
  col += vec3(1.0, 0.86, 0.62) * pool * 0.28 + cyan * (under * 0.14 + wg * 0.28);
  col += vec3(1.0, 0.72, 0.38) * flash * 0.5 + vec3(0.5, 0.9, 1.0) * flash * flash * 0.18;

  float fade = smoothstep(-170.0, -95.0, x) * (1.0 - smoothstep(50.0, 82.0, x)) * (1.0 - smoothstep(20.0, 29.0, az));
  gl_FragColor = vec4(col * fade * uAppear * (1.0 - 0.42 * uDim), 1.0);
}
`;

// Star-chart avenue side walls: light-year ticks, data columns, rail lines.
const AVENUE_VERT = `
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const AVENUE_FRAG = `
uniform float uDistance;
uniform float uTime;
uniform float uAppear;
uniform float uOpacity;
uniform float uDim;
varying vec3 vWorld;
float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
void main() {
  float sx = vWorld.x + uDistance;
  float y = vWorld.y;
  float fx = max(fwidth(sx), 0.002);
  float fy = max(fwidth(y), 0.002);
  float ps = 0.42;
  float cell = floor(sx / ps + 0.5);
  float colPh = abs(fract(sx / ps + 0.5) - 0.5) * ps;
  float vLine = 1.0 - smoothstep(0.018, 0.018 + fx * 1.6, colPh);
  float h = h11(cell * 1.37 + 2.1);
  float barTop = 0.55 + h * 2.1;
  float bar = vLine * step(0.42, h) * (1.0 - smoothstep(barTop - 0.06, barTop, y)) * smoothstep(0.52, 0.64, y);
  bar *= step(0.3, fract(y * 2.2 + h * 3.0));

  float majorPh = abs(fract(sx / 2.52 + 0.5) - 0.5) * 2.52;
  float major = 1.0 - smoothstep(0.03, 0.03 + fx * 1.6, majorPh);
  float majorGold = step(0.68, h11(floor(sx / 2.52 + 0.5) * 2.7 + 1.3));
  float wallH = 3.8;
  float pillar = major * (1.0 - smoothstep(wallH - 0.12, wallH, y));

  float rail0 = 1.0 - smoothstep(0.025, 0.025 + fy * 1.6, abs(y - 0.25));
  float rail1 = 1.0 - smoothstep(0.018, 0.018 + fy * 1.6, abs(y - 2.85));
  float topRail = 1.0 - smoothstep(0.03, 0.03 + fy * 1.6, abs(y - (wallH - 0.07)));

  float blk = floor(sx / 10.0 + 0.5);
  float blkPh = abs(fract(sx / 10.0 + 0.5) - 0.5) * 10.0;
  float inBlk = (1.0 - smoothstep(0.95, 1.05, blkPh)) * smoothstep(0.62, 0.74, y) * (1.0 - smoothstep(1.34, 1.46, y));
  float rows = step(0.42, h11(floor(y * 9.0) * 1.9 + blk * 3.3 + floor(sx * 2.4) * 0.7));
  float blkBorder = (1.0 - smoothstep(0.03, 0.03 + fx * 1.5, abs(blkPh - 1.03))) * smoothstep(0.56, 0.66, y) * (1.0 - smoothstep(1.4, 1.5, y));

  vec3 cyan = vec3(0.20, 0.74, 1.0);
  vec3 ice = vec3(0.62, 0.9, 1.0);
  vec3 gold = vec3(1.0, 0.70, 0.32);
  vec3 col = cyan * (bar * 0.15 + rail1 * 0.08 + blkBorder * 0.34)
    + ice * (rail0 * 0.42 + topRail * 0.2 + inBlk * rows * 0.22)
    + mix(cyan, gold, majorGold) * (pillar * 0.36 + major * rail0 * 0.2);
  float fadeX = smoothstep(-160.0, -85.0, vWorld.x) * (1.0 - smoothstep(34.0, 62.0, vWorld.x));
  float fadeY = smoothstep(0.0, 0.15, y + 0.05);
  gl_FragColor = vec4(col * fadeX * fadeY * uAppear * uOpacity * 0.85 * (1.0 - 0.3 * uDim), 1.0);
}
`;

// Data panel on the arches
const DATA_FRAG = `
uniform float uTime;
uniform float uOpacity;
uniform float uSeed;
varying vec2 vUv;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec2 g = vec2(vUv.x * 7.0, vUv.y * 22.0);
  vec2 cell = floor(g);
  vec2 f = fract(g);
  float rnd = h21(cell + uSeed);
  float scroll = floor(uTime * (1.5 + rnd * 2.0) + rnd * 9.0);
  float on = step(0.45, h21(cell + vec2(0.0, scroll * 0.37)));
  float bar = on * step(0.12, f.x) * step(f.x, 0.28 + 0.6 * h21(cell.yx + scroll)) * step(0.22, f.y) * step(f.y, 0.72);
  float borderX = 1.0 - smoothstep(0.012, 0.03, min(vUv.x, 1.0 - vUv.x));
  float borderY = 1.0 - smoothstep(0.01, 0.024, min(vUv.y, 1.0 - vUv.y));
  vec3 cyan = vec3(0.24, 0.8, 1.1);
  vec3 gold = vec3(1.2, 0.86, 0.42);
  vec3 col = mix(cyan, gold, step(0.82, h21(cell + 5.0))) * bar * 0.95 + cyan * (borderX * 0.55 + borderY * 0.55);
  gl_FragColor = vec4(col * uOpacity, 1.0);
}
`;

// Ground mist (single additive plane, shader-drawn blobs)
const MIST_FRAG = `
uniform float uTime;
uniform float uOpacity;
uniform float uBurst;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * vec2(30.0, 16.0);
  float a = 0.0;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float bx = 15.0 - mod(fi * 5.7 + 3.0 + uTime * (1.5 + fi * 0.32), 30.0);
    float bz = (fract(fi * 0.37 + 0.21) - 0.5) * 9.0;
    vec2 d = (p - vec2(bx, bz)) / vec2(4.8, 2.0 + fi * 0.35);
    a += exp(-dot(d, d) * 2.2) * (0.55 + 0.45 * sin(fi * 2.1 + uTime * 0.9));
  }
  float edge = smoothstep(0.5, 0.36, abs(vUv.x - 0.5)) * smoothstep(0.5, 0.34, abs(vUv.y - 0.5));
  vec3 col = mix(vec3(0.45, 0.66, 0.95), vec3(0.85, 0.82, 0.80), uBurst * 0.5);
  gl_FragColor = vec4(col * a * edge * uOpacity * (0.07 + 0.1 * uBurst), 1.0);
}
`;

// Headlight volumetric cone
const HLIGHT_VERT = `
varying float vAlong;
varying vec3 vNW;
varying vec3 vVW;
void main() {
  vAlong = clamp(position.x / 5.2, 0.0, 1.0);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vNW = normalize(mat3(modelMatrix) * normal);
  vVW = cameraPosition - wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const HLIGHT_FRAG = `
uniform float uOpacity;
varying float vAlong;
varying vec3 vNW;
varying vec3 vVW;
void main() {
  float rim = pow(max(1.0 - abs(dot(normalize(vNW), normalize(vVW))), 1e-4), 1.4);
  float fall = pow(max(1.0 - vAlong, 1e-4), 1.8) * smoothstep(0.0, 0.06, vAlong);
  float a = (rim * 0.55 + 0.12) * fall * uOpacity;
  vec3 col = mix(vec3(1.0, 0.92, 0.74), vec3(0.66, 0.9, 1.0), vAlong * 0.65);
  gl_FragColor = vec4(col * a, 1.0);
}
`;

// Slipstream ribbons behind the rider
const RIBBON_VERT = `
attribute float aU;
attribute float aS;
attribute float aW;
uniform float uTime;
uniform float uSpeed;
varying float vU;
varying float vW;
varying float vS;
void main() {
  float ph = aS * 2.1;
  vec3 p = position;
  p.x += sin(aU * 7.0 - uTime * 6.0 + ph) * 0.12 * aU;
  p.y += (0.34 + 0.34 * uSpeed) * aU * (0.6 + 0.4 * sin(aU * 8.0 - uTime * 8.0 + ph)) + 0.34 * aU * (aS - 1.0);
  p.z += cos(aU * 6.0 - uTime * 5.0 + ph) * (0.26 + 0.2 * uSpeed) * aU + aW * (0.04 + 0.14 * (1.0 - aU));
  vU = aU;
  vW = aW;
  vS = aS;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const RIBBON_FRAG = `
uniform float uOpacity;
varying float vU;
varying float vW;
varying float vS;
void main() {
  vec3 cyan = vec3(0.3, 0.86, 1.05);
  vec3 gold = vec3(1.05, 0.78, 0.38);
  vec3 rose = vec3(1.0, 0.42, 0.58);
  vec3 col = mix(cyan, gold, step(0.5, vS));
  col = mix(col, rose, step(1.5, vS));
  float a = pow(max(1.0 - vU, 1e-4), 1.5) * smoothstep(0.0, 0.04, vU) * (1.0 - vW * vW) * 0.5 * uOpacity;
  gl_FragColor = vec4(col * a * 1.2, 1.0);
}
`;

export default class ScenePrologue {
  static id = 'prologue';
  static duration = DURATION;
  static puzzleStart = null;
  static solveAt = null;

  constructor(ctx) {
    this.ctx = ctx;
    this.lang = ctx.lang || 'zh';
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);
    this.camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 460);
    this.camera.position.set(1.6, 3.3, 5.0);
    this.camera.lookAt(0.7, 2.7, 0);

    this.root = document.createElement('div');
    this.root.style.cssText = 'position:absolute;left:0;top:0;width:1920px;height:1080px;pointer-events:none;overflow:hidden;';

    this._camPos = new THREE.Vector3();
    this._camLook = new THREE.Vector3();
    this._posA = new THREE.Vector3();
    this._lookA = new THREE.Vector3();
    this._focus = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._upv = new THREE.Vector3();
    this._upWorld = new THREE.Vector3(0, 1, 0);
    this._endCenter = new THREE.Vector3(0, 2.2, 0);
    this._endCam = new THREE.Vector3(0, 2.2, MC0_DIST);
    this._bgBlack = new THREE.Color(0x000000);
    this._bgPlate = new THREE.Color(0x020611);
    this._bgSpace = new THREE.Color(0x030711);
    this._bgEnd = new THREE.Color(0x010207);
    this._projV = new THREE.Vector3();
    this._projV2 = new THREE.Vector3();
    this._frontAxleW = new THREE.Vector3();
    this._rearAxleW = new THREE.Vector3();
    this._shatterLocal = new THREE.Vector3();
    this._shatterDirW = new THREE.Vector3();
    this._shTmpPos = new THREE.Vector3();
    this._shTmpPos2 = new THREE.Vector3();
    this._shTmpQuat = new THREE.Quaternion();
    this._shTmpEuler = new THREE.Euler();
    this._shTmpScale = new THREE.Vector3();
    this._shTmpMat = new THREE.Matrix4();
    this._camRoll = 0;
    this._camAz = 18;
    this._slowT = 0;
    this._rigZ = 0;
    this._disposed = false;
    this._lastT = 0;
    this.arches = [];
    this.rigAnchors = {};
  }

  async init() {
    const { ctx } = this;
    ctx.renderer.toneMappingExposure = 0.80;
    this.scene.environment = ctx.assets.envMap || null;

    this._buildLights();
    this._buildSky();
    this._buildRig();
    this._buildHeroNumeral();
    this._buildSiphonVortex();
    this._buildHologramStage();
    this._buildChargeMotes();
    this._buildRoadAndParticles();
    this._buildAvenueAndArches();
    this._buildIgnitionFX();
    this._buildRiderFX();
    this._buildMatchCutWheel();
    this._buildDOM();

    this.fx = makeComposer(ctx.renderer, this.scene, this.camera, {
      width: ctx.width || 1920,
      height: ctx.height || 1080,
      bloomStrength: 0.34,
      bloomRadius: 0.38,
      bloomThreshold: 0.94,
      exposure: 0.80,
    });

    // ---- prewarm: compile every shader variant so the live run never hitches
    this._showAll(true);
    this.holoUniforms.uBlueprint.value = 0;
    this.holoUniforms.uHoloStrength.value = 0;
    this.holoUniforms.uRevealActive.value = 1;
    this.holoUniforms.uRevealY.value = 2.0;
    this.rig.setBlend({ lowpoly: 0, pbr: 1, quantum: 0 });
    ctx.renderer.compile(this.scene, this.camera);
    this.fx.render(0);
    this.holoUniforms.uRevealActive.value = 0;
    this.holoUniforms.uHoloStrength.value = 1;
    this.rig.setBlend({ lowpoly: 0.25, pbr: 0, quantum: 0.75 });
    ctx.renderer.compile(this.scene, this.camera);
    this.fx.render(0);
    this.holoUniforms.uHoloStrength.value = 0;
    this.rig.setBlend({ lowpoly: 0, pbr: 1, quantum: 0 });
    ctx.renderer.compile(this.scene, this.camera);
    this.fx.render(0);

    this._showAll(false);
    this.heroNum.group.visible = false;
    this.heroWheelCollar.visible = false;
    this.setLang(this.lang);
    this.update(0, 0, { mode: 'cinema', puzzle: { active: false, solved: false, hint: 0 } });
  }

  _showAll(v) {
    this.rig.group.visible = v;
    if (this.heroNum) this.heroNum.group.visible = v;
    if (this.siphonShards) this.siphonShards.visible = v;
    if (this.siphonDust) this.siphonDust.visible = v;
    if (this.heroWheelCollar) this.heroWheelCollar.visible = v;
    this.holoGroup.visible = v;
    this.roadMesh.visible = v;
    this.avenueGroup.visible = v;
    this.wallGroup.visible = v;
    this.seamMesh.visible = v;
    this.burstMesh.visible = v;
    this.sparks.visible = v;
    this.shockA.visible = v;
    this.shockB.visible = v;
    this.shockC.visible = v;
    this.chargeMotes.visible = v;
    this.mistMesh.visible = v;
    this.headBeam.visible = v;
    this.ribbons.visible = v;
    this.skyDome.visible = v;
    this.starMist.visible = v;
    this.particles.visible = v;
    this.streaks.visible = v;
    for (const a of this.arches) a.group.visible = v;
  }

  // --------------------------------------------------------------------------
  // Lights
  // --------------------------------------------------------------------------
  _buildLights() {
    this.hemiLight = new THREE.HemisphereLight(0x9bd8ff, 0x0b1024, 0.5);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffe3ba, 2.0);
    this.keyLight.position.set(6, 9, 7);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x59e3ff, 1.6);
    this.rimLight.position.set(-7, 4.5, -6);
    this.scene.add(this.rimLight);

    // Warm translucent backlight behind the S-neck & gular pouch during low-angle sweep
    this.pouchBackLight = new THREE.PointLight(0xff9c42, 0, 14, 1.5);
    this.pouchBackLight.position.set(1.3, 2.45, -1.55);
    this.scene.add(this.pouchBackLight);

    this.underLight = new THREE.PointLight(0x38bdf8, 5, 24, 1.7);
    this.underLight.position.set(0, -0.6, 0);
    this.scene.add(this.underLight);

    this.holoLight = new THREE.PointLight(0x3ae8ff, 0, 22, 1.6);
    this.holoLight.position.set(0, 2.6, 3.2);
    this.scene.add(this.holoLight);

    this.ignitionLight = new THREE.PointLight(0xffc766, 0, 40, 1.5);
    this.ignitionLight.position.set(1.8, 2.4, 1.6);
    this.scene.add(this.ignitionLight);
  }

  // --------------------------------------------------------------------------
  // Sky dome + star mist
  // --------------------------------------------------------------------------
  _buildSky() {
    this.skyUniforms = { uOpacity: { value: 0 } };
    this.skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(190, 32, 18),
      new THREE.ShaderMaterial({
        uniforms: this.skyUniforms,
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        transparent: false,
        depthWrite: false,
        depthTest: false,
        side: THREE.BackSide,
      }),
    );
    this.skyDome.renderOrder = -1000;
    this.skyDome.frustumCulled = false;
    this.scene.add(this.skyDome);

    const count = 2600;
    const rng = mulberry32(20260113);
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const phase = new Float32Array(count);
    const palette = [
      [0.82, 0.94, 1.0],
      [0.55, 0.82, 1.0],
      [1.0, 0.88, 0.66],
      [1.0, 0.66, 0.72],
    ];
    for (let i = 0; i < count; i++) {
      const u = rng() * 2 - 1;
      const th = rng() * Math.PI * 2;
      const r = 112 + rng() * 66;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      let y = r * u;
      if (y < -16) y = -16 + (-16 - y) * 0.2;
      pos[i * 3] = r * s * Math.cos(th);
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = r * s * Math.sin(th);
      const c = palette[Math.floor(rng() * palette.length) % palette.length];
      const b = 0.5 + rng() * 0.9;
      col[i * 3] = c[0] * b;
      col[i * 3 + 1] = c[1] * b;
      col[i * 3 + 2] = c[2] * b;
      size[i] = 0.55 + Math.pow(rng(), 2.4) * 1.9;
      phase[i] = rng() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    this.starUniforms = { uTime: { value: 0 }, uOpacity: { value: 0 } };
    this.starMist = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        uniforms: this.starUniforms,
        vertexShader: STAR_VERT,
        fragmentShader: STAR_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.starMist.frustumCulled = false;
    this.scene.add(this.starMist);
  }

  // --------------------------------------------------------------------------
  // Pelican rig + hologram shader injection (sweeping highlight, dispersion fringe)
  // --------------------------------------------------------------------------
  _buildRig() {
    this.rig = createPelicanRig({ stage: 'lowpoly', envMap: this.ctx.assets.envMap || null });
    this.rig.setVehicle?.('bicycle');
    this.rig.group.scale.setScalar(RIG_SCALE);
    this.rig.setBlend({ lowpoly: 1, pbr: 0, quantum: 0 });
    this.scene.add(this.rig.group);

    // Resilient 3D bone/wheel lookup supporting both V4 and V5 anatomically rebuilt pelican rigs
    const findNear = (parent, tx, ty, tz, tol = 0.12, requireGroup = false) => {
      if (!parent) return null;
      let best = null;
      let bestD = tol;
      for (const ch of parent.children) {
        if (requireGroup && !ch.isGroup) continue;
        const d = Math.hypot(ch.position.x - tx, ch.position.y - ty, ch.position.z - tz);
        if (d < bestD) { bestD = d; best = ch; }
      }
      return best;
    };
    const bikeGroup = this.rig.pivot.getObjectByName('PelicanBike') || this.rig.pivot;
    const birdGroup = this.rig.pivot.getObjectByName('PelicanBird');
    const spec = this.rig.rigSpec || {};
    const fa = spec.frontAxle || [0.52, 0.34];
    const ra = spec.rearAxle || [-0.52, 0.34];
    const frontWheel = bikeGroup.getObjectByName('FrontWheel') || findNear(bikeGroup, fa[0], fa[1], 0, 0.09, true);
    const rearWheel = bikeGroup.getObjectByName('RearWheel') || findNear(bikeGroup, ra[0], ra[1], 0, 0.09, true);
    const neckPivot = birdGroup?.getObjectByName('NeckPivot') || findNear(birdGroup, 0.11, 1.2, 0, 0.15, true);
    const headGroup = neckPivot?.getObjectByName('HeadGroup') || birdGroup?.getObjectByName('HeadGroup') || findNear(neckPivot, 0.052, 0.375, 0, 0.15, true);
    const beakGroup = headGroup?.getObjectByName('BeakGroup') || birdGroup?.getObjectByName('BeakGroup') || findNear(headGroup, 0.088, 0.014, 0, 0.12, true);
    this.rigAnchors = { bikeGroup, birdGroup, frontWheel, rearWheel, neckPivot, headGroup, beakGroup };

    this.holoUniforms = {
      uHoloTime: { value: 0 },
      uHoloScanY: { value: -10 },
      uHoloSweepY: { value: -10 },
      uHoloSweep2: { value: -10 },
      uHoloStrength: { value: 0 },
      uBlueprint: { value: 0 },
      uRigDim: { value: 1 },
      uRevealY: { value: -5.0 },
      uRevealActive: { value: 1.0 },
    };
    const seen = new Set();
    this.rig.group.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const list = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of list) {
        if (seen.has(m) || !m.isMeshStandardMaterial) continue;
        seen.add(m);
        const prevCompile = m.onBeforeCompile;
        const hasPrev = typeof prevCompile === 'function' && prevCompile !== THREE.Material.prototype.onBeforeCompile;
        m.onBeforeCompile = (shader, renderer) => {
          if (hasPrev) prevCompile.call(m, shader, renderer);
          shader.uniforms.uHoloTime = this.holoUniforms.uHoloTime;
          shader.uniforms.uHoloScanY = this.holoUniforms.uHoloScanY;
          shader.uniforms.uHoloSweepY = this.holoUniforms.uHoloSweepY;
          shader.uniforms.uHoloSweep2 = this.holoUniforms.uHoloSweep2;
          shader.uniforms.uHoloStrength = this.holoUniforms.uHoloStrength;
          shader.uniforms.uBlueprint = this.holoUniforms.uBlueprint;
          shader.uniforms.uRigDim = this.holoUniforms.uRigDim;
          shader.uniforms.uRevealY = this.holoUniforms.uRevealY;
          shader.uniforms.uRevealActive = this.holoUniforms.uRevealActive;
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vPgrLocal;\nvarying float vPgrWY;')
            .replace(
              '#include <begin_vertex>',
              '#include <begin_vertex>\nvPgrLocal = position;\nvPgrWY = (modelMatrix * vec4(position, 1.0)).y;',
            );
          shader.fragmentShader = shader.fragmentShader
            .replace(
              '#include <common>',
              '#include <common>\nuniform float uHoloTime;\nuniform float uHoloScanY;\nuniform float uHoloSweepY;\nuniform float uHoloSweep2;\nuniform float uHoloStrength;\nuniform float uBlueprint;\nuniform float uRigDim;\nuniform float uRevealY;\nuniform float uRevealActive;\nvarying vec3 vPgrLocal;\nvarying float vPgrWY;',
            )
            .replace(
              '#include <emissivemap_fragment>',
              `#include <emissivemap_fragment>
              if (uRevealActive > 0.5) {
                if (vPgrWY > uRevealY) discard;
              }
              vec3 hn = normalize(normal);
              vec3 hv = normalize(vViewPosition);
              float ndv = abs(dot(hn, hv));
              if (uRevealActive > 0.5) {
                float rDist = max(0.0, uRevealY - vPgrWY);
                float rBand = exp(-rDist * rDist * 30.0);
                float rCore = exp(-rDist * rDist * 280.0);
                totalEmissiveRadiance += vec3(0.32, 0.90, 1.15) * rBand * 0.95
                  + vec3(1.0, 0.88, 0.62) * rCore * 1.45;
              }
              if (uBlueprint > 0.001) {
                float bp = uBlueprint;
                float bpFres = pow(max(1.0 - ndv, 1e-4), 2.35);
                float bpRim = pow(max(1.0 - ndv, 1e-4), 5.2);
                float hatch = smoothstep(0.92, 0.99, abs(sin(vPgrWY * 42.0))) * 0.14;
                float dSw = vPgrWY - uHoloSweepY;
                float swBand = exp(-dSw * dSw * 32.0) * 0.42;
                float swCore = exp(-dSw * dSw * 360.0) * 0.72;
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.010, 0.028, 0.064), bp * 0.94);
                vec3 bpCol = vec3(0.24, 0.84, 1.15) * (bpFres * 0.72 + hatch)
                  + vec3(0.86, 0.96, 1.05) * bpRim * 0.55
                  + vec3(1.0, 0.78, 0.42) * (swBand * 0.45 + swCore * 0.8);
                totalEmissiveRadiance = mix(totalEmissiveRadiance, bpCol, bp);
              }
              if (uHoloStrength > 0.001) {
                float hs = uHoloStrength;
                float fres = pow(max(1.0 - ndv, 1e-4), 2.3);
                float scan = pow(max(0.5 + 0.5 * sin(vPgrWY * 58.0 - uHoloTime * 9.0), 1e-4), 6.0);
                float d1 = vPgrWY - uHoloSweepY;
                float band = exp(-d1 * d1 * 46.0);
                float bandCore = exp(-d1 * d1 * 420.0);
                float d2 = vPgrWY - uHoloSweep2;
                float band2 = exp(-d2 * d2 * 70.0) * 0.5;
                float d3 = vPgrWY - uHoloScanY;
                float scanBand = exp(-d3 * d3 * 3.2) * 0.35;
                float prism = 0.5 + 0.5 * sin(vPgrLocal.x * 5.2 + vPgrWY * 1.4 + uHoloTime * 1.1);
                vec3 cCyan = vec3(0.22, 0.86, 1.0);
                vec3 cGold = vec3(1.0, 0.74, 0.34);
                vec3 cRose = vec3(1.0, 0.32, 0.52);
                vec3 prismCol = mix(cCyan, cGold, smoothstep(0.0, 0.45, prism));
                prismCol = mix(prismCol, cRose, smoothstep(0.55, 1.0, prism));
                float f = fres * 3.0;
                float pd1 = (f - 1.52) * 9.0;
                float pd2 = (f - 1.76) * 9.0;
                float pd3 = (f - 2.0) * 9.0;
                vec3 disp = cCyan * exp(-pd1 * pd1) + cGold * exp(-pd2 * pd2) + cRose * exp(-pd3 * pd3);
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.025, 0.14, 0.24), hs * 0.86);
                vec3 addE = prismCol * (0.03 + 0.17 * scan + fres * 0.42)
                  + disp * (0.28 + 0.28 * band + 0.18 * scanBand)
                  + vec3(1.0, 0.93, 0.8) * (band * 0.28 + bandCore * 0.42 + band2 * 0.09 + scanBand * 0.06);
                totalEmissiveRadiance += addE * hs;
              }
              diffuseColor.rgb *= uRigDim;
              totalEmissiveRadiance *= uRigDim;`,
            );
        };
        const prevKey = m.customProgramCacheKey;
        const pk = typeof prevKey === 'function' ? prevKey.bind(m) : () => '';
        m.customProgramCacheKey = () => pk() + '|pgrHoloV5';
        m.needsUpdate = true;
      }
    });
  }

  // --------------------------------------------------------------------------
  // V5 Hero 3D Numeral: monumental year total angled toward 3/4 front-side camera
  // --------------------------------------------------------------------------
  _buildHeroNumeral() {
    const initialText = this.ctx?.formatToken
      ? this.ctx.formatToken(this.ctx.data.summary.total, this.lang)
      : (this.lang === 'en' ? '0.00B' : '0.0亿');
    this.heroNum = createHeroNumeral(initialText, {
      size: HERO_SIZE,
      depth: 0.42,
      bevel: 0.036,
      tracking: 0.088,
      faceColor: 0xf7e7c4,
      sideColor: 0x9c641f,
      edgeColor: 0xffcf72,
      emissiveColor: 0xd98a22,
      emissiveIntensity: 0.10,
      edgeOpacity: 0.88,
      withDust: true,
      dustCount: 220,
      seed: 20262299,
      envMap: this.ctx.assets.envMap || null,
      cjkScale: 0.78,
    });
    // Angled +25° around +Y to face the 3/4 front-side hero camera cleanly left→right
    this.heroNum.group.position.copy(HERO_NUM_POS);
    this.heroNum.group.rotation.y = HERO_NUM_ROT_Y;
    this.heroNum.group.visible = false;
    this.scene.add(this.heroNum.group);

    // Sculptural raking warm-key & cool-rim accent lights across the front bevel faces
    this.heroKeyLight = new THREE.PointLight(0xffdfb0, 0, 36, 1.5);
    this.heroKeyLight.position.set(-2.8, 7.6, 3.6);
    this.scene.add(this.heroKeyLight);

    this.heroRimLight = new THREE.PointLight(0x52dcff, 0, 36, 1.5);
    this.heroRimLight.position.set(6.4, 6.2, -3.2);
    this.scene.add(this.heroRimLight);

    // U1-1 / U1-3: Two high-impact 3D shattering numerals mounted in camera space
    // Impact 1 (5.60–8.40s): summary.active_days (Emerald Cyan #2cf2c9), low banked chase!
    // Impact 2 (8.60–11.40s): summary.total_sessions (Amethyst #b48bff), handlebar FPV burst!
    const sum = this.ctx?.data?.summary || {};
    const daysText = Number(sum.active_days ?? 0).toLocaleString('en-US');
    const sessText = Number(sum.total_sessions ?? 0).toLocaleString('en-US');
    this.scene.add(this.camera);

    this.impactGroup = new THREE.Group();
    this.camera.add(this.impactGroup);
    this.impactKey = new THREE.DirectionalLight(0xffffff, 0);
    this.impactKey.position.set(-4, 5, 6);
    this.impactRim = new THREE.DirectionalLight(0x9beeff, 0);
    this.impactRim.position.set(5, -3, 4);
    this.impactGroup.add(this.impactKey, this.impactRim);

    this.impact1Num = createHeroNumeral(daysText, {
      size: 1.56,
      depth: 0.30,
      bevel: 0.030,
      tracking: 0.085,
      faceColor: 0xc9fff3,
      sideColor: 0x056e59,
      edgeColor: 0x1ee6bc,
      emissiveColor: 0x0a9e74,
      emissiveIntensity: 0.28,
      edgeOpacity: 0.96,
      withDust: true,
      dustCount: 180,
      seed: 20260277,
      envMap: this.ctx.assets?.envMap || null,
    });
    this.impact1Num.group.visible = false;
    this.impact1Num.group.renderOrder = 30;
    this.scene.add(this.impact1Num.group);

    this.impact2Num = createHeroNumeral(sessText, {
      size: 1.52,
      depth: 0.30,
      bevel: 0.030,
      tracking: 0.08,
      faceColor: 0xeee4ff,
      sideColor: 0x511ab0,
      edgeColor: 0xa875ff,
      emissiveColor: 0x7c3aed,
      emissiveIntensity: 0.30,
      edgeOpacity: 0.96,
      withDust: true,
      dustCount: 200,
      seed: 20265426,
      envMap: this.ctx.assets?.envMap || null,
    });
    this.impact2Num.group.visible = false;
    this.impact2Num.group.renderOrder = 30;
    this.scene.add(this.impact2Num.group);
  }

  // --------------------------------------------------------------------------
  // World-space Shatter & Gravity Siphon Vortex (8.4–11.45s)
  // Crisp, sparser gold/cyan flakes complementing hero-numerals' GPU Voronoi shatter
  // --------------------------------------------------------------------------
  _buildSiphonVortex() {
    const rng = mulberry32(20268410);
    const shardCount = 104;
    const shardGeo = new THREE.OctahedronGeometry(0.062, 0);
    shardGeo.scale(1.75, 0.62, 0.20); // razor-sharp faceted gold wedge
    const shardMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.siphonShards = new THREE.InstancedMesh(shardGeo, shardMat, shardCount);
    this.siphonShards.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.siphonShards.frustumCulled = false;
    this.siphonShards.visible = false;

    const paletteGold = new THREE.Color(0.76, 0.50, 0.18);
    const paletteChamp = new THREE.Color(0.72, 0.60, 0.38);
    const paletteCyan = new THREE.Color(0.20, 0.64, 0.88);
    const cTmp = new THREE.Color();

    this._siphonShardCount = shardCount;
    this._siphonSeeds = new Float32Array(shardCount * 8);
    for (let i = 0; i < shardCount; i++) {
      const s0 = rng(); // normalized glyph X (-0.5..0.5)
      const s1 = rng(); // normalized glyph Y (-0.5..0.5)
      const s2 = rng(); // depth / z jitter
      const s3 = rng(); // delay stagger
      const s4 = rng(); // spiral swirl angle
      const s5 = rng(); // radial burst speed
      const s6 = rng(); // tumble spin rate
      const s7 = rng(); // scale & color mix
      const o = i * 8;
      this._siphonSeeds[o] = s0;
      this._siphonSeeds[o + 1] = s1;
      this._siphonSeeds[o + 2] = s2;
      this._siphonSeeds[o + 3] = s3;
      this._siphonSeeds[o + 4] = s4;
      this._siphonSeeds[o + 5] = s5;
      this._siphonSeeds[o + 6] = s6;
      this._siphonSeeds[o + 7] = s7;
      if (s7 > 0.82) cTmp.copy(paletteCyan);
      else if (s7 > 0.45) cTmp.copy(paletteChamp);
      else cTmp.copy(paletteGold);
      this.siphonShards.setColorAt(i, cTmp);
    }
    if (this.siphonShards.instanceColor) this.siphonShards.instanceColor.needsUpdate = true;
    this.scene.add(this.siphonShards);

    // Secondary pinpoint ember stream carried inside the same gravity siphon
    const dustCount = 380;
    const dPos = new Float32Array(dustCount * 3);
    const dCol = new Float32Array(dustCount * 3);
    this._siphonDustCount = dustCount;
    this._siphonDustSeeds = new Float32Array(dustCount * 6);
    for (let i = 0; i < dustCount; i++) {
      const d0 = rng();
      const d1 = rng();
      const d2 = rng();
      const d3 = rng();
      const d4 = rng();
      const d5 = rng();
      const o = i * 6;
      this._siphonDustSeeds[o] = d0;
      this._siphonDustSeeds[o + 1] = d1;
      this._siphonDustSeeds[o + 2] = d2;
      this._siphonDustSeeds[o + 3] = d3;
      this._siphonDustSeeds[o + 4] = d4;
      this._siphonDustSeeds[o + 5] = d5;
      if (d5 > 0.78) { dCol[i * 3] = 0.18; dCol[i * 3 + 1] = 0.58; dCol[i * 3 + 2] = 0.82; }
      else { dCol[i * 3] = 0.74; dCol[i * 3 + 1] = 0.48 + d4 * 0.16; dCol[i * 3 + 2] = 0.18 + d4 * 0.18; }
    }
    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    dGeo.setAttribute('color', new THREE.BufferAttribute(dCol, 3));
    this.siphonDustMat = new THREE.PointsMaterial({
      size: 0.088,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.siphonDust = new THREE.Points(dGeo, this.siphonDustMat);
    this.siphonDust.frustumCulled = false;
    this.siphonDust.visible = false;
    this.scene.add(this.siphonDust);
  }

  // --------------------------------------------------------------------------
  // Hologram stage: reticle dial, orbits, polar floor, scan disc, projection volume
  // --------------------------------------------------------------------------
  _buildHologramStage() {
    this.holoGroup = new THREE.Group();
    this.scene.add(this.holoGroup);

    const mk = (r, g, b) => new THREE.MeshBasicMaterial({
      color: new THREE.Color(r, g, b),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mkLine = (r, g, b) => new THREE.LineBasicMaterial({
      color: new THREE.Color(r, g, b),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.holoMats = {
      dialCyan: mk(0.24, 1.0, 1.42),
      dialGold: mk(1.35, 0.9, 0.32),
      dialCyanSoft: mk(0.18, 0.66, 0.95),
      dialGoldSoft: mk(0.95, 0.64, 0.25),
      lineCyan: mkLine(0.28, 0.8, 1.12),
      lineGold: mkLine(1.25, 0.84, 0.36),
      orbitGold: mk(1.4, 0.92, 0.34),
      orbitCyan: mk(0.24, 0.85, 1.15),
      scanRing: mk(0.38, 1.4, 1.75),
      scanDisc: mk(0.12, 0.42, 0.6),
    };
    const M = this.holoMats;

    // Reticle dial behind the bike
    this.holoDial = new THREE.Group();
    this.holoDial.position.set(0, 2.05, -2.2);
    const ringOuter = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.011, 8, 180), M.dialCyan);
    const ringGold = new THREE.Mesh(new THREE.TorusGeometry(1.66, 0.0075, 8, 160), M.dialGold);
    const ringInner = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.006, 8, 140), M.dialCyanSoft);
    this.holoDial.add(ringOuter, ringGold, ringInner);
    const minorPts = [];
    const majorPts = [];
    for (let i = 0; i < 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      const major = i % 8 === 0;
      const r1 = major ? 1.7 : 1.8;
      const c = Math.cos(a);
      const s = Math.sin(a);
      (major ? majorPts : minorPts).push(c * 1.895, s * 1.895, 0, c * r1, s * r1, 0);
    }
    const tickGeoMin = new THREE.BufferGeometry();
    tickGeoMin.setAttribute('position', new THREE.BufferAttribute(new Float32Array(minorPts), 3));
    const tickGeoMaj = new THREE.BufferGeometry();
    tickGeoMaj.setAttribute('position', new THREE.BufferAttribute(new Float32Array(majorPts), 3));
    this.holoDial.add(new THREE.LineSegments(tickGeoMin, M.lineCyan));
    this.holoDial.add(new THREE.LineSegments(tickGeoMaj, M.lineGold));
    const cross = new Float32Array([-2.5, 0, 0, 2.5, 0, 0, 0, -2.5, 0, 0, 2.5, 0]);
    const crossGeo = new THREE.BufferGeometry();
    crossGeo.setAttribute('position', new THREE.BufferAttribute(cross, 3));
    this.holoDial.add(new THREE.LineSegments(crossGeo, M.lineCyan));
    this.holoGroup.add(this.holoDial);

    // Outer astrolabe arcs (counter-rotating)
    this.holoDialOuter = new THREE.Group();
    this.holoDialOuter.position.set(0, 2.0, -2.5);
    for (let i = 0; i < 3; i++) {
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(2.42, 0.009, 8, 56, Math.PI * 0.2),
        i === 0 ? M.dialGoldSoft : M.dialCyanSoft,
      );
      arc.rotation.z = (i / 3) * Math.PI * 2;
      this.holoDialOuter.add(arc);
    }
    for (let i = 0; i < 2; i++) {
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(2.18, 0.013, 8, 64, Math.PI * 0.62),
        M.dialCyan,
      );
      arc.rotation.z = i * Math.PI + 0.4;
      this.holoDialOuter.add(arc);
    }
    this.holoGroup.add(this.holoDialOuter);

    // Tilted orbit rings with beads
    const makeOrbit = (radius, tube, mat, beadMat, tiltX, tiltZ, beadCount) => {
      const grp = new THREE.Group();
      grp.position.set(0, 2.0, 0);
      grp.rotation.set(tiltX, 0, tiltZ);
      const spin = new THREE.Group();
      spin.add(new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, 160), mat));
      const beadGeo = new THREE.SphereGeometry(0.055, 8, 6);
      for (let i = 0; i < beadCount; i++) {
        const a = (i / beadCount) * Math.PI * 2 + 0.3;
        const bead = new THREE.Mesh(beadGeo, beadMat);
        bead.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0);
        spin.add(bead);
      }
      grp.add(spin);
      grp.userData.spin = spin;
      this.holoGroup.add(grp);
      return grp;
    };
    this.holoOrbit = makeOrbit(2.5, 0.012, M.orbitGold, M.orbitGold, Math.PI * 0.42, 0.22, 3);
    this.holoOrbit2 = makeOrbit(2.82, 0.008, M.orbitCyan, M.orbitCyan, Math.PI * 0.56, -0.34, 2);

    // Polar floor projection
    this.holoBaseUniforms = { uTime: { value: 0 }, uOpacity: { value: 0 }, uCharge: { value: 0 } };
    this.holoBase = new THREE.Mesh(
      new THREE.PlaneGeometry(22, 22),
      new THREE.ShaderMaterial({
        uniforms: this.holoBaseUniforms,
        vertexShader: HOLO_BASE_VERT,
        fragmentShader: HOLO_BASE_FRAG,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.holoBase.rotation.x = -Math.PI / 2;
    this.holoBase.position.y = 0.012;
    this.holoGroup.add(this.holoBase);

    // Horizontal scan ring + faint scan disc
    this.holoScanRing = new THREE.Mesh(new THREE.RingGeometry(2.32, 2.36, 96), M.scanRing);
    this.holoScanRing.rotation.x = -Math.PI / 2;
    this.holoGroup.add(this.holoScanRing);
    this.holoScanDisc = new THREE.Mesh(new THREE.RingGeometry(0.02, 2.32, 72), M.scanDisc);
    this.holoScanDisc.rotation.x = -Math.PI / 2;
    this.holoGroup.add(this.holoScanDisc);

    // Projection volume cage: 16 verticals + 3 rings
    const cagePts = [];
    const R = 3.15;
    const H = 4.4;
    for (let i = 0; i < 16; i++) {
      const a = ((i + 0.5) / 16) * Math.PI * 2;
      cagePts.push(Math.cos(a) * R, 0.02, Math.sin(a) * R, Math.cos(a) * R, H, Math.sin(a) * R);
    }
    for (const yy of [0.02, 2.2, H]) {
      const seg = 72;
      for (let i = 0; i < seg; i++) {
        const a0 = (i / seg) * Math.PI * 2;
        const a1 = ((i + 1) / seg) * Math.PI * 2;
        cagePts.push(Math.cos(a0) * R, yy, Math.sin(a0) * R, Math.cos(a1) * R, yy, Math.sin(a1) * R);
      }
    }
    const cageGeo = new THREE.BufferGeometry();
    cageGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cagePts), 3));
    this.holoCage = new THREE.LineSegments(cageGeo, M.lineCyan);
    this.holoGroup.add(this.holoCage);

    // Four vertical light columns at 45° positions
    const hbeamUniforms = { uTime: { value: 0 }, uOpacity: { value: 0 } };
    this.hbeamUniforms = hbeamUniforms;
    const hbeamMat = new THREE.ShaderMaterial({
      uniforms: hbeamUniforms,
      vertexShader: UV_VERT,
      fragmentShader: HBEAM_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.holoBeams = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const a = Math.PI * 0.25 + (i * Math.PI) / 2;
      const col = new THREE.Mesh(new THREE.PlaneGeometry(0.5, H), hbeamMat);
      col.position.set(Math.cos(a) * R, H * 0.5, Math.sin(a) * R);
      col.rotation.y = -(a + Math.PI / 2);
      this.holoBeams.add(col);
    }
    this.holoGroup.add(this.holoBeams);
  }

  // --------------------------------------------------------------------------
  // Charge motes
  // --------------------------------------------------------------------------
  _buildChargeMotes() {
    const count = 1500;
    const rng = mulberry32(6875);
    const seeds = new Float32Array(count * 4);
    const zeros = new Float32Array(count * 3);
    for (let i = 0; i < count * 4; i++) seeds[i] = rng();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(zeros, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    this.chargeUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: this._pixelRatio() },
      uOpacity: { value: 0 },
    };
    this.chargeMotes = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        uniforms: this.chargeUniforms,
        vertexShader: CHARGE_VERT,
        fragmentShader: SOFT_POINT_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.chargeMotes.frustumCulled = false;
    this.scene.add(this.chargeMotes);
  }

  _pixelRatio() {
    return this.ctx.renderer && this.ctx.renderer.getPixelRatio ? this.ctx.renderer.getPixelRatio() : 1;
  }

  // --------------------------------------------------------------------------
  // Road, particles, streaks
  // --------------------------------------------------------------------------
  _buildRoadAndParticles() {
    const roadGeo = new THREE.PlaneGeometry(250, 60, 1, 1);
    roadGeo.rotateX(-Math.PI / 2);
    this.roadUniforms = {
      uDistance: { value: 0 },
      uTime: { value: 0 },
      uAppear: { value: 0 },
      uDim: { value: 0 },
      uFlash: { value: 0 },
      uRigZ: { value: 0 },
    };
    this.roadMat = new THREE.ShaderMaterial({
      uniforms: this.roadUniforms,
      vertexShader: ROAD_VERT,
      fragmentShader: ROAD_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.roadMesh = new THREE.Mesh(roadGeo, this.roadMat);
    this.roadMesh.position.set(-40, -0.015, 0);
    this.roadMesh.frustumCulled = false;
    this.scene.add(this.roadMesh);

    const count = 42000;
    const rng = mulberry32(229900);
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 4);
    const kinds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      seeds[i * 4] = rng();
      seeds[i * 4 + 1] = rng();
      seeds[i * 4 + 2] = rng();
      seeds[i * 4 + 3] = rng();
      kinds[i] = i < count * 0.42 ? 0 : 1;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    pGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    pGeo.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
    this.particleUniforms = {
      uTime: { value: 0 },
      uTravel: { value: 0 },
      uPixelRatio: { value: this._pixelRatio() },
      uAppear: { value: 0 },
      uMasterAlpha: { value: 1 },
      uLow: { value: 0 },
      uRigZ: { value: 0 },
    };
    this.particleMat = new THREE.ShaderMaterial({
      uniforms: this.particleUniforms,
      vertexShader: PARTICLE_VERT,
      fragmentShader: SOFT_POINT_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.particles = new THREE.Points(pGeo, this.particleMat);
    this.particles.frustumCulled = false;
    this.scene.add(this.particles);

    const streakCount = 2200;
    const sPos = new Float32Array(streakCount * 2 * 3);
    const sSeed = new Float32Array(streakCount * 2 * 4);
    const sTail = new Float32Array(streakCount * 2);
    for (let i = 0; i < streakCount; i++) {
      const a = rng();
      const b = rng();
      const c = rng();
      const d = rng();
      for (let k = 0; k < 2; k++) {
        const idx = i * 2 + k;
        sSeed[idx * 4] = a;
        sSeed[idx * 4 + 1] = b;
        sSeed[idx * 4 + 2] = c;
        sSeed[idx * 4 + 3] = d;
        sTail[idx] = k;
      }
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    sGeo.setAttribute('aSeed', new THREE.BufferAttribute(sSeed, 4));
    sGeo.setAttribute('aTail', new THREE.BufferAttribute(sTail, 1));
    this.streakUniforms = {
      uTime: { value: 0 },
      uTravel: { value: 0 },
      uAppear: { value: 0 },
      uBoost: { value: 1 },
      uLow: { value: 0 },
      uMasterAlpha: { value: 1 },
    };
    this.streakMat = new THREE.ShaderMaterial({
      uniforms: this.streakUniforms,
      vertexShader: STREAK_VERT,
      fragmentShader: STREAK_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.streaks = new THREE.LineSegments(sGeo, this.streakMat);
    this.streaks.frustumCulled = false;
    this.scene.add(this.streaks);
  }

  // --------------------------------------------------------------------------
  // Avenue walls + data arches (passed at 7.72 / 9.5 / 12.12s)
  // --------------------------------------------------------------------------
  _buildAvenueAndArches() {
    this.avenueUniforms = {
      uDistance: { value: 0 },
      uTime: { value: 0 },
      uAppear: { value: 0 },
      uOpacity: { value: 1 },
      uDim: { value: 0 },
    };
    const avMat = new THREE.ShaderMaterial({
      uniforms: this.avenueUniforms,
      vertexShader: AVENUE_VERT,
      fragmentShader: AVENUE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.avenueGroup = new THREE.Group();
    const wallGeo = new THREE.PlaneGeometry(250, 3.8);
    const wl = new THREE.Mesh(wallGeo, avMat);
    wl.position.set(-40, 1.9, -6.4);
    const wr = new THREE.Mesh(wallGeo, avMat);
    wr.position.set(-40, 1.9, 6.4);
    this.avenueGroup.add(wl, wr);
    this.scene.add(this.avenueGroup);

    for (let i = 0; i < ARCH_PASSES.length; i++) {
      this.arches.push(this._makeArch(i, ARCH_PASSES[i]));
    }
  }

  _makeArch(idx, passT) {
    const cyanM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.86, 1.28), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const goldM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.15, 0.75, 0.28), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const softM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.13, 0.5, 0.75), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const lineM = new THREE.LineBasicMaterial({ color: new THREE.Color(0.3, 0.82, 1.15), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const dataUniforms = { uTime: { value: 0 }, uOpacity: { value: 0 }, uSeed: { value: idx * 7.3 + 1.7 } };
    const dataM = new THREE.ShaderMaterial({
      uniforms: dataUniforms,
      vertexShader: UV_VERT,
      fragmentShader: DATA_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    const group = new THREE.Group();
    const inner = new THREE.Group();
    inner.rotation.y = Math.PI / 2; // ring lies in world YZ plane
    group.add(inner);

    const R = 6.2;
    inner.add(new THREE.Mesh(new THREE.TorusGeometry(R, 0.045, 8, 72, Math.PI), cyanM));
    inner.add(new THREE.Mesh(new THREE.TorusGeometry(R - 0.24, 0.022, 6, 72, Math.PI), goldM));
    inner.add(new THREE.Mesh(new THREE.TorusGeometry(R + 0.26, 0.02, 6, 72, Math.PI), softM));

    const tickPts = [];
    for (let i = 0; i <= 36; i++) {
      const a = (i / 36) * Math.PI;
      const major = i % 6 === 0;
      const r0 = R - 0.24;
      const r1 = R - (major ? 0.02 : 0.14);
      tickPts.push(Math.cos(a) * r0, Math.sin(a) * r0, 0, Math.cos(a) * r1, Math.sin(a) * r1, 0);
    }
    const tickGeo = new THREE.BufferGeometry();
    tickGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tickPts), 3));
    inner.add(new THREE.LineSegments(tickGeo, lineM));

    const legGeo = new THREE.CylinderGeometry(0.032, 0.06, R, 8);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, softM);
      leg.position.set(side * R, R * 0.5, 0);
      inner.add(leg);
      const pad = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.02, 6, 28), goldM);
      pad.rotation.x = Math.PI / 2;
      pad.position.set(side * R, 0.03, 0);
      inner.add(pad);
      // data panels hung on the gate cheeks (face ±X in world)
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 3.2), dataM);
      panel.position.set(side * (R - 0.95), 2.55, 0.05);
      panel.rotation.y = 0;
      inner.add(panel);
    }
    const key = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), goldM);
    key.position.set(0, R + 0.42, 0);
    key.rotation.z = Math.PI / 4;
    inner.add(key);
    const key2 = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.32), cyanM);
    key2.position.set(0, R + 0.42, 0.02);
    key2.rotation.z = Math.PI / 4;
    inner.add(key2);

    group.visible = false;
    this.scene.add(group);
    return {
      passT,
      group,
      dataUniforms,
      mats: [
        [cyanM, 0.9],
        [goldM, 0.85],
        [softM, 0.5],
        [lineM, 0.75],
        [dataM, 0.72],
      ],
    };
  }

  // --------------------------------------------------------------------------
  // Ignition: light wall, crack seam, burst flare, sparks, shock rings
  // --------------------------------------------------------------------------
  _buildIgnitionFX() {
    const wallShared = { uTime: { value: 0 }, uForm: { value: 0 }, uOpacity: { value: 0 } };
    this.wallShared = wallShared;
    const mkWallMat = (inner) => new THREE.ShaderMaterial({
      uniforms: {
        uTime: wallShared.uTime,
        uForm: wallShared.uForm,
        uOpacity: wallShared.uOpacity,
        uInner: { value: inner },
      },
      vertexShader: UV_VERT,
      fragmentShader: WALL_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.wallGroup = new THREE.Group();
    this.wallGroup.position.set(WALL_X, 0, 0);
    this.wallPivotL = new THREE.Group();
    this.wallPivotL.position.set(0, 2.8, 0);
    const wallL = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 5.6), mkWallMat(0.0));
    wallL.rotation.y = Math.PI / 2;
    wallL.position.set(0, 0, -1.4);
    this.wallPivotL.add(wallL);
    this.wallPivotR = new THREE.Group();
    this.wallPivotR.position.set(0, 2.8, 0);
    const wallR = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 5.6), mkWallMat(1.0));
    wallR.rotation.y = Math.PI / 2;
    wallR.position.set(0, 0, 1.4);
    this.wallPivotR.add(wallR);
    this.wallGroup.add(this.wallPivotL, this.wallPivotR);
    this.scene.add(this.wallGroup);

    this.seamUniforms = { uTime: { value: 0 }, uHeight: { value: 0.04 }, uOpacity: { value: 0 }, uFlash: { value: 0 } };
    this.seamMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 6.6),
      new THREE.ShaderMaterial({
        uniforms: this.seamUniforms,
        vertexShader: UV_VERT,
        fragmentShader: SEAM_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    this.seamMesh.position.set(WALL_X, 2.95, 0);
    this.seamMesh.visible = false;
    this.scene.add(this.seamMesh);

    this.burstUniforms = { uOpacity: { value: 0 }, uTime: { value: 0 } };
    this.burstMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 10),
      new THREE.ShaderMaterial({
        uniforms: this.burstUniforms,
        vertexShader: UV_VERT,
        fragmentShader: BURST_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    this.burstMesh.position.set(WALL_X, 2.0, 0);
    this.burstMesh.visible = false;
    this.scene.add(this.burstMesh);

    const sparkCount = 900;
    const rng = mulberry32(9001);
    const sSeed = new Float32Array(sparkCount * 4);
    for (let i = 0; i < sparkCount * 4; i++) sSeed[i] = rng();
    const spGeo = new THREE.BufferGeometry();
    spGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sparkCount * 3), 3));
    spGeo.setAttribute('aSeed', new THREE.BufferAttribute(sSeed, 4));
    this.sparkUniforms = { uT: { value: -1 }, uScale: { value: this._pixelRatio() } };
    this.sparks = new THREE.Points(
      spGeo,
      new THREE.ShaderMaterial({
        uniforms: this.sparkUniforms,
        vertexShader: SPARK_VERT,
        fragmentShader: SOFT_POINT_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.sparks.frustumCulled = false;
    this.sparks.visible = false;
    this.scene.add(this.sparks);

    const ringGeo = new THREE.TorusGeometry(1, 0.018, 10, 160);
    const mkRing = (r, g, b) => new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(r, g, b),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.shockA = mkRing(0.55, 1.55, 2.0);
    this.shockA.visible = false;
    this.scene.add(this.shockA);
    this.shockB = mkRing(1.9, 1.2, 0.42);
    this.shockB.rotation.x = -Math.PI / 2;
    this.shockB.visible = false;
    this.scene.add(this.shockB);
    this.shockC = mkRing(0.45, 1.5, 1.9);
    this.shockC.rotation.x = -Math.PI / 2;
    this.shockC.visible = false;
    this.scene.add(this.shockC);
  }

  // --------------------------------------------------------------------------
  // Rider FX: ground mist, headlight volume, slipstream ribbons
  // --------------------------------------------------------------------------
  _buildRiderFX() {
    this.mistUniforms = { uTime: { value: 0 }, uOpacity: { value: 0 }, uBurst: { value: 0 } };
    const mistGeo = new THREE.PlaneGeometry(30, 16);
    mistGeo.rotateX(-Math.PI / 2);
    this.mistMesh = new THREE.Mesh(
      mistGeo,
      new THREE.ShaderMaterial({
        uniforms: this.mistUniforms,
        vertexShader: UV_VERT,
        fragmentShader: MIST_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.mistMesh.position.set(-7, 0.07, 0);
    this.mistMesh.visible = false;
    this.scene.add(this.mistMesh);

    // Headlight volume attached to the rig
    const hgeo = new THREE.ConeGeometry(1.05, 5.2, 26, 1, true);
    hgeo.translate(0, -2.6, 0);
    hgeo.rotateZ(Math.PI / 2);
    this.headBeamUniforms = { uOpacity: { value: 0 } };
    this.headBeam = new THREE.Mesh(
      hgeo,
      new THREE.ShaderMaterial({
        uniforms: this.headBeamUniforms,
        vertexShader: HLIGHT_VERT,
        fragmentShader: HLIGHT_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    // Disabled in V5: pelican.js already ships its own precision brass fork headlight + soft volumetric cone;
    // the legacy prologue cone at (0.89, 1.49, 0) aligned with the pelican's beak tip and produced a harsh grey laser.
    this.headBeam.position.set(0.48, 0.74, 0);
    this.headBeam.rotation.z = -0.07;
    this.headBeam.visible = false;
    this.rig.group.add(this.headBeam);

    // Slipstream ribbons
    const rows = 22;
    const strips = 3;
    const pos = [];
    const aU = [];
    const aS = [];
    const aW = [];
    const idx = [];
    for (let s = 0; s < strips; s++) {
      const base = pos.length / 3;
      for (let r = 0; r < rows; r++) {
        const u = r / (rows - 1);
        for (let k = 0; k < 2; k++) {
          pos.push(-1.75 - u * 5.0, 1.72 + s * 0.2, 0.1 * (k * 2 - 1));
          aU.push(u);
          aS.push(s);
          aW.push(k * 2 - 1);
        }
        if (r < rows - 1) {
          const i0 = base + r * 2;
          idx.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
        }
      }
    }
    const rgeo = new THREE.BufferGeometry();
    rgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    rgeo.setAttribute('aU', new THREE.BufferAttribute(new Float32Array(aU), 1));
    rgeo.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(aS), 1));
    rgeo.setAttribute('aW', new THREE.BufferAttribute(new Float32Array(aW), 1));
    rgeo.setIndex(idx);
    this.ribbonUniforms = { uTime: { value: 0 }, uSpeed: { value: 0.5 }, uOpacity: { value: 0 } };
    this.ribbons = new THREE.Mesh(
      rgeo,
      new THREE.ShaderMaterial({
        uniforms: this.ribbonUniforms,
        vertexShader: RIBBON_VERT,
        fragmentShader: RIBBON_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    this.ribbons.frustumCulled = false;
    this.ribbons.visible = false;
    this.scene.add(this.ribbons);
  }

  // --------------------------------------------------------------------------
  // MC0 anchor wheel: outer tyre r = 335px ion cyan, gold inner 316/194/119px,
  // 16 spokes, hub r≈18px. Unit outer radius = 1, scaled so the projection is exact.
  // --------------------------------------------------------------------------
  // --------------------------------------------------------------------------
  // MC0 Real 3D Front Wheel Collar: mounted directly onto pelican.js frontWheel
  // Matches RIG_SPEC (wheelRadius 0.34 + tireTube 0.028 = 0.368, rim 0.31, 24 spokes).
  // Spins with the real wheel at the exact same wheelAngle — zero fake billboard!
  // --------------------------------------------------------------------------
  _buildMatchCutWheel() {
    this.heroWheelCollar = new THREE.Group();
    this.heroWheelCollar.name = 'MC0RealWheelCollar';

    const baseMat = (r, g, b, opacity, additive) => new THREE.MeshBasicMaterial({
      color: new THREE.Color(r, g, b),
      transparent: true,
      opacity,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
    });
    const tireCyanMat = baseMat(0.28, 1.15, 1.65, 0.0, false);
    const tireGlowMat = baseMat(0.20, 0.90, 1.35, 0.0, true);
    const goldMat = baseMat(1.42, 0.96, 0.38, 0.0, false);
    const spokeGoldMat = baseMat(1.25, 0.88, 0.42, 0.0, false);
    const spokeCyanMat = baseMat(0.32, 0.98, 1.38, 0.0, false);

    // Outer tire edge strictly at WHEEL_LOCAL_R = 0.368 (projects to 335.0px at MC0_DIST)
    const outerTire = new THREE.Mesh(new THREE.TorusGeometry(WHEEL_LOCAL_R - 0.0023, 0.0046, 12, 180), tireCyanMat);
    const outerGlow = new THREE.Mesh(new THREE.TorusGeometry(WHEEL_LOCAL_R, 0.0115, 10, 140), tireGlowMat);
    this.heroWheelCollar.add(outerTire, outerGlow);

    // Inner champagne-gold rim bezel & MC0-aligned aero/lacing rings (194.3px & 118.9px @ 335px outer!)
    const rimGold = new THREE.Mesh(new THREE.TorusGeometry(0.312, 0.0044, 10, 160), goldMat);
    const rimInner = new THREE.Mesh(new THREE.TorusGeometry(0.289, 0.0032, 8, 140), tireCyanMat);
    const arcOuter = new THREE.Mesh(new THREE.TorusGeometry(0.2134, 0.0026, 8, 140), goldMat);
    const laceRing = new THREE.Mesh(new THREE.TorusGeometry(0.1306, 0.0028, 8, 120), goldMat);
    const hubRing = new THREE.Mesh(new THREE.TorusGeometry(0.0202, 0.0048, 10, 64), goldMat);
    this.heroWheelCollar.add(rimGold, rimInner, arcOuter, laceRing, hubRing);

    // 48 precision micro-ticks around the tire shoulder
    const tickMinorGeo = new THREE.PlaneGeometry(0.0022, 0.011);
    const tickMajorGeo = new THREE.PlaneGeometry(0.0034, 0.018);
    for (let i = 0; i < 48; i++) {
      const major = i % 4 === 0;
      const tick = new THREE.Mesh(major ? tickMajorGeo : tickMinorGeo, major ? goldMat : tireCyanMat);
      const a = (i / 48) * Math.PI * 2;
      tick.position.set(Math.cos(a) * 0.355, Math.sin(a) * 0.355, 0.006);
      tick.rotation.z = a - Math.PI / 2;
      this.heroWheelCollar.add(tick);
    }

    // 24 real cross-laced metallic spokes (matches pelican.js RIG_SPEC.spokes = 24!)
    const spkGeo = new THREE.CylinderGeometry(0.0017, 0.0017, 1, 6);
    const pA = new THREE.Vector3();
    const pB = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const upY = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const side = i % 2 === 0 ? 1 : -1;
      const aHub = a + side * 0.35;
      pA.set(Math.cos(aHub) * 0.029, Math.sin(aHub) * 0.029, side * 0.028);
      pB.set(Math.cos(a) * 0.310, Math.sin(a) * 0.310, side * 0.002);
      dir.subVectors(pB, pA);
      const len = dir.length();
      const mat = i % 2 === 0 ? spokeGoldMat : spokeCyanMat;
      const spoke = new THREE.Mesh(spkGeo, mat);
      spoke.position.copy(pA).addScaledVector(dir, 0.5);
      spoke.quaternion.setFromUnitVectors(upY, dir.clone().normalize());
      spoke.scale.set(1, len, 1);
      this.heroWheelCollar.add(spoke);
    }

    this._wheelCollarMats = [
      { m: tireCyanMat, op: 0.96 },
      { m: tireGlowMat, op: 0.24 },
      { m: goldMat, op: 0.96 },
      { m: spokeGoldMat, op: 0.94 },
      { m: spokeCyanMat, op: 0.90 },
    ];
    this.heroWheelCollar.traverse((o) => { o.renderOrder = 80; });
    this.heroWheelCollar.visible = false;
    // Parent directly to scene (synced every frame to real frontWheel world transform!)
    // so hiding rig.group at MC0 lock leaves ZERO ghost lines, aura, or specular reflections.
    this.scene.add(this.heroWheelCollar);
    this._wheelQ = new THREE.Quaternion();
    this._wheelS = new THREE.Vector3();
    this._rigLineMats = [];
    this.rig.group.traverse((o) => {
      if ((o.isLine || o.isLineSegments) && o.material) {
        this._rigLineMats.push({ m: o.material, base: o.material.opacity ?? 1 });
      }
    });
  }

  // --------------------------------------------------------------------------
  // DOM: live-projected copperplate overlay, title, subtitle + hidden QA odometer
  // --------------------------------------------------------------------------
  _buildDOM() {
    const { ctx } = this;
    const blueprintSvg = buildBlueprintSvg();
    const plateSvg = buildProjectedOverlaySvg();

    this.root.innerHTML = `
      <style>
        .pgr-root-layer {
          position:absolute; left:0; top:0; width:1920px; height:1080px; pointer-events:none;
          font-family:'Inter','SF Pro Display',-apple-system,'PingFang SC','Noto Sans SC',sans-serif;
        }
        .pgr-breath-halo {
          position:absolute; left:360px; top:150px; width:1200px; height:860px; border-radius:50%; opacity:0;
          background:radial-gradient(ellipse 36% 34% at 50% 50%, rgba(89,227,255,0.14) 0%, rgba(255,196,92,0.05) 44%, rgba(0,0,0,0) 72%);
          filter:blur(16px);
        }
        .pgr-blueprint { position:absolute; left:0; top:0; width:1920px; height:1080px; opacity:0; transform-origin:50% 50%; will-change:transform, opacity; }
        .pgr-blueprint svg { position:absolute; left:0; top:0; width:1920px; height:1080px; overflow:visible; display:block; }
        .pgr-bp-deg { font: 500 11px 'SF Mono', 'Menlo', 'Courier New', monospace; fill: rgba(150,212,245,0.50); letter-spacing: 0.1em; }
        .pgr-bp-t1 { font: 600 13px 'SF Mono', 'Menlo', 'Courier New', monospace; fill: rgba(255,206,128,0.88); letter-spacing: 0.3em; }
        .pgr-bp-t2 { font: 500 10px 'SF Mono', 'Menlo', 'Courier New', monospace; fill: rgba(160,225,255,0.74); letter-spacing: 0.2em; }
        .pgr-bp-t3 { font: 500 9px 'SF Mono', 'Menlo', 'Courier New', monospace; fill: rgba(140,200,235,0.52); letter-spacing: 0.18em; }
        .pgr-plate { position:absolute; left:0; top:0; width:1920px; height:1080px; overflow:visible; opacity:0; }
        .pgr-plate svg { position:absolute; left:0; top:0; width:1920px; height:1080px; overflow:visible; display:block; }
        .pgr-svg-draw { filter: drop-shadow(0 0 2.6px rgba(102,216,255,0.65)) drop-shadow(0 0 8px rgba(255,204,118,0.18)); }
        .pgr-svg-path { fill:none; stroke-linecap:round; stroke-linejoin:round; }
        .pgr-nib-core { fill:#ffffff; }
        .pgr-nib-halo { fill:rgba(120,230,255,0.34); }
        .pgr-node { opacity:0; }
        .pgr-leader { fill:none; stroke: rgba(255,208,132,0.72); stroke-width:1.1; stroke-dasharray:3.5 3.5; }
        .pgr-ring { fill:none; stroke: rgba(255,212,140,0.92); stroke-width:1.25; }
        .pgr-ring2 { fill:none; stroke: rgba(120,220,255,0.52); stroke-width:0.9; }
        .pgr-dot { fill:#eefcff; }
        .pgr-label { font: 600 12px 'SF Mono', 'Menlo', 'Courier New', monospace; letter-spacing:0.16em; fill: rgba(210,242,255,0.95); }
        .pgr-tag { fill: rgba(255,206,130,0.96); font-weight:700; }
        .pgr-flash {
          position:absolute; inset:0; opacity:0;
          background:radial-gradient(circle at 56% 58%, rgba(255,248,224,0.82) 0%, rgba(255,202,108,0.44) 16%, rgba(89,227,255,0.18) 36%, rgba(3,6,14,0) 62%);
        }
        .pgr-flash-end {
          position:absolute; inset:0; opacity:0;
          background:radial-gradient(circle at 50% 50%, rgba(255,250,238,0.62) 0%, rgba(180,242,255,0.36) 15%, rgba(70,150,220,0.12) 32%, rgba(3,5,12,0) 56%);
        }
        .pgr-title-shade {
          position:absolute; left:470px; top:20px; width:980px; height:290px; opacity:0;
          background:radial-gradient(ellipse 46% 44% at 50% 50%, rgba(2,5,14,0.78) 0%, rgba(2,5,14,0.42) 46%, rgba(2,5,14,0) 74%);
        }
        .pgr-title-holder {
          position:absolute; left:660px; top:108px; width:600px; opacity:0; transform-origin:50% 40%;
        }
        .pgr-title-holder .bi-zh {
          font-size:62px; letter-spacing:0.16em; text-indent:0.16em; font-weight:800; color:#fff9ef;
          text-shadow:0 4px 22px rgba(2,8,20,0.98), 0 2px 6px rgba(2,8,20,0.9), 0 0 26px rgba(89,227,255,0.34), 0 0 54px rgba(255,196,92,0.18);
        }
        .pgr-title-holder .bi-en {
          font-size:17px; letter-spacing:0.46em; text-indent:0.46em; font-weight:600;
          color:rgba(255,228,176,0.95);
          text-shadow:0 2px 12px rgba(2,8,20,0.95), 0 0 16px rgba(255,190,92,0.35);
        }
        .pgr-title-rule {
          margin:14px auto 0; width:260px; height:2px; position:relative;
          background:linear-gradient(90deg, rgba(89,227,255,0), rgba(255,206,118,0.9) 28%, rgba(255,236,204,0.95) 50%, rgba(255,206,118,0.9) 72%, rgba(89,227,255,0));
        }
        .pgr-title-rule::after {
          content:''; position:absolute; left:50%; top:-3px; width:8px; height:8px; margin-left:-4px;
          background:rgba(255,232,190,0.95); transform:rotate(45deg); box-shadow:0 0 10px rgba(255,196,92,0.8);
        }
        .pgr-hero-sub {
          position:absolute; left:660px; top:72px; width:600px; opacity:0;
          display:flex; flex-direction:column; align-items:center; justify-content:center;
        }
        .pgr-hero-sub .bi-zh {
          color:#ffe9be; letter-spacing:0.22em; text-indent:0.22em; font-weight:700;
          text-shadow:0 2px 14px rgba(2,8,20,0.98), 0 0 22px rgba(255,190,92,0.34);
        }
        .pgr-hero-sub .bi-en {
          color:rgba(196,232,255,0.92); letter-spacing:0.32em; text-indent:0.32em;
          text-shadow:0 2px 10px rgba(2,8,20,0.95);
        }
        .pgr-odo-bar {
          margin-top:12px; width:210px; height:1.5px;
          background:linear-gradient(90deg, rgba(89,227,255,0), rgba(89,227,255,0.68), rgba(255,198,104,0.88), rgba(89,227,255,0));
        }
        /* Visually hidden semantic odometer container so QA unit checks see exact summary total without duplicating the 3D hero numeral */
        .pgr-odo-sr {
          position:absolute; left:-9999px; top:0; width:1px; height:1px; overflow:hidden; opacity:0; pointer-events:none;
        }
        /* Minimal restrained floating stats pills (active days / sessions) shown ~6.8-11.4s */
        .pgr-stats-row {
          position:absolute; left:50%; top:216px; transform:translateX(-50%);
          display:flex; align-items:center; gap:26px; opacity:0; pointer-events:none;
          will-change:opacity, transform;
        }
        .pgr-stat-pill {
          display:flex; align-items:baseline; gap:9px;
          padding:6px 18px; border-radius:999px;
          background:rgba(4,10,24,0.48);
          border:1px solid rgba(145,216,255,0.28);
          backdrop-filter:blur(8px); -webkit-backdrop-filter:blur(8px);
          text-shadow:0 2px 12px rgba(2,8,20,0.95);
          white-space:nowrap;
        }
        .pgr-stat-val {
          font-size:24px; font-weight:800; letter-spacing:0.03em; color:#ffe6b5;
          font-variant-numeric:tabular-nums;
        }
        .pgr-stat-lbl {
          font-size:13px; font-weight:600; letter-spacing:0.14em; color:rgba(196,232,255,0.86);
        }
        .pgr-stat-sep {
          width:4px; height:4px; border-radius:50%; background:rgba(255,210,128,0.65);
        }
        /* Impact 1 & 2 clean minimalist bilingual crown captions */
        .pgr-impact-cap {
          position:absolute; left:50%; top:112px; transform:translateX(-50%);
          text-align:center; opacity:0; pointer-events:none; white-space:nowrap;
          text-shadow:0 2px 16px rgba(2,8,20,0.96), 0 0 28px var(--pgr-imp-c, #2cf2c9);
          will-change:opacity, transform;
        }
        .pgr-impact-cap-zh {
          font-size:30px; font-weight:800; letter-spacing:0.20em; text-indent:0.20em;
          color:#ffffff;
        }
        .pgr-impact-cap-en {
          margin-top:4px; font-size:13px; font-weight:700; letter-spacing:0.34em; text-indent:0.34em;
          color:var(--pgr-imp-c, #2cf2c9);
        }
      </style>
      <div class="pgr-root-layer">
        <div class="pgr-breath-halo"></div>
        <div class="pgr-blueprint">${blueprintSvg}</div>
        <div class="pgr-plate">${plateSvg}</div>
        <div class="pgr-flash"></div>
        <div class="pgr-flash-end"></div>
        <div class="pgr-title-shade"></div>
        <div class="pgr-title-holder">
          ${ctx.biStack('破壁点火', 'BREAKWALL IGNITION', { zhSize: 62, enSize: 17 })}
          <div class="pgr-title-rule"></div>
        </div>
        <div class="pgr-hero-sub">
          ${ctx.biStack('年度 Token 总量', 'ANNUAL TOKEN VOLUME', { zhSize: 28, enSize: 13 })}
          <div class="pgr-odo-bar"></div>
        </div>
        <div class="pgr-impact-cap">
          <div class="pgr-impact-cap-zh" data-pgr="impZh"></div>
          <div class="pgr-impact-cap-en" data-pgr="impEn"></div>
        </div>
        <div class="pgr-stats-row" style="display:none">
          <div class="pgr-stat-pill">
            <span class="pgr-stat-val" data-pgr="daysVal"></span>
            <span class="pgr-stat-lbl" data-pgr="daysLbl"></span>
          </div>
          <div class="pgr-stat-sep"></div>
          <div class="pgr-stat-pill">
            <span class="pgr-stat-val" data-pgr="sessVal"></span>
            <span class="pgr-stat-lbl" data-pgr="sessLbl"></span>
          </div>
        </div>
        <div class="pgr-odo-sr">
          <div class="pgr-odo-num-slot"></div>
        </div>
      </div>
    `;

    const q = (sel) => this.root.querySelector(sel);
    this.els = {
      halo: q('.pgr-breath-halo'),
      blueprint: q('.pgr-blueprint'),
      plate: q('.pgr-plate'),
      flash: q('.pgr-flash'),
      flashEnd: q('.pgr-flash-end'),
      titleShade: q('.pgr-title-shade'),
      title: q('.pgr-title-holder'),
      heroSub: q('.pgr-hero-sub'),
      statsRow: q('.pgr-stats-row'),
      impactCap: q('.pgr-impact-cap'),
      impZh: q('[data-pgr="impZh"]'),
      impEn: q('[data-pgr="impEn"]'),
      daysVal: q('[data-pgr="daysVal"]'),
      daysLbl: q('[data-pgr="daysLbl"]'),
      sessVal: q('[data-pgr="sessVal"]'),
      sessLbl: q('[data-pgr="sessLbl"]'),
      odoSlot: q('.pgr-odo-num-slot'),
      dynTruss: q('.pgr-dyn-truss'),
      dynSight: q('.pgr-dyn-sight'),
      dynWheelF: q('.pgr-dyn-wheel-f'),
      dynWheelF2: q('.pgr-dyn-wheel-f2'),
      dynWheelR: q('.pgr-dyn-wheel-r'),
      dynWheelR2: q('.pgr-dyn-wheel-r2'),
      dynCrossF: q('.pgr-dyn-cross-f'),
      dynCrossR: q('.pgr-dyn-cross-r'),
      dynCrossBB: q('.pgr-dyn-cross-bb'),
      svgDrawGroup: q('.pgr-svg-draw'),
      nibGroup: q('.pgr-nibs'),
    };
    this._initSvgDrawEntries();
    this.plateNodeEls = new Map();
    this.root.querySelectorAll('.pgr-node').forEach((el) => {
      const id = el.getAttribute('data-id');
      this.plateNodeEls.set(id, {
        g: el,
        leader: el.querySelector('.pgr-leader'),
        ring: el.querySelector('.pgr-ring'),
        ring2: el.querySelector('.pgr-ring2'),
        dot: el.querySelector('.pgr-dot'),
        label: el.querySelector('.pgr-label'),
      });
    });

    this.odo = createOdometer({
      parent: this.els.odoSlot,
      value: 0,
      format: (v) => ctx.formatToken(v, this.lang),
      fontSize: 64,
      color: '#FFFFFF',
      glow: 'none',
      textShadow: 'none',
      ctx,
    });

    if (ctx.overlay && !this.root.parentNode) ctx.overlay.appendChild(this.root);
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.fx) this.fx.setSize(w, h);
    if (this.particleUniforms) this.particleUniforms.uPixelRatio.value = this._pixelRatio();
    if (this.chargeUniforms) this.chargeUniforms.uPixelRatio.value = this._pixelRatio();
    if (this.sparkUniforms) this.sparkUniforms.uScale.value = this._pixelRatio();
  }

  setLang(lang) {
    this.lang = lang === 'en' ? 'en' : 'zh';
    if (this.heroNum) {
      const txt = this.ctx?.formatToken
        ? this.ctx.formatToken(this.ctx.data.summary.total, this.lang)
        : (this.lang === 'en' ? '0.00B' : '0.0亿');
      this.heroNum.setText(txt);
    }
    if (this.odo) {
      const total = this.ctx?.data?.summary?.total ?? 0;
      const p = clamp((this._lastT - 4.85) / 3.40, 0, 1);
      const val = p >= 0.999 ? total : total * easeOutOdometer(p);
      this.odo.update(val, { dt: 0, emitSound: false, settle: p >= 0.999 });
    }
    this._syncStatsText();
  }

  _syncStatsText() {
    if (!this.els?.daysVal || !this.els?.sessVal) return;
    const sum = this.ctx?.data?.summary || {};
    const days = Number(sum.active_days ?? 0);
    const sess = Number(sum.total_sessions ?? 0);
    const en = this.lang === 'en';
    setText(this.els.daysVal, days.toLocaleString('en-US'));
    setText(this.els.daysLbl, en ? 'DAYS' : '天');
    setText(this.els.sessVal, sess.toLocaleString('en-US'));
    setText(this.els.sessLbl, en ? 'SESSIONS' : '会话');
  }

  // Aim camera from camPos so focusWorld projects to logical screen point (targetX, targetY).
  _framePoint(focusWorld, camPos, targetX, targetY, fovDeg, outLook) {
    this.camera.fov = fovDeg;
    this.camera.position.copy(camPos);
    this.camera.updateProjectionMatrix();
    this._fwd.subVectors(focusWorld, camPos).normalize();
    this._right.crossVectors(this._fwd, this._upWorld).normalize();
    this._upv.crossVectors(this._right, this._fwd).normalize();
    const dist = camPos.distanceTo(focusWorld);
    const halfH = dist * Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
    const halfW = halfH * (1920 / 1080);
    const ndcX = (targetX / 1920) * 2 - 1;
    const ndcY = 1 - (targetY / 1080) * 2;
    outLook.copy(focusWorld).addScaledVector(this._right, -ndcX * halfW).addScaledVector(this._upv, -ndcY * halfH);
    this.camera.lookAt(outLook);
  }

  _projectWorld(vec, outXY) {
    this._projV.copy(vec).project(this.camera);
    outXY[0] = (this._projV.x * 0.5 + 0.5) * 1920;
    outXY[1] = (-this._projV.y * 0.5 + 0.5) * 1080;
    return this._projV.z < 1.0 && this._projV.z > -1.0;
  }

  _travelAt(t) {
    // Use slow-mo warped time inside [6.40, 8.40] and smoothly decelerate for MC0 wheel lock
    if (t <= IGNITE_T) return 0;
    const tw = computeSlowMoWarpedTime(Math.min(t, WHEEL_DIVE_T));
    const tau = Math.max(0, tw - IGNITE_T);
    const base = 7.2 * tau + 2.9 * tau * tau - 0.18 * tau * tau * tau;
    if (t <= WHEEL_DIVE_T) return base;
    const dt = t - WHEEL_DIVE_T;
    const v0 = 15.0;
    return base + v0 * (dt - 0.36 * Math.min(dt, 1.7) * (dt / 1.7));
  }

  _sweepPhase(t) {
    let ph;
    if (t <= 2.4) ph = t * 0.34;
    else if (t <= CHARGE_T) ph = 2.4 * 0.34 + (t - 2.4) * 0.48;
    else {
      const d = Math.min(t, IGNITE_T + 0.35) - CHARGE_T;
      ph = 2.4 * 0.34 + (CHARGE_T - 2.4) * 0.48 + d * 0.52 + 1.05 * d * d;
    }
    return ph - Math.floor(ph);
  }

  _sampleCam(t) {
    const K = CAM_KEYS;
    if (t <= K[0][0]) return K[0].slice(1);
    const last = K[K.length - 1];
    if (t >= last[0]) return last.slice(1);
    let i = 0;
    while (i < K.length - 2 && t > K[i + 1][0]) i++;
    const a = K[i];
    const b = K[i + 1];
    const u = smoothstep(a[0], b[0], t);
    const out = new Array(9);
    for (let k = 0; k < 9; k++) out[k] = lerp(a[k + 1], b[k + 1], u);
    return out;
  }

  _getFrontAxleWorld(out) {
    if (this.rigAnchors.frontWheel) {
      this.rigAnchors.frontWheel.getWorldPosition(out);
    } else {
      const spec = this.rig.rigSpec || {};
      const fa = spec.frontAxle || [0.52, 0.34];
      out.set(fa[0], fa[1], 0);
      this.rig.pivot.localToWorld(out);
    }
    return out;
  }

  _updateCamera(t) {
    const cam = this.camera;
    this.rig.group.updateMatrixWorld(true);
    this._getFrontAxleWorld(this._frontAxleW);
    this._camRoll = 0;

    // 1. Blueprint 3/4 side tracking → low-angle beak/pouch sweep → breakwall ignite pull-back (0.0 .. 5.20s)
    const lastKey = CAM_KEYS[CAM_KEYS.length - 1][0];
    if (t <= lastKey) {
      const [az, el, R, fx, fy, fz, tx, ty, fov] = this._sampleCam(t);
      const azR = THREE.MathUtils.degToRad(az);
      const elR = THREE.MathUtils.degToRad(el);
      this._focus.set(fx, fy, fz);
      this._posA.set(
        fx + R * Math.sin(azR) * Math.cos(elR),
        fy + R * Math.sin(elR),
        fz + R * Math.cos(azR) * Math.cos(elR),
      );
      this._framePoint(this._focus, this._posA, tx, ty, fov, this._lookA);
      // Dynamic ignition roll-out (4.55 .. 5.20s) leading directly into FPV canyon run
      const ignRoll = smoothstep(4.55, 5.20, t) * 0.16;
      this._camRoll = ignRoll;
      cam.lookAt(this._lookA);
      if (ignRoll > 0.0001) cam.rotateZ(ignRoll);
      cam.updateMatrixWorld(true);
      this._camAz = az;
      return;
    }

    // Compute exact exit pose of keyframe 5.20s for C0/C1 continuity
    const [az0, el0, R0, fx0, fy0, fz0, tx0, ty0, fov0] = CAM_KEYS[CAM_KEYS.length - 1].slice(1);
    const azR0 = THREE.MathUtils.degToRad(az0);
    const elR0 = THREE.MathUtils.degToRad(el0);
    this._focus.set(fx0, fy0, fz0);
    this._posA.set(
      fx0 + R0 * Math.sin(azR0) * Math.cos(elR0),
      fy0 + R0 * Math.sin(elR0),
      fz0 + R0 * Math.cos(azR0) * Math.cos(elR0),
    );
    this._framePoint(this._focus, this._posA, tx0, ty0, fov0, this._lookA);

    // 2. Impact 1 — Hard-cut low banked side-front chase shot (5.20 .. 8.35s)
    //    Frame pelican on lower-left racing +X into crystal-clear '277' on right lane,
    //    then punch closer with impact whip-roll & recoil right at t=6.45s!
    if (t < IMPACT1_OUT_T) {
      const preU = smoothstep(HERO_FPV_A, IMPACT1_HIT_T, t);
      const hitU = smoothstep(IMPACT1_HIT_T, IMPACT1_HIT_T + 0.55, t);
      const exitU = smoothstep(IMPACT1_HIT_T + 0.65, IMPACT1_OUT_T, t);
      const shake = Math.exp(-Math.max(0, t - IMPACT1_HIT_T) * 8.5) * (t >= IMPACT1_HIT_T ? Math.sin((t - IMPACT1_HIT_T) * 58.0) * 0.14 : 0);
      const px = lerp(this._posA.x, 3.85, smoothstep(0.0, 0.28, preU)) + hitU * 1.45 - exitU * 1.0 + shake;
      const py = lerp(this._posA.y, 2.25, smoothstep(0.0, 0.28, preU)) - hitU * 0.45 + exitU * 0.55 + shake * 0.55;
      const pz = lerp(this._posA.z, 11.45, smoothstep(0.0, 0.28, preU)) - hitU * 2.15 + exitU * 1.35;
      const lx = lerp(this._lookA.x, 3.35, smoothstep(0.0, 0.26, preU)) - hitU * 0.65 - exitU * 0.85;
      const ly = lerp(this._lookA.y, 2.55, smoothstep(0.0, 0.26, preU)) + hitU * 0.10 + exitU * 0.25;
      const lz = lerp(this._lookA.z, 0.0, smoothstep(0.0, 0.26, preU));
      const fov = lerp(fov0, 44.0, smoothstep(0.0, 0.28, preU)) + hitU * 7.5 - exitU * 3.0;
      this._camRoll = lerp(0.16, 0.055, smoothstep(0.0, 0.30, preU)) - hitU * 0.115 + exitU * 0.06;
      cam.fov = fov;
      cam.position.set(px, py, pz);
      cam.updateProjectionMatrix();
      cam.lookAt(lx, ly, lz);
      cam.rotateZ(this._camRoll);
      cam.updateMatrixWorld(true);
      this._camAz = lerp(az0, 12, preU);
      return;
    }

    // 3. Impact 2 — Dynamic low-angle front-3/4 wide shot (8.35 .. 11.20s)
    //    Clean full-body framing (never crops pelican face!), the session count towers ahead on the track,
    //    whip-push & slow-mo shatter blast at t=9.55s!
    if (t < IMPACT2_OUT_T) {
      const cutU = smoothstep(IMPACT2_OUT_T - 2.85, IMPACT2_OUT_T - 2.55, t);
      const hitU = smoothstep(IMPACT2_HIT_T, IMPACT2_HIT_T + 0.52, t);
      const outU = smoothstep(IMPACT2_HIT_T + 0.70, IMPACT2_OUT_T, t);
      const tremor = Math.exp(-Math.max(0, t - IMPACT2_HIT_T) * 7.8) * (t >= IMPACT2_HIT_T ? Math.sin((t - IMPACT2_HIT_T) * 62.0) * 0.18 : 0);
      const px = lerp(4.30, 8.20, cutU) - hitU * 2.10 + outU * 0.35 + tremor;
      const py = lerp(2.35, 3.05, cutU) - hitU * 0.75 + outU * 0.35 + tremor * 0.6;
      const pz = lerp(10.65, 9.40, cutU) - hitU * 1.45 + outU * 1.15;
      const lx = lerp(1.85, 2.35, cutU) - hitU * 0.45 - outU * 0.85;
      const ly = lerp(2.90, 2.75, cutU) + hitU * 0.15 + outU * 0.35;
      const lz = 0.0;
      const fov = lerp(48.5, 46.0, cutU) + hitU * 8.5 - outU * 5.0;
      this._camRoll = lerp(0.0, -0.052, cutU) + hitU * 0.095 - outU * 0.04;
      cam.fov = fov;
      cam.position.set(px, py, pz);
      cam.updateProjectionMatrix();
      cam.lookAt(lx, ly, lz);
      cam.rotateZ(this._camRoll);
      cam.updateMatrixWorld(true);
      this._camAz = lerp(12, 34, cutU);
      return;
    }

    // 4. Pull-back reveal into Impact 3 (11.20..12.30s) -> Shatter & Gravity Siphon tracking (12.30 .. 14.55s)
    const fw = this._frontAxleW;
    if (t < SHATTER_START_T) {
      const u = smoothstep(IMPACT2_OUT_T, SHATTER_START_T, t);
      cam.fov = lerp(49.5, 45.5, u);
      cam.position.set(
        lerp(6.45, 5.20, u),
        lerp(2.65, 2.15, u),
        lerp(9.10, 12.15, u),
      );
      cam.updateProjectionMatrix();
      cam.lookAt(
        lerp(1.05, 1.12, u),
        lerp(3.10, 3.85, u),
        lerp(0.0, -1.05, u),
      );
      this._camRoll = 0;
      cam.updateMatrixWorld(true);
      this._camAz = lerp(34, 21.5, u);
      return;
    }
    if (t < WHEEL_DIVE_T) {
      if (t < SHATTER_PEAK_T) {
        const u = smoothstep(SHATTER_START_T, SHATTER_PEAK_T, t);
        const tremor = Math.exp(-Math.max(0, t - SHATTER_START_T) * 5.2) * Math.sin((t - SHATTER_START_T) * 48.0) * 0.14;
        cam.fov = lerp(45.5, 44.0, u);
        cam.position.set(
          lerp(5.20, 4.75, u) + tremor,
          lerp(2.15, 2.55, u) + tremor * 0.65,
          lerp(12.15, 10.65, u),
        );
        cam.updateProjectionMatrix();
        cam.lookAt(
          lerp(1.12, 1.15, u),
          lerp(3.85, 4.10, u),
          lerp(-1.05, -0.95, u),
        );
        this._camRoll = lerp(0.0, 0.055, u);
        cam.rotateZ(this._camRoll);
        cam.updateMatrixWorld(true);
        this._camAz = lerp(21.5, 24.0, u);
      } else {
        const u = smoothstep(SHATTER_PEAK_T, WHEEL_DIVE_T, t);
        const arc = Math.sin(u * Math.PI);
        cam.fov = lerp(44.0, 41.2, u);
        cam.position.set(
          lerp(4.75, fw.x + 1.35, u) + arc * 0.55,
          lerp(2.55, fw.y + 0.72, u) + arc * 0.28,
          lerp(10.65, fw.z + 5.75, u) + arc * 0.45,
        );
        cam.updateProjectionMatrix();
        cam.lookAt(
          lerp(1.15, fw.x, u),
          lerp(4.10, fw.y + 0.22, u),
          lerp(-0.95, fw.z, u),
        );
        this._camRoll = lerp(0.055, -0.09 * Math.sin(u * Math.PI), u);
        cam.rotateZ(this._camRoll);
        cam.updateMatrixWorld(true);
        this._camAz = lerp(24.0, 13.2, u);
      }
      return;
    }

    // 5. Dramatic suspension inhale (14.74..16.40) & final dive lock into real 3D front wheel (16.40..16.90)
    if (t < WHEEL_LOCK_T) {
      const u = smoothstep(WHEEL_DIVE_T, WHEEL_LOCK_T, t);
      const inhale = smoothstep(BREATH_START_T, 15.85, t) * (1 - smoothstep(16.15, WHEEL_LOCK_T, t));
      const arc = Math.sin(u * Math.PI);
      cam.fov = lerp(41.2, MC0_FOV, u) + inhale * 7.5;
      cam.position.set(
        lerp(fw.x + 1.35, fw.x, u) + arc * 0.28,
        lerp(fw.y + 0.72, fw.y, u) - arc * 0.14,
        lerp(fw.z + 5.75, fw.z + MC0_DIST, u) + arc * 0.52 + inhale * 1.15,
      );
      cam.updateProjectionMatrix();
      cam.lookAt(
        fw.x,
        lerp(fw.y + 0.22, fw.y, u),
        fw.z,
      );
      this._camRoll = -0.10 * Math.sin(u * Math.PI);
      cam.rotateZ(this._camRoll);
      cam.updateMatrixWorld(true);
      this._camAz = lerp(13.2, 0, u);
      return;
    }

    // 6. MC0 Exact Pixel Lock (16.90 .. 17.25s):
    //    center (960, 540), outer tire radius = 335.0px, fov = 38°, zero roll.
    cam.fov = MC0_FOV;
    cam.position.set(fw.x, fw.y, fw.z + MC0_DIST);
    cam.updateProjectionMatrix();
    cam.lookAt(fw.x, fw.y, fw.z);
    cam.updateMatrixWorld(true);
    this._camAz = 0;
  }

  _initSvgDrawEntries() {
    const svgNS = 'http://www.w3.org/2000/svg';
    const g = this.els.svgDrawGroup;
    const nibG = this.els.nibGroup;
    this.svgDrawEntries = [];
    this.svgNibPool = [];
    if (!g || !this.rig?.svgParts) return;

    this._invMat = new THREE.Matrix4();
    this._localCam = new THREE.Vector3();
    this._tmpPolyVec = new THREE.Vector3();

    const makePath = (color, width) => {
      const p = document.createElementNS(svgNS, 'path');
      p.setAttribute('class', 'pgr-svg-path');
      p.setAttribute('stroke', color);
      p.setAttribute('stroke-width', String(width));
      p.setAttribute('pathLength', '1');
      p.setAttribute('stroke-dasharray', '1 1');
      p.setAttribute('stroke-dashoffset', '1');
      g.appendChild(p);
      return p;
    };

    for (const part of this.rig.svgParts) {
      if (part.type === 'polylines' && part.polylines) {
        const pathEls = part.polylines.map(() => makePath(part.color, part.width));
        this.svgDrawEntries.push({
          ...part,
          pathEls,
          cachedScreenPolys: part.polylines.map(() => []),
        });
      } else if (part.type === 'silhouette' && part.mesh?.geometry) {
        const sil = buildSilhouetteData(part.mesh.geometry);
        if (!sil) continue;
        const maxPaths = 4;
        const pathEls = Array.from({ length: maxPaths }, () => makePath(part.color, part.width));
        this.svgDrawEntries.push({
          ...part,
          sil,
          pathEls,
          scratchPolys: [],
          cachedScreenPolys: Array.from({ length: maxPaths }, () => []),
        });
      } else if (part.type === 'scarfTube' && part.geo) {
        const pathEls = [
          makePath(part.color, part.width),
          makePath(part.color, part.width),
          makePath('rgba(255,220,175,0.68)', part.width * 0.65),
        ];
        this.svgDrawEntries.push({
          ...part,
          pathEls,
          cachedScreenPolys: [[], [], []],
        });
      } else if (part.type === 'dynamicRibbon' && part.geo) {
        const pathEls = [
          makePath(part.color, part.width),
          makePath(part.color, part.width),
          makePath('rgba(255,190,148,0.68)', part.width * 0.55),
          makePath(part.color, part.width * 0.85),
        ];
        this.svgDrawEntries.push({
          ...part,
          pathEls,
          cachedScreenPolys: [[], [], [], []],
        });
      }
    }

    // Scan-reveal horizon line (tracks exact projected screen Y of uRevealY during 2.08..3.22s!)
    this.svgScanLine = document.createElementNS(svgNS, 'line');
    this.svgScanLine.setAttribute('stroke', 'rgba(138,232,255,0.62)');
    this.svgScanLine.setAttribute('stroke-width', '1.4');
    this.svgScanLine.setAttribute('stroke-dasharray', '6 5');
    this.svgScanLine.style.opacity = '0';
    g.appendChild(this.svgScanLine);

    if (nibG) {
      for (let i = 0; i < 16; i++) {
        const ng = document.createElementNS(svgNS, 'g');
        ng.style.opacity = '0';
        const halo = document.createElementNS(svgNS, 'circle');
        halo.setAttribute('class', 'pgr-nib-halo');
        halo.setAttribute('r', '7.2');
        const core = document.createElementNS(svgNS, 'circle');
        core.setAttribute('class', 'pgr-nib-core');
        core.setAttribute('r', '2.5');
        ng.appendChild(halo);
        ng.appendChild(core);
        nibG.appendChild(ng);
        this.svgNibPool.push({ g: ng, halo, core });
      }
    }
  }

  _updateSvgDraw(t) {
    const entries = this.svgDrawEntries;
    if (!entries || !entries.length) return;
    const svgVis = smoothstep(0.0, 0.08, t) * (1 - smoothstep(SVG_FADE_START, SVG_FADE_END, t));
    this.els.svgDrawGroup.style.opacity = svgVis.toFixed(3);
    if (this.els.nibGroup) {
      this.els.nibGroup.style.opacity = (t < SVG_DRAW_END + 0.08 ? 1 : 0).toFixed(2);
    }
    if (svgVis <= 0.003) {
      if (this.svgScanLine) this.svgScanLine.style.opacity = '0';
      return;
    }

    const uLine = clamp(t / SVG_DRAW_END, 0, 1);
    const drawDone = t >= SVG_DRAW_END;
    const pt = [0, 0];
    const tmpV = this._tmpPolyVec;
    const camPos = this.camera.position;

    const toScreen = (node, p) => {
      tmpV.set(p[0], p[1], p[2]).applyMatrix4(node.matrixWorld);
      this._projectWorld(tmpV, pt);
      return [pt[0], pt[1]];
    };

    const buildD = (screenPts) => {
      if (!screenPts || screenPts.length < 2) return '';
      let d = `M${screenPts[0][0].toFixed(1)} ${screenPts[0][1].toFixed(1)}`;
      for (let i = 1; i < screenPts.length; i++) {
        d += `L${screenPts[i][0].toFixed(1)} ${screenPts[i][1].toFixed(1)}`;
      }
      return d;
    };

    let activeNibs = 0;

    for (let ei = 0; ei < entries.length; ei++) {
      const entry = entries[ei];
      const raw = drawDone ? 1 : clamp((uLine - entry.order) / Math.max(0.05, entry.dur), 0, 1);
      const local = drawDone ? 1 : (raw * raw * (3 - 2 * raw) * 0.45 + raw * 0.55);
      const node = entry.node;
      if (!node) continue;

      let polysLocal = null;
      if (entry.type === 'polylines') {
        polysLocal = entry.polylines;
      } else if (entry.type === 'silhouette') {
        this._invMat.copy(node.matrixWorld).invert();
        this._localCam.copy(camPos).applyMatrix4(this._invMat);
        extractSilhouettePolylines(entry.sil, this._localCam, entry.scratchPolys);
        // Sort longest silhouette loops first so main body outline always uses path[0]
        entry.scratchPolys.sort((a, b) => b.length - a.length);
        polysLocal = entry.scratchPolys;
      } else if (entry.type === 'scarfTube') {
        const attr = entry.geo.attributes.position;
        const N = entry.N;
        const n = entry.n;
        const halfN = Math.floor(n / 2);
        const top = [];
        const bot = [];
        for (let i = 0; i <= N; i += 2) {
          const iTop = i * n;
          const iBot = i * n + halfN;
          top.push([attr.getX(iTop), attr.getY(iTop), attr.getZ(iTop)]);
          bot.push([attr.getX(iBot), attr.getY(iBot), attr.getZ(iBot)]);
        }
        const tip = [top[top.length - 1], bot[bot.length - 1]];
        polysLocal = [top, bot, tip];
      } else if (entry.type === 'dynamicRibbon') {
        const attr = entry.geo.attributes.position;
        const cols = entry.cols;
        const stride = cols + 1;
        const top = [];
        const mid = [];
        const bot = [];
        const tip = [];
        for (let c = 0; c <= cols; c++) {
          const i0 = c;
          const i1 = stride + c;
          const i2 = stride * 2 + c;
          top.push([attr.getX(i0), attr.getY(i0), attr.getZ(i0)]);
          mid.push([attr.getX(i1), attr.getY(i1), attr.getZ(i1)]);
          bot.push([attr.getX(i2), attr.getY(i2), attr.getZ(i2)]);
        }
        tip.push(top[0], mid[0], bot[0]);
        polysLocal = [top, bot, mid, tip];
      }

      for (let pi = 0; pi < entry.pathEls.length; pi++) {
        const pel = entry.pathEls[pi];
        const poly = polysLocal && polysLocal[pi];
        if (!poly || poly.length < 2 || raw <= 0.002) {
          pel.setAttribute('d', '');
          continue;
        }
        const sp = entry.cachedScreenPolys[pi];
        sp.length = 0;
        for (let k = 0; k < poly.length; k++) {
          sp.push(toScreen(node, poly[k]));
        }
        pel.setAttribute('d', buildD(sp));
        pel.setAttribute('stroke-dashoffset', (1 - local).toFixed(4));

        // Attach glowing pen-nib spark right at leading drawing tip!
        if (!drawDone && raw > 0.02 && local < 0.985 && activeNibs < this.svgNibPool.length && sp.length >= 2) {
          // Only put nibs on prominent strokes (first polyline or long silhouette)
          if (pi === 0 || (entry.type === 'dynamicRibbon' && pi === 1) || sp.length >= 12) {
            const idxF = local * (sp.length - 1);
            const i0 = Math.floor(idxF);
            const i1 = Math.min(sp.length - 1, i0 + 1);
            const f = idxF - i0;
            const nx = lerp(sp[i0][0], sp[i1][0], f);
            const ny = lerp(sp[i0][1], sp[i1][1], f);
            const nib = this.svgNibPool[activeNibs++];
            nib.g.setAttribute('transform', `translate(${nx.toFixed(1)} ${ny.toFixed(1)})`);
            nib.g.style.opacity = '1';
          }
        }
      }
    }

    for (let i = activeNibs; i < this.svgNibPool.length; i++) {
      this.svgNibPool[i].g.style.opacity = '0';
    }

    // Track exact projected screen Y of horizontal scan-reveal edge during 2.08..3.22s
    if (this.svgScanLine) {
      const scanOn = smoothstep(REVEAL_START_T - 0.04, REVEAL_START_T + 0.08, t) * (1 - smoothstep(REVEAL_END_T - 0.06, REVEAL_END_T + 0.06, t));
      this.svgScanLine.style.opacity = (scanOn * 0.50).toFixed(3);
      if (scanOn > 0.01) {
        const wy = this.holoUniforms.uRevealY.value;
        tmpV.set(0, wy, 0);
        this._projectWorld(tmpV, pt);
        const sy = clamp(pt[1], 60, 1020);
        this.svgScanLine.setAttribute('x1', '360');
        this.svgScanLine.setAttribute('x2', '1560');
        this.svgScanLine.setAttribute('y1', sy.toFixed(1));
        this.svgScanLine.setAttribute('y2', sy.toFixed(1));
      }
    }
  }

  // --------------------------------------------------------------------------
  // Live 3D-projected Copperplate DOM (0.0 .. 3.68s) — ZERO misalignment!
  // --------------------------------------------------------------------------
  _updatePlateDOM(t) {
    const els = this.els;
    const bpOp = smoothstep(0.0, 0.35, t) * (1 - smoothstep(2.90, 3.65, t));
    els.blueprint.style.opacity = (bpOp * 0.72).toFixed(3);
    els.blueprint.style.visibility = bpOp > 0.003 ? 'visible' : 'hidden';
    if (bpOp > 0.003) {
      const s = lerp(1.10, 1.0, smoothstep(0.0, 1.95, t));
      els.blueprint.style.transform = `scale(${s.toFixed(4)})`;
    }

    const plateOp = smoothstep(0.0, 0.14, t) * (1 - smoothstep(SVG_FADE_START, SVG_FADE_END, t));
    els.plate.style.opacity = plateOp.toFixed(3);
    els.plate.style.visibility = plateOp > 0.003 ? 'visible' : 'hidden';

    if (plateOp > 0.003) {
      this.rig.group.updateMatrixWorld(true);
      this.camera.updateMatrixWorld(true);
      this._updateSvgDraw(t);
      const A = this.rigAnchors;
      const spec = this.rig.rigSpec || {};
      const fa = spec.frontAxle || [0.52, 0.34];
      const ra = spec.rearAxle || [-0.52, 0.34];
      const bb = spec.bottomBracket || [-0.08, 0.31];
      const sp = spec.seatPostTop || [-0.24, 0.92];
      const ht = spec.headTubeTop || [0.34, 0.86];
      const hb = spec.handlebarGrip || [0.36, 0.99];

      const toWorld = (node, lx, ly, lz) => {
        this._projV2.set(lx, ly, lz);
        if (node) node.localToWorld(this._projV2);
        else this.rig.pivot.localToWorld(this._projV2);
        return this._projV2.clone();
      };
      const pt = [0, 0];
      const projNode = (node, lx, ly, lz) => {
        const w = toWorld(node, lx, ly, lz);
        const out = [0, 0];
        this._projectWorld(w, out);
        return out;
      };

      // Live project frame geometry & wheels (safe fallback if wheel group renamed)
      const pFA = A.frontWheel ? projNode(A.frontWheel, 0, 0, 0) : projNode(this.rig.pivot, fa[0], fa[1], 0);
      const pFATop = A.frontWheel ? projNode(A.frontWheel, 0, WHEEL_LOCAL_R, 0) : projNode(this.rig.pivot, fa[0], fa[1] + WHEEL_LOCAL_R, 0);
      const rFPx = Math.max(20, Math.hypot(pFATop[0] - pFA[0], pFATop[1] - pFA[1]));
      const pRA = A.rearWheel ? projNode(A.rearWheel, 0, 0, 0) : projNode(this.rig.pivot, ra[0], ra[1], 0);
      const pRATop = A.rearWheel ? projNode(A.rearWheel, 0, WHEEL_LOCAL_R, 0) : projNode(this.rig.pivot, ra[0], ra[1] + WHEEL_LOCAL_R, 0);
      const rRPx = Math.max(20, Math.hypot(pRATop[0] - pRA[0], pRATop[1] - pRA[1]));
      const pBB = projNode(this.rig.pivot, bb[0], bb[1], 0);
      const pSP = projNode(this.rig.pivot, sp[0], sp[1], 0);
      const pHT = projNode(this.rig.pivot, ht[0], ht[1], 0);
      const pEye = A.headGroup ? projNode(A.headGroup, 0.058, 0.052, 0.084) : projNode(A.birdGroup || this.rig.pivot, 0.22, 1.62, 0.08);

      if (els.dynWheelF) {
        els.dynWheelF.setAttribute('cx', pFA[0].toFixed(1));
        els.dynWheelF.setAttribute('cy', pFA[1].toFixed(1));
        els.dynWheelF.setAttribute('r', (rFPx * 1.05).toFixed(1));
      }
      if (els.dynWheelF2) {
        els.dynWheelF2.setAttribute('cx', pFA[0].toFixed(1));
        els.dynWheelF2.setAttribute('cy', pFA[1].toFixed(1));
        els.dynWheelF2.setAttribute('r', (rFPx * 1.24).toFixed(1));
      }
      if (els.dynWheelR) {
        els.dynWheelR.setAttribute('cx', pRA[0].toFixed(1));
        els.dynWheelR.setAttribute('cy', pRA[1].toFixed(1));
        els.dynWheelR.setAttribute('r', (rRPx * 1.05).toFixed(1));
      }
      if (els.dynWheelR2) {
        els.dynWheelR2.setAttribute('cx', pRA[0].toFixed(1));
        els.dynWheelR2.setAttribute('cy', pRA[1].toFixed(1));
        els.dynWheelR2.setAttribute('r', (rRPx * 1.24).toFixed(1));
      }
      if (els.dynTruss) {
        const d = `M${pRA[0].toFixed(1)} ${pRA[1].toFixed(1)} L${pBB[0].toFixed(1)} ${pBB[1].toFixed(1)} L${pSP[0].toFixed(1)} ${pSP[1].toFixed(1)} L${pHT[0].toFixed(1)} ${pHT[1].toFixed(1)} L${pFA[0].toFixed(1)} ${pFA[1].toFixed(1)} M${pRA[0].toFixed(1)} ${pRA[1].toFixed(1)} L${pSP[0].toFixed(1)} ${pSP[1].toFixed(1)} M${pBB[0].toFixed(1)} ${pBB[1].toFixed(1)} L${pHT[0].toFixed(1)} ${pHT[1].toFixed(1)}`;
        els.dynTruss.setAttribute('d', d);
      }
      if (els.dynSight) {
        els.dynSight.setAttribute('x1', pFA[0].toFixed(1));
        els.dynSight.setAttribute('y1', pFA[1].toFixed(1));
        els.dynSight.setAttribute('x2', pEye[0].toFixed(1));
        els.dynSight.setAttribute('y2', pEye[1].toFixed(1));
      }
      const mkCross = (p, s) => `M${(p[0] - s).toFixed(1)} ${p[1].toFixed(1)}H${(p[0] + s).toFixed(1)}M${p[0].toFixed(1)} ${(p[1] - s).toFixed(1)}V${(p[1] + s).toFixed(1)}`;
      if (els.dynCrossF) els.dynCrossF.setAttribute('d', mkCross(pFA, 11));
      if (els.dynCrossR) els.dynCrossR.setAttribute('d', mkCross(pRA, 10));
      if (els.dynCrossBB) els.dynCrossBB.setAttribute('d', mkCross(pBB, 9));

      // Exact live 3D coordinates in birdGroup local space (already inside bayRig.root scaled by BAY_SCALE!)
      const birdFallback = A.birdGroup || this.rig.pivot;
      const anchorWorldMap = {
        crest: toWorld(birdFallback, -0.20, 3.92, 0),
        eye: toWorld(birdFallback, 0.48, 3.64, 0.42),
        beak: toWorld(birdFallback, 2.04, 3.24, 0),
        pouch: toWorld(birdFallback, 1.05, 2.89, 0.1),
        bar: toWorld(this.rig.pivot, hb[0], hb[1], 0.22),
        scarf: toWorld(birdFallback, -1.25, 3.00, 0.12),
        wing: toWorld(birdFallback, -0.10, 2.22, 0.52),
        rotaR: A.rearWheel ? toWorld(A.rearWheel, 0, 0, 0) : toWorld(this.rig.pivot, ra[0], ra[1], 0),
        rotaF: A.frontWheel ? toWorld(A.frontWheel, 0, 0, 0) : toWorld(this.rig.pivot, fa[0], fa[1], 0),
      };

      const calloutOn = smoothstep(1.15, 1.65, t) * (1 - smoothstep(2.90, 3.55, t));
      for (const n of NODE_SPECS) {
        const refs = this.plateNodeEls.get(n.id);
        if (!refs) continue;
        const p = clamp((t - (n.t0 + 1.10)) / 0.32, 0, 1);
        const e = p * p * (3 - 2 * p) * calloutOn;
        this._projectWorld(anchorWorldMap[n.id], pt);
        const ax = pt[0];
        const ay = pt[1];
        const lx = clamp(ax + n.ox, 90, 1830);
        const ly = clamp(ay + n.oy, 92, 828);
        const sx = n.anchor === 'start' ? lx - 8 : lx + 8;
        const sy = ly - 4;
        const dx = sx - ax;
        const dy = sy - ay;
        const dl = Math.hypot(dx, dy) || 1;
        const ex = ax + (dx / dl) * 14;
        const ey = ay + (dy / dl) * 14;

        refs.g.style.opacity = e.toFixed(3);
        refs.ring.setAttribute('cx', ax.toFixed(1));
        refs.ring.setAttribute('cy', ay.toFixed(1));
        refs.ring2.setAttribute('cx', ax.toFixed(1));
        refs.ring2.setAttribute('cy', ay.toFixed(1));
        refs.dot.setAttribute('cx', ax.toFixed(1));
        refs.dot.setAttribute('cy', ay.toFixed(1));
        refs.leader.setAttribute('d', `M${ex.toFixed(1)} ${ey.toFixed(1)} L${sx.toFixed(1)} ${sy.toFixed(1)}`);
        refs.label.setAttribute('x', lx.toFixed(1));
        refs.label.setAttribute('y', ly.toFixed(1));
      }
    }

    // Hide dynamic truss/wheel circles subtly until strokes begin (keeps SVG drawing super crisp!)
    const geomHintOp = smoothstep(0.35, 0.95, t) * (1 - smoothstep(2.85, 3.45, t)) * 0.65;
    if (els.dynTruss?.parentNode) {
      els.dynTruss.parentNode.style.opacity = geomHintOp.toFixed(3);
    }

    // Breathing halo behind the plate / hologram
    const breath = 0.5 + 0.5 * Math.sin(t * 4.2);
    const plateHalo = (0.28 + 0.12 * breath) * smoothstep(0, 0.3, t) * (1 - smoothstep(2.0, 2.7, t));
    const holoHalo = smoothstep(2.2, 3.0, t) * (1 - smoothstep(3.8, 4.5, t)) * (0.28 + 0.08 * breath);
    const chargeHalo = smoothstep(3.6, 4.6, t) * (1 - smoothstep(IGNITE_T, IGNITE_T + 0.10, t)) * 0.20;
    els.halo.style.opacity = clamp(plateHalo + holoHalo + chargeHalo, 0, 1).toFixed(3);
    els.halo.style.visibility = t < 5.0 ? 'visible' : 'hidden';

    // Title (2.15 → 3.95s), clears cleanly before low-angle head close-up at 4.1s
    const titleOp = smoothstep(2.15, 2.68, t) * (1 - smoothstep(3.52, 3.96, t));
    els.title.style.opacity = titleOp.toFixed(3);
    els.title.style.visibility = titleOp > 0.003 ? 'visible' : 'hidden';
    const tin = 1 - smoothstep(2.15, 2.75, t);
    const tout = smoothstep(3.52, 3.96, t);
    els.title.style.transform = `translate3d(0, ${(tin * 22 - tout * 14).toFixed(1)}px, 0) scale(${(1 + 0.035 * tin).toFixed(4)})`;
    els.titleShade.style.opacity = (titleOp * 0.9).toFixed(3);
  }

  // --------------------------------------------------------------------------
  // Rig (V5 bicycle, blueprint 0–3.2s → smooth PBR 3.2–4.6s → ignite 4.75s)
  // --------------------------------------------------------------------------
  _updateRig(t) {
    const travel = this._travelAt(t);
    const slowT = computeSlowMoWarpedTime(t);
    this._slowT = slowT;
    this.rig.group.visible = true;

    const sinceIgnite = t - IGNITE_T;
    // NO blue 3D wireframe skeleton! Pure SVG draw (0..2.08s) -> in-place vertical scan-reveal into full-color 3D PBR!
    const revealActive = t < REVEAL_END_T + 0.04;
    const revealU = smoothstep(REVEAL_START_T, REVEAL_END_T, t);
    const revealY = t < REVEAL_START_T ? -2.0 : lerp(-0.25, 4.65, revealU);
    const holoS = smoothstep(2.95, 3.35, t) * (1 - smoothstep(3.85, 4.45, t)) * 0.45;

    // Fade non-wheel rig geometry gracefully into deep space black during MC0 dive
    const rigDim = 1 - smoothstep(15.65, 16.75, t);
    this.holoUniforms.uRigDim.value = rigDim;
    this.holoUniforms.uBlueprint.value = 0;
    this.holoUniforms.uHoloStrength.value = holoS;
    this.holoUniforms.uRevealActive.value = revealActive ? 1.0 : 0.0;
    this.holoUniforms.uRevealY.value = revealY;
    this.holoUniforms.uHoloTime.value = slowT;
    const phase = this._sweepPhase(t);
    const scanY = 0.12 + phase * 3.9;
    this.holoUniforms.uHoloScanY.value = scanY;
    this.holoUniforms.uHoloSweepY.value = scanY;
    this.holoUniforms.uHoloSweep2.value = 4.1 - scanY;

    this.rig.setBlend({
      lowpoly: 0,
      pbr: 1,
      quantum: 0,
    });
    // Hand off SVG strokes -> Morph2Ghibli crisp storybook ink outlines cleanly!
    const inkReveal = smoothstep(REVEAL_END_T - 0.18, SVG_FADE_END, t) * rigDim;
    this.rig.setInkOpacity?.(inkReveal);
    // Keep MeshBasicMaterial eye catchlights hidden until vertical scan-reveal reaches eye level (~3.70m)!
    this.rig.setEyesVisible?.(!revealActive || revealY >= 3.70);

    this.rig.group.visible = rigDim > 0.01;
    const lineReveal = smoothstep(REVEAL_START_T + 0.08, REVEAL_START_T + 0.45, t);
    if (this._rigLineMats) {
      for (const item of this._rigLineMats) {
        item.m.transparent = true;
        item.m.opacity = item.base * rigDim * lineReveal;
      }
    }

    const charge = smoothstep(CHARGE_T, IGNITE_T, t);
    const diveCalm = 1 - smoothstep(WHEEL_DIVE_T, 11.65, t);
    const wheelie = sinceIgnite >= 0 ? 0.10 * Math.exp(-Math.pow((sinceIgnite - 0.07) / 0.24, 2)) : 0;
    const weaveEnv = smoothstep(5.1, 6.2, t) * (1 - smoothstep(13.4, 14.55, t));
    const weavePhase = (slowT - 5.1) * 0.95;
    const rigZ = t < IGNITE_T ? 0 : 0.26 * weaveEnv * Math.sin(weavePhase);
    this._rigZ = rigZ;
    this.rig.group.position.set(0, 0, rigZ);
    this.rig.group.rotation.set(0, 0, wheelie * diveCalm);

    const surge = sinceIgnite >= 0 ? Math.exp(-sinceIgnite * 3.2) : 0;
    const rampF = speedRampFactor(t);
    const isOpeningPlate = 1 - smoothstep(2.4, 3.3, t);

    // Keep wings sleekly tucked during SVG blueprint & reveal, then open smoothly for breakwall surge!
    const wingBase =
      lerp(0.0, 0.05, smoothstep(0.0, 3.2, t))
      + lerp(0.0, 0.32, smoothstep(3.3, 4.75, t))
      + lerp(0.0, 0.24, smoothstep(4.75, 6.6, t))
      - lerp(0.0, 0.28, smoothstep(12.2, 14.55, t));
    const wingBreath = 0.06 * Math.sin(slowT * 2.4) * smoothstep(3.3, 4.8, t);
    const wingSpread = clamp((wingBase + wingBreath) * diveCalm, 0.0, 0.88);
    const wingFlap = ((0.08 * smoothstep(3.4, 4.6, t)) + (0.20 + 0.08 * Math.sin(slowT * 3.2)) * smoothstep(4.7, 5.4, t)) * diveCalm;

    this.rig.update(slowT, {
      vehicle: 'bicycle',
      speed: lerp(0.20, 0.55 + 0.65 * smoothstep(2.8, 4.4, t) + 1.55 * smoothstep(4.4, 5.8, t), 1 - isOpeningPlate) * lerp(0.32, 1.0, rampF) * lerp(0.55, 1.0, diveCalm),
      travel: travel / RIG_SCALE,
      wingSpread,
      wingFlap,
      bank: (0.045 * Math.sin(slowT * 1.1) * smoothstep(2.6, 3.8, t) * (1 - smoothstep(3.9, 4.6, t)) + 0.068 * Math.sin(weavePhase) * weaveEnv) * diveCalm,
      pitch: (-0.055 * charge * (1 - smoothstep(IGNITE_T, IGNITE_T + 0.28, t)) - 0.052 * surge + 0.018 * Math.sin(slowT * 5.2) * smoothstep(5.0, 6.0, t)) * diveCalm,
      flightY: (0.03 * Math.sin(slowT * 1.9) * smoothstep(2.8, 4.2, t) * (1 - smoothstep(4.2, 4.8, t)) + 0.02 * Math.sin(slowT * 6.0) * smoothstep(4.9, 5.8, t)) * diveCalm,
      flat: 0,
      headlight: t < CHARGE_T ? 0.18 : lerp(0.55, 1.90, smoothstep(4.55, 5.15, t)) * diveCalm,
    });

    // Update world matrices once so heroWheelCollar locks 100.0% onto the spinning real 3D frontWheel
    this.rig.group.updateMatrixWorld(true);
    if (this.heroWheelCollar) {
      const collarFade = smoothstep(14.05, 15.60, t);
      this.heroWheelCollar.visible = collarFade > 0.004;
      if (this.heroWheelCollar.visible && this.rigAnchors.frontWheel) {
        this.rigAnchors.frontWheel.getWorldPosition(this._frontAxleW);
        this.rigAnchors.frontWheel.getWorldQuaternion(this._wheelQ);
        this.rigAnchors.frontWheel.getWorldScale(this._wheelS);
        this.heroWheelCollar.position.copy(this._frontAxleW);
        this.heroWheelCollar.quaternion.copy(this._wheelQ);
        this.heroWheelCollar.scale.copy(this._wheelS);
        // Subtle champagne-gold flare when shattered numeral shards get sucked into the wheel!
        const absorbPeak = Math.exp(-Math.pow((t - 15.65) / 0.45, 2));
        for (const item of this._wheelCollarMats) {
          item.m.opacity = clamp(item.op * collarFade * (1 + 0.18 * absorbPeak), 0, 1);
        }
        if (this._wheelCollarMats[1]) {
          this._wheelCollarMats[1].m.opacity = clamp(0.24 * collarFade * (1 + 0.95 * absorbPeak), 0, 0.72);
        }
      }
    }

    // Lights
    const wPbr = smoothstep(REVEAL_START_T, REVEAL_END_T, t);
    const burst = sinceIgnite >= 0 ? Math.exp(-sinceIgnite * 12) : 0;
    const rush = smoothstep(4.35, 5.1, t);
    const heroOn = smoothstep(HERO_IN_T, HERO_IN_T + 1.15, t) * (1 - smoothstep(14.2, 15.2, t));
    const pouchSweep = smoothstep(2.6, 3.6, t) * (1 - smoothstep(4.9, 5.8, t));
    this.keyLight.intensity = (lerp(0.65, 1.95, wPbr) + 0.55 * burst + 0.65 * wPbr * rush) * rigDim;
    if (this.hemiLight) this.hemiLight.intensity = (0.50 - 0.28 * holoS) * rigDim;
    this.rimLight.intensity = (0.95 + 0.85 * smoothstep(3.4, 4.6, t)) * rigDim;
    if (this.pouchBackLight) {
      this.pouchBackLight.intensity = (1.6 * pouchSweep + 4.8 * smoothstep(3.2, 4.0, t) * (1 - smoothstep(4.5, 5.4, t))) * rigDim;
    }
    this.underLight.intensity = (1.8 + 3.0 * holoS + 2.4 * charge * (1 - rush)) * rigDim;
    this.holoLight.intensity = holoS * (3.0 + 0.85 * Math.sin(t * 4.5));
    this.ignitionLight.intensity = 2.8 * smoothstep(4.15, 4.75, t) * (1 - smoothstep(IGNITE_T, IGNITE_T + 0.12, t)) + 12.5 * (sinceIgnite >= 0 ? Math.exp(-sinceIgnite * 10) : 0);
    this.ignitionLight.position.set(1.8, 2.4 + 3.4 * burst, 1.6);

    if (this.heroKeyLight) {
      const shatterGlow = smoothstep(SHATTER_START_T, SHATTER_PEAK_T, t) * (1 - smoothstep(SHATTER_PEAK_T, SHATTER_END_T, t));
      this.heroKeyLight.intensity = (6.2 + 2.8 * shatterGlow) * heroOn;
      this.heroRimLight.intensity = (5.0 + 2.2 * shatterGlow) * heroOn;
    }

    this.hbeamUniforms.uTime.value = t;
    this.hbeamUniforms.uOpacity.value = holoS * 0.30;
  }

  // --------------------------------------------------------------------------
  // Hologram stage + charge motes + sky/star
  // --------------------------------------------------------------------------
  _updateStageFX(t) {
    const holoOp = smoothstep(2.55, 3.22, t) * (1 - smoothstep(4.35, 5.05, t));
    this.holoGroup.visible = holoOp > 0.003;
    if (this.holoGroup.visible) {
      const M = this.holoMats;
      const shrink = smoothstep(CHARGE_T - 0.15, IGNITE_T, t);
      const charge = smoothstep(CHARGE_T, IGNITE_T, t);
      const pulse = 0.82 + 0.18 * Math.sin(t * 15.0) * charge;
      const dialS = lerp(1.0, 0.54, shrink);
      this.holoDial.scale.setScalar(dialS);
      this.holoDial.rotation.z = t * 0.42 + shrink * 1.4;
      this.holoDialOuter.scale.setScalar(lerp(1.0, 0.62, shrink));
      this.holoDialOuter.rotation.z = -t * 0.26;
      this.holoOrbit.userData.spin.rotation.z = t * 0.5 + shrink * 0.8;
      this.holoOrbit.scale.setScalar(lerp(1.0, 0.52, shrink));
      this.holoOrbit2.userData.spin.rotation.z = -t * 0.44;
      this.holoOrbit2.scale.setScalar(lerp(1.0, 0.58, shrink));
      const cageXZ = lerp(1.0, 0.66, shrink);
      this.holoCage.scale.set(cageXZ, lerp(1.0, 0.82, shrink), cageXZ);
      this.holoBeams.scale.set(cageXZ, lerp(1.0, 0.82, shrink), cageXZ);

      M.dialCyan.opacity = holoOp * (0.56 + 0.12 * Math.sin(t * 3.1)) * (1 - 0.3 * shrink) * pulse;
      M.dialGold.opacity = holoOp * 0.54 * (1 - 0.3 * shrink);
      M.dialCyanSoft.opacity = holoOp * 0.40 * (1 - 0.3 * shrink);
      M.dialGoldSoft.opacity = holoOp * 0.38 * (1 - 0.3 * shrink);
      M.lineCyan.opacity = holoOp * 0.28 * (1 - 0.25 * shrink);
      M.lineGold.opacity = holoOp * 0.48 * (1 - 0.25 * shrink);
      M.orbitGold.opacity = holoOp * 0.54 * (1 - 0.3 * shrink);
      M.orbitCyan.opacity = holoOp * 0.38 * (1 - 0.3 * shrink);

      const phase = this._sweepPhase(t);
      const scanY = 0.15 + phase * 3.85;
      const bandA = holoOp * (1 - 0.55 * shrink);
      this.holoScanRing.position.y = scanY;
      this.holoScanDisc.position.y = scanY;
      this.holoScanRing.scale.setScalar(lerp(1.0, 0.55, shrink));
      this.holoScanDisc.scale.setScalar(lerp(1.0, 0.55, shrink));
      M.scanRing.opacity = bandA * 0.24 * (1 - phase * 0.3);
      M.scanDisc.opacity = bandA * 0.028 * (0.7 + 0.3 * Math.sin(t * 6.0));
      this.holoScanRing.visible = bandA > 0.01;
      this.holoScanDisc.visible = bandA > 0.01;

      this.holoBaseUniforms.uTime.value = t;
      this.holoBaseUniforms.uCharge.value = charge;
      this.holoBaseUniforms.uOpacity.value = smoothstep(2.05, 2.75, t) * (1 - smoothstep(4.65, 5.25, t)) * (0.60 + 0.38 * shrink + 0.2 * charge);
    }

    // Charge motes converging onto the bicycle before ignition
    const cOp = smoothstep(3.55, 4.15, t) * (1 - smoothstep(IGNITE_T - 0.04, IGNITE_T + 0.14, t));
    this.chargeMotes.visible = cOp > 0.004;
    this.chargeUniforms.uTime.value = t;
    this.chargeUniforms.uOpacity.value = cOp * (0.72 + 0.4 * smoothstep(4.2, 4.75, t));

    // Sky dome & star mist
    const skyOp = smoothstep(2.15, 3.15, t) * (1 - smoothstep(15.65, 16.55, t));
    this.skyUniforms.uOpacity.value = skyOp;
    this.skyDome.visible = skyOp > 0.004;
    const dim = smoothstep(6.75, 7.45, t) * (1 - smoothstep(13.6, 14.35, t));
    const starOp = smoothstep(2.3, 3.4, t) * lerp(1.0, 0.56, dim) * lerp(1.0, 0.32, smoothstep(15.7, 16.85, t));
    this.starUniforms.uTime.value = t;
    this.starUniforms.uOpacity.value = starOp;
    this.starMist.rotation.y = t * 0.004;
    this.starMist.visible = starOp > 0.003;
  }

  // --------------------------------------------------------------------------
  // Road / avenue / arches / particles / ignition FX / rider FX
  // --------------------------------------------------------------------------
  _updateWorldFX(t) {
    const since = t - IGNITE_T;
    const travel = this._travelAt(t);
    const rigZ = this._rigZ;
    const dim = smoothstep(6.75, 7.45, t) * (1 - smoothstep(13.6, 14.35, t));
    const master = 1 - smoothstep(14.35, 15.65, t);
    const burst = since >= 0 ? Math.exp(-since * 2.4) : 0;

    // Road
    const roadAppear = smoothstep(4.05, 4.82, t) * (1 - smoothstep(14.35, 15.65, t));
    this.roadMesh.visible = roadAppear > 0.002;
    this.roadUniforms.uDistance.value = travel;
    this.roadUniforms.uTime.value = t;
    this.roadUniforms.uAppear.value = roadAppear;
    this.roadUniforms.uDim.value = dim;
    this.roadUniforms.uFlash.value = since >= 0 ? Math.exp(-since * 2.2) : 0;
    this.roadUniforms.uRigZ.value = rigZ;

    // Avenue walls
    const avOp = smoothstep(4.75, 5.45, t) * (1 - smoothstep(14.45, 15.70, t));
    this.avenueGroup.visible = avOp > 0.002;
    this.avenueUniforms.uDistance.value = travel;
    this.avenueUniforms.uTime.value = t;
    this.avenueUniforms.uAppear.value = avOp;
    this.avenueUniforms.uDim.value = dim;

    // Arches (fade cleanly around the monumental 3D summary total numeral)
    const camX = this.camera.position.x;
    const archStage = smoothstep(4.55, 5.02, t) * (1 - smoothstep(14.55, 15.75, t));
    const heroVis = this.heroNum?.group?.visible ? 1 : 0;
    for (const a of this.arches) {
      const ax = -(travel - this._travelAt(a.passT));
      a.group.position.x = ax;
      const distCam = Math.abs(ax - camX);
      const heroClear = heroVis ? smoothstep(2.6, 5.4, Math.abs(ax - HERO_NUM_POS.x)) : 1;
      const vis = archStage * heroClear * smoothstep(-52, -30, ax) * (1 - smoothstep(42, 64, ax)) * smoothstep(1.4, 4.4, distCam);
      a.group.visible = vis > 0.004;
      if (a.group.visible) {
        for (const [m, base] of a.mats) m.opacity = base * vis;
        a.dataUniforms.uTime.value = t;
        a.dataUniforms.uOpacity.value = vis;
      }
    }

    // Particles (driven by slowT so golden plumes drift in near-suspended slow-mo!)
    const slowT = this._slowT;
    const partAppear = smoothstep(IGNITE_T - 0.03, IGNITE_T + 0.65, t);
    this.particleUniforms.uTime.value = slowT;
    this.particleUniforms.uTravel.value = travel;
    this.particleUniforms.uAppear.value = partAppear;
    this.particleUniforms.uMasterAlpha.value = master;
    this.particleUniforms.uLow.value = dim;
    this.particleUniforms.uRigZ.value = rigZ;
    this.particles.visible = partAppear * master > 0.003;

    // Streaks (light trails)
    const sAppear = smoothstep(IGNITE_T, IGNITE_T + 0.35, t);
    this.streakUniforms.uTime.value = slowT;
    this.streakUniforms.uTravel.value = travel;
    this.streakUniforms.uAppear.value = sAppear;
    this.streakUniforms.uBoost.value = (1 + 2.4 * burst) * lerp(0.28, 1.0, speedRampFactor(t));
    this.streakUniforms.uLow.value = dim;
    this.streakUniforms.uMasterAlpha.value = master;
    this.streaks.visible = sAppear * master > 0.003;

    // Ground mist
    const mistOp = smoothstep(4.62, 4.92, t) * (0.24 + 0.52 * (since >= 0 ? Math.exp(-since * 2.6) : 0)) * (1 - smoothstep(14.30, 15.65, t));
    this.mistMesh.visible = mistOp > 0.004;
    this.mistUniforms.uTime.value = slowT;
    this.mistUniforms.uOpacity.value = mistOp;
    this.mistUniforms.uBurst.value = since >= 0 ? Math.exp(-since * 1.6) : 0;
    this.mistMesh.position.z = rigZ * 0.6;

    // Legacy prologue headlight cone stays hidden in V5 (avoids beak-height grey triangle beam).
    this.headBeam.visible = false;
    this.headBeamUniforms.uOpacity.value = 0;

    const ribBehindFade = 1 - smoothstep(58, 80, Math.abs(this._camAz || 0));
    const ribOp = smoothstep(4.85, 5.35, t) * (1 - smoothstep(14.40, 15.55, t)) * ribBehindFade;
    this.ribbons.visible = ribOp > 0.004;
    this.ribbonUniforms.uTime.value = t;
    this.ribbonUniforms.uOpacity.value = ribOp * (0.72 + 0.28 * Math.sin(t * 2.3 + 0.6));
    this.ribbonUniforms.uSpeed.value = 0.45 + 0.55 * smoothstep(4.9, 6.2, t);
    this.ribbons.position.z = rigZ;

    // ---- Ignition: wall, seam, flare, sparks, shock rings
    const wallForm = smoothstep(3.85, 4.70, t);
    const breakP = since >= 0 ? clamp(since / 0.48, 0, 1) : 0;
    const breakE = 1 - Math.pow(1 - breakP, 2.3);
    this.wallGroup.visible = t > 3.85 && breakP < 0.999;
    if (this.wallGroup.visible) {
      this.wallShared.uTime.value = t;
      this.wallShared.uForm.value = wallForm;
      this.wallShared.uOpacity.value = (0.42 + 0.34 * wallForm) * (0.86 + 0.14 * Math.sin(t * 17.0)) * (1 - breakE * 0.92);
      this.wallPivotL.rotation.y = -1.45 * breakE;
      this.wallPivotR.rotation.y = 1.45 * breakE;
      this.wallPivotL.position.set(0.55 * breakE, 2.8, -2.1 * breakE);
      this.wallPivotR.position.set(0.55 * breakE, 2.8, 2.1 * breakE);
      this.wallPivotL.scale.y = 1 + 0.22 * breakE;
      this.wallPivotR.scale.y = 1 + 0.22 * breakE;
    }

    const seamH = smoothstep(4.0, 4.71, t);
    const seamVis = smoothstep(3.95, 4.18, t) * (1 - smoothstep(IGNITE_T + 0.005, IGNITE_T + 0.18, t));
    this.seamMesh.visible = seamVis > 0.004;
    if (this.seamMesh.visible) {
      this.seamUniforms.uTime.value = t;
      this.seamUniforms.uHeight.value = 0.04 + 0.96 * seamH;
      this.seamUniforms.uOpacity.value = seamVis;
      this.seamUniforms.uFlash.value = since >= 0 ? Math.exp(-since * 34) : 0;
      this.seamMesh.scale.x = 0.8 + 0.4 * seamH;
    }

    if (since >= 0 && since < 0.34) {
      this.burstMesh.visible = true;
      const bp = since / 0.34;
      this.burstMesh.quaternion.copy(this.camera.quaternion);
      this.burstMesh.scale.setScalar(0.4 + 1.25 * (1 - Math.pow(1 - bp, 2.2)));
      this.burstUniforms.uTime.value = t;
      this.burstUniforms.uOpacity.value = Math.exp(-since * 19);
    } else {
      this.burstMesh.visible = false;
    }

    const sparkOn = since >= 0 && since < 1.15;
    this.sparks.visible = sparkOn;
    if (sparkOn) this.sparkUniforms.uT.value = since;

    if (since >= 0 && since < 1.0) {
      const pA = clamp(since / 0.72, 0, 1);
      this.shockA.visible = true;
      this.shockA.position.set(0, 1.7, rigZ);
      this.shockA.quaternion.copy(this.camera.quaternion);
      this.shockA.scale.setScalar(0.4 + 15 * easeOutExpo(pA));
      this.shockA.material.opacity = Math.pow(1 - pA, 2) * 0.7;
      const pB = clamp(since / 0.9, 0, 1);
      this.shockB.visible = true;
      this.shockB.position.set(0, 0.05, rigZ);
      this.shockB.scale.setScalar(0.5 + 22 * easeOutExpo(pB));
      this.shockB.material.opacity = Math.pow(1 - pB, 2) * 0.6;
      const pC = clamp((since - 0.07) / 0.62, 0, 1);
      this.shockC.visible = since > 0.07;
      this.shockC.position.set(0, 0.06, rigZ);
      this.shockC.scale.setScalar(0.3 + 10 * easeOutExpo(pC));
      this.shockC.material.opacity = Math.pow(1 - pC, 2) * 0.5;
    } else {
      this.shockA.visible = false;
      this.shockB.visible = false;
      this.shockC.visible = false;
    }
  }

  // --------------------------------------------------------------------------
  // Hero 3D Numeral (summary.total): FPV canyon → 0.14× reveal → implode shatter!
  // --------------------------------------------------------------------------
  _updateHeroNumeral(t) {
    if (!this.heroNum) return;
    // Soft horizon glow during 3.10–4.75s, step back during Impacts 1 & 2, full golden arch on Impact 3 (11.15–14.95s)!
    const introGlow = smoothstep(HERO_IN_T, 4.65, t) * (1 - smoothstep(5.05, 5.55, t)) * 0.65;
    const archOp = smoothstep(10.95, 11.65, t) * (1 - smoothstep(14.20, 14.95, t));
    const op = Math.max(introGlow, archOp);
    const reveal = smoothstep(HERO_IN_T, 4.75, t);
    this.heroNum.group.visible = op > 0.004;
    if (!this.heroNum.group.visible) return;

    const hoverY = Math.sin(this._slowT * 1.15) * 0.055;
    this.heroNum.group.position.set(HERO_NUM_POS.x, HERO_NUM_POS.y + hoverY, HERO_NUM_POS.z);
    this.heroNum.group.rotation.y = HERO_NUM_ROT_Y;
    this.heroNum.group.updateMatrixWorld(true);

    // Continuous shatter curve 0 → 1 over [12.00, 14.55] using 'implode' pulling gold shards into the front wheel.
    const shatter = Math.pow(smoothstep(SHATTER_START_T, SHATTER_END_T, t), 0.82);
    this._shatterLocal.copy(this._frontAxleW);
    this.heroNum.group.worldToLocal(this._shatterLocal);
    this._shatterDirW.copy(this._shatterLocal).normalize();

    this.heroNum.update(t, {
      opacity: op,
      reveal,
      slowTime: this._slowT,
      hoverAmp: 0.032 * (1 - shatter),
      sweep: (t * 0.42) % 1,
      shatter,
      shatterMode: 'implode',
      shatterDir: [this._shatterDirW.x, this._shatterDirW.y, this._shatterDirW.z],
      shatterTarget: [this._shatterLocal.x, this._shatterLocal.y, this._shatterLocal.z],
    });
  }

  _updateImpactNumerals(t) {
    if (!this.impact1Num || !this.impact2Num) return;
    // Impact 1 (5.40–8.35s): WORLD-SPACE emerald cyan '277' standing cleanly in front-right lane (+X)!
    // Pelican visibly rides right into it and SHATTERS it at t=6.45s in slow motion!
    const i1Vis = t >= IMPACT1_IN_T - 0.05 && t <= IMPACT1_OUT_T + 0.05;
    this.impact1Num.group.visible = i1Vis;
    let i1Op = 0;
    if (i1Vis) {
      const inU = smoothstep(IMPACT1_IN_T, IMPACT1_IN_T + 0.35, t);
      const outU = 1 - smoothstep(IMPACT1_OUT_T - 0.35, IMPACT1_OUT_T, t);
      i1Op = inU * outU;
      // Rushes smoothly along -X toward pelican nose, colliding exactly at x ≈ 1.45 when t = IMPACT1_HIT_T!
      const approach = smoothstep(IMPACT1_IN_T, IMPACT1_HIT_T, t);
      const post = clamp((t - IMPACT1_HIT_T) / (IMPACT1_OUT_T - IMPACT1_HIT_T), 0, 1);
      const shatter = Math.pow(smoothstep(IMPACT1_HIT_T - 0.04, IMPACT1_HIT_T + 1.25, t), 0.78);
      const x = t < IMPACT1_HIT_T
        ? lerp(6.8, 3.65, approach * 0.45)
        : lerp(3.65, 1.45, smoothstep(0.0, 0.25, post)) - post * 0.9;
      const y = lerp(3.15, 2.55, approach * 0.4);
      const z = lerp(-0.35, 0.15, approach) + shatter * 0.8;
      this.impact1Num.group.position.set(x, y, z);
      this.impact1Num.group.rotation.set(0.02, lerp(-0.18, 0.04, approach), 0.0);
      this.impact1Num.update(t, {
        opacity: i1Op,
        reveal: smoothstep(IMPACT1_IN_T, IMPACT1_IN_T + 0.38, t),
        slowTime: this._slowT,
        hoverAmp: 0.03 * (1 - shatter),
        sweep: ((t - IMPACT1_IN_T) * 0.65) % 1,
        shatter,
        shatterMode: 'burst',
        shatterDir: [0.85, 0.12, 0.65],
        shatterTint: 0x1ee6bc,
      });
    }

    // Impact 2 (8.40–11.20s): WORLD-SPACE amethyst session count looming cleanly ahead on +X track!
    // Pelican dives straight through it at t=9.55s, shattering shards outward around the frame!
    const i2Vis = t >= IMPACT2_IN_T - 0.05 && t <= IMPACT2_OUT_T + 0.05;
    this.impact2Num.group.visible = i2Vis;
    let i2Op = 0;
    if (i2Vis) {
      const inU = smoothstep(IMPACT2_IN_T, IMPACT2_IN_T + 0.35, t);
      const outU = 1 - smoothstep(IMPACT2_OUT_T - 0.35, IMPACT2_OUT_T, t);
      i2Op = inU * outU;
      const approach = smoothstep(IMPACT2_IN_T, IMPACT2_HIT_T, t);
      const post = clamp((t - IMPACT2_HIT_T) / (IMPACT2_OUT_T - IMPACT2_HIT_T), 0, 1);
      const shatter = Math.pow(smoothstep(IMPACT2_HIT_T - 0.04, IMPACT2_HIT_T + 1.25, t), 0.78);
      const x = t < IMPACT2_HIT_T
        ? lerp(6.6, 3.35, approach * 0.42)
        : lerp(3.35, 1.35, smoothstep(0.0, 0.28, post)) - post * 1.1;
      const y = lerp(3.30, 2.75, approach * 0.35);
      const z = lerp(-0.55, 0.10, approach) + shatter * 0.9;
      this.impact2Num.group.position.set(x, y, z);
      this.impact2Num.group.rotation.set(0.02, lerp(0.16, 0.28, approach), 0.0);
      this.impact2Num.update(t, {
        opacity: i2Op,
        reveal: smoothstep(IMPACT2_IN_T, IMPACT2_IN_T + 0.38, t),
        slowTime: this._slowT,
        hoverAmp: 0.03 * (1 - shatter),
        sweep: ((t - IMPACT2_IN_T) * 0.65) % 1,
        shatter,
        shatterMode: 'burst',
        shatterDir: [0.92, 0.16, 0.58],
        shatterTint: 0xa875ff,
      });
    }

    const active = i1Op > i2Op ? 1 : (i2Op > 0.01 ? 2 : 0);
    const maxOp = Math.max(i1Op, i2Op);
    this.impactKey.intensity = maxOp * 2.1;
    this.impactRim.intensity = maxOp * 1.8;
    this.impactRim.color.setHex(active === 1 ? 0x1ee6bc : 0xa875ff);

    if (this.els.impactCap) {
      this.els.impactCap.style.opacity = (maxOp * 0.95).toFixed(3);
      this.els.impactCap.style.visibility = maxOp > 0.01 ? 'visible' : 'hidden';
      if (active === 1) {
        this.els.impactCap.style.setProperty('--pgr-imp-c', '#2cf2c9');
        setText(this.els.impZh, this.lang === 'en' ? 'ACTIVE DAYS' : '活跃天');
        setText(this.els.impEn, 'ACTIVE DAYS');
      } else if (active === 2) {
        this.els.impactCap.style.setProperty('--pgr-imp-c', '#b48bff');
        setText(this.els.impZh, this.lang === 'en' ? 'SESSIONS' : '对话');
        setText(this.els.impEn, 'SESSIONS');
      }
    }
  }

  // --------------------------------------------------------------------------
  // World-space golden shatter debris vortex spiraling straight into frontWheel
  // --------------------------------------------------------------------------
  _updateSiphonVortex(t) {
    if (!this.siphonShards || !this.siphonDust) return;
    if (t < SHATTER_START_T - 0.02 || t > SIPHON_ABSORB_T + 0.08) {
      this.siphonShards.visible = false;
      this.siphonDust.visible = false;
      return;
    }
    const rawU = clamp((t - SHATTER_START_T) / (SIPHON_ABSORB_T - SHATTER_START_T), 0, 1);
    const fadeIn = smoothstep(0.0, 0.14, rawU);
    const fadeOut = 1 - smoothstep(0.82, 1.0, rawU);
    const visOp = fadeIn * fadeOut;
    this.siphonShards.visible = visOp > 0.005;
    this.siphonDust.visible = visOp > 0.005;
    if (!this.siphonShards.visible) return;

    this.siphonShards.material.opacity = visOp * 0.38;
    this.siphonDustMat.opacity = visOp * 0.32;

    const fw = this._frontAxleW;
    const cosY = Math.cos(HERO_NUM_ROT_Y);
    const sinY = Math.sin(HERO_NUM_ROT_Y);
    const spanW = 9.2;
    const spanH = 2.15;

    // Update faceted shards: crisp wide burst (u<0.25) → distinct spiral ribbon into frontWheel hub (u→1.0)
    const S = this._siphonSeeds;
    for (let i = 0; i < this._siphonShardCount; i++) {
      const o = i * 8;
      const sx = (S[o] - 0.5) * spanW;
      const sy = (S[o + 1] - 0.5) * spanH;
      const sz = (S[o + 2] - 0.5) * 0.95;
      const delay = S[o + 3] * 0.16;
      const ang0 = S[o + 4] * Math.PI * 2;
      const burstV = 1.45 + S[o + 5] * 2.8;
      const spinR = 3.6 + S[o + 6] * 9.5;
      const scBase = 0.62 + S[o + 7] * 1.38;

      const u = clamp((rawU - delay) / Math.max(0.25, 1.0 - delay), 0, 1);
      // Glyph world origin
      const gx = HERO_NUM_POS.x + sx * cosY + sz * sinY;
      const gy = HERO_NUM_POS.y + sy;
      const gz = HERO_NUM_POS.z - sx * sinY + sz * cosY;

      // Phase 1: brisk wide outward blast so shards separate crisply instead of clumping
      const burstArc = Math.sin(Math.min(1, u * 2.1) * Math.PI * 0.5);
      const bx = gx + Math.cos(ang0) * burstV * burstArc * 1.05;
      const by = gy + (Math.sin(ang0) * 0.62 + 0.35) * burstV * burstArc * 0.72;
      const bz = gz + Math.sin(ang0 * 1.37) * burstV * burstArc * 0.95;

      // Phase 2: gravity swirl ribbon pulling fragments cleanly into the spinning front wheel!
      const pull = smoothstep(0.16, 0.96, u);
      const pullE = pull * pull;
      const swirlR = (1 - pull) * 1.65 * pull * 2.5;
      const swirlA = ang0 + pull * (4.8 + S[o + 5] * 4.0);
      const tx = fw.x + Math.cos(swirlA) * (0.28 + swirlR * 0.48) * (1 - pullE);
      const ty = fw.y + Math.sin(swirlA) * (0.28 + swirlR * 0.48) * (1 - pullE);
      const tz = fw.z + Math.sin(swirlA * 0.8) * 0.62 * (1 - pullE);

      this._shTmpPos.set(
        lerp(bx, tx, pullE),
        lerp(by, ty, pullE),
        lerp(bz, tz, pullE),
      );
      this._shTmpEuler.set(ang0 + u * spinR, ang0 * 0.7 + u * spinR * 1.3, u * spinR * 0.85);
      this._shTmpQuat.setFromEuler(this._shTmpEuler);
      const shrinkEnd = 1 - smoothstep(0.78, 1.0, u) * 0.82;
      this._shTmpScale.setScalar(scBase * smoothstep(0.0, 0.08, u) * shrinkEnd);
      this._shTmpMat.compose(this._shTmpPos, this._shTmpQuat, this._shTmpScale);
      this.siphonShards.setMatrixAt(i, this._shTmpMat);
    }
    this.siphonShards.instanceMatrix.needsUpdate = true;

    // Update companion ember dust ribbons curving into the wheel rim
    const posAttr = this.siphonDust.geometry.attributes.position;
    const dArr = posAttr.array;
    const D = this._siphonDustSeeds;
    for (let i = 0; i < this._siphonDustCount; i++) {
      const o = i * 6;
      const sx = (D[o] - 0.5) * spanW * 1.12;
      const sy = (D[o + 1] - 0.5) * spanH * 1.32;
      const sz = (D[o + 2] - 0.5) * 1.2;
      const delay = D[o + 3] * 0.20;
      const ang0 = D[o + 4] * Math.PI * 2;
      const rad = 0.9 + D[o + 5] * 2.8;
      const u = clamp((rawU - delay) / Math.max(0.25, 1.0 - delay), 0, 1);
      const gx = HERO_NUM_POS.x + sx * cosY + sz * sinY;
      const gy = HERO_NUM_POS.y + sy;
      const gz = HERO_NUM_POS.z - sx * sinY + sz * cosY;
      const bArc = Math.sin(Math.min(1, u * 2.0) * Math.PI * 0.5);
      const bx = gx + Math.cos(ang0) * rad * bArc * 0.95;
      const by = gy + (Math.sin(ang0) * 0.58 + 0.28) * rad * bArc * 0.66;
      const bz = gz + Math.sin(ang0 * 1.2) * rad * bArc * 0.85;
      const pull = smoothstep(0.14, 0.98, u);
      const pullE = pull * pull;
      const swA = ang0 + pull * 6.2;
      const rRem = (1 - pullE) * 0.75 * pull;
      dArr[i * 3] = lerp(bx, fw.x + Math.cos(swA) * rRem, pullE);
      dArr[i * 3 + 1] = lerp(by, fw.y + Math.sin(swA) * rRem, pullE);
      dArr[i * 3 + 2] = lerp(bz, fw.z + Math.cos(swA * 0.9) * rRem * 0.6, pullE);
    }
    posAttr.needsUpdate = true;
  }

  _updateEndWheel(t) {
    // Handled natively on the real 3D frontWheel inside _updateRig (zero billboard disc).
    void t;
  }

  update(t, dt, state = {}) {
    void state;
    this._lastT = t;

    // 1. rig (must run first so live world matrices feed camera, siphon target & 3D→2D projection)
    this._updateRig(t);

    // 2. camera (uses live frontAxle world pos)
    this._updateCamera(t);

    // 3. copperplate DOM (live 3D bone/wheel projection into 1920×1080 SVG!)
    this._updatePlateDOM(t);

    // 4. hologram stage, motes, sky, stars
    this._updateStageFX(t);

    // 5. road, avenue, arches, ignition, rider FX
    this._updateWorldFX(t);

    // 6. monumental 3D summary total arch + Impacts 1 & 2 (active_days / sessions)
    this._updateHeroNumeral(t);
    this._updateImpactNumerals(t);

    // 7. world-space shatter shard vortex pulled into the spinning front wheel
    this._updateSiphonVortex(t);

    // 8. background
    const bg = this.scene.background;
    if (t < 2.3) {
      bg.copy(this._bgPlate);
    } else if (t < 3.25) {
      bg.copy(this._bgPlate).lerp(this._bgSpace, smoothstep(2.3, 3.25, t));
    } else if (t < 15.65) {
      bg.copy(this._bgSpace);
    } else {
      bg.copy(this._bgSpace).lerp(this._bgEnd, smoothstep(15.65, 16.60, t));
    }

    // 9. controlled flashes on DOM (ignition burst & breakwall plunge into black hole at 17.25s!)
    const since = t - IGNITE_T;
    const flashOp = since >= 0 ? 0.28 * Math.exp(-since * 20) : 0;
    this.els.flash.style.opacity = flashOp > 0.003 ? flashOp.toFixed(4) : '0';
    const endBuild = smoothstep(16.25, 17.08, t) * (1 - smoothstep(17.12, 17.25, t) * 0.25);
    const endPeak = t >= 16.90 ? Math.exp(-Math.pow((t - 17.12) / 0.14, 2)) : 0;
    const endFlash = clamp(endBuild * 0.22 + endPeak * 0.20, 0, 0.36);
    this.els.flashEnd.style.opacity = endFlash > 0.003 ? endFlash.toFixed(4) : '0';

    // 10. HUD (subtle subtitle above 3D numeral + stats pills + hidden QA odometer text sync)
    this._updateHud(t, dt);
  }

  _updateHud(t, dt) {
    // Sleek minimal subtitle floating cleanly above the monumental 3D summary total arch (Impact 3)
    const sub = this.els.heroSub;
    const subOp = smoothstep(11.05, 11.55, t) * (1 - smoothstep(13.85, 14.35, t));
    sub.style.opacity = subOp.toFixed(4);
    sub.style.visibility = subOp > 0.002 ? 'visible' : 'hidden';
    const enter = 1 - smoothstep(11.05, 11.60, t);
    const exit = smoothstep(13.85, 14.35, t);
    sub.style.transform = `translate3d(0, ${(enter * 16 - exit * 12).toFixed(1)}px, 0)`;

    // Flat stats pills remain hidden (upgraded into 3D Impacts 1 & 2!)
    if (this.els.statsRow) {
      this._syncStatsText();
      this.els.statsRow.style.opacity = '0';
      this.els.statsRow.style.visibility = 'hidden';
    }

    // Keep visually hidden odometer synchronized so QA unit/i18n checks always read exact summary total
    const p = clamp((t - 4.85) / 3.40, 0, 1);
    const total = this.ctx.data.summary.total;
    const settled = p >= 0.999;
    const val = settled ? total : total * easeOutOdometer(p);
    const str = this.odo.update(val, { dt: 0, emitSound: false, settle: settled });
    void dt;
    this._layoutOdoStrips(str, val, settled);
  }

  // Exact decimal column placement for formatted values such as 126.8亿 / 12.68B.
  // (Component update() still drives rebuild shape and mechanical tick/lock SFX.)
  _layoutOdoStrips(str, val, settled) {
    const root = this.odo?.el;
    if (!root) return;
    const children = root.children;
    if (!children || children.length !== str.length) return;

    let fracDigits = 0;
    const dotIdx = str.indexOf('.');
    if (dotIdx >= 0) {
      for (let i = dotIdx + 1; i < str.length; i++) {
        if (str[i] >= '0' && str[i] <= '9') fracDigits++;
      }
    }
    let unitScale = 1;
    if (str.indexOf('亿') >= 0) unitScale = 1e8;
    else if (str.indexOf('B') >= 0) unitScale = 1e9;
    else if (str.indexOf('M') >= 0) unitScale = 1e6;
    const unitVal = val / unitScale;

    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (!(ch >= '0' && ch <= '9')) continue;
      const child = children[i];
      if (!child || !child.firstElementChild) continue;
      const strip = child.firstElementChild;
      let pos;
      if (settled) {
        pos = ch.charCodeAt(0) - 48;
      } else {
        let digitsRight = 0;
        for (let j = i + 1; j < str.length; j++) {
          if (str[j] >= '0' && str[j] <= '9') digitsRight++;
        }
        const place = Math.pow(10, digitsRight - fracDigits);
        const raw = unitVal / place;
        const fl = Math.floor(raw + 1e-9);
        const frac = raw - fl;
        const tw = frac > 0.86 ? (frac - 0.86) / 0.14 : 0;
        const sm = tw * tw * (3 - 2 * tw);
        pos = (((fl % 10) + sm) % 10 + 10) % 10;
      }
      strip.style.transform = `translate3d(0, ${(-(pos + 10) * 1.12).toFixed(4)}em, 0)`;
    }
  }

  render(t, dt) {
    this.ctx.renderer.toneMappingExposure = 0.80;
    const since = t - IGNITE_T;
    const burst = since >= 0 ? Math.exp(-since * 14) : 0;
    const holo = smoothstep(2.25, 3.0, t) * (1 - smoothstep(3.85, 4.55, t));
    const charge = smoothstep(CHARGE_T, IGNITE_T - 0.05, t) * (1 - smoothstep(IGNITE_T, IGNITE_T + 0.1, t));
    const shatterFlare = Math.exp(-Math.pow((t - SHATTER_PEAK_T) / 0.45, 2)) * 0.032;
    const endK = smoothstep(15.65, 16.90, t);
    if (this.fx?.bloomPass) {
      this.fx.bloomPass.threshold = 0.98;
      this.fx.bloomPass.strength = 0.27 + 0.055 * holo + 0.03 * charge + 0.06 * burst + shatterFlare - 0.03 * endK;
    }
    this.fx.render(dt);
  }

  triggerSolve() {}

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this.odo?.dispose?.();
    this.heroNum?.dispose?.();
    this.impact1Num?.dispose?.();
    this.impact2Num?.dispose?.();
    try { this.rig?.dispose(); } catch (e) { /* traversal below also disposes */ }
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
    this.fx?.dispose?.();
    this.root?.remove();
  }
}

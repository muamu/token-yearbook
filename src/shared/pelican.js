// V6 Pelican Rig: Morph2Ghibli sculpted pelican + vintage brass-kettle bicycle (MIT, pelican-multiverse-3track)
// Reused with authorization from reference-projects/pelican-multiverse-3track-main/tracks/track1_threejs_glsl/morphs_2_3_4.js
// Copyright (c) 2026 hobby-programmer-5000 (MIT License)
// - Preserves all 5 switchable vehicles via rig.setVehicle(mode) / opts.vehicle:
//   'bicycle' | 'singularity-skiff' | 'astral-starboard' | 'surfboard' | 'quantum-glider'
// - Exports rig.svgParts for exact 0.0px-drift 3D-projected SVG stroke-draw opening in prologue.js.
// - 100% deterministic (mulberry32 only), Node-safe DataTextures, zero GLSL NaN.

import * as THREE from 'three';
import { createGearGeometry, orientBetween, clamp, lerp, smoothstep, mulberry32 } from './visual-kit.js';
import { createPelicanBayRig, BAY_SCALE, BAY_SPEC } from './pelican-bay.js';

const VALID_VEHICLES = [
  'bicycle',
  'singularity-skiff',
  'astral-starboard',
  'surfboard',
  'quantum-glider',
];

const RIG_SPEC = {
  wheelRadius: 0.34,
  tireTube: 0.028,
  spokes: 32,
  rearAxle: [-0.52, 0.34],
  frontAxle: [0.52, 0.34],
  bottomBracket: [-0.08, 0.31],
  crankLen: 0.175,
  gearRatio: 52 / 18,
  seatPostTop: [-0.24, 0.92],
  headTubeTop: [0.34, 0.86],
  headTubeBot: [0.40, 0.62],
  handlebarGrip: [0.36, 0.99],
  hipPos: [-0.19, 0.99],
  thighLen: 0.45,
  shinLen: 0.46,
  wingspanSpread: 2.22,
};

// Deterministic blink schedule (irregular but repeatable; period 28s, includes a double blink)
const BLINK_PERIOD = 28;
const BLINK_TIMES = [0.86, 2.52, 3.0, 5.08, 6.74, 8.2, 9.66, 11.2, 13.4, 14.86, 16.24, 18.04, 19.68, 21.12, 23.3, 24.86, 26.42];
const BLINK_DUR = 0.145;

// 2-bone planar IK; bendDir = +1 bends knee forward (+X, cycling), bendDir = -1 bends ankle/hock backward (-X, bird standing/surfing)
function solve2BoneIK(hipX, hipY, footX, footY, L1, L2, bendDir = 1) {
  const dx = footX - hipX;
  const dy = footY - hipY;
  const rawDist = Math.hypot(dx, dy);
  const maxReach = L1 + L2 - 0.004;
  const minReach = Math.abs(L1 - L2) + 0.004;
  const dist = clamp(rawDist, minReach, maxReach);
  const cosA = clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
  const angleA = Math.acos(cosA);
  const baseAngle = Math.atan2(dy, dx);
  const kneeAngle = baseAngle + bendDir * angleA;
  return {
    x: hipX + Math.cos(kneeAngle) * L1,
    y: hipY + Math.sin(kneeAngle) * L1,
  };
}

// Second-order damped harmonic follower (pure analytic function of drive omega)
function dampedFollow(omega, wn, zeta) {
  const r = omega / wn;
  const denom = Math.sqrt((1 - r * r) * (1 - r * r) + 4 * zeta * zeta * r * r) || 1;
  return { g: 1 / denom, lag: Math.atan2(2 * zeta * r, 1 - r * r) };
}

// ---------------------------------------------------------------------------
// Node-safe procedural DataTextures (zero document/canvas dependency)
// ---------------------------------------------------------------------------

function createFeatherTextures(size = 128) {
  const bumpData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);
  const rand = mulberry32(202605);
  // Precompute deterministic per-barbule phase offsets
  const barbBias = new Float32Array(size);
  for (let i = 0; i < size; i++) barbBias[i] = (rand() - 0.5) * 0.25;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Subtle herringbone feather barbules angled along the shaft + soft overlapping scallop layers
      const chevron = Math.sin((u * 16.0 + Math.abs(v - 0.5) * 14.0) * Math.PI * 2 + barbBias[y] * 6.0);
      const fineBarb = Math.sin((v * 42.0 + u * 6.0) * Math.PI * 2);
      const scallop = 0.5 + 0.5 * Math.sin(u * Math.PI * 8.0 + Math.sin(v * Math.PI * 6.0) * 0.65);
      const grain = (rand() - 0.5) * 0.14;
      const h = clamp(0.5 + chevron * 0.18 + fineBarb * 0.12 + (scallop - 0.5) * 0.26 + grain, 0, 1);
      const rVal = clamp(0.54 + (1.0 - scallop) * 0.18 - fineBarb * 0.05 + grain * 0.35, 0.35, 0.85);
      const idx = (y * size + x) * 4;
      const bv = Math.round(h * 255);
      const rv = Math.round(rVal * 255);
      bumpData[idx] = bv; bumpData[idx + 1] = bv; bumpData[idx + 2] = bv; bumpData[idx + 3] = 255;
      roughData[idx] = rv; roughData[idx + 1] = rv; roughData[idx + 2] = rv; roughData[idx + 3] = 255;
    }
  }
  const bumpTex = new THREE.DataTexture(bumpData, size, size, THREE.RGBAFormat);
  bumpTex.wrapS = bumpTex.wrapT = THREE.RepeatWrapping;
  bumpTex.repeat.set(3, 2);
  bumpTex.minFilter = THREE.LinearMipmapLinearFilter;
  bumpTex.magFilter = THREE.LinearFilter;
  bumpTex.generateMipmaps = true;
  bumpTex.needsUpdate = true;

  const roughTex = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
  roughTex.wrapS = roughTex.wrapT = THREE.RepeatWrapping;
  roughTex.repeat.set(3, 2);
  roughTex.minFilter = THREE.LinearMipmapLinearFilter;
  roughTex.magFilter = THREE.LinearFilter;
  roughTex.generateMipmaps = true;
  roughTex.needsUpdate = true;

  return { bumpTex, roughTex };
}

function createSurfWoodTexture(size = 128) {
  const data = new Uint8Array(size * size * 4);
  const rand = mulberry32(88412);
  const cCeladon = [44, 168, 158];
  const cAqua = [138, 226, 214];
  const cTeak = [156, 102, 58];
  const cTeakDark = [98, 60, 32];
  for (let y = 0; y < size; y++) {
    const v = y / size; // width across board (0.5 is centerline)
    const distC = Math.abs(v - 0.5) * 2.0; // 0 center .. 1 rails
    for (let x = 0; x < size; x++) {
      const u = x / size; // length nose-to-tail
      const grain = 0.5 + 0.5 * Math.sin(v * 90.0 + Math.sin(u * 14.0 + distC * 6.0) * 1.4 + (rand() - 0.5) * 0.25);
      const isStringer = distC < 0.045;
      const isWoodBand = distC < 0.42;
      const stripe = smoothstep(0.68, 0.72, u) * (1 - smoothstep(0.75, 0.79, u));
      let r, g, b;
      if (isStringer) {
        r = 235; g = 216; b = 178;
      } else if (isWoodBand && stripe < 0.5) {
        const wMix = smoothstep(0.32, 0.42, distC);
        const wr = lerp(cTeak[0], cTeakDark[0], grain * 0.65);
        const wg = lerp(cTeak[1], cTeakDark[1], grain * 0.65);
        const wb = lerp(cTeak[2], cTeakDark[2], grain * 0.65);
        const ar = lerp(cCeladon[0], cAqua[0], 0.3 + 0.4 * Math.sin(u * Math.PI));
        const ag = lerp(cCeladon[1], cAqua[1], 0.3 + 0.4 * Math.sin(u * Math.PI));
        const ab = lerp(cCeladon[2], cAqua[2], 0.3 + 0.4 * Math.sin(u * Math.PI));
        r = lerp(wr, ar, wMix);
        g = lerp(wg, ag, wMix);
        b = lerp(wb, ab, wMix);
      } else if (stripe >= 0.5) {
        r = 242; g = 248; b = 244;
      } else {
        const railGlow = smoothstep(0.72, 1.0, distC);
        r = lerp(cCeladon[0], cAqua[0], railGlow * 0.7 + (1 - u) * 0.22);
        g = lerp(cCeladon[1], cAqua[1], railGlow * 0.7 + (1 - u) * 0.22);
        b = lerp(cCeladon[2], cAqua[2], railGlow * 0.7 + (1 - u) * 0.22);
      }
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(clamp(r, 0, 255));
      data[idx + 1] = Math.round(clamp(g, 0, 255));
      data[idx + 2] = Math.round(clamp(b, 0, 255));
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// Loft & organic geometry builders (pure geometry, outward winding verified)
// ---------------------------------------------------------------------------

function ensureOutwardWinding(geo) {
  const posArr = geo.attributes.position.array;
  const idxArr = geo.index.array;
  let vol = 0;
  for (let t = 0; t < idxArr.length; t += 3) {
    const i0 = idxArr[t] * 3;
    const i1 = idxArr[t + 1] * 3;
    const i2 = idxArr[t + 2] * 3;
    const ax = posArr[i0], ay = posArr[i0 + 1], az = posArr[i0 + 2];
    const bx = posArr[i1], by = posArr[i1 + 1], bz = posArr[i1 + 2];
    const cx = posArr[i2], cy = posArr[i2 + 1], cz = posArr[i2 + 2];
    vol += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  if (vol < 0) {
    for (let t = 0; t < idxArr.length; t += 3) {
      const tmp = idxArr[t + 1];
      idxArr[t + 1] = idxArr[t + 2];
      idxArr[t + 2] = tmp;
    }
    geo.index.needsUpdate = true;
  }
}

function loftGeometry(segX, segR, pointFn, colorFn = null) {
  const positions = [];
  const uvs = [];
  const colors = colorFn ? [] : null;
  const indices = [];
  for (let i = 0; i <= segX; i++) {
    const s = i / segX;
    for (let j = 0; j <= segR; j++) {
      const v = j / segR;
      const a = v * Math.PI * 2;
      const p = pointFn(s, a);
      positions.push(p[0], p[1], p[2]);
      uvs.push(s, v);
      if (colorFn) {
        const c = colorFn(s, a);
        colors.push(c[0], c[1], c[2]);
      }
    }
  }
  const row = segR + 1;
  for (let i = 0; i < segX; i++) {
    for (let j = 0; j < segR; j++) {
      const a = i * row + j;
      const b = (i + 1) * row + j;
      const c = (i + 1) * row + j + 1;
      const d = i * row + j + 1;
      indices.push(a, b, d, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (colorFn) geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  ensureOutwardWinding(geo);
  geo.computeVertexNormals();
  return geo;
}

// Anatomical station sampler using Catmull-Rom interpolation for smooth organic curvature
function buildContinuousPelicanBody() {
  // Exact stations in birdGroup local space (+X forward, +Y up, +Z near side).
  // Matches pelican-multiverse proportions: tail root -> deep boat-keel chest -> muscular S-neck -> flat-crowned skull.
  const stations = [
    // [x,       y,       rZ,    rTop,  rBot]
    [-0.415, 1.040, 0.008, 0.008, 0.007], // tail tip seal
    [-0.365, 1.056, 0.056, 0.044, 0.040], // tail root
    [-0.295, 1.080, 0.118, 0.098, 0.092], // rump
    [-0.190, 1.116, 0.174, 0.146, 0.162], // wide back / hip volume
    [-0.045, 1.148, 0.192, 0.162, 0.188], // boat-keel sternum peak
    [ 0.085, 1.196, 0.160, 0.142, 0.160], // proud breast front
    [ 0.132, 1.268, 0.098, 0.096, 0.102], // muscular lower neck root
    [ 0.156, 1.362, 0.073, 0.073, 0.078], // lower S-neck curve forward
    [ 0.108, 1.462, 0.064, 0.064, 0.068], // mid S-neck tuck back (muscular, never noodle-thin)
    [ 0.120, 1.546, 0.067, 0.066, 0.070], // upper S-neck curve rising forward
    [ 0.154, 1.602, 0.088, 0.090, 0.078], // occiput / skull rear
    [ 0.205, 1.612, 0.090, 0.086, 0.075], // skull crown (orbital zone)
    [ 0.256, 1.594, 0.058, 0.052, 0.050], // sloped forehead
    [ 0.284, 1.584, 0.036, 0.030, 0.028], // bill junction flare
    [ 0.296, 1.580, 0.006, 0.006, 0.006], // seamless front cap tucked inside beak cere
  ];

  const centerCurve = new THREE.CatmullRomCurve3(
    stations.map((st) => new THREE.Vector3(st[0], st[1], 0)),
    false,
    'centripetal',
    0.5
  );
  const radCurve = new THREE.CatmullRomCurve3(
    stations.map((st) => new THREE.Vector3(st[2], st[3], st[4])),
    false,
    'centripetal',
    0.5
  );

  const segX = 52;
  const segR = 26;
  const positions = [];
  const uvs = [];
  const indices = [];
  const basePos = new Float32Array((segX + 1) * (segR + 1) * 3);
  const neckWeights = new Float32Array((segX + 1) * (segR + 1));
  const headWeights = new Float32Array((segX + 1) * (segR + 1));

  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const rad = new THREE.Vector3();
  const upVec = new THREE.Vector3();
  const latVec = new THREE.Vector3(0, 0, 1);

  for (let i = 0; i <= segX; i++) {
    const s = i / segX;
    centerCurve.getPointAt(s, pt);
    centerCurve.getTangentAt(s, tan).normalize();
    radCurve.getPointAt(s, rad);

    // Build smooth frame perpendicular to spine tangent: latVec is always +Z, upVec = lat x tan
    upVec.crossVectors(latVec, tan);
    if (upVec.lengthSq() < 1e-6) upVec.set(0, 1, 0);
    else upVec.normalize();
    // Ensure upVec points generally +Y along upward S-neck and torso
    if (upVec.y < -0.25 && tan.y < 0.7) upVec.negate();

    const rZ = Math.max(0.004, rad.x);
    const rTop = Math.max(0.004, rad.y);
    const rBot = Math.max(0.004, rad.z);

    // Smooth anatomical skinning weights for continuous neck/head flexibility (zero seam tearing!)
    const nw = smoothstep(0.45, 0.72, s);
    const hw = smoothstep(0.76, 0.90, s);

    // Slight flank tuck along mid-torso so folded wings hug body sleekly without protruding
    const flankTuckAmt = 0.065 * Math.exp(-((s - 0.28) / 0.14) * ((s - 0.28) / 0.14));
    // Subtle orbital hollow at crown sides around s ~ 0.88
    const orbitAmt = 0.095 * Math.exp(-((s - 0.88) / 0.045) * ((s - 0.88) / 0.045));
    // Proud rounded boat-keel sternum bias near belly
    const keelAmt = 0.012 * Math.exp(-((s - 0.30) / 0.14) * ((s - 0.30) / 0.14));

    for (let j = 0; j <= segR; j++) {
      const v = j / segR;
      const a = v * Math.PI * 2;
      const ca = Math.cos(a); // +1 dorsal/top, -1 ventral/belly
      const sa = Math.sin(a); // +/-1 lateral (+/-Z)

      let yLocal;
      if (ca >= 0) {
        yLocal = rTop * Math.pow(Math.max(ca, 0), 0.88);
        // Gentle dorsal crest along mid-back and smooth flat crown over skull
        if (s > 0.82 && s < 0.94) yLocal *= 1.0 - 0.08 * Math.pow(Math.max(ca, 0), 3);
      } else {
        const bot = Math.pow(Math.max(-ca, 0), 0.86);
        yLocal = -rBot * bot - keelAmt * Math.pow(Math.max(-ca, 0), 4);
      }

      const orbitPinch = ca > 0.05 && ca < 0.7 ? orbitAmt * Math.exp(-((ca - 0.32) / 0.22) * ((ca - 0.32) / 0.22)) : 0;
      const zLocal = rZ * sa * (1.0 - flankTuckAmt * sa * sa - orbitPinch);

      const wx = pt.x + upVec.x * yLocal;
      const wy = pt.y + upVec.y * yLocal;
      const wz = pt.z + upVec.z * yLocal + zLocal;

      const idx = i * (segR + 1) + j;
      positions.push(wx, wy, wz);
      basePos[idx * 3] = wx;
      basePos[idx * 3 + 1] = wy;
      basePos[idx * 3 + 2] = wz;
      neckWeights[idx] = nw;
      headWeights[idx] = hw;
      uvs.push(s * 2.2, v);
    }
  }

  const row = segR + 1;
  for (let i = 0; i < segX; i++) {
    for (let j = 0; j < segR; j++) {
      const a = i * row + j;
      const b = (i + 1) * row + j;
      const c = (i + 1) * row + j + 1;
      const d = i * row + j + 1;
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.Float32BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  ensureOutwardWinding(geo);
  geo.computeVertexNormals();

  // Build crisp architectural blueprint CAD wireframe sharing the EXACT same `position` attribute!
  // Longitudinal ribs + cross-section contour rings deform identically with the lofted bird body.
  const wireIndices = [];
  for (let i = 0; i <= segX; i += 4) {
    for (let j = 0; j < segR; j++) {
      wireIndices.push(i * row + j, i * row + j + 1);
    }
  }
  for (let j = 0; j < segR; j += 3) {
    for (let i = 0; i < segX; i++) {
      wireIndices.push(i * row + j, (i + 1) * row + j);
    }
  }
  const wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', posAttr);
  wireGeo.setIndex(wireIndices);

  return { geo, wireGeo, basePos, neckWeights, headWeights, vertCount: (segX + 1) * (segR + 1) };
}

// Integrated upper beak (0.54m = 1.59R): raised culmen ridge, slightly spatulate mid-bill, seamless curved hook nail
function makeUpperBeakGeometry(length = 0.54) {
  return loftGeometry(44, 22, (s, a) => {
    const hookT = s > 0.83 ? (s - 0.83) / 0.17 : 0;
    const x = s * length + 0.008 * Math.sin(hookT * Math.PI * 0.5);
    const yc = -0.056 * s - 0.022 * s * s - 0.062 * hookT * hookT * (0.85 + 0.35 * hookT);
    const spatulate = 1.0 + 0.13 * Math.exp(-((s - 0.68) / 0.22) * ((s - 0.68) / 0.22));
    const hookPinch = 1.0 - 0.86 * Math.pow(hookT, 1.35);
    const w = (0.044 * Math.pow(Math.max(1 - s * 0.78, 1e-4), 0.58) * spatulate * hookPinch) + 0.0018;
    const hTop = (0.030 * Math.pow(Math.max(1 - s * 0.82, 1e-4), 0.72) * (1.0 - 0.62 * hookT * hookT)) + 0.0022;
    const hBot = 0.0075 * (1 - s * 0.8) + 0.0015;
    const sinA = Math.sin(a);
    const cosA = Math.cos(a);
    let y;
    if (cosA >= 0) {
      y = yc + hTop * Math.pow(Math.max(cosA, 0), 0.82);
      // Raised rounded culmen ridge flanked by delicate concave longitudinal grooves
      const ridge = 0.0054 * Math.pow(Math.max(cosA, 0), 8) * (1 - s * 0.35);
      const gd = (Math.abs(sinA) - 0.48) / 0.20;
      const groove = -0.0024 * Math.exp(-(gd * gd)) * cosA * (1 - s * 0.45);
      y += ridge + groove;
    } else {
      y = yc + hBot * cosA;
    }
    // Slight cap pinch right at tip for sharp hooked nail silhouette
    const tipSeal = s > 0.985 ? 1.0 - (s - 0.985) / 0.015 * 0.65 : 1.0;
    return [x, y, w * sinA * tipSeal];
  }, (s) => {
    // Vertex color darkens smoothly into warm burnt-sienna at the integrated nail hook
    const hook = smoothstep(0.82, 0.97, s);
    return [lerp(1.0, 0.56, hook), lerp(1.0, 0.30, hook), lerp(1.0, 0.20, hook)];
  });
}

function pouchSeamY(s) {
  return -0.006 - 0.080 * s - 0.014 * s * s;
}

function pouchHalfWidth(s) {
  const spatulate = 1.0 + 0.14 * Math.exp(-((s - 0.56) / 0.26) * ((s - 0.56) / 0.26));
  // Slightly wider than upper bill for authentic supple pelican throat pouch silhouette
  return 0.048 * Math.pow(Math.max(0, Math.sin(Math.PI * (0.05 + 0.90 * s))), 0.52) * spatulate + 0.0025;
}

// Luminous gular pouch: 0.52m length, peak sag depth 0.155m at u = 0.38, subtle elastic pleats
function makePouchGeometry(length = 0.52) {
  return loftGeometry(40, 26, (s, a) => {
    const x = s * length;
    const yTop = pouchSeamY(s);
    // Asymmetric peak tuned so maximum depth ~0.155m sits right at u = 0.38
    const uShift = Math.pow(Math.max(s, 1e-4), 0.72);
    const shapeEnv = Math.pow(Math.max(0, Math.sin(Math.PI * uShift)), 1.05);
    const depth = 0.155 * shapeEnv + 0.004 * (1 - s * 0.5);
    const k = 0.5 - 0.5 * Math.cos(a); // 0 along upper mandible seam .. 1 deepest pouch belly
    const pleat = 1.0 + 0.028 * Math.sin(s * Math.PI * 10.0) * Math.sin(k * Math.PI);
    const y = yTop - depth * Math.pow(Math.max(k, 0), 0.92);
    const bellySwell = 0.78 + 0.44 * Math.sin(Math.PI * Math.pow(Math.max(k, 0), 0.82));
    const z = pouchHalfWidth(s) * Math.sin(a) * bellySwell * pleat;
    return [x, y, z];
  }, (s, a) => {
    // Store translucency thickness proxy in vertex color? No, keep vertex colors clean white and use UV in SSS shader!
    return [1.0, 1.0, 1.0];
  });
}

// Unified parameterized tapered-leaf feather with central rachis arc & tip darkening gradient
function makeFeatherGeometry(len = 0.38, halfWidth = 0.032, bendY = -0.028, tipDarken = 0.0) {
  return loftGeometry(14, 12, (s, a) => {
    // Tapered organic feather vane: rounded base, broad mid-vane, sleek pointed tip
    const env = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(Math.max(s, 0.001), 0.62))), 0.66);
    const w = halfWidth * (env * 1.04 + 0.02 * (1 - s)) + 0.0008;
    const thick = 0.0056 * env + 0.0007;
    const x = -s * len;
    const yc = bendY * s * s;
    const sinA = Math.sin(a);
    const cosA = Math.cos(a);
    // Natural airfoil camber + subtle raised central rachis quill ridge
    const camber = 0.0042 * (1 - sinA * sinA) * env;
    const rachis = 0.0022 * Math.exp(-(sinA * sinA * 26.0)) * (1 - s * 0.7);
    return [x, yc + camber + thick * cosA + rachis, w * sinA];
  }, tipDarken > 0 ? (s) => {
    const shade = lerp(1.0, 1.0 - tipDarken, smoothstep(0.32, 0.96, s));
    return [shade, shade * lerp(1.0, 1.04, smoothstep(0.4, 1.0, s)), shade * lerp(1.0, 1.12, smoothstep(0.4, 1.0, s))];
  } : null);
}

// Soft teardrop feathered thigh cuff ("羽毛裤筒") tucking plumply into belly and tapering gracefully into orange tarsus
function makeThighCuffGeometry() {
  return loftGeometry(22, 18, (s, a) => {
    // y runs from +0.5 (hip socket buried in torso) down to -0.5 (tapered ruffled feather cuff above hock)
    const y = 0.5 - s;
    // Teardrop drumstick envelope: full soft upper belly merge -> gently rounded mid-thigh -> tapered narrow ankle cuff
    const upperFull = Math.sin(Math.PI * Math.pow(Math.max(s, 0.001), 0.52));
    const taper = lerp(1.06, 0.28, Math.pow(s, 1.08));
    const env = taper * (0.86 + 0.24 * upperFull);
    const ruffle = s > 0.72 ? 1.0 + 0.065 * Math.cos(a * 7.0) * smoothstep(0.72, 0.96, s) : 1.0;
    const rx = 0.072 * env * ruffle;
    const rz = 0.058 * env * ruffle;
    const forwardBias = 0.016 * (1 - s) * (1 - s);
    return [rx * Math.cos(a) + forwardBias, y, rz * Math.sin(a)];
  }, (s) => {
    // Subtle belly-contact shadow at top and soft warm-grey feather tip taper at bottom
    const bellyAO = lerp(0.80, 1.0, smoothstep(0.0, 0.34, s));
    const tipShade = lerp(1.0, 0.88, smoothstep(0.70, 1.0, s));
    const k = bellyAO * tipShade;
    return [k, k * lerp(0.97, 1.0, s), k * lerp(0.94, 1.0, s)];
  });
}

function makeTarsusGeometry() {
  return loftGeometry(14, 12, (s, a) => {
    const y = s - 0.5;
    const d1 = (s - 0.08) / 0.12;
    const d2 = (s - 0.92) / 0.14;
    const swell = 1.0 + 0.22 * Math.exp(-(d1 * d1)) + 0.18 * Math.exp(-(d2 * d2));
    const r = lerp(0.0155, 0.0185, s) * swell;
    return [r * Math.cos(a), y, r * Math.sin(a) * 0.92];
  });
}

// True 3D sculpted pelican foot: ankle pad + 3 arched tapering toes + 2 concave webbing membranes
function make3DWebbedFootGeometries() {
  const toesGeoList = [];
  // Helper to build a single tapering arched toe tube
  const makeToe = (pts, r0, r1) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const geo = new THREE.TubeGeometry(curve, 12, 1, 8, false);
    const pos = geo.attributes.position;
    const ctr = new THREE.Vector3();
    const v = new THREE.Vector3();
    for (let i = 0; i <= 12; i++) {
      const u = i / 12;
      curve.getPointAt(u, ctr);
      const r = lerp(r0, r1, Math.pow(u, 0.78)) * (1 + 0.12 * Math.sin(u * Math.PI * 2));
      for (let j = 0; j <= 8; j++) {
        const idx = i * 9 + j;
        v.fromBufferAttribute(pos, idx).sub(ctr).multiplyScalar(r).add(ctr);
        pos.setXYZ(idx, v.x, v.y, v.z);
      }
    }
    geo.computeVertexNormals();
    toesGeoList.push(geo);
  };

  // Three toes fanning forward (+X) + subtle back hallux nub
  makeToe([[-0.015, 0.014, 0], [0.030, 0.008, -0.022], [0.072, 0.004, -0.044], [0.104, 0.002, -0.056]], 0.0125, 0.005); // inner
  makeToe([[-0.015, 0.015, 0], [0.038, 0.010,  0.000], [0.088, 0.005,  0.000], [0.124, 0.002,  0.000]], 0.0135, 0.005); // middle (longest)
  makeToe([[-0.015, 0.014, 0], [0.030, 0.008,  0.022], [0.072, 0.004,  0.044], [0.104, 0.002,  0.056]], 0.0125, 0.005); // outer
  makeToe([[-0.012, 0.015, 0], [-0.036, 0.007, 0.0], [-0.050, 0.004, 0.0]], 0.011, 0.005); // rear hallux balance toe

  // Concave arched webbing skin bridging between inner-middle and middle-outer toes
  const webPositions = [];
  const webIndices = [];
  const buildWebSheet = (zSide) => {
    const baseIdx = webPositions.length / 3;
    const rows = 5;
    const cols = 4;
    for (let i = 0; i <= rows; i++) {
      const u = i / rows; // 0 ankle -> 1 web front edge
      for (let j = 0; j <= cols; j++) {
        const w = j / cols; // 0 middle toe -> 1 outer toe
        const edgeX = lerp(0.116, 0.098, w) - Math.sin(w * Math.PI) * 0.014; // scalloped web notch
        const x = lerp(0.004, edgeX, u);
        const z = zSide * w * lerp(0.006, 0.052, u);
        // Gentle downward arch cupping across toes
        const y = lerp(0.012, 0.003, u) - Math.sin(w * Math.PI) * 0.0028 * u;
        webPositions.push(x, y, z);
      }
    }
    const stride = cols + 1;
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const a = baseIdx + i * stride + j;
        const b = baseIdx + (i + 1) * stride + j;
        const c = baseIdx + (i + 1) * stride + j + 1;
        const d = baseIdx + i * stride + j + 1;
        webIndices.push(a, b, d, b, c, d);
      }
    }
  };
  buildWebSheet(1);
  buildWebSheet(-1);

  const webGeo = new THREE.BufferGeometry();
  webGeo.setAttribute('position', new THREE.Float32BufferAttribute(webPositions, 3));
  webGeo.setIndex(webIndices);
  webGeo.computeVertexNormals();

  // Simple manual merge of the 4 toe BufferGeometries + heel pad into one geometry
  const heelGeo = new THREE.SphereGeometry(0.022, 12, 8);
  heelGeo.scale(1.15, 0.82, 1.0);
  heelGeo.translate(-0.008, 0.016, 0);
  toesGeoList.push(heelGeo);

  let totalV = 0;
  let totalI = 0;
  for (const g of toesGeoList) {
    totalV += g.attributes.position.count;
    totalI += g.index ? g.index.count : g.attributes.position.count;
  }
  const mPos = new Float32Array(totalV * 3);
  const mNorm = new Float32Array(totalV * 3);
  const mIdx = new Uint32Array(totalI);
  let vOff = 0;
  let iOff = 0;
  for (const g of toesGeoList) {
    mPos.set(g.attributes.position.array, vOff * 3);
    mNorm.set(g.attributes.normal.array, vOff * 3);
    if (g.index) {
      for (let k = 0; k < g.index.count; k++) mIdx[iOff + k] = g.index.array[k] + vOff;
      iOff += g.index.count;
    } else {
      for (let k = 0; k < g.attributes.position.count; k++) mIdx[iOff + k] = vOff + k;
      iOff += g.attributes.position.count;
    }
    vOff += g.attributes.position.count;
    g.dispose();
  }
  const toesGeo = new THREE.BufferGeometry();
  toesGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
  toesGeo.setAttribute('normal', new THREE.BufferAttribute(mNorm, 3));
  toesGeo.setIndex(new THREE.BufferAttribute(mIdx, 1));
  return { toesGeo, webGeo };
}

function makeScarfRibbonGeometry(len = 1.08, baseHalfW = 0.025, midHalfW = 0.050, tipHalfW = 0.068, segX = 40, segZ = 6) {
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= segX; i++) {
    const u = i / segX;
    const x = -u * len;
    const hw = u < 0.55
      ? lerp(baseHalfW, midHalfW, smoothstep(0, 0.55, u))
      : lerp(midHalfW, tipHalfW, smoothstep(0.55, 1, u));
    for (let j = 0; j <= segZ; j++) {
      const v = j / segZ;
      const s = v * 2 - 1;
      const notch = Math.pow(u, 8) * (1 - Math.abs(s)) * 0.082;
      positions.push(x + notch, 0, s * hw);
      uvs.push(u, v);
    }
  }
  const row = segZ + 1;
  for (let i = 0; i < segX; i++) {
    for (let j = 0; j < segZ; j++) {
      const a = i * row + j;
      const b = (i + 1) * row + j;
      const c = (i + 1) * row + j + 1;
      const d = i * row + j + 1;
      indices.push(a, b, d, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function makeSaddleGeometry() {
  const geo = new THREE.SphereGeometry(1, 32, 18);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);
    const widthScale = nx > 0 ? lerp(0.085, 0.028, Math.pow(nx, 0.8)) : lerp(0.085, 0.106, -nx);
    const x = nx * 0.118 - 0.01;
    const z = nz * widthScale;
    const y = ny * 0.021 + (nx < -0.2 ? 0.008 * (-nx - 0.2) : 0);
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function makeSurfboardGeometry() {
  // Sculpted hydrodynamic shortboard (~2.42m long, rocker nose rising smoothly up, sharp rails, subtle deck concave)
  return loftGeometry(44, 24, (s, a) => {
    const x = lerp(-1.14, 1.28, s); // tail -1.14 -> pointed nose +1.28
    // Classic shortboard planform outline: wide sweet spot at s ~ 0.48, squash/diamond tail, curved nose
    const outline = s < 0.08
      ? lerp(0.11, 0.26, smoothstep(0.0, 0.08, s))
      : Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(s, 0.86))), 0.62) * 0.345 + 0.02 * (1 - s);
    const rocker = 0.16 * Math.pow(Math.max(0, s - 0.52) / 0.48, 2.2) + 0.042 * Math.pow(Math.max(0, 0.28 - s) / 0.28, 2.0);
    const thickness = 0.046 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(s, 0.9))), 0.68) + 0.006;
    const sinA = Math.sin(a);
    const cosA = Math.cos(a);
    // Sharper lower edge rail, slightly crowned top deck
    const y = rocker + (cosA >= 0
      ? thickness * 0.62 * Math.pow(Math.max(cosA, 0), 0.68)
      : -thickness * 0.92 * Math.pow(Math.max(-cosA, 0), 0.58));
    // Slight rail pinch
    const z = outline * sinA * (1.0 - 0.05 * Math.pow(Math.abs(cosA), 3));
    return [x, y, z];
  });
}

function makeStarboardGeometry() {
  // Celestial crescent light-sail surfboard (~2.38m long, flared winged tail, crystalline tapered prow)
  return loftGeometry(42, 22, (s, a) => {
    const x = lerp(-1.12, 1.26, s);
    const flare = 0.075 * Math.exp(-((s - 0.16) / 0.14) * ((s - 0.16) / 0.14));
    const width = (Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(s, 0.82))), 0.64) * 0.33 + flare) + 0.015;
    const rocker = 0.12 * Math.pow(Math.max(0, s - 0.58) / 0.42, 2.1) + 0.05 * Math.pow(Math.max(0, 0.24 - s) / 0.24, 1.8);
    const thick = 0.032 * Math.pow(Math.max(0, Math.sin(Math.PI * s)), 0.56) + 0.006;
    const sinA = Math.sin(a);
    const cosA = Math.cos(a);
    const facetTop = Math.pow(Math.max(Math.abs(cosA), 0), 0.72);
    const y = rocker + (cosA >= 0 ? thick * 0.65 * facetTop : -thick * 0.95 * facetTop);
    return [x, y, width * sinA];
  });
}

function makeSkiffHullGeometry() {
  // Sleek obsidian anti-gravity curvature skiff hull (sharp chined dorsal keel + streamlined prow)
  return loftGeometry(38, 18, (s, a) => {
    const x = lerp(-1.18, 1.38, s);
    const width = (0.31 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(s, 0.74))), 0.68) + 0.012);
    const deckY = 0.08 * Math.pow(Math.max(0, 0.35 - s) / 0.35, 1.5) - 0.04 * Math.pow(Math.max(0, s - 0.72) / 0.28, 1.8);
    const thick = 0.072 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(s, 0.78))), 0.6) + 0.008;
    const sinA = Math.sin(a);
    const cosA = Math.cos(a);
    // Flat recessed deck top, sharp faceted V-hull keel below
    let y;
    if (cosA >= 0) {
      y = deckY + thick * 0.42 * Math.min(1, Math.pow(Math.max(cosA, 0), 0.45));
    } else {
      y = deckY - thick * 1.15 * Math.pow(Math.max(-cosA, 0), 1.35);
    }
    return [x, y, width * sinA];
  });
}

function makeSkiffWingGeometry(side = 1) {
  // Sharp forward-swept blade wing emerging from the skiff hull flanks
  const shape = new THREE.Shape();
  shape.moveTo(-0.56, 0.0);
  shape.lineTo(0.28, 0.0);
  shape.lineTo(0.76, 0.48 * side); // forward-swept razor leading tip
  shape.lineTo(0.46, 0.62 * side);
  shape.lineTo(-0.08, 0.26 * side);
  shape.lineTo(-0.68, 0.22 * side);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  geo.rotateX(-Math.PI / 2); // lies in XZ plane
  geo.translate(0, -0.011, 0);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// Morph2Ghibli sculpted tube & feather helpers (from pelican-multiverse-3track)
// ---------------------------------------------------------------------------

function buildTaperedCurveGeo(curve, segs, radSegs, radiusFn) {
  const frames = curve.computeFrenetFrames(segs, false);
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const p = curve.getPointAt(u);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const [rx, rz] = radiusFn(u);
    for (let j = 0; j <= radSegs; j++) {
      const v = (j / radSegs) * Math.PI * 2;
      const sinV = Math.sin(v);
      const cosV = Math.cos(v);
      const vx = p.x + (N.x * cosV * rx + B.x * sinV * rz);
      const vy = p.y + (N.y * cosV * rx + B.y * sinV * rz);
      const vz = p.z + (N.z * cosV * rx + B.z * sinV * rz);
      positions.push(vx, vy, vz);
      uvs.push(u, j / radSegs);
    }
  }
  const stride = radSegs + 1;
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < radSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + j + 1;
      const d = i * stride + j + 1;
      indices.push(a, d, b, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function makeSculptedFeatherGeo(len, width, thickness, droop = 0.04) {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-len * 0.45, droop * 0.4, 0),
    new THREE.Vector3(-len, -droop, 0),
  ]);
  return buildTaperedCurveGeo(curve, 10, 8, (u) => {
    const w = Math.sin(Math.pow(Math.max(u, 1e-4), 0.55) * Math.PI) * width + 0.004;
    const th = Math.sin(Math.pow(Math.max(u, 1e-4), 0.55) * Math.PI) * thickness + 0.003;
    return [th, w];
  });
}

function createInkOutlineMat(thickness = 0.0055, colorHex = 0x221814) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: true,
    depthWrite: true,
    uniforms: {
      uThickness: { value: thickness },
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      uniform float uThickness;
      void main() {
        vec3 n = length(normal) > 1e-5 ? normalize(normal) : vec3(0.0, 1.0, 0.0);
        vec3 extruded = position + n * uThickness;
        vec4 mvPos = modelViewMatrix * vec4(extruded, 1.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        if (uOpacity < 0.02) discard;
        gl_FragColor = vec4(uColor, uOpacity);
      }
    `,
  });
}

function sampleCurvePts(curve, steps = 20) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const p = curve.getPointAt(i / steps);
    pts.push([p.x, p.y, p.z]);
  }
  return pts;
}

function circlePts(cx, cy, cz, r, segs = 40, plane = 'xy') {
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const c = Math.cos(a) * r;
    const s = Math.sin(a) * r;
    if (plane === 'xy') pts.push([cx + c, cy + s, cz]);
    else if (plane === 'xz') pts.push([cx + c, cy, cz + s]);
    else pts.push([cx, cy + c, cz + s]);
  }
  return pts;
}

function arcPts(cx, cy, cz, r, startA, endA, segs = 28) {
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const a = lerp(startA, endA, i / segs);
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, cz]);
  }
  return pts;
}

// ---------------------------------------------------------------------------
// Material stage presets (V6 Morph2Ghibli calibrated warm storybook palette)
// ---------------------------------------------------------------------------

const STAGE_PRESETS = {
  body: {
    lowpoly: { color: 0x24395f, emissive: 0x0e2c4a, emissiveIntensity: 0.62, metalness: 0.18, roughness: 0.6, opacity: 1, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: true, sheen: 0 },
    pbr: { color: 0xf6eedf, emissive: 0x221b14, emissiveIntensity: 0.08, metalness: 0.01, roughness: 0.72, opacity: 1, clearcoat: 0.03, clearcoatRoughness: 0.62, flatShading: false, sheen: 0.22 },
    quantum: { color: 0x162344, emissive: 0x2fd6ff, emissiveIntensity: 0.58, metalness: 0.2, roughness: 0.25, opacity: 0.24, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: false, sheen: 0 },
  },
  thigh: {
    lowpoly: { color: 0x223659, emissive: 0x0d2844, emissiveIntensity: 0.56, metalness: 0.18, roughness: 0.62, opacity: 1, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: true, sheen: 0 },
    pbr: { color: 0xe28d34, emissive: 0x2e1404, emissiveIntensity: 0.06, metalness: 0.02, roughness: 0.48, opacity: 1, clearcoat: 0.16, clearcoatRoughness: 0.44, flatShading: false, sheen: 0.10 },
    quantum: { color: 0x2e2048, emissive: 0xffa040, emissiveIntensity: 0.78, metalness: 0.15, roughness: 0.28, opacity: 0.34, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: false, sheen: 0 },
  },
  primary: {
    lowpoly: { color: 0x1a2b4c, emissive: 0x0b2340, emissiveIntensity: 0.52, metalness: 0.18, roughness: 0.66, opacity: 1, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: true, sheen: 0 },
    pbr: { color: 0x455666, emissive: 0x0d121a, emissiveIntensity: 0.06, metalness: 0.04, roughness: 0.64, opacity: 1, clearcoat: 0.06, clearcoatRoughness: 0.54, flatShading: false, sheen: 0.14 },
    quantum: { color: 0x1a2350, emissive: 0x6fb8ff, emissiveIntensity: 0.85, metalness: 0.2, roughness: 0.24, opacity: 0.32, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: false, sheen: 0 },
  },
  secondary: {
    lowpoly: { color: 0x20345a, emissive: 0x0c2646, emissiveIntensity: 0.52, metalness: 0.18, roughness: 0.64, opacity: 1, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: true, sheen: 0 },
    pbr: { color: 0xe6d4b6, emissive: 0x1e160d, emissiveIntensity: 0.06, metalness: 0.02, roughness: 0.70, opacity: 1, clearcoat: 0.04, clearcoatRoughness: 0.58, flatShading: false, sheen: 0.18 },
    quantum: { color: 0x1c2650, emissive: 0x5ad8ff, emissiveIntensity: 0.74, metalness: 0.2, roughness: 0.24, opacity: 0.28, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: false, sheen: 0 },
  },
  beak: {
    lowpoly: { color: 0x27455f, emissive: 0x103550, emissiveIntensity: 0.52, metalness: 0.2, roughness: 0.62, opacity: 1, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: true },
    pbr: { color: 0xf2b552, emissive: 0x3b1f05, emissiveIntensity: 0.09, metalness: 0.05, roughness: 0.36, opacity: 1, clearcoat: 0.26, clearcoatRoughness: 0.34, flatShading: false },
    quantum: { color: 0x2a2348, emissive: 0xffb84d, emissiveIntensity: 0.9, metalness: 0.2, roughness: 0.2, opacity: 0.32, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: false },
  },
  pouch: {
    lowpoly: { color: 0x2b3f63, emissive: 0x122a4a, emissiveIntensity: 0.52, metalness: 0.15, roughness: 0.66, opacity: 1, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: true },
    pbr: { color: 0xe28d34, emissive: 0x4e1c06, emissiveIntensity: 0.14, metalness: 0.02, roughness: 0.42, opacity: 0.98, clearcoat: 0.16, clearcoatRoughness: 0.44, flatShading: false },
    quantum: { color: 0x3a2440, emissive: 0xffa94d, emissiveIntensity: 0.88, metalness: 0.1, roughness: 0.24, opacity: 0.34, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: false },
  },
  frame: {
    lowpoly: { color: 0x28405f, emissive: 0x113a55, emissiveIntensity: 0.56, metalness: 0.3, roughness: 0.58, opacity: 1, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: true },
    pbr: { color: 0x354652, emissive: 0x0b1016, emissiveIntensity: 0.08, metalness: 0.55, roughness: 0.32, opacity: 1, clearcoat: 0.65, clearcoatRoughness: 0.20, flatShading: false },
    quantum: { color: 0x162a52, emissive: 0x3fe8ff, emissiveIntensity: 0.95, metalness: 0.3, roughness: 0.2, opacity: 0.38, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: false },
  },
  chrome: {
    lowpoly: { color: 0x33506f, emissive: 0x143548, emissiveIntensity: 0.45, metalness: 0.4, roughness: 0.5, opacity: 1, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: true },
    pbr: { color: 0xd9a845, emissive: 0x261804, emissiveIntensity: 0.08, metalness: 0.82, roughness: 0.26, opacity: 1, clearcoat: 0.36, clearcoatRoughness: 0.18, flatShading: false },
    quantum: { color: 0x1a3058, emissive: 0x6eeaff, emissiveIntensity: 0.85, metalness: 0.4, roughness: 0.2, opacity: 0.38, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: false },
  },
  steel: {
    lowpoly: { color: 0x2d4462, emissive: 0x0f2c46, emissiveIntensity: 0.45, metalness: 0.35, roughness: 0.55, opacity: 1, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: true },
    pbr: { color: 0x5c6874, emissive: 0x0a0f14, emissiveIntensity: 0.05, metalness: 0.82, roughness: 0.30, opacity: 1, clearcoat: 0.18, clearcoatRoughness: 0.28, flatShading: false },
    quantum: { color: 0x162a52, emissive: 0x6eeaff, emissiveIntensity: 0.8, metalness: 0.4, roughness: 0.22, opacity: 0.34, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: false },
  },
  obsidian: {
    lowpoly: { color: 0x1a2c4a, emissive: 0x0a2540, emissiveIntensity: 0.5, metalness: 0.45, roughness: 0.48, opacity: 1, clearcoat: 0, clearcoatRoughness: 0.25, flatShading: true },
    pbr: { color: 0x141925, emissive: 0x060b16, emissiveIntensity: 0.2, metalness: 0.78, roughness: 0.18, opacity: 1, clearcoat: 0.92, clearcoatRoughness: 0.12, flatShading: false },
    quantum: { color: 0x101c38, emissive: 0x3fd8ff, emissiveIntensity: 0.65, metalness: 0.5, roughness: 0.22, opacity: 0.45, clearcoat: 0.4, clearcoatRoughness: 0.2, flatShading: false },
  },
  tire: {
    lowpoly: { color: 0x17253c, emissive: 0x081a28, emissiveIntensity: 0.35, metalness: 0.1, roughness: 0.85, opacity: 1, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: true },
    pbr: { color: 0x2a2724, emissive: 0x060504, emissiveIntensity: 0.04, metalness: 0.04, roughness: 0.78, opacity: 1, clearcoat: 0.04, clearcoatRoughness: 0.72, flatShading: false },
    quantum: { color: 0x101c38, emissive: 0x2498ff, emissiveIntensity: 0.42, metalness: 0.1, roughness: 0.5, opacity: 0.22, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: false },
  },
  saddle: {
    lowpoly: { color: 0x2a3c56, emissive: 0x0c2230, emissiveIntensity: 0.4, metalness: 0.15, roughness: 0.72, opacity: 1, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: true },
    pbr: { color: 0x73492c, emissive: 0x1e1008, emissiveIntensity: 0.08, metalness: 0.05, roughness: 0.54, opacity: 1, clearcoat: 0.18, clearcoatRoughness: 0.40, flatShading: false },
    quantum: { color: 0x261942, emissive: 0xa478ff, emissiveIntensity: 0.5, metalness: 0.1, roughness: 0.4, opacity: 0.26, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: false },
  },
  lens: {
    lowpoly: { color: 0x3b6e94, emissive: 0x2266aa, emissiveIntensity: 0.7, metalness: 0.2, roughness: 0.2, opacity: 0.9, clearcoat: 0.8, clearcoatRoughness: 0.1, flatShading: false },
    pbr: { color: 0x9ad8f0, emissive: 0x1c4a66, emissiveIntensity: 0.28, metalness: 0.25, roughness: 0.14, opacity: 0.92, clearcoat: 0.95, clearcoatRoughness: 0.08, flatShading: false },
    quantum: { color: 0x7ef0ff, emissive: 0x4ae6ff, emissiveIntensity: 1.1, metalness: 0.2, roughness: 0.12, opacity: 0.75, clearcoat: 0.9, clearcoatRoughness: 0.08, flatShading: false },
  },
  scarf: {
    lowpoly: { color: 0xb63f32, emissive: 0x350c08, emissiveIntensity: 0.38, metalness: 0.04, roughness: 0.8, opacity: 1, clearcoat: 0, clearcoatRoughness: 0.4, flatShading: true, doubleSide: true },
    pbr: { color: 0xdc4430, emissive: 0x3a0c06, emissiveIntensity: 0.16, metalness: 0.04, roughness: 0.62, opacity: 1, clearcoat: 0.08, clearcoatRoughness: 0.58, flatShading: false, doubleSide: true, sheen: 0.45 },
    quantum: { color: 0x421e38, emissive: 0xff7f7a, emissiveIntensity: 0.96, metalness: 0.1, roughness: 0.34, opacity: 0.76, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: false, doubleSide: true },
  },
  leg: {
    lowpoly: { color: 0xb87c4b, emissive: 0x2c1608, emissiveIntensity: 0.35, metalness: 0.05, roughness: 0.75, opacity: 1, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: true, doubleSide: true },
    pbr: { color: 0xe28d34, emissive: 0x2a1204, emissiveIntensity: 0.07, metalness: 0.03, roughness: 0.46, opacity: 1, clearcoat: 0.2, clearcoatRoughness: 0.40, flatShading: false, doubleSide: true },
    quantum: { color: 0x2e2048, emissive: 0xffa040, emissiveIntensity: 0.85, metalness: 0.1, roughness: 0.3, opacity: 0.40, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: false, doubleSide: true },
  },
  glow: {
    lowpoly: { color: 0x8fd4ff, emissive: 0x2f9bd6, emissiveIntensity: 0.95, metalness: 0.2, roughness: 0.4, opacity: 1, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: false },
    pbr: { color: 0xffeed0, emissive: 0xf0ad4c, emissiveIntensity: 0.55, metalness: 0.28, roughness: 0.24, opacity: 1, clearcoat: 0.45, clearcoatRoughness: 0.2, flatShading: false },
    quantum: { color: 0x1a3058, emissive: 0x6eeaff, emissiveIntensity: 1.35, metalness: 0.2, roughness: 0.2, opacity: 0.88, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: false },
  },
  glowCyan: {
    lowpoly: { color: 0x6fe8ff, emissive: 0x2bc6ff, emissiveIntensity: 1.1, metalness: 0.1, roughness: 0.25, opacity: 1, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: false },
    pbr: { color: 0x80f0ff, emissive: 0x2ad8ff, emissiveIntensity: 1.15, metalness: 0.1, roughness: 0.18, opacity: 1, clearcoat: 0.4, clearcoatRoughness: 0.15, flatShading: false },
    quantum: { color: 0x8ef2ff, emissive: 0x4ae6ff, emissiveIntensity: 1.45, metalness: 0.1, roughness: 0.15, opacity: 0.95, clearcoat: 0, clearcoatRoughness: 0.2, flatShading: false },
  },
  glowRed: {
    lowpoly: { color: 0xff9a8f, emissive: 0xff5a4a, emissiveIntensity: 0.95, metalness: 0.1, roughness: 0.4, opacity: 1, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: false },
    pbr: { color: 0xe63c48, emissive: 0xc22230, emissiveIntensity: 0.78, metalness: 0.12, roughness: 0.28, opacity: 1, clearcoat: 0.52, clearcoatRoughness: 0.20, flatShading: false },
    quantum: { color: 0x3a1a3a, emissive: 0xff6e9a, emissiveIntensity: 1.25, metalness: 0.1, roughness: 0.2, opacity: 0.88, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: false },
  },
  surfDeck: {
    lowpoly: { color: 0x2b6d7c, emissive: 0x104456, emissiveIntensity: 0.5, metalness: 0.15, roughness: 0.55, opacity: 1, clearcoat: 0, clearcoatRoughness: 0.3, flatShading: true },
    pbr: { color: 0xffffff, emissive: 0x06282a, emissiveIntensity: 0.08, metalness: 0.06, roughness: 0.16, opacity: 1, clearcoat: 0.96, clearcoatRoughness: 0.08, flatShading: false },
    quantum: { color: 0x183c5c, emissive: 0x3de8d8, emissiveIntensity: 0.85, metalness: 0.2, roughness: 0.18, opacity: 0.56, clearcoat: 0.5, clearcoatRoughness: 0.16, flatShading: false },
  },
  starDeck: {
    lowpoly: { color: 0x2a3f78, emissive: 0x162d68, emissiveIntensity: 0.65, metalness: 0.25, roughness: 0.45, opacity: 1, clearcoat: 0, clearcoatRoughness: 0.25, flatShading: true },
    pbr: { color: 0x2e4a9e, emissive: 0x3858e8, emissiveIntensity: 0.46, metalness: 0.36, roughness: 0.18, opacity: 0.92, clearcoat: 0.95, clearcoatRoughness: 0.10, flatShading: false },
    quantum: { color: 0x2c3690, emissive: 0x7a8aff, emissiveIntensity: 1.05, metalness: 0.3, roughness: 0.15, opacity: 0.65, clearcoat: 0.6, clearcoatRoughness: 0.12, flatShading: false },
  },
};

// ---------------------------------------------------------------------------
// Custom NaN-safe Shaders (Aura, Headlight Beam, Thruster Plume, Foam Wake)
// ---------------------------------------------------------------------------

const AURA_VERTEX = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  varying vec3 vLocal;
  void main() {
    vLocal = position;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vec3 nW = mat3(modelMatrix) * normal;
    vNormalW = length(nW) > 1e-5 ? normalize(nW) : vec3(0.0, 1.0, 0.0);
    vec3 vD = cameraPosition - worldPos.xyz;
    vViewDir = length(vD) > 1e-5 ? normalize(vD) : vec3(0.0, 0.0, 1.0);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const AURA_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  varying vec3 vLocal;
  void main() {
    vec3 n = length(vNormalW) > 1e-5 ? normalize(vNormalW) : vec3(0.0, 1.0, 0.0);
    vec3 v = length(vViewDir) > 1e-5 ? normalize(vViewDir) : vec3(0.0, 0.0, 1.0);
    float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float fres = pow(max(1.0 - ndv, 1e-4), 2.2);
    float wave = sin(vLocal.x * 14.0 - uTime * 6.0 + sin(vLocal.y * 9.0 + uTime * 3.0) * 1.8 + vLocal.z * 11.0);
    float flow = 0.5 + 0.5 * wave;
    vec3 cyan = vec3(0.30, 0.88, 1.0);
    vec3 violet = vec3(0.62, 0.46, 1.0);
    vec3 gold = vec3(1.0, 0.80, 0.36);
    vec3 col = mix(cyan, violet, smoothstep(0.25, 0.78, flow));
    col = mix(col, gold, smoothstep(0.8, 1.0, flow) * 0.85);
    float intensity = fres * 1.35 + flow * 0.32 + 0.06;
    float alpha = clamp((fres * 0.85 + flow * 0.22) * uOpacity, 0.0, 1.0);
    gl_FragColor = vec4(max(col * intensity, vec3(0.0)), alpha);
  }
`;

const BEAM_VERTEX = /* glsl */ `
  varying float vAlong;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  uniform float uLength;
  void main() {
    vAlong = clamp(-position.y / max(uLength, 1e-4), 0.0, 1.0);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vec3 nW = mat3(modelMatrix) * normal;
    vNormalW = length(nW) > 1e-5 ? normalize(nW) : vec3(0.0, 1.0, 0.0);
    vec3 vD = cameraPosition - wp.xyz;
    vViewDir = length(vD) > 1e-5 ? normalize(vD) : vec3(0.0, 0.0, 1.0);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const BEAM_FRAGMENT = /* glsl */ `
  uniform float uIntensity;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying float vAlong;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  void main() {
    vec3 n = length(vNormalW) > 1e-5 ? normalize(vNormalW) : vec3(0.0, 1.0, 0.0);
    vec3 v = length(vViewDir) > 1e-5 ? normalize(vViewDir) : vec3(0.0, 0.0, 1.0);
    float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float softEdge = pow(max(ndv, 1e-4), 2.1);
    float along = clamp(vAlong, 0.0, 1.0);
    float falloff = pow(max(1.0 - along, 1e-4), 2.2)
      * smoothstep(0.0, 0.09, along)
      * smoothstep(1.0, 0.78, along);
    float a = clamp(softEdge * falloff * uIntensity * 0.16, 0.0, 1.0);
    vec3 warm = mix(uColorA, uColorB, smoothstep(0.1, 0.92, along));
    gl_FragColor = vec4(max(warm * a, vec3(0.0)), a);
  }
`;

const FOAM_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FOAM_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    float u = vUv.x;
    float v = abs(vUv.y - 0.5) * 2.0;
    float stream = 0.5 + 0.5 * sin(u * 24.0 - uTime * 11.0 + sin(vUv.y * 14.0 + uTime * 4.0) * 1.4);
    float froth = 0.5 + 0.5 * sin(u * 42.0 - uTime * 18.0 - v * 9.0);
    float edgeFade = pow(max(1.0 - v, 1e-4), 1.65);
    float lenFade = smoothstep(0.0, 0.14, u) * pow(max(1.0 - u, 1e-4), 1.45);
    float alpha = clamp(edgeFade * lenFade * (0.45 + 0.35 * stream + 0.2 * froth) * uOpacity, 0.0, 0.92);
    vec3 aqua = vec3(0.46, 0.94, 0.92);
    vec3 white = vec3(0.95, 0.99, 1.0);
    vec3 col = mix(aqua, white, smoothstep(0.25, 0.85, stream * 0.7 + edgeFade * 0.5));
    gl_FragColor = vec4(max(col * (0.85 + 0.35 * froth), vec3(0.0)), alpha);
  }
`;

// ---------------------------------------------------------------------------
// createPelicanRig
// ---------------------------------------------------------------------------

export function createPelicanRig({ stage = 'pbr', envMap = null, vehicle = 'bicycle' } = {}) {
  const group = new THREE.Group();
  group.name = 'PelicanRig';
  const pivot = new THREE.Group();
  pivot.name = 'PelicanPivot';
  group.add(pivot);

  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  const trackGeo = (g) => { geometries.add(g); return g; };
  const trackMat = (m) => { materials.add(m); return m; };
  const trackTex = (t) => { textures.add(t); return t; };

  const { bumpTex: featherBumpTex, roughTex: featherRoughTex } = createFeatherTextures(128);
  const surfWoodTex = createSurfWoodTexture(128);
  trackTex(featherBumpTex);
  trackTex(featherRoughTex);
  trackTex(surfWoodTex);

  // Uniform blocks for custom physical material shaders (NaN-safe, composable with prologue.js!)
  const featherRimUniforms = {
    uFeatherRim: { value: 0.0 },
  };
  const pouchSSSUniforms = {
    uPouchSSS: { value: 1.0 },
    uPouchTime: { value: 0.0 },
    uPouchOpen: { value: 0.0 },
  };

  // --- Solid materials (blended per stage) ---
  const mats = {};
  const flatState = {};
  for (const role of Object.keys(STAGE_PRESETS)) {
    const P = STAGE_PRESETS[role].pbr;
    const isFeather = role === 'body' || role === 'thigh' || role === 'secondary' || role === 'primary';
    const m = new THREE.MeshPhysicalMaterial({
      color: P.color,
      roughness: P.roughness,
      metalness: P.metalness,
      clearcoat: P.clearcoat ?? 0,
      clearcoatRoughness: P.clearcoatRoughness ?? 0.2,
      sheen: P.sheen ?? 0,
      sheenRoughness: role === 'scarf' ? 0.55 : 0.64,
      sheenColor: new THREE.Color(role === 'scarf' ? 0xff9b7d : role === 'primary' ? 0x9cb8d4 : 0xe8d4b4),
      envMap: envMap || null,
      envMapIntensity: role === 'chrome' || role === 'obsidian' ? 0.55 : (isFeather ? (role === 'body' || role === 'thigh' ? 0.22 : 0.26) : 0.34),
      side: P.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
      vertexColors: false,
      bumpMap: isFeather ? featherBumpTex : null,
      bumpScale: role === 'body' || role === 'secondary' ? 0.006 : 0.008,
      roughnessMap: isFeather ? featherRoughTex : null,
      map: role === 'surfDeck' ? surfWoodTex : null,
    });

    // Quantum-stage-only Fresnel contour rim for feathers (keeps PBR sculpting crisp & un-washed!)
    if (isFeather) {
      const rStrength = role === 'body' || role === 'thigh' ? 0.26 : role === 'secondary' ? 0.20 : 0.16;
      m.customProgramCacheKey = () => `pelican-feather-rim-v5-${role}`;
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uFeatherRim = featherRimUniforms.uFeatherRim;
        shader.uniforms.uRimScale = { value: rStrength };
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uFeatherRim;\nuniform float uRimScale;')
          .replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
            {
              vec3 fN = length(normal) > 1e-5 ? normalize(normal) : vec3(0.0, 1.0, 0.0);
              vec3 fV = length(vViewPosition) > 1e-5 ? normalize(vViewPosition) : vec3(0.0, 0.0, 1.0);
              float fNdv = clamp(abs(dot(fN, fV)), 0.0, 1.0);
              float fRim = pow(max(1.0 - fNdv, 1e-4), 3.1);
              totalEmissiveRadiance += vec3(1.0, 0.87, 0.64) * fRim * uRimScale * uFeatherRim;
            }`
          );
      };
    }

    // Backlit translucent tangerine-gold SSS glow for the gular pouch (zero NaN!)
    if (role === 'pouch') {
      m.customProgramCacheKey = () => 'pelican-pouch-sss-v5';
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uPouchSSS = pouchSSSUniforms.uPouchSSS;
        shader.uniforms.uPouchTime = pouchSSSUniforms.uPouchTime;
        shader.uniforms.uPouchOpen = pouchSSSUniforms.uPouchOpen;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec2 vPouchUv;\nvarying vec3 vPouchNW;\nvarying vec3 vPouchVW;')
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            vPouchUv = uv;
            vec3 pNW = mat3(modelMatrix) * objectNormal;
            vPouchNW = length(pNW) > 1e-5 ? normalize(pNW) : vec3(0.0, -1.0, 0.0);
            vec4 pWP = modelMatrix * vec4(transformed, 1.0);
            vec3 pVD = cameraPosition - pWP.xyz;
            vPouchVW = length(pVD) > 1e-5 ? normalize(pVD) : vec3(0.0, 0.0, 1.0);`
          );
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uPouchSSS;\nuniform float uPouchTime;\nuniform float uPouchOpen;\nvarying vec2 vPouchUv;\nvarying vec3 vPouchNW;\nvarying vec3 vPouchVW;')
          .replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
            {
              vec3 sN = length(vPouchNW) > 1e-5 ? normalize(vPouchNW) : vec3(0.0, -1.0, 0.0);
              vec3 sV = length(vPouchVW) > 1e-5 ? normalize(vPouchVW) : vec3(0.0, 0.0, 1.0);
              vec3 sunDir = normalize(vec3(0.35, 0.62, -0.70));
              float backTrans = pow(max(clamp(dot(-sV, sunDir + sN * 0.45), 0.0, 1.0), 1e-4), 1.8);
              float sRim = pow(max(1.0 - clamp(abs(dot(sN, sV)), 0.0, 1.0), 1e-4), 2.2);
              float bellyThin = smoothstep(0.04, 0.42, vPouchUv.x) * (1.0 - smoothstep(0.68, 0.98, vPouchUv.x));
              float lowerThin = sin(clamp(vPouchUv.y, 0.0, 1.0) * 3.14159265);
              float pulse = 0.92 + 0.08 * sin(uPouchTime * 3.2 + vPouchUv.x * 5.0);
              float sssAmt = (backTrans * 0.72 + sRim * 0.38 + 0.22) * (0.35 + 0.65 * bellyThin) * (0.45 + 0.55 * lowerThin) * (1.0 + 0.32 * uPouchOpen) * pulse;
              vec3 sssWarm = mix(vec3(1.0, 0.48, 0.14), vec3(1.0, 0.78, 0.28), lowerThin);
              totalEmissiveRadiance += sssWarm * clamp(sssAmt, 0.0, 1.2) * 0.62 * uPouchSSS;
            }`
          );
      };
    }

    mats[role] = m;
    flatState[role] = false;
    trackMat(m);
  }

  const edgeMat = trackMat(new THREE.LineBasicMaterial({
    color: 0x62e6ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));

  const auraMat = trackMat(new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    },
    vertexShader: AURA_VERTEX,
    fragmentShader: AURA_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  }));

  const inkThinMat = trackMat(createInkOutlineMat(0.0046, 0x221814));
  const inkMedMat = trackMat(createInkOutlineMat(0.0068, 0x221814));
  const inkMeshes = [];
  const svgParts = [];

  function withInk(mesh, thin = false) {
    const out = new THREE.Mesh(mesh.geometry, thin ? inkThinMat : inkMedMat);
    out.userData.isInkOutline = true;
    mesh.add(out);
    inkMeshes.push(out);
    return mesh;
  }

  function addSvgPart(layer, node, opts = {}) {
    svgParts.push({ layer, node, ...opts });
  }

  const edgeLines = [];
  const auraMeshes = [];

  function addPart(parent, geo, role, {
    position = [0, 0, 0],
    rotation = [0, 0, 0],
    rotationOrder = null,
    edges = false,
    edgeAngle = 30,
    aura = false,
    auraScale = 1.045,
    name = '',
  } = {}) {
    trackGeo(geo);
    const mesh = new THREE.Mesh(geo, mats[role]);
    mesh.position.set(...position);
    mesh.rotation.set(...rotation);
    if (rotationOrder) mesh.rotation.order = rotationOrder;
    if (name) mesh.name = name;
    parent.add(mesh);
    if (edges) {
      const eg = trackGeo(new THREE.EdgesGeometry(geo, edgeAngle));
      const line = new THREE.LineSegments(eg, edgeMat);
      line.visible = false;
      mesh.add(line);
      edgeLines.push(line);
    }
    if (aura) {
      const am = new THREE.Mesh(geo, auraMat);
      am.scale.setScalar(auraScale);
      am.visible = false;
      mesh.add(am);
      auraMeshes.push(am);
    }
    return mesh;
  }

  const frameTubeGeo = trackGeo(new THREE.CylinderGeometry(1, 1, 1, 12));

  function staticTube(parent, a, b, r, role = 'frame', aura = false) {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const len = va.distanceTo(vb);
    const holder = new THREE.Group();
    orientBetween(holder, va, vb);
    parent.add(holder);
    const mesh = new THREE.Mesh(frameTubeGeo, mats[role]);
    mesh.scale.set(r, 1, r);
    holder.add(mesh);
    if (aura) {
      const am = new THREE.Mesh(frameTubeGeo, auraMat);
      am.scale.set(r * 1.8, 1.02, r * 1.8);
      am.visible = false;
      holder.add(am);
      auraMeshes.push(am);
    }
    holder.userData.length = len;
    return holder;
  }

  // =========================================================================
  // 1. FIVE SWITCHABLE VEHICLES
  // =========================================================================

  // --- 1A. BICYCLE (default, exact RIG_SPEC wheels & prologue.js MC0 lock!) ---
  const bikeGroup = new THREE.Group();
  bikeGroup.name = 'PelicanBike';
  pivot.add(bikeGroup);

  const RA = RIG_SPEC.rearAxle;
  const FA = RIG_SPEC.frontAxle;
  const BB = RIG_SPEC.bottomBracket;
  const ST = RIG_SPEC.seatPostTop;
  const HT = RIG_SPEC.headTubeTop;
  const HB = RIG_SPEC.headTubeBot;

  staticTube(bikeGroup, [BB[0], BB[1], 0], [ST[0], ST[1], 0], 0.019, 'frame', true);
  staticTube(bikeGroup, [BB[0], BB[1], 0], [HB[0], HB[1], 0], 0.023, 'frame', true);
  staticTube(bikeGroup, [-0.226, 0.89, 0], [HT[0], HT[1], 0], 0.019, 'frame', true);
  staticTube(bikeGroup, [HT[0], HT[1], 0], [HB[0], HB[1], 0], 0.026, 'frame', true);

  const bbShellGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.088, 16));
  bbShellGeo.rotateX(Math.PI / 2);
  addPart(bikeGroup, bbShellGeo, 'steel', { position: [BB[0], BB[1], 0] });
  const lugGeo = trackGeo(new THREE.SphereGeometry(0.026, 14, 10));
  addPart(bikeGroup, lugGeo, 'frame', { position: [-0.226, 0.888, 0] });
  addPart(bikeGroup, lugGeo, 'frame', { position: [HT[0], HT[1] - 0.004, 0] });

  for (const side of [-1, 1]) {
    staticTube(bikeGroup, [RA[0], RA[1], side * 0.056], [BB[0], BB[1], side * 0.05], 0.011, 'frame');
    staticTube(bikeGroup, [RA[0], RA[1], side * 0.056], [-0.222, 0.85, side * 0.026], 0.009, 'frame');
    const forkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(HB[0] - 0.01, HB[1] + 0.02, side * 0.034),
      new THREE.Vector3(0.45, 0.49, side * 0.05),
      new THREE.Vector3(FA[0], FA[1], side * 0.056),
    ]);
    addPart(bikeGroup, trackGeo(new THREE.TubeGeometry(forkCurve, 22, 0.0115, 12, false)), 'steel');
  }

  staticTube(bikeGroup, [ST[0], ST[1] - 0.02, 0], [-0.25, 0.945, 0], 0.012, 'steel');
  addPart(bikeGroup, makeSaddleGeometry(), 'saddle', { position: [-0.25, 0.96, 0], edges: true, edgeAngle: 34, aura: true });

  // Stem, swept touring handlebars & walnut leather grips
  staticTube(bikeGroup, [HT[0], HT[1] - 0.01, 0], [0.355, 0.985, 0], 0.012, 'steel');
  const barCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.30, 0.99, -0.225),
    new THREE.Vector3(0.345, 0.99, -0.15),
    new THREE.Vector3(0.365, 0.99, -0.06),
    new THREE.Vector3(0.365, 0.99, 0.06),
    new THREE.Vector3(0.345, 0.99, 0.15),
    new THREE.Vector3(0.30, 0.99, 0.225),
  ]);
  addPart(bikeGroup, trackGeo(new THREE.TubeGeometry(barCurve, 36, 0.0095, 12, false)), 'steel');
  for (const side of [-1, 1]) {
    const gripCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.318, 0.99, side * 0.195),
      new THREE.Vector3(0.30, 0.99, side * 0.23),
    ]);
    addPart(bikeGroup, trackGeo(new THREE.TubeGeometry(gripCurve, 4, 0.016, 10, false)), 'saddle');
    staticTube(bikeGroup, [0.345, 0.992, side * 0.176], [0.412, 0.955, side * 0.198], 0.0055, 'chrome');
  }

  // Brake calipers + cables
  const caliperGeo = trackGeo(new THREE.BoxGeometry(0.036, 0.072, 0.052));
  addPart(bikeGroup, caliperGeo, 'steel', { position: [0.438, 0.558, 0] });
  addPart(bikeGroup, caliperGeo, 'steel', { position: [-0.366, 0.6, 0] });
  const frontCable = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.404, 0.955, 0.192),
    new THREE.Vector3(0.42, 0.9, 0.12),
    new THREE.Vector3(0.445, 0.75, 0.05),
    new THREE.Vector3(0.44, 0.6, 0.018),
  ]);
  addPart(bikeGroup, trackGeo(new THREE.TubeGeometry(frontCable, 16, 0.0045, 6, false)), 'steel');
  const rearCable = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.404, 0.955, -0.192),
    new THREE.Vector3(0.40, 0.93, -0.08),
    new THREE.Vector3(0.3, 0.915, -0.012),
    new THREE.Vector3(0.05, 0.905, -0.008),
    new THREE.Vector3(-0.2, 0.9, -0.014),
    new THREE.Vector3(-0.3, 0.8, -0.02),
    new THREE.Vector3(-0.36, 0.64, -0.02),
  ]);
  addPart(bikeGroup, trackGeo(new THREE.TubeGeometry(rearCable, 26, 0.0045, 6, false)), 'steel');

  // Precision 32 cross-laced spoke wheels (exact wheelRadius=0.34, tireTube=0.028 contact!)
  const tireGeo = trackGeo(new THREE.TorusGeometry(RIG_SPEC.wheelRadius, RIG_SPEC.tireTube, 18, 72));
  const rimOuterGeo = trackGeo(new THREE.TorusGeometry(0.314, 0.0055, 8, 72));
  const rimGeo = trackGeo(new THREE.TorusGeometry(0.305, 0.0105, 10, 72));
  const rimInnerGeo = trackGeo(new THREE.TorusGeometry(0.289, 0.0055, 8, 64));
  const hubGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.11, 20));
  hubGeo.rotateX(Math.PI / 2);
  const rimArcGeo = trackGeo(new THREE.TorusGeometry(0.316, 0.003, 6, 20, 1.15));
  const reflectorGeo = trackGeo(new THREE.BoxGeometry(0.018, 0.058, 0.01));
  const valveGeo = trackGeo(new THREE.BoxGeometry(0.009, 0.034, 0.007));
  const quantumWheelHaloGeo = trackGeo(new THREE.TorusGeometry(0.332, 0.011, 10, 72));

  const spokeVerts = [];
  for (let i = 0; i < RIG_SPEC.spokes; i++) {
    const a = (i / RIG_SPEC.spokes) * Math.PI * 2;
    const side = i % 2 === 0 ? 1 : -1;
    const tang = (i % 4 < 2 ? 1 : -1) * 0.24; // true 3-cross tangent lacing
    spokeVerts.push(Math.cos(a + tang) * 0.026, Math.sin(a + tang) * 0.026, side * 0.032);
    spokeVerts.push(Math.cos(a) * 0.304, Math.sin(a) * 0.304, 0);
  }
  const spokeGeo = trackGeo(new THREE.BufferGeometry());
  spokeGeo.setAttribute('position', new THREE.Float32BufferAttribute(spokeVerts, 3));
  const spokeMat = trackMat(new THREE.LineBasicMaterial({ color: 0xe3ca98, transparent: true, opacity: 0.9 }));
  const quantumHaloMat = trackMat(new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.28, 1.15, 1.65),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const quantumHalos = [];

  function makeWheel(cx, isFront) {
    const wg = new THREE.Group();
    wg.position.set(cx, RIG_SPEC.wheelRadius, 0);
    bikeGroup.add(wg);
    addPart(wg, tireGeo, 'tire', { edges: true, edgeAngle: 34, aura: true, auraScale: 1.02 });
    addPart(wg, rimOuterGeo, 'chrome', { position: [0, 0, 0.01] });
    addPart(wg, rimOuterGeo, 'chrome', { position: [0, 0, -0.01] });
    addPart(wg, rimGeo, 'chrome');
    addPart(wg, rimInnerGeo, 'steel');
    wg.add(new THREE.Mesh(hubGeo, mats.chrome));
    wg.add(new THREE.LineSegments(spokeGeo, spokeMat));
    addPart(wg, valveGeo, 'frame', { position: [0, -0.292, 0] });
    const reflA = isFront ? 0.9 : 2.25;
    addPart(wg, reflectorGeo, 'glow', { position: [Math.cos(reflA) * 0.208, Math.sin(reflA) * 0.208, 0.022], rotation: [0, 0, reflA] });
    const arc = new THREE.Mesh(rimArcGeo, mats.glow);
    arc.rotation.z = isFront ? 0.55 : 2.35;
    wg.add(arc);
    // Quantum halo rings ignite smoothly in quantum stage (AGI finale!)
    const qh = new THREE.Mesh(quantumWheelHaloGeo, quantumHaloMat);
    qh.visible = false;
    wg.add(qh);
    quantumHalos.push(qh);
    return wg;
  }
  const rearWheel = makeWheel(RA[0], false);
  rearWheel.name = 'RearWheel';
  const frontWheel = makeWheel(FA[0], true);
  frontWheel.name = 'FrontWheel';

  // Drivetrain: 52T chainring, rear 16T cog, animated chain links, crank arms, pedals
  const chainringGeo = trackGeo(createGearGeometry({
    radius: 0.112, teeth: 26, toothDepth: 0.018, thickness: 0.012,
    holeRadius: 0.024, spokes: 5, spokeWidth: 0.014, bevel: 0.0025,
  }));
  const crankGroup = new THREE.Group();
  crankGroup.position.set(BB[0], BB[1], 0);
  bikeGroup.add(crankGroup);
  addPart(crankGroup, chainringGeo, 'chrome', { position: [0, 0, 0.104], edges: true, edgeAngle: 38, aura: true });

  const rearCogGeo = trackGeo(createGearGeometry({
    radius: 0.048, teeth: 16, toothDepth: 0.01, thickness: 0.012,
    holeRadius: 0.016, spokes: 4, spokeWidth: 0.012, bevel: 0.002,
  }));
  const rearCogPivot = new THREE.Group();
  rearCogPivot.position.set(RA[0], RA[1], 0.104);
  bikeGroup.add(rearCogPivot);
  addPart(rearCogPivot, rearCogGeo, 'chrome');

  const chainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(RA[0], RA[1] + 0.044, 0.104),
    new THREE.Vector3(-0.3, BB[1] + 0.106, 0.104),
    new THREE.Vector3(BB[0], BB[1] + 0.108, 0.104),
    new THREE.Vector3(BB[0] + 0.108, BB[1], 0.104),
    new THREE.Vector3(BB[0], BB[1] - 0.108, 0.104),
    new THREE.Vector3(-0.3, BB[1] - 0.085, 0.104),
    new THREE.Vector3(RA[0], RA[1] - 0.044, 0.104),
    new THREE.Vector3(RA[0] - 0.044, RA[1], 0.104),
  ], true, 'catmullrom', 0.12);
  addPart(bikeGroup, trackGeo(new THREE.TubeGeometry(chainCurve, 90, 0.0042, 6, true)), 'steel');

  const CHAIN_LINKS = 44;
  const CHAIN_SAMPLES = 180;
  const chainLen = Math.max(0.5, chainCurve.getLength());
  const chainPos = new Float32Array(CHAIN_SAMPLES * 3);
  const chainTan = new Float32Array(CHAIN_SAMPLES * 3);
  {
    const p = new THREE.Vector3();
    const tg = new THREE.Vector3();
    for (let i = 0; i < CHAIN_SAMPLES; i++) {
      const u = i / CHAIN_SAMPLES;
      chainCurve.getPointAt(u, p);
      chainCurve.getTangentAt(u, tg);
      chainPos[i * 3] = p.x; chainPos[i * 3 + 1] = p.y; chainPos[i * 3 + 2] = p.z;
      chainTan[i * 3] = tg.x; chainTan[i * 3 + 1] = tg.y; chainTan[i * 3 + 2] = tg.z;
    }
  }
  const chainLinkGeo = trackGeo(new THREE.BoxGeometry(0.027, 0.0085, 0.018));
  const chainLinks = new THREE.InstancedMesh(chainLinkGeo, mats.steel, CHAIN_LINKS);
  chainLinks.name = 'PelicanChain';
  chainLinks.frustumCulled = false;
  chainLinks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bikeGroup.add(chainLinks);

  const crankArmGeo = trackGeo(new THREE.BoxGeometry(RIG_SPEC.crankLen + 0.03, 0.024, 0.012));
  const pedalBodyGeo = trackGeo(new THREE.BoxGeometry(0.095, 0.018, 0.07));
  const crankArms = [];
  const pedals = [];
  for (const cfg of [
    { angleOffset: 0, z: 0.136, side: 1 },
    { angleOffset: Math.PI, z: -0.136, side: -1 },
  ]) {
    const armHolder = new THREE.Group();
    armHolder.rotation.z = cfg.angleOffset;
    crankGroup.add(armHolder);
    addPart(armHolder, crankArmGeo, 'chrome', { position: [RIG_SPEC.crankLen * 0.5, 0, cfg.z - cfg.side * 0.018] });
    const pedal = new THREE.Group();
    pedal.position.set(RIG_SPEC.crankLen, 0, cfg.z);
    armHolder.add(pedal);
    addPart(pedal, pedalBodyGeo, 'saddle');
    crankArms.push({ holder: armHolder, angleOffset: cfg.angleOffset, side: cfg.side });
    pedals.push(pedal);
  }

  // Rear fender + luggage rack + sculpted Brass Kettle (Morph2Ghibli signature!) + tail lamp
  const fenderGeo = trackGeo(new THREE.TorusGeometry(RIG_SPEC.wheelRadius + 0.038, 0.013, 8, 44, Math.PI * 0.90));
  addPart(bikeGroup, fenderGeo, 'frame', { position: [RA[0], RA[1], 0], rotation: [0, 0, Math.PI * 0.14] });
  const frontFenderGeo = trackGeo(new THREE.TorusGeometry(RIG_SPEC.wheelRadius + 0.038, 0.013, 8, 36, Math.PI * 0.72));
  addPart(bikeGroup, frontFenderGeo, 'frame', { position: [FA[0], FA[1], 0], rotation: [0, 0, Math.PI * 0.24] });
  staticTube(bikeGroup, [RA[0], RA[1] + 0.38, 0], [RA[0] - 0.29, RA[1] + 0.29, 0], 0.01, 'chrome');
  for (const side of [-1, 1]) {
    staticTube(bikeGroup, [-0.78, 0.72, side * 0.065], [-0.28, 0.72, side * 0.065], 0.007, 'chrome');
    staticTube(bikeGroup, [RA[0] - 0.04, RA[1] + 0.02, side * 0.056], [-0.70, 0.72, side * 0.062], 0.006, 'chrome');
    staticTube(bikeGroup, [RA[0] + 0.03, RA[1] + 0.04, side * 0.056], [-0.38, 0.72, side * 0.062], 0.006, 'chrome');
  }
  const kettleProfile = [
    new THREE.Vector2(0.0, 0.0), new THREE.Vector2(0.088, 0.0), new THREE.Vector2(0.095, 0.14),
    new THREE.Vector2(0.072, 0.20), new THREE.Vector2(0.056, 0.23), new THREE.Vector2(0.022, 0.255), new THREE.Vector2(0.0, 0.258),
  ];
  const kettleGeo = trackGeo(new THREE.LatheGeometry(kettleProfile, 18));
  const kettleMesh = withInk(addPart(bikeGroup, kettleGeo, 'chrome', { position: [-0.56, 0.72, 0] }), true);
  const kettleHandleGeo = trackGeo(new THREE.TorusGeometry(0.058, 0.008, 6, 18, Math.PI));
  const kettleHandle = withInk(addPart(bikeGroup, kettleHandleGeo, 'chrome', { position: [-0.56, 0.94, 0] }), true);
  addPart(bikeGroup, trackGeo(new THREE.BoxGeometry(0.03, 0.034, 0.052)), 'steel', { position: [-0.795, 0.72, 0] });
  addPart(bikeGroup, trackGeo(new THREE.BoxGeometry(0.014, 0.026, 0.042)), 'glowRed', { position: [-0.813, 0.72, 0] });

  // Register exact 3D-projected SVG contour layers for wheels & bicycle frame
  for (const wg of [rearWheel, frontWheel]) {
    const spokeLines = [];
    for (let i = 0; i < RIG_SPEC.spokes; i += 2) {
      const a = (i / RIG_SPEC.spokes) * Math.PI * 2;
      const side = i % 4 === 0 ? 1 : -1;
      const tang = (i % 4 < 2 ? 1 : -1) * 0.24;
      spokeLines.push([
        [Math.cos(a + tang) * 0.026, Math.sin(a + tang) * 0.026, side * 0.028],
        [Math.cos(a) * 0.304, Math.sin(a) * 0.304, 0],
      ]);
    }
    addSvgPart('wheels', wg, {
      type: 'polylines',
      order: 0.0,
      dur: 0.26,
      width: 2.3,
      color: '#76deff',
      polylines: [
        circlePts(0, 0, 0, RIG_SPEC.wheelRadius + RIG_SPEC.tireTube, 44, 'xy'),
        circlePts(0, 0, 0, RIG_SPEC.wheelRadius - RIG_SPEC.tireTube, 40, 'xy'),
      ],
    });
    addSvgPart('wheels', wg, {
      type: 'polylines',
      order: 0.08,
      dur: 0.22,
      width: 1.0,
      color: 'rgba(130,220,255,0.68)',
      polylines: [
        circlePts(0, 0, 0, 0.032, 16, 'xy'),
        ...spokeLines,
      ],
    });
  }
  addSvgPart('frame', bikeGroup, {
    type: 'polylines',
    order: 0.14,
    dur: 0.26,
    width: 2.1,
    color: '#9ee8ff',
    polylines: [
      [[BB[0], BB[1], 0], [ST[0], ST[1], 0], [-0.25, 0.945, 0]],
      [[BB[0], BB[1], 0], [HB[0], HB[1], 0], [HT[0], HT[1], 0], [-0.226, 0.89, 0]],
      [[RA[0], RA[1], 0.05], [BB[0], BB[1], 0.05]],
      [[RA[0], RA[1], 0.05], [-0.222, 0.85, 0.026]],
      [[HB[0] - 0.01, HB[1] + 0.02, 0.034], [0.45, 0.49, 0.05], [FA[0], FA[1], 0.056]],
      [[HT[0], HT[1] - 0.01, 0], [0.355, 0.985, 0]],
      sampleCurvePts(barCurve, 18),
      // Rear & front curved fenders
      arcPts(RA[0], RA[1], 0, RIG_SPEC.wheelRadius + 0.038, Math.PI * 0.14, Math.PI * 1.04, 24),
      arcPts(FA[0], FA[1], 0, RIG_SPEC.wheelRadius + 0.038, Math.PI * 0.24, Math.PI * 0.96, 20),
      // Rear rack
      [[-0.78, 0.72, 0.065], [-0.28, 0.72, 0.065]],
      [[-0.70, 0.72, 0.062], [RA[0] - 0.04, RA[1] + 0.02, 0.056]],
      [[-0.38, 0.72, 0.062], [RA[0] + 0.03, RA[1] + 0.04, 0.056]],
      // Leather saddle silhouette arc
      [[-0.37, 0.955, 0], [-0.30, 0.982, 0], [-0.20, 0.976, 0], [-0.14, 0.958, 0], [-0.24, 0.946, 0], [-0.37, 0.955, 0]],
      // Chainring + chain tangent runs
      circlePts(BB[0], BB[1], 0.104, 0.112, 24, 'xy'),
      [[RA[0], RA[1] + 0.044, 0.104], [BB[0], BB[1] + 0.108, 0.104]],
      [[RA[0], RA[1] - 0.044, 0.104], [BB[0], BB[1] - 0.108, 0.104]],
    ],
  });
  addSvgPart('frame', kettleMesh, {
    type: 'silhouette',
    mesh: kettleMesh,
    order: 0.26,
    dur: 0.16,
    width: 1.5,
    color: '#ffd280',
  });
  addSvgPart('frame', kettleHandle, {
    type: 'polylines',
    order: 0.28,
    dur: 0.14,
    width: 1.4,
    color: '#ffd280',
    polylines: [arcPts(0, 0, 0, 0.058, 0, Math.PI, 16)],
  });

  // Vintage brass headlamp + glowing lens + restrained ground-angled volumetric cone
  const headlightGroup = new THREE.Group();
  headlightGroup.position.set(0.435, 0.725, 0);
  headlightGroup.rotation.z = -0.14;
  bikeGroup.add(headlightGroup);
  staticTube(bikeGroup, [0.418, 0.662, 0], [0.432, 0.712, 0], 0.007, 'chrome');
  const lampCupGeo = trackGeo(new THREE.CylinderGeometry(0.044, 0.032, 0.075, 28));
  lampCupGeo.rotateZ(-Math.PI / 2);
  addPart(headlightGroup, lampCupGeo, 'chrome');
  const lensMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xfff0cc, emissive: 0xffd584, emissiveIntensity: 1.55, roughness: 0.16, metalness: 0.08,
  }));
  const lensGeo = trackGeo(new THREE.SphereGeometry(0.039, 28, 16));
  lensGeo.scale(0.42, 1, 1);
  const lensMesh = new THREE.Mesh(lensGeo, lensMat);
  lensMesh.position.set(0.035, 0, 0);
  headlightGroup.add(lensMesh);
  const beamLength = 2.05;
  const beamGeo = trackGeo(new THREE.ConeGeometry(0.56, beamLength, 48, 8, true));
  beamGeo.translate(0, -beamLength * 0.5, 0);
  const beamMat = trackMat(new THREE.ShaderMaterial({
    uniforms: {
      uLength: { value: beamLength },
      uIntensity: { value: 1 },
      uColorA: { value: new THREE.Color(1.0, 0.89, 0.66) },
      uColorB: { value: new THREE.Color(0.62, 0.86, 0.96) },
    },
    vertexShader: BEAM_VERTEX,
    fragmentShader: BEAM_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  }));
  const beamMesh = new THREE.Mesh(beamGeo, beamMat);
  beamMesh.position.set(0.045, 0, 0);
  beamMesh.rotation.z = Math.PI * 0.5;
  headlightGroup.add(beamMesh);

  // --- 1B. SINGULARITY SKIFF (Blackhole anti-gravity accretion curvature skiff) ---
  const skiffGroup = new THREE.Group();
  skiffGroup.name = 'SingularitySkiff';
  skiffGroup.position.set(0, 0.34, 0);
  skiffGroup.visible = false;
  pivot.add(skiffGroup);

  addPart(skiffGroup, makeSkiffHullGeometry(), 'obsidian', { edges: true, edgeAngle: 22, aura: true, auraScale: 1.03 });
  // Molten gold keel trim & nose prow slit
  const prowTrimGeo = trackGeo(new THREE.BoxGeometry(0.72, 0.016, 0.045));
  addPart(skiffGroup, prowTrimGeo, 'chrome', { position: [0.82, 0.032, 0], rotation: [0, 0, -0.04] });
  addPart(skiffGroup, trackGeo(new THREE.BoxGeometry(0.32, 0.014, 0.14)), 'glowCyan', { position: [1.14, 0.008, 0] });

  // Twin sharp forward-swept blade wings + glowing leading edge strips + levitation rails
  for (const side of [-1, 1]) {
    addPart(skiffGroup, makeSkiffWingGeometry(side), 'obsidian', {
      position: [0.06, -0.005, side * 0.24],
      rotation: [side * -0.10, 0, 0],
      edges: true,
      edgeAngle: 26,
      aura: true,
      auraScale: 1.04,
    });
    // Molten gold outer wing spar
    staticTube(skiffGroup, [0.34, 0.008, side * 0.24], [0.80, 0.045, side * 0.72], 0.011, 'chrome');
    // Ion-cyan levitation rail along hull edge
    staticTube(skiffGroup, [-0.94, 0.032, side * 0.22], [0.92, -0.012, side * 0.20], 0.009, 'glowCyan');
    // Deck footpad grip strip seated flush on obsidian hull surface
    addPart(skiffGroup, trackGeo(new THREE.BoxGeometry(0.26, 0.010, 0.11)), 'chrome', { position: [side > 0 ? 0.18 : -0.22, 0.034, side * 0.10] });
  }

  // Dual stern plasma thruster rings + NaN-safe additive plumes
  const skiffRingGeo = trackGeo(new THREE.TorusGeometry(0.115, 0.016, 12, 36));
  const skiffInnerRingGeo = trackGeo(new THREE.TorusGeometry(0.088, 0.009, 8, 32));
  const skiffPlumeLen = 1.65;
  const skiffPlumeGeo = trackGeo(new THREE.ConeGeometry(0.11, skiffPlumeLen, 28, 6, true));
  skiffPlumeGeo.translate(0, -skiffPlumeLen * 0.5, 0);
  const skiffPlumeMat = trackMat(new THREE.ShaderMaterial({
    uniforms: {
      uLength: { value: skiffPlumeLen },
      uIntensity: { value: 1.15 },
      uColorA: { value: new THREE.Color(1.0, 0.76, 0.30) },
      uColorB: { value: new THREE.Color(0.24, 0.88, 1.0) },
    },
    vertexShader: BEAM_VERTEX,
    fragmentShader: BEAM_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  }));
  const skiffThrusters = [];
  for (const side of [-1, 1]) {
    const tg = new THREE.Group();
    tg.position.set(-1.12, 0.06, side * 0.19);
    tg.rotation.y = Math.PI / 2;
    skiffGroup.add(tg);
    addPart(tg, skiffRingGeo, 'chrome');
    const innerR = addPart(tg, skiffInnerRingGeo, 'glowCyan');
    skiffThrusters.push(innerR);
    const plume = new THREE.Mesh(skiffPlumeGeo, skiffPlumeMat);
    plume.rotation.z = -Math.PI / 2; // base maps toward -X (backward exhaust)
    plume.rotation.y = Math.PI / 2;
    tg.add(plume);
  }
  // Underbelly mini accretion-disc gravity ring
  const skiffDisc = new THREE.Group();
  skiffDisc.position.set(-0.08, -0.11, 0);
  skiffGroup.add(skiffDisc);
  addPart(skiffDisc, trackGeo(new THREE.TorusGeometry(0.54, 0.011, 8, 64)), 'glowCyan', { rotation: [Math.PI / 2, 0, 0] });
  addPart(skiffDisc, trackGeo(new THREE.TorusGeometry(0.42, 0.014, 10, 64)), 'chrome', { rotation: [Math.PI / 2 + 0.08, 0, 0] });

  // --- 1C. ASTRAL STARBOARD (Galaxy celestial astrolabe light-sail surfboard) ---
  const starboardGroup = new THREE.Group();
  starboardGroup.name = 'AstralStarboard';
  starboardGroup.position.set(0, 0.28, 0);
  starboardGroup.visible = false;
  pivot.add(starboardGroup);

  addPart(starboardGroup, makeStarboardGeometry(), 'starDeck', { edges: true, edgeAngle: 28, aura: true, auraScale: 1.03 });
  // Luminous gold astrolabe edge inlay arc around starboard nose & tail
  addPart(starboardGroup, trackGeo(new THREE.TorusGeometry(0.24, 0.008, 8, 36)), 'chrome', { position: [0.02, 0.028, 0], rotation: [Math.PI / 2, 0, 0] });
  addPart(starboardGroup, trackGeo(new THREE.TorusGeometry(0.14, 0.006, 8, 32)), 'glow', { position: [0.02, 0.030, 0], rotation: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    staticTube(starboardGroup, [0.02 + Math.cos(a) * 0.14, 0.030, Math.sin(a) * 0.14], [0.02 + Math.cos(a) * 0.24, 0.030, Math.sin(a) * 0.24], 0.004, 'chrome');
  }
  // Multi-layer counter-rotating hammered-gold celestial star rings
  const starRings = [];
  const srSpecs = [
    { r: 0.72, tube: 0.014, pos: [-0.24, 0.02, 0], rot: [Math.PI * 0.42, 0.14, 0.1], role: 'chrome' },
    { r: 0.56, tube: 0.010, pos: [-0.36, -0.02, 0], rot: [Math.PI * 0.56, -0.22, -0.15], role: 'glow' },
    { r: 0.40, tube: 0.008, pos: [-0.52, 0.04, 0], rot: [Math.PI * 0.35, 0.3, 0.22], role: 'glowCyan' },
  ];
  for (const sr of srSpecs) {
    const rg = new THREE.Group();
    rg.position.set(...sr.pos);
    rg.rotation.set(...sr.rot);
    starboardGroup.add(rg);
    addPart(rg, trackGeo(new THREE.TorusGeometry(sr.r, sr.tube, 10, 64)), sr.role);
    // 4 star compass notches on each ring
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      addPart(rg, trackGeo(new THREE.OctahedronGeometry(0.026, 0)), 'glow', { position: [Math.cos(a) * sr.r, Math.sin(a) * sr.r, 0] });
    }
    starRings.push(rg);
  }
  // Translucent stardust wake ribbons trailing behind the starboard tail
  const starWakeMat = trackMat(new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.75 } },
    vertexShader: FOAM_VERTEX,
    fragmentShader: FOAM_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  }));
  const starWakeGeo = trackGeo(new THREE.PlaneGeometry(2.2, 0.68, 24, 2));
  starWakeGeo.rotateX(-Math.PI / 2);
  starWakeGeo.translate(-2.05, -0.02, 0);
  starboardGroup.add(new THREE.Mesh(starWakeGeo, starWakeMat));

  // --- 1D. SURFBOARD (Ocean shortboard + twin fins + white-foam wake rooster-tail!) ---
  const surfGroup = new THREE.Group();
  surfGroup.name = 'OceanSurfboard';
  surfGroup.position.set(0, 0.22, 0);
  surfGroup.visible = false;
  pivot.add(surfGroup);

  addPart(surfGroup, makeSurfboardGeometry(), 'surfDeck', { edges: true, edgeAngle: 30, aura: true, auraScale: 1.03 });
  // Wax traction pad on tail deck where rear foot plants
  addPart(surfGroup, trackGeo(new THREE.BoxGeometry(0.42, 0.012, 0.24)), 'obsidian', { position: [-0.36, 0.028, 0] });

  // Twin curved dolphin-profile underside fins + center trailer fin
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.quadraticCurveTo(-0.08, -0.14, -0.18, -0.19);
  finShape.quadraticCurveTo(-0.14, -0.08, -0.14, 0);
  finShape.closePath();
  const finGeo = trackGeo(new THREE.ExtrudeGeometry(finShape, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1 }));
  finGeo.translate(0, 0, -0.006);
  for (const side of [-1, 1]) {
    addPart(surfGroup, finGeo, 'chrome', { position: [-0.62, -0.012, side * 0.145], rotation: [side * 0.12, side * 0.06, 0] });
  }
  addPart(surfGroup, finGeo, 'chrome', { position: [-0.88, -0.006, 0], rotation: [0, 0, 0] });

  // Dynamic white-foam carving spray rooster-tails & wake sheet fanning behind board tail
  const surfFoamMat = trackMat(new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.85 } },
    vertexShader: FOAM_VERTEX,
    fragmentShader: FOAM_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  }));
  const surfWakeMainGeo = trackGeo(new THREE.PlaneGeometry(2.6, 0.96, 28, 4));
  surfWakeMainGeo.rotateX(-Math.PI / 2);
  surfWakeMainGeo.translate(-2.22, -0.02, 0);
  const surfWakeMain = new THREE.Mesh(surfWakeMainGeo, surfFoamMat);
  surfGroup.add(surfWakeMain);

  const surfSprayWings = [];
  for (const side of [-1, 1]) {
    const sg = trackGeo(new THREE.PlaneGeometry(1.45, 0.36, 18, 2));
    sg.translate(-0.72, 0.12, 0);
    const sm = new THREE.Mesh(sg, surfFoamMat);
    sm.position.set(-0.92, -0.01, side * 0.22);
    sm.rotation.set(side * 0.52, side * -0.34, 0.18);
    surfGroup.add(sm);
    surfSprayWings.push(sm);
  }

  // --- 1E. QUANTUM GLIDER (Clockwork brass gears & gyro harness tucked UNDER belly/aft — never hides real wings!) ---
  const gliderGroup = new THREE.Group();
  gliderGroup.name = 'QuantumGlider';
  gliderGroup.position.set(0, 0.0, 0);
  gliderGroup.visible = false;
  pivot.add(gliderGroup);

  // Curved brass ventral spine harness cradling sternum + rear dorsal gyro ring mount
  const keelCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.24, 1.04, 0),
    new THREE.Vector3(0.02, 0.88, 0),
    new THREE.Vector3(-0.24, 0.88, 0),
    new THREE.Vector3(-0.46, 0.98, 0),
  ]);
  addPart(gliderGroup, trackGeo(new THREE.TubeGeometry(keelCurve, 28, 0.016, 10, false)), 'chrome', { aura: true });

  // Side harness leather straps wrapping modestly around lower belly
  for (const side of [-1, 1]) {
    staticTube(gliderGroup, [0.06, 0.90, side * 0.03], [0.04, 1.06, side * 0.14], 0.009, 'saddle');
    staticTube(gliderGroup, [-0.18, 0.89, side * 0.03], [-0.20, 1.04, side * 0.13], 0.009, 'saddle');
    // Delicate trailing brass glider wing-spars tucked cleanly beneath the real feather roots
    staticTube(gliderGroup, [-0.16, 0.94, side * 0.06], [-0.34, 1.02, side * 0.52], 0.007, 'chrome');
  }

  // Precision filigree counter-rotating brass gears + ruby jewel escapement under the belly
  const gliderGears = [];
  const gSpecs = [
    { radius: 0.145, teeth: 24, pos: [-0.08, 0.84, 0.0], speed: 1.0, role: 'chrome' },
    { radius: 0.095, teeth: 16, pos: [-0.24, 0.85, 0.038], speed: -1.5, role: 'chrome' },
    { radius: 0.072, teeth: 12, pos: [0.08, 0.87, -0.036], speed: -2.0, role: 'chrome' },
  ];
  for (const gs of gSpecs) {
    const geo = createGearGeometry({
      radius: gs.radius, teeth: gs.teeth, toothDepth: 0.016, thickness: 0.012,
      holeRadius: gs.radius * 0.24, spokes: 5, spokeWidth: 0.012, bevel: 0.002,
    });
    const m = addPart(gliderGroup, geo, gs.role, { position: gs.pos, edges: true, edgeAngle: 35 });
    gliderGears.push({ mesh: m, speed: gs.speed });
  }
  // Glowing ruby jewel bearing at the escapement heart
  addPart(gliderGroup, trackGeo(new THREE.OctahedronGeometry(0.032, 1)), 'glowRed', { position: [-0.08, 0.84, 0.0] });

  // Twin orbiting ion-cyan gyroscope rings set behind the torso (do not clip flapping wings)
  const gliderGyros = [];
  const gy1 = addPart(gliderGroup, trackGeo(new THREE.TorusGeometry(0.32, 0.009, 8, 56)), 'glowCyan', { position: [-0.42, 0.96, 0], rotation: [0, Math.PI / 2, 0] });
  const gy2 = addPart(gliderGroup, trackGeo(new THREE.TorusGeometry(0.24, 0.007, 8, 48)), 'chrome', { position: [-0.42, 0.96, 0], rotation: [0.5, 0.9, 0] });
  gliderGyros.push(gy1, gy2);

  const vehicleGroups = {
    bicycle: bikeGroup,
    'singularity-skiff': skiffGroup,
    'astral-starboard': starboardGroup,
    surfboard: surfGroup,
    'quantum-glider': gliderGroup,
  };

  // =========================================================================
  // 2. MORPH2 GHIBLI SCULPTED PELICAN (from pelican-multiverse-3track, MIT)
  // Plump LatheGeometry body + graceful S-neck + leather aviator cap & brass
  // goggles + curved amber beak & ochre pouch + 3-tier layered feather wings
  // + flowing vermilion cloth scarf + clean 2-bone IK ochre legs!
  // =========================================================================
  const birdGroup = new THREE.Group();
  birdGroup.name = 'PelicanBird';
  pivot.add(birdGroup);

  // Organic LatheGeometry plump teardrop avian torso
  const bodyProfile = [
    new THREE.Vector2(0.001, -0.46),
    new THREE.Vector2(0.085, -0.40),
    new THREE.Vector2(0.185, -0.26),
    new THREE.Vector2(0.258, -0.06),
    new THREE.Vector2(0.278, 0.12),
    new THREE.Vector2(0.245, 0.27),
    new THREE.Vector2(0.165, 0.37),
    new THREE.Vector2(0.075, 0.42),
    new THREE.Vector2(0.001, 0.44),
  ];
  const torsoGeo = new THREE.LatheGeometry(bodyProfile, 28);
  torsoGeo.rotateZ(-Math.PI * 0.40);
  torsoGeo.scale(1.06, 0.92, 0.80);
  const torsoMesh = withInk(addPart(birdGroup, torsoGeo, 'body', {
    position: [-0.14, 1.16, 0],
    aura: true,
    auraScale: 1.032,
    name: 'PelicanTorso',
  }));
  addSvgPart('body', torsoMesh, {
    type: 'silhouette',
    mesh: torsoMesh,
    order: 0.28,
    dur: 0.26,
    width: 2.35,
    color: '#eff8ff',
  });
  // Subtle copperplate drafting arc omitted for ultra-clean exact silhouette contour

  // Sculpted breast fluff tuft
  const chestFluffGeo = new THREE.SphereGeometry(0.18, 16, 12);
  const chestFluff = withInk(addPart(birdGroup, chestFluffGeo, 'body', {
    position: [0.09, 1.24, 0],
  }));
  chestFluff.scale.set(0.95, 1.15, 0.85);
  addSvgPart('body', chestFluff, {
    type: 'silhouette',
    mesh: chestFluff,
    order: 0.32,
    dur: 0.20,
    width: 1.0,
    color: 'rgba(220,245,255,0.42)',
  });

  // Sculpted fan of 7 overlapping curved tail feathers
  const tailGroup = new THREE.Group();
  tailGroup.name = 'TailGroup';
  tailGroup.position.set(-0.44, 1.09, 0);
  birdGroup.add(tailGroup);
  const tailFeathers = [];
  for (let i = -3; i <= 3; i++) {
    const fLen = 0.32 - Math.abs(i) * 0.02;
    const fGeo = makeSculptedFeatherGeo(fLen, 0.045, 0.015, 0.03);
    const fMesh = withInk(addPart(tailGroup, fGeo, Math.abs(i) > 1 ? 'secondary' : 'body', {
      position: [0, Math.abs(i) * 0.012, i * 0.032],
      rotation: [0, i * 0.12, -0.14 + Math.abs(i) * 0.04],
    }), true);
    tailFeathers.push({ mesh: fMesh, i, baseRotY: i * 0.12 });
    if (i % 2 === 0 || Math.abs(i) === 3) {
      addSvgPart('body', fMesh, {
        type: 'polylines',
        order: 0.34,
        dur: 0.14,
        width: 1.25,
        color: '#c8ecff',
        polylines: [[[0, 0.0, 0], [-fLen * 0.45, 0.012, 0.042], [-fLen, -0.03, 0], [-fLen * 0.45, 0.012, -0.042], [0, 0.0, 0]]],
      });
    }
  }

  // Graceful sculpted S-curve neck
  const neckPivot = new THREE.Group();
  neckPivot.name = 'NeckPivot';
  neckPivot.position.set(0.05, 1.26, 0);
  birdGroup.add(neckPivot);

  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, 0.0, 0),
    new THREE.Vector3(0.13, 0.14, 0),
    new THREE.Vector3(0.11, 0.30, 0),
    new THREE.Vector3(0.05, 0.45, 0),
  ]);
  const neckGeo = buildTaperedCurveGeo(neckCurve, 18, 14, (u) => [lerp(0.125, 0.088, u), lerp(0.115, 0.082, u)]);
  const neckMesh = withInk(addPart(neckPivot, neckGeo, 'body', { aura: true, auraScale: 1.03 }));
  addSvgPart('body', neckMesh, {
    type: 'silhouette',
    mesh: neckMesh,
    order: 0.38,
    dur: 0.22,
    width: 2.2,
    color: '#eff8ff',
  });

  // Head + Aviator Leather Cap + Brass Goggles + Sculpted Curved Beak & Pouch!
  const headGroup = new THREE.Group();
  headGroup.name = 'HeadGroup';
  headGroup.position.set(0.05, 0.47, 0); // local to neckPivot => rest [0.10, 1.73, 0]
  neckPivot.add(headGroup);

  const craniumGeo = new THREE.SphereGeometry(0.132, 20, 14);
  const cranium = withInk(addPart(headGroup, craniumGeo, 'body', { aura: true, auraScale: 1.035 }));
  cranium.scale.set(1.16, 1.02, 0.90);
  addSvgPart('head', cranium, {
    type: 'silhouette',
    mesh: cranium,
    order: 0.56,
    dur: 0.20,
    width: 2.1,
    color: '#f2faff',
  });

  // Cute 3-feather tuft at back of head (zero spiky mohawk!)
  const crests = [];
  for (let i = 0; i < 3; i++) {
    const tuftGeo = makeSculptedFeatherGeo(0.11, 0.025, 0.012, -0.02);
    const tuft = withInk(addPart(headGroup, tuftGeo, 'body', {
      position: [-0.10, 0.07 - i * 0.03, 0],
      rotation: [0, 0, 0.25 - i * 0.18],
    }), true);
    tuft.userData.baseRot = [0, 0, 0.25 - i * 0.18];
    crests.push(tuft);
  }

  // Fitted vintage leather aviator cap
  const capGeo = new THREE.SphereGeometry(0.138, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const capMesh = withInk(addPart(headGroup, capGeo, 'saddle', {
    position: [-0.012, 0.014, 0],
    rotation: [0, 0, 0.24],
  }));
  capMesh.scale.set(1.16, 1.04, 0.94);
  addSvgPart('head', capMesh, {
    type: 'silhouette',
    mesh: capMesh,
    order: 0.60,
    dur: 0.18,
    width: 1.85,
    color: '#d9a473',
  });

  // Brass aviator goggles resting on forehead
  const goggleStrap = withInk(addPart(headGroup, new THREE.TorusGeometry(0.132, 0.014, 6, 20), 'saddle', {
    position: [-0.005, 0.055, 0],
    rotation: [Math.PI / 2, 0.26, 0],
  }), true);
  addSvgPart('head', goggleStrap, {
    type: 'polylines',
    order: 0.64,
    dur: 0.16,
    width: 1.3,
    color: '#ffcf80',
    polylines: [circlePts(0, 0, 0, 0.136, 28, 'xy')],
  });
  for (const s of [-1, 1]) {
    const bezel = withInk(addPart(headGroup, new THREE.CylinderGeometry(0.048, 0.048, 0.032, 16), 'chrome', {
      position: [0.078, 0.068, s * 0.068],
      rotation: [Math.PI / 2, 0, -0.35 * s],
    }), true);
    const glass = addPart(headGroup, new THREE.SphereGeometry(0.040, 12, 8), 'lens', {
      position: [0.088, 0.070, s * 0.075],
      rotation: [0, s * 0.35, 0],
    });
    glass.scale.set(1, 1, 0.42);
    if (s === 1) {
      addSvgPart('head', bezel, {
        type: 'polylines',
        order: 0.66,
        dur: 0.16,
        width: 1.8,
        color: '#ffd686',
        polylines: [circlePts(0, 0.016, 0, 0.048, 22, 'xz')],
      });
    }
  }

  // Expressive Eyes + Blinking Eyelids
  const matEyeWhite = trackMat(new THREE.MeshBasicMaterial({ color: 0xfffdf8 }));
  const matPupil = trackMat(new THREE.MeshBasicMaterial({ color: 0x1a1512 }));
  const eyeGeo = trackGeo(new THREE.SphereGeometry(0.030, 12, 10));
  const pupilGeo = trackGeo(new THREE.SphereGeometry(0.016, 10, 8));
  const lidGeo = trackGeo(new THREE.SphereGeometry(0.033, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55));
  const eyeRigs = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, matEyeWhite);
    eye.position.set(0.095, 0.025, s * 0.086);
    headGroup.add(eye);
    const pupil = new THREE.Mesh(pupilGeo, matPupil);
    pupil.position.set(0.118, 0.025, s * 0.096);
    headGroup.add(pupil);
    const lid = new THREE.Mesh(lidGeo, mats.body);
    lid.position.copy(eye.position);
    lid.rotation.x = -Math.PI * 0.5;
    headGroup.add(lid);
    eyeRigs.push({ eye, pupil, lid, side: s });
    if (s === 1) {
      addSvgPart('head', eye, {
        type: 'polylines',
        order: 0.68,
        dur: 0.12,
        width: 1.4,
        color: '#eefcff',
        polylines: [circlePts(0, 0, 0.02, 0.028, 18, 'xy'), circlePts(0.014, 0, 0.025, 0.012, 12, 'xy')],
      });
    }
  }

  // Sculpted Curved Upper Pelican Beak with Hooked Tip + Elastic Ochre Gular Pouch!
  const beakGroup = new THREE.Group();
  beakGroup.name = 'BeakGroup';
  headGroup.add(beakGroup);

  const upperBeakCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.09, 0.028, 0),
    new THREE.Vector3(0.28, -0.012, 0),
    new THREE.Vector3(0.49, -0.085, 0),
    new THREE.Vector3(0.57, -0.145, 0),
  ]);
  const upperBeakGeo = buildTaperedCurveGeo(upperBeakCurve, 18, 12, (u) => {
    const rx = lerp(0.044, 0.010, Math.pow(Math.max(u, 1e-4), 0.8));
    const rz = lerp(0.074, 0.012, Math.pow(Math.max(u, 1e-4), 0.72));
    return [rx, rz];
  });
  const upperBeakMesh = withInk(addPart(beakGroup, upperBeakGeo, 'beak', { aura: true, auraScale: 1.04 }));
  addSvgPart('beak', upperBeakMesh, {
    type: 'silhouette',
    mesh: upperBeakMesh,
    order: 0.66,
    dur: 0.22,
    width: 2.2,
    color: '#ffd686',
  });
  addSvgPart('beak', upperBeakMesh, {
    type: 'polylines',
    order: 0.70,
    dur: 0.16,
    width: 1.0,
    color: 'rgba(255,216,136,0.72)',
    polylines: [sampleCurvePts(upperBeakCurve, 20)],
  });

  const pouchGroup = new THREE.Group();
  pouchGroup.name = 'PouchGroup';
  beakGroup.add(pouchGroup);
  const pouchCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.07, -0.042, 0),
    new THREE.Vector3(0.22, -0.185, 0),
    new THREE.Vector3(0.41, -0.185, 0),
    new THREE.Vector3(0.54, -0.132, 0),
  ]);
  const pouchGeo = buildTaperedCurveGeo(pouchCurve, 18, 12, (u) => {
    const bulge = Math.sin(Math.pow(Math.max(u, 1e-4), 0.72) * Math.PI);
    return [0.022 + bulge * 0.068, 0.020 + bulge * 0.068];
  });
  const pouchMesh = withInk(addPart(pouchGroup, pouchGeo, 'pouch', { aura: true, auraScale: 1.045 }));
  addSvgPart('beak', pouchMesh, {
    type: 'silhouette',
    mesh: pouchMesh,
    order: 0.72,
    dur: 0.22,
    width: 2.1,
    color: '#ffb462',
  });

  // --- MULTI-TIER SCULPTED LAYERED WING FEATHERS (Coverts + Secondaries + Splayed Slate Primaries!) ---
  const wingRigs = [];
  for (const sideSign of [1, -1]) {
    const wg = new THREE.Group();
    wg.name = sideSign > 0 ? 'WingL' : 'WingR';
    wg.position.set(-0.08, 1.22, sideSign * 0.19);
    birdGroup.add(wg);

    const shoulderGeo = new THREE.SphereGeometry(0.13, 12, 10);
    const shoulder = withInk(addPart(wg, shoulderGeo, 'body'));
    shoulder.scale.set(1.3, 0.9, 0.55);

    const fOutlines = [];
    // Tier 1: Upper Coverts (6 cream sculpted feathers)
    for (let i = 0; i < 6; i++) {
      const fGeo = makeSculptedFeatherGeo(0.26, 0.048, 0.016, 0.03);
      const fm = withInk(addPart(wg, fGeo, 'body', {
        position: [0.05 - i * 0.052, 0.05 - i * 0.015, sideSign * 0.032],
        rotation: [0, sideSign * (-0.08 - i * 0.03), -0.05 + i * 0.04],
      }), true);
      if (sideSign > 0 && i % 2 === 0) {
        fOutlines.push({ mesh: fm, len: 0.26, hw: 0.045, droop: 0.03 });
      }
    }
    // Tier 2: Secondary Feathers (7 warm buff sculpted feathers)
    for (let i = 0; i < 7; i++) {
      const fGeo = makeSculptedFeatherGeo(0.36, 0.052, 0.015, 0.05);
      const fm = withInk(addPart(wg, fGeo, 'secondary', {
        position: [0.02 - i * 0.058, -0.02 - i * 0.018, sideSign * 0.022],
        rotation: [0, sideSign * (-0.10 - i * 0.035), 0.04 + i * 0.05],
      }), true);
      if (sideSign > 0 && i % 2 === 1) {
        fOutlines.push({ mesh: fm, len: 0.36, hw: 0.050, droop: 0.05 });
      }
    }
    // Tier 3: Primary Flight Feathers (8 splayed slate-tipped feathers)
    for (let i = 0; i < 8; i++) {
      const pLen = 0.46 + i * 0.016;
      const fGeo = makeSculptedFeatherGeo(pLen, 0.048, 0.013, 0.07);
      const fm = withInk(addPart(wg, fGeo, 'primary', {
        position: [-0.04 - i * 0.054, -0.08 - i * 0.018, sideSign * 0.010],
        rotation: [0, sideSign * (-0.12 - i * 0.04), 0.12 + i * 0.055],
        aura: i % 2 === 0,
        auraScale: 1.05,
      }), true);
      if (sideSign > 0 && i % 2 === 0) {
        fOutlines.push({ mesh: fm, len: pLen, hw: 0.046, droop: 0.07 });
      }
    }
    if (sideSign > 0) {
      addSvgPart('wing', shoulder, {
        type: 'silhouette',
        mesh: shoulder,
        order: 0.44,
        dur: 0.16,
        width: 1.8,
        color: '#b8e8ff',
      });
      for (let k = 0; k < fOutlines.length; k++) {
        const fo = fOutlines[k];
        addSvgPart('wing', fo.mesh, {
          type: 'polylines',
          order: 0.46 + k * 0.018,
          dur: 0.16,
          width: 1.45,
          color: k >= 6 ? '#7fd0ff' : '#c8ecff',
          polylines: [[
            [0, 0.008, 0],
            [-fo.len * 0.45, fo.droop * 0.4, fo.hw * 0.92],
            [-fo.len, -fo.droop, 0],
            [-fo.len * 0.45, fo.droop * 0.4, -fo.hw * 0.92],
            [0, -0.008, 0],
          ]],
        });
      }
    }
    wingRigs.push({ side: sideSign, group: wg });
  }

  // --- Flowing Vermilion Cloth Scarf (neck wrap + dynamic 3D wave ribbon!) ---
  const collar = withInk(addPart(birdGroup, new THREE.TorusGeometry(0.118, 0.038, 10, 20), 'scarf', {
    position: [0.13, 1.44, 0],
    rotation: [Math.PI * 0.46, 0.25, 0],
  }), true);
  addSvgPart('scarf', collar, {
    type: 'polylines',
    order: 0.76,
    dur: 0.14,
    width: 1.8,
    color: '#ff967a',
    polylines: [circlePts(0, 0, 0, 0.125, 24, 'xy')],
  });

  const scarfGeo = trackGeo(new THREE.PlaneGeometry(1.02, 0.19, 16, 2));
  const scarfBase = new Float32Array(scarfGeo.attributes.position.array);
  const scarfMesh = new THREE.Mesh(scarfGeo, mats.scarf);
  scarfMesh.name = 'ScarfRibbon';
  scarfMesh.position.set(-0.40, 1.48, 0.04);
  scarfMesh.renderOrder = 2;
  birdGroup.add(scarfMesh);
  addSvgPart('scarf', scarfMesh, {
    type: 'dynamicRibbon',
    geo: scarfGeo,
    cols: 16,
    rows: 2,
    order: 0.78,
    dur: 0.20,
    width: 2.0,
    color: '#ff8a6e',
  });

  // --- Clean 2-Bone IK Ochre Pelican Legs & Webbed Feet (ZERO giant white thigh cones!) ---
  const HIP_LOCAL = [-0.19, 0.99, 0.11];
  const thighCylGeo = trackGeo(new THREE.CylinderGeometry(0.030, 0.019, 1, 10));
  const shinCylGeo = trackGeo(new THREE.CylinderGeometry(0.019, 0.015, 1, 10));
  const webFootGeo = trackGeo(new THREE.ConeGeometry(0.078, 0.19, 5));
  webFootGeo.rotateZ(-Math.PI / 2);
  webFootGeo.scale(1.0, 1.0, 0.30);
  webFootGeo.translate(0.07, 0.01, 0);

  const legs = [];
  for (const side of [-1, 1]) {
    const thigh = withInk(new THREE.Mesh(thighCylGeo, mats.thigh), true);
    const shin = withInk(new THREE.Mesh(shinCylGeo, mats.leg), true);
    const footGroup = new THREE.Group();
    const web = withInk(new THREE.Mesh(webFootGeo, mats.beak), true);
    footGroup.add(web);
    pivot.add(thigh, shin, footGroup);
    legs.push({ side, thigh, shin, footGroup });
    addSvgPart('leg', thigh, {
      type: 'polylines',
      order: 0.42,
      dur: 0.14,
      width: side > 0 ? 1.65 : 1.2,
      color: side > 0 ? '#ffc478' : 'rgba(255,196,120,0.62)',
      polylines: [
        [[-0.028, 0.5, 0], [-0.019, -0.5, 0]],
        [[0.028, 0.5, 0], [0.019, -0.5, 0]],
      ],
    });
    addSvgPart('leg', shin, {
      type: 'polylines',
      order: 0.46,
      dur: 0.14,
      width: side > 0 ? 1.55 : 1.15,
      color: side > 0 ? '#ffb866' : 'rgba(255,184,102,0.58)',
      polylines: [
        [[-0.019, 0.5, 0], [-0.015, -0.5, 0]],
        [[0.019, 0.5, 0], [0.015, -0.5, 0]],
      ],
    });
    addSvgPart('leg', footGroup, {
      type: 'polylines',
      order: 0.50,
      dur: 0.12,
      width: 1.5,
      color: '#ffd080',
      polylines: [[[-0.02, 0.01, 0], [0.16, 0.01, -0.028], [0.16, 0.01, 0.028], [-0.02, 0.01, 0]]],
    });
  }

  // =========================================================================
  // 3. QUANTUM TRAIL (deterministic analytic particles)
  // =========================================================================
  const trailCount = 340;
  const trailPos = new Float32Array(trailCount * 3);
  const trailSeed = new Float32Array(trailCount * 4);
  const tRand = mulberry32(990123);
  for (let i = 0; i < trailCount; i++) {
    trailSeed[i * 4] = tRand();
    trailSeed[i * 4 + 1] = tRand();
    trailSeed[i * 4 + 2] = tRand();
    trailSeed[i * 4 + 3] = i / trailCount;
  }
  const trailGeo = trackGeo(new THREE.BufferGeometry());
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
  const trailColor = new Float32Array(trailCount * 3);
  trailGeo.setAttribute('color', new THREE.BufferAttribute(trailColor, 3));
  const trailMat = trackMat(new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec3 color;
      varying vec3 vColor;
      void main() {
        vColor = color;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = length(position - vec3(-0.52, 0.34, 0.0));
        float fade = clamp(1.0 - dist / 3.4, 0.0, 1.0);
        gl_PointSize = clamp((18.0 * fade + 3.0) / max(0.4, -mv.z), 1.5, 42.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec3 vColor;
      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = clamp(length(uv) * 2.0, 0.0, 1.0);
        if (d > 1.0) discard;
        float g = pow(max(1.0 - d, 1e-4), 2.6);
        gl_FragColor = vec4(max(vColor * g, vec3(0.0)), clamp(g * uOpacity, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  const trail = new THREE.Points(trailGeo, trailMat);
  trail.name = 'QuantumTrail';
  trail.frustumCulled = false;
  trail.visible = false;
  pivot.add(trail);

  // =========================================================================
  // 4. STAGE BLENDING
  // =========================================================================
  const weights = { lowpoly: 0, pbr: 1, quantum: 0 };
  const tmpColor = new THREE.Color();
  const tmpEmissive = new THREE.Color();
  const presetColors = {};
  for (const role of Object.keys(STAGE_PRESETS)) {
    presetColors[role] = {};
    for (const st of ['lowpoly', 'pbr', 'quantum']) {
      const p = STAGE_PRESETS[role][st];
      presetColors[role][st] = {
        color: new THREE.Color(p.color),
        emissive: new THREE.Color(p.emissive),
      };
    }
  }

  function applyBlendMaterials() {
    const sum = weights.lowpoly + weights.pbr + weights.quantum;
    const wL = sum > 0 ? weights.lowpoly / sum : 0;
    const wP = sum > 0 ? weights.pbr / sum : 1;
    const wQ = sum > 0 ? weights.quantum / sum : 0;

    const wantFlat = wL > 0.55 && wP < 0.3;
    for (const role of Object.keys(mats)) {
      const m = mats[role];
      const P = STAGE_PRESETS[role];
      const C = presetColors[role];

      tmpColor.setRGB(
        C.lowpoly.color.r * wL + C.pbr.color.r * wP + C.quantum.color.r * wQ,
        C.lowpoly.color.g * wL + C.pbr.color.g * wP + C.quantum.color.g * wQ,
        C.lowpoly.color.b * wL + C.pbr.color.b * wP + C.quantum.color.b * wQ
      );
      tmpEmissive.setRGB(
        C.lowpoly.emissive.r * wL + C.pbr.emissive.r * wP + C.quantum.emissive.r * wQ,
        C.lowpoly.emissive.g * wL + C.pbr.emissive.g * wP + C.quantum.emissive.g * wQ,
        C.lowpoly.emissive.b * wL + C.pbr.emissive.b * wP + C.quantum.emissive.b * wQ
      );
      m.color.copy(tmpColor);
      m.emissive.copy(tmpEmissive);
      m.emissiveIntensity =
        P.lowpoly.emissiveIntensity * wL +
        P.pbr.emissiveIntensity * wP +
        P.quantum.emissiveIntensity * wQ;
      m.metalness = P.lowpoly.metalness * wL + P.pbr.metalness * wP + P.quantum.metalness * wQ;
      m.roughness = P.lowpoly.roughness * wL + P.pbr.roughness * wP + P.quantum.roughness * wQ;
      m.clearcoat = (P.lowpoly.clearcoat ?? 0) * wL + (P.pbr.clearcoat ?? 0) * wP + (P.quantum.clearcoat ?? 0) * wQ;
      m.clearcoatRoughness =
        (P.lowpoly.clearcoatRoughness ?? 0.2) * wL +
        (P.pbr.clearcoatRoughness ?? 0.2) * wP +
        (P.quantum.clearcoatRoughness ?? 0.2) * wQ;
      if (P.pbr.sheen !== undefined) {
        m.sheen = (P.lowpoly.sheen ?? 0) * wL + (P.pbr.sheen ?? 0) * wP + (P.quantum.sheen ?? 0) * wQ;
      }

      const opacity = P.lowpoly.opacity * wL + P.pbr.opacity * wP + P.quantum.opacity * wQ;
      if (opacity >= 0.995 && wQ < 0.005) {
        m.transparent = false;
        m.opacity = 1;
        m.depthWrite = true;
      } else {
        m.transparent = true;
        m.opacity = opacity;
        m.depthWrite = opacity > 0.62;
      }

      if (flatState[role] !== wantFlat) {
        flatState[role] = wantFlat;
        m.flatShading = wantFlat;
        m.needsUpdate = true;
      }
    }

    featherRimUniforms.uFeatherRim.value = clamp(wQ * 1.15, 0, 1.2);
    pouchSSSUniforms.uPouchSSS.value = clamp(wP * 1.0 + wL * 0.15, 0, 1.2);

    // Subtle inverted-hull ink outlines only in PBR storybook mode (hidden during blueprint/SVG & quantum)
    const inkOp = clamp(wP * 0.92 * (1 - wL * 0.85) * (1 - wQ * 0.9), 0, 0.95) * (rig._inkScale ?? 1.0);
    inkThinMat.uniforms.uOpacity.value = inkOp;
    inkMedMat.uniforms.uOpacity.value = inkOp;
    for (const im of inkMeshes) im.visible = inkOp > 0.02;

    edgeMat.opacity = clamp(wL * 0.85, 0, 0.92);
    for (const l of edgeLines) l.visible = edgeMat.opacity > 0.01;

    const showQuantum = wQ > 0.01;
    auraMat.uniforms.uOpacity.value = wQ;
    trailMat.uniforms.uOpacity.value = wQ;
    for (const am of auraMeshes) am.visible = showQuantum;
    trail.visible = showQuantum;

    quantumHaloMat.opacity = clamp((wQ - 0.05) * 0.95, 0, 0.88);
    for (const qh of quantumHalos) qh.visible = quantumHaloMat.opacity > 0.01;

    spokeMat.color.setHex(wQ > 0.5 ? 0x59e3ff : wL > 0.5 ? 0x59e3ff : 0xe3ca98);
    spokeMat.opacity = lerp(0.92, 0.55, wQ);
    spokeMat.transparent = spokeMat.opacity < 0.999;

    bayRig?.applyBlend(wL, wP, wQ);
  }

  // --- Mount Pelican Bay rig (from docs/GPT-6.3-Astra-Ultra-Codex.html) ---
  const bayRig = createPelicanBayRig({ envMap });
  pivot.add(bayRig.root);
  // Detach legacy bicycle/bird/legs so shaders & MC0 wheel lookup hit ONLY Pelican Bay!
  pivot.remove(bikeGroup);
  pivot.remove(birdGroup);
  for (const leg of legs) {
    pivot.remove(leg.thigh);
    pivot.remove(leg.shin);
    pivot.remove(leg.footGroup);
  }
  vehicleGroups.bicycle = bayRig.bikeGroup;
  const BAY_RIG_SPEC = {
    ...RIG_SPEC,
    wheelRadius: BAY_SPEC.H * BAY_SCALE - 0.028,
    tireTube: 0.028,
    spokes: 28,
    rearAxle: [-BAY_SPEC.R * BAY_SCALE, BAY_SPEC.H * BAY_SCALE],
    frontAxle: [BAY_SPEC.R * BAY_SCALE, BAY_SPEC.H * BAY_SCALE],
    bottomBracket: [BAY_SPEC.bbX * BAY_SCALE, BAY_SPEC.bbY * BAY_SCALE],
    handlebarGrip: [BAY_SPEC.gripLocal[0] * BAY_SCALE, BAY_SPEC.gripLocal[1] * BAY_SCALE],
  };

  // =========================================================================
  // 5. RIG INTERFACE (100% backwards compatible + V7 Pelican Bay)
  // =========================================================================
  const rig = {
    group,
    pivot,
    trail,
    svgParts: bayRig.svgParts,
    rigSpec: BAY_RIG_SPEC,
    stage: 'pbr',
    vehicle: 'bicycle',
    pedals: { near: new THREE.Vector3(), far: new THREE.Vector3() },
    _inkScale: 1.0,
  };

  rig.setEyesVisible = (v) => {
    bayRig.setEyesVisible(v);
  };

  rig.setInkOpacity = (v) => {
    rig._inkScale = clamp(v, 0, 1);
  };

  rig.setBlend = (w = {}) => {
    weights.lowpoly = Math.max(0, w.lowpoly ?? 0);
    weights.pbr = Math.max(0, w.pbr ?? 0);
    weights.quantum = Math.max(0, w.quantum ?? 0);
    if (weights.lowpoly + weights.pbr + weights.quantum <= 0) weights.pbr = 1;
    applyBlendMaterials();
  };

  rig.setStage = (name) => {
    if (name !== 'lowpoly' && name !== 'pbr' && name !== 'quantum') return;
    rig.stage = name;
    weights.lowpoly = name === 'lowpoly' ? 1 : 0;
    weights.pbr = name === 'pbr' ? 1 : 0;
    weights.quantum = name === 'quantum' ? 1 : 0;
    applyBlendMaterials();
  };

  rig.setVehicle = (mode) => {
    const next = VALID_VEHICLES.includes(mode) ? mode : 'bicycle';
    rig.vehicle = next;
    for (const k of VALID_VEHICLES) {
      vehicleGroups[k].visible = k === next;
    }
  };

  // Pre-allocated scratch math objects (zero per-frame allocations!)
  const _hip = new THREE.Vector3();
  const _knee = new THREE.Vector3();
  const _ankle = new THREE.Vector3();
  const _cp = new THREE.Vector3();
  const _ct = new THREE.Vector3();
  const _cq = new THREE.Quaternion();
  const _cm = new THREE.Matrix4();
  const _one = new THREE.Vector3(1, 1, 1);
  const _xAxis = new THREE.Vector3(1, 0, 0);

  rig.update = (t, opts = {}) => {
    if (opts.vehicle !== undefined && opts.vehicle !== rig.vehicle) {
      rig.setVehicle(opts.vehicle);
    }
    const mode = rig.vehicle;
    const isBike = mode === 'bicycle';
    const isSkiff = mode === 'singularity-skiff';
    const isStar = mode === 'astral-starboard';
    const isSurf = mode === 'surfboard';
    const isGlider = mode === 'quantum-glider';

    const speed = Math.max(0, opts.speed ?? 1);
    const travel = opts.travel ?? t * 6 * speed;

    // Smart vehicle-aware wing defaults (scenes can still override opts.wingSpread/wingFlap)
    const defaultSpread = isBike ? 0.0 : isSkiff ? 0.86 : isStar ? 0.94 : isSurf ? 0.95 : 1.0;
    const defaultFlap = isBike ? 0.0 : isSkiff ? 0.14 : isStar ? 0.22 : isSurf ? 0.10 : 0.36;
    const wingSpread = clamp(opts.wingSpread ?? defaultSpread, 0, 1.2);
    const wingFlap = clamp(opts.wingFlap ?? defaultFlap, 0, 1.2);
    const bank = opts.bank ?? 0;
    const pitch = opts.pitch ?? 0;
    const waveEnergy = opts.waveEnergy ?? 0.5;
    const flightY = opts.flightY ?? 0;
    const flat = clamp(opts.flat ?? 0, 0, 1);
    const headlight = opts.headlight ?? 1;

    const flightRaw = opts.flight !== undefined
      ? (opts.flight === true ? 1 : opts.flight === false ? 0 : +opts.flight)
      : (isGlider ? 1.0 : isBike ? clamp((wingSpread - 0.45) / 0.45, 0, 1) * clamp(0.4 + wingFlap, 0, 1) : 0.35);
    const flight = clamp(flightRaw, 0, 1);
    const ride = isBike ? (1 - 0.55 * flight) : 0.0;
    const effort = clamp(opts.effort ?? (0.5 + 0.17 * speed), 0, 1) * lerp(1, 0.72, flight);

    const feetOff = clamp(opts.feetOff ?? (isGlider ? 1.0 : 0.0), 0, 1);
    const bendDir = opts.bendDir ?? (isBike ? 1 : -1); // +1 forward knee cycling, -1 real backward bird ankle!

    let lookYaw = 0;
    let lookPitch = 0;
    if (typeof opts.look === 'number') lookYaw = opts.look;
    else if (opts.look) { lookYaw = opts.look.yaw ?? 0; lookPitch = opts.look.pitch ?? 0; }

    // Kinematics from travel distance
    const wheelAngle = -(travel / RIG_SPEC.wheelRadius);
    const crankAngle = wheelAngle / RIG_SPEC.gearRatio;
    const p = -crankAngle;
    const cadenceHz = clamp(0.97 * speed, 0.15, 4.0);
    const wCrank = Math.PI * 2 * cadenceHz;
    const wBob = wCrank * 2;
    const powerEnv = 0.5 + 0.5 * Math.cos(2 * p - 0.5);
    const pedalTiltFor = (phase) =>
      0.07 + (0.13 + 0.1 * effort) * Math.sin(phase + 0.55) - 0.04 * flight + 0.025 * Math.sin(2 * phase + 0.4) * (0.3 + effort);

    // --- Vehicle animations ---
    if (isBike) {
      rearWheel.rotation.z = wheelAngle;
      frontWheel.rotation.z = wheelAngle;
      crankGroup.rotation.z = crankAngle;
      rearCogPivot.rotation.z = crankAngle * 2.45;
      const shift = ((-crankAngle) * 0.106) / chainLen;
      for (let i = 0; i < CHAIN_LINKS; i++) {
        let u = (i / CHAIN_LINKS + shift) % 1;
        if (u < 0) u += 1;
        const f = u * CHAIN_SAMPLES;
        const f0 = Math.floor(f);
        const i0 = f0 % CHAIN_SAMPLES;
        const i1 = (i0 + 1) % CHAIN_SAMPLES;
        const fr = f - f0;
        _cp.set(
          lerp(chainPos[i0 * 3], chainPos[i1 * 3], fr),
          lerp(chainPos[i0 * 3 + 1], chainPos[i1 * 3 + 1], fr),
          lerp(chainPos[i0 * 3 + 2], chainPos[i1 * 3 + 2], fr)
        );
        _ct.set(
          lerp(chainTan[i0 * 3], chainTan[i1 * 3], fr),
          lerp(chainTan[i0 * 3 + 1], chainTan[i1 * 3 + 1], fr),
          lerp(chainTan[i0 * 3 + 2], chainTan[i1 * 3 + 2], fr)
        ).normalize();
        _cq.setFromUnitVectors(_xAxis, _ct);
        _cm.compose(_cp, _cq, _one);
        chainLinks.setMatrixAt(i, _cm);
      }
      chainLinks.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < pedals.length; i++) {
        const arm = crankArms[i];
        pedals[i].rotation.z = -crankAngle - arm.angleOffset + pedalTiltFor(crankAngle + arm.angleOffset);
      }
      const hl = clamp(headlight, 0, 2);
      beamMesh.visible = hl > 0.01;
      beamMat.uniforms.uIntensity.value = hl;
      lensMat.emissiveIntensity = 0.25 + hl * 1.35;
    } else if (isSkiff) {
      skiffDisc.rotation.y = t * 1.8;
      skiffPlumeMat.uniforms.uIntensity.value = 1.65 + 0.55 * Math.sin(t * 14.0) + clamp(speed * 0.45, 0, 0.85);
      for (let i = 0; i < skiffThrusters.length; i++) skiffThrusters[i].rotation.z = t * (i === 0 ? 4.2 : -4.2);
      skiffGroup.rotation.x = 0;
    } else if (isStar) {
      for (let i = 0; i < starRings.length; i++) {
        starRings[i].rotation.z = t * (i % 2 === 0 ? 0.55 : -0.78) * (1 + i * 0.25);
      }
      starWakeMat.uniforms.uTime.value = t;
    } else if (isSurf) {
      const bankMag = Math.abs(bank);
      const airFrac = clamp(opts.airborne ?? 0, 0, 1);
      const onWater = 1 - airFrac;
      const speedBoost = clamp(speed * 0.68 + bankMag * 1.15, 0.45, 1.85);
      surfFoamMat.uniforms.uTime.value = t * (1.0 + 0.35 * speedBoost);
      // Cut board-attached white foam cleanly while airborne so it never drags wake sheets through the sky!
      surfFoamMat.uniforms.uOpacity.value = clamp(0.62 + 0.30 * speedBoost, 0.45, 0.96) * onWater;
      surfWakeMain.visible = onWater > 0.02;
      // Board stays rock-steady on smooth macro trajectory (zero high-frequency chatter!)
      surfGroup.rotation.x = 0;
      surfGroup.rotation.z = 0;
      surfWakeMain.scale.set(0.88 + 0.32 * speedBoost, 1.0, 0.90 + 0.25 * bankMag);
      for (let i = 0; i < surfSprayWings.length; i++) {
        surfSprayWings[i].visible = onWater > 0.02;
        const side = i === 0 ? -1 : 1;
        const carveMatch = clamp(0.55 + Math.max(0, -side * bank) * 2.4 + bankMag * 0.45, 0.45, 1.85);
        surfSprayWings[i].scale.set(
          0.85 + 0.42 * carveMatch * clamp(speed * 0.65, 0.5, 1.3),
          (0.75 + 0.65 * carveMatch) * (0.88 + 0.24 * Math.sin(t * 8.6 + i * 1.7)) * onWater,
          1.0
        );
      }
    } else if (isGlider) {
      for (const gg of gliderGears) gg.mesh.rotation.z = t * 1.4 * gg.speed;
      gliderGyros[0].rotation.x = t * 0.9;
      gliderGyros[1].rotation.z = -t * 1.25;
      gliderGyros[1].rotation.y = 0.9 + t * 0.35;
    }

    // --- Pivot pose ONLY (never overwrite rig.group.position / rotation) ---
    // On surfboard, board/group aligns to real wave slope while pelican leans internally inside bayRig (zero double-bank!)
    pivot.rotation.x = isSurf ? 0 : bank;
    pivot.rotation.z = isSurf ? 0 : pitch;
    pivot.position.y = flightY;
    pivot.scale.z = lerp(1, 0.08, flat);

    // --- Update Pelican Bay rig (all 5 vehicles!) ---
    const speedN = clamp((speed - 1.0) / 1.6, 0, 1);
    bayRig.update(t, {
      mode,
      travel,
      speed,
      wingSpread,
      wingFlap,
      feetOff,
      headlight,
      lookYaw,
      lookPitch,
      bank,
      waveEnergy,
      bendDir,
      crouch: opts.crouch ?? 0,
      airTuck: opts.airTuck ?? 0,
      grab: opts.grab ?? 0,
      airborne: opts.airborne ?? 0,
      stanceYaw: opts.stanceYaw,
      billOpen: clamp(opts.billOpen ?? (0.28 * flight + 0.08 * speedN), 0, 1),
    });

    // --- Quantum time uniform & analytic trail particles ---
    auraMat.uniforms.uTime.value = t;
    if (trail.visible) {
      const streamShift = (travel * 0.45 + t * 1.8);
      const trailLen = lerp(1.6, 3.4, clamp(speed / 4, 0, 1));
      const wakeX = isBike ? -BAY_SPEC.R * BAY_SCALE - 0.12 : -1.16;
      const wakeY = isBike ? BAY_SPEC.H * BAY_SCALE + 0.06 : isSurf ? 0.24 : isStar ? 0.28 : isSkiff ? 0.38 : 0.96;
      for (let i = 0; i < trailCount; i++) {
        const s1 = trailSeed[i * 4];
        const s2 = trailSeed[i * 4 + 1];
        const s3 = trailSeed[i * 4 + 2];
        const u0 = trailSeed[i * 4 + 3];
        const u = (u0 + streamShift * 0.22) % 1;
        const dist = u * trailLen;
        const swirlA = u * 16.0 - t * 5.5 + s1 * Math.PI * 2;
        const radius = (0.05 + u * 0.42) * (0.4 + s2 * 0.8);
        trailPos[i * 3] = wakeX - dist;
        trailPos[i * 3 + 1] = wakeY + Math.sin(swirlA) * radius * 0.72 + u * 0.12 + (s3 - 0.5) * 0.14;
        trailPos[i * 3 + 2] = Math.cos(swirlA) * radius + (s2 - 0.5) * 0.16;

        const hueMix = (s1 * 0.4 + u * 0.6) % 1;
        trailColor[i * 3] = lerp(0.3, 0.75, hueMix) + (hueMix > 0.8 ? 0.4 : 0);
        trailColor[i * 3 + 1] = lerp(0.9, 0.5, hueMix);
        trailColor[i * 3 + 2] = lerp(1.0, 0.95, hueMix);
      }
      trailGeo.attributes.position.needsUpdate = true;
      trailGeo.attributes.color.needsUpdate = true;
    }
  };

  rig.setVehicle(vehicle);
  rig.setStage(stage);
  rig.update(0, {});

  rig.dispose = () => {
    bayRig?.dispose?.();
    if (typeof chainLinks.dispose === 'function') chainLinks.dispose();
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const tx of textures) tx.dispose();
    geometries.clear();
    materials.clear();
    textures.clear();
  };

  return rig;
}

// ---------------------------------------------------------------------------
// createPelicanSVGMarkup — side-profile line-art pelican on a bicycle (facing +X/right)
// ---------------------------------------------------------------------------

export function createPelicanSVGMarkup() {
  const P = (d, group, w) =>
    `<path d="${d}" data-draw="${group}" pathLength="1" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="${w}" />`;

  const spokesPath = (cx, cy, rOuter = 56, rInner = 6) => {
    const segs = [];
    for (let i = 0; i < RIG_SPEC.spokes; i++) {
      const a = (i / RIG_SPEC.spokes) * Math.PI * 2;
      const aHub = a + (i % 4 < 2 ? 0.24 : -0.24);
      const x1 = (cx + Math.cos(aHub) * rInner).toFixed(1);
      const y1 = (cy + Math.sin(aHub) * rInner).toFixed(1);
      const x2 = (cx + Math.cos(a) * rOuter).toFixed(1);
      const y2 = (cy + Math.sin(a) * rOuter).toFixed(1);
      segs.push(`M${x1} ${y1} L${x2} ${y2}`);
    }
    return segs.join(' ');
  };

  const paths = [
    P('M 226 272 A 63 63 0 1 1 100 272 A 63 63 0 1 1 226 272', 'wheel', 2.6),
    P('M 219 272 A 56 56 0 1 1 107 272 A 56 56 0 1 1 219 272', 'wheel', 1.35),
    P('M 215 272 A 52 52 0 1 1 111 272 A 52 52 0 1 1 215 272', 'wheel', 0.9),
    P('M 420 272 A 63 63 0 1 1 294 272 A 63 63 0 1 1 420 272', 'wheel', 2.6),
    P('M 413 272 A 56 56 0 1 1 301 272 A 56 56 0 1 1 413 272', 'wheel', 1.35),
    P('M 409 272 A 52 52 0 1 1 305 272 A 52 52 0 1 1 409 272', 'wheel', 0.9),
    P(spokesPath(163, 272), 'wheel', 0.85),
    P(spokesPath(357, 272), 'wheel', 0.85),
    P('M 168.5 272 A 5.5 5.5 0 1 1 157.5 272 A 5.5 5.5 0 1 1 168.5 272', 'wheel', 1.5),
    P('M 362.5 272 A 5.5 5.5 0 1 1 351.5 272 A 5.5 5.5 0 1 1 362.5 272', 'wheel', 1.5),
    P('M 94 256 A 70 70 0 0 1 182 203', 'frame', 2.0),
    P('M 98 190 L 194 190 M 112 190 L 158 270 M 179 190 L 166 270', 'detail', 1.3),
    P('M 94 188 L 99 188 L 99 194 L 94 194 Z', 'detail', 1.2),
    P('M 245 277 L 217 170 L 323 175 L 334 220 L 245 277 Z', 'frame', 2.4),
    P('M 219 177 L 163 272 L 245 277', 'frame', 2.0),
    P('M 323 175 L 334 220', 'frame', 2.6),
    P('M 333 218 C 342 238 350 256 357 272', 'frame', 2.3),
    P('M 328 221 C 338 242 346 259 354 274', 'frame', 1.3),
    P('M 341 196 L 350 198 L 350 207 L 341 209 Z', 'detail', 1.5),
    P('M 215 164 L 212 156', 'frame', 2.2),
    P('M 192 156 C 202 149 221 148 238 154 C 234 161 217 161 206 161 C 196 161 191 159 192 156 Z', 'frame', 2.0),
    P('M 323 175 L 326 153 C 332 146 342 147 350 154 L 344 159', 'frame', 2.1),
    P('M 344 150 L 353 156', 'detail', 2.6),
    P('M 264 277 A 19 19 0 1 1 226 277 A 19 19 0 1 1 264 277', 'detail', 1.6),
    P('M 163 263 L 245 258 A 19 19 0 0 1 245 296 L 163 281 A 9 9 0 0 1 163 263', 'detail', 1.1),
    P('M 225 182 C 248 188 263 196 266 206 C 258 225 242 246 232 263', 'detail', 1.9),
    P('M 224 264 L 242 264', 'detail', 2.3),
    P('M 245 277 L 263 292 M 255 293 L 274 293 M 245 277 L 228 262', 'detail', 2.2),
    P('M 166 176 C 180 148 214 136 248 142 C 272 146 287 159 286 174 C 284 192 259 205 232 204 C 204 203 181 193 166 176 Z', 'body', 2.5),
    P('M 169 175 L 138 171 L 154 182 L 132 184 L 162 190 L 146 196 L 176 192', 'body', 1.8),
    P('M 262 144 C 271 124 260 98 273 72 C 268 62 271 50 280 44 L 258 34 L 276 46 L 262 44 L 278 52 C 288 40 306 38 318 48', 'body', 2.4),
    P('M 314 66 C 296 78 286 96 288 120 C 290 138 286 154 274 166', 'body', 2.4),
    P('M 313 49 C 358 51 414 60 462 75 L 467 82 L 459 82 C 411 70 356 62 312 61', 'beak', 2.4),
    P('M 320 55 C 365 57 416 65 459 77', 'beak', 1.15),
    P('M 312 62 C 324 94 352 114 386 112 C 418 110 442 95 456 82', 'beak', 2.3),
    P('M 314 62 C 359 70 412 77 456 82', 'beak', 1.3),
    P('M 310 55 A 4.2 4.2 0 1 1 301.6 55 A 4.2 4.2 0 1 1 310 55', 'detail', 1.5),
    P('M 294 66 Q 305 71 314 65', 'detail', 1.15),
    // Folded avian wing tucked strictly backward along flank (zero human arm!)
    P('M 271 154 C 248 143 212 148 184 167 C 174 174 168 181 174 185 C 202 188 238 184 264 172', 'wing', 2.1),
    P('M 256 156 C 234 152 208 160 187 175', 'wing', 1.25),
    P('M 259 164 C 235 164 208 171 180 183', 'wing', 1.25),
    P('M 212 169 L 191 182 M 228 166 L 207 183 M 244 162 L 224 181', 'wing', 1.1),
    P('M 225 186 C 248 194 268 206 271 224 C 270 245 266 268 263 290', 'detail', 2.2),
    P('M 254 291 C 263 285 272 286 278 292 L 263 293 Z', 'detail', 1.5),
    P('M 264 128 C 274 132 283 131 289 125 L 290 133 C 281 139 272 138 262 135 Z', 'detail', 1.8),
    P('M 263 130 C 236 121 214 135 188 126 C 162 117 134 126 104 114 L 116 124 L 101 130 C 132 140 160 130 188 139 C 214 147 238 137 265 136', 'detail', 2.0),
    P('M 261 134 C 238 132 220 142 194 134 C 174 127 154 136 132 128', 'detail', 1.15),
  ];

  return {
    markup: `<g xmlns="http://www.w3.org/2000/svg">\n${paths.join('\n')}\n</g>`,
    viewBox: '0 0 520 360',
  };
}

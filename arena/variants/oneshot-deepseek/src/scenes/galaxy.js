// Token Yearbook 2026 · galaxy (global 30.35–50.41 s, localT 0..20.06)
// Colliding twin galaxies (MC1 in) → three portal passes carrying the Top-3 projects →
// five-band filter wheel → emerald aurora wave crest (MC2 out into the ocean chapter).
// Everything is a pure deterministic function of localT. No wall-clock, no unseeded randomness.

import * as THREE from 'three';
import {
  clamp,
  lerp,
  smoothstep,
  pulse,
  easeOutCubic,
  easeInOutCubic,
  easeOutQuad,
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
  flareTexture,
  makeCanvasTexture,
} from '../shared/materials.js';
import { createText3D, createLabel3D, FONT_MONO } from '../shared/text3d.js';
import { createPelicanRider, updatePelicanRider } from '../shared/pelican.js';

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────

const DUR = 20.06;
const FOV = 42;
const TAN_HALF = Math.tan((FOV * PI) / 360);
const ASPECT = 16 / 9;
const PT_SCALE = 540 / TAN_HALF; // point-size projection factor for 1080p
const OV_DIST = 4.0;
const OV_PPU = (2 * TAN_HALF * OV_DIST) / 1080; // overlay world units per stage pixel
const FIN_D = 50;
const FIN_HH = FIN_D * TAN_HALF;
const FIN_HW = FIN_HH * ASPECT;
const RIDER_SCALE = 0.52;
const BAND_T0 = 15.85;
const BAND_DT = 0.48;
const BAND_N = 5;

// MC1 handoff anchors (must match the ending of blackhole.js)
const MC1 = {
  host: { nx: 0.417, ny: 0.523 },
  comp: { nx: 0.583, ny: 0.44 },
  depth: 15.5,
};
const HALF_W0 = MC1.depth * TAN_HALF * ASPECT;
const HALF_H0 = MC1.depth * TAN_HALF;
const HOST = { x: (MC1.host.nx * 2 - 1) * HALF_W0, y: (1 - MC1.host.ny * 2) * HALF_H0 };
const COMP = { x: (MC1.comp.nx * 2 - 1) * HALF_W0, y: (1 - MC1.comp.ny * 2) * HALF_H0 };
const BRIDGE = (() => {
  const dx = COMP.x - HOST.x;
  const dy = COMP.y - HOST.y;
  const dist = Math.hypot(dx, dy);
  return {
    mx: (HOST.x + COMP.x) / 2,
    my: (HOST.y + COMP.y) / 2,
    a: (dist / 2) * Math.SQRT2,
    b: 1.1,
    phi: Math.atan2(dy, dx),
  };
})();

// Portal anchors
const PORTAL1 = { x: -1.5, y: 1.25, z: -12.0, r: 2.35 };
const PORTAL2 = { x: 3.0, y: 0.8, z: -32.0, r: 2.1 };
const PORTAL3 = { x: -4.2, y: 2.4, z: -5.0, r: 2.2 };

const BAND_PRIMARY = ['#ffd27a', '#b48bff', '#ff8f5a', '#59e3ff', '#7f9bff'];
const BAND_SECONDARY = ['#59e3ff', '#e2d4ff', '#ff6f8e', '#ff9a4a', '#c9d4ff'];
const BAND_LABEL_TINT = ['#fff0d2', '#e2d6ff', '#ffd6bc', '#cdf4ff', '#d2daff'];

// ─────────────────────────────────────────────────────────────────────────────
// Deterministic helpers
// ─────────────────────────────────────────────────────────────────────────────

function makeCurve(keys) {
  const n = keys.length;
  const dim = keys[0].length - 1;
  const out = new Float64Array(dim);
  return function sample(t, res = out) {
    if (t <= keys[0][0]) {
      for (let c = 0; c < dim; c++) res[c] = keys[0][c + 1];
      return res;
    }
    if (t >= keys[n - 1][0]) {
      for (let c = 0; c < dim; c++) res[c] = keys[n - 1][c + 1];
      return res;
    }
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
    const span1 = Math.max(1e-5, k2[0] - k0[0]);
    const span2 = Math.max(1e-5, k3[0] - k1[0]);
    for (let c = 0; c < dim; c++) {
      const m1 = ((k2[c + 1] - k0[c + 1]) / span1) * dt;
      const m2 = ((k3[c + 1] - k1[c + 1]) / span2) * dt;
      res[c] = h00 * k1[c + 1] + h10 * m1 + h01 * k2[c + 1] + h11 * m2;
    }
    return res;
  };
}

function randn(rng) {
  return (rng() + rng() + rng() + rng() - 2) * 1.732;
}

function gauss(t, center, width) {
  const d = (t - center) / width;
  return Math.exp(-d * d);
}

function roundRectPath(c, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + rr, y);
  c.arcTo(x + w, y, x + w, y + h, rr);
  c.arcTo(x + w, y + h, x, y + h, rr);
  c.arcTo(x, y + h, x, y, rr);
  c.arcTo(x, y, x + w, y, rr);
  c.closePath();
}

// Tunnel axis (world): the corridor bends gently from portal 2 into the nebula chamber.
function tunnelAxis(z, out) {
  const s = clamp((-32 - z) / 16, 0, 1);
  out[0] = 3.0 - 2.6 * s;
  out[1] = 0.8 + 0.8 * s;
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Shaders
// ─────────────────────────────────────────────────────────────────────────────

const GLSL_NOISE = /* glsl */ `
  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p = p * 2.03 + vec2(17.1, 9.2);
      a *= 0.5;
    }
    return v;
  }
`;

// Galaxy disk particles: differential rotation in the vertex shader.
const GAL_POINT_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aSeed;
  uniform float uTime;
  uniform float uSpin;
  uniform float uOmega;
  uniform float uDiff;
  uniform float uSize;
  uniform float uScale;
  uniform float uPulse;
  uniform float uClamp;
  varying vec3 vColor;
  varying float vTw;
  void main() {
    float r = position.x;
    float th = position.y + uSpin * uTime * uOmega / (1.0 + uDiff * r);
    float rr = r * (1.0 + 0.012 * sin(uTime * 0.7 + aSeed * 40.0));
    vec3 p = vec3(cos(th) * rr, sin(th) * rr, position.z);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float pulse = 0.72 + 0.28 * sin(uTime * 2.2 + aSeed * 6.2831);
    float bp = pow(max(0.5 + 0.5 * sin(uTime * 5.0 + aSeed * 31.0), 1e-4), 6.0);
    pulse = mix(pulse, 0.35 + 1.3 * bp, uPulse);
    vTw = pulse;
    vColor = aColor;
    float sz = aSize * uSize * (0.78 + 0.34 * pulse);
    gl_PointSize = clamp(sz * uScale / max(-mv.z, 0.5), 1.0, uClamp);
    gl_Position = projectionMatrix * mv;
  }
`;

const GAL_POINT_FRAG = /* glsl */ `
  uniform float uOpacity;
  uniform vec3 uTint;
  varying vec3 vColor;
  varying float vTw;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float d = length(q) * 2.0;
    float core = exp(-d * d * 5.0);
    float halo = exp(-d * d * 1.6) * 0.42;
    float a = (core + halo) * uOpacity * vTw * (1.0 - smoothstep(0.9, 1.0, d));
    if (a < 0.003) discard;
    gl_FragColor = vec4(vColor * uTint * (0.8 + 0.55 * core), a);
  }
`;

// Galaxy core disc
const CORE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const CORE_FRAG = /* glsl */ `
  uniform vec3 uCore;
  uniform vec3 uCore2;
  uniform vec3 uTint;
  uniform float uOpacity;
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float c1 = exp(-r * r * 30.0);
    float c2 = exp(-r * r * 7.0);
    float c3 = exp(-r * r * 2.2);
    float fl = 0.94 + 0.06 * sin(uTime * 2.4);
    vec3 col = uCore * c1 * 1.25 + uCore2 * c2 * 0.3 + uCore2 * c3 * 0.075;
    float a = 1.0 - smoothstep(0.82, 1.0, r);
    gl_FragColor = vec4(col * uTint * uOpacity * fl * a, 1.0);
  }
`;

// Lemniscate bridge ribbon (matches the blackhole MC1 bridge)
const BRIDGE_VERT = /* glsl */ `
  attribute float aSide;
  attribute float aFlow;
  varying vec2 vUv;
  varying float vSide;
  varying float vFlow;
  void main() {
    vUv = uv;
    vSide = aSide;
    vFlow = aFlow;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const BRIDGE_FRAG = /* glsl */ `
  varying vec2 vUv;
  varying float vSide;
  varying float vFlow;
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uHost;
  uniform vec3 uComp;
  uniform vec3 uMid;
  uniform vec3 uTint;
  void main() {
    float edge = 1.0 - abs(vUv.y * 2.0 - 1.0);
    float core = pow(max(edge, 1e-4), 2.2);
    float soft = pow(max(edge, 1e-4), 0.8);
    float flow = 0.5 + 0.5 * sin((vFlow * 2.0 - uTime * 0.55) * 6.2831853 * 4.0);
    float beads = pow(max(flow, 1e-4), 5.0);
    vec3 col = mix(uHost, uComp, smoothstep(0.18, 0.82, vSide));
    float midW = 1.0 - abs(vSide * 2.0 - 1.0);
    col = mix(col, uMid, 0.4 * midW);
    float inten = (0.5 + 0.5 * midW) * (0.5 + 0.8 * beads);
    vec3 outc = col * (core * 1.4 + soft * 0.2) * inten * 1.55;
    outc += vec3(1.0, 0.96, 0.9) * core * beads * 0.45;
    gl_FragColor = vec4(outc * uTint * uOpacity, 1.0);
  }
`;

// Streaming bridge particles along the lemniscate
const LEMN_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aSeed;
  uniform float uTime;
  uniform float uA;
  uniform float uB;
  uniform vec2 uMid;
  uniform float uCos;
  uniform float uSin;
  uniform float uScale;
  varying vec3 vColor;
  varying float vA;
  void main() {
    float th = position.x + uTime * 0.62;
    float lx = uA * cos(th);
    float ly = uB * sin(th * 2.0);
    float tx = -uA * sin(th);
    float ty = 2.0 * uB * cos(th * 2.0);
    float tl = max(length(vec2(tx, ty)), 1e-4);
    vec2 nrm = vec2(-ty, tx) / tl;
    vec2 loc = vec2(lx, ly) + nrm * position.y;
    vec2 w = uMid + vec2(loc.x * uCos - loc.y * uSin, loc.x * uSin + loc.y * uCos);
    vec3 p = vec3(w.x, w.y, position.z);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vColor = aColor;
    vA = 0.62 + 0.38 * sin(uTime * 5.0 + aSeed * 30.0);
    gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.5), 1.0, 40.0);
    gl_Position = projectionMatrix * mv;
  }
`;

// Flowing stream particles along a cubic Bezier (tidal streams & tails)
const STREAM_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aSeed;
  uniform float uTime;
  uniform vec3 uP0;
  uniform vec3 uP1;
  uniform vec3 uP2;
  uniform vec3 uP3;
  uniform float uFlow;
  uniform float uSpread;
  uniform float uScale;
  varying vec3 vColor;
  varying float vA;
  void main() {
    float s = fract(position.x + uTime * uFlow * (0.78 + 0.36 * aSeed));
    float u = 1.0 - s;
    vec3 b = u * u * u * uP0 + 3.0 * u * u * s * uP1 + 3.0 * u * s * s * uP2 + s * s * s * uP3;
    float sp = uSpread * (0.08 + 0.92 * pow(max(s, 1e-4), 1.25)) * (0.35 + 0.65 * abs(sin(s * 3.14159)));
    b.y += position.y * sp;
    b.z += position.z * sp;
    vec4 mv = modelViewMatrix * vec4(b, 1.0);
    vColor = aColor;
    float tw = 0.7 + 0.3 * sin(uTime * 3.4 + aSeed * 40.0);
    vA = tw * smoothstep(0.0, 0.05, s) * (1.0 - smoothstep(0.94, 1.0, s));
    gl_PointSize = clamp(aSize * uScale * (0.8 + 0.4 * tw) / max(-mv.z, 0.5), 1.0, 44.0);
    gl_Position = projectionMatrix * mv;
  }
`;

// Jet particles along the disk normal
const JET_VERT = /* glsl */ `
  attribute float aSeed;
  uniform float uTime;
  uniform float uDir;
  uniform float uLen;
  uniform float uScale;
  uniform vec3 uColA;
  uniform vec3 uColB;
  varying vec3 vColor;
  varying float vA;
  void main() {
    float zf = fract(position.z + uTime * 0.24 * (0.8 + 0.4 * aSeed));
    float rad = 0.025 + 0.2 * pow(max(zf, 1e-4), 1.4);
    float ang = position.x + uTime * 0.9 * uDir;
    float len = uLen * (0.86 + 0.14 * sin(uTime * 2.6 + zf * 7.0));
    vec3 p = vec3(cos(ang) * rad, sin(ang) * rad, uDir * (0.14 + zf * len));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vColor = mix(uColA, uColB, zf);
    vA = smoothstep(0.0, 0.07, zf) * (1.0 - smoothstep(0.62, 1.0, zf));
    gl_PointSize = clamp(position.y * uScale / max(-mv.z, 0.5), 1.0, 36.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const JET_FRAG = /* glsl */ `
  uniform float uOpacity;
  uniform vec3 uTint;
  varying vec3 vColor;
  varying float vA;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float d = length(q) * 2.0;
    float a = exp(-d * d * 4.2) * vA * uOpacity * (1.0 - smoothstep(0.88, 1.0, d));
    if (a < 0.003) discard;
    gl_FragColor = vec4(vColor * uTint, a);
  }
`;

// Portal vortex membrane
const VORTEX_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uSpin;
  uniform vec3 uColA;
  uniform vec3 uColB;
  uniform vec3 uColC;
  ${GLSL_NOISE}
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float a = atan(p.y, p.x);
    float rr = max(r, 1e-3);
    float n = fbm(vec2(rr * 3.2 - uTime * 0.35, a * 1.1 + uTime * 0.1));
    float sw = a * 2.0 + uSpin * (2.8 * log(rr) - uTime * 2.3) + n * 3.0;
    float arms = 0.5 + 0.5 * cos(sw);
    arms = pow(max(arms, 1e-4), 2.3);
    float arms2 = pow(max(0.5 + 0.5 * cos(sw * 2.0 + 1.7), 1e-4), 3.0) * 0.35;
    float ring = exp(-(r - 0.82) * (r - 0.82) * 30.0);
    float inner = smoothstep(0.08, 0.42, r) * (1.0 - smoothstep(0.9, 1.0, r));
    float hole = smoothstep(0.05, 0.36, r);
    vec3 col = mix(uColB, uColA, smoothstep(0.3, 0.95, r));
    col = mix(col, uColC, clamp(arms * 0.7, 0.0, 1.0));
    float inten = (arms + arms2 + 0.16) * inner * hole + ring * 0.42;
    float alpha = clamp(inten, 0.0, 1.0) * uOpacity;
    gl_FragColor = vec4(col * (0.46 + 0.62 * inten), alpha);
  }
`;

// Portal ring particles: position = (theta0, radial offset, z jitter)
const RING_PT_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aSeed;
  uniform float uTime;
  uniform float uRadius;
  uniform float uSpin;
  uniform float uScale;
  varying vec3 vColor;
  varying float vA;
  void main() {
    float ang = position.x + uTime * uSpin * (0.5 + 0.8 * aSeed);
    float rad = uRadius * (1.0 + position.y) + 0.05 * sin(uTime * 3.0 + aSeed * 20.0);
    vec3 p = vec3(cos(ang) * rad, sin(ang) * rad, position.z + 0.06 * sin(uTime * 2.0 + aSeed * 13.0));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vColor = aColor;
    float tw = 0.55 + 0.45 * sin(uTime * 4.0 + aSeed * 25.0);
    vA = 0.62 + 0.38 * tw;
    gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.5), 1.0, 42.0) * (0.8 + 0.4 * tw);
    gl_Position = projectionMatrix * mv;
  }
`;

// Portal sparks spiralling inward: position = (theta0, r0 (0..1), z)
const SPARK_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aSeed;
  uniform float uTime;
  uniform float uRadius;
  uniform float uSpin;
  uniform float uScale;
  varying vec3 vColor;
  varying float vA;
  void main() {
    float life = fract(aSeed + uTime * 0.26);
    float rad = uRadius * (0.96 - 0.74 * life);
    float ang = position.x + uSpin * life * 3.4;
    vec3 p = vec3(cos(ang) * rad, sin(ang) * rad, position.z * (1.0 - life * 0.6));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vColor = aColor;
    vA = smoothstep(0.0, 0.1, life) * (1.0 - smoothstep(0.72, 1.0, life));
    gl_PointSize = clamp(aSize * uScale * (0.6 + 0.6 * (1.0 - life)) / max(-mv.z, 0.5), 1.0, 30.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const SOFT_PT_FRAG = /* glsl */ `
  uniform float uOpacity;
  uniform vec3 uTint;
  varying vec3 vColor;
  varying float vA;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float d = length(q) * 2.0;
    float core = exp(-d * d * 4.6);
    float halo = exp(-d * d * 1.7) * 0.45;
    float a = (core + halo) * vA * uOpacity * (1.0 - smoothstep(0.88, 1.0, d));
    if (a < 0.003) discard;
    gl_FragColor = vec4(vColor * uTint * (0.82 + 0.4 * core), a);
  }
`;

// Nebula tunnel clouds: position = (theta0, radius, z) -> bent corridor with swirl
const TUNNEL_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aSeed;
  attribute float aR;
  uniform float uTime;
  uniform float uScale;
  uniform float uSwirl;
  varying vec3 vColor;
  varying float vA;
  void main() {
    float z = position.z;
    float s = clamp((-32.0 - z) / 16.0, 0.0, 1.0);
    vec2 center = vec2(3.0 - 2.6 * s, 0.8 + 0.8 * s);
    float ang = position.x + uTime * uSwirl * (0.35 + 0.65 / (1.0 + aR * 0.3)) + aSeed * 1.5;
    float wob = aR * (1.0 + 0.06 * sin(uTime * 0.9 + aSeed * 20.0));
    vec3 p = vec3(center.x + cos(ang) * wob, center.y + sin(ang) * wob, z);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vColor = aColor;
    vA = 0.72 + 0.28 * sin(uTime * 1.3 + aSeed * 6.2831);
    gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.8), 1.5, 240.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const TUNNEL_FRAG = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vA;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float d = length(q) * 2.0;
    float a = exp(-d * d * 3.2) * (1.0 - smoothstep(0.72, 1.0, d)) * vA * uOpacity;
    if (a < 0.002) discard;
    gl_FragColor = vec4(vColor * (0.72 + 0.5 * exp(-d * d * 6.0)), a);
  }
`;

// Camera-space incoming stardust during the finale dive
const STREAMC_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aSeed;
  uniform float uTime;
  uniform float uSpeed;
  uniform float uScale;
  varying vec3 vColor;
  varying float vA;
  void main() {
    float z = mod(position.z + uTime * uSpeed * (0.75 + 0.5 * aSeed), 38.0) - 40.0;
    vec3 p = vec3(position.x * (1.0 + 0.25 * sin(uTime * 0.8 + aSeed * 20.0)), position.y, z);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vColor = aColor;
    vA = smoothstep(-40.0, -32.0, z) * (1.0 - smoothstep(-4.0, -1.5, z));
    gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.8), 1.0, 46.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const STREAMC_LINE_VERT = /* glsl */ `
  attribute float aEnd;
  attribute float aLen;
  attribute float aSeed;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uSpeed;
  varying vec3 vColor;
  varying float vA;
  void main() {
    float z = mod(position.z + uTime * uSpeed * (0.75 + 0.5 * aSeed), 38.0) - 40.0;
    vec3 p = vec3(position.x, position.y, z - aEnd * aLen);
    vColor = aColor;
    vA = smoothstep(-40.0, -32.0, z) * (1.0 - smoothstep(-4.0, -1.0, z));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const STREAMC_LINE_FRAG = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vA;
  void main() {
    gl_FragColor = vec4(vColor * uOpacity * vA, 1.0);
  }
`;

// Finale emerald crest (camera-aligned rig, identical geometry language to the ocean crest)
const CREST_FN = /* glsl */ `
  float crestH(float x, float t) {
    float a = abs(x) / 22.0;
    float h = 6.2 * exp(-pow(max(a, 1e-4), 2.2));
    float b = (x - 21.0) / 9.0;
    h += 0.85 * exp(-b * b);
    float c = (x + 23.0) / 10.0;
    h += 0.7 * exp(-c * c);
    h *= 0.94 + 0.06 * sin(t * 1.1 + x * 0.08);
    return h;
  }
`;

const CREST_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uRise;
  varying vec2 vUv;
  ${CREST_FN}
  void main() {
    vUv = uv;
    float x = (uv.x - 0.5) * 86.0;
    float hc = crestH(x, uTime);
    float topY = -9.55 + hc + uRise;
    float botY = -22.0 + uRise * 0.6;
    float v = uv.y;
    float y = mix(botY, topY, v);
    float z = 2.2 * v * v - 0.6 * (1.0 - v);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(x, y, z, 1.0);
  }
`;

const CREST_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;
  ${GLSL_NOISE}
  void main() {
    float v = vUv.y;
    float u = vUv.x;
    vec3 cDeep = vec3(0.008, 0.022, 0.070);
    vec3 cSea = vec3(0.020, 0.090, 0.200);
    vec3 cTeal = vec3(0.025, 0.360, 0.370);
    vec3 cMid = vec3(0.050, 0.620, 0.520);
    vec3 cCyan = vec3(0.330, 0.880, 0.960);
    vec3 cHi = vec3(0.72, 0.98, 0.94);
    vec3 col = mix(cDeep, cSea, smoothstep(0.0, 0.42, v));
    col = mix(col, cTeal, smoothstep(0.40, 0.68, v));
    col = mix(col, cMid, smoothstep(0.64, 0.86, v));
    col = mix(col, cCyan, smoothstep(0.82, 0.955, v) * 0.62);
    col = mix(col, cHi, smoothstep(0.935, 1.0, v) * 0.85);
    // slow swell bands on the lower face
    float swell = 0.5 + 0.5 * sin(v * 34.0 - uTime * 1.4 + sin(u * 18.0 + uTime * 0.5) * 1.6);
    col += vec3(0.03, 0.10, 0.12) * swell * smoothstep(0.12, 0.5, v) * (1.0 - smoothstep(0.6, 0.86, v));
    // organic foam lace riding the upper face
    float n1 = fbm(vec2(u * 22.0 + uTime * 0.22, v * 5.5 - uTime * 0.3));
    float n2 = fbm(vec2(u * 52.0 - uTime * 0.35, v * 11.0 + 3.7));
    float lace = smoothstep(0.5, 0.78, n1 * 0.72 + n2 * 0.4);
    float foam = lace * smoothstep(0.58, 0.9, v) * (0.35 + 0.65 * smoothstep(0.78, 0.99, v));
    col += vec3(0.55, 0.95, 0.90) * foam * 0.28;
    // glints
    float gl = pow(max(n2, 1e-4), 3.0) * smoothstep(0.3, 0.85, v) * 0.22;
    col += vec3(0.70, 0.97, 1.0) * gl;
    float alpha = smoothstep(0.0, 0.10, v) * (1.0 - smoothstep(0.965, 1.0, v) * 0.85) * uOpacity;
    gl_FragColor = vec4(col * (0.70 + 0.5 * smoothstep(0.55, 1.0, v)), alpha);
  }
`;

// Finale stardust streaming along the crest and rising as foam sparks
const CREST_PT_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aKind;
  attribute float aRel;
  uniform float uTime;
  uniform float uRise;
  uniform float uScale;
  varying vec3 vColor;
  varying float vA;
  ${CREST_FN}
  void main() {
    float x = position.x;
    float y;
    float a;
    if (aKind < 0.5) {
      x = mod(position.x + uTime * aSpeed * 4.5 + 44.0, 88.0) - 44.0;
      float hc = crestH(x, uTime);
      y = -9.55 + hc + uRise + aRel + 0.12 * sin(uTime * 2.2 + aPhase * 30.0);
      a = 0.5 + 0.5 * sin(uTime * 5.0 + aPhase * 30.0);
    } else if (aKind < 1.5) {
      x = mod(position.x + uTime * aSpeed * 3.0 + 44.0, 88.0) - 44.0;
      float hc = crestH(x, uTime);
      y = -9.55 + hc + uRise + aRel + 0.3 * sin(uTime * 1.7 + x * 0.35 + aPhase * 12.0);
      a = 0.35 + 0.65 * pow(max(0.5 + 0.5 * sin(uTime * 3.0 + aPhase * 40.0), 1e-4), 3.0);
    } else {
      float life = fract(aPhase + uTime * aSpeed * 0.55);
      float hc = crestH(x, uTime);
      y = -9.55 + hc + uRise + 0.15 + life * aRel;
      x += sin(uTime * 1.3 + aPhase * 20.0) * 0.7 + (life - 0.5) * 2.2;
      a = (1.0 - life) * smoothstep(0.0, 0.12, life);
    }
    vec3 p = vec3(x, y, 0.8 + 1.4 * aPhase);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vColor = aColor;
    vA = a;
    gl_PointSize = clamp(aSize * uScale / max(-mv.z, 2.0), 1.2, 26.0);
    gl_Position = projectionMatrix * mv;
  }
`;

// ─────────────────────────────────────────────────────────────────────────────
// Geometry builders
// ─────────────────────────────────────────────────────────────────────────────

function buildGalaxyGeo({
  seed,
  count,
  R,
  rMin = 0.26,
  wind = 2.35,
  kind = 'arms',
  thick = 0.055,
  inner = '#ffe9c4',
  mid = '#9fc0ff',
  outer = '#6d8cff',
  knot = '#ff9ec4',
  knotChance = 0.08,
  size = [0.04, 0.085],
  bigChance = 0.05,
  big = [0.12, 0.24],
}) {
  const rng = mulberry32(seed);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const aSize = new Float32Array(count);
  const aSeed = new Float32Array(count);
  const cIn = new THREE.Color(inner);
  const cMid = new THREE.Color(mid);
  const cOut = new THREE.Color(outer);
  const cKnot = new THREE.Color(knot);
  const c = new THREE.Color();

  for (let i = 0; i < count; i++) {
    let r = 0.5;
    let th = 0;
    let h = 0;
    let c0 = cIn;
    let c1 = cMid;
    let c2 = cOut;
    let tA = 0.5;
    let tB = 0.5;
    let knotK = 0;

    if (kind === 'arms' || kind === 'knots') {
      const t = rng();
      r = kind === 'knots' ? 0.5 + (R * 0.95 - 0.5) * t : rMin + (R - rMin) * Math.pow(t, 0.85);
      const sel = rng();
      const spread = randn(rng) * (0.07 + 0.1 * (1 - r / R));
      let arm;
      let w;
      if (kind === 'knots' || sel < 0.62) {
        arm = i % 2;
        w = spread;
      } else if (sel < 0.86) {
        arm = (i % 2) + 2;
        w = 0.52 + spread;
      } else {
        arm = 0;
        w = rng() * TAU;
      }
      th = arm * PI + wind * Math.log(r / rMin) + w;
      h = randn(rng) * thick * (0.55 + 0.6 * (r / R));
      tA = smoothstep(0.1, 0.48, r / R);
      tB = smoothstep(0.42, 1.0, r / R);
      if (kind === 'knots' || rng() < knotChance) knotK = 0.55 + 0.35 * rng();
    } else if (kind === 'bulge') {
      r = 0.02 + 0.8 * Math.pow(rng(), 1.8) * (R / 2.35);
      th = rng() * TAU;
      h = randn(rng) * 0.1 * (1 - 0.35 * r);
      tA = smoothstep(0.0, 0.7, r);
      tB = tA;
    } else if (kind === 'dust') {
      r = 0.5 + (R * 0.98 - 0.5) * Math.pow(rng(), 0.85);
      th = (i % 2) * PI + wind * Math.log(r / rMin) - 0.24 + randn(rng) * 0.15;
      h = randn(rng) * 0.03;
      tA = smoothstep(0.2, 0.8, r / R);
      tB = smoothstep(0.6, 1.0, r / R);
    } else if (kind === 'halo') {
      r = 0.35 + (R * 1.55 - 0.35) * Math.pow(rng(), 0.85);
      th = rng() * TAU;
      h = randn(rng) * 0.28;
      tA = smoothstep(0.3, 1.0, r / R);
      tB = tA;
    } else if (kind === 'xgas') {
      r = 0.12 + R * 1.3 * Math.pow(rng(), 0.7);
      th = rng() * TAU;
      h = randn(rng) * 0.34;
      tA = smoothstep(0.1, 0.9, r / R);
      tB = tA;
    } else if (kind === 'binaries') {
      if (rng() < 0.42) {
        r = 0.1 + 0.55 * rng();
        th = rng() * TAU;
      } else {
        r = 0.6 + (R * 0.92 - 0.6) * rng();
        th = (i % 2) * PI + wind * Math.log(r / rMin) + randn(rng) * 0.12;
      }
      h = randn(rng) * 0.06;
      tA = 0.5;
      tB = 0.5;
    }

    pos[i * 3] = r;
    pos[i * 3 + 1] = th;
    pos[i * 3 + 2] = h;

    c.copy(c0).lerp(c1, clamp(tA)).lerp(c2, clamp(tB));
    if (knotK > 0) c.lerp(cKnot, knotK);
    const br = 0.72 + rng() * 0.5;
    col[i * 3] = c.r * br;
    col[i * 3 + 1] = c.g * br;
    col[i * 3 + 2] = c.b * br;

    let s = size[0] + rng() * (size[1] - size[0]);
    if (rng() < bigChance) s = big[0] + rng() * (big[1] - big[0]);
    aSize[i] = s;
    aSeed[i] = rng();
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), R * 2.2);
  return geo;
}

function makeGalaxyMat({ omega = 0.5, diff = 0.3, spin = 1, size = 1, pulse = 0, clampPx = 90 }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSpin: { value: spin },
      uOmega: { value: omega },
      uDiff: { value: diff },
      uSize: { value: size },
      uScale: { value: PT_SCALE },
      uPulse: { value: pulse },
      uClamp: { value: clampPx },
      uOpacity: { value: 1 },
      uTint: { value: new THREE.Color(1, 1, 1) },
    },
    vertexShader: GAL_POINT_VERT,
    fragmentShader: GAL_POINT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

function makeSoftPtMat(vert, extraUniforms, tint = '#ffffff') {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: PT_SCALE },
      uOpacity: { value: 1 },
      uTint: { value: new THREE.Color(tint) },
      ...extraUniforms,
    },
    vertexShader: vert,
    fragmentShader: SOFT_PT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

function buildLemniscateGeo(seed, count) {
  const rng = mulberry32(seed);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const aSize = new Float32Array(count);
  const aSeed = new Float32Array(count);
  const cH = new THREE.Color('#ffd27a');
  const cC = new THREE.Color('#8fe9ff');
  const cM = new THREE.Color('#c9a8ff');
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const th = rng() * TAU;
    const side = clamp((Math.cos(th) + 1) * 0.5, 0, 1);
    pos[i * 3] = th;
    pos[i * 3 + 1] = randn(rng) * (0.035 + 0.09 * Math.abs(Math.cos(th)));
    pos[i * 3 + 2] = randn(rng) * 0.05;
    c.copy(cH).lerp(cC, smoothstep(0.18, 0.82, side));
    c.lerp(cM, 0.4 * (1 - Math.abs(side * 2 - 1)));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
    aSize[i] = 0.035 + rng() * rng() * 0.09;
    aSeed[i] = rng();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
  return geo;
}

function buildStreamGeo(seed, count, cA, cB, size = [0.04, 0.12]) {
  const rng = mulberry32(seed);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const aSize = new Float32Array(count);
  const aSeed = new Float32Array(count);
  const ca = new THREE.Color(cA);
  const cb = new THREE.Color(cB);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const s = rng();
    pos[i * 3] = s;
    pos[i * 3 + 1] = randn(rng) * (0.35 + 0.65 * rng());
    pos[i * 3 + 2] = randn(rng) * (0.3 + 0.6 * rng());
    c.copy(ca).lerp(cb, s);
    const br = 0.75 + rng() * 0.45;
    col[i * 3] = c.r * br;
    col[i * 3 + 1] = c.g * br;
    col[i * 3 + 2] = c.b * br;
    let sz = size[0] + rng() * (size[1] - size[0]);
    if (rng() < 0.06) sz *= 2.1;
    aSize[i] = sz;
    aSeed[i] = rng();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
  return geo;
}

function buildJetGeo(seed, count, size = [0.05, 0.12]) {
  const rng = mulberry32(seed);
  const pos = new Float32Array(count * 3);
  const aSize = new Float32Array(count);
  const aSeed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = rng() * TAU;
    pos[i * 3 + 1] = size[0] + rng() * (size[1] - size[0]);
    pos[i * 3 + 2] = rng();
    aSize[i] = pos[i * 3 + 1];
    aSeed[i] = rng();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
  return geo;
}

function makeJetMat(dir, len, colA, colB) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDir: { value: dir },
      uLen: { value: len },
      uScale: { value: PT_SCALE },
      uOpacity: { value: 0.6 },
      uTint: { value: new THREE.Color(1, 1, 1) },
      uColA: { value: new THREE.Color(colA) },
      uColB: { value: new THREE.Color(colB) },
    },
    vertexShader: JET_VERT,
    fragmentShader: JET_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

// Portal: glowing ring, rim, inner vortex, ring particles, inward sparks, arcs, flare.
function makePortal({ radius, seed, colA, colB, colC, spin = 1 }) {
  const group = new THREE.Group();
  const rng = mulberry32(seed);
  const fade = [];
  const reg = (mat, base) => {
    fade.push({ mat, base });
    return mat;
  };

  // vortex membrane
  const vortexMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uSpin: { value: spin },
      uColA: { value: new THREE.Color(colA) },
      uColB: { value: new THREE.Color(colB) },
      uColC: { value: new THREE.Color(colC) },
    },
    vertexShader: CORE_VERT,
    fragmentShader: VORTEX_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const vortex = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2.06, radius * 2.06), vortexMat);
  vortex.renderOrder = 3;
  group.add(vortex);

  // rims
  const rimMatA = reg(
    new THREE.MeshBasicMaterial({ color: new THREE.Color(colA).multiplyScalar(0.62), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    0.6
  );
  const rimA = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.055, 10, 160), rimMatA);
  rimA.renderOrder = 5;
  group.add(rimA);
  const rimMatB = reg(
    new THREE.MeshBasicMaterial({ color: new THREE.Color(colB).multiplyScalar(0.55), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    0.55
  );
  const rimB = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.055, 0.022, 8, 160), rimMatB);
  rimB.renderOrder = 5;
  group.add(rimB);

  // rotating partial arcs
  const arcs = [];
  const arcDefs = [
    [1.2, 0.6, colA, 0.5, 0.5],
    [0.85, -0.8, colC, 0.46, 2.1],
    [0.55, 1.05, colB, 0.42, 4.0],
  ];
  for (const [arcLen, spd, col, op, a0] of arcDefs) {
    const m = reg(
      new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(0.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
      op
    );
    const arc = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.19, 0.02, 6, 96, arcLen), m);
    arc.rotation.z = a0;
    arc.userData = { spd, a0 };
    group.add(arc);
    arcs.push(arc);
  }

  // ring particles
  {
    const n = 1100;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const aSize = new Float32Array(n);
    const aSeed = new Float32Array(n);
    const cA = new THREE.Color(colA);
    const cB = new THREE.Color(colB);
    const cC = new THREE.Color(colC);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      pos[i * 3] = rng() * TAU;
      pos[i * 3 + 1] = randn(rng) * 0.028;
      pos[i * 3 + 2] = randn(rng) * 0.1;
      const k = rng();
      if (k < 0.5) c.copy(cA);
      else if (k < 0.8) c.copy(cB);
      else c.copy(cC);
      const br = 0.7 + rng() * 0.6;
      col[i * 3] = c.r * br;
      col[i * 3 + 1] = c.g * br;
      col[i * 3 + 2] = c.b * br;
      aSize[i] = 0.04 + rng() * rng() * 0.13;
      aSeed[i] = rng();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
    const mat = makeSoftPtMat(RING_PT_VERT, { uRadius: { value: radius }, uSpin: { value: spin } });
    mat.userData.base = 1.0;
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    group.add(pts);
    fade.push({ mat, base: 0.52, uniform: true });
  }

  // inward sparks
  {
    const n = 520;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const aSize = new Float32Array(n);
    const aSeed = new Float32Array(n);
    const cA = new THREE.Color(colA);
    const cB = new THREE.Color(colB);
    const cC = new THREE.Color(colC);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      pos[i * 3] = rng() * TAU;
      pos[i * 3 + 1] = rng();
      pos[i * 3 + 2] = randn(rng) * 0.12;
      const k = rng();
      if (k < 0.45) c.copy(cA);
      else if (k < 0.8) c.copy(cB);
      else c.copy(cC);
      const br = 0.7 + rng() * 0.6;
      col[i * 3] = c.r * br;
      col[i * 3 + 1] = c.g * br;
      col[i * 3 + 2] = c.b * br;
      aSize[i] = 0.05 + rng() * rng() * 0.16;
      aSeed[i] = rng();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
    const mat = makeSoftPtMat(SPARK_VERT, { uRadius: { value: radius }, uSpin: { value: spin } });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    group.add(pts);
    fade.push({ mat, base: 0.55, uniform: true });
  }

  // glows
  const halo = ringSprite({ color: colA, size: radius * 2.3, opacity: 0.12 });
  group.add(halo);
  fade.push({ mat: halo.material, base: 0.12 });
  const halo2 = ringSprite({ color: colC, size: radius * 3.4, opacity: 0.045 });
  group.add(halo2);
  fade.push({ mat: halo2.material, base: 0.045 });
  const glowC = glowSprite({ color: colB, size: radius * 1.8, opacity: 0.07 });
  group.add(glowC);
  fade.push({ mat: glowC.material, base: 0.07 });

  // lens flare cross
  const flareTex = flareTexture();
  const flareH = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: flareTex, color: new THREE.Color(colA), transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  flareH.scale.set(radius * 4.2, radius * 0.46, 1);
  group.add(flareH);
  fade.push({ mat: flareH.material, base: 0.14 });
  const flareV = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: flareTex, color: new THREE.Color(colB), transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  flareV.material.rotation = PI / 2;
  flareV.scale.set(radius * 4.0, radius * 0.42, 1);
  group.add(flareV);
  fade.push({ mat: flareV.material, base: 0.12 });

  group.visible = false;

  function setOpen(k, t, fadeK = 1) {
    const kk = clamp(k) * fadeK;
    group.visible = kk > 0.003;
    if (!group.visible) return;
    const sc = 0.3 + 0.7 * easeOutBack(clamp(k));
    group.scale.setScalar(sc);
    vortexMat.uniforms.uTime.value = t;
    vortexMat.uniforms.uOpacity.value = clamp(k, 0, 1) * 0.42 * fadeK;
    for (const f of fade) {
      if (f.uniform) f.mat.uniforms.uOpacity.value = f.base * kk;
      else f.mat.opacity = f.base * kk;
    }
    const fl = 0.82 + 0.18 * Math.sin(t * 3.1);
    flareH.material.opacity = 0.14 * kk * fl;
    flareV.material.opacity = 0.12 * kk * (0.82 + 0.18 * Math.sin(t * 2.3 + 1.0));
    for (const a of arcs) a.rotation.z = a.userData.a0 + t * a.userData.spd;
  }

  return { group, setOpen, vortexMat };
}

// Reveal text block: dark veil + glow + 3D name + 3D tokens + accent bar.
function makeReveal(cfg) {
  const group = new THREE.Group();
  group.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);

  const veil = glowSprite({ color: '#03060f', size: 1, opacity: 0.5, blending: THREE.NormalBlending, depthTest: false });
  veil.scale.set(cfg.veilW || 13, cfg.veilH || 7, 1);
  veil.position.set(0, 0, -0.9);
  veil.renderOrder = 1;
  group.add(veil);

  const glowA = glowSprite({ color: cfg.accent[0], size: 1, opacity: 0.13, depthTest: false });
  glowA.scale.set(cfg.nameMaxW * 1.25, cfg.nameH * 2.4, 1);
  glowA.position.set(0, cfg.nameY, -0.5);
  glowA.renderOrder = 2;
  group.add(glowA);

  const glowB = glowSprite({ color: cfg.accent[1], size: 1, opacity: 0.16, depthTest: false });
  glowB.scale.set(cfg.tokenMaxW * 1.55, cfg.tokenH * 2.0, 1);
  glowB.position.set(0, cfg.tokenY, -0.5);
  glowB.renderOrder = 2;
  group.add(glowB);

  const name = createText3D(cfg.nameText, cfg.nameOpts);
  name.position.set(0, cfg.nameY, 0);
  group.add(name);
  const tokens = createText3D(cfg.tokenText, cfg.tokenOpts);
  tokens.position.set(0, cfg.tokenY, 0.14);
  group.add(tokens);

  const barTex = makeCanvasTexture(512, 16, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(255,190,92,0)');
    g.addColorStop(0.22, 'rgba(255,214,140,0.95)');
    g.addColorStop(0.5, 'rgba(255,255,255,1)');
    g.addColorStop(0.78, 'rgba(120,230,255,0.95)');
    g.addColorStop(1, 'rgba(89,227,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 4, w, 8);
  });
  const barMat = new THREE.MeshBasicMaterial({ map: barTex, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.075), barMat);
  bar.position.set(0, cfg.barY, 0.24);
  bar.renderOrder = 30;
  group.add(bar);

  // faders for the extruded text children
  let fName = [];
  let fTok = [];
  const collect = (obj) => {
    const arr = [];
    obj.traverse((o) => {
      if (o.material && o.material.transparent && typeof o.material.opacity === 'number') arr.push([o.material, o.material.opacity]);
    });
    return arr;
  };
  const recollect = () => {
    fName = collect(name);
    fTok = collect(tokens);
  };
  recollect();

  let fitName = 1;
  let fitTok = 1;
  let fitBar = 1;
  const fitAll = () => {
    fitName = Math.min(1, cfg.nameMaxW / Math.max(0.001, name.userData.width));
    fitTok = Math.min(1, cfg.tokenMaxW / Math.max(0.001, tokens.userData.width));
    fitBar = Math.max(cfg.nameMaxW * 0.5, Math.min(cfg.nameMaxW, name.userData.width * fitName) * 0.86);
    bar.scale.set(fitBar, 1, 1);
  };
  fitAll();

  return {
    group,
    name,
    tokens,
    veil,
    glowA,
    glowB,
    bar,
    barMat,
    recollect,
    fitAll,
    setTexts(nameText, tokenText) {
      name.userData.setText(nameText);
      tokens.userData.setText(tokenText);
      recollect();
      fitAll();
    },
    setFade(f) {
      for (let i = 0; i < fName.length; i++) fName[i][0].opacity = fName[i][1] * f;
      for (let i = 0; i < fTok.length; i++) fTok[i][0].opacity = fTok[i][1] * f;
      veil.material.opacity = 0.5 * f;
      glowA.material.opacity = 0.13 * f;
      glowB.material.opacity = 0.16 * f;
      barMat.opacity = 0.9 * f;
    },
    setScale(s) {
      name.scale.setScalar(fitName * s);
      tokens.scale.setScalar(fitTok * s);
      bar.scale.x = fitBar * s;
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Camera choreography (t, px, py, pz, tx, ty, tz)
// ─────────────────────────────────────────────────────────────────────────────

const CAM_K1 = [
  [0.0, 0.0, 0.0, 15.5, 0.0, 0.0, 0.0],
  [0.5, 0.35, 0.85, 15.85, 0.0, 0.02, 0.0],
  [1.05, 1.25, 2.2, 16.3, 0.0, 0.08, 0.0],
  [1.6, 2.55, 3.9, 16.6, 0.05, 0.12, 0.0],
  [2.3, 5.3, 5.4, 15.6, 0.15, 0.12, 0.0],
  [3.1, 7.9, 5.2, 13.7, 0.3, 0.15, -0.4],
  [3.7, 8.2, 4.2, 12.9, 0.1, 0.5, -2.6],
  [4.2, 6.3, 3.3, 12.6, -0.3, 0.9, -5.5],
  [4.6, 4.7, 2.7, 8.8, 0.1, 1.15, -4.0],
  [5.0, 2.4, 2.2, 3.3, -0.4, 1.2, -7.0],
  [5.4, 0.2, 1.9, -2.2, -1.2, 1.25, -11.0],
  [5.85, -0.95, 1.85, -7.6, -1.5, 1.35, -14.0],
  [6.2, -0.95, 2.0, -11.2, -0.5, 1.5, -20.0],
  [6.6, -0.35, 2.2, -14.8, 0.7, 1.95, -25.0],
  [7.0, 0.8, 2.35, -17.0, 1.2, 2.1, -27.5],
  [7.45, 1.9, 2.45, -18.3, 1.2, 2.15, -27.5],
  [7.9, 2.6, 3.0, -17.0, 1.3, 2.0, -27.5],
  [8.35, 2.9, 3.2, -19.4, 2.2, 1.8, -31.0],
  [8.75, 3.0, 3.2, -20.9, 2.85, 1.6, -33.0],
  [9.2, 3.15, 3.15, -22.8, 3.0, 1.5, -35.5],
  [9.65, 3.2, 3.05, -24.7, 3.0, 1.4, -37.0],
  [10.05, 3.1, 3.05, -28.4, 2.8, 2.1, -44.0],
  [10.45, 2.8, 3.05, -32.0, 1.8, 2.9, -50.5],
  [10.85, 2.3, 3.05, -35.4, 1.45, 3.05, -51.5],
  [11.15, 1.95, 3.0, -37.6, 1.4, 3.05, -51.5],
  [11.4, 1.75, 2.95, -38.6, 1.38, 3.05, -51.5],
];

const CAM_K2 = [
  [11.4, 13.2, 3.55, 15.4, 8.6, 3.0, 7.6],
  [11.8, 10.2, 3.5, 11.8, 5.7, 3.0, 4.2],
  [12.35, 6.7, 3.55, 7.9, 2.2, 3.05, 0.3],
  [12.85, 3.5, 3.6, 4.9, -1.0, 3.1, -2.7],
  [13.35, 0.6, 3.65, 2.6, -3.9, 3.15, -5.0],
  [13.75, -1.2, 4.0, 6.6, -2.6, 3.2, -5.4],
  [14.15, -1.0, 5.0, 12.4, -0.8, 3.1, -4.4],
  [14.6, 0.1, 6.0, 18.6, 0.6, 2.6, -3.6],
  [15.05, 0.5, 5.8, 21.2, 0.55, 2.3, -3.0],
  [15.5, 0.55, 3.8, 17.6, 0.3, 1.0, -1.0],
  [15.85, 0.4, 2.1, 13.6, 0.1, 0.25, 0.0],
  [16.45, 0.15, 1.85, 13.0, 0.05, 0.2, 0.0],
  [17.05, -0.15, 1.65, 12.55, 0.0, 0.16, 0.0],
  [17.65, -0.3, 1.5, 12.3, 0.0, 0.14, 0.0],
  [18.25, -0.2, 1.45, 12.25, 0.0, 0.14, 0.0],
  [18.6, -0.15, 1.2, 9.2, -0.3, -0.1, -1.0],
  [18.95, -0.1, 0.95, 5.6, -0.7, -0.4, -3.0],
  [19.35, -0.05, 1.15, 3.8, -0.5, 0.1, -5.5],
  [19.7, 0.0, 1.45, 3.1, -0.25, 0.55, -6.0],
  [20.06, 0.0, 1.65, 2.9, -0.1, 0.85, -6.0],
];

// Pelican on the astral starboard: sections 1+2 (3.6 → 11.5) and section 3 (11.25 → 15.5)
const RIDER_K1 = [
  [3.6, 8.8, 2.7, 12.6],
  [4.2, 5.2, 2.1, 8.6],
  [4.7, 1.8, 1.55, 2.4],
  [5.2, -0.7, 1.3, -4.4],
  [5.85, -1.5, 1.25, -12.0],
  [6.3, -2.75, 1.3, -17.6],
  [6.8, -1.7, 1.45, -21.5],
  [7.25, -1.25, 1.5, -23.3],
  [7.6, -1.0, 1.5, -23.4],
  [7.9, -0.3, 1.38, -24.5],
  [8.3, 0.8, 1.15, -26.8],
  [8.75, 2.1, 0.95, -28.9],
  [9.65, 3.0, 0.8, -32.0],
  [10.05, 1.45, 0.95, -35.9],
  [10.25, 0.45, 1.05, -37.6],
  [10.45, -0.35, 1.15, -39.3],
  [10.85, -1.15, 1.35, -42.6],
  [11.2, -1.85, 1.45, -45.4],
  [11.5, -2.4, 1.5, -47.2],
];

const RIDER_K2 = [
  [11.25, 8.3, 2.25, 7.6],
  [11.8, 5.4, 2.25, 4.2],
  [12.35, 1.9, 2.3, 0.3],
  [12.85, -1.3, 2.35, -2.7],
  [13.35, -4.2, 2.4, -5.0],
  [13.75, -4.6, 2.95, -5.4],
  [14.0, 0.2, 3.9, -2.8],
  [14.25, 4.2, 4.3, 0.4],
  [14.6, 7.3, 4.7, 2.4],
  [14.9, 8.7, 4.8, 2.2],
  [15.15, 10.0, 5.3, 1.9],
  [15.35, 11.8, 6.5, 1.6],
  [15.55, 13.4, 8.2, 1.6],
];

// ─────────────────────────────────────────────────────────────────────────────
// createGalaxy
// ─────────────────────────────────────────────────────────────────────────────

export function createGalaxy(ctx) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, ASPECT, 0.1, 600);
  scene.add(camera);

  const T = (key, lang) => ctx.fmt.t(key, lang);
  const view0 = ctx.view(ctx.lang || 'zh');
  const tp0 = view0.topProjects || [];
  const proj = (i) => tp0[i] || tp0[tp0.length - 1] || { name: '', tokens: '' };

  let curLang = ctx.lang === 'en' ? 'en' : 'zh';
  let lastBandShown = 0;

  // ── Band blending tables ──────────────────────────────────────────────────
  const bandEntries = [];
  function addBandMat(mat, ops, colors, kind = 'points') {
    bandEntries.push({ mat, ops, cols: colors.map((c) => new THREE.Color(c)), kind, dimOpen: 0, proxD: 0, gal: 0 });
    return mat;
  }
  function setProx(mat, d, gal) {
    for (let i = bandEntries.length - 1; i >= 0; i--) {
      if (bandEntries[i].mat === mat) {
        bandEntries[i].proxD = d;
        bandEntries[i].gal = gal;
        return;
      }
    }
  }
  // Opening handoff: fade disk sub-populations down toward the blackhole MC1 look.
  function setOpenDim(mat, d) {
    for (let i = bandEntries.length - 1; i >= 0; i--) {
      if (bandEntries[i].mat === mat) {
        bandEntries[i].dimOpen = d;
        return;
      }
    }
  }
  const _tint = new THREE.Color();
  function applyBandEntry(e, w, gain, openT = 1, kH = 1, kC = 1) {
    let op = 0;
    let r = 0;
    let g = 0;
    let b = 0;
    for (let k = 0; k < 5; k++) {
      const wk = w[k];
      if (wk > 0) {
        op += wk * e.ops[k];
        r += wk * e.cols[k].r;
        g += wk * e.cols[k].g;
        b += wk * e.cols[k].b;
      }
    }
    _tint.setRGB(r, g, b);
    let dim = e.dimOpen > 0 ? lerp(1 - e.dimOpen, 1, openT) : 1;
    if (e.proxD > 0) dim *= lerp(1 - e.proxD, 1, e.gal === 1 ? kH : e.gal === 2 ? kC : Math.min(kH, kC));
    const g2 = gain * dim;
    if (e.kind === 'points') {
      e.mat.uniforms.uOpacity.value = op * g2;
      e.mat.uniforms.uTint.value.copy(_tint);
    } else {
      e.mat.opacity = op * g2;
      e.mat.color.copy(_tint);
    }
  }
  const BT = (ops, cols) => ({ ops, cols });

  // ── Backdrop / stars ──────────────────────────────────────────────────────
  const backdrop = createBackdrop({ top: '#0a1026', bottom: '#02040a', accent: '#7a5a9a', accentStrength: 0.14, radius: 220 });
  scene.add(backdrop);
  const bdU = backdrop.material.uniforms;

  const BD_BANDS = [
    { top: '#0a1026', bottom: '#02040a', accent: '#7a5a9a', str: 0.14 },
    { top: '#0a0c26', bottom: '#03030c', accent: '#6a4fd8', str: 0.16 },
    { top: '#120a12', bottom: '#050307', accent: '#c05a2a', str: 0.11 },
    { top: '#04101c', bottom: '#02070c', accent: '#1f9fc0', str: 0.13 },
    { top: '#050818', bottom: '#02030a', accent: '#3a4ae0', str: 0.09 },
  ].map((b) => ({ top: new THREE.Color(b.top), bottom: new THREE.Color(b.bottom), accent: new THREE.Color(b.accent), str: b.str }));
  const BD_FIN = { top: new THREE.Color('#03071a'), bottom: new THREE.Color('#0a1c40'), accent: new THREE.Color('#2cf2c9'), str: 0.2 };
  const BD_OPEN = { top: new THREE.Color('#130b0f'), bottom: new THREE.Color('#050305'), accent: new THREE.Color('#a8542a'), str: 0.2 };
  const _bdA = new THREE.Color();
  const _bdB = new THREE.Color();
  const _bdC = new THREE.Color();

  const starsFar = createStarfield({ count: 2600, radius: 170, innerRadius: 70, seed: 77, size: 1.7, opacity: 0.85, color: '#dfe9ff', accent: '#ffd9a0', accentChance: 0.2, twinkle: 0.45 });
  scene.add(starsFar);
  const starsMid = createStarfield({ count: 700, radius: 62, innerRadius: 26, seed: 78, size: 1.05, opacity: 0.42, color: '#cfe0ff', accent: '#ffcf8a', accentChance: 0.25, twinkle: 0.5, depth: 30 });
  scene.add(starsMid);

  // ── Galaxy pair root ──────────────────────────────────────────────────────
  const galaxyRoot = new THREE.Group();
  scene.add(galaxyRoot);

  const hazeDefs = [
    { pos: [-1.9, -0.2, -1.6], w: 15, ops: [0.19, 0.06, 0.085, 0.04, 0.05], cols: ['#ff8f3e', '#7a5cff', '#ff8a5a', '#3fb8d8', '#5a6cff'] },
    { pos: [2.4, 1.2, -1.9], w: 11, ops: [0.1, 0.08, 0.055, 0.05, 0.05], cols: ['#ff8a4a', '#7a5cff', '#d06a6a', '#3fb8d8', '#6a5cff'] },
    { pos: [-5.2, 4.2, -3.2], w: 13, ops: [0.09, 0.09, 0.045, 0.06, 0.06], cols: ['#8a5a8a', '#5a48d8', '#7a4a8a', '#1f8fb0', '#4a5cff'] },
    { pos: [5.6, -3.6, -2.6], w: 10, ops: [0.06, 0.055, 0.06, 0.04, 0.04], cols: ['#a8508a', '#6a48c8', '#c8607a', '#2f8fb0', '#5a4cf0'] },
  ];
  for (const h of hazeDefs) {
    const sp = glowSprite({ color: '#ff9a4a', size: h.w, opacity: 0.12 });
    sp.position.set(h.pos[0], h.pos[1], h.pos[2]);
    galaxyRoot.add(sp);
    addBandMat(sp.material, h.ops, h.cols, 'basic');
  }

  function makeGalaxy(cfg) {
    const { cx, cy, R, rMin, spin, wind, tilt, seed, armsCol, bulgeCol, dustCol, haloCol, xgasCol, knotCol, coreCol, coreCol2, coreR, glowCol, jetColA, jetColB, counts, omega, gi } = cfg;
    const root = new THREE.Group();
    root.position.set(cx, cy, 0);
    galaxyRoot.add(root);

    const disk = new THREE.Group();
    disk.rotation.set(tilt[0], tilt[1], tilt[2]);
    root.add(disk);

    const timeMats = [];
    const mk = (geo, opt) => {
      const mat = makeGalaxyMat({ omega, diff: 0.3, spin, ...opt });
      timeMats.push(mat);
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      disk.add(pts);
      return mat;
    };

    // arms (young stars)
    const armsMat = mk(buildGalaxyGeo({ seed: seed + 1, count: counts.arms, R, rMin, wind, kind: 'arms', thick: 0.055, ...armsCol }), { size: 1.0 });
    addBandMat(armsMat, [0.95, 1.05, 0.14, 0.05, 0.07], ['#ffffff', '#e2d2ff', '#ffc9a0', '#8fe6ff', '#9fb2ff']);
    setOpenDim(armsMat, 0.92);
    setProx(armsMat, 0.55, gi);
    // bulge (old stars)
    const bulgeMat = mk(buildGalaxyGeo({ seed: seed + 2, count: counts.bulge, R, kind: 'bulge', ...bulgeCol }), { size: 1.0, omega: omega * 1.05 });
    addBandMat(bulgeMat, [0.85, 0.14, 0.3, 0.03, 0.1], ['#ffffff', '#c9b0ff', '#ffb27a', '#ffd0a0', '#b8c8ff']);
    setOpenDim(bulgeMat, 0.82);
    setProx(bulgeMat, 0.6, gi);
    // dust lanes (IR)
    const dustMat = mk(buildGalaxyGeo({ seed: seed + 3, count: counts.dust, R, rMin, wind, kind: 'dust', ...dustCol }), { size: 1.0, omega: omega * 0.95 });
    addBandMat(dustMat, [0.04, 0.05, 0.5, 0.06, 0.08], ['#ff9a4a', '#ff9a4a', '#ffd8b4', '#59e3ff', '#b48bff']);
    setOpenDim(dustMat, 0.93);
    setProx(dustMat, 0.62, gi);
    // radio synchrotron halo
    const haloMat = mk(buildGalaxyGeo({ seed: seed + 4, count: counts.halo, R, kind: 'halo', ...haloCol }), { size: 1.0, omega: omega * 0.45, clampPx: 40 });
    addBandMat(haloMat, [0.0, 0.0, 0.0, 0.36, 0.0], ['#ffffff', '#ffffff', '#ffffff', '#ffffff', '#ffffff']);
    // hot X-ray gas
    const xgasMat = mk(buildGalaxyGeo({ seed: seed + 5, count: counts.xgas, R, kind: 'xgas', ...xgasCol }), { size: 1.0, omega: omega * 0.6, clampPx: 140 });
    addBandMat(xgasMat, [0.0, 0.05, 0.06, 0.04, 0.4], ['#bfe4ff', '#c9b8ff', '#ffb27a', '#8fe6ff', '#a8b6ff']);
    setOpenDim(xgasMat, 0.9);
    setProx(xgasMat, 0.5, gi);
    // UV hot knots
    const knotMat = mk(buildGalaxyGeo({ seed: seed + 6, count: counts.knots, R, rMin, wind, kind: 'knots', ...knotCol }), { size: 1.0 });
    addBandMat(knotMat, [0.0, 0.72, 0.05, 0.0, 0.0], ['#ffffff', '#ffffff', '#ffb27a', '#8fe6ff', '#c9d4ff']);
    setOpenDim(knotMat, 0.9);
    setProx(knotMat, 0.5, gi);
    // X-ray compact binaries
    const binMat = mk(buildGalaxyGeo({ seed: seed + 7, count: counts.binaries, R, rMin, wind, kind: 'binaries', inner: '#eaf4ff', mid: '#c9d6ff', outer: '#dfe9ff', size: [0.11, 0.2], bigChance: 0.3, big: [0.22, 0.3] }), { size: 1.0, pulse: 1.0, omega: omega * 0.9 });
    addBandMat(binMat, [0.0, 0.15, 0.08, 0.05, 0.85], ['#ffffff', '#d9ccff', '#ffb27a', '#8fe6ff', '#eaf4ff']);
    setOpenDim(binMat, 0.88);
    setProx(binMat, 0.5, gi);

    // core disc
    const coreMat = new THREE.ShaderMaterial({
      uniforms: {
        uCore: { value: new THREE.Color(coreCol) },
        uCore2: { value: new THREE.Color(coreCol2) },
        uTint: { value: new THREE.Color(1, 1, 1) },
        uOpacity: { value: 1 },
        uTime: { value: 0 },
      },
      vertexShader: CORE_VERT,
      fragmentShader: CORE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const core = new THREE.Mesh(new THREE.PlaneGeometry(coreR * 2, coreR * 2), coreMat);
    core.position.z = 0.06;
    core.renderOrder = 2;
    root.add(core);
    addBandMat(coreMat, [1.0, 0.36, 0.36, 0.09, 0.36], ['#ffffff', '#cdbcff', '#ff9e72', '#9fe8ff', '#a9bcff']);
    setProx(coreMat, 0.72, gi);
    timeMats.push(coreMat);

    // core glows
    const g1 = glowSprite({ color: glowCol, size: cfg.glowSizes[0], opacity: 0.8 });
    g1.position.z = 0.1;
    root.add(g1);
    addBandMat(g1.material, [0.6, 0.28, 0.3, 0.07, 0.28], [glowCol, '#cdb8ff', '#ff9a6a', '#7fe6ff', '#9fb2ff'], 'basic');
    setProx(g1.material, 0.82, gi);
    const g2 = glowSprite({ color: glowCol, size: cfg.glowSizes[1], opacity: 0.34 });
    g2.position.z = -0.1;
    root.add(g2);
    addBandMat(g2.material, [0.22, 0.12, 0.16, 0.035, 0.15], [glowCol, '#cdb8ff', '#ff9a6a', '#7fe6ff', '#9fb2ff'], 'basic');
    setOpenDim(g2.material, 0.3);
    setProx(g2.material, 0.84, gi);
    const g3 = glowSprite({ color: glowCol, size: cfg.glowSizes[2], opacity: 0.13 });
    g3.position.z = -0.2;
    root.add(g3);
    addBandMat(g3.material, [0.085, 0.07, 0.08, 0.04, 0.085], [glowCol, '#9a8cff', '#ff8a5a', '#4fc8e8', '#6a7cff'], 'basic');
    setOpenDim(g3.material, 0.15);

    // core flare cross
    const ft = flareTexture();
    for (const [rot, sx, sy, col] of [[0, 6.2, 0.42, glowCol], [PI / 2, 5.4, 0.36, glowCol]]) {
      const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: ft, color: new THREE.Color(col), transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false }));
      fl.material.rotation = rot;
      fl.scale.set(sx, sy, 1);
      fl.position.z = 0.2;
      root.add(fl);
      addBandMat(fl.material, [0.22, 0.16, 0.12, 0.045, 0.14], [glowCol, '#d9c8ff', '#ffb07a', '#8fe6ff', '#a9bcff'], 'basic');
      setOpenDim(fl.material, 0.25);
      setProx(fl.material, 0.78, gi);
    }

    // radio contour rings
    const contourMats = [];
    for (let i = 0; i < 5; i++) {
      const rr = R * (0.42 + i * 0.26);
      const pts = [];
      const n = 96;
      for (let j = 0; j < n; j++) {
        const a = (j / n) * TAU;
        pts.push(new THREE.Vector3(Math.cos(a) * rr, Math.sin(a) * rr * 0.62, 0));
      }
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      const m = new THREE.LineBasicMaterial({ color: new THREE.Color(i % 2 === 0 ? '#59e3ff' : '#ff9a4a'), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const loop = new THREE.LineLoop(g, m);
      loop.position.z = 0.02;
      disk.add(loop);
      contourMats.push({ mat: m, base: 0.5 - i * 0.05 });
      const contourCol = i % 2 === 0 ? '#59e3ff' : '#ff9a4a';
      addBandMat(m, [0.17 - i * 0.025, 0, 0, 0.5 - i * 0.05, 0], [contourCol, contourCol, contourCol, contourCol, contourCol], 'basic');
    }

    // jets (both directions along the disk normal)
    const jetMats = [];
    for (const dir of [1, -1]) {
      const jm = makeJetMat(dir, cfg.jetLen, jetColA, jetColB);
      timeMats.push(jm);
      const jp = new THREE.Points(buildJetGeo(seed + 20 + (dir > 0 ? 0 : 1), 150, [0.05, 0.13]), jm);
      jp.frustumCulled = false;
      disk.add(jp);
      addBandMat(jm, [0.55, 0.5, 0.2, 0.5, 0.3], ['#ffffff', '#e2d2ff', '#ffb27a', cfg.jetRadioTint, '#a9bcff']);
      setOpenDim(jm, 0.5);
      setProx(jm, 0.45, gi);
      jetMats.push(jm);
    }
    const jetGlows = [];
    for (const dir of [1, -1]) {
      const sp = glowSprite({ color: jetColA, size: 1.5, opacity: 0.3 });
      sp.position.set(0, 0, dir * cfg.jetLen * 0.86);
      disk.add(sp);
      addBandMat(sp.material, [0.26, 0.22, 0.12, 0.2, 0.16], [jetColA, '#d9c8ff', '#ff9a7a', cfg.jetRadioTint, '#9fb4ff'], 'basic');
      setOpenDim(sp.material, 0.45);
      setProx(sp.material, 0.45, gi);
      jetGlows.push(sp);
    }

    // radio lobes (visible only in the radio band)
    const lobeDefs = gi === 1
      ? [[0, 0, -0.4, 8.5, 0.1, '#59e3ff'], [0.6, -0.2, -0.3, 5.2, 0.085, '#ff9a4a'], [-0.4, 0.3, -0.5, 3.4, 0.075, '#9fe8ff']]
      : [[0, 0, -0.4, 5.6, 0.1, '#ff9a4a'], [-0.3, 0.2, -0.3, 4.0, 0.085, '#59e3ff'], [0.3, -0.1, -0.5, 2.4, 0.075, '#ffb27a']];
    for (const [lx, ly, lz, ls, lop, lcol] of lobeDefs) {
      const sp = glowSprite({ color: lcol, size: ls, opacity: lop });
      sp.position.set(lx, ly, lz);
      root.add(sp);
      addBandMat(sp.material, [0, 0, 0, lop, 0], [lcol, lcol, lcol, lcol, lcol], 'basic');
    }

    return { root, disk, timeMats, coreMat };
  }

  const host = makeGalaxy({
    gi: 1,
    cx: HOST.x,
    cy: HOST.y,
    R: 2.35,
    rMin: 0.28,
    spin: 1,
    wind: 2.35,
    tilt: [-0.34, 0.22, 0.25],
    seed: 1000,
    omega: 0.5,
    armsCol: { inner: '#ffe6bd', mid: '#7fa8ff', outer: '#4a74ff', knot: '#ff8fbc', knotChance: 0.08, size: [0.045, 0.1], bigChance: 0.04, big: [0.13, 0.22] },
    bulgeCol: { inner: '#ffe2a4', mid: '#ffc468', outer: '#ff9f4a', size: [0.04, 0.085], bigChance: 0.05, big: [0.13, 0.22] },
    dustCol: { inner: '#ff9a4a', mid: '#ff7a5a', outer: '#ff6f8e', size: [0.1, 0.22], bigChance: 0.16, big: [0.3, 0.52] },
    haloCol: { inner: '#59e3ff', mid: '#5fc8f0', outer: '#ff9a4a', size: [0.08, 0.19], bigChance: 0.2, big: [0.2, 0.34] },
    xgasCol: { inner: '#cfe6ff', mid: '#6f8cff', outer: '#a06bff', size: [0.055, 0.13], bigChance: 0.15, big: [0.16, 0.3] },
    knotCol: { inner: '#f2eaff', mid: '#e4d8ff', outer: '#d2c2ff', size: [0.09, 0.18], bigChance: 0.22, big: [0.2, 0.3] },
    counts: { arms: 6600, bulge: 1500, dust: 1500, halo: 900, xgas: 1700, knots: 280, binaries: 30 },
    coreCol: '#fff1cf',
    coreCol2: '#ffc56a',
    coreR: 1.0,
    glowCol: '#ffd27a',
    glowSizes: [1.4, 2.5, 5.2],
    jetColA: '#ffe2a8',
    jetColB: '#8fe6ff',
    jetRadioTint: '#59e3ff',
    jetLen: 2.6,
  });

  const comp = makeGalaxy({
    gi: 2,
    cx: COMP.x,
    cy: COMP.y,
    R: 1.52,
    rMin: 0.2,
    spin: -1,
    wind: -2.35,
    tilt: [0.3, -0.28, -0.6],
    seed: 2000,
    omega: 0.58,
    armsCol: { inner: '#d8f8ff', mid: '#58d6ff', outer: '#7c6cff', knot: '#c08cff', knotChance: 0.1, size: [0.04, 0.085], bigChance: 0.04, big: [0.11, 0.19] },
    bulgeCol: { inner: '#dcf8ff', mid: '#7fdcff', outer: '#5fc8ff', size: [0.035, 0.07], bigChance: 0.05, big: [0.1, 0.17] },
    dustCol: { inner: '#ff7aa8', mid: '#d07ae0', outer: '#b48bff', size: [0.08, 0.18], bigChance: 0.16, big: [0.24, 0.4] },
    haloCol: { inner: '#59e3ff', mid: '#6fd0f0', outer: '#ff9a4a', size: [0.07, 0.17], bigChance: 0.2, big: [0.18, 0.3] },
    xgasCol: { inner: '#d6e8ff', mid: '#6f8cff', outer: '#b07bff', size: [0.045, 0.11], bigChance: 0.15, big: [0.14, 0.26] },
    knotCol: { inner: '#f0e8ff', mid: '#e2d8ff', outer: '#d0c0ff', size: [0.075, 0.15], bigChance: 0.22, big: [0.16, 0.24] },
    counts: { arms: 4000, bulge: 900, dust: 900, halo: 600, xgas: 1100, knots: 180, binaries: 22 },
    coreCol: '#f0fdff',
    coreCol2: '#6fd8ff',
    coreR: 0.7,
    glowCol: '#8fe4ff',
    glowSizes: [1.0, 1.8, 3.8],
    jetColA: '#c8f4ff',
    jetColB: '#b48bff',
    jetRadioTint: '#ff9a4a',
    jetLen: 1.9,
  });

  // ── Lemniscate bridge ribbon (MC1 match) ──────────────────────────────────
  const bridgeMat = (() => {
    const { mx, my, a, b, phi } = BRIDGE;
    const SEG = 240;
    const positions = new Float32Array((SEG + 1) * 2 * 3);
    const uvs = new Float32Array((SEG + 1) * 2 * 2);
    const aSide = new Float32Array((SEG + 1) * 2);
    const aFlow = new Float32Array((SEG + 1) * 2);
    const indices = [];
    const cph = Math.cos(phi);
    const sph = Math.sin(phi);
    for (let i = 0; i <= SEG; i++) {
      const u = i / SEG;
      const th = u * TAU;
      const lx = a * Math.cos(th);
      const ly = b * Math.sin(th * 2);
      const tx = -a * Math.sin(th);
      const ty = 2 * b * Math.cos(th * 2);
      const tl = Math.hypot(tx, ty) || 1;
      const nx = -ty / tl;
      const ny = tx / tl;
      const halfW = 0.045 + 0.05 * Math.abs(Math.cos(th));
      const side = clamp((lx / a + 1) * 0.5, 0, 1);
      for (let k = 0; k < 2; k++) {
        const sg = k === 0 ? -1 : 1;
        const px = lx + nx * halfW * sg;
        const py = ly + ny * halfW * sg;
        const idx = i * 2 + k;
        positions[idx * 3] = mx + px * cph - py * sph;
        positions[idx * 3 + 1] = my + px * sph + py * cph;
        positions[idx * 3 + 2] = 0.02;
        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = k;
        aSide[idx] = side;
        aFlow[idx] = u;
      }
      if (i < SEG) {
        const i0 = i * 2;
        indices.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('aSide', new THREE.BufferAttribute(aSide, 1));
    geo.setAttribute('aFlow', new THREE.BufferAttribute(aFlow, 1));
    geo.setIndex(indices);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 1 },
        uTint: { value: new THREE.Color(1, 1, 1) },
        uHost: { value: new THREE.Color('#ffcf7a') },
        uComp: { value: new THREE.Color('#8fe9ff') },
        uMid: { value: new THREE.Color('#c9a8ff') },
      },
      vertexShader: BRIDGE_VERT,
      fragmentShader: BRIDGE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 4;
    mesh.frustumCulled = false;
    galaxyRoot.add(mesh);
    return mat;
  })();
  addBandMat(bridgeMat, [0.95, 0.72, 0.5, 0.2, 0.32], ['#ffffff', '#e2d4ff', '#ffb890', '#8fe6ff', '#a9b8ff']);
  setProx(bridgeMat, 0.6, 0);

  // streaming particles along the lemniscate
  const lemnMat = makeSoftPtMat(LEMN_VERT, {
    uA: { value: BRIDGE.a },
    uB: { value: BRIDGE.b },
    uMid: { value: new THREE.Vector2(BRIDGE.mx, BRIDGE.my) },
    uCos: { value: Math.cos(BRIDGE.phi) },
    uSin: { value: Math.sin(BRIDGE.phi) },
  });
  {
    const pts = new THREE.Points(buildLemniscateGeo(3100, 900), lemnMat);
    pts.frustumCulled = false;
    galaxyRoot.add(pts);
  }
  addBandMat(lemnMat, [0.8, 0.66, 0.42, 0.18, 0.28], ['#ffffff', '#e2d4ff', '#ffb890', '#8fe6ff', '#a9b8ff']);
  setProx(lemnMat, 0.6, 0);

  // S-shaped tidal streams (fade in after MC1)
  const sStreamMats = [];
  const sStreamDefs = [
    { p: [[-1.15, 0.15, 0.1], [0.1, 2.75, 0.5], [0.35, 2.2, 0.4], [1.45, 1.0, 0.05]], cA: '#ffd27a', cB: '#8fe9ff', seed: 3201, n: 900, flow: 0.075, spread: 0.36 },
    { p: [[1.15, 0.28, 0.1], [-0.1, -2.35, -0.5], [-0.3, -1.8, -0.4], [-1.45, -0.55, 0.05]], cA: '#a8ecff', cB: '#ffcf8a', seed: 3202, n: 900, flow: 0.075, spread: 0.34 },
  ];
  for (const sd of sStreamDefs) {
    const mat = makeSoftPtMat(STREAM_VERT, {
      uP0: { value: new THREE.Vector3(...sd.p[0]) },
      uP1: { value: new THREE.Vector3(...sd.p[1]) },
      uP2: { value: new THREE.Vector3(...sd.p[2]) },
      uP3: { value: new THREE.Vector3(...sd.p[3]) },
      uFlow: { value: sd.flow },
      uSpread: { value: sd.spread },
    });
    const pts = new THREE.Points(buildStreamGeo(sd.seed, sd.n, sd.cA, sd.cB, [0.035, 0.1]), mat);
    pts.frustumCulled = false;
    galaxyRoot.add(pts);
    sStreamMats.push(mat);
    addBandMat(mat, [0.62, 0.62, 0.4, 0.16, 0.24], ['#ffffff', '#e2d4ff', '#ffb890', '#8fe6ff', '#a9b8ff']);
    setProx(mat, 0.5, 0);
  }

  // outer tidal tails
  const tailMats = [];
  const tailDefs = [
    { p: [[HOST.x, HOST.y, 0], [-4.2, -3.0, -0.3], [-8.0, -3.4, 0.3], [-11.6, -0.9, 0.0]], cA: '#ffc47a', cB: '#6f8cff', seed: 3301, n: 1400, flow: 0.05, spread: 0.8 },
    { p: [[COMP.x, COMP.y, 0], [4.4, 3.4, 0.3], [8.2, 3.8, -0.3], [11.8, 1.6, 0.0]], cA: '#7fe0ff', cB: '#9a7cff', seed: 3302, n: 1200, flow: 0.05, spread: 0.72 },
  ];
  for (const td of tailDefs) {
    const mat = makeSoftPtMat(STREAM_VERT, {
      uP0: { value: new THREE.Vector3(...td.p[0]) },
      uP1: { value: new THREE.Vector3(...td.p[1]) },
      uP2: { value: new THREE.Vector3(...td.p[2]) },
      uP3: { value: new THREE.Vector3(...td.p[3]) },
      uFlow: { value: td.flow },
      uSpread: { value: td.spread },
    });
    const pts = new THREE.Points(buildStreamGeo(td.seed, td.n, td.cA, td.cB, [0.03, 0.09]), mat);
    pts.frustumCulled = false;
    galaxyRoot.add(pts);
    tailMats.push(mat);
    addBandMat(mat, [0.55, 0.46, 0.42, 0.24, 0.28], ['#ffffff', '#dccbff', '#ffb890', '#8fe6ff', '#a9b8ff']);
    setProx(mat, 0.5, 0);
  }

  // ── Portals ───────────────────────────────────────────────────────────────
  const portal1 = makePortal({ radius: PORTAL1.r, seed: 4101, colA: '#ffd27a', colB: '#59e3ff', colC: '#fff0c8', spin: 1 });
  portal1.group.position.set(PORTAL1.x, PORTAL1.y, PORTAL1.z);
  scene.add(portal1.group);

  const portal2 = makePortal({ radius: PORTAL2.r, seed: 4202, colA: '#b48bff', colB: '#ff7aa8', colC: '#8fe9ff', spin: -1 });
  portal2.group.position.set(PORTAL2.x, PORTAL2.y, PORTAL2.z);
  scene.add(portal2.group);

  const portal3 = makePortal({ radius: PORTAL3.r, seed: 4303, colA: '#59e3ff', colB: '#ffd27a', colC: '#c9f6ff', spin: 1 });
  portal3.group.position.set(PORTAL3.x, PORTAL3.y, PORTAL3.z);
  scene.add(portal3.group);

  // ── Nebula tunnel (portal 2 → nebula chamber) ─────────────────────────────
  const tunnel = new THREE.Group();
  scene.add(tunnel);
  const tunnelFade = [];
  {
    const rng = mulberry32(5101);
    const nBig = 130;
    const nMid = 520;
    const nSpark = 2500;
    const n = nBig + nMid + nSpark;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const aSize = new Float32Array(n);
    const aSeed = new Float32Array(n);
    const aR = new Float32Array(n);
    const palette = [
      ['#6a4fd8', 0.26],
      ['#e8558a', 0.2],
      ['#3fc8f0', 0.2],
      ['#2cf2c9', 0.11],
      ['#ffb060', 0.09],
      ['#3a48c8', 0.14],
    ];
    const c = new THREE.Color();
    const pickCol = () => {
      let k = rng();
      for (const [hex, w] of palette) {
        if (k < w) return hex;
        k -= w;
      }
      return palette[0][0];
    };
    for (let i = 0; i < n; i++) {
      let z, r, size, br;
      if (i < nBig) {
        z = -29.6 - rng() * 31;
        r = 2.9 + rng() * 4.6 + (z < -47 ? rng() * 2.5 : 0);
        size = 2.1 + rng() * 2.6;
        br = 0.055 + rng() * 0.06;
      } else if (i < nBig + nMid) {
        z = -29.6 - rng() * 31;
        r = 2.3 + rng() * 5.4 + (z < -47 ? rng() * 2.2 : 0);
        size = 0.75 + rng() * 1.3;
        br = 0.12 + rng() * 0.14;
      } else {
        z = -29.4 - rng() * 31.5;
        r = 1.5 + Math.pow(rng(), 0.8) * 6.4 + (z < -47 ? rng() * 2.4 : 0);
        size = 0.05 + rng() * rng() * 0.22;
        br = 0.45 + rng() * 0.5;
      }
      pos[i * 3] = rng() * TAU;
      pos[i * 3 + 1] = r;
      pos[i * 3 + 2] = z;
      c.set(pickCol());
      col[i * 3] = c.r * br;
      col[i * 3 + 1] = c.g * br;
      col[i * 3 + 2] = c.b * br;
      aSize[i] = size;
      aSeed[i] = rng();
      aR[i] = r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
    geo.setAttribute('aR', new THREE.BufferAttribute(aR, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uScale: { value: PT_SCALE }, uOpacity: { value: 1 }, uSwirl: { value: 0.22 } },
      vertexShader: TUNNEL_VERT,
      fragmentShader: TUNNEL_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const clouds = new THREE.Points(geo, mat);
    clouds.frustumCulled = false;
    tunnel.add(clouds);
    tunnelFade.push({ mat, base: 1.0, uniform: true });

    // speed streaks
    {
      const nl = 220;
      const lp = new Float32Array(nl * 2 * 3);
      const lc = new Float32Array(nl * 2 * 3);
      const ax = [0, 0];
      const ax2 = [0, 0];
      const cols = ['#9ff4ff', '#d9c8ff', '#ff9ec4', '#ffe2a8'];
      for (let i = 0; i < nl; i++) {
        const z0 = -30.5 - rng() * 27;
        const ang = rng() * TAU;
        const rad = 1.9 + rng() * 4.6;
        const len = 1.4 + rng() * 3.4;
        tunnelAxis(z0, ax);
        tunnelAxis(z0 - len, ax2);
        const ox = Math.cos(ang) * rad;
        const oy = Math.sin(ang) * rad;
        lp[i * 6] = ax[0] + ox;
        lp[i * 6 + 1] = ax[1] + oy;
        lp[i * 6 + 2] = z0;
        lp[i * 6 + 3] = ax2[0] + ox;
        lp[i * 6 + 4] = ax2[1] + oy;
        lp[i * 6 + 5] = z0 - len;
        c.set(cols[i % cols.length]);
        const br = 0.35 + rng() * 0.5;
        for (let k = 0; k < 2; k++) {
          lc[i * 6 + k * 3] = c.r * br;
          lc[i * 6 + k * 3 + 1] = c.g * br;
          lc[i * 6 + k * 3 + 2] = c.b * br;
        }
      }
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.BufferAttribute(lp, 3));
      lg.setAttribute('color', new THREE.BufferAttribute(lc, 3));
      const lm = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
      const lines = new THREE.LineSegments(lg, lm);
      lines.frustumCulled = false;
      tunnel.add(lines);
      tunnelFade.push({ mat: lm, base: 0.5 });
    }

    // haze glows along the tunnel + light at the end
    const hazeDefs = [
      [-4.6, 1.5, -35, 12, '#6a4fd8', 0.15],
      [6.4, 2.2, -37, 11, '#e8558a', 0.13],
      [3.2, 6.2, -40, 12, '#3fc8f0', 0.12],
      [-2.4, 0.2, -44, 13, '#2cf2c9', 0.1],
      [6.0, 4.4, -46, 14, '#6a4fd8', 0.14],
      [-4.4, 3.2, -50, 15, '#e8558a', 0.11],
      [5.2, 0.2, -53, 14, '#3fc8f0', 0.1],
      [-5.0, 4.2, -56, 16, '#6a4fd8', 0.12],
    ];
    for (const [x, y, z, s, colr, op] of hazeDefs) {
      const sp = glowSprite({ color: colr, size: s, opacity: op });
      sp.position.set(x, y, z);
      tunnel.add(sp);
      tunnelFade.push({ mat: sp.material, base: op });
    }
    const endGlow = glowSprite({ color: '#bcd8ff', size: 24, opacity: 0.3 });
    endGlow.position.set(0.5, 1.8, -62);
    tunnel.add(endGlow);
    tunnelFade.push({ mat: endGlow.material, base: 0.3 });

    // god rays at the end of the tunnel
    const rayTex = makeCanvasTexture(512, 512, (c2, w, h) => {
      c2.clearRect(0, 0, w, h);
      const r2 = mulberry32(6101);
      c2.globalCompositeOperation = 'lighter';
      c2.translate(w / 2, h / 2);
      for (let i = 0; i < 46; i++) {
        const a = r2() * TAU;
        const len = 90 + r2() * 160;
        const wid = 0.012 + r2() * 0.04;
        const g = c2.createRadialGradient(0, 0, 6, 0, 0, len);
        const alpha = 0.1 + r2() * 0.22;
        g.addColorStop(0, `rgba(230,240,255,${alpha})`);
        g.addColorStop(0.55, `rgba(170,190,255,${alpha * 0.45})`);
        g.addColorStop(1, 'rgba(120,140,255,0)');
        c2.fillStyle = g;
        c2.beginPath();
        c2.moveTo(0, 0);
        c2.lineTo(Math.cos(a - wid) * len, Math.sin(a - wid) * len);
        c2.lineTo(Math.cos(a + wid) * len, Math.sin(a + wid) * len);
        c2.closePath();
        c2.fill();
      }
    });
    const rayMat = new THREE.MeshBasicMaterial({ map: rayTex, color: new THREE.Color('#cfe0ff'), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const rays = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), rayMat);
    rays.position.set(0.5, 2.0, -62.5);
    tunnel.add(rays);
    tunnel.userData.rays = rays;
    tunnelFade.push({ mat: rayMat, base: 0.6 });
  }

  // ── Pelican riders ────────────────────────────────────────────────────────
  const rider = createPelicanRider({ pose: 'astral-starboard' });
  rider.scale.setScalar(RIDER_SCALE);
  rider.rotation.order = 'YXZ';
  scene.add(rider);

  // light trail sprites (positions sampled from the rider curve at t - k*dt)
  const trail = [];
  for (let i = 0; i < 14; i++) {
    const sp = glowSprite({ color: i < 5 ? '#9ff4ff' : '#ffd98f', size: 1, opacity: 0.2 });
    scene.add(sp);
    trail.push(sp);
  }

  // finale rider (camera-aligned rig, leads the dive into the wave)
  const finRiderRig = new THREE.Group();
  scene.add(finRiderRig);
  const riderFin = createPelicanRider({ pose: 'astral-starboard' });
  riderFin.scale.setScalar(0.5);
  riderFin.rotation.order = 'YXZ';
  finRiderRig.add(riderFin);

  // ── Reveal typography ─────────────────────────────────────────────────────
  const nameStyleGold = { depth: 0.36, layers: 10, fontSize: 180, weight: 800, letterSpacing: 2, gradient: ['#fff6e0', '#ffc76a'], stroke: '#ffe6b0', strokeWidth: 0.05, sideColor: '#6a3f12', sideBright: '#d99b45', glowColor: '#ffbe5c', glowOpacity: 0.2 };
  const nameStyleViolet = { depth: 0.36, layers: 10, fontSize: 180, weight: 800, letterSpacing: 2, gradient: ['#f6f0ff', '#b9a2ff'], stroke: '#e2d6ff', strokeWidth: 0.05, sideColor: '#2e1e6b', sideBright: '#7a63d6', glowColor: '#b48bff', glowOpacity: 0.22 };
  const tokStyleCyan = { depth: 0.52, layers: 12, fontSize: 180, weight: 800, letterSpacing: 2, gradient: ['#f0fdff', '#5fd8ff'], stroke: '#b8f2ff', strokeWidth: 0.045, sideColor: '#0d4a66', sideBright: '#2aa6cf', glowColor: '#59e3ff', glowOpacity: 0.24 };
  const tokStyleGold = { depth: 0.52, layers: 12, fontSize: 180, weight: 800, letterSpacing: 2, gradient: ['#fff3da', '#ffc160'], stroke: '#ffe5ae', strokeWidth: 0.045, sideColor: '#6b4315', sideBright: '#d19a48', glowColor: '#ffbe5c', glowOpacity: 0.26 };

  const reveal1 = makeReveal({
    pos: [1.2, 2.35, -27.5],
    nameText: proj(0).name,
    tokenText: proj(0).tokens,
    nameOpts: { ...nameStyleGold, height: 1.08 },
    tokenOpts: { ...tokStyleCyan, height: 1.75 },
    nameY: 0.8,
    tokenY: -0.86,
    barY: 0.0,
    nameH: 1.08,
    tokenH: 1.75,
    nameMaxW: 8.3,
    tokenMaxW: 5.4,
    accent: ['#ffbe5c', '#59e3ff'],
    veilW: 13.5,
    veilH: 7.2,
  });
  scene.add(reveal1.group);

  const reveal2 = makeReveal({
    pos: [1.35, 3.05, -51.5],
    nameText: proj(1).name,
    tokenText: proj(1).tokens,
    nameOpts: { ...nameStyleViolet, height: 1.32, depth: 0.42 },
    tokenOpts: { ...tokStyleGold, height: 2.08, depth: 0.6 },
    nameY: 0.98,
    tokenY: -1.06,
    barY: 0.0,
    nameH: 1.32,
    tokenH: 2.08,
    nameMaxW: 9.4,
    tokenMaxW: 6.0,
    accent: ['#b48bff', '#ffbe5c'],
    veilW: 15.5,
    veilH: 8.4,
  });
  scene.add(reveal2.group);

  const reveal3 = makeReveal({
    pos: [0.9, 6.1, -7.0],
    nameText: proj(2).name,
    tokenText: proj(2).tokens,
    nameOpts: { ...nameStyleGold, height: 4.0, depth: 0.85, layers: 12, strokeWidth: 0.04, letterSpacing: 4 },
    tokenOpts: { ...tokStyleCyan, height: 5.2, depth: 1.1, layers: 14, strokeWidth: 0.038, letterSpacing: 4 },
    nameY: 2.65,
    tokenY: -2.85,
    barY: -0.1,
    nameH: 4.0,
    tokenH: 5.2,
    nameMaxW: 22.5,
    tokenMaxW: 13.0,
    accent: ['#ffbe5c', '#59e3ff'],
    veilW: 34,
    veilH: 19,
  });
  scene.add(reveal3.group);

  // ── Camera-attached overlay: filter wheel + band nameplate ────────────────
  const overlay = new THREE.Group();
  scene.add(overlay);
  const ox = (px) => (px - 960) * OV_PPU;
  const oy = (py) => (540 - py) * OV_PPU;

  // instrument ring (rotating wheel)
  const wheelGroup = new THREE.Group();
  overlay.add(wheelGroup);
  const wheelTex = makeCanvasTexture(1024, 1024, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.translate(w / 2, h / 2);
    const R = 440;
    c.strokeStyle = 'rgba(255,220,160,0.9)';
    c.lineWidth = 4;
    c.beginPath();
    c.arc(0, 0, R, 0, TAU);
    c.stroke();
    c.strokeStyle = 'rgba(120,220,255,0.55)';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(0, 0, R - 18, 0, TAU);
    c.stroke();
    c.strokeStyle = 'rgba(160,200,255,0.3)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(0, 0, R - 46, 0, TAU);
    c.stroke();
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * TAU;
      const long = i % 12 === 0;
      const r1 = R - 18;
      const r2 = long ? R - 44 : R - 32;
      c.strokeStyle = long ? 'rgba(255,230,180,0.85)' : 'rgba(150,210,255,0.45)';
      c.lineWidth = long ? 3 : 1.6;
      c.beginPath();
      c.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
      c.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
      c.stroke();
    }
    for (let k = 0; k < 5; k++) {
      const a = PI / 2 + (k * TAU) / 5;
      const gx = Math.cos(a) * R;
      const gy = -Math.sin(a) * R;
      c.save();
      c.shadowColor = BAND_PRIMARY[k];
      c.shadowBlur = 26;
      c.fillStyle = BAND_PRIMARY[k];
      c.beginPath();
      c.arc(gx, gy, 15, 0, TAU);
      c.fill();
      c.restore();
      c.fillStyle = 'rgba(255,255,255,0.92)';
      c.beginPath();
      c.arc(gx, gy, 5, 0, TAU);
      c.fill();
      // small dot halfway
      const a2 = PI / 2 + ((k + 0.5) * TAU) / 5;
      c.fillStyle = 'rgba(200,230,255,0.55)';
      c.beginPath();
      c.arc(Math.cos(a2) * (R - 46), -Math.sin(a2) * (R - 46), 5, 0, TAU);
      c.fill();
    }
  });
  const WHEEL_PX = 760;
  const wheelMat = new THREE.MeshBasicMaterial({ map: wheelTex, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
  const wheelMesh = new THREE.Mesh(new THREE.PlaneGeometry(WHEEL_PX * OV_PPU, WHEEL_PX * OV_PPU), wheelMat);
  wheelMesh.renderOrder = 900;
  wheelGroup.add(wheelMesh);

  const pointerTex = makeCanvasTexture(128, 128, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    const g = c.createLinearGradient(0, 24, 0, 108);
    g.addColorStop(0, 'rgba(255,214,140,1)');
    g.addColorStop(1, 'rgba(89,227,255,1)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(20, 26);
    c.lineTo(108, 26);
    c.lineTo(64, 106);
    c.closePath();
    c.fill();
  });
  const pointerMat = new THREE.MeshBasicMaterial({ map: pointerTex, transparent: true, opacity: 0.95, depthWrite: false, depthTest: false });
  const pointerMesh = new THREE.Mesh(new THREE.PlaneGeometry(46 * OV_PPU, 46 * OV_PPU), pointerMat);
  pointerMesh.position.set(ox(960), oy(540 - 326 - 16), 0.01);
  pointerMesh.renderOrder = 902;
  overlay.add(pointerMesh);

  // nameplate
  const plateGroup = new THREE.Group();
  overlay.add(plateGroup);
  const PLATE = { cx: 1562, cy: 178, w: 596, h: 140 };
  const plateTex = makeCanvasTexture(1024, 240, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    const inset = 5;
    c.save();
    roundRectPath(c, inset, inset, w - inset * 2, h - inset * 2, 36);
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, 'rgba(9,16,36,0.86)');
    g.addColorStop(1, 'rgba(8,20,46,0.78)');
    c.fillStyle = g;
    c.fill();
    const bg = c.createLinearGradient(0, 0, w, 0);
    bg.addColorStop(0, 'rgba(255,207,122,0.95)');
    bg.addColorStop(0.5, 'rgba(255,230,180,0.7)');
    bg.addColorStop(1, 'rgba(89,227,255,0.9)');
    c.lineWidth = 5;
    c.strokeStyle = bg;
    c.stroke();
    roundRectPath(c, inset + 12, inset + 12, w - (inset + 12) * 2, h - (inset + 12) * 2, 26);
    c.lineWidth = 1.5;
    c.strokeStyle = 'rgba(150,220,255,0.26)';
    c.stroke();
    c.restore();
  });
  const plateMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(PLATE.w * OV_PPU, PLATE.h * OV_PPU),
    new THREE.MeshBasicMaterial({ map: plateTex, transparent: true, opacity: 1, depthWrite: false, depthTest: false })
  );
  plateMesh.position.set(ox(PLATE.cx), oy(PLATE.cy), 0);
  plateMesh.renderOrder = 905;
  plateGroup.add(plateMesh);

  // 5 filter-wheel icons (active sector highlighted)
  const iconMeshes = [];
  for (let k = 0; k < 5; k++) {
    const col = BAND_PRIMARY[k];
    const tex = makeCanvasTexture(160, 160, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      c.translate(w / 2, h / 2);
      for (let j = 0; j < 5; j++) {
        const a0 = -PI / 2 + ((j - 0.5) * TAU) / 5;
        const a1 = a0 + TAU / 5 - 0.09;
        c.beginPath();
        c.moveTo(0, 0);
        c.arc(0, 0, 54, a0, a1);
        c.closePath();
        if (j === k) {
          c.save();
          c.shadowColor = col;
          c.shadowBlur = 18;
          c.fillStyle = col;
          c.fill();
          c.restore();
        } else {
          c.fillStyle = 'rgba(160,200,255,0.16)';
          c.fill();
          c.strokeStyle = 'rgba(180,220,255,0.45)';
          c.lineWidth = 2;
          c.stroke();
        }
      }
      c.strokeStyle = col;
      c.lineWidth = 5;
      c.beginPath();
      c.arc(0, 0, 64, 0, TAU);
      c.stroke();
      c.fillStyle = 'rgba(8,14,30,0.95)';
      c.beginPath();
      c.arc(0, 0, 13, 0, TAU);
      c.fill();
      c.strokeStyle = 'rgba(255,235,200,0.9)';
      c.lineWidth = 3;
      c.stroke();
    });
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(84 * OV_PPU, 84 * OV_PPU),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 1, depthWrite: false, depthTest: false })
    );
    m.position.set(ox(1322), oy(178), 0.02);
    m.renderOrder = 908;
    m.visible = k === 0;
    plateGroup.add(m);
    iconMeshes.push(m);
  }

  const bandHeader = createLabel3D(T('bandLabel', curLang), { height: 0.1, color: '#ffd98f', weight: 700, letterSpacing: 2.5, fontSize: 128, padding: 0.1, glowColor: '#ffbe5c', glowOpacity: 0.1 });
  const bandName = createLabel3D(T('band_visible', curLang), { height: 0.2, color: '#fff2da', weight: 800, letterSpacing: 0.6, fontSize: 128, padding: 0.1, glowColor: '#ffcf8a', glowOpacity: 0.2 });
  const bandIndex = createLabel3D('01 / 05', { height: 0.1, color: '#bfe9ff', weight: 700, family: FONT_MONO, letterSpacing: 2, fontSize: 128, padding: 0.1 });
  const bandSub = createLabel3D('', { height: 0.082, color: '#ffcf8a', weight: 600, letterSpacing: 2.5, fontSize: 128, padding: 0.1, opacity: 0.85 });
  for (const o of [bandHeader, bandName, bandIndex, bandSub]) {
    o.traverse((n) => {
      n.renderOrder = 910;
      if (n.material) n.material.depthTest = false;
    });
    plateGroup.add(o);
  }
  // pips
  const pipMats = [];
  for (let k = 0; k < 5; k++) {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(BAND_PRIMARY[k]), transparent: true, opacity: 0.3, depthWrite: false, depthTest: false });
    const pip = new THREE.Mesh(new THREE.PlaneGeometry(24 * OV_PPU, 6 * OV_PPU), m);
    pip.position.set(ox(1840 - (4 - k) * 30), oy(220), 0.02);
    pip.renderOrder = 910;
    plateGroup.add(pip);
    pipMats.push(m);
  }

  function placeLabel(obj, fitScale, leftPx, centerYpx) {
    obj.scale.setScalar(fitScale);
    const w = obj.userData.width * fitScale;
    obj.position.set(ox(leftPx) + w / 2, oy(centerYpx), 0.03);
  }
  function rightLabel(obj, fitScale, rightPx, centerYpx) {
    obj.scale.setScalar(fitScale);
    const w = obj.userData.width * fitScale;
    obj.position.set(ox(rightPx) - w / 2, oy(centerYpx), 0.03);
  }
  function layoutPlate(bandIdx, lang) {
    const headerTxt = T('bandLabel', lang);
    const subTxt = T('bandLabelEn', lang);
    const nameTxt = T('band_' + ['visible', 'uv', 'ir', 'radio', 'xray'][bandIdx], lang);
    bandHeader.userData.setText(headerTxt);
    bandSub.userData.setText(subTxt);
    bandName.userData.setText(nameTxt);
    bandIndex.userData.setText(`0${bandIdx + 1} / 05`);
    placeLabel(bandHeader, Math.min(1, (232 * OV_PPU) / bandHeader.userData.width), 1382, 133);
    placeLabel(bandSub, Math.min(1, (224 * OV_PPU) / bandSub.userData.width), 1382, 220);
    placeLabel(bandName, Math.min(1, (448 * OV_PPU) / bandName.userData.width), 1382, 184);
    rightLabel(bandIndex, Math.min(1, (112 * OV_PPU) / bandIndex.userData.width), 1840, 133);
    bandName.userData.front.material.color.set(BAND_LABEL_TINT[bandIdx]);
    for (let k = 0; k < 5; k++) iconMeshes[k].visible = k === bandIdx;
  }

  // ── Camera-attached flash (portal passes + the section-2 → 3 cut) ─────────
  const flash = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color('#ffe0a0'), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false })
  );
  flash.scale.set(4.6, 2.8, 1);
  flash.position.set(0, 0, -2.2);
  flash.renderOrder = 9990;
  camera.add(flash);
  const FLASHES = [
    { t: 5.85, w: 0.18, col: '#ffe0a0', peak: 0.24 },
    { t: 9.65, w: 0.18, col: '#e0c0ff', peak: 0.24 },
    { t: 11.4, w: 0.2, col: '#9a8cff', peak: 0.34 },
    { t: 13.35, w: 0.18, col: '#b8f0ff', peak: 0.22 },
  ];

  // ── Finale: incoming stardust stream (camera space) ───────────────────────
  const camFx = new THREE.Group();
  camera.add(camFx);
  const camStreamFade = [];
  {
    const rng = mulberry32(7101);
    const n = 900;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const aSize = new Float32Array(n);
    const aSeed = new Float32Array(n);
    const cols = ['#2cf2c9', '#59e3ff', '#b9fff0', '#ffd98a', '#9ff4ff'];
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const a = rng() * TAU;
      const rad = 0.8 + Math.pow(rng(), 0.7) * 8.5;
      pos[i * 3] = Math.cos(a) * rad;
      pos[i * 3 + 1] = Math.sin(a) * rad * 0.75;
      pos[i * 3 + 2] = rng() * 38;
      c.set(cols[i % cols.length]);
      const br = 0.55 + rng() * 0.5;
      col[i * 3] = c.r * br;
      col[i * 3 + 1] = c.g * br;
      col[i * 3 + 2] = c.b * br;
      aSize[i] = 0.07 + rng() * rng() * 0.24;
      aSeed[i] = rng();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uSpeed: { value: 20.0 }, uScale: { value: PT_SCALE }, uOpacity: { value: 1 } },
      vertexShader: STREAMC_VERT,
      fragmentShader: SOFT_PT_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    camFx.add(pts);
    camStreamFade.push({ mat, base: 0.95, uniform: true });

    // speed lines
    const nl = 190;
    const lp = new Float32Array(nl * 2 * 3);
    const lc = new Float32Array(nl * 2 * 3);
    const le = new Float32Array(nl * 2);
    const ll = new Float32Array(nl * 2);
    const ls = new Float32Array(nl * 2);
    for (let i = 0; i < nl; i++) {
      const a = rng() * TAU;
      const rad = 1.0 + Math.pow(rng(), 0.7) * 7.5;
      const x = Math.cos(a) * rad;
      const y = Math.sin(a) * rad * 0.75;
      const z0 = rng() * 38;
      const len = 1.6 + rng() * 4.2;
      const sd = rng();
      c.set(cols[i % 4]);
      const br = 0.4 + rng() * 0.45;
      for (let k = 0; k < 2; k++) {
        lp[i * 6 + k * 3] = x;
        lp[i * 6 + k * 3 + 1] = y;
        lp[i * 6 + k * 3 + 2] = z0;
        le[i * 2 + k] = k;
        ll[i * 2 + k] = len;
        ls[i * 2 + k] = sd;
        lc[i * 6 + k * 3] = c.r * br;
        lc[i * 6 + k * 3 + 1] = c.g * br;
        lc[i * 6 + k * 3 + 2] = c.b * br;
      }
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(lp, 3));
    lg.setAttribute('aColor', new THREE.BufferAttribute(lc, 3));
    lg.setAttribute('aEnd', new THREE.BufferAttribute(le, 1));
    lg.setAttribute('aLen', new THREE.BufferAttribute(ll, 1));
    lg.setAttribute('aSeed', new THREE.BufferAttribute(ls, 1));
    const lm = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uSpeed: { value: 20.0 }, uOpacity: { value: 0.5 } },
      vertexShader: STREAMC_LINE_VERT,
      fragmentShader: STREAMC_LINE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const lines = new THREE.LineSegments(lg, lm);
    lines.frustumCulled = false;
    camFx.add(lines);
    camStreamFade.push({ mat: lm, base: 0.5, uniform: true });
  }

  // ── Finale: emerald aurora crest rig (camera aligned) ─────────────────────
  const finRig = new THREE.Group();
  scene.add(finRig);

  const crestU = { uTime: { value: 0 }, uRise: { value: -9.5 }, uOpacity: { value: 0 } };
  const crestMat = new THREE.ShaderMaterial({
    uniforms: crestU,
    vertexShader: CREST_VERT,
    fragmentShader: CREST_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: THREE.DoubleSide,
  });
  const crestMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 160, 24), crestMat);
  crestMesh.frustumCulled = false;
  crestMesh.renderOrder = 60;
  finRig.add(crestMesh);

  // crest stardust
  const crestPtU = { uTime: { value: 0 }, uRise: { value: -9.5 }, uOpacity: { value: 0 }, uScale: { value: (PT_SCALE * FIN_D) / FIN_D } };
  {
    const rng = mulberry32(8101);
    const n = 2800;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const aSize = new Float32Array(n);
    const aPhase = new Float32Array(n);
    const aSpeed = new Float32Array(n);
    const aKind = new Float32Array(n);
    const aRel = new Float32Array(n);
    const cols = [
      ['#2cf2c9', 0.36],
      ['#59e3ff', 0.24],
      ['#b9fff0', 0.2],
      ['#ffd98a', 0.2],
    ];
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const k = rng();
      const kind = k < 0.5 ? 0 : k < 0.75 ? 1 : 2;
      pos[i * 3] = (rng() - 0.5) * 88;
      pos[i * 3 + 1] = 0;
      pos[i * 3 + 2] = 0;
      let rel;
      if (kind === 0) rel = -0.9 + rng() * 1.25;
      else if (kind === 1) rel = -8.5 + rng() * 7.2;
      else rel = 1.0 + rng() * 4.5;
      aRel[i] = rel;
      aKind[i] = kind;
      aPhase[i] = rng();
      aSpeed[i] = 0.5 + rng() * 0.9;
      let ck = rng();
      let hex = cols[0][0];
      for (const [hx, wgt] of cols) {
        if (ck < wgt) {
          hex = hx;
          break;
        }
        ck -= wgt;
      }
      c.set(hex);
      const br = 0.55 + rng() * 0.5;
      col[i * 3] = c.r * br;
      col[i * 3 + 1] = c.g * br;
      col[i * 3 + 2] = c.b * br;
      aSize[i] = kind === 2 ? 0.16 + rng() * 0.26 : 0.1 + rng() * rng() * 0.26;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(aPhase, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(aSpeed, 1));
    geo.setAttribute('aKind', new THREE.BufferAttribute(aKind, 1));
    geo.setAttribute('aRel', new THREE.BufferAttribute(aRel, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: crestPtU,
      vertexShader: CREST_PT_VERT,
      fragmentShader: SOFT_PT_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 62;
    finRig.add(pts);
  }

  // crest glows + horizon glow
  const crestGlows = [];
  {
    const defs = [
      [-30, 1.6, 13, 0.24, '#2cf2c9'],
      [-20, 2.6, 15, 0.28, '#2cf2c9'],
      [-10, 4.2, 17, 0.3, '#3fe8d0'],
      [0, 5.4, 19, 0.32, '#2cf2c9'],
      [10, 4.4, 17, 0.28, '#59e3ff'],
      [20, 2.8, 15, 0.26, '#59e3ff'],
      [30, 1.8, 13, 0.22, '#3fd8ee'],
    ];
    for (const [x, y, s, op, col] of defs) {
      const sp = glowSprite({ color: col, size: s, opacity: op, depthTest: false });
      sp.scale.set(s * 1.9, s * 0.72, 1);
      sp.position.set(x, -9.55 + y, 1.5);
      sp.renderOrder = 58;
      finRig.add(sp);
      crestGlows.push({ sp, op, baseY: y });
    }
    const wide = glowSprite({ color: '#2cf2c9', size: 1, opacity: 0.19, depthTest: false });
    wide.scale.set(96, 17, 1);
    wide.position.set(0, -6.0, -3.5);
    wide.renderOrder = 50;
    finRig.add(wide);
    crestGlows.push({ sp: wide, op: 0.19, baseY: -6.0, wide: true });
    const wide2 = glowSprite({ color: '#59e3ff', size: 1, opacity: 0.085, depthTest: false });
    wide2.scale.set(120, 26, 1);
    wide2.position.set(0, -1.0, -4.5);
    wide2.renderOrder = 49;
    finRig.add(wide2);
    crestGlows.push({ sp: wide2, op: 0.085, baseY: -1.0, wide: true });
  }

  // moon (matches the ocean opening moon position)
  const moonTex = makeCanvasTexture(256, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    const g = c.createRadialGradient(w * 0.42, h * 0.4, 4, w / 2, h / 2, w * 0.48);
    g.addColorStop(0, '#fffdf4');
    g.addColorStop(0.55, '#fbf0d8');
    g.addColorStop(0.86, '#f0dcb2');
    g.addColorStop(0.96, '#e2c894');
    g.addColorStop(1, 'rgba(220,196,140,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(w / 2, h / 2, w * 0.48, 0, TAU);
    c.fill();
  });
  const moonMat = new THREE.MeshBasicMaterial({ map: moonTex, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending });
  const moon = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 6.2), moonMat);
  moon.position.set((0.569 * 2 - 1) * FIN_HW, (1 - 0.371 * 2) * FIN_HH, -4.5);
  moon.renderOrder = 40;
  finRig.add(moon);
  const moonGlows = [];
  for (const [s, op, col] of [[13, 0.36, '#fff0cf'], [34, 0.16, '#bfeee6'], [74, 0.075, '#59e3ff']]) {
    const sp = glowSprite({ color: col, size: s, opacity: 0, depthTest: false });
    sp.position.set(moon.position.x, moon.position.y, -5);
    sp.renderOrder = 39;
    finRig.add(sp);
    moonGlows.push({ sp, op });
  }

  // ── Locale ────────────────────────────────────────────────────────────────
  function applyLocale(lang) {
    curLang = lang === 'en' ? 'en' : 'zh';
    const view = ctx.view(curLang);
    const tp = view.topProjects || tp0;
    const p = (i) => tp[i] || tp[tp.length - 1] || { name: '', tokens: '' };
    reveal1.setTexts(p(0).name, p(0).tokens);
    reveal2.setTexts(p(1).name, p(1).tokens);
    reveal3.setTexts(p(2).name, p(2).tokens);
    lastBandShown = -1; // force plate refresh
  }
  applyLocale(curLang);
  layoutPlate(0, curLang);
  lastBandShown = 0;

  // ── Preallocated scratch ──────────────────────────────────────────────────
  const camK1 = makeCurve(CAM_K1);
  const camK2 = makeCurve(CAM_K2);
  const riderK1 = makeCurve(RIDER_K1);
  const riderK2 = makeCurve(RIDER_K2);
  const _c = new Float64Array(6);
  const _c2 = new Float64Array(6);
  const _r = new Float64Array(3);
  const _r2 = new Float64Array(3);
  const _rp = new Float64Array(3);
  const _rn = new Float64Array(3);
  const _fwd = new THREE.Vector3();
  const _camPos = new THREE.Vector3();
  const _camTgt = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _v = new THREE.Vector3();
  const _ax = [0, 0];
  const bw = new Float64Array(5);

  function poseRider(rid, curve, t, vis) {
    rid.visible = vis;
    if (!vis) return;
    curve(t, _rp);
    curve(t + 0.06, _rn);
    curve(Math.max(0, t - 0.06), _r2);
    const dx = _rn[0] - _r2[0];
    const dz = _rn[2] - _r2[2];
    const dy = _rn[1] - _r2[1];
    const heading = Math.atan2(-dz, dx);
    const turn = (Math.atan2(-(_rn[2] - _rp[2]), _rn[0] - _rp[0]) - Math.atan2(-(_rp[2] - _r2[2]), _rp[0] - _r2[0])) / 0.06;
    const bank = clamp(-turn * 0.3, -0.55, 0.55) + 0.05 * Math.sin(t * 1.7);
    const speedXZ = Math.max(0.4, Math.hypot(dx, dz));
    const pitch = clamp(Math.atan2(dy, speedXZ) * 0.85, -0.38, 0.38);
    rid.position.set(_rp[0], _rp[1] + 0.06 * Math.sin(t * 2.1), _rp[2]);
    rid.rotation.set(bank, heading, pitch);
    updatePelicanRider(rid, t, {
      pose: 'astral-starboard',
      speed: 1.2,
      wingSpread: 0.54 + 0.12 * Math.sin(t * 1.35),
      flutter: 0.45,
      bob: 0.8,
      lean: 0,
    });
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Per-frame update
  // ─────────────────────────────────────────────────────────────────────────

  function update(localT, duration, env) {
    const t = clamp(Number.isFinite(localT) ? localT : 0, 0, DUR);
    if (env && env.lang && env.lang !== curLang) applyLocale(env.lang);

    // ── 1. Band weights & filter wheel position ──
    const bp = clamp((t - BAND_T0) / BAND_DT, 0, BAND_N);
    const bk = Math.min(BAND_N - 1, Math.floor(bp));
    const bfrac = bp - bk;
    const bx = bk === 0 ? 1 : smoothstep(0, 0.34, bfrac);
    bw[0] = bw[1] = bw[2] = bw[3] = bw[4] = 0;
    if (bk === 0) bw[0] = 1;
    else {
      bw[bk] = bx;
      bw[bk - 1] = 1 - bx;
    }
    const wheelFloat = bk === 0 ? 0 : bk - 1 + bx;
    const bandIdx = bk === 0 ? 0 : bx >= 0.5 ? bk : bk - 1;

    // ── 2. Camera ──
    let chaseK = 0;
    let diveK = 0;
    if (t <= 11.4) {
      camK1(t, _c);
      chaseK = smoothstep(8.0, 8.7, t) * (1 - smoothstep(11.1, 11.4, t) * 0.5);
    } else {
      camK2(t, _c);
      diveK = smoothstep(18.2, 18.6, t) * (1 - smoothstep(19.5, 20.0, t));
    }
    const swayK = 1 - smoothstep(4.0, 4.6, t) * (1 - smoothstep(7.9, 8.4, t));
    const wideK = smoothstep(1.2, 2.0, t) * (1 - smoothstep(3.6, 4.1, t));
    _camPos.set(
      _c[0] + (Math.sin(t * 0.47 + 0.6) * 0.1 * swayK + Math.sin(t * 0.31 + 0.2) * 0.35 * wideK + Math.sin(t * 3.1) * 0.07 * chaseK + Math.sin(t * 2.3) * 0.08 * diveK),
      _c[1] + (Math.sin(t * 0.63 + 1.1) * 0.06 * swayK + Math.sin(t * 0.43 + 1.4) * 0.25 * wideK + Math.sin(t * 4.3 + 0.7) * 0.07 * chaseK + Math.sin(t * 3.4 + 0.4) * 0.07 * diveK),
      _c[2]
    );
    _camTgt.set(_c[3], _c[4], _c[5]);
    camera.position.copy(_camPos);
    camera.lookAt(_camTgt);
    const roll = 0.055 * Math.sin(t * 1.9 + 0.3) * chaseK + 0.05 * Math.sin(t * 2.6 + 0.8) * diveK + Math.sin(t * 0.38 + 0.9) * 0.006 * swayK;
    camera.rotateZ(roll);
    camera.updateMatrixWorld(true);
    camera.getWorldDirection(_fwd);

    // ── 3. Overlay transform ──
    overlay.position.copy(camera.position).addScaledVector(_fwd, OV_DIST);
    // Overlay local axes must coincide with camera axes (x right, y up, z toward viewer).
    overlay.quaternion.copy(camera.quaternion);

    // ── 4. Finale progress ──
    const finK = smoothstep(18.35, 19.5, t);
    const galFade = 1 - smoothstep(18.25, 18.95, t);

    // ── 5. Backdrop ──
    {
      let r = 0;
      let g = 0;
      let b = 0;
      let r2 = 0;
      let g2 = 0;
      let b2 = 0;
      let r3 = 0;
      let g3 = 0;
      let b3 = 0;
      let str = 0;
      for (let k = 0; k < 5; k++) {
        const wk = bw[k];
        if (wk <= 0) continue;
        const bd = BD_BANDS[k];
        r += wk * bd.top.r;
        g += wk * bd.top.g;
        b += wk * bd.top.b;
        r2 += wk * bd.bottom.r;
        g2 += wk * bd.bottom.g;
        b2 += wk * bd.bottom.b;
        r3 += wk * bd.accent.r;
        g3 += wk * bd.accent.g;
        b3 += wk * bd.accent.b;
        str += wk * bd.str;
      }
      const openK = 1 - smoothstep(0.25, 1.45, t);
      _bdA.setRGB(r, g, b).lerp(BD_OPEN.top, openK).lerp(BD_FIN.top, finK);
      _bdB.setRGB(r2, g2, b2).lerp(BD_OPEN.bottom, openK).lerp(BD_FIN.bottom, finK);
      _bdC.setRGB(r3, g3, b3).lerp(BD_OPEN.accent, openK).lerp(BD_FIN.accent, finK);
      bdU.uTop.value.copy(_bdA);
      bdU.uBottom.value.copy(_bdB);
      bdU.uAccent.value.copy(_bdC);
      bdU.uAccentStrength.value = lerp(lerp(str, BD_OPEN.str, openK), BD_FIN.str, finK);
    }
    starsFar.material.uniforms.uTime.value = t;
    starsFar.material.uniforms.uOpacity.value = (0.9 - 0.72 * finK) * (1 - 0.12 * bw[2] - 0.1 * bw[3]);
    starsMid.material.uniforms.uTime.value = t;
    starsMid.material.uniforms.uOpacity.value = 0.6 * (1 - 0.85 * finK) * (1 - 0.3 * bw[2] - 0.3 * bw[3]);

    // ── 6. Galaxy pair ──
    galaxyRoot.visible = galFade > 0.003 && t < 19.05;
    if (galaxyRoot.visible) {
      const openT = smoothstep(0.3, 1.55, t);
      const dH = Math.hypot(_camPos.x - HOST.x, _camPos.y - HOST.y, _camPos.z);
      const dC = Math.hypot(_camPos.x - COMP.x, _camPos.y - COMP.y, _camPos.z);
      const kH = smoothstep(5.5, 13.5, dH);
      const kC = smoothstep(5.5, 13.5, dC);
      const filterGain = 1 - 0.2 * smoothstep(15.5, 15.9, t) * (1 - smoothstep(18.2, 18.6, t));
      for (const e of bandEntries) applyBandEntry(e, bw, galFade * filterGain, openT, kH, kC);
      const tailK = (0.02 + 0.98 * smoothstep(0.3, 1.35, t)) * galFade;
      for (const m of sStreamMats) m.uniforms.uOpacity.value *= tailK;
      for (const m of tailMats) m.uniforms.uOpacity.value *= tailK;
      bridgeMat.uniforms.uTime.value = t;
      lemnMat.uniforms.uTime.value = t;
      for (const m of sStreamMats) m.uniforms.uTime.value = t;
      for (const m of tailMats) m.uniforms.uTime.value = t;
      for (const m of host.timeMats) m.uniforms.uTime.value = t;
      for (const m of comp.timeMats) m.uniforms.uTime.value = t;
      // core glow pulse
      const pulseA = 0.92 + 0.08 * Math.sin(t * 2.6);
      host.coreMat.uniforms.uTime.value = t;
      comp.coreMat.uniforms.uTime.value = t;
      host.coreMat.uniforms.uOpacity.value *= pulseA;
      comp.coreMat.uniforms.uOpacity.value *= 0.92 + 0.08 * Math.sin(t * 3.1 + 1.0);
    }

    // ── 7. Portals ──
    const p1k = smoothstep(3.55, 4.25, t) * (1 - smoothstep(8.0, 8.6, t));
    const d1 = Math.hypot(_camPos.x - PORTAL1.x, _camPos.y - PORTAL1.y, _camPos.z - PORTAL1.z);
    portal1.setOpen(p1k, t, smoothstep(2.0, 5.6, d1));
    const p2k = smoothstep(7.85, 8.65, t) * (1 - smoothstep(10.4, 10.9, t));
    const d2 = Math.hypot(_camPos.x - PORTAL2.x, _camPos.y - PORTAL2.y, _camPos.z - PORTAL2.z);
    portal2.setOpen(p2k, t, smoothstep(2.0, 5.6, d2));
    const p3k = smoothstep(11.05, 11.85, t) * (1 - smoothstep(13.85, 14.45, t));
    const d3 = Math.hypot(_camPos.x - PORTAL3.x, _camPos.y - PORTAL3.y, _camPos.z - PORTAL3.z);
    portal3.setOpen(p3k, t, smoothstep(2.0, 5.6, d3));

    // ── 8. Nebula tunnel ──
    const tunK = smoothstep(7.6, 8.4, t) * (1 - smoothstep(11.35, 11.5, t));
    tunnel.visible = tunK > 0.003;
    if (tunnel.visible) {
      for (const f of tunnelFade) {
        if (f.uniform) f.mat.uniforms.uOpacity.value = f.base * tunK;
        else f.mat.opacity = f.base * tunK;
      }
      tunnel.children[0].material.uniforms.uTime.value = t;
      tunnel.userData.rays.rotation.z = t * 0.12;
    }

    // ── 9. World rider + trail ──
    let rVis = false;
    if (t >= 3.6 && t < 11.4) {
      rVis = true;
      poseRider(rider, riderK1, t, true);
    } else if (t >= 11.4 && t < 15.55) {
      rVis = true;
      poseRider(rider, riderK2, t, true);
    } else {
      rider.visible = false;
    }
    {
      const curve = t < 11.4 ? riderK1 : riderK2;
      const tStart = t < 11.4 ? 3.6 : 11.25;
      for (let i = 0; i < trail.length; i++) {
        const sp = trail[i];
        const tt = t - (i + 1) * 0.042;
        if (!rVis || tt < tStart || tt > (t < 11.4 ? 11.4 : 15.5)) {
          sp.visible = false;
          continue;
        }
        curve(tt, _r);
        sp.visible = true;
        sp.position.set(_r[0], _r[1] + 0.5 + 0.04 * i, _r[2]);
        const k = 1 - i / trail.length;
        const s = 0.14 + 0.4 * k;
        sp.scale.set(s, s, 1);
        sp.material.opacity = 0.2 * k * k;
      }
    }

    // ── 10. Reveal typography ──
    {
      // reveal 1
      const in1 = smoothstep(5.3, 5.68, t);
      const out1 = smoothstep(7.55, 7.95, t);
      const f1 = in1 * (1 - out1);
      reveal1.group.visible = f1 > 0.004;
      if (reveal1.group.visible) {
        const sc = lerp(0.72, 1, easeOutBack(clamp((t - 5.3) / 0.5))) * (1 + 0.05 * out1);
        reveal1.setFade(f1);
        reveal1.setScale(sc);
        reveal1.group.position.y = 2.35 - 0.32 * (1 - easeOutCubic(clamp((t - 5.3) / 0.45)));
      }
      // reveal 2
      const in2 = smoothstep(10.15, 10.52, t);
      const out2 = smoothstep(11.1, 11.4, t);
      const f2 = in2 * (1 - out2);
      reveal2.group.visible = f2 > 0.004;
      if (reveal2.group.visible) {
        const sc = lerp(0.74, 1, easeOutBack(clamp((t - 10.15) / 0.5)));
        reveal2.setFade(f2);
        reveal2.setScale(sc);
        reveal2.group.position.y = 3.05 + 0.06 * Math.sin(t * 1.4);
      }
      // reveal 3
      const in3 = smoothstep(14.05, 14.45, t);
      const out3 = smoothstep(15.1, 15.42, t);
      const f3 = in3 * (1 - out3);
      reveal3.group.visible = f3 > 0.004;
      if (reveal3.group.visible) {
        const sc = lerp(0.58, 1, easeOutBack(clamp((t - 14.05) / 0.6))) * (1 + 0.04 * out3);
        reveal3.setFade(f3);
        reveal3.setScale(sc);
      }
    }

    // ── 11. Filter wheel + nameplate ──
    {
      const wIn = clamp((t - 15.28) / 0.5);
      const wK = smoothstep(15.28, 15.7, t) * (1 - smoothstep(18.36, 18.72, t));
      wheelGroup.visible = wK > 0.003;
      pointerMesh.visible = wK > 0.003;
      if (wheelGroup.visible) {
        const e = easeOutCubic(wIn);
        const slidePx = -300 * (1 - e);
        const sc = lerp(1.22, 1, e);
        wheelGroup.position.set(ox(960 + slidePx), oy(540), 0);
        wheelGroup.scale.setScalar(sc);
        wheelGroup.rotation.z = 0.55 * (1 - e) - wheelFloat * (TAU / 5);
        wheelMat.opacity = 0.82 * wK;
        pointerMat.opacity = 0.95 * wK;
      }
      const pIn = clamp((t - 15.32) / 0.42);
      const pK = smoothstep(15.32, 15.66, t) * (1 - smoothstep(18.36, 18.66, t));
      plateGroup.visible = pK > 0.003;
      if (plateGroup.visible) {
        const e = easeOutCubic(pIn);
        plateGroup.position.x = 330 * OV_PPU * (1 - e);
        plateGroup.traverse((o) => {
          if (o.material && o.material.transparent) {
            if (o === plateMesh) o.material.opacity = pK;
            else if (o.material.opacity !== undefined && o.userData.baseOp === undefined) {
              // labels & icons: keep own opacity scaled by pK
            }
          }
        });
        plateMesh.material.opacity = pK;
        for (const o of [bandHeader, bandName, bandIndex, bandSub]) {
          o.visible = pK > 0.5;
        }
        for (const im of iconMeshes) im.material.opacity = pK;
        for (let k = 0; k < 5; k++) pipMats[k].opacity = pK * (k === bandIdx ? 1.0 : 0.28);
        if (bandIdx !== lastBandShown) {
          lastBandShown = bandIdx;
          layoutPlate(bandIdx, curLang);
        }
      }
    }

    // ── 12. Finale rigs ──
    const finVis = t > 18.78;
    finRig.visible = finVis;
    if (finVis) {
      finRig.position.copy(camera.position).addScaledVector(_fwd, FIN_D);
      finRig.quaternion.copy(camera.quaternion);
      const rise = lerp(-9.5, 0, easeOutCubic(clamp((t - 18.86) / 0.72)));
      const crestK = smoothstep(18.86, 19.32, t);
      crestU.uTime.value = t;
      crestU.uRise.value = rise;
      crestU.uOpacity.value = crestK;
      crestPtU.uTime.value = t;
      crestPtU.uRise.value = rise;
      crestPtU.uOpacity.value = smoothstep(18.92, 19.4, t) * 0.95;
      for (let i = 0; i < crestGlows.length; i++) {
        const g = crestGlows[i];
        const s = g.sp;
        s.material.opacity = g.op * crestK * (0.85 + 0.15 * Math.sin(t * 2.2 + i * 1.1));
        if (!g.wide) {
          s.position.y = -9.55 + g.baseY + rise;
        }
      }
      const moonK = smoothstep(18.95, 19.6, t);
      moonMat.opacity = moonK;
      moon.visible = moonK > 0.003;
      for (const mg of moonGlows) mg.sp.material.opacity = mg.op * moonK;
    }

    // incoming stardust stream (camera space)
    {
      const sK = smoothstep(18.0, 18.45, t) * (1 - smoothstep(18.9, 19.35, t));
      camFx.visible = sK > 0.003;
      if (camFx.visible) {
        for (const f of camStreamFade) {
          f.mat.uniforms.uTime.value = t;
          f.mat.uniforms.uOpacity.value = f.base * sK;
        }
      }
    }

    // finale rider (camera aligned, 13 units ahead)
    {
      const frK = smoothstep(18.08, 18.5, t);
      finRiderRig.visible = t > 18.05;
      if (finRiderRig.visible) {
        const d = 13.0;
        finRiderRig.position.copy(camera.position).addScaledVector(_fwd, d);
        finRiderRig.quaternion.copy(camera.quaternion);
        const hh = d * TAN_HALF;
        const hw = hh * ASPECT;
        const enter = 1 - easeOutCubic(clamp((t - 18.05) / 0.75));
        const drift = smoothstep(18.6, 20.06, t);
        const nx = lerp(0.2, 0.105, drift) - 0.85 * enter;
        const ny = lerp(0.42, 0.14, drift) - 0.14 * enter;
        riderFin.position.set((nx * 2 - 1) * hw, (1 - ny * 2) * hh, 0);
        riderFin.rotation.set(-0.26 - 0.1 * drift + 0.06 * Math.sin(t * 1.8), PI / 2 - 0.12 + 0.1 * enter, -0.16 - 0.08 * drift);
        updatePelicanRider(riderFin, t, {
          pose: 'astral-starboard',
          speed: 1.25,
          wingSpread: 0.62 + 0.08 * Math.sin(t * 1.5),
          flutter: 0.5,
          bob: 0.8,
          lean: 0,
        });
      }
    }

    // ── 13. Flash ──
    {
      let op = 0;
      let best = 0;
      for (let i = 0; i < FLASHES.length; i++) {
        const f = FLASHES[i];
        const v = pulse(f.t - 0.24, f.t + 0.26, t, f.w) * f.peak;
        if (v > best) {
          best = v;
          flash.material.color.set(f.col);
        }
        op += v;
      }
      flash.material.opacity = Math.min(0.45, op);
      flash.visible = op > 0.003;
    }
  }

  function onLocale(env) {
    applyLocale(env && env.lang ? env.lang : 'zh');
  }

  update(0, DUR, { lang: ctx.lang || 'zh' });

  return { scene, camera, update, onLocale };
}

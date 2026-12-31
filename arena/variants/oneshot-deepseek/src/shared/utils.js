// Shared deterministic math helpers. No wall-clock, no unseeded randomness.

export const TAU = Math.PI * 2;
export const PI = Math.PI;

export function clamp(v, a = 0, b = 1) {
  return v < a ? a : v > b ? b : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function invLerp(a, b, v) {
  return b === a ? 0 : (v - a) / (b - a);
}

export function remap(v, a, b, c, d, clamped = true) {
  const t = invLerp(a, b, v);
  return lerp(c, d, clamped ? clamp(t) : t);
}

export function smoothstep(a, b, v) {
  const t = clamp(invLerp(a, b, v));
  return t * t * (3 - 2 * t);
}

export function smootherstep(a, b, v) {
  const t = clamp(invLerp(a, b, v));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function pulse(a, b, v, fade = 0.2) {
  if (v <= a || v >= b) return 0;
  return Math.min(smoothstep(a, a + fade, v), 1 - smoothstep(b - fade, b, v));
}

export function easeInQuad(t) {
  t = clamp(t);
  return t * t;
}

export function easeOutQuad(t) {
  t = clamp(t);
  return 1 - (1 - t) * (1 - t);
}

export function easeInOutQuad(t) {
  t = clamp(t);
  return t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
}

export function easeInCubic(t) {
  t = clamp(t);
  return t * t * t;
}

export function easeOutCubic(t) {
  t = clamp(t);
  return 1 - (1 - t) ** 3;
}

export function easeInOutCubic(t) {
  t = clamp(t);
  return t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2;
}

export function easeOutQuart(t) {
  t = clamp(t);
  return 1 - (1 - t) ** 4;
}

export function easeOutQuint(t) {
  t = clamp(t);
  return 1 - (1 - t) ** 5;
}

export function easeInExpo(t) {
  t = clamp(t);
  return t === 0 ? 0 : 2 ** (10 * t - 10);
}

export function easeOutExpo(t) {
  t = clamp(t);
  return t === 1 ? 1 : 1 - 2 ** (-10 * t);
}

export function easeInOutSine(t) {
  t = clamp(t);
  return -(Math.cos(PI * t) - 1) / 2;
}

export function easeOutBack(t, s = 1.70158) {
  t = clamp(t);
  const u = t - 1;
  return 1 + (s + 1) * u * u * u + s * u * u;
}

export function easeOutElastic(t) {
  t = clamp(t);
  if (t === 0 || t === 1) return t;
  return 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * (TAU / 3)) + 1;
}

export function damp(current, target, lambda, dt) {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

// Seeded PRNG (mulberry32). Always pass a fixed seed.
export function mulberry32(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randRange(rng, a, b) {
  return a + (b - a) * rng();
}

export function randInt(rng, a, b) {
  return Math.floor(a + (b - a + 1) * rng());
}

export function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

// Cheap deterministic 1D/2D value noise (not cryptographic, purely visual).
export function hash1(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7 + 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function noise1(x) {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(hash1(i), hash1(i + 1), u) * 2 - 1;
}

export function noise2(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy) * 2 - 1;
}

export function fbm2(x, y, octaves = 4) {
  let v = 0;
  let amp = 0.5;
  let fx = x;
  let fy = y;
  for (let i = 0; i < octaves; i++) {
    v += amp * noise2(fx, fy);
    fx = fx * 2.03 + 17.1;
    fy = fy * 2.01 - 9.7;
    amp *= 0.5;
  }
  return v;
}

export function wave(t, freq = 1, phase = 0) {
  return Math.sin(t * freq * TAU + phase);
}

export function deg(rad) {
  return (rad * 180) / Math.PI;
}

export function rad(degVal) {
  return (degVal * Math.PI) / 180;
}

export function polar(r, a) {
  return [Math.cos(a) * r, Math.sin(a) * r];
}

// Deterministic shuffle (Fisher-Yates with seeded rng).
export function shuffled(rng, arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function hexToRgb(hex) {
  const h = String(hex).replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgba(hex, alpha = 1) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

export function mixColor(a, b, t, alpha = 1) {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const r = Math.round(lerp(r1, r2, clamp(t)));
  const g = Math.round(lerp(g1, g2, clamp(t)));
  const bl = Math.round(lerp(b1, b2, clamp(t)));
  return `rgba(${r},${g},${bl},${alpha})`;
}

// Parse "#rrggbb" into a THREE.Color-compatible hex number.
export function hexNumber(hex) {
  return parseInt(String(hex).replace('#', ''), 16);
}

export function formatInt(n) {
  return Math.round(n).toLocaleString('en-US');
}

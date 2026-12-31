import { Color } from 'three';

export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
export const easeOut = (t) => 1 - Math.pow(1 - clamp(t), 3);
export const easeInOut = (t) => { t = clamp(t); return t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t+2,3)/2; };
export const pulse = (t, center, width) => Math.exp(-Math.pow((t-center)/width, 2));

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sampleArray(items, x) {
  const p = clamp(x) * (items.length - 1);
  const i = Math.floor(p), f = p - i;
  return lerp(items[i] || 0, items[Math.min(i+1, items.length-1)] || 0, f);
}

export function makeStars(count, radius, seed = 1, color = '#b9d9ff') {
  const rnd = mulberry32(seed);
  const values = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const c = new Color(color);
  for (let i=0; i<count; i++) {
    const r = radius * (0.35 + rnd()*0.65);
    const theta = rnd()*Math.PI*2;
    const phi = Math.acos(2*rnd()-1);
    values[i*3] = r*Math.sin(phi)*Math.cos(theta);
    values[i*3+1] = r*Math.sin(phi)*Math.sin(theta);
    values[i*3+2] = r*Math.cos(phi);
    const b = 0.35+rnd()*0.65;
    colors[i*3] = c.r*b; colors[i*3+1] = c.g*b; colors[i*3+2] = c.b*b;
  }
  return { values, colors };
}

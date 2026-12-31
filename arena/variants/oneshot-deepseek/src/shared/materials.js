// Reusable Three.js material / texture / particle helpers. Deterministic only.

import * as THREE from 'three';
import { mulberry32 } from './utils.js';

const textureCache = new Map();

export function makeCanvasTexture(width, height, draw, opts = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = opts.anisotropy ?? 4;
  if (opts.wrap) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

export function radialTexture(key = 'default', stops = null) {
  if (textureCache.has(key)) return textureCache.get(key);
  const s = stops || [
    [0, 'rgba(255,255,255,1)'],
    [0.18, 'rgba(255,255,255,0.82)'],
    [0.45, 'rgba(255,255,255,0.26)'],
    [0.75, 'rgba(255,255,255,0.05)'],
    [1, 'rgba(255,255,255,0)'],
  ];
  const tex = makeCanvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    for (const [p, c] of s) g.addColorStop(p, c);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  tex.userData.shared = true;
  textureCache.set(key, tex);
  return tex;
}

export function glowTexture() {
  return radialTexture('glow');
}

export function softDotTexture() {
  return radialTexture('dot', [
    [0, 'rgba(255,255,255,1)'],
    [0.3, 'rgba(255,255,255,0.75)'],
    [0.7, 'rgba(255,255,255,0.12)'],
    [1, 'rgba(255,255,255,0)'],
  ]);
}

export function ringTexture() {
  if (textureCache.has('ring')) return textureCache.get('ring');
  const tex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.55, 'rgba(255,255,255,0)');
    g.addColorStop(0.72, 'rgba(255,255,255,0.12)');
    g.addColorStop(0.83, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.9, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  tex.userData.shared = true;
  textureCache.set('ring', tex);
  return tex;
}

export function flareTexture() {
  if (textureCache.has('flare')) return textureCache.get('flare');
  const tex = makeCanvasTexture(256, 64, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.42, 'rgba(255,255,255,0.25)');
    g.addColorStop(0.5, 'rgba(255,255,255,1)');
    g.addColorStop(0.58, 'rgba(255,255,255,0.25)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const v = ctx.createLinearGradient(0, 0, 0, h);
    v.addColorStop(0, 'rgba(255,255,255,0)');
    v.addColorStop(0.5, 'rgba(255,255,255,0.85)');
    v.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, w, h);
  });
  tex.userData.shared = true;
  textureCache.set('flare', tex);
  return tex;
}

export function glowSprite({ color = '#ffbe5c', size = 1, opacity = 0.8, blending = THREE.AdditiveBlending, depthTest = true, texture = null } = {}) {
  const mat = new THREE.SpriteMaterial({
    map: texture || glowTexture(),
    color: new THREE.Color(color),
    transparent: true,
    opacity,
    blending,
    depthWrite: false,
    depthTest,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(size, size, 1);
  return sprite;
}

export function ringSprite({ color = '#ffbe5c', size = 1, opacity = 0.8 } = {}) {
  const mat = new THREE.SpriteMaterial({
    map: ringTexture(),
    color: new THREE.Color(color),
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(size, size, 1);
  return sprite;
}

// Points-based starfield with per-star size, colour and gentle twinkle.
export function createStarfield({
  count = 2200,
  radius = 70,
  innerRadius = 8,
  flat = 0,
  seed = 2026,
  size = 1.6,
  opacity = 0.9,
  color = '#dfe9ff',
  accent = null,
  accentChance = 0.16,
  twinkle = 0.35,
  depth = 0,
} = {}) {
  const rng = mulberry32(seed);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const cBase = new THREE.Color(color);
  const cAccent = new THREE.Color(accent || '#ffcf8a');
  const tmp = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const u = rng();
    const v = rng();
    const theta = u * Math.PI * 2;
    const cosPhi = 1 - 2 * v;
    const phi = Math.acos(cosPhi);
    const r = innerRadius + (radius - innerRadius) * Math.cbrt(rng());
    const sp = Math.sin(phi);
    pos[i * 3] = Math.cos(theta) * sp * r;
    pos[i * 3 + 1] = Math.cos(phi) * r * (flat > 0 ? flat : 1);
    pos[i * 3 + 2] = Math.sin(theta) * sp * r + (depth ? (rng() - 0.5) * depth : 0);
    tmp.copy(rng() < accentChance ? cAccent : cBase);
    tmp.multiplyScalar(0.65 + rng() * 0.55);
    col[i * 3] = tmp.r;
    col[i * 3 + 1] = tmp.g;
    col[i * 3 + 2] = tmp.b;
    sizes[i] = size * (0.45 + rng() * rng() * 1.9);
    phases[i] = rng() * Math.PI * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: opacity },
      uTwinkle: { value: twinkle },
      uScale: { value: 280 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      uniform float uTime;
      uniform float uTwinkle;
      uniform float uScale;
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        vColor = aColor;
        vTwinkle = 0.78 + 0.22 * sin(uTime * 1.7 + aPhase * 5.0);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.6), 1.0, 22.0) * (0.85 + 0.15 * vTwinkle);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vTwinkle;
      uniform float uOpacity;
      uniform float uTwinkle;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float d = length(p) * 2.0;
        float core = exp(-d * d * 5.5);
        float halo = exp(-d * d * 1.4) * 0.32;
        float a = (core + halo) * uOpacity * mix(1.0, vTwinkle, uTwinkle);
        if (a < 0.004) discard;
        gl_FragColor = vec4(vColor * (0.9 + core * 0.55), a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.userData.isStarfield = true;
  return points;
}

// Camera-inside gradient sky sphere with a subtle horizon glow.
export function createBackdrop({ top = '#0a1730', bottom = '#03050b', accent = '#ffbe5c', accentStrength = 0.12, radius = 180 } = {}) {
  const geo = new THREE.SphereGeometry(radius, 40, 24);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: new THREE.Color(top) },
      uBottom: { value: new THREE.Color(bottom) },
      uAccent: { value: new THREE.Color(accent) },
      uAccentStrength: { value: accentStrength },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uBottom;
      uniform vec3 uAccent;
      uniform float uAccentStrength;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = mix(uBottom, uTop, smoothstep(0.12, 0.92, h));
        float band = exp(-abs(vDir.y) * 5.5);
        col += uAccent * band * uAccentStrength;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -100;
  mesh.frustumCulled = false;
  return mesh;
}

// Soft additive shader material for glowing lines / arcs.
export function additiveLineMaterial(color = '#ffbe5c', opacity = 0.8) {
  return new THREE.LineBasicMaterial({
    color: new THREE.Color(color),
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

export function setOpacity(object, opacity) {
  if (!object) return;
  object.traverse((o) => {
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if ('opacity' in m) m.opacity = opacity;
      }
    }
  });
}

export function disposeObject(object) {
  if (!object) return;
  object.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (m.map && !m.map.userData?.shared) m.map.dispose();
        m.dispose();
      }
    }
  });
}

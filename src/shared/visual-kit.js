import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(x, a, b) {
  return x < a ? a : x > b ? b : x;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(a, b, x) {
  if (a === b) return x >= b ? 1 : 0;
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function smootherstep(a, b, x) {
  if (a === b) return x >= b ? 1 : 0;
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function easeOutExpo(x) {
  const t = clamp(x, 0, 1);
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

export function easeInOutCubic(x) {
  const t = clamp(x, 0, 1);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function damp(cur, target, lambda, dt) {
  if (dt <= 0) return cur;
  return lerp(cur, target, 1 - Math.exp(-lambda * dt));
}

export function createGlowTexture(size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.18, 'rgba(255,255,255,0.86)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.32)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.07)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createStarfield({
  count = 3500,
  radius = 140,
  innerRadius = 15,
  seed = 7,
  colorA = 0x7fd4ff,
  colorB = 0xffc27a,
  size = 0.42,
} = {}) {
  const rand = mulberry32(seed);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const cA = new THREE.Color(colorA);
  const cB = new THREE.Color(colorB);
  const tmp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const u = rand() * 2 - 1;
    const theta = rand() * Math.PI * 2;
    const r = lerp(innerRadius, radius, Math.pow(rand(), 0.65));
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    positions[i * 3] = r * s * Math.cos(theta);
    positions[i * 3 + 1] = r * u;
    positions[i * 3 + 2] = r * s * Math.sin(theta);

    tmp.copy(cA).lerp(cB, Math.pow(rand(), 1.6));
    const brightness = lerp(0.55, 1.35, rand());
    colors[i * 3] = tmp.r * brightness;
    colors[i * 3 + 1] = tmp.g * brightness;
    colors[i * 3 + 2] = tmp.b * brightness;

    sizes[i] = size * lerp(0.45, 2.2, Math.pow(rand(), 2.5));
    phases[i] = rand() * Math.PI * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: 420 },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aPhase;
      attribute vec3 color;
      uniform float uTime;
      uniform float uScale;
      varying vec3 vColor;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float twinkle = 0.78 + 0.22 * sin(uTime * 1.7 + aPhase * 3.1);
        vColor = color * twinkle;
        gl_PointSize = clamp(aSize * uScale / max(1.0, -mvPosition.z), 1.0, 96.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = length(uv) * 2.0;
        if (d > 1.0) discard;
        float glow = pow(1.0 - d, 2.4) + exp(-d * d * 14.0) * 0.55;
        gl_FragColor = vec4(vColor * glow, glow);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return points;
}

export function createGearGeometry({
  radius = 2,
  teeth = 28,
  toothDepth = 0.16,
  thickness = 0.26,
  holeRadius = 0.32,
  spokes = 5,
  spokeWidth = 0.18,
  bevel = 0.025,
} = {}) {
  const nTeeth = Math.max(6, Math.round(teeth));
  const rTip = radius;
  const rRoot = radius - toothDepth * 0.55;
  const safeBevel = Math.max(0, bevel);
  const extrudeDepth = Math.max(0.004, thickness - 2 * safeBevel);

  const shape = new THREE.Shape();
  const pitch = (Math.PI * 2) / nTeeth;
  for (let i = 0; i < nTeeth; i++) {
    const base = i * pitch;
    const a0 = base;
    const a1 = base + pitch * 0.18;
    const a2 = base + pitch * 0.42;
    const a3 = base + pitch * 0.62;
    if (i === 0) {
      shape.moveTo(Math.cos(a0) * rRoot, Math.sin(a0) * rRoot);
    } else {
      shape.lineTo(Math.cos(a0) * rRoot, Math.sin(a0) * rRoot);
    }
    shape.lineTo(Math.cos(a1) * rTip, Math.sin(a1) * rTip);
    shape.lineTo(Math.cos(a2) * rTip, Math.sin(a2) * rTip);
    shape.lineTo(Math.cos(a3) * rRoot, Math.sin(a3) * rRoot);
    // Root land arc with small intermediate points for smooth circular land
    const nextA0 = base + pitch;
    const midA = (a3 + nextA0) * 0.5;
    shape.lineTo(Math.cos(midA) * rRoot, Math.sin(midA) * rRoot);
  }
  shape.closePath();

  // Center axle hole
  if (holeRadius > 0) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, holeRadius, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }

  // Spoke cutout windows between hub rim and outer rim
  const nSpokes = Math.max(0, Math.round(spokes));
  const rWinInner = holeRadius + 0.22;
  const rWinOuter = radius - toothDepth - 0.16;
  if (nSpokes >= 2 && rWinOuter > rWinInner + 0.08) {
    const sectorPitch = (Math.PI * 2) / nSpokes;
    const rMid = (rWinInner + rWinOuter) * 0.5;
    const barAngle = clamp(spokeWidth / Math.max(0.05, rMid), 0.1, sectorPitch * 0.58);
    const halfSpan = (sectorPitch - barAngle) * 0.5;
    // Keep windows strictly non-overlapping with generous spoke bars
    const half = Math.min(halfSpan, sectorPitch * 0.36);
    const radCorner = Math.min(0.07, (rWinOuter - rWinInner) * 0.22, rWinInner * half * 0.32);
    const innerA = half * (1 - radCorner / Math.max(rWinInner, 0.05));
    const outerA = half * (1 - radCorner / Math.max(rWinOuter, 0.05));

    for (let s = 0; s < nSpokes; s++) {
      const center = (s + 0.5) * sectorPitch;
      const win = new THREE.Path();
      // Outer arc (clockwise = decreasing angle for hole winding)
      const outStart = center + outerA;
      const outEnd = center - outerA;
      win.absarc(0, 0, rWinOuter, outStart, outEnd, true);
      // Bottom-right corner to inner arc start (right end of inner arc)
      win.quadraticCurveTo(
        Math.cos(center - half) * rWinOuter,
        Math.sin(center - half) * rWinOuter,
        Math.cos(center - innerA) * rWinInner,
        Math.sin(center - innerA) * rWinInner
      );
      // Inner arc from negative side back to positive side (increasing angle)
      win.absarc(0, 0, rWinInner, center - innerA, center + innerA, false);
      // Top-left corner back out to outer arc start
      win.quadraticCurveTo(
        Math.cos(center + half) * rWinOuter,
        Math.sin(center + half) * rWinOuter,
        Math.cos(outStart) * rWinOuter,
        Math.sin(outStart) * rWinOuter
      );
      win.closePath();
      shape.holes.push(win);
    }
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeDepth,
    bevelEnabled: safeBevel > 0,
    bevelThickness: safeBevel,
    bevelSize: safeBevel,
    bevelSegments: 2,
    curveSegments: 10,
    steps: 1,
  });

  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const cx = (bb.min.x + bb.max.x) * 0.5;
  const cy = (bb.min.y + bb.max.y) * 0.5;
  const cz = (bb.min.z + bb.max.z) * 0.5;
  geo.translate(-cx, -cy, -cz);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  return geo;
}

export function createGearMesh(opts = {}, material, accentMaterial = null) {
  const group = new THREE.Group();
  const geo = createGearGeometry(opts);
  const mat = material || new THREE.MeshStandardMaterial({
    color: 0x6d8199,
    metalness: 0.75,
    roughness: 0.28,
  });
  const mesh = new THREE.Mesh(geo, mat);
  group.add(mesh);

  const radius = opts.radius ?? 2;
  const thickness = opts.thickness ?? 0.26;
  const toothDepth = opts.toothDepth ?? 0.16;
  if (accentMaterial) {
    const rimRadius = Math.max(0.05, radius - toothDepth - 0.08);
    const ringGeo = new THREE.TorusGeometry(rimRadius, Math.max(0.006, radius * 0.008), 10, 96);
    const frontRing = new THREE.Mesh(ringGeo, accentMaterial);
    frontRing.position.z = thickness * 0.5 + 0.004;
    const backRing = new THREE.Mesh(ringGeo, accentMaterial);
    backRing.position.z = -thickness * 0.5 - 0.004;
    group.add(frontRing, backRing);
  }

  group.userData.radius = radius;
  group.userData.mesh = mesh;
  return group;
}

const _upAxis = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();

export function orientBetween(mesh, a, b) {
  _dir.subVectors(b, a);
  const len = _dir.length();
  mesh.position.set((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5);
  if (len > 1e-6) {
    _dir.multiplyScalar(1 / len);
    mesh.quaternion.setFromUnitVectors(_upAxis, _dir);
  } else {
    mesh.quaternion.identity();
  }
  mesh.scale.set(mesh.scale.x, Math.max(1e-4, len), mesh.scale.z);
  return mesh;
}

export function makeComposer(renderer, scene, camera, {
  width = 1920,
  height = 1080,
  bloomStrength = 0.8,
  bloomRadius = 0.55,
  bloomThreshold = 0.72,
  extraPass = null,
  exposure = 1.05,
} = {}) {
  const maxSamples = renderer.capabilities?.maxSamples ?? 0;
  const samples = Math.min(4, maxSamples || 4);
  const renderTarget = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType,
    samples,
  });
  renderTarget.texture.name = 'YearbookHDR.rt';

  const composer = new EffectComposer(renderer, renderTarget);
  composer.setSize(width, height);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(width, height),
    bloomStrength,
    bloomRadius,
    bloomThreshold
  );
  composer.addPass(bloomPass);

  if (extraPass) composer.addPass(extraPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  if (renderer.toneMappingExposure !== undefined) {
    renderer.toneMappingExposure = exposure;
  }

  return {
    composer,
    bloomPass,
    extraPass,
    render(dt) {
      composer.render(dt);
    },
    setSize(w, h) {
      composer.setSize(w, h);
      bloomPass.setSize(w, h);
    },
    dispose() {
      if (bloomPass && typeof bloomPass.dispose === 'function') bloomPass.dispose();
      if (extraPass && typeof extraPass.dispose === 'function') extraPass.dispose();
      if (renderPass && typeof renderPass.dispose === 'function') renderPass.dispose();
      if (outputPass && typeof outputPass.dispose === 'function') outputPass.dispose();
      composer.renderTarget1?.dispose();
      composer.renderTarget2?.dispose();
      renderTarget.dispose();
      composer.dispose();
    },
  };
}

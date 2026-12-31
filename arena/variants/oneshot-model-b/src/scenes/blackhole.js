import * as THREE from 'three';
import { createHero, animateHero } from '../shared/pelican.js';
import { createLabel3D, setLabelText } from '../shared/label3d.js';
import { brandFamilies } from '../core/i18n.js';
import { clamp, lerp, smooth, easeOut, pulse, mulberry32 } from '../shared/utils.js';

const TAU = Math.PI * 2;
const SPECTRAL_COLORS = [
  '#4d6bfe', '#00d2ff', '#59e3ff', '#2cf2c9', '#ffe29a',
  '#ffbe5c', '#ff8b5c', '#ff5c8a', '#b48bff',
];

function makeBackdrop() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vPos;
      uniform float uTime;
      void main() {
        vec3 d = normalize(vPos);
        float horizonA = d.y * 2.6;
        float horizon = exp(-horizonA * horizonA);
        float vein = sin(d.x * 13.0 + sin(d.z * 9.0) * 2.0 + uTime * 0.015) * 0.5 + 0.5;
        vec3 base = vec3(0.008, 0.016, 0.035);
        vec3 col = base + vec3(0.015, 0.045, 0.075) * horizon * (0.55 + vein * 0.18);
        col += vec3(0.035, 0.018, 0.055) * smoothstep(0.1, 0.9, -d.x) * 0.35;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(95, 32, 20), material);
}

function makeStars(count, seed) {
  const rnd = mulberry32(seed);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const radius = 28 + rnd() * 54;
    const theta = rnd() * TAU;
    const phi = Math.acos(2 * rnd() - 1);
    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.cos(phi);
    positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    color.set(rnd() > 0.82 ? '#ffd59a' : (rnd() > 0.5 ? '#9edfff' : '#c7b5ff'));
    const b = 0.3 + rnd() * 0.7;
    colors[i * 3] = color.r * b;
    colors[i * 3 + 1] = color.g * b;
    colors[i * 3 + 2] = color.b * b;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return new THREE.Points(geometry, new THREE.PointsMaterial({
    size: 0.085, vertexColors: true, transparent: true, opacity: 0.85,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  }));
}

function makeAccretionDisk() {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uIntensity: { value: 1 } },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vLocal;
      void main() {
        vUv = uv;
        vLocal = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vLocal;
      uniform float uTime;
      uniform float uIntensity;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float a = atan(p.y, p.x);
        float inner = smoothstep(0.22, 0.34, r);
        float outer = 1.0 - smoothstep(0.72, 1.0, r);
        float bands = 0.55 + 0.23 * sin(r * 92.0 - uTime * 1.6)
                    + 0.14 * sin(r * 173.0 + a * 5.0 - uTime * 2.2)
                    + 0.08 * sin(a * 31.0 + r * 38.0 + uTime * 0.7);
        float shear = 0.68 + 0.32 * sin(a * 3.0 - r * 18.0 + uTime * 0.22);
        float heat = 1.0 - smoothstep(0.25, 0.98, r);
        vec3 amber = vec3(1.0, 0.39, 0.08);
        vec3 champagne = vec3(1.0, 0.82, 0.46);
        vec3 col = mix(amber, champagne, heat * heat);
        col += vec3(0.22, 0.26, 0.32) * smoothstep(0.76, 0.96, r);
        float alpha = inner * outer * max(0.08, bands) * shear * uIntensity;
        gl_FragColor = vec4(col * (0.72 + heat * 0.55), alpha * 0.74);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.RingGeometry(2.35, 8.2, 192, 12), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.rotation.z = 0.12;
  return mesh;
}

function makePhotonHalo() {
  const group = new THREE.Group();
  const core = new THREE.Mesh(new THREE.SphereGeometry(2.03, 64, 40), new THREE.MeshBasicMaterial({ color: '#010205' }));
  group.add(core);
  for (let i = 0; i < 4; i++) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.14 + i * 0.07, 0.018 + i * 0.006, 8, 160),
      new THREE.MeshBasicMaterial({
        color: i === 0 ? '#fff1c9' : (i < 2 ? '#ffbe5c' : '#c98645'),
        transparent: true, opacity: 0.9 - i * 0.14,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    group.add(ring);
  }
  const arcMaterial = new THREE.MeshBasicMaterial({
    color: '#ffdf9f', transparent: true, opacity: 0.34,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  for (let i = 0; i < 3; i++) {
    const arc = new THREE.Mesh(new THREE.RingGeometry(2.45 + i * 0.26, 2.49 + i * 0.26, 96, 1, i * 1.7, Math.PI * 0.82), arcMaterial);
    arc.position.z = -0.1 - i * 0.05;
    arc.rotation.z = i * 0.9;
    group.add(arc);
  }
  return group;
}

function makeSpectrum() {
  const group = new THREE.Group();
  for (let i = 0; i < 9; i++) {
    const band = new THREE.Group();
    const radius = 7.9 + i * 0.26;
    const color = SPECTRAL_COLORS[i];
    for (let j = 0; j < 3; j++) {
      const points = [];
      const start = j * TAU / 3 + i * 0.17;
      const span = 0.55 + (i % 3) * 0.16;
      for (let k = 0; k <= 72; k++) {
        const a = start + span * k / 72;
        points.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0));
      }
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const material = new THREE.LineBasicMaterial({
        color, transparent: true, opacity: 0.5 - i * 0.018,
        blending: THREE.AdditiveBlending, depthWrite: false,
      });
      band.add(new THREE.Line(geometry, material));
    }
    band.rotation.x = -Math.PI / 2 + 0.08 + i * 0.006;
    band.position.y = 0.03 + i * 0.008;
    group.add(band);
  }
  return group;
}

function makeOrbitSilk() {
  const group = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const points = [];
    const radius = 3.2 + i * 0.72;
    for (let k = 0; k <= 180; k++) {
      const a = k / 180 * TAU;
      points.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a * 2 + i) * 0.018, Math.sin(a) * radius));
    }
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const material = new THREE.LineBasicMaterial({
      color: i % 2 ? '#c68d56' : '#8bbbd1', transparent: true, opacity: 0.12,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    group.add(new THREE.Line(geometry, material));
  }
  return group;
}

function makeGalaxy(seed, innerColor, outerColor) {
  const rnd = mulberry32(seed);
  const count = 1700;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const a = new THREE.Color(innerColor);
  const b = new THREE.Color(outerColor);
  const mixed = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const arm = i % 3;
    const t = Math.pow(rnd(), 0.62);
    const radius = 0.18 + t * 3.3;
    const angle = arm * TAU / 3 + t * 5.4 + (rnd() - 0.5) * (0.22 + t * 0.42);
    const scatter = (rnd() - 0.5) * (0.08 + t * 0.3);
    positions[i * 3] = Math.cos(angle) * radius + scatter;
    positions[i * 3 + 1] = Math.sin(angle) * radius + (rnd() - 0.5) * (0.1 + t * 0.28);
    positions[i * 3 + 2] = (rnd() - 0.5) * (0.12 + t * 0.32);
    mixed.copy(a).lerp(b, t);
    const brightness = 0.45 + rnd() * 0.55;
    colors[i * 3] = mixed.r * brightness;
    colors[i * 3 + 1] = mixed.g * brightness;
    colors[i * 3 + 2] = mixed.b * brightness;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const points = new THREE.Points(geometry, new THREE.PointsMaterial({
    size: 0.065, vertexColors: true, transparent: true, opacity: 0.95,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  const group = new THREE.Group();
  group.add(points);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), new THREE.MeshBasicMaterial({
    color: innerColor, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending,
  }));
  group.add(core);
  return group;
}

function makeInfinityBridge() {
  const rnd = mulberry32(99173);
  const count = 960;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const gold = new THREE.Color('#ffbe5c');
  const cyan = new THREE.Color('#59e3ff');
  const violet = new THREE.Color('#b48bff');
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const a = t * TAU;
    const jitter = (rnd() - 0.5) * (0.1 + Math.sin(a) ** 2 * 0.22);
    positions[i * 3] = Math.sin(a) * 5.5 + jitter;
    positions[i * 3 + 1] = Math.sin(a) * Math.cos(a) * 2.15 + (rnd() - 0.5) * 0.22;
    positions[i * 3 + 2] = (rnd() - 0.5) * 0.36;
    const c = t < 0.5 ? gold.clone().lerp(violet, t * 2) : violet.clone().lerp(cyan, (t - 0.5) * 2);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setDrawRange(0, 0);
  const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.9,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  const group = new THREE.Group();
  group.add(line);
  const points = new THREE.Points(geometry, new THREE.PointsMaterial({
    size: 0.045, vertexColors: true, transparent: true, opacity: 0.8,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  group.add(points);
  group.userData.line = line;
  group.userData.points = points;
  return group;
}

function cameraPose(time) {
  const keys = [
    [0.0, 0.0, 1.9, 9.4, 0, 0.1, 0],
    [1.35, 2.7, 3.1, 12.5, 0, 0.0, 0],
    [2.95, 0.0, 5.8, 21.0, 0, 0.0, 0],
    [5.18, 0.0, 6.8, 25.5, 0, 0.0, 0],
    [7.45, 1.0, 6.2, 23.5, 0, -0.2, 0],
    [10.3, -0.8, 7.8, 21.0, 0, -0.3, -0.5],
    [11.9, 0.0, 10.5, 27.5, 0, 0.1, -3.2],
    [13.1, 0.0, 11.2, 29.5, 0, 0.2, -3.5],
  ];
  let a = keys[0], b = keys[1];
  for (let i = 0; i < keys.length - 1; i++) {
    if (time >= keys[i][0] && time <= keys[i + 1][0]) { a = keys[i]; b = keys[i + 1]; break; }
  }
  const f = smooth((time - a[0]) / Math.max(0.0001, b[0] - a[0]));
  return {
    position: new THREE.Vector3(lerp(a[1], b[1], f), lerp(a[2], b[2], f), lerp(a[3], b[3], f)),
    target: new THREE.Vector3(lerp(a[4], b[4], f), lerp(a[5], b[5], f), lerp(a[6], b[6], f)),
  };
}

export function createScene(ctx) {
  const { data, palette } = ctx;
  const root = new THREE.Group();
  root.visible = false;
  const makeHero = ctx.createHero || createHero;
  const makeLabel = ctx.createLabel3D || createLabel3D;
  const setText = ctx.setLabelText || setLabelText;
  const moveHero = ctx.animateHero || animateHero;

  const backdrop = makeBackdrop();
  root.add(backdrop);
  const stars = makeStars(1450, 7712026);
  root.add(stars);
  const disk = makeAccretionDisk();
  root.add(disk);
  const halo = makePhotonHalo();
  root.add(halo);
  const silk = makeOrbitSilk();
  root.add(silk);
  const spectrum = makeSpectrum();
  root.add(spectrum);

  const hero = makeHero('singularity-skiff');
  hero.visible = false;
  root.add(hero);

  root.add(new THREE.HemisphereLight('#7ea9d8', '#080611', 0.8));
  const coreLight = new THREE.PointLight('#ffbe5c', 85, 35, 2);
  coreLight.position.set(0, 1.2, 1.4);
  root.add(coreLight);
  const blueLight = new THREE.PointLight('#4d6bfe', 36, 30, 2);
  blueLight.position.set(-6, 2, 3);
  root.add(blueLight);

  const families = brandFamilies(data.models || []);
  const FALLBACK_BRAND = { name: '—', pct: 0, total: 0, color: '#8aa4ff' };
  const brandData = [0, 1, 2].map((i) => families[i] || FALLBACK_BRAND);
  const labels = brandData.map((brand, i) => {
    const label = makeLabel('', { fontSize: i === 0 ? 90 : 70, color: brand.color || '#8aa4ff', align: 'center', weight: 800 });
    label.traverse((object) => {
      if (object.material) {
        object.material.depthTest = false;
        object.material.depthWrite = false;
      }
      object.renderOrder = 20;
    });
    label.visible = false;
    root.add(label);
    return label;
  });
  const legend = makeLabel('', { fontSize: 24, color: '#8ca8c7', align: 'center', weight: 500 });
  legend.traverse((object) => { if (object.material) object.material.depthTest = false; object.renderOrder = 20; });
  legend.visible = false;
  root.add(legend);

  const galaxyGold = makeGalaxy(6101, '#ffe29a', '#ff9f43');
  const galaxyViolet = makeGalaxy(6102, '#d7c7ff', '#4d6bfe');
  galaxyGold.position.set(-5.5, -0.25, -4.0);
  galaxyViolet.position.set(5.5, 0.7, -4.0);
  galaxyGold.rotation.z = -0.35;
  galaxyViolet.rotation.z = 0.45;
  galaxyGold.scale.setScalar(0.001);
  galaxyViolet.scale.setScalar(0.001);
  root.add(galaxyGold, galaxyViolet);
  const bridge = makeInfinityBridge();
  bridge.position.z = -3.85;
  bridge.visible = false;
  root.add(bridge);

  let lastTexts = ['', '', ''];
  let lastLegend = '';
  let lastLang = '';

  function update(local) {
    root.visible = true;
    const time = clamp(local, 0, 13.1);
    if (lastLang !== ctx.lang) {
      lastTexts = ['', '', ''];
      lastLegend = '';
      lastLang = ctx.lang;
    }
    const cam = cameraPose(time);
    if (ctx.camera) {
      ctx.camera.position.copy(cam.position);
      ctx.camera.lookAt(cam.target);
      ctx.camera.fov = lerp(52, 46, smooth((time - 1.3) / 2.0));
      ctx.camera.updateProjectionMatrix();
    }

    backdrop.material.uniforms.uTime.value = time;
    stars.rotation.y = time * 0.004;
    stars.rotation.z = Math.sin(time * 0.08) * 0.02;
    disk.material.uniforms.uTime.value = time;
    disk.material.uniforms.uIntensity.value = 0.86 + pulse(time, 1.28, 0.6) * 0.32 + pulse(time, 5.18, 0.45) * 0.16;
    disk.rotation.z = 0.12 + time * 0.018;
    halo.quaternion.copy(ctx.camera?.quaternion || new THREE.Quaternion());
    halo.rotation.z += time * 0.055;
    halo.children.forEach((child, i) => {
      if (i > 0 && child.material) child.material.opacity = (0.88 - i * 0.11) * (0.9 + pulse(time, 1.28, 0.35) * 0.5);
    });
    silk.rotation.y = -time * 0.025;
    spectrum.rotation.y = time * 0.045;
    spectrum.children.forEach((band, i) => {
      band.children.forEach((line) => {
        line.material.opacity = (0.26 + 0.24 * Math.sin(time * 0.75 + i * 0.8) ** 2) * smooth((time - 0.7) / 1.2);
      });
    });
    coreLight.intensity = 70 + pulse(time, 1.28, 0.4) * 70 + pulse(time, 5.18, 0.35) * 25;
    blueLight.position.x = -6 + Math.sin(time * 0.3) * 2;

    hero.visible = time >= 0.15 && time < 1.5;
    if (hero.visible) {
      const p = smooth(time / 1.5);
      hero.position.set(lerp(-5.5, -1.8, p), -0.4 + Math.sin(time * 3) * 0.15, lerp(3, 1.5, p));
      hero.scale.setScalar(0.62);
      hero.rotation.y = -0.8;
      moveHero(hero, time, 'singularity-skiff', { speed: 2.2, motion: 0.8, wheel: time * 8 });
    }

    const pctTexts = brandData.map((brand) => ctx.format.pct(Number(brand.pct || 0), 2));
    const brandTexts = brandData.map((brand, i) => `${brand.name}  ${pctTexts[i]}`);
    const visibility = [
      time >= 0.25,
      time >= 2.95,
      time >= 5.18,
    ];
    const positions = [
      new THREE.Vector3(lerp(0, -6.3, smooth((time - 1.35) / 1.6)), lerp(0.5, 1.2, smooth((time - 1.35) / 1.6)), lerp(4.8, 1.5, smooth((time - 1.35) / 1.6))),
      new THREE.Vector3(lerp(0, 5.9, smooth((time - 4.4) / 1.4)), lerp(2.7, 2.0, smooth((time - 4.4) / 1.4)), lerp(2.0, 0.5, smooth((time - 4.4) / 1.4))),
      new THREE.Vector3(0, lerp(-1.8, -3.0, smooth((time - 6.2) / 1.3)), lerp(1.0, -0.5, smooth((time - 6.2) / 1.3))),
    ];
    labels.forEach((label, i) => {
      label.visible = i < families.length && visibility[i] && time < 11.75;
      if (!label.visible) return;
      if (lastTexts[i] !== brandTexts[i]) {
        setText(label, brandTexts[i]);
        label.traverse((object) => {
          if (object.material) {
            object.material.depthTest = false;
            object.material.depthWrite = false;
          }
          object.renderOrder = 20;
        });
        lastTexts[i] = brandTexts[i];
      }
      label.position.copy(positions[i]);
      label.quaternion.copy(ctx.camera?.quaternion || new THREE.Quaternion());
      const enter = easeOut((time - [0.25, 2.95, 5.18][i]) / 0.5);
      const exit = 1 - smooth((time - 11.1) / 0.65);
      const scale = (i === 0 ? lerp(1.45, 0.92, smooth((time - 1.35) / 1.6)) : 0.92) * enter * exit;
      label.scale.setScalar(Math.max(0.001, scale));
    });

    const legendText = ctx.lang === 'en' ? 'TOP 3 MODEL FAMILIES · SHARE OF DETAILED TOKENS' : 'TOP 3 模型家族 · 详单份额';
    legend.visible = families.length > 0 && time >= 2.95 && time < 11.6;
    if (legend.visible) {
      if (lastLegend !== legendText) {
        setText(legend, legendText);
        legend.traverse((object) => {
          if (object.material) { object.material.depthTest = false; object.material.depthWrite = false; }
          object.renderOrder = 20;
        });
        lastLegend = legendText;
      }
      legend.position.set(0, 4.4, -0.5);
      legend.quaternion.copy(ctx.camera?.quaternion || new THREE.Quaternion());
      legend.scale.setScalar(0.72 * smooth((time - 2.95) / 0.6) * (1 - smooth((time - 11.0) / 0.6)));
    }

    const galaxyIn = smooth((time - 11.45) / 1.35);
    galaxyGold.visible = galaxyViolet.visible = galaxyIn > 0;
    galaxyGold.scale.setScalar(Math.max(0.001, galaxyIn));
    galaxyViolet.scale.setScalar(Math.max(0.001, galaxyIn));
    galaxyGold.rotation.z = -0.35 + time * 0.08;
    galaxyViolet.rotation.z = 0.45 - time * 0.07;
    bridge.visible = time >= 11.9;
    if (bridge.visible) {
      const bridgeProgress = smooth((time - 11.9) / 1.2);
      bridge.userData.line.geometry.setDrawRange(0, Math.floor(961 * bridgeProgress));
      bridge.userData.points.geometry.setDrawRange(0, Math.floor(960 * bridgeProgress));
      bridge.rotation.z = Math.sin(time * 0.5) * 0.015;
    }
    disk.material.uniforms.uIntensity.value *= 1 - galaxyIn * 0.45;
    halo.scale.setScalar(1 - galaxyIn * 0.18);
  }

  function dispose() {
    const walk = (object, insideHero = false) => {
      const heroPart = insideHero || object === hero;
      if (!heroPart) object.geometry?.dispose?.();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => {
        material?.map?.dispose?.();
        material?.dispose?.();
      });
      object.children.forEach((child) => walk(child, heroPart));
    };
    walk(root);
  }

  return { root, update, dispose };
}

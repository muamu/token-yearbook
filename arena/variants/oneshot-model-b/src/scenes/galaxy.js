import * as THREE from 'three';
import { createHero, animateHero } from '../shared/pelican.js';
import { createLabel3D, setLabelText } from '../shared/label3d.js';
import { clamp, lerp, smooth, easeInOut, mulberry32 } from '../shared/utils.js';

const START = 30.35;
const END = 50.41;
const TAU = Math.PI * 2;
const BANDS = [
  { zh: '可见光', en: 'VISIBLE', color: '#ffe3a3' },
  { zh: '紫外', en: 'ULTRAVIOLET', color: '#a98bff' },
  { zh: '红外', en: 'INFRARED', color: '#ff725d' },
  { zh: '射电', en: 'RADIO', color: '#5ee7ff' },
  { zh: 'X 射线', en: 'X-RAY', color: '#e8f5ff' },
];

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d');
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.14, 'rgba(255,255,255,.9)');
  g.addColorStop(0.38, 'rgba(255,255,255,.26)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function spiralGalaxy(rand, count, radius, arms, spin, tint, flatten = 0.24) {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const r = Math.pow(rand(), 0.62) * radius;
    const arm = i % arms;
    const angle = arm / arms * TAU + r * spin + (rand() - 0.5) * (0.35 + r / radius);
    const spread = (0.18 + r * 0.075) * (rand() - 0.5);
    positions[i * 3] = Math.cos(angle) * r + spread;
    positions[i * 3 + 1] = (rand() - 0.5) * radius * flatten * (1 - r / radius * 0.6);
    positions[i * 3 + 2] = Math.sin(angle) * r + spread;
    color.set(tint).lerp(new THREE.Color('#fff1d2'), Math.pow(1 - r / radius, 3) * 0.85);
    color.multiplyScalar(0.42 + rand() * 0.58);
    colors.set([color.r, color.g, color.b], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    size: 0.31, map: null, vertexColors: true, transparent: true,
    opacity: 0.92, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  return new THREE.Points(geometry, material);
}

function ringMesh(radius, color, tube = 0.065) {
  const mesh = new THREE.Mesh(
    new THREE.TorusGeometry(radius, tube, 8, 128),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  return mesh;
}

export function createScene(ctx) {
  const { data, palette, rand, camera } = ctx;
  const format = ctx.format;
  const root = new THREE.Group();
  root.name = 'galaxy';
  root.visible = false;

  const resources = [];
  const own = (item) => { resources.push(item); return item; };
  const glow = own(glowTexture());
  const random = mulberry32(87231);
  const projects = [...(data.projects || [])].sort((a, b) => Number(b.total || 0) - Number(a.total || 0)).slice(0, 3);
  const world = new THREE.Group();
  root.add(world);

  const ambient = new THREE.AmbientLight('#526a9e', 0.75);
  const key = new THREE.PointLight('#ffc975', 48, 90, 2);
  key.position.set(-16, 8, -12);
  const rim = new THREE.PointLight('#786dff', 34, 100, 2);
  rim.position.set(21, -4, -65);
  root.add(ambient, key, rim);

  // A deep star shell gives every camera move real parallax.
  const starCount = 2600;
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  const starColor = new THREE.Color();
  for (let i = 0; i < starCount; i++) {
    const radius = 75 + random() * 160;
    const theta = random() * TAU;
    const phi = Math.acos(random() * 2 - 1);
    starPos.set([radius * Math.sin(phi) * Math.cos(theta), radius * Math.sin(phi) * Math.sin(theta), -70 + radius * Math.cos(phi)], i * 3);
    starColor.set(i % 7 === 0 ? '#ffe5ad' : i % 5 === 0 ? '#a7baff' : '#d5e8ff').multiplyScalar(0.35 + random() * 0.65);
    starCol.set([starColor.r, starColor.g, starColor.b], i * 3);
  }
  const starsGeo = own(new THREE.BufferGeometry());
  starsGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starsGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
  const stars = new THREE.Points(starsGeo, own(new THREE.PointsMaterial({
    size: 0.42, vertexColors: true, transparent: true, opacity: 0.85,
    depthWrite: false, blending: THREE.AdditiveBlending,
  })));
  world.add(stars);

  const host = new THREE.Group();
  host.position.set(-16, 2, -12);
  host.rotation.set(0.28, 0.1, -0.28);
  const hostStars = spiralGalaxy(random, 11500, 14, 2, 0.48, '#83b9ff');
  hostStars.material.map = glow;
  hostStars.material.size = 0.48;
  host.add(hostStars);
  const hostCore = new THREE.Mesh(
    own(new THREE.SphereGeometry(1.35, 24, 16)),
    own(new THREE.MeshBasicMaterial({ color: '#ffd28a', transparent: true, opacity: 0.9 })),
  );
  hostCore.scale.set(1.4, 0.75, 1);
  host.add(hostCore);
  const hostHalo = new THREE.Sprite(own(new THREE.SpriteMaterial({
    map: glow, color: '#ffb85e', transparent: true, opacity: 0.7,
    blending: THREE.AdditiveBlending, depthWrite: false,
  })));
  hostHalo.scale.set(11, 8, 1);
  host.add(hostHalo);
  world.add(host);

  const companion = new THREE.Group();
  companion.position.set(20, -4, -61);
  companion.rotation.set(-0.36, -0.18, 0.38);
  const companionStars = spiralGalaxy(random, 8600, 10.5, 2, -0.54, '#8d7dff');
  companionStars.material.map = glow;
  companionStars.material.size = 0.43;
  companion.add(companionStars);
  const companionCore = new THREE.Mesh(
    own(new THREE.SphereGeometry(1, 24, 16)),
    own(new THREE.MeshBasicMaterial({ color: '#a79cff', transparent: true, opacity: 0.88 })),
  );
  companionCore.scale.set(1.4, 0.8, 1);
  companion.add(companionCore);
  const companionHalo = new THREE.Sprite(own(new THREE.SpriteMaterial({
    map: glow, color: '#776dff', transparent: true, opacity: 0.62,
    blending: THREE.AdditiveBlending, depthWrite: false,
  })));
  companionHalo.scale.set(9, 7, 1);
  companion.add(companionHalo);
  world.add(companion);

  // S-shaped tidal bridge: independent depth layers avoid a flat ribbon.
  const bridgeCount = 3400;
  const bridgePos = new Float32Array(bridgeCount * 3);
  const bridgeCol = new Float32Array(bridgeCount * 3);
  for (let i = 0; i < bridgeCount; i++) {
    const u = random();
    const angle = u * Math.PI;
    const x = lerp(-9, 15, u);
    const y = 1 - u * 5 + Math.sin(angle * 2) * 3.4;
    const z = lerp(-10, -55, u);
    const spread = 0.4 + Math.sin(u * Math.PI) * 2.5;
    bridgePos.set([x + (random() - 0.5) * spread, y + (random() - 0.5) * spread, z + (random() - 0.5) * spread], i * 3);
    starColor.set('#ffcf83').lerp(new THREE.Color('#9a8cff'), u).multiplyScalar(0.5 + random() * 0.5);
    bridgeCol.set([starColor.r, starColor.g, starColor.b], i * 3);
  }
  const bridgeGeo = own(new THREE.BufferGeometry());
  bridgeGeo.setAttribute('position', new THREE.BufferAttribute(bridgePos, 3));
  bridgeGeo.setAttribute('color', new THREE.BufferAttribute(bridgeCol, 3));
  const bridge = new THREE.Points(bridgeGeo, own(new THREE.PointsMaterial({
    size: 0.4, map: glow, vertexColors: true, transparent: true, opacity: 0.86,
    depthWrite: false, blending: THREE.AdditiveBlending,
  })));
  world.add(bridge);

  // Twin polar jets use translucent tapered volumes rather than hard lines.
  const jets = new THREE.Group();
  for (const sign of [-1, 1]) {
    const jet = new THREE.Mesh(
      own(new THREE.CylinderGeometry(0.08, 1.4, 38, 16, 1, true)),
      own(new THREE.MeshBasicMaterial({ color: sign > 0 ? '#78dfff' : '#b69aff', transparent: true, opacity: 0.085, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })),
    );
    jet.rotation.z = sign * 0.34;
    jet.position.set(sign * 6.2, sign * 18.5, -5);
    jets.add(jet);
    const filament = ringMesh(0.13, sign > 0 ? '#8deaff' : '#c1a7ff', 0.025);
    filament.rotation.x = Math.PI / 2;
    filament.scale.y = 15;
    filament.rotation.z = sign * 0.34;
    filament.position.copy(jet.position);
    jets.add(filament);
  }
  host.add(jets);

  const portals = [];
  const portalColors = ['#ffc66d', '#79e7ff', '#bd9aff'];
  const portalAnchors = [
    new THREE.Vector3(-4, 1.5, -43),
    new THREE.Vector3(7, -3, -78),
    new THREE.Vector3(27, 2, -111),
  ];
  for (let i = 0; i < 3; i++) {
    const group = new THREE.Group();
    group.position.copy(portalAnchors[i]);
    const radius = 5.2;
    group.add(ringMesh(radius, portalColors[i], 0.11), ringMesh(radius * 0.88, portalColors[i], 0.025));
    const ticks = new THREE.Group();
    for (let j = 0; j < 24; j++) {
      const tick = new THREE.Mesh(
        own(new THREE.BoxGeometry(0.06, j % 3 === 0 ? 0.55 : 0.26, 0.05)),
        own(new THREE.MeshBasicMaterial({ color: portalColors[i], transparent: true, opacity: 0.76, blending: THREE.AdditiveBlending })),
      );
      const a = j / 24 * TAU;
      tick.position.set(Math.cos(a) * radius * 1.08, Math.sin(a) * radius * 1.08, 0);
      tick.rotation.z = a - Math.PI / 2;
      ticks.add(tick);
    }
    group.add(ticks);
    const veil = new THREE.Mesh(
      own(new THREE.CircleGeometry(radius * 0.86, 64)),
      own(new THREE.MeshBasicMaterial({ color: portalColors[i], transparent: true, opacity: 0.055, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })),
    );
    group.add(veil);
    const project = projects[i] || { name: '—', total: 0 };
    const label = createLabel3D(format.projectName(project.name), { color: '#fff1d2', fontSize: 38 });
    label.position.set(0, -7.2, 0.2);
    label.scale.multiplyScalar(0.72);
    const value = createLabel3D(format.tokenAuto(Number(project.total || 0)), { color: portalColors[i], fontSize: 48 });
    value.position.set(0, -8.65, 0.2);
    value.scale.multiplyScalar(0.76);
    const rank = createLabel3D(`0${i + 1}`, { color: portalColors[i], fontSize: 26 });
    rank.position.set(0, 7.4, 0);
    rank.scale.multiplyScalar(0.7);
    group.add(label, value, rank);
    world.add(group);
    portals.push({ group, ticks, veil, label, value, rank, color: portalColors[i] });
  }

  // The spectrum plaque is an actual camera-relative 3D assembly.
  const plaque = new THREE.Group();
  const plaqueBack = new THREE.Mesh(
    own(new THREE.BoxGeometry(7.8, 1.8, 0.18)),
    own(new THREE.MeshStandardMaterial({ color: '#10182c', metalness: 0.7, roughness: 0.3, transparent: true, opacity: 0.92 })),
  );
  plaque.add(plaqueBack);
  const bandTitle = createLabel3D('', { color: '#ffe5ad', fontSize: 30 });
  bandTitle.position.set(-1.2, 0.25, 0.14);
  bandTitle.scale.multiplyScalar(0.55);
  const bandSub = createLabel3D('SPECTRAL FILTER', { color: '#9eb9df', fontSize: 19 });
  bandSub.position.set(-1.2, -0.38, 0.14);
  bandSub.scale.multiplyScalar(0.5);
  const bandNumber = createLabel3D('1 / 5', { color: '#ffffff', fontSize: 22 });
  bandNumber.position.set(2.55, 0, 0.15);
  bandNumber.scale.multiplyScalar(0.5);
  plaque.add(bandTitle, bandSub, bandNumber);
  plaque.visible = false;
  root.add(plaque);

  const hero = createHero('astral-starboard');
  root.add(hero);
  const heroGlow = new THREE.PointLight('#ffe0a0', 8, 16, 2);
  hero.add(heroGlow);

  // Deterministic tide of stardust used for the sea-ridge match cut.
  const ridgeCount = 1600;
  const ridgePos = new Float32Array(ridgeCount * 3);
  const ridgeSeeds = [];
  for (let i = 0; i < ridgeCount; i++) {
    ridgeSeeds.push({ x: (random() - 0.5) * 85, z: 4 + random() * 34, phase: random() * TAU, lift: random() * 4.2 });
  }
  const ridgeGeo = own(new THREE.BufferGeometry());
  ridgeGeo.setAttribute('position', new THREE.BufferAttribute(ridgePos, 3));
  const ridgeMaterial = own(new THREE.PointsMaterial({
    color: '#67f5d2', size: 0.42, map: glow, transparent: true, opacity: 0,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  const ridge = new THREE.Points(ridgeGeo, ridgeMaterial);
  world.add(ridge);

  let lastBand = -1;
  let lastLang = '';
  const target = new THREE.Vector3();
  const cameraPos = new THREE.Vector3();
  const look = new THREE.Vector3();

  function refreshText(lang) {
    const activeLang = lang || ctx.lang;
    portals.forEach((portal, i) => {
      const project = projects[i] || { name: '—', total: 0 };
      setLabelText(portal.label, format.projectName(project.name));
      setLabelText(portal.value, format.tokenAuto(Number(project.total || 0)));
    });
    const band = BANDS[lastBand < 0 ? 0 : lastBand];
    setLabelText(bandTitle, activeLang === 'en' ? band.en : band.zh, { color: band.color });
    setLabelText(bandSub, activeLang === 'en' ? 'SPECTRAL FILTER' : '五波段观测');
    lastLang = activeLang;
  }

  function update(local, global) {
    const t = Number(local) || 0;
    const g = Number.isFinite(global) ? global : START + t;
    root.visible = true;
    if (lastLang !== ctx.lang) refreshText(ctx.lang);

    host.rotation.y = 0.1 + t * 0.018;
    companion.rotation.y = -0.18 - t * 0.024;
    stars.rotation.y = t * 0.0025;
    bridge.rotation.x = Math.sin(t * 0.12) * 0.035;
    jets.rotation.y = t * 0.035;
    hostCore.scale.setScalar(1 + Math.sin(t * 1.8) * 0.035);
    companionCore.scale.setScalar(1 + Math.sin(t * 1.5 + 2) * 0.04);

    const portalStart = 3.8;
    const portalDuration = 3.8;
    let cameraMode = 'approach';
    if (t >= portalStart && t < portalStart + portalDuration * 3) {
      const p = (t - portalStart) / portalDuration;
      const index = Math.min(2, Math.floor(p));
      const u = clamp(p - index);
      const anchor = portalAnchors[index];
      cameraMode = ['dive-orbit', 'first-person', 'wing-pull'][index];
      if (index === 0) {
        const a = lerp(-0.85, Math.PI * 0.62, easeInOut(u));
        cameraPos.set(anchor.x + Math.cos(a) * lerp(13, 2.2, u), anchor.y + lerp(7, 0.2, u) + Math.sin(u * Math.PI) * 2.1, anchor.z + Math.sin(a) * lerp(10, 1.2, u));
        look.copy(anchor);
        hero.position.set(anchor.x + Math.cos(a + 0.45) * 7.2, anchor.y + Math.sin(a + 0.45) * 3.5, anchor.z + 2.5);
        hero.rotation.set(0.08, -a - 0.5, -0.22);
      } else if (index === 1) {
        const z = lerp(anchor.z + 14, anchor.z - 12, smooth(u));
        cameraPos.set(anchor.x + Math.sin(u * Math.PI) * 0.45, anchor.y + Math.sin(u * TAU) * 0.28, z);
        look.set(anchor.x, anchor.y, anchor.z - 24);
        hero.position.set(anchor.x - 0.7, anchor.y - 1.05, z - 4.2);
        hero.rotation.set(0, Math.PI, Math.sin(t * 2.4) * 0.08);
      } else {
        const side = lerp(18, 31, smooth(u));
        cameraPos.set(anchor.x + side, anchor.y + lerp(3.5, 8, u), anchor.z + lerp(8, 30, u));
        look.copy(anchor);
        hero.position.set(anchor.x + lerp(2, -7, u), anchor.y + Math.sin(u * Math.PI) * 1.6, anchor.z + lerp(1, 6, u));
        hero.rotation.set(0.1, -Math.PI / 2 - 0.25 * u, -0.14);
      }
      const active = portals[index];
      active.ticks.rotation.z = t * (index % 2 ? -0.7 : 0.7);
      active.group.scale.setScalar(1 + Math.sin(u * Math.PI) * 0.06);
      portals.forEach((portal, j) => {
        const focus = j === index ? 1 : 0.28;
        portal.veil.material.opacity = focus * (0.045 + (j === index ? Math.sin(u * Math.PI) * 0.08 : 0));
        const opacity = j === index ? 1 : 0.38;
        for (const label of [portal.label, portal.value]) {
          for (const layer of label.userData.layers || []) layer.material.opacity = opacity;
        }
      });
    } else if (t < portalStart) {
      const u = smooth(t / portalStart);
      cameraPos.set(lerp(-27, -12, u), lerp(8, 4, u), lerp(8, -25, u));
      look.set(lerp(-16, -4, u), 1, lerp(-12, -43, u));
      hero.position.set(cameraPos.x + 4.8, cameraPos.y - 2.6, cameraPos.z - 7);
      hero.rotation.set(0, 0, -0.12);
      portals.forEach((portal) => { portal.veil.material.opacity = 0.04; });
    } else {
      const u = clamp((t - 15.2) / 4.86);
      cameraPos.set(lerp(20, 3, smooth(u)), lerp(6, 1.5, u), lerp(-82, -35, smooth(u)));
      look.set(-3, -1, -20);
      hero.position.set(lerp(17, -3, smooth(u)), -1.8 + Math.sin(t * 1.8) * 0.5, lerp(-74, -42, u));
      hero.rotation.set(0, Math.PI / 2 + 0.2, -0.15);
      portals.forEach((portal) => { portal.veil.material.opacity = 0.025; });
    }
    cameraMode = cameraMode || 'approach';
    void cameraMode;
    animateHero(hero, t, 'astral-starboard');
    if (hero.position && cameraPos) hero.position.add(new THREE.Vector3(0, Math.sin(t * 2.2) * 0.08, 0));

    // Five discrete wavelength grades, each held for 0.48 seconds.
    const spectrumStart = 15.85;
    const spectrum = clamp((t - spectrumStart) / 2.4);
    const band = t >= spectrumStart && t <= spectrumStart + 2.4 ? Math.min(4, Math.floor(spectrum * 5)) : -1;
    plaque.visible = band >= 0;
    if (band >= 0) {
      if (band !== lastBand) {
        lastBand = band;
        refreshText(ctx.lang);
      }
      const info = BANDS[band];
      const grade = new THREE.Color(info.color);
      ambient.color.set('#526a9e').lerp(grade, 0.34);
      key.color.set('#ffc975').lerp(grade, 0.6);
      rim.color.set('#786dff').lerp(grade, 0.42);
      hostStars.material.color.set('#ffffff').lerp(grade, 0.24);
      companionStars.material.color.set('#ffffff').lerp(grade, 0.24);
      plaqueBack.material.emissive = new THREE.Color(info.color).multiplyScalar(0.08);
      plaque.position.copy(camera.position).add(new THREE.Vector3(4.25, 2.05, -8).applyQuaternion(camera.quaternion));
      plaque.quaternion.copy(camera.quaternion);
      plaque.scale.setScalar(0.82 + Math.sin(spectrum * Math.PI) * 0.03);
    } else {
      ambient.color.set('#526a9e');
      key.color.set('#ffc975');
      rim.color.set('#786dff');
      hostStars.material.color.set('#ffffff');
      companionStars.material.color.set('#ffffff');
    }

    // Last 1.2 seconds dissolve the tidal tail into an emerald wave ridge.
    const cut = smooth((t - 18.86) / 1.2);
    ridgeMaterial.opacity = cut * 0.82;
    ridge.visible = cut > 0;
    if (ridge.visible) {
      const positions = ridgeGeo.attributes.position.array;
      for (let i = 0; i < ridgeCount; i++) {
        const s = ridgeSeeds[i];
        const y = -4.8 + s.lift * cut + Math.sin(s.x * 0.15 + t * 1.2) * 1.2 * cut;
        positions[i * 3] = s.x;
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = s.z + Math.sin(s.phase + t) * 0.4;
      }
      ridgeGeo.attributes.position.needsUpdate = true;
      bridge.material.opacity = 0.86 * (1 - cut * 0.72);
    }
    if (cut > 0) {
      target.set(0, -3.2, 18);
      cameraPos.lerp(new THREE.Vector3(0, 2.2, -5), cut);
      look.lerp(target, cut);
    }

    camera.position.copy(cameraPos);
    camera.lookAt(look);
    camera.updateMatrixWorld();
  }

  function dispose() {
    root.traverse((object) => {
      if (object.geometry) object.geometry.dispose();
      if (object.material) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => material.dispose());
      }
    });
    resources.forEach((resource) => resource.dispose?.());
    root.clear();
  }

  return { root, update, dispose };
}

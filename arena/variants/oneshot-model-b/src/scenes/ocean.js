import * as THREE from 'three';
import { createHero, animateHero } from '../shared/pelican.js';
import { createLabel3D, setLabelText } from '../shared/label3d.js';
import { clamp, lerp, smooth, easeInOut, mulberry32 } from '../shared/utils.js';

const START = 50.41;
const END = 67.25;
const TAU = Math.PI * 2;

const oceanVertex = /* glsl */`
  uniform float uTime;
  uniform float uFreeze;
  varying vec3 vWorld;
  varying float vHeight;
  varying vec2 vSlope;
  varying float vCrest;

  float wave(vec2 p, vec2 dir, float freq, float speed, float amp) {
    return sin(dot(p, dir) * freq + uTime * speed) * amp;
  }
  void main() {
    vec3 p = position;
    vec2 xz = p.xz;
    float amp = 1.0 - uFreeze * 0.96;
    float h = 0.0;
    vec2 slope = vec2(0.0);
    vec2 d1 = normalize(vec2(1.0, 0.34));
    vec2 d2 = normalize(vec2(-0.48, 1.0));
    vec2 d3 = normalize(vec2(0.82, -0.72));
    h += wave(xz, d1, 0.30, 1.05, 0.74);
    h += wave(xz, d2, 0.46, 1.35, 0.42);
    h += wave(xz, d3, 0.74, 1.75, 0.20);
    h += sin(xz.x * 0.13 + xz.y * 0.19 + uTime * 0.62) * 0.38;
    slope += d1 * cos(dot(xz, d1) * 0.30 + uTime * 1.05) * 0.74 * 0.30;
    slope += d2 * cos(dot(xz, d2) * 0.46 + uTime * 1.35) * 0.42 * 0.46;
    slope += d3 * cos(dot(xz, d3) * 0.74 + uTime * 1.75) * 0.20 * 0.74;
    p.y += h * amp;
    vec4 world = modelMatrix * vec4(p, 1.0);
    vWorld = world.xyz;
    vHeight = h;
    vSlope = slope * amp;
    vCrest = smoothstep(0.35, 1.35, h) * amp;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const oceanFragment = /* glsl */`
  uniform float uTime;
  uniform float uFreeze;
  uniform vec3 uMoon;
  varying vec3 vWorld;
  varying float vHeight;
  varying vec2 vSlope;
  varying float vCrest;

  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorld);
    vec3 n = normalize(vec3(-vSlope.x, 1.0, -vSlope.y));
    float fresnel = pow(max(1.0 - dot(n, viewDir), 1e-4), 3.0);
    float facet = sin(vWorld.x * 0.66 + vWorld.z * 0.38 + vHeight * 4.0) * 0.5 + 0.5;
    float facet2 = sin(vWorld.z * 0.84 - vWorld.x * 0.21 - uTime * 0.7) * 0.5 + 0.5;
    vec3 deep = vec3(0.012, 0.025, 0.085);
    vec3 indigo = vec3(0.035, 0.075, 0.22);
    vec3 cyan = vec3(0.04, 0.52, 0.58);
    vec3 violet = vec3(0.27, 0.16, 0.48);
    vec3 color = mix(deep, indigo, 0.38 + vHeight * 0.22);
    color = mix(color, cyan, smoothstep(0.62, 1.0, facet) * (0.08 + vCrest * 0.28));
    color = mix(color, violet, smoothstep(0.72, 1.0, facet2) * vCrest * 0.38);
    color += vec3(0.10, 0.26, 0.32) * fresnel * 0.55;
    vec3 halfDir = normalize(normalize(uMoon - vWorld) + viewDir);
    float spec = pow(max(dot(n, halfDir), 1e-4), 92.0);
    float broad = pow(max(dot(n, halfDir), 1e-4), 12.0);
    color += vec3(0.74, 0.85, 1.0) * spec * 0.78;
    color += vec3(0.17, 0.29, 0.46) * broad * 0.24;
    float streakX = (vWorld.x - 4.0) / 2.8;
    float streak = exp(-streakX * streakX) * smoothstep(-90.0, -15.0, vWorld.z);
    color += vec3(0.18, 0.31, 0.48) * streak * (0.12 + spec * 0.7);
    color = mix(color, vec3(0.22, 0.35, 0.50), uFreeze * 0.68);
    float fog = smoothstep(65.0, 130.0, length(vWorld.xz - cameraPosition.xz));
    color = mix(color, vec3(0.018, 0.035, 0.09), fog * 0.8);
    gl_FragColor = vec4(color, 1.0);
  }
`;

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d');
  const gradient = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.25, 'rgba(255,255,255,.7)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = gradient;
  c.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeFin(shape, color, depth = 0.12) {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelSegments: 2, steps: 1,
    bevelSize: 0.11, bevelThickness: 0.1, curveSegments: 12,
  });
  geometry.translate(0, 0, -depth / 2);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    color, roughness: 0.38, metalness: 0.18, side: THREE.DoubleSide,
  }));
  return mesh;
}

function makeWhale() {
  const group = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: '#152a43', roughness: 0.34, metalness: 0.24 });
  const belly = new THREE.MeshStandardMaterial({ color: '#8097a9', roughness: 0.48, metalness: 0.06 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), skin);
  body.scale.set(3.0, 2.55, 7.6);
  group.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), skin);
  head.scale.set(2.75, 2.25, 3.7);
  head.position.set(0, 0.15, -5.4);
  group.add(head);

  const jaw = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 18, 0, TAU, Math.PI * 0.48, Math.PI * 0.52), belly);
  jaw.scale.set(2.48, 1.65, 4.8);
  jaw.position.set(0, -0.7, -4.9);
  group.add(jaw);

  const dorsalShape = new THREE.Shape();
  dorsalShape.moveTo(-0.6, 0);
  dorsalShape.quadraticCurveTo(-0.1, 1.9, 0.65, 0.35);
  dorsalShape.quadraticCurveTo(1.3, 0, 0.6, 0);
  const dorsal = makeFin(dorsalShape, '#172d46', 0.18);
  dorsal.rotation.y = Math.PI / 2;
  dorsal.rotation.z = -0.2;
  dorsal.position.set(0, 2.1, 2.0);
  group.add(dorsal);

  for (const side of [-1, 1]) {
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0);
    finShape.bezierCurveTo(side * 2.2, -0.3, side * 7.2, -1.8, side * 8.0, -0.6);
    finShape.bezierCurveTo(side * 5.8, 0.5, side * 2.2, 1.3, 0, 0.6);
    finShape.closePath();
    const fin = makeFin(finShape, side < 0 ? '#1c3550' : '#203b57', 0.16);
    fin.rotation.x = Math.PI / 2;
    fin.rotation.z = side < 0 ? 0.12 : -0.24;
    fin.position.set(side * 2.0, -1.2, -2.4);
    group.add(fin);
  }

  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0.2);
  tailShape.bezierCurveTo(-1.7, 1.2, -5.8, 2.8, -6.4, 1.1);
  tailShape.bezierCurveTo(-4.6, 0.25, -2.3, -0.2, 0, -0.45);
  tailShape.bezierCurveTo(2.3, -0.2, 4.6, 0.25, 6.4, 1.1);
  tailShape.bezierCurveTo(5.8, 2.8, 1.7, 1.2, 0, 0.2);
  const flukes = makeFin(tailShape, '#1b334d', 0.22);
  flukes.rotation.x = -Math.PI / 2;
  flukes.position.set(0, 0, 7.2);
  group.add(flukes);

  const pleatMaterial = new THREE.LineBasicMaterial({ color: '#9ab4c4', transparent: true, opacity: 0.55 });
  for (let i = 0; i < 9; i++) {
    const points = [];
    const x = (i - 4) * 0.42;
    for (let j = 0; j <= 18; j++) {
      const z = lerp(-7.1, -0.3, j / 18);
      const width = 1 - Math.pow((z + 3.7) / 4.4, 2);
      points.push(new THREE.Vector3(x * Math.max(0.12, width), -1.58 - Math.sin(j / 18 * Math.PI) * 0.62, z));
    }
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), pleatMaterial));
  }

  const eyeMaterial = new THREE.MeshBasicMaterial({ color: '#05080d' });
  const glintMaterial = new THREE.MeshBasicMaterial({ color: '#d5f4ff' });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), eyeMaterial);
    eye.position.set(side * 2.35, 0.55, -6.4);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), glintMaterial);
    glint.position.set(side * 2.42, 0.6, -6.48);
    group.add(eye, glint);
  }
  return group;
}

function makeRipple(color, segments = 160) {
  const points = [];
  for (let i = 0; i < segments; i++) {
    const a = i / segments * TAU;
    const r = 1 + 0.014 * Math.cos(a * 12) + 0.008 * Math.sin(a * 20);
    points.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
  }
  return new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
}

export function createScene(ctx) {
  const { data, format, camera } = ctx;
  const root = new THREE.Group();
  root.name = 'ocean';
  root.visible = false;
  const world = new THREE.Group();
  root.add(world);
  const random = mulberry32(440621);
  const resources = [];
  const own = (item) => { resources.push(item); return item; };
  const glow = own(glowTexture());

  const ambient = new THREE.HemisphereLight('#7799d8', '#071026', 1.25);
  const moonLight = new THREE.DirectionalLight('#b9d7ff', 2.2);
  moonLight.position.set(12, 28, -45);
  const cyanRim = new THREE.PointLight('#41d8d6', 16, 40, 2);
  cyanRim.position.set(-8, 4, -8);
  root.add(ambient, moonLight, cyanRim);

  const moon = new THREE.Mesh(
    own(new THREE.SphereGeometry(3.6, 32, 24)),
    own(new THREE.MeshBasicMaterial({ color: '#c6d9ed', fog: false })),
  );
  moon.position.set(18, 23, -95);
  world.add(moon);
  const moonHalo = new THREE.Sprite(own(new THREE.SpriteMaterial({
    map: glow, color: '#7fa9d9', transparent: true, opacity: 0.3,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  })));
  moonHalo.position.copy(moon.position);
  moonHalo.scale.set(26, 26, 1);
  world.add(moonHalo);

  const oceanGeometry = own(new THREE.PlaneGeometry(240, 230, 150, 140));
  oceanGeometry.rotateX(-Math.PI / 2);
  const oceanMaterial = own(new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uFreeze: { value: 0 },
      uMoon: { value: moon.position.clone() },
    },
    vertexShader: oceanVertex, fragmentShader: oceanFragment,
    side: THREE.DoubleSide,
  }));
  const ocean = new THREE.Mesh(oceanGeometry, oceanMaterial);
  ocean.position.set(0, -0.1, -40);
  world.add(ocean);

  // Moon path and broken silver glints add depth below the hero.
  const glintCount = 320;
  const glintPos = new Float32Array(glintCount * 3);
  const glintSeeds = [];
  for (let i = 0; i < glintCount; i++) {
    glintSeeds.push({ x: 4 + (random() - 0.5) * 8, z: -5 - random() * 78, phase: random() * TAU });
  }
  const glintGeo = own(new THREE.BufferGeometry());
  glintGeo.setAttribute('position', new THREE.BufferAttribute(glintPos, 3));
  const glintMat = own(new THREE.PointsMaterial({
    color: '#a9d5ef', size: 0.22, map: glow, transparent: true, opacity: 0.52,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  const glints = new THREE.Points(glintGeo, glintMat);
  world.add(glints);

  const sprayCount = 520;
  const sprayPos = new Float32Array(sprayCount * 3);
  const sprayCol = new Float32Array(sprayCount * 3);
  const spraySeeds = [];
  const sprayColor = new THREE.Color();
  for (let i = 0; i < sprayCount; i++) {
    spraySeeds.push({ a: random() * TAU, speed: 2 + random() * 8, lift: 3 + random() * 13, delay: random() * 0.65, size: random() });
    sprayColor.set(i % 4 === 0 ? '#9be9ed' : '#d7efff').multiplyScalar(0.5 + random() * 0.5);
    sprayCol.set([sprayColor.r, sprayColor.g, sprayColor.b], i * 3);
  }
  const sprayGeo = own(new THREE.BufferGeometry());
  sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3));
  sprayGeo.setAttribute('color', new THREE.BufferAttribute(sprayCol, 3));
  const sprayMat = own(new THREE.PointsMaterial({
    size: 0.38, map: glow, vertexColors: true, transparent: true, opacity: 0,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  const spray = new THREE.Points(sprayGeo, sprayMat);
  world.add(spray);

  const foamRings = [];
  for (let i = 0; i < 4; i++) {
    const ring = new THREE.Mesh(
      own(new THREE.TorusGeometry(1, 0.035 + i * 0.008, 6, 96)),
      own(new THREE.MeshBasicMaterial({ color: i % 2 ? '#a4e4e7' : '#e2f4ff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(7, 0.18 + i * 0.025, -25);
    world.add(ring);
    foamRings.push(ring);
  }

  const wake = [];
  for (let i = 0; i < 9; i++) {
    const ring = makeRipple('#79d9d9', 72);
    ring.material.opacity = 0.18;
    ring.scale.setScalar(1.4 + i * 1.25);
    ring.position.set(-8, 0.2 + i * 0.015, -9 + i * 2.2);
    world.add(ring);
    wake.push(ring);
  }

  const hero = createHero('surfboard');
  world.add(hero);
  const heroLight = new THREE.PointLight('#bceeff', 7, 15, 2);
  hero.add(heroLight);

  const whale = makeWhale();
  whale.scale.setScalar(1.25);
  world.add(whale);
  const whaleRim = new THREE.PointLight('#69cfe4', 18, 22, 2);
  whale.add(whaleRim);

  const facts = data.facts || {};
  const streakGroup = new THREE.Group();
  streakGroup.position.set(-14, 6.5, -28);
  const streakValue = createLabel3D(format.int(facts.streakDays), { color: '#8cf5dc', fontSize: 72 });
  streakValue.scale.multiplyScalar(0.72);
  const streakUnit = createLabel3D('', { color: '#d7e9f3', fontSize: 26 });
  streakUnit.position.set(0, -2.4, 0);
  streakUnit.scale.multiplyScalar(0.66);
  streakGroup.add(streakValue, streakUnit);
  world.add(streakGroup);

  const peakGroup = new THREE.Group();
  peakGroup.position.set(13, 8, -32);
  const peakDate = createLabel3D(format.dateShort(facts.peakDay || ''), { color: '#ffe0a0', fontSize: 28 });
  peakDate.scale.multiplyScalar(0.68);
  const peakValue = createLabel3D(format.tokenAuto(Number(facts.peakDayTotal || 0)), { color: '#fff0cf', fontSize: 58 });
  peakValue.position.set(0, -2, 0);
  peakValue.scale.multiplyScalar(0.7);
  const peakCalls = createLabel3D(`${format.int(facts.peakDayCalls)} ${ctx.lang === 'en' ? 'calls' : '次'}`, { color: '#a7dce9', fontSize: 24 });
  peakCalls.position.set(0, -4, 0);
  peakCalls.scale.multiplyScalar(0.66);
  peakGroup.add(peakDate, peakValue, peakCalls);
  world.add(peakGroup);

  // Frozen concentric guilloche waves anticipate the clockwork bezel.
  const iceGroup = new THREE.Group();
  iceGroup.position.set(0, 0.4, -31);
  const iceRings = [];
  for (let i = 0; i < 22; i++) {
    const ring = makeRipple(i % 5 === 0 ? '#d5ecf7' : '#82b9cf', 180);
    ring.material.opacity = 0;
    iceGroup.add(ring);
    iceRings.push(ring);
  }
  const spokes = new THREE.Group();
  for (let i = 0; i < 60; i++) {
    const a = i / 60 * TAU;
    const geometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(Math.cos(a) * 3.2, 0, Math.sin(a) * 3.2),
      new THREE.Vector3(Math.cos(a) * 3.6, 0, Math.sin(a) * 3.6),
    ]);
    spokes.add(new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: '#b8d6e5', transparent: true, opacity: 0 })));
  }
  iceGroup.add(spokes);
  world.add(iceGroup);

  let lastLang = '';
  const cameraPos = new THREE.Vector3();
  const look = new THREE.Vector3();
  const breachStart = 61.55;
  const breachEnd = 66.01;

  function refreshText(lang) {
    setLabelText(streakUnit, lang === 'en' ? 'DAY STREAK' : '天连续出发');
    setLabelText(peakDate, format.dateShort(facts.peakDay || ''));
    setLabelText(peakValue, format.tokenAuto(Number(facts.peakDayTotal || 0)));
    setLabelText(peakCalls, `${format.int(facts.peakDayCalls)} ${lang === 'en' ? 'calls' : '次'}`);
    lastLang = lang;
  }

  function update(local, global) {
    const t = Number(local) || 0;
    const g = Number.isFinite(global) ? global : START + t;
    root.visible = true;
    if (lastLang !== ctx.lang) refreshText(ctx.lang);

    const freeze = smooth((g - 66.05) / 1.2);
    oceanMaterial.uniforms.uTime.value = t;
    oceanMaterial.uniforms.uFreeze.value = freeze;
    glintMat.opacity = 0.5 * (1 - freeze);
    ambient.intensity = lerp(1.25, 1.0, freeze);
    moonLight.intensity = lerp(2.2, 1.45, freeze);

    // One long lateral dolly, rising into the breach, then settling over ice.
    if (t < 6.3) {
      const u = smooth(t / 6.3);
      cameraPos.set(lerp(-4, -16, u), lerp(5.6, 4.4, u), lerp(10, -2, u));
      look.set(-8, 1.8, -23);
    } else if (t < 11.14) {
      const u = smooth((t - 6.3) / 4.84);
      cameraPos.set(lerp(-16, -12, u), lerp(4.4, 5.8, u), lerp(-2, -9, u));
      look.set(lerp(-7, 3, u), 2.4, -27);
    } else if (t < 15.6) {
      const u = clamp((t - 11.14) / (15.6 - 11.14));
      cameraPos.set(lerp(-12, 1, easeInOut(u)), 5.8 + Math.sin(u * Math.PI) * 2.7, lerp(-9, -16, u));
      look.set(7, lerp(3, 7, Math.sin(u * Math.PI)), -27);
    } else {
      const u = smooth((t - 15.6) / 1.24);
      cameraPos.set(lerp(1, 0, u), lerp(8.2, 17, u), lerp(-16, -17, u));
      look.set(lerp(7, 0, u), lerp(5, 0, u), -31);
    }

    const surfT = g - START;
    hero.position.set(-9 + Math.sin(surfT * 0.28) * 1.6, 1.05 + Math.sin(surfT * 1.7) * 0.34, -12 - surfT * 0.8);
    hero.rotation.set(Math.sin(surfT * 1.4) * 0.08, -0.38 + Math.sin(surfT * 0.32) * 0.16, Math.sin(surfT * 1.8) * 0.13);
    animateHero(hero, t, 'surfboard');

    // Breach is an analytic ballistic arc, visible continuously from 58.4s.
    const emerge = smooth((g - 58.4) / 3.15);
    const flight = clamp((g - breachStart) / (breachEnd - breachStart));
    let whaleY;
    let whaleZ;
    let whalePitch;
    if (g < breachStart) {
      whaleY = lerp(-13, -1.6, emerge);
      whaleZ = lerp(-38, -27, emerge);
      whalePitch = lerp(-0.12, -0.58, emerge);
    } else if (g <= breachEnd) {
      whaleY = -1.6 + Math.sin(flight * Math.PI) * 17;
      whaleZ = lerp(-27, -22, flight);
      whalePitch = -0.58 + flight * 1.28;
    } else {
      whaleY = lerp(-1.6, -15, smooth((g - breachEnd) / 1.2));
      whaleZ = -22;
      whalePitch = 0.7;
    }
    whale.position.set(7 + Math.sin(flight * Math.PI) * 1.8, whaleY, whaleZ);
    whale.rotation.set(whalePitch, -0.22, Math.sin(flight * Math.PI) * -0.22);
    whale.visible = g < breachEnd + 1.25;
    whaleRim.intensity = 12 + Math.sin(flight * Math.PI) * 8;

    // Spray is emitted at both the launch and the landing, never accumulated.
    const launchAge = g - breachStart;
    const impactAge = g - (breachEnd - 0.28);
    const activeAge = launchAge >= 0 && launchAge < 2.5 ? launchAge : impactAge;
    const impact = activeAge === impactAge && impactAge >= 0 && impactAge < 2.5;
    const visibleSpray = activeAge >= 0 && activeAge < 2.5;
    spray.visible = visibleSpray;
    sprayMat.opacity = visibleSpray ? (1 - clamp(activeAge / 2.5)) * 0.86 : 0;
    if (visibleSpray) {
      const originZ = impact ? -22 : -27;
      const positions = sprayGeo.attributes.position.array;
      for (let i = 0; i < sprayCount; i++) {
        const s = spraySeeds[i];
        const age = Math.max(0, activeAge - s.delay);
        const radius = s.speed * age;
        positions[i * 3] = 7 + Math.cos(s.a) * radius;
        positions[i * 3 + 1] = Math.max(0.15, s.lift * age - 5.8 * age * age);
        positions[i * 3 + 2] = originZ + Math.sin(s.a) * radius;
      }
      sprayGeo.attributes.position.needsUpdate = true;
    }
    foamRings.forEach((ring, i) => {
      const age = impactAge - i * 0.16;
      const alive = age > 0 && age < 3.4;
      ring.visible = alive;
      if (alive) {
        ring.scale.setScalar(1 + age * (2.8 + i * 0.45));
        ring.material.opacity = (1 - age / 3.4) * 0.45;
        ring.position.y = 0.24 + Math.sin(age * 2) * 0.08;
      }
    });

    wake.forEach((ring, i) => {
      ring.position.x = -9 + Math.sin(surfT * 0.28) * 1.6 - i * 0.4;
      ring.material.opacity = (0.16 - i * 0.012) * (1 - freeze);
      ring.scale.setScalar(1.1 + i * 1.2 + (t * 0.2 + i * 0.13) % 1);
    });
    streakGroup.visible = t < 8.3;
    streakGroup.position.y = 6.5 + Math.sin(t * 0.7) * 0.2;
    peakGroup.visible = g >= 58.4 && g < 66.3;
    peakGroup.position.y = 8 + Math.sin(t * 0.8) * 0.25;

    iceGroup.visible = freeze > 0;
    iceRings.forEach((ring, i) => {
      const appear = smooth((freeze - i * 0.012) / 0.55);
      const radius = 2.1 + i * 0.68;
      ring.scale.setScalar(radius);
      ring.material.opacity = appear * (i % 5 === 0 ? 0.7 : 0.32);
      ring.position.y = 0.01 * i;
    });
    spokes.children.forEach((line, i) => {
      line.material.opacity = smooth((freeze - i / 90) / 0.4) * 0.55;
    });
    iceGroup.rotation.y = -t * 0.025;

    const glintPositions = glintGeo.attributes.position.array;
    for (let i = 0; i < glintCount; i++) {
      const s = glintSeeds[i];
      glintPositions[i * 3] = s.x + Math.sin(t * 0.7 + s.phase) * 0.25;
      glintPositions[i * 3 + 1] = 0.1 + Math.sin(t * 1.3 + s.phase) * 0.12;
      glintPositions[i * 3 + 2] = s.z;
    }
    glintGeo.attributes.position.needsUpdate = true;

    camera.position.copy(cameraPos);
    camera.lookAt(look);
    camera.updateMatrixWorld();
  }

  function dispose() {
    root.traverse((object) => {
      object.geometry?.dispose();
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

import * as THREE from 'three';
import { createHero, animateHero } from '../shared/pelican.js';
import { createLabel3D, setLabelText } from '../shared/label3d.js';
import { clamp, lerp, smooth, easeInOut, pulse, mulberry32, makeStars } from '../shared/utils.js';

const TAU = Math.PI * 2;
const START = 67.25;
const DURATION = 12.13;

function textSprite(text, options = {}) {
  const {
    color = '#ffe7b0', size = 64, weight = 600, width = 1024, height = 256,
    font = '"Inter", -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
    align = 'center', spacing = 0,
  } = options;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  sprite.userData.setText = (next) => {
    ctx.clearRect(0, 0, width, height);
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.fillStyle = color;
    ctx.shadowColor = 'rgba(0,0,0,.65)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    const x = align === 'left' ? 24 : align === 'right' ? width - 24 : width / 2;
    if (spacing && align === 'center') {
      const chars = [...next];
      const widths = chars.map((c) => ctx.measureText(c).width);
      const total = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
      let cursor = width / 2 - total / 2;
      chars.forEach((c, i) => {
        ctx.textAlign = 'left';
        ctx.fillText(c, cursor, height / 2);
        cursor += widths[i] + spacing;
      });
    } else {
      ctx.fillText(next, x, height / 2);
    }
    texture.needsUpdate = true;
  };
  sprite.userData.setText(text);
  return sprite;
}

function gearShape(teeth, radius, rootRadius, holeRadius) {
  const shape = new THREE.Shape();
  const steps = teeth * 4;
  for (let i = 0; i < steps; i++) {
    const a = i / steps * TAU;
    const toothPhase = i % 4;
    const r = toothPhase === 1 || toothPhase === 2 ? radius : rootRadius;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  shape.closePath();
  if (holeRadius > 0) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, holeRadius, 0, TAU, true);
    shape.holes.push(hole);
  }
  return shape;
}

function makeGear({ radius, teeth, thickness = 0.16, color = '#c98f63', spokes = 5, hole = 0.16 }) {
  const group = new THREE.Group();
  const shape = gearShape(teeth, radius, radius * 0.86, radius * 0.14);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: thickness, bevelEnabled: true, bevelSegments: 1, steps: 1,
    bevelSize: Math.min(0.045, radius * 0.025), bevelThickness: 0.035, curveSegments: 8,
  });
  geometry.translate(0, 0, -thickness / 2);
  const material = new THREE.MeshStandardMaterial({
    color, metalness: 0.92, roughness: 0.23, emissive: new THREE.Color(color).multiplyScalar(0.035),
  });
  const rim = new THREE.Mesh(geometry, material);
  group.add(rim);

  const spokeMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color).multiplyScalar(0.82), metalness: 0.9, roughness: 0.3,
  });
  for (let i = 0; i < spokes; i++) {
    const a = i / spokes * TAU;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.68, radius * 0.075, thickness * 0.72), spokeMaterial);
    spoke.position.set(Math.cos(a) * radius * 0.43, Math.sin(a) * radius * 0.43, 0);
    spoke.rotation.z = a;
    group.add(spoke);
  }

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(hole * 2.1, hole * 2.1, thickness * 1.8, 20),
    new THREE.MeshStandardMaterial({ color: '#193b70', metalness: 0.95, roughness: 0.16 })
  );
  hub.rotation.x = Math.PI / 2;
  group.add(hub);

  const jewel = new THREE.Mesh(
    new THREE.OctahedronGeometry(hole * 1.25, 0),
    new THREE.MeshPhysicalMaterial({
      color: '#e83163', emissive: '#7c082c', emissiveIntensity: 0.8,
      metalness: 0.15, roughness: 0.12, clearcoat: 1,
    })
  );
  jewel.position.z = thickness * 1.15;
  group.add(jewel);
  group.userData.radius = radius;
  return group;
}

function bridgeShape(points) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  return shape;
}

function makeBridge(points, material, stripeColor = '#8090b8') {
  const group = new THREE.Group();
  const geometry = new THREE.ExtrudeGeometry(bridgeShape(points), {
    depth: 0.2, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.06, bevelSegments: 2,
  });
  const mesh = new THREE.Mesh(geometry, material);
  group.add(mesh);

  const minX = Math.min(...points.map((p) => p[0]));
  const maxX = Math.max(...points.map((p) => p[0]));
  const minY = Math.min(...points.map((p) => p[1]));
  const maxY = Math.max(...points.map((p) => p[1]));
  const stripeMaterial = new THREE.LineBasicMaterial({ color: stripeColor, transparent: true, opacity: 0.34 });
  const vertices = [];
  for (let x = minX - 2; x < maxX + 2; x += 0.18) {
    vertices.push(x, minY - 0.3, 0.27, x + 2.1, maxY + 0.3, 0.27);
  }
  const stripes = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)), stripeMaterial);
  group.add(stripes);
  return group;
}

function makeScrew(x, y, z, scale = 1) {
  const group = new THREE.Group();
  const head = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14 * scale, 0.14 * scale, 0.08 * scale, 20),
    new THREE.MeshStandardMaterial({ color: '#2459a8', metalness: 0.98, roughness: 0.18 })
  );
  head.rotation.x = Math.PI / 2;
  group.add(head);
  const slot = new THREE.Mesh(
    new THREE.BoxGeometry(0.2 * scale, 0.025 * scale, 0.02 * scale),
    new THREE.MeshBasicMaterial({ color: '#07132b' })
  );
  slot.position.z = 0.055 * scale;
  slot.rotation.z = 0.6;
  group.add(slot);
  group.position.set(x, y, z);
  return group;
}

function makeMoonPhase() {
  const group = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(1.02, 64),
    new THREE.MeshStandardMaterial({ color: '#091a3d', metalness: 0.55, roughness: 0.3, emissive: '#061128', emissiveIntensity: 0.5 })
  );
  group.add(disc);
  const moon = new THREE.Mesh(
    new THREE.CircleGeometry(0.34, 40),
    new THREE.MeshBasicMaterial({ color: '#f5d98f' })
  );
  moon.position.set(0.22, 0.18, 0.03);
  group.add(moon);
  const shade = new THREE.Mesh(
    new THREE.CircleGeometry(0.34, 40),
    new THREE.MeshBasicMaterial({ color: '#0a1733' })
  );
  shade.position.set(0.36, 0.24, 0.04);
  group.add(shade);
  const rnd = mulberry32(2402);
  const starMaterial = new THREE.MeshBasicMaterial({ color: '#9fc9ff' });
  for (let i = 0; i < 18; i++) {
    const a = rnd() * TAU;
    const r = 0.48 + rnd() * 0.42;
    const star = new THREE.Mesh(new THREE.SphereGeometry(0.012 + rnd() * 0.012, 6, 6), starMaterial);
    star.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.04);
    group.add(star);
  }
  return group;
}

function makeHypercube() {
  const group = new THREE.Group();
  const vertices = [];
  for (let i = 0; i < 16; i++) {
    vertices.push(
      (i & 1 ? 1 : -1) * 1.15,
      (i & 2 ? 1 : -1) * 1.15,
      (i & 4 ? 1 : -1) * 1.15,
      (i & 8 ? 1 : -1) * 1.15
    );
  }
  const positions = [];
  for (let i = 0; i < 16; i++) {
    for (let bit = 0; bit < 4; bit++) {
      const j = i ^ (1 << bit);
      if (i < j) {
        const a = new THREE.Vector4(vertices[i * 4], vertices[i * 4 + 1], vertices[i * 4 + 2], vertices[i * 4 + 3]);
        const b = new THREE.Vector4(vertices[j * 4], vertices[j * 4 + 1], vertices[j * 4 + 2], vertices[j * 4 + 3]);
        const scale = 2.7 / (3.4 - a.w * 0.32);
        const scaleB = 2.7 / (3.4 - b.w * 0.32);
        positions.push(a.x * scale, a.y * scale, a.z * scale, b.x * scaleB, b.y * scaleB, b.z * scaleB);
      }
    }
  }
  const material = new THREE.LineBasicMaterial({ color: '#ff6b8e', transparent: true, opacity: 0, blending: THREE.AdditiveBlending });
  const lines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)), material);
  group.add(lines);
  group.userData.material = material;
  return group;
}

function sampleHours(hours, hour) {
  if (!hours.length) return 0;
  const h = ((hour % 24) + 24) % 24;
  const i = Math.floor(h) % 24;
  const f = h - Math.floor(h);
  const a = hours.find((v) => Number(v.hour) === i)?.total || 0;
  const b = hours.find((v) => Number(v.hour) === (i + 1) % 24)?.total || 0;
  return lerp(a, b, f);
}

function jewelColor(hour) {
  if (hour >= 1 && hour < 6) return new THREE.Color('#ff315f').lerp(new THREE.Color('#ffbe5c'), 0.24);
  if (hour >= 18 || hour < 1) return new THREE.Color('#59e3ff').lerp(new THREE.Color('#b48bff'), hour >= 20 ? 0.7 : 0.25);
  return new THREE.Color('#162b58').lerp(new THREE.Color('#28558f'), 0.3);
}

export function createScene(ctx) {
  const { data } = ctx;
  const t = (zh, en) => ctx.lang === 'en' ? en : zh;
  const root = new THREE.Group();
  root.visible = false;

  const world = new THREE.Group();
  root.add(world);

  const ambient = new THREE.AmbientLight('#6077ad', 0.75);
  const hemi = new THREE.HemisphereLight('#8bb8ff', '#090b18', 1.05);
  const key = new THREE.DirectionalLight('#ffe0a3', 3.1);
  key.position.set(-6, 9, 12);
  const rim = new THREE.PointLight('#55cfff', 24, 28, 2);
  rim.position.set(7, 1, 8);
  const rubyLight = new THREE.PointLight('#ff3f73', 16, 18, 2);
  rubyLight.position.set(-5, -3, 6);
  root.add(ambient, hemi, key, rim, rubyLight);

  const backdrop = new THREE.Mesh(
    new THREE.SphereGeometry(38, 32, 20),
    new THREE.MeshBasicMaterial({ color: '#050912', side: THREE.BackSide })
  );
  root.add(backdrop);

  const stars = makeStars(420, 28, 6725, '#8ea9dd');
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(stars.values, 3));
  starGeometry.setAttribute('color', new THREE.BufferAttribute(stars.colors, 3));
  const starField = new THREE.Points(starGeometry, new THREE.PointsMaterial({
    size: 0.045, vertexColors: true, transparent: true, opacity: 0.52, depthWrite: false,
  }));
  root.add(starField);

  const movement = new THREE.Group();
  movement.position.z = -0.4;
  world.add(movement);

  const plateMaterial = new THREE.MeshStandardMaterial({
    color: '#101d43', metalness: 0.86, roughness: 0.34, emissive: '#050b1d', emissiveIntensity: 0.45,
  });
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(5.92, 5.92, 0.48, 96), plateMaterial);
  plate.rotation.x = Math.PI / 2;
  plate.position.z = -0.6;
  movement.add(plate);

  const innerPlate = new THREE.Mesh(
    new THREE.CylinderGeometry(4.72, 4.72, 0.12, 96),
    new THREE.MeshStandardMaterial({ color: '#172a52', metalness: 0.82, roughness: 0.42 })
  );
  innerPlate.rotation.x = Math.PI / 2;
  innerPlate.position.z = -0.3;
  movement.add(innerPlate);

  const ringMaterial = new THREE.MeshStandardMaterial({ color: '#b8845d', metalness: 0.95, roughness: 0.2 });
  [5.96, 5.55, 4.8].forEach((r, i) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, i === 0 ? 0.12 : 0.035, 10, 128), ringMaterial);
    ring.position.z = -0.2 + i * 0.05;
    movement.add(ring);
  });

  const bridgeMaterial = new THREE.MeshStandardMaterial({
    color: '#364a76', metalness: 0.9, roughness: 0.27, emissive: '#0a1430', emissiveIntensity: 0.32,
  });
  const bridges = [
    makeBridge([[-4.7, 1.7], [-2.2, 3.8], [0.4, 4.25], [1.7, 2.8], [0.3, 1.5], [-2.2, 1.0]], bridgeMaterial),
    makeBridge([[1.1, 4.5], [3.6, 3.5], [4.55, 1.2], [3.2, -0.3], [1.6, 0.7]], bridgeMaterial),
    makeBridge([[-4.6, -1.5], [-2.8, -3.8], [-0.3, -4.35], [1.0, -2.9], [-0.5, -1.2]], bridgeMaterial),
  ];
  bridges.forEach((b, i) => { b.position.z = -0.02 + i * 0.03; movement.add(b); });

  const gears = [];
  const gearSpecs = [
    [-2.7, 1.9, 1.52, 34, '#d59a6b', 6],
    [-0.55, 2.75, 1.05, 26, '#bd8057', 5],
    [1.65, 2.35, 1.28, 30, '#d8a06f', 6],
    [3.35, 0.55, 0.92, 24, '#b97850', 5],
    [1.85, -1.25, 1.42, 34, '#d59a6b', 6],
    [-0.2, -1.65, 1.12, 28, '#c68a5e', 5],
    [-2.15, -1.85, 1.28, 32, '#d59a6b', 6],
    [-3.65, -0.2, 0.76, 20, '#a96c49', 4],
    [0.55, 0.55, 0.72, 20, '#e0ad7c', 4],
  ];
  gearSpecs.forEach(([x, y, radius, teeth, color, spokes], i) => {
    const gear = makeGear({ radius, teeth, color, spokes, thickness: i < 3 ? 0.2 : 0.15 });
    gear.position.set(x, y, 0.12 + (i % 3) * 0.11);
    gear.userData.baseSpeed = (i % 2 ? -1 : 1) * (0.12 + (3 - i % 4) * 0.035);
    gear.userData.phase = i * 0.47;
    movement.add(gear);
    gears.push(gear);
    movement.add(makeScrew(x, y, 0.48 + (i % 3) * 0.11, 0.8));
  });

  const tourbillon = new THREE.Group();
  tourbillon.position.set(2.95, -2.55, 0.45);
  const cageMaterial = new THREE.MeshStandardMaterial({ color: '#cf9a70', metalness: 0.94, roughness: 0.2 });
  for (let i = 0; i < 3; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.06, 0.06), cageMaterial);
    bar.rotation.z = i / 3 * Math.PI;
    tourbillon.add(bar);
  }
  const balance = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.035, 8, 64), cageMaterial);
  tourbillon.add(balance);
  const spiralPoints = [];
  for (let i = 0; i < 180; i++) {
    const a = i / 179 * TAU * 4.2;
    const r = 0.05 + i / 179 * 0.48;
    spiralPoints.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0.08));
  }
  const spiral = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(spiralPoints),
    new THREE.LineBasicMaterial({ color: '#85b9e8', transparent: true, opacity: 0.9 })
  );
  tourbillon.add(spiral);
  movement.add(tourbillon);

  const moon = makeMoonPhase();
  moon.position.set(-3.9, 3.45, 0.45);
  movement.add(moon);

  const hourValues = Array.isArray(data.hours) ? data.hours : [];
  const maxHourTotal = Math.max(...hourValues.map((h) => Number(h.total || 0)), 1);
  const jewels = [];
  const jewelGeometry = new THREE.OctahedronGeometry(0.115, 0);
  for (let i = 0; i < 60; i++) {
    const hour = i / 60 * 24;
    const angle = -Math.PI / 2 + i / 60 * TAU;
    const value = sampleHours(hourValues, hour) / maxHourTotal;
    const color = jewelColor(hour);
    const material = new THREE.MeshPhysicalMaterial({
      color: color.clone().multiplyScalar(0.48), emissive: color, emissiveIntensity: 0.08,
      metalness: 0.28, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.08,
      transparent: true, opacity: 0.72,
    });
    const jewel = new THREE.Mesh(jewelGeometry, material);
    jewel.position.set(Math.cos(angle) * 5.48, Math.sin(angle) * 5.48, 0.42);
    jewel.rotation.z = angle;
    jewel.userData = { hour, value, color, index: i };
    movement.add(jewel);
    jewels.push(jewel);
  }

  const peakHour = Number(data.facts?.peakHour || 0);
  const peakIndex = Math.round(peakHour / 24 * 60) % 60;
  const peakAngle = -Math.PI / 2 + peakIndex / 60 * TAU;
  const starburst = new THREE.Group();
  starburst.position.set(Math.cos(peakAngle) * 5.48, Math.sin(peakAngle) * 5.48, 0.58);
  const starMaterial = new THREE.MeshBasicMaterial({
    color: '#ffd27a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  for (let i = 0; i < 4; i++) {
    const ray = new THREE.Mesh(new THREE.ConeGeometry(0.1, 1.15, 4), starMaterial);
    ray.rotation.z = i * Math.PI / 2;
    ray.position.set(Math.sin(i * Math.PI / 2) * 0.55, -Math.cos(i * Math.PI / 2) * 0.55, 0);
    starburst.add(ray);
  }
  movement.add(starburst);

  const sweep = new THREE.Group();
  const sweepMaterial = new THREE.MeshBasicMaterial({ color: '#77d9ff', transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending });
  const sweepNeedle = new THREE.Mesh(new THREE.BoxGeometry(0.025, 5.1, 0.025), sweepMaterial);
  sweepNeedle.position.y = 2.55;
  sweep.add(sweepNeedle);
  sweep.position.z = 0.7;
  movement.add(sweep);

  const labels = {
    calls: createLabel3D('', { worldHeight: 0.72, fontSize: 128, color: '#ffe6ad', glow: true, depth: 0.08 }),
    night: createLabel3D('', { worldHeight: 0.5, fontSize: 118, color: '#b7e8ff', glow: true, depth: 0.06 }),
    peak: createLabel3D('', { worldHeight: 0.46, fontSize: 112, color: '#ffb2c7', glow: true, depth: 0.06 }),
    calibre: createLabel3D('', { worldHeight: 0.38, fontSize: 104, color: '#8ea9d8', glow: false, depth: 0.04, tracking: 4 }),
  };
  labels.calls.position.set(-3.25, -3.78, 1.35);
  labels.night.position.set(3.45, -3.85, 1.35);
  labels.peak.position.set(3.55, 3.75, 1.35);
  labels.calibre.position.set(-3.7, 3.85, 1.25);
  Object.values(labels).forEach((label) => movement.add(label));

  const hypercube = makeHypercube();
  hypercube.position.set(0, 0, 2.4);
  world.add(hypercube);

  const hero = createHero('quantum-glider');
  hero.scale.setScalar(0.58);
  hero.position.set(-5.1, 3.15, 2.2);
  world.add(hero);

  let lastLang = '';
  let lastCurrency = '';
  const updateLabels = () => {
    const format = ctx.format;
    setLabelText(labels.calls, `${format.calls(data.summary.calls)}  ${t('调用', 'CALLS')}`);
    setLabelText(labels.night, `${format.pct(data.facts.nightSharePct, 1)}  ${t('夜间', 'NIGHT')}`);
    setLabelText(labels.peak, `${String(peakHour).padStart(2, '0')}:00  ${t('峰值', 'PEAK')}`);
    setLabelText(labels.calibre, t('镂空机芯 · 24H', 'SKELETON · 24H'));
  };
  updateLabels();

  const camera = ctx.camera;
  const look = new THREE.Vector3();

  return {
    root,
    update(local, global) {
      const l = clamp(local, 0, DURATION);
      root.visible = true;
      const format = ctx.format;
      if (lastLang !== ctx.lang || lastCurrency !== ctx.currency) {
        lastLang = ctx.lang;
        lastCurrency = ctx.currency;
        updateLabels();
      }

      const intro = smooth(l / 1.8);
      const finale = easeInOut((l - 10.45) / 1.68);
      movement.scale.setScalar(lerp(0.82, 1, intro) * lerp(1, 0.58, finale));
      movement.rotation.x = lerp(-0.16, -0.03, intro) + finale * 0.24;
      movement.rotation.y = Math.sin(l * 0.22) * 0.045 + finale * 0.35;
      movement.rotation.z = Math.sin(l * 0.16) * 0.012;
      movement.position.z = lerp(-2.1, -0.4, intro) - finale * 4.2;

      const acceleration = 1 + smooth((l - 9.65) / 2.45) * 8.5;
      gears.forEach((gear, i) => {
        gear.rotation.z = l * gear.userData.baseSpeed * acceleration + gear.userData.phase;
      });
      tourbillon.rotation.z = l * 0.82 * acceleration;
      moon.rotation.z = Math.sin(l * 0.2) * 0.08;

      const scanProgress = smooth((l - 3.15) / 5.5);
      const scanHour = scanProgress * 24;
      sweep.rotation.z = -scanHour / 24 * TAU;
      sweepMaterial.opacity = l > 3 && l < 9.2 ? 0.55 : 0.12;
      jewels.forEach((jewel) => {
        const active = jewel.userData.hour <= scanHour && l > 3.0;
        const target = active ? 0.35 + jewel.userData.value * 2.7 : 0.045;
        jewel.material.emissiveIntensity = lerp(jewel.material.emissiveIntensity, target, 0.18);
        jewel.material.opacity = active ? 0.98 : 0.52;
        const breathe = active ? 1 + Math.sin(l * 3.2 + jewel.userData.index * 0.42) * 0.06 : 1;
        jewel.scale.setScalar(breathe);
      });

      const peakGlow = pulse(l, 8.0, 0.6) + pulse(l, 9.15, 0.42);
      starburst.scale.setScalar(0.35 + peakGlow * 1.25 + finale * 1.7);
      starMaterial.opacity = clamp(peakGlow * 0.9 + finale * 0.75, 0, 1);
      starburst.rotation.z = l * 0.4;

      hypercube.visible = finale > 0.001;
      hypercube.scale.setScalar(lerp(0.05, 2.4, finale));
      hypercube.rotation.set(l * 0.24, l * 0.36, l * 0.12);
      hypercube.userData.material.opacity = finale * 0.86;

      animateHero(hero, l, 'quantum-glider');
      hero.position.x = -5.15 + Math.sin(l * 0.8) * 0.16 + finale * 1.4;
      hero.position.y = 3.15 + Math.sin(l * 1.35) * 0.12;
      hero.rotation.z = Math.sin(l * 0.8) * 0.035;

      const camPush = smooth((l - 7.8) / 3.6);
      camera.position.set(
        lerp(0.2, -0.2, camPush) + Math.sin(l * 0.17) * 0.18,
        lerp(1.0, 0.25, finale),
        lerp(17.8, 11.8, camPush) + finale * 5.5
      );
      look.set(0, lerp(0, 0.1, finale), lerp(0, 1.2, finale));
      camera.lookAt(look);
      camera.fov = lerp(42, 48, finale);
      camera.updateProjectionMatrix();
    },
    dispose() {
      hero.removeFromParent();
      root.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        const materials = obj.material ? (Array.isArray(obj.material) ? obj.material : [obj.material]) : [];
        materials.forEach((material) => {
          if (material.map) material.map.dispose();
          material.dispose();
        });
      });
      root.removeFromParent();
    },
  };
}

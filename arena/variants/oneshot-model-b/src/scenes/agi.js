import * as THREE from 'three';
import { createHero, animateHero } from '../shared/pelican.js';
import { createLabel3D, setLabelText } from '../shared/label3d.js';
import { brandFamilies } from '../core/i18n.js';
import { clamp, lerp, smooth, easeInOut, pulse, mulberry32, makeStars } from '../shared/utils.js';

const TAU = Math.PI * 2;
const DURATION = 15.47;

function textSprite(text, options = {}) {
  const {
    color = '#ffe4aa', size = 64, weight = 650, width = 1024, height = 256,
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
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = align;
    ctx.fillStyle = color;
    ctx.shadowColor = 'rgba(0,0,0,.72)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 5;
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

function prepareLabelFade(group) {
  group.traverse((obj) => {
    const materials = obj.material ? (Array.isArray(obj.material) ? obj.material : [obj.material]) : [];
    materials.forEach((material) => {
      material.transparent = true;
      material.userData.baseOpacity = material.opacity;
    });
  });
}

function setLabelFade(group, opacity) {
  group.traverse((obj) => {
    const materials = obj.material ? (Array.isArray(obj.material) ? obj.material : [obj.material]) : [];
    materials.forEach((material) => {
      material.opacity = (material.userData.baseOpacity ?? 1) * opacity;
    });
  });
}

function cubeEdges(size, material) {
  const geometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(size, size, size));
  return new THREE.LineSegments(geometry, material);
}

function hyperNetwork() {
  const group = new THREE.Group();
  const materials = [
    new THREE.LineBasicMaterial({ color: '#62dfff', transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending }),
    new THREE.LineBasicMaterial({ color: '#b48bff', transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending }),
    new THREE.LineBasicMaterial({ color: '#ffbe5c', transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending }),
  ];
  [4.2, 3.0, 1.9].forEach((size, i) => {
    const cube = cubeEdges(size, materials[i]);
    cube.rotation.set(i * 0.4, i * 0.55, i * 0.22);
    cube.userData.speed = 0.11 + i * 0.07;
    group.add(cube);
  });

  const rnd = mulberry32(7938);
  const positions = new Float32Array(520 * 3);
  const colors = new Float32Array(520 * 3);
  const c1 = new THREE.Color('#59e3ff');
  const c2 = new THREE.Color('#b48bff');
  for (let i = 0; i < 520; i++) {
    const a = rnd() * TAU;
    const r = 5 + rnd() * 13;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = Math.sin(a) * r * 0.58;
    positions[i * 3 + 2] = -24 + rnd() * 48;
    const c = c1.clone().lerp(c2, rnd());
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const points = new THREE.Points(geometry, new THREE.PointsMaterial({
    size: 0.055, vertexColors: true, transparent: true, opacity: 0.8,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  group.add(points);
  group.userData = { materials, points };
  return group;
}

function makeGlowTexture(inner = '#ffd98a', outer = 'rgba(255,190,92,0)') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(256, 256, 0, 256, 256, 256);
  gradient.addColorStop(0, inner);
  gradient.addColorStop(0.18, 'rgba(255,205,120,.55)');
  gradient.addColorStop(0.55, 'rgba(255,166,80,.12)');
  gradient.addColorStop(1, outer);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 512, 512);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeMonumentPanel(format, data) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, depthTest: false });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 2.9), material);
  panel.userData.redraw = (lang) => {
    ctx.clearRect(0, 0, 1024, 512);
    const gradient = ctx.createLinearGradient(0, 80, 0, 400);
    gradient.addColorStop(0, '#fff3c9');
    gradient.addColorStop(0.5, '#ffd27c');
    gradient.addColorStop(1, '#b97b45');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#9db8e8';
    ctx.font = '600 38px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(lang === 'en' ? 'ANNUAL TOKEN MONUMENT' : '年度 TOKEN 纪念碑', 512, 76);
    ctx.shadowColor = 'rgba(0,0,0,.75)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = gradient;
    ctx.font = '800 156px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(format.token(data.summary.total), 512, 238);
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.fillStyle = '#8fa9d7';
    ctx.font = '500 34px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(`${data.summary.first_day} — ${data.summary.last_day}`, 512, 382);
    texture.needsUpdate = true;
  };
  panel.userData.redraw('zh');
  return panel;
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function posterCanvas(kind) {
  const canvas = document.createElement('canvas');
  canvas.width = 800;
  canvas.height = 1100;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;

  const draw = (data, billing, lang, currency, format, t) => {
    const ctx = canvas.getContext('2d');
    const bg = ctx.createLinearGradient(0, 0, 800, 1100);
    bg.addColorStop(0, kind === 'ledger' ? '#101d3d' : '#08172f');
    bg.addColorStop(0.55, '#070d1d');
    bg.addColorStop(1, '#02050d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 800, 1100);

    ctx.strokeStyle = 'rgba(255,210,140,.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(34, 34, 732, 1032);
    ctx.strokeStyle = 'rgba(120,180,255,.18)';
    ctx.strokeRect(48, 48, 704, 1004);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#8fa9d7';
    ctx.font = '600 22px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('TOKEN YEARBOOK 2026', 78, 100);
    ctx.fillStyle = '#ffe4aa';
    ctx.font = '800 78px Georgia, serif';
    ctx.fillText(kind === 'ledger' ? 'Ledger' : 'Star Map', 76, 194);
    ctx.fillStyle = '#7894c7';
    ctx.font = '500 21px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(`${data.summary.first_day} — ${data.summary.last_day}`, 80, 236);

    if (kind === 'ledger') {
      ctx.fillStyle = '#8fa9d7';
      ctx.font = '600 22px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(t('年度总 TOKEN', 'TOTAL TOKENS'), 80, 316);
      const totalGradient = ctx.createLinearGradient(80, 330, 720, 440);
      totalGradient.addColorStop(0, '#fff2c8');
      totalGradient.addColorStop(1, '#d9995e');
      ctx.fillStyle = totalGradient;
      ctx.font = '800 92px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(format.token(data.summary.total), 76, 416);

      const metrics = [
        [t('活跃天', 'ACTIVE DAYS'), format.int(data.summary.active_days)],
        [t('调用', 'CALLS'), format.calls(data.summary.calls)],
        [t('会话', 'SESSIONS'), format.int(data.summary.total_sessions)],
        [t('来源', 'SOURCES'), format.int(data.summary.source_count)],
      ];
      metrics.forEach(([label, value], i) => {
        const x = 80 + (i % 2) * 330;
        const y = 492 + Math.floor(i / 2) * 112;
        ctx.fillStyle = 'rgba(120,160,230,.08)';
        roundedRect(ctx, x, y, 300, 88, 12);
        ctx.fill();
        ctx.fillStyle = '#7894c7';
        ctx.font = '500 20px -apple-system, "PingFang SC", sans-serif';
        ctx.fillText(label, x + 18, y + 30);
        ctx.fillStyle = '#e9f1ff';
        ctx.font = '700 36px -apple-system, "PingFang SC", sans-serif';
        ctx.fillText(value, x + 18, y + 70);
      });

      ctx.fillStyle = '#8fa9d7';
      ctx.font = '600 20px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(t('API 官方标价折算', 'API OFFICIAL LIST PRICE'), 80, 750);
      ctx.fillStyle = '#ffd98e';
      ctx.font = '800 60px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(format.money(billing, currency), 76, 824);
      ctx.fillStyle = '#7894c7';
      ctx.font = '500 18px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(format.note(), 80, 860);

      const families = brandFamilies(data.models);
      families.forEach((family, i) => {
        const y = 910 + i * 38;
        const color = family.color || '#ffbe5c';
        ctx.fillStyle = color;
        ctx.fillRect(80, y - 15, 12, 12);
        ctx.fillStyle = '#cad8f2';
        ctx.font = '600 19px -apple-system, "PingFang SC", sans-serif';
        ctx.fillText(family.name, 106, y);
        ctx.fillStyle = 'rgba(150,180,230,.16)';
        ctx.fillRect(250, y - 12, 330, 8);
        ctx.fillStyle = color;
        ctx.fillRect(250, y - 12, 330 * clamp(family.pct / 40, 0, 1), 8);
        ctx.fillStyle = '#cad8f2';
        ctx.textAlign = 'right';
        ctx.fillText(format.pct(family.pct, 2), 716, y);
        ctx.textAlign = 'left';
      });
      ctx.fillStyle = '#7894c7';
      ctx.font = '500 17px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(`${format.int(data.summary.source_count)} ${t('Agent工具', 'Agent tools')} · Mac ${format.pct(data.platforms.mac.share_pct, 1)} / Win ${format.pct(data.platforms.win.share_pct, 1)}`, 80, 1040);
    } else {
      ctx.fillStyle = '#8fa9d7';
      ctx.font = '600 22px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(t('年度总 TOKEN', 'TOTAL TOKENS'), 80, 308);
      ctx.fillStyle = '#ffe4aa';
      ctx.font = '800 72px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(format.token(data.summary.total), 76, 388);

      const cx = 400;
      const cy = 620;
      const maxMonth = Math.max(...data.months.map((m) => Number(m.total_all || 0)), 1);
      ctx.strokeStyle = 'rgba(120,170,240,.2)';
      ctx.lineWidth = 1;
      [110, 165, 220].forEach((r) => {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, TAU);
        ctx.stroke();
      });
      ctx.beginPath();
      ctx.arc(cx, cy, 220, 0, TAU);
      ctx.strokeStyle = 'rgba(255,210,140,.28)';
      ctx.stroke();

      data.months.forEach((month, i) => {
        const angle = -Math.PI / 2 + i / 12 * TAU;
        const value = Number(month.total_all || 0);
        const radius = 110 + (value / maxMonth) * 110;
        const x = cx + Math.cos(angle) * radius;
        const y = cy + Math.sin(angle) * radius;
        if (value > 0) {
          const glow = ctx.createRadialGradient(x, y, 0, x, y, 18);
          glow.addColorStop(0, '#fff2c8');
          glow.addColorStop(0.25, '#ffbe5c');
          glow.addColorStop(1, 'rgba(255,190,92,0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(x, y, 18, 0, TAU);
          ctx.fill();
        } else {
          ctx.strokeStyle = 'rgba(180,139,255,.65)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(angle) * 165, cy + Math.sin(angle) * 165, 7, 0, TAU);
          ctx.stroke();
        }
        ctx.fillStyle = '#7894c7';
        ctx.font = '500 16px -apple-system, "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(i + 1).padStart(2, '0'), cx + Math.cos(angle) * 252, cy + Math.sin(angle) * 252 + 6);
      });
      ctx.textAlign = 'left';
      ctx.fillStyle = '#dbe7ff';
      ctx.font = '700 28px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(t('核心来源星团', 'CORE SOURCE CLUSTERS'), 80, 906);
      const sources = [...data.sources].sort((a, b) => b.total - a.total).slice(0, 4);
      sources.forEach((source, i) => {
        const y = 946 + i * 26;
        ctx.fillStyle = source.color || '#59e3ff';
        ctx.beginPath();
        ctx.arc(86, y - 6, 4, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#9fb5dd';
        ctx.font = '500 17px -apple-system, "PingFang SC", sans-serif';
        ctx.fillText(lang === 'en' ? source.short : source.name, 102, y);
        ctx.textAlign = 'right';
        ctx.fillText(format.tokenAuto(source.total), 716, y);
        ctx.textAlign = 'left';
      });
    }

    ctx.fillStyle = 'rgba(255,255,255,.035)';
    for (let i = 0; i < 90; i++) {
      const x = (i * 137.51) % 800;
      const y = (i * 73.17) % 1100;
      ctx.fillRect(x, y, 1, 1);
    }
    texture.needsUpdate = true;
  };
  return { canvas, texture, draw };
}

function makePosterFrame(kind) {
  const group = new THREE.Group();
  const poster = posterCanvas(kind);
  const material = new THREE.MeshBasicMaterial({ map: poster.texture, toneMapped: false });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(3.15, 4.33), material);
  plane.position.z = 0.08;
  group.add(plane);

  const frameMaterial = new THREE.MeshStandardMaterial({
    color: kind === 'ledger' ? '#b88a58' : '#6c83b8', metalness: 0.88, roughness: 0.26,
    emissive: kind === 'ledger' ? '#3b210d' : '#101f3e', emissiveIntensity: 0.45,
  });
  const horizontal = new THREE.BoxGeometry(3.42, 0.075, 0.14);
  const vertical = new THREE.BoxGeometry(0.075, 4.6, 0.14);
  [-1, 1].forEach((sign) => {
    const h = new THREE.Mesh(horizontal, frameMaterial);
    h.position.set(0, sign * 2.23, 0.08);
    group.add(h);
    const v = new THREE.Mesh(vertical, frameMaterial);
    v.position.set(sign * 1.67, 0, 0.08);
    group.add(v);
  });
  const back = new THREE.Mesh(
    new THREE.BoxGeometry(3.38, 4.58, 0.1),
    new THREE.MeshStandardMaterial({ color: '#060a14', metalness: 0.4, roughness: 0.55 })
  );
  back.position.z = -0.02;
  group.add(back);
  group.userData = { poster, plane };
  return group;
}

export function createScene(ctx) {
  const { data, billing, format } = ctx;
  const t = (zh, en) => ctx.lang === 'en' ? en : zh;
  const root = new THREE.Group();
  root.visible = false;

  const world = new THREE.Group();
  root.add(world);

  root.add(
    new THREE.AmbientLight('#5876aa', 0.68),
    new THREE.HemisphereLight('#88b7ff', '#080713', 0.9)
  );
  const dawnLight = new THREE.DirectionalLight('#ffd39a', 2.8);
  dawnLight.position.set(-8, 12, 10);
  const cyanLight = new THREE.PointLight('#4ad8ff', 28, 32, 2);
  cyanLight.position.set(8, 4, 8);
  const violetLight = new THREE.PointLight('#a57cff', 20, 28, 2);
  violetLight.position.set(-8, 1, 5);
  root.add(dawnLight, cyanLight, violetLight);

  const backdrop = new THREE.Mesh(
    new THREE.SphereGeometry(42, 32, 20),
    new THREE.MeshBasicMaterial({ color: '#03060e', side: THREE.BackSide })
  );
  root.add(backdrop);

  const stars = makeStars(760, 34, 9438, '#9ab8ea');
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(stars.values, 3));
  starGeometry.setAttribute('color', new THREE.BufferAttribute(stars.colors, 3));
  const starField = new THREE.Points(starGeometry, new THREE.PointsMaterial({
    size: 0.05, vertexColors: true, transparent: true, opacity: 0.58, depthWrite: false,
  }));
  root.add(starField);

  const network = hyperNetwork();
  network.position.z = -5;
  world.add(network);

  const horizon = new THREE.Group();
  horizon.position.set(0, -2.6, -8);
  const glowTexture = makeGlowTexture();
  const horizonGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 18),
    new THREE.MeshBasicMaterial({
      map: glowTexture, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
    })
  );
  horizon.add(horizonGlow);
  const horizonRing = new THREE.Mesh(
    new THREE.TorusGeometry(8.2, 0.018, 6, 160),
    new THREE.MeshBasicMaterial({ color: '#ffc979', transparent: true, opacity: 0, blending: THREE.AdditiveBlending })
  );
  horizonRing.scale.y = 0.22;
  horizon.add(horizonRing);
  world.add(horizon);

  const monument = new THREE.Group();
  monument.position.set(-0.8, -3.0, -1.2);
  world.add(monument);

  const stoneMaterials = [
    new THREE.MeshStandardMaterial({ color: '#17233d', metalness: 0.58, roughness: 0.38 }),
    new THREE.MeshStandardMaterial({ color: '#202d4b', metalness: 0.66, roughness: 0.3 }),
    new THREE.MeshStandardMaterial({ color: '#2b3958', metalness: 0.72, roughness: 0.26 }),
  ];
  const stepSpecs = [
    [10.8, 0.38, 4.2, 0],
    [8.9, 0.42, 3.3, 0.38],
    [7.1, 0.46, 2.4, 0.8],
  ];
  stepSpecs.forEach(([width, height, depth, y], i) => {
    const step = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), stoneMaterials[i]);
    step.position.set(0, y, 0);
    monument.add(step);
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.94, 0.025, depth * 0.92),
      new THREE.MeshBasicMaterial({ color: i === 2 ? '#ca965f' : '#516887', transparent: true, opacity: 0.7 })
    );
    trim.position.set(0, y + height * 0.5 + 0.015, 0);
    monument.add(trim);
  });

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.55, 2.15), stoneMaterials[2]);
  plinth.position.set(0, 1.28, 0);
  monument.add(plinth);

  const crystalMaterial = new THREE.MeshPhysicalMaterial({
    color: '#284a78', emissive: '#102a54', emissiveIntensity: 0.6,
    metalness: 0.35, roughness: 0.12, transparent: true, opacity: 0.58,
    clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide,
  });
  const crystal = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 2.05, 5.1, 6), crystalMaterial);
  crystal.position.set(0, 4.05, 0);
  crystal.rotation.y = Math.PI / 6;
  monument.add(crystal);

  const crystalEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(crystal.geometry),
    new THREE.LineBasicMaterial({ color: '#8fd9ff', transparent: true, opacity: 0.58, blending: THREE.AdditiveBlending })
  );
  crystalEdges.position.copy(crystal.position);
  crystalEdges.rotation.copy(crystal.rotation);
  monument.add(crystalEdges);

  const monumentPanel = makeMonumentPanel(format, data);
  monumentPanel.position.set(0, 4.15, 2.05);
  monumentPanel.renderOrder = 8;
  monument.add(monumentPanel);

  const amountLabel = createLabel3D('', { worldHeight: 0.72, fontSize: 128, color: '#ffd98e', glow: true, depth: 0.09 });
  amountLabel.position.set(3.9, -0.25, 3.0);
  world.add(amountLabel);
  const noteLabel = createLabel3D('', { worldHeight: 0.28, fontSize: 96, color: '#91a9d4', glow: false, depth: 0.03 });
  noteLabel.position.set(3.9, -0.78, 3.0);
  world.add(noteLabel);
  const yearLabel = createLabel3D('', { worldHeight: 0.34, fontSize: 96, color: '#9fb9e8', glow: false, depth: 0.03, tracking: 4 });
  yearLabel.position.set(-0.8, 7.15, -0.8);
  world.add(yearLabel);

  const quantumRings = new THREE.Group();
  const quantumMaterial = new THREE.MeshBasicMaterial({
    color: '#65e4ff', transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  [1.2, 1.55, 1.9].forEach((r, i) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 6, 96), quantumMaterial);
    ring.rotation.set(Math.PI / 2 + i * 0.5, i * 0.7, i * 0.3);
    quantumRings.add(ring);
  });
  quantumRings.position.set(4.1, -2.0, 2.0);
  world.add(quantumRings);

  const hero = createHero('bicycle');
  hero.scale.setScalar(0.7);
  hero.position.set(4.1, -2.8, 2.4);
  world.add(hero);

  const gallery = new THREE.Group();
  gallery.visible = false;
  world.add(gallery);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(28, 18),
    new THREE.MeshStandardMaterial({ color: '#070b16', metalness: 0.62, roughness: 0.24, transparent: true })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -4.0, 0);
  gallery.add(floor);

  const ledger = makePosterFrame('ledger');
  ledger.position.set(-3.8, 0.1, 0);
  ledger.rotation.y = 0.12;
  gallery.add(ledger);
  const starMap = makePosterFrame('starmap');
  starMap.position.set(3.8, 0.1, 0);
  starMap.rotation.y = -0.12;
  gallery.add(starMap);

  const galleryHeader = createLabel3D('', { worldHeight: 0.46, fontSize: 104, color: '#9fb9e8', glow: false, depth: 0.04, tracking: 4 });
  galleryHeader.position.set(0, 3.15, 0.3);
  gallery.add(galleryHeader);

  const spotMaterial = new THREE.MeshBasicMaterial({
    color: '#8ecbff', transparent: true, opacity: 0.035, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  });
  [-3.8, 3.8].forEach((x) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(2.4, 8.5, 32, 1, true), spotMaterial);
    cone.position.set(x, 3.2, 1.0);
    cone.rotation.z = Math.PI;
    gallery.add(cone);
    const light = new THREE.SpotLight('#c5ddff', 18, 18, 0.42, 0.75, 1.6);
    light.position.set(x, 5.5, 5.5);
    light.target.position.set(x, 0, 0);
    gallery.add(light, light.target);
  });

  let lastLang = '';
  let lastCurrency = '';
  const refreshText = () => {
    setLabelText(amountLabel, format.money(billing, ctx.currency));
    setLabelText(noteLabel, format.note());
    setLabelText(yearLabel, `${data.summary.year} · ${t('年度算力档案', 'ANNUAL COMPUTE ARCHIVE')}`);
    setLabelText(galleryHeader, t('深夜展厅 · 双海报', 'NIGHT GALLERY · DUAL POSTERS'));
    prepareLabelFade(amountLabel);
    prepareLabelFade(noteLabel);
    prepareLabelFade(yearLabel);
    monumentPanel.userData.redraw(ctx.lang);
    ledger.userData.poster.draw(data, billing, ctx.lang, ctx.currency, format, t);
    starMap.userData.poster.draw(data, billing, ctx.lang, ctx.currency, format, t);
  };
  refreshText();

  const camera = ctx.camera;
  const look = new THREE.Vector3();

  return {
    root,
    update(local, global) {
      const l = clamp(local, 0, DURATION);
      root.visible = true;
      if (lastLang !== ctx.lang || lastCurrency !== ctx.currency) {
        lastLang = ctx.lang;
        lastCurrency = ctx.currency;
        refreshText();
      }

      const travel = smooth(l / 4.0);
      const dawn = smooth((l - 3.2) / 2.3);
      const galleryMix = smooth((l - 9.2) / 1.35);
      const endFade = 1 - smooth((l - 14.65) / 0.82) * 0.18;

      network.visible = l < 5.4;
      network.scale.setScalar(lerp(0.65, 2.9, travel));
      network.rotation.set(l * 0.18, l * 0.24, l * 0.08);
      network.position.z = lerp(-9, 6, travel);
      network.userData.points.rotation.z = -l * 0.05;
      network.userData.materials.forEach((material, i) => {
        material.opacity = (0.5 - i * 0.08) * (1 - smooth((l - 3.8) / 1.6));
      });

      horizon.visible = l > 2.5 && l < 10.2;
      horizonGlow.material.opacity = dawn * (1 - galleryMix) * 0.42;
      horizonRing.material.opacity = dawn * (1 - galleryMix) * 0.48;
      horizonRing.rotation.z = l * 0.035;

      monument.visible = l > 3.0 && l < 10.4;
      const rise = easeInOut((l - 3.4) / 2.1);
      monument.scale.setScalar(lerp(0.72, 1, rise));
      monument.position.y = lerp(-6.2, -3.0, rise);
      monument.rotation.y = Math.sin(l * 0.18) * 0.035;
      crystalMaterial.emissiveIntensity = 0.35 + dawn * 0.5 + Math.sin(l * 1.1) * 0.06;
      crystalEdges.material.opacity = 0.25 + dawn * 0.4;
      monumentPanel.material.opacity = smooth((l - 4.6) / 1.2) * (1 - galleryMix);

      amountLabel.visible = l > 5.2 && l < 10.2;
      noteLabel.visible = amountLabel.visible;
      yearLabel.visible = amountLabel.visible;
      const labelFade = smooth((l - 5.2) / 0.8) * (1 - galleryMix);
      setLabelFade(amountLabel, labelFade);
      setLabelFade(noteLabel, labelFade * 0.85);
      setLabelFade(yearLabel, labelFade * 0.8);

      quantumRings.visible = l > 4.7 && l < 10.2;
      quantumRings.rotation.set(l * 0.22, l * 0.34, l * 0.12);
      quantumRings.scale.setScalar(lerp(0.65, 1, dawn));
      quantumMaterial.opacity = dawn * (1 - galleryMix) * 0.34;

      animateHero(hero, l, 'bicycle');
      if (l < 9.2) {
        hero.visible = l > 4.8;
        hero.position.set(4.1 + Math.sin(l * 0.65) * 0.12, -2.8 + Math.sin(l * 1.5) * 0.045, 2.4);
        hero.scale.setScalar(0.7 * lerp(0.7, 1, dawn));
      } else {
        hero.visible = true;
        hero.position.set(lerp(4.1, 0, galleryMix), lerp(-2.8, -3.25, galleryMix), lerp(2.4, 4.1, galleryMix));
        hero.scale.setScalar(lerp(0.7, 0.43, galleryMix));
      }

      gallery.visible = galleryMix > 0.001;
      gallery.scale.setScalar(lerp(0.86, 1, galleryMix));
      gallery.position.z = lerp(-4.5, 0.4, galleryMix);
      gallery.position.y = lerp(-0.5, 0, galleryMix);
      ledger.position.x = lerp(-5.8, -3.8, galleryMix);
      starMap.position.x = lerp(5.8, 3.8, galleryMix);
      ledger.rotation.y = lerp(-0.35, 0.12, galleryMix);
      starMap.rotation.y = lerp(0.35, -0.12, galleryMix);
      floor.material.opacity = galleryMix;

      const dawnCam = smooth((l - 3.4) / 3.0);
      const galleryCam = smooth((l - 9.2) / 1.6);
      camera.position.set(
        lerp(Math.sin(l * 0.6) * 0.5, 0, dawnCam) + Math.sin(l * 0.13) * 0.08,
        lerp(0.4, 1.15, dawnCam) + galleryMix * 0.45,
        lerp(lerp(18, 15.5, travel), 17.4, galleryCam)
      );
      look.set(
        lerp(0, -0.5, dawnCam) * (1 - galleryMix),
        lerp(0.2, 1.2, dawnCam) * (1 - galleryMix),
        lerp(-2, 0, dawnCam)
      );
      camera.lookAt(look);
      camera.fov = lerp(46, 40, galleryCam);
      camera.updateProjectionMatrix();

      dawnLight.intensity = (2.2 + dawn * 1.4) * (1 - galleryMix * 0.82);
      cyanLight.intensity = (18 + travel * 18) * (1 - galleryMix * 0.62);
      violetLight.intensity = (12 + dawn * 10) * (1 - galleryMix * 0.55);
      starField.material.opacity = lerp(0.58, 0.26, galleryMix) * endFade;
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

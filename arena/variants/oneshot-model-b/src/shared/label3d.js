import * as THREE from 'three';

const FONT_STACK = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", Inter, sans-serif';
const DEFAULTS = {
  fontSize: 128,
  color: '#ffe29a',
  align: 'center',
  weight: 700,
  depth: 0.12,
  worldHeight: 1,
  glow: true,
  tracking: 0,
  fontFamily: FONT_STACK,
};

function layoutText(ctx, text, options) {
  const chars = Array.from(String(text ?? ''));
  const size = Math.max(8, Number(options.fontSize) || 128);
  const font = `${options.weight} ${size}px ${options.fontFamily}`;
  ctx.font = font;
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const tracking = Number(options.tracking) || 0;
  const textWidth = widths.reduce((sum, w) => sum + w, 0) + Math.max(0, chars.length - 1) * tracking;
  const pad = Math.ceil(size * 0.48);
  const width = Math.max(4, Math.ceil(textWidth + pad * 2));
  const height = Math.ceil(size * 1.48);
  return { chars, widths, tracking, size, font, textWidth, pad, width, height };
}

function drawLabelTexture(text, options) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  const layout = layoutText(ctx, text, options);
  canvas.width = layout.width;
  canvas.height = layout.height;
  ctx.font = layout.font;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  let x = (canvas.width - layout.textWidth) * 0.5;
  if (options.align === 'left') x = layout.pad;
  if (options.align === 'right') x = canvas.width - layout.textWidth - layout.pad;
  const baseline = canvas.height * 0.52;
  const gold = '#bb8340';
  const champagne = '#e6bf78';

  const strokePath = (color, lineWidth, dx = 0, dy = 0) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    let cx = x;
    layout.chars.forEach((ch, i) => {
      ctx.strokeText(ch, cx + dx, baseline + dy);
      cx += layout.widths[i] + layout.tracking;
    });
  };
  const fillPath = (fill, dx = 0, dy = 0) => {
    ctx.fillStyle = fill;
    let cx = x;
    layout.chars.forEach((ch, i) => {
      ctx.fillText(ch, cx + dx, baseline + dy);
      cx += layout.widths[i] + layout.tracking;
    });
  };

  // Extruded champagne-gold edge, built as a tiny physical-style bevel ramp.
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const bevel = Math.max(2, Math.round(layout.size * 0.075));
  for (let i = bevel; i >= 1; i--) {
    const k = i / bevel;
    strokePath(k > 0.55 ? champagne : gold, layout.size * 0.09 + 2, k * 1.2, k * bevel * 0.66);
  }
  // Ivory enamel face with a soft vertical warm gradient.
  const gradient = ctx.createLinearGradient(0, baseline - layout.size * 0.45, 0, baseline + layout.size * 0.48);
  gradient.addColorStop(0, '#fffdf3');
  gradient.addColorStop(0.4, options.color);
  gradient.addColorStop(1, '#e7bd72');
  ctx.shadowColor = 'rgba(255, 197, 99, 0.8)';
  ctx.shadowBlur = options.glow ? layout.size * 0.17 : 0;
  fillPath(gradient);
  ctx.shadowBlur = 0;
  strokePath('rgba(255, 246, 211, 0.95)', Math.max(1.5, layout.size * 0.013), 0, -1);
  strokePath('rgba(130, 81, 25, 0.55)', Math.max(1, layout.size * 0.009), 0, 1);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return { texture, aspect: canvas.width / canvas.height, canvas };
}

function disposeLabel(group) {
  const layers = group.userData.layers || [];
  for (const layer of layers) {
    layer.geometry?.dispose();
    const materials = Array.isArray(layer.material) ? layer.material : [layer.material];
    for (const material of materials) material?.dispose();
  }
  group.clear();
  group.userData.layers = [];
  group.userData.texture?.dispose();
}

export function createLabel3D(text = '', options = {}) {
  const group = new THREE.Group();
  group.name = 'label3D';
  group.userData.labelOptions = { ...DEFAULTS, ...options };
  group.userData.setText = (nextText, nextOptions = {}) => setLabelText(group, nextText, nextOptions);
  setLabelText(group, text, options);
  return group;
}

export function setLabelText(group, text, options = {}) {
  if (!group?.userData) throw new TypeError('setLabelText expects a THREE.Group');
  const merged = { ...(group.userData.labelOptions || DEFAULTS), ...options };
  group.userData.labelOptions = merged;
  disposeLabel(group);
  const { texture, aspect } = drawLabelTexture(text, merged);
  const height = Math.max(0.01, Number(merged.worldHeight) || 1);
  const width = height * aspect;
  const depth = Math.max(0, Number(merged.depth) || 0);
  const goldColor = new THREE.Color('#d9ab5e');
  const layers = [];
  // Back-to-front transparent planes: solid bevel body, thin champagne edge,
  // ivory face, then two broad glow cards. No external font or image resources.
  const sideMaterial = new THREE.MeshBasicMaterial({
    map: texture, color: goldColor, transparent: true, depthWrite: false,
    side: THREE.DoubleSide, alphaTest: 0.01, toneMapped: true,
  });
  const side = new THREE.Mesh(new THREE.PlaneGeometry(width, height), sideMaterial);
  side.position.z = -depth * 0.5;
  side.name = 'bevelBody';
  group.add(side);
  layers.push(side);

  if (depth > 0) {
    const edgeMaterial = new THREE.MeshBasicMaterial({
      map: texture, color: '#f3ce89', transparent: true, depthWrite: false,
      side: THREE.DoubleSide, alphaTest: 0.01, toneMapped: true,
    });
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.006, height * 1.006), edgeMaterial);
    edge.position.set(-0.008, -0.008, 0);
    edge.name = 'champagneBevel';
    group.add(edge);
    layers.push(edge);
  }

  const faceMaterial = new THREE.MeshBasicMaterial({
    map: texture, transparent: true, depthWrite: false,
    side: THREE.DoubleSide, alphaTest: 0.01, toneMapped: true,
  });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width, height), faceMaterial);
  face.position.z = Math.max(0.002, depth * 0.12);
  face.name = 'ivoryFace';
  face.renderOrder = 3;
  group.add(face);
  layers.push(face);

  if (merged.glow) {
    for (let i = 0; i < 2; i++) {
      const glowMaterial = new THREE.MeshBasicMaterial({
        map: texture, color: i ? '#ffbe5c' : '#fff0b8',
        transparent: true, opacity: i ? 0.07 : 0.13,
        depthWrite: false, blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide, toneMapped: true,
      });
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(width * (1.04 + i * 0.05), height * 1.16), glowMaterial);
      glow.position.z = -0.006 - i * 0.003;
      glow.name = i ? 'softGlow' : 'innerGlow';
      group.add(glow);
      layers.push(glow);
    }
  }
  group.userData.layers = layers;
  group.userData.texture = texture;
  group.userData.text = String(text ?? '');
  group.userData.width = width;
  group.userData.height = height;
  group.userData.depth = depth;
  return group;
}

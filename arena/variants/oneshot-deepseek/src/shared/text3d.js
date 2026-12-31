// Extruded typographic 3D (stacked bevel planes + canvas relief).
// Works with system fonts, Chinese glyphs, numerals and the three brand words.

import * as THREE from 'three';

export const FONT_SANS = 'Inter, "Avenir Next", "Helvetica Neue", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
export const FONT_MONO = '"JetBrains Mono", "SF Mono", Menlo, Consolas, "PingFang SC", monospace';

const measureCanvas = document.createElement('canvas');
const measureCtx = measureCanvas.getContext('2d');

function buildTextCanvas(text, opts) {
  const {
    fontSize = 180,
    weight = 800,
    family = FONT_SANS,
    color = '#f6f1e7',
    gradient = null,
    stroke = '#ffbe5c',
    strokeWidth = 0.055,
    sideColor = '#8a5a1f',
    letterSpacing = 0,
    italic = false,
    padding = 0.14,
    pill = null,
    glowColor = null,
  } = opts;

  const font = `${italic ? 'italic ' : ''}${weight} ${fontSize}px ${family}`;
  measureCtx.font = font;
  if ('letterSpacing' in measureCtx) measureCtx.letterSpacing = `${letterSpacing}px`;
  const m = measureCtx.measureText(text);
  const ascent = m.actualBoundingBoxAscent || fontSize * 0.74;
  const descent = m.actualBoundingBoxDescent || fontSize * 0.2;
  const left = m.actualBoundingBoxLeft || 0;
  const right = m.actualBoundingBoxRight || m.width;
  const textW = Math.max(m.width, right + left, fontSize * 0.35);
  const padX = pill ? fontSize * 0.62 : fontSize * padding;
  const padY = pill ? fontSize * 0.3 : fontSize * 0.16;
  const rawW = textW + padX * 2;
  const rawH = ascent + descent + padY * 2 + fontSize * 0.08;
  const width = Math.min(4096, Math.ceil(rawW));
  const height = Math.min(2048, Math.ceil(rawH));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);
  ctx.font = font;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${letterSpacing}px`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  const x = (width - textW) / 2 + (m.actualBoundingBoxLeft || 0);
  const baseline = padY + ascent + fontSize * 0.02;
  const glyphTop = baseline - ascent;
  const glyphBottom = baseline + descent;

  if (pill) {
    const r = Math.min(pill.radius ?? height * 0.3, height / 2);
    const inset = Math.max(4, fontSize * 0.05);
    ctx.save();
    ctx.beginPath();
    roundRect(ctx, inset, inset, width - inset * 2, height - inset * 2, r);
    if (pill.fill) {
      ctx.fillStyle = pill.fill;
      ctx.fill();
    }
    if (pill.border) {
      ctx.lineWidth = pill.borderWidth ?? Math.max(2, fontSize * 0.028);
      ctx.strokeStyle = pill.border;
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  // Extruded side stroke
  const sw = Math.max(2, fontSize * strokeWidth);
  ctx.strokeStyle = sideColor;
  ctx.lineWidth = sw * 1.7;
  ctx.strokeText(text, x, baseline);
  // Metallic rim
  ctx.strokeStyle = stroke;
  ctx.lineWidth = sw;
  ctx.strokeText(text, x, baseline);
  // Face fill
  if (gradient && gradient.length) {
    const g = ctx.createLinearGradient(0, glyphTop, 0, glyphBottom);
    const stops = gradient.length === 2 ? [[0, gradient[0]], [1, gradient[1]]] : gradient.map((c, i) => [i / (gradient.length - 1), c]);
    for (const [p, c] of stops) g.addColorStop(p, c);
    ctx.fillStyle = g;
  } else {
    const g = ctx.createLinearGradient(0, glyphTop, 0, glyphBottom);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.18, color);
    g.addColorStop(0.82, color);
    g.addColorStop(1, '#b9aa8d');
    ctx.fillStyle = g;
  }
  ctx.fillText(text, x, baseline);

  // Inner highlight along the top edge of glyphs
  ctx.globalCompositeOperation = 'source-atop';
  const hl = ctx.createLinearGradient(0, glyphTop, 0, glyphTop + (glyphBottom - glyphTop) * 0.55);
  hl.addColorStop(0, 'rgba(255,255,255,0.5)');
  hl.addColorStop(0.35, 'rgba(255,255,255,0.08)');
  hl.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hl;
  ctx.fillRect(0, 0, width, height);
  // Soft bottom shade
  const sh = ctx.createLinearGradient(0, glyphTop + (glyphBottom - glyphTop) * 0.55, 0, glyphBottom);
  sh.addColorStop(0, 'rgba(0,0,0,0)');
  sh.addColorStop(1, 'rgba(20,10,0,0.26)');
  ctx.fillStyle = sh;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  return { canvas, width, height };
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function makeTexture(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Create a 3D text object.
 * Returns a THREE.Group with .userData.setText(text), .userData.aspect, .userData.width, .userData.height.
 */
export function createText3D(text, opts = {}) {
  const o = {
    height: 1.0,
    depth: 0.28,
    layers: 10,
    color: '#f6f1e7',
    gradient: null,
    stroke: '#ffbe5c',
    strokeWidth: 0.055,
    sideColor: '#7a4a1a',
    sideBright: '#c08a3a',
    glowColor: null,
    glowOpacity: 0.0,
    fontSize: 180,
    weight: 800,
    family: FONT_SANS,
    letterSpacing: 0,
    italic: false,
    padding: 0.14,
    pill: null,
    opacity: 1,
    sideOpacity: 1,
    ...opts,
  };

  const group = new THREE.Group();
  group.name = `Text3D:${text}`;
  let disposables = [];
  let state = {};

  function rebuild(newText) {
    // Clean previous children/textures/geometries
    for (const d of disposables) {
      if (d && d.dispose) d.dispose();
    }
    disposables = [];
    while (group.children.length) group.remove(group.children[0]);

    const built = buildTextCanvas(newText, o);
    const faceTex = makeTexture(built.canvas);
    disposables.push(faceTex);
    const aspect = built.width / built.height;
    const w = o.height * aspect;
    const h = o.height;
    const layerCount = Math.max(0, o.layers | 0);
    const depth = o.depth;

    // Additive soft glow halo (slightly scaled duplicate)
    if (o.glowOpacity > 0) {
      const glowGeo = new THREE.PlaneGeometry(w * 1.045, h * 1.045);
      const glowMat = new THREE.MeshBasicMaterial({
        map: faceTex,
        color: new THREE.Color(o.glowColor || o.stroke || o.color),
        transparent: true,
        opacity: o.glowOpacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const glow = new THREE.Mesh(glowGeo, glowMat);
      glow.position.z = -depth - 0.012;
      glow.renderOrder = 2;
      group.add(glow);
      disposables.push(glowGeo, glowMat);
    }

    // Extruded side stack
    for (let i = layerCount; i >= 1; i--) {
      const geo = new THREE.PlaneGeometry(w, h);
      const t = i / layerCount;
      const col = new THREE.Color(o.sideColor).lerp(new THREE.Color(o.sideBright), 1 - t);
      const mat = new THREE.MeshBasicMaterial({
        map: faceTex,
        color: col,
        transparent: true,
        opacity: o.sideOpacity * (0.86 + 0.14 * (1 - t)),
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.z = -(i / layerCount) * depth;
      mesh.position.x = (i / layerCount) * depth * 0.045;
      mesh.position.y = -(i / layerCount) * depth * 0.035;
      mesh.renderOrder = 4 + (layerCount - i);
      group.add(mesh);
      disposables.push(geo, mat);
    }

    // Front face
    const frontGeo = new THREE.PlaneGeometry(w, h);
    const frontMat = new THREE.MeshBasicMaterial({
      map: faceTex,
      transparent: true,
      opacity: o.opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const front = new THREE.Mesh(frontGeo, frontMat);
    front.position.z = 0.002;
    front.renderOrder = 4 + layerCount + 2;
    group.add(front);
    disposables.push(frontGeo, frontMat);

    group.userData.aspect = aspect;
    group.userData.width = w;
    group.userData.height = h;
    group.userData.text = newText;
    group.userData.front = front;
    state = { aspect, w, h, faceTex };
  }

  rebuild(text);
  group.userData.setText = (next) => {
    if (next === group.userData.text) return;
    rebuild(String(next));
  };
  group.userData.opts = o;
  group.userData.setTextOnly = rebuild;
  return group;
}

// Flat screen-friendly label (optional rounded pill background), still a 3D plane.
export function createLabel3D(text, opts = {}) {
  const o = {
    height: 0.34,
    color: '#f4f1ea',
    gradient: null,
    stroke: 'rgba(0,0,0,0)',
    strokeWidth: 0.0,
    sideColor: 'rgba(0,0,0,0)',
    fontSize: 128,
    weight: 600,
    family: FONT_SANS,
    letterSpacing: 1.5,
    padding: 0.16,
    pill: null,
    opacity: 1,
    glowColor: null,
    glowOpacity: 0,
    ...opts,
  };
  return createText3D(text, { ...o, depth: 0, layers: 0 });
}

// Utility: draw text into an existing 2D canvas context (used by posters / blueprint / labels).
export function drawFancyText(ctx, text, x, y, opts = {}) {
  const {
    font = `800 64px ${FONT_SANS}`,
    fill = '#f6f1e7',
    gradient = null,
    stroke = null,
    strokeWidth = 0,
    align = 'left',
    baseline = 'alphabetic',
    letterSpacing = 0,
    shadowColor = null,
    shadowBlur = 0,
    shadowOffsetY = 0,
  } = opts;
  ctx.save();
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${letterSpacing}px`;
  if (shadowColor) {
    ctx.shadowColor = shadowColor;
    ctx.shadowBlur = shadowBlur;
    ctx.shadowOffsetY = shadowOffsetY;
  }
  if (stroke && strokeWidth > 0) {
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke;
    ctx.lineWidth = strokeWidth;
    ctx.strokeText(text, x, y);
  }
  if (gradient) {
    const g = ctx.createLinearGradient(0, y - 60, 0, y + 20);
    gradient.forEach((c, i) => g.addColorStop(i / Math.max(1, gradient.length - 1), c));
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = fill;
  }
  ctx.fillText(text, x, y);
  ctx.restore();
}

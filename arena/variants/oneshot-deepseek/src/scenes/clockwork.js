// Clockwork of Compute — skeletonised haute-horlogerie movement (deep-indigo main plate,
// Côtes de Genève bridges, 5N rose-gold gear train, blued-steel sweep hand, tourbillon,
// moonphase) wrapped in a 60-gem bezel that maps 00:00–24:00 clockwise onto the real
// hourly curve. Every visual is a pure function of localT (12.13 s chapter).

import * as THREE from 'three';
import {
  TAU,
  clamp,
  lerp,
  smoothstep,
  easeInOutSine,
  easeOutCubic,
  easeOutBack,
  mulberry32,
} from '../shared/utils.js';
import {
  makeCanvasTexture,
  glowSprite,
  ringSprite,
  flareTexture,
  createStarfield,
  createBackdrop,
} from '../shared/materials.js';
import { createText3D, createLabel3D, FONT_SANS } from '../shared/text3d.js';
import { createPelicanRider, updatePelicanRider } from '../shared/pelican.js';

// ── Timeline constants (localT, seconds) ─────────────────────────────────────
const T_SLAM = 3.22; // hollow / iced window ends, full power slams back
const T_RAMP = 3.55; // gear speed ramp completes
const T_SW0 = 3.3; // sweep hand leaves 00:00
const T_SW1 = 9.5; // sweep hand reaches 24:00, all 60 gems lit
const T_ACCEL = 9.6; // acceleration begins
const T_END = 12.13; // chapter end (MC4 peak)
const T_CARDS_IN = 4.12;
const T_CARDS_OUT = 9.86;
const T_PEL_IN = 3.35;
const T_PEL_OUT = 7.05;

// ── Geometry / camera constants ──────────────────────────────────────────────
const GEM_COUNT = 60;
const GEM_R = 2.9; // bezel gem radius (world units, dial plane XY)
const PLATE_R = 2.36;
const BEZEL_R = 3.3; // outer radius of the chapter-ring texture
const CAM_FOV = 42;
const CAM_BASE = new THREE.Vector3(0, 3.525, 12.295);
const CAM_LOOK_Y = -0.142;
const CARD_DIST = 3.0;
const PX_PER_UNIT_CARD = 1080 / (2 * Math.tan((CAM_FOV * Math.PI) / 360) * CARD_DIST);
const GEAR_MODULE = 0.05;

// ── Deterministic motion helpers ─────────────────────────────────────────────
// Gear-train speed s(t) in rev/s of wheel A:
//   [0, 3.22] calm iced idle → linear ramp to 0.85 → steady → quadratic sprint to 2.6.
function gearRevs(t) {
  const tt = clamp(t, 0, 13);
  if (tt <= T_SLAM) return 0.085 * tt;
  let r = 0.085 * T_SLAM;
  const d1 = T_RAMP - T_SLAM;
  if (tt <= T_RAMP) {
    const x = (tt - T_SLAM) / d1;
    return r + 0.085 * (tt - T_SLAM) + (0.85 - 0.085) * d1 * x * x * 0.5;
  }
  r += 0.085 * d1 + (0.85 - 0.085) * d1 * 0.5;
  if (tt <= T_ACCEL) return r + 0.85 * (tt - T_RAMP);
  r += 0.85 * (T_ACCEL - T_RAMP);
  const d2 = T_END - T_ACCEL;
  const x = clamp((tt - T_ACCEL) / d2, 0, 2.2);
  return r + 0.85 * (tt - T_ACCEL) + (2.6 - 0.85) * d2 * x * x * x / 3;
}

// 0..24 hour position of the sweep hand used for gem ignition (clamped at 24).
function sweepHours(t) {
  return clamp((t - T_SW0) / (T_SW1 - T_SW0)) * 24;
}

// Sweep-hand revolutions (continues accelerating after 9.5 s).
function sweepRevs(t) {
  let p = clamp((t - T_SW0) / (T_SW1 - T_SW0));
  if (t > T_SW1) {
    const d = t - T_SW1;
    p += 0.16 * d + 0.58 * d * d;
  }
  return p;
}

// 0 = iced / hollow, 1 = full power (fast attack at the 3.22 s slam).
function powerAt(t) {
  return 0.12 * smoothstep(0.7, 3.0, t) + 0.88 * smoothstep(T_SLAM - 0.004, T_SLAM + 0.1, t);
}

// ── Canvas texture builders ──────────────────────────────────────────────────
function roundRectPath(g, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
}

function makePerlageTexture() {
  const S = 1024;
  const C = S / 2;
  return makeCanvasTexture(S, S, (g) => {
    g.fillStyle = '#080f2c';
    g.fillRect(0, 0, S, S);
    const step = 24;
    const R = 21;
    for (let gy = -1; gy < S / step + 1; gy++) {
      for (let gx = -1; gx < S / step + 1; gx++) {
        const ox = gy % 2 === 0 ? 0 : step * 0.5;
        const cx = gx * step + ox;
        const cy = gy * step;
        const gr = g.createRadialGradient(cx - 6, cy - 6, 1, cx, cy, R);
        gr.addColorStop(0, 'rgba(104,136,224,0.32)');
        gr.addColorStop(0.55, 'rgba(46,68,140,0.16)');
        gr.addColorStop(0.9, 'rgba(4,8,22,0.32)');
        gr.addColorStop(1, 'rgba(4,8,22,0)');
        g.fillStyle = gr;
        g.beginPath();
        g.arc(cx, cy, R, 0, TAU);
        g.fill();
        g.strokeStyle = 'rgba(160,190,255,0.12)';
        g.lineWidth = 1.4;
        g.beginPath();
        g.arc(cx, cy, R - 3, Math.PI * 1.05, Math.PI * 1.62);
        g.stroke();
      }
    }
    const vg = g.createRadialGradient(C, C, C * 0.38, C, C, C);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(2,4,14,0.6)');
    g.fillStyle = vg;
    g.fillRect(0, 0, S, S);
    const rng = mulberry32(777);
    for (let i = 0; i < 5200; i++) {
      g.fillStyle = rng() > 0.5 ? 'rgba(160,190,255,0.05)' : 'rgba(0,0,0,0.1)';
      g.fillRect(rng() * S, rng() * S, 1.6, 1.6);
    }
  }, { anisotropy: 4 });
}

// Chapter ring: sandblasted indigo ring with gem channel, minute track, 5-min markers
// and 00 / 06 / 12 / 18 (plus small 03 / 09 / 15 / 21) numerals. Planar UV over outer radius.
function makeChapterRingTexture() {
  const S = 2048;
  const C = S / 2;
  const U = C / BEZEL_R; // px per world unit
  const R = (r) => r * U;
  return makeCanvasTexture(S, S, (g) => {
    g.clearRect(0, 0, S, S);
    const gr = g.createRadialGradient(C, C, R(2.26), C, C, R(3.3));
    gr.addColorStop(0, '#20305f');
    gr.addColorStop(0.3, '#182650');
    gr.addColorStop(0.68, '#0f1a3e');
    gr.addColorStop(1, '#1a2246');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);

    const rng = mulberry32(4411);
    for (let i = 0; i < 11000; i++) {
      const a = rng() * TAU;
      const r = (2.26 + rng() * 1.04) * U;
      g.fillStyle = rng() > 0.5 ? 'rgba(150,180,255,0.055)' : 'rgba(0,0,0,0.09)';
      g.fillRect(C + Math.cos(a) * r, C + Math.sin(a) * r, 2.4, 2.4);
    }

    const ring = (r, w, col) => {
      g.beginPath();
      g.arc(C, C, R(r), 0, TAU);
      g.lineWidth = w;
      g.strokeStyle = col;
      g.stroke();
    };

    // outer rim bevel
    ring(3.285, 11, 'rgba(255,208,164,0.8)');
    ring(3.2, 6, 'rgba(255,208,164,0.6)');
    ring(3.188, 3, 'rgba(18,10,22,0.75)');
    // recessed gem channel (gems sit on r = 2.90)
    g.beginPath();
    g.arc(C, C, R(2.82), 0, TAU);
    g.lineWidth = R(0.4);
    g.strokeStyle = 'rgba(4,8,22,0.82)';
    g.stroke();
    ring(2.63, 5, 'rgba(255,202,152,0.62)');
    ring(2.6, 2, 'rgba(0,0,0,0.55)');
    ring(3.02, 4, 'rgba(255,202,152,0.62)');
    // inner chapter track
    ring(2.355, 6, 'rgba(255,206,162,0.75)');
    ring(2.33, 4, 'rgba(6,10,26,0.7)');
    ring(2.262, 8, 'rgba(8,12,30,0.92)');

    // 60 minute ticks + 5-minute markers (r 3.035–3.175)
    for (let i = 0; i < 60; i++) {
      const a = Math.PI / 2 - (i / 60) * TAU;
      const major = i % 5 === 0;
      const r1 = R(3.035);
      const r2 = R(major ? 3.178 : 3.128);
      g.beginPath();
      g.moveTo(C + Math.cos(a) * r1, C - Math.sin(a) * r1);
      g.lineTo(C + Math.cos(a) * r2, C - Math.sin(a) * r2);
      g.lineWidth = major ? 9 : 4;
      g.lineCap = 'round';
      g.strokeStyle = major ? '#ffd9a6' : 'rgba(216,172,132,0.82)';
      g.stroke();
    }
    // tiny inner index dots between numerals
    for (let i = 0; i < 24; i++) {
      if (i % 3 === 0) continue;
      const a = Math.PI / 2 - (i / 24) * TAU;
      g.beginPath();
      g.arc(C + Math.cos(a) * R(2.475), C - Math.sin(a) * R(2.475), 5, 0, TAU);
      g.fillStyle = 'rgba(226,186,150,0.5)';
      g.fill();
    }

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const h of [0, 6, 12, 18]) {
      const a = Math.PI / 2 - (h / 24) * TAU;
      const x = C + Math.cos(a) * R(2.485);
      const y = C - Math.sin(a) * R(2.485);
      g.font = `700 ${Math.round(0.275 * U)}px ${FONT_SANS}`;
      g.shadowColor = 'rgba(255,170,80,0.85)';
      g.shadowBlur = 22;
      g.fillStyle = '#ffebc8';
      g.fillText(String(h).padStart(2, '0'), x, y + 4);
      g.shadowBlur = 0;
    }
    for (const h of [3, 9, 15, 21]) {
      const a = Math.PI / 2 - (h / 24) * TAU;
      const x = C + Math.cos(a) * R(2.485);
      const y = C - Math.sin(a) * R(2.485);
      g.font = `600 ${Math.round(0.175 * U)}px ${FONT_SANS}`;
      g.fillStyle = 'rgba(214,176,146,0.72)';
      g.fillText(String(h).padStart(2, '0'), x, y + 3);
    }
  }, { anisotropy: 8 });
}

// Côtes de Genève stripes (tileable). linear=true → roughness variant.
function makeGenevaTexture(linear) {
  const S = 256;
  return makeCanvasTexture(S, S, (g) => {
    const bands = 4;
    const bh = S / bands;
    for (let i = 0; i < bands; i++) {
      const y0 = i * bh;
      const gr = g.createLinearGradient(0, y0, 0, y0 + bh);
      if (linear) {
        gr.addColorStop(0, 'rgb(150,150,150)');
        gr.addColorStop(0.3, 'rgb(240,240,240)');
        gr.addColorStop(0.72, 'rgb(180,180,180)');
        gr.addColorStop(1, 'rgb(110,110,110)');
      } else {
        gr.addColorStop(0, 'rgb(118,118,118)');
        gr.addColorStop(0.28, 'rgb(255,255,255)');
        gr.addColorStop(0.7, 'rgb(196,196,196)');
        gr.addColorStop(1, 'rgb(96,96,96)');
      }
      g.fillStyle = gr;
      g.fillRect(0, y0, S, bh + 1);
    }
    // fine brushing lines along the stripe direction
    const rng = mulberry32(5150);
    for (let i = 0; i < 260; i++) {
      const y = rng() * S;
      g.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
      g.fillRect(0, y, S, 1);
    }
  }, { wrap: true, linear: !!linear, anisotropy: 8 });
}

// Frosted icy-silver guilloché dial used at localT = 0 (matches the ocean ripple → dial cut).
function makeSilverDialTexture() {
  const S = 1024;
  const C = S / 2;
  const R = C - 6;
  return makeCanvasTexture(S, S, (g) => {
    g.clearRect(0, 0, S, S);
    const bg = g.createRadialGradient(C - 70, C - 90, 20, C, C, R);
    bg.addColorStop(0, '#f8fbff');
    bg.addColorStop(0.42, '#dce9f8');
    bg.addColorStop(0.8, '#b4cae7');
    bg.addColorStop(1, '#8ea8cf');
    g.fillStyle = bg;
    g.beginPath();
    g.arc(C, C, R, 0, TAU);
    g.fill();

    g.save();
    g.beginPath();
    g.arc(C, C, R, 0, TAU);
    g.clip();
    // engine-turned scalloped rings
    for (let ring = 0; ring < 5; ring++) {
      const rr = 66 + ring * 88;
      const n = 12 + ring * 8;
      const cr = Math.max(24, (rr * Math.PI) / n * 1.35);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + ring * 0.2;
        const x = C + Math.cos(a) * rr;
        const y = C + Math.sin(a) * rr;
        g.strokeStyle = 'rgba(255,255,255,0.6)';
        g.lineWidth = 2.2;
        g.beginPath();
        g.arc(x, y, cr, 0, TAU);
        g.stroke();
        g.strokeStyle = 'rgba(74,106,156,0.34)';
        g.lineWidth = 1.2;
        g.beginPath();
        g.arc(x + 1.5, y + 1.5, cr - 1.5, 0, TAU);
        g.stroke();
      }
    }
    // concentric fine rings
    for (let r = 12; r < R; r += 5) {
      g.strokeStyle = r % 10 === 0 ? 'rgba(255,255,255,0.34)' : 'rgba(90,120,170,0.2)';
      g.lineWidth = 1.2;
      g.beginPath();
      g.arc(C, C, r, 0, TAU);
      g.stroke();
    }
    // radial sunburst
    for (let i = 0; i < 180; i++) {
      const a = (i / 180) * TAU;
      g.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.15)' : 'rgba(60,90,140,0.1)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(C + Math.cos(a) * R * 0.16, C + Math.sin(a) * R * 0.16);
      g.lineTo(C + Math.cos(a) * R, C + Math.sin(a) * R);
      g.stroke();
    }
    // frost grain
    const rng = mulberry32(31415);
    for (let i = 0; i < 5200; i++) {
      const a = rng() * TAU;
      const r = Math.sqrt(rng()) * R;
      g.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.1)' : 'rgba(70,100,150,0.08)';
      g.fillRect(C + Math.cos(a) * r, C + Math.sin(a) * r, 2, 2);
    }
    g.restore();

    // rims
    g.lineWidth = 15;
    g.strokeStyle = '#eff7ff';
    g.beginPath();
    g.arc(C, C, R - 8, 0, TAU);
    g.stroke();
    g.lineWidth = 5;
    g.strokeStyle = 'rgba(120,150,200,0.8)';
    g.beginPath();
    g.arc(C, C, R - 22, 0, TAU);
    g.stroke();
    g.lineWidth = 3;
    g.strokeStyle = '#ffffff';
    g.beginPath();
    g.arc(C, C, R - 38, 0, TAU);
    g.stroke();
    // 60 icy ticks
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * TAU;
      const major = i % 5 === 0;
      g.strokeStyle = 'rgba(255,255,255,0.92)';
      g.lineWidth = major ? 5.5 : 2.4;
      g.beginPath();
      g.moveTo(C + Math.cos(a) * (R - (major ? 88 : 66)), C + Math.sin(a) * (R - (major ? 88 : 66)));
      g.lineTo(C + Math.cos(a) * (R - 44), C + Math.sin(a) * (R - 44));
      g.stroke();
    }
  }, { anisotropy: 8 });
}

function makeMoonSkyTexture() {
  return makeCanvasTexture(256, 256, (g, w, h) => {
    const gr = g.createRadialGradient(w * 0.5, h * 0.42, 8, w * 0.5, h * 0.5, w * 0.56);
    gr.addColorStop(0, '#2e4fb2');
    gr.addColorStop(0.55, '#15265e');
    gr.addColorStop(1, '#070d28');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    const rng = mulberry32(90210);
    for (let i = 0; i < 80; i++) {
      g.fillStyle = `rgba(232,242,255,${0.35 + rng() * 0.55})`;
      g.beginPath();
      g.arc(rng() * w, rng() * h, 0.6 + rng() * 1.6, 0, TAU);
      g.fill();
    }
  });
}

function makeMoonDiscTexture() {
  return makeCanvasTexture(512, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (const [cx, cy] of [[256, 122], [256, 390]]) {
      const gr = g.createRadialGradient(cx - 16, cy - 16, 4, cx, cy, 64);
      gr.addColorStop(0, '#fff8e2');
      gr.addColorStop(0.55, '#ffd88e');
      gr.addColorStop(1, '#d08c38');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(cx, cy, 58, 0, TAU);
      g.fill();
      g.fillStyle = 'rgba(150,92,36,0.38)';
      g.beginPath();
      g.arc(cx - 18, cy + 12, 12, 0, TAU);
      g.fill();
      g.beginPath();
      g.arc(cx + 16, cy - 14, 8, 0, TAU);
      g.fill();
      g.beginPath();
      g.arc(cx + 8, cy + 22, 6, 0, TAU);
      g.fill();
    }
    g.fillStyle = '#d6e6ff';
    for (const [x, y, r] of [[112, 256, 4], [400, 256, 4], [86, 170, 2.6], [426, 344, 2.8], [150, 360, 2.4], [372, 150, 2.4]]) {
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    }
  });
}

function makeMoonMaskTexture() {
  return makeCanvasTexture(512, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.beginPath();
    g.arc(256, 256, 250, 0, TAU);
    g.fillStyle = '#0c1638';
    g.fill();
    g.strokeStyle = 'rgba(120,152,232,0.18)';
    g.lineWidth = 2;
    for (let r = 186; r < 250; r += 9) {
      g.beginPath();
      g.arc(256, 256, r, 0, TAU);
      g.stroke();
    }
    // punch the circular window
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.arc(256, 256, 172, 0, TAU);
    g.fill();
    g.globalCompositeOperation = 'source-over';
    g.lineWidth = 9;
    g.strokeStyle = '#f2b585';
    g.beginPath();
    g.arc(256, 256, 177, 0, TAU);
    g.stroke();
    g.lineWidth = 5;
    g.strokeStyle = 'rgba(255,222,176,0.82)';
    g.beginPath();
    g.arc(256, 256, 246, 0, TAU);
    g.stroke();
  });
}

function drawPetal(g, cx, cy, len, width, angle) {
  g.save();
  g.translate(cx, cy);
  g.rotate(angle);
  const grad = g.createLinearGradient(0, 0, len, 0);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.22, 'rgba(255,246,232,0.86)');
  grad.addColorStop(0.58, 'rgba(255,226,192,0.34)');
  grad.addColorStop(1, 'rgba(255,200,160,0)');
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(len * 0.16, -width, len, 0);
  g.quadraticCurveTo(len * 0.16, width, 0, 0);
  g.fill();
  const core = g.createLinearGradient(0, 0, len * 0.96, 0);
  core.addColorStop(0, 'rgba(255,255,255,1)');
  core.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = core;
  g.beginPath();
  g.moveTo(0, -width * 0.14);
  g.quadraticCurveTo(len * 0.2, -width * 0.24, len * 0.96, 0);
  g.quadraticCurveTo(len * 0.2, width * 0.24, 0, width * 0.14);
  g.fill();
  g.restore();
}

function makeStarTexture(diag) {
  return makeCanvasTexture(512, 512, (g, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    g.clearRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, 130);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)');
    gr.addColorStop(0.22, 'rgba(255,240,220,0.5)');
    gr.addColorStop(0.55, 'rgba(255,200,160,0.12)');
    gr.addColorStop(1, 'rgba(255,180,140,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    const len = diag ? 150 : 246;
    const wd = diag ? 15 : 24;
    const base = diag ? Math.PI / 4 : 0;
    for (let k = 0; k < 4; k++) drawPetal(g, cx, cy, len, wd, base + (k * Math.PI) / 2);
    const g2 = g.createRadialGradient(cx, cy, 0, cx, cy, 205);
    g2.addColorStop(0, 'rgba(255,232,204,0.32)');
    g2.addColorStop(1, 'rgba(255,200,160,0)');
    g.fillStyle = g2;
    g.fillRect(0, 0, w, h);
  }, { anisotropy: 4 });
}

function makeDawnTexture() {
  return makeCanvasTexture(1024, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0.0, 'rgba(255,120,80,0)');
    gr.addColorStop(0.34, 'rgba(255,132,92,0.1)');
    gr.addColorStop(0.6, 'rgba(255,166,112,0.34)');
    gr.addColorStop(0.79, 'rgba(255,206,152,0.78)');
    gr.addColorStop(0.855, 'rgba(255,242,218,1)');
    gr.addColorStop(0.9, 'rgba(255,200,140,0.62)');
    gr.addColorStop(0.96, 'rgba(255,130,80,0.18)');
    gr.addColorStop(1.0, 'rgba(255,100,60,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'destination-in';
    const hg = g.createLinearGradient(0, 0, w, 0);
    hg.addColorStop(0, 'rgba(0,0,0,0)');
    hg.addColorStop(0.2, 'rgba(0,0,0,0.85)');
    hg.addColorStop(0.5, 'rgba(0,0,0,1)');
    hg.addColorStop(0.8, 'rgba(0,0,0,0.85)');
    hg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = hg;
    g.fillRect(0, 0, w, h);
  });
}

function makeCrescentTexture() {
  return makeCanvasTexture(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#ffd9a0';
    g.beginPath();
    g.arc(64, 64, 44, 0, TAU);
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.arc(86, 50, 40, 0, TAU);
    g.fill();
  });
}

// Glass data-card panel. variant: 'left' | 'right'. Canvas 1080×1112 = 2× of 540×556 card px.
function makeCardPanelTexture(variant) {
  const W = 1080;
  const H = 1112;
  return makeCanvasTexture(W, H, (g) => {
    g.clearRect(0, 0, W, H);
    const pad = 10;
    const r = 58;
    roundRectPath(g, pad, pad, W - pad * 2, H - pad * 2, r);
    const bg = g.createLinearGradient(0, 0, W * 0.55, H);
    bg.addColorStop(0, 'rgba(22, 36, 82, 0.82)');
    bg.addColorStop(0.42, 'rgba(10, 18, 46, 0.76)');
    bg.addColorStop(1, 'rgba(5, 9, 26, 0.84)');
    g.fillStyle = bg;
    g.fill();

    g.save();
    roundRectPath(g, pad, pad, W - pad * 2, H - pad * 2, r);
    g.clip();
    // top gloss
    const gl = g.createLinearGradient(0, 0, 0, H * 0.36);
    gl.addColorStop(0, 'rgba(165, 205, 255, 0.2)');
    gl.addColorStop(1, 'rgba(165, 205, 255, 0)');
    g.fillStyle = gl;
    g.fillRect(0, 0, W, H * 0.36);
    // diagonal sheen
    const sh = g.createLinearGradient(0, 0, W, H * 0.55);
    sh.addColorStop(0.0, 'rgba(255,255,255,0)');
    sh.addColorStop(0.3, 'rgba(255,255,255,0.07)');
    sh.addColorStop(0.4, 'rgba(255,255,255,0)');
    g.fillStyle = sh;
    g.fillRect(0, 0, W, H);
    // warm glow in the lower corner
    const wg = g.createRadialGradient(variant === 'left' ? W * 0.82 : W * 0.18, H * 0.9, 10, variant === 'left' ? W * 0.82 : W * 0.18, H * 0.9, W * 0.55);
    wg.addColorStop(0, 'rgba(255, 150, 90, 0.16)');
    wg.addColorStop(1, 'rgba(255, 150, 90, 0)');
    g.fillStyle = wg;
    g.fillRect(0, 0, W, H);
    g.restore();

    // rose-gold border
    const bd = g.createLinearGradient(0, 0, W, H);
    bd.addColorStop(0, 'rgba(255, 216, 164, 0.9)');
    bd.addColorStop(0.35, 'rgba(255, 172, 112, 0.36)');
    bd.addColorStop(0.65, 'rgba(255, 192, 132, 0.3)');
    bd.addColorStop(1, 'rgba(255, 216, 164, 0.78)');
    roundRectPath(g, pad + 2, pad + 2, W - pad * 4, H - pad * 4, r - 2);
    g.lineWidth = 4;
    g.strokeStyle = bd;
    g.stroke();
    roundRectPath(g, pad + 20, pad + 20, W - pad * 2 - 40, H - pad * 2 - 40, r - 18);
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(255, 222, 184, 0.14)';
    g.stroke();

    // corner brackets
    g.strokeStyle = 'rgba(255, 216, 164, 0.92)';
    g.lineWidth = 7;
    g.lineCap = 'round';
    const cb = (x, y, sx, sy) => {
      g.beginPath();
      g.moveTo(x + sx * 62, y);
      g.lineTo(x + sx * 14, y);
      g.quadraticCurveTo(x, y, x, y + sy * 14);
      g.lineTo(x, y + sy * 62);
      g.stroke();
    };
    cb(pad + 26, pad + 26, 1, 1);
    cb(W - pad - 26, pad + 26, -1, 1);
    cb(pad + 26, H - pad - 26, 1, -1);
    cb(W - pad - 26, H - pad - 26, -1, -1);

    // divider with centre diamond
    const divY = variant === 'left' ? 716 : 612;
    const dg = g.createLinearGradient(120, 0, W - 120, 0);
    dg.addColorStop(0, 'rgba(255,206,156,0)');
    dg.addColorStop(0.2, 'rgba(255,206,156,0.55)');
    dg.addColorStop(0.5, 'rgba(255,226,190,0.85)');
    dg.addColorStop(0.8, 'rgba(255,206,156,0.55)');
    dg.addColorStop(1, 'rgba(255,206,156,0)');
    g.fillStyle = dg;
    g.fillRect(120, divY - 1.5, W - 240, 3);
    g.save();
    g.translate(W / 2, divY);
    g.rotate(Math.PI / 4);
    g.fillStyle = 'rgba(255,224,186,0.95)';
    g.fillRect(-9, -9, 18, 18);
    g.restore();
    g.fillStyle = 'rgba(255,206,156,0.6)';
    for (const sx of [-1, 1]) {
      g.beginPath();
      g.arc(W / 2 + sx * 40, divY, 4, 0, TAU);
      g.fill();
    }
  }, { anisotropy: 8 });
}

function makeBarFillTexture() {
  return makeCanvasTexture(256, 32, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, '#ff3d5e');
    gr.addColorStop(0.45, '#ff7a6a');
    gr.addColorStop(0.8, '#ffc46a');
    gr.addColorStop(1, '#ffe6b0');
    g.fillStyle = gr;
    roundRectPath(g, 0, 0, w, h, 14);
    g.fill();
  });
}

function makeBarTrackTexture() {
  return makeCanvasTexture(256, 32, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    roundRectPath(g, 1, 1, w - 2, h - 2, 14);
    g.fillStyle = 'rgba(120, 150, 220, 0.16)';
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(180, 200, 255, 0.28)';
    g.stroke();
  });
}

// Procedural environment cube: warm softbox top, cyan/rose side cards, deep indigo floor.
// Gives the PBR metals real reflections without any external asset.
function makeEnvCube() {
  const S = 128;
  const drawFace = (fn) => {
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    fn(c.getContext('2d'), S);
    return c;
  };
  const blob = (g, x, y, r, stops) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    for (const [p, col] of stops) gr.addColorStop(p, col);
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const vGrad = (g, S, stops) => {
    const gr = g.createLinearGradient(0, 0, 0, S);
    for (const [p, col] of stops) gr.addColorStop(p, col);
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
  };
  // +X (right): cool cyan window
  const px = drawFace((g, s) => {
    vGrad(g, s, [[0, '#2c4a9c'], [0.5, '#12204c'], [1, '#070c1e']]);
    blob(g, s * 0.35, s * 0.32, s * 0.34, [[0, 'rgba(190,240,255,1)'], [0.35, 'rgba(90,200,255,0.55)'], [1, 'rgba(60,140,255,0)']]);
    blob(g, s * 0.72, s * 0.72, s * 0.3, [[0, 'rgba(255,205,150,0.85)'], [1, 'rgba(255,170,110,0)']]);
  });
  // -X (left): rose-gold softbox
  const nx = drawFace((g, s) => {
    vGrad(g, s, [[0, '#3a2f66'], [0.5, '#1a1738'], [1, '#080a1c']]);
    blob(g, s * 0.6, s * 0.3, s * 0.4, [[0, 'rgba(255,225,190,1)'], [0.4, 'rgba(255,170,120,0.5)'], [1, 'rgba(255,140,100,0)']]);
    blob(g, s * 0.25, s * 0.75, s * 0.28, [[0, 'rgba(120,160,255,0.7)'], [1, 'rgba(90,120,255,0)']]);
  });
  // +Y (top): big warm key softbox
  const py = drawFace((g, s) => {
    vGrad(g, s, [[0, '#fff4e0'], [0.38, '#ffd09a'], [0.75, '#8a5a7a'], [1, '#2c2a5c']]);
    blob(g, s * 0.5, s * 0.42, s * 0.42, [[0, 'rgba(255,255,255,1)'], [0.45, 'rgba(255,236,206,0.75)'], [1, 'rgba(255,210,160,0)']]);
    blob(g, s * 0.15, s * 0.7, s * 0.25, [[0, 'rgba(130,220,255,0.75)'], [1, 'rgba(90,180,255,0)']]);
  });
  // -Y (bottom): dark indigo with faint warm bounce
  const ny = drawFace((g, s) => {
    vGrad(g, s, [[0, '#0b1230'], [0.6, '#0a1026'], [1, '#05070f']]);
    blob(g, s * 0.5, s * 0.5, s * 0.4, [[0, 'rgba(120,90,70,0.5)'], [1, 'rgba(80,60,60,0)']]);
  });
  // +Z (front): warm card upper-left, cyan card right
  const pz = drawFace((g, s) => {
    vGrad(g, s, [[0, '#26367e'], [0.5, '#111a40'], [1, '#060a1c']]);
    blob(g, s * 0.3, s * 0.3, s * 0.36, [[0, 'rgba(255,232,200,1)'], [0.4, 'rgba(255,176,116,0.55)'], [1, 'rgba(255,150,100,0)']]);
    blob(g, s * 0.78, s * 0.52, s * 0.3, [[0, 'rgba(130,220,255,0.85)'], [1, 'rgba(90,170,255,0)']]);
  });
  // -Z (back): dim rose
  const nz = drawFace((g, s) => {
    vGrad(g, s, [[0, '#1a1a4a'], [0.5, '#0c1230'], [1, '#05081a']]);
    blob(g, s * 0.5, s * 0.4, s * 0.36, [[0, 'rgba(255,130,150,0.55)'], [1, 'rgba(200,90,140,0)']]);
  });
  const tex = new THREE.CubeTexture([px, nx, py, ny, pz, nz]);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ── Gear geometry ────────────────────────────────────────────────────────────
function gearMetrics(teeth) {
  const pitchR = (GEAR_MODULE * teeth) / 2;
  return {
    pitchR,
    outerR: pitchR + GEAR_MODULE * 0.96,
    rootR: pitchR - GEAR_MODULE * 1.14,
    hubR: Math.max(0.12, pitchR * 0.27),
  };
}

function buildGearGeometry(teeth, spokes, m) {
  const step = TAU / teeth;
  const { pitchR, outerR, rootR, hubR } = m;
  const shape = new THREE.Shape();
  const add = (r, a, first) => {
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (first) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  };
  let first = true;
  for (let k = 0; k < teeth; k++) {
    const a0 = k * step;
    const pts = [
      [rootR, a0 - 0.31 * step],
      [pitchR, a0 - 0.25 * step],
      [outerR, a0 - 0.155 * step],
      [outerR, a0 + 0.155 * step],
      [pitchR, a0 + 0.25 * step],
      [rootR, a0 + 0.31 * step],
      [rootR, a0 + 0.5 * step],
    ];
    for (const [r, a] of pts) {
      add(r, a, first);
      first = false;
    }
  }
  shape.closePath();

  const rimT = Math.max(0.055, pitchR * 0.13);
  const ro = rootR - rimT;
  const ri = hubR + 0.055;
  if (spokes > 0 && ro - ri > 0.075) {
    const spokeW = clamp(pitchR * 0.13, 0.05, 0.105);
    const halfSector = Math.PI / spokes;
    const halfOut = Math.max(0.07, halfSector - (spokeW * 0.5) / ro);
    const halfIn = Math.max(0.12, halfSector - (spokeW * 0.5) / ri);
    for (let s = 0; s < spokes; s++) {
      const c = (s + 0.5) * (TAU / spokes) + 0.14;
      const hole = new THREE.Path();
      hole.absarc(0, 0, ro, c - halfOut, c + halfOut, false);
      hole.absarc(0, 0, ri, c + halfIn, c - halfIn, true);
      hole.closePath();
      shape.holes.push(hole);
    }
  }

  const thickness = clamp(pitchR * 0.11, 0.07, 0.125);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.013,
    bevelSize: 0.013,
    bevelSegments: 2,
    curveSegments: 10,
    steps: 1,
  });
  geo.translate(0, 0, -thickness * 0.5);
  return { geo, thickness };
}

// Gear tree: every child is positioned at exact pitch-circle distance from its parent
// along phi, with tooth/gap phase solved so teeth visibly interleave.
const GEAR_TREE = [
  { id: 'A', teeth: 40, pos: [-0.55, 0.62], z: 0.2, spokes: 5, mat: 'goldPolished', drop: [0.25, 1.05], lift: [-0.55, 1.15], spin: 2.2 },
  { id: 'B', teeth: 30, parent: 'A', phi: -10, z: 0.24, spokes: 6, mat: 'goldSatin', drop: [0.55, 1.1], lift: [0.75, 0.85], spin: -1.9 },
  { id: 'C', teeth: 24, parent: 'B', phi: -112, z: 0.28, spokes: 5, mat: 'champagne', drop: [0.92, 1.15], lift: [0.45, -0.95], spin: 1.8 },
  { id: 'D', teeth: 16, parent: 'A', phi: 55, z: 0.3, spokes: 4, mat: 'goldSatin', drop: [0.85, 0.85], lift: [0.25, 0.75], spin: -2.4 },
  { id: 'E', teeth: 12, parent: 'A', phi: 195, z: 0.31, spokes: 0, mat: 'blued', drop: [1.05, 0.85], lift: [-0.65, 0.25], spin: 2.6 },
  { id: 'F', teeth: 10, parent: 'B', phi: 90, z: 0.33, spokes: 0, mat: 'goldPolished', drop: [1.2, 0.85], lift: [0.55, 0.55], spin: -2.8 },
  { id: 'G', teeth: 12, parent: 'C', phi: -10, z: 0.34, spokes: 0, mat: 'champagne', drop: [1.45, 0.85], lift: [0.6, -0.5], spin: 2.6 },
  { id: 'H', teeth: 10, parent: 'C', phi: 160, z: 0.16, spokes: 0, mat: 'steel', drop: [1.3, 0.8], lift: [-0.35, -0.4], spin: -2.8 },
];

// ── 2D hand / bridge shapes ──────────────────────────────────────────────────
function capsuleShape(length, halfW) {
  const s = new THREE.Shape();
  const h = length * 0.5;
  s.absarc(-h, 0, halfW, Math.PI * 0.5, Math.PI * 1.5, false);
  s.lineTo(h, -halfW);
  s.absarc(h, 0, halfW, -Math.PI * 0.5, Math.PI * 0.5, false);
  s.lineTo(-h, halfW);
  s.closePath();
  return s;
}

function extrudeShape(shape, depth, bevel) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 14,
    steps: 1,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

// Dauphine-style hand with a diamond cut-out, pointing +Y.
function makeHandGeometry(len, halfW, tailLen, cut) {
  const s = new THREE.Shape();
  s.moveTo(0, len);
  s.lineTo(halfW, len * 0.22);
  s.lineTo(halfW * 0.86, 0);
  s.lineTo(halfW * 0.72, -tailLen * 0.55);
  s.lineTo(halfW * 0.9, -tailLen * 0.72);
  s.lineTo(halfW * 0.55, -tailLen);
  s.lineTo(-halfW * 0.55, -tailLen);
  s.lineTo(-halfW * 0.9, -tailLen * 0.72);
  s.lineTo(-halfW * 0.72, -tailLen * 0.55);
  s.lineTo(-halfW * 0.86, 0);
  s.lineTo(-halfW, len * 0.22);
  s.closePath();
  if (cut) {
    const y0 = len * 0.3;
    const y1 = len * 0.78;
    const ym = (y0 + y1) * 0.5;
    const hw = halfW * 0.3;
    const p = new THREE.Path();
    p.moveTo(0, y1);
    p.lineTo(hw, ym);
    p.lineTo(0, y0);
    p.lineTo(-hw, ym);
    p.closePath();
    s.holes.push(p);
  }
  return extrudeShape(s, 0.03, 0.008);
}

// Sweep hand: long blued lance reaching the gem ring, counterweight tail, pierced diamond.
function makeSweepHandGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, 2.7);
  s.lineTo(0.03, 2.4);
  s.lineTo(0.074, 0.34);
  s.lineTo(0.098, 0.02);
  s.lineTo(0.07, -0.3);
  s.lineTo(0.155, -0.4);
  s.lineTo(0.155, -0.54);
  s.lineTo(0.07, -0.64);
  s.lineTo(0, -0.66);
  s.lineTo(-0.07, -0.64);
  s.lineTo(-0.155, -0.54);
  s.lineTo(-0.155, -0.4);
  s.lineTo(-0.07, -0.3);
  s.lineTo(-0.098, 0.02);
  s.lineTo(-0.074, 0.34);
  s.lineTo(-0.03, 2.4);
  s.closePath();
  // pierced diamond near the tip
  const p = new THREE.Path();
  p.moveTo(0, 2.34);
  p.lineTo(0.042, 2.2);
  p.lineTo(0, 2.06);
  p.lineTo(-0.042, 2.2);
  p.closePath();
  s.holes.push(p);
  // round counterweight hole
  const hole = new THREE.Path();
  hole.absarc(0, -0.47, 0.062, 0, TAU, true);
  s.holes.push(hole);
  return extrudeShape(s, 0.032, 0.009);
}

// ============================================================================
export function createClockwork(ctx) {
  const derived = ctx.derived || {};
  const gemsData = Array.isArray(derived.gems) && derived.gems.length
    ? derived.gems
    : Array.from({ length: GEM_COUNT }, (_, i) => ({
      index: i,
      hourPos: (i / GEM_COUNT) * 24,
      norm: 0.5 + 0.5 * Math.cos(((i / GEM_COUNT) * 24 - 2) * 0.5),
      band: i / GEM_COUNT * 24 >= 1 && i / GEM_COUNT * 24 < 6 ? 'deepNight' : i / GEM_COUNT * 24 >= 8 && i / GEM_COUNT * 24 < 17 ? 'dayLow' : 'evening',
    }));
  const gemCount = gemsData.length;
  const peakGemIndex = clamp(Math.round(Number(derived.peakGemIndex ?? 5)), 0, gemCount - 1);
  const hours = Array.isArray(derived.hours) && derived.hours.length ? derived.hours : [];
  const peakHourInt = ((Math.round(Number(derived.facts?.peakHour ?? 2)) % 24) + 24) % 24;
  const hourTotal = new Array(24).fill(0);
  for (const row of hours) {
    const h = Math.round(Number(row.hour));
    if (h >= 0 && h < 24) hourTotal[h] = Number(row.total) || 0;
  }
  const peakTotal = Math.max(1, Number(derived.peakHourRow?.total) || Math.max(...hourTotal, 1));
  const nightSharePct = clamp(Number(derived.facts?.nightSharePct) || 0, 0, 100);

  // ── Scene / camera ─────────────────────────────────────────────────────────
  const scene = new THREE.Scene();
  scene.environment = makeEnvCube();
  scene.environmentIntensity = 0.7;
  scene.background = new THREE.Color('#04060f');

  const camera = new THREE.PerspectiveCamera(CAM_FOV, 16 / 9, 0.1, 400);
  camera.position.copy(CAM_BASE);
  camera.lookAt(0, CAM_LOOK_Y, 0);
  scene.add(camera);

  // ── Backdrop ───────────────────────────────────────────────────────────────
  const backdrop = createBackdrop({ top: '#0b1436', bottom: '#02040c', accent: '#4a6cff', accentStrength: 0.15 });
  scene.add(backdrop);
  const stars = createStarfield({ count: 520, radius: 70, innerRadius: 26, seed: 4517, size: 1.5, opacity: 0.7, accent: '#ffd9a0', accentChance: 0.2, twinkle: 0.4 });
  scene.add(stars);

  // big soft glow behind the movement
  const backGlow = glowSprite({ color: '#4f7dff', size: 1, opacity: 0.3, depthTest: true });
  backGlow.position.set(0, 0.1, -1.6);
  backGlow.scale.set(15, 11.5, 1);
  scene.add(backGlow);

  // ── Lights ─────────────────────────────────────────────────────────────────
  const hemi = new THREE.HemisphereLight(0x9fc2ff, 0x150e26, 0.6);
  scene.add(hemi);
  const keyDir = new THREE.DirectionalLight(0xffd2a0, 1.6);
  keyDir.position.set(3.2, 6.5, 8);
  scene.add(keyDir);
  const warmPoint = new THREE.PointLight(0xffb070, 24, 18, 2);
  warmPoint.position.set(1.7, 1.9, 3.6);
  scene.add(warmPoint);
  const cyanPoint = new THREE.PointLight(0x59c8ff, 16, 18, 2);
  cyanPoint.position.set(-3.6, -1.2, 2.8);
  scene.add(cyanPoint);
  const rosePoint = new THREE.PointLight(0xff5c8a, 10, 16, 2);
  rosePoint.position.set(-0.6, -2.4, 2.4);
  scene.add(rosePoint);
  const centerLight = new THREE.PointLight(0xffd6a8, 0, 10, 2);
  centerLight.position.set(0, 0, 1.7);
  scene.add(centerLight);
  const horizonLight = new THREE.PointLight(0xff9a5c, 0, 16, 2);
  horizonLight.position.set(0, -3.2, 2.8);
  scene.add(horizonLight);

  // ── Shared textures / materials ────────────────────────────────────────────
  const texPerlage = makePerlageTexture();
  const texChapter = makeChapterRingTexture();
  const texGeneva = makeGenevaTexture(false);
  const texGenevaRough = makeGenevaTexture(true);
  texGeneva.repeat.set(1.5, 1.5);
  texGenevaRough.repeat.set(1.5, 1.5);

  const goldPolished = new THREE.MeshStandardMaterial({ color: '#f6b78c', metalness: 0.95, roughness: 0.2, emissive: '#3a1a08', emissiveIntensity: 0.35 });
  const goldSatin = new THREE.MeshStandardMaterial({ color: '#dc9a6c', metalness: 0.9, roughness: 0.34, emissive: '#2e1406', emissiveIntensity: 0.3 });
  const champagne = new THREE.MeshStandardMaterial({ color: '#ffca90', metalness: 0.92, roughness: 0.22, emissive: '#3a2208', emissiveIntensity: 0.32 });
  const bluedSteel = new THREE.MeshStandardMaterial({ color: '#3a6bff', metalness: 0.9, roughness: 0.22, emissive: '#17358f', emissiveIntensity: 0.65 });
  const darkSteel = new THREE.MeshStandardMaterial({ color: '#6a7aa6', metalness: 0.88, roughness: 0.3, emissive: '#0e1730', emissiveIntensity: 0.4 });
  const rhodium = new THREE.MeshStandardMaterial({ color: '#c8d2e8', metalness: 0.9, roughness: 0.26, emissive: '#141c30', emissiveIntensity: 0.35 });
  const gearMatMap = { goldPolished, goldSatin, champagne, blued: bluedSteel, steel: darkSteel };
  const rubyMat = new THREE.MeshPhysicalMaterial({ color: '#ff2d55', emissive: '#ff1a45', emissiveIntensity: 1.7, metalness: 0.1, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.05, flatShading: true });
  const rubyMatHot = new THREE.MeshPhysicalMaterial({ color: '#ff5a6e', emissive: '#ff3050', emissiveIntensity: 2.4, metalness: 0.1, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.04, flatShading: true });

  // ── Movement root ──────────────────────────────────────────────────────────
  const mech = new THREE.Group();
  scene.add(mech);

  // Main plate (sandblasted indigo + perlage)
  const plateMat = new THREE.MeshStandardMaterial({ map: texPerlage, color: '#ffffff', metalness: 0.5, roughness: 0.62, emissive: '#060c20', emissiveIntensity: 0.45 });
  const plate = new THREE.Mesh(new THREE.CircleGeometry(PLATE_R, 96), plateMat);
  plate.position.z = 0;
  mech.add(plate);

  // Chapter ring (bezel)
  const ringMat = new THREE.MeshStandardMaterial({ map: texChapter, roughness: 0.5, metalness: 0.55, emissive: '#ffffff', emissiveMap: texChapter, emissiveIntensity: 0.5 });
  const chapterRing = new THREE.Mesh(new THREE.RingGeometry(2.26, BEZEL_R, 160, 1), ringMat);
  chapterRing.position.z = 0.05;
  mech.add(chapterRing);

  // outer case rings
  const caseRing = new THREE.Mesh(new THREE.TorusGeometry(3.31, 0.05, 14, 180), goldPolished);
  caseRing.position.z = 0.04;
  mech.add(caseRing);
  const caseRing2 = new THREE.Mesh(new THREE.TorusGeometry(3.43, 0.02, 10, 180), darkSteel);
  caseRing2.position.z = 0.0;
  mech.add(caseRing2);

  // faint orbital halos around the case
  const orbitA = ringSprite({ color: '#ffbe7a', size: 8.4, opacity: 0.16 });
  orbitA.position.z = -0.12;
  mech.add(orbitA);
  const orbitB = ringSprite({ color: '#59c8ff', size: 9.6, opacity: 0.1 });
  orbitB.position.z = -0.14;
  mech.add(orbitB);

  // ── Gear train ─────────────────────────────────────────────────────────────
  const gears = [];
  const gearById = {};
  const hubGeo = new THREE.CylinderGeometry(1, 1, 1, 24);
  hubGeo.rotateX(Math.PI / 2);
  const smallGemGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0.0, 0.078),
    new THREE.Vector2(0.056, 0.078),
    new THREE.Vector2(0.098, 0.024),
    new THREE.Vector2(0.098, -0.004),
    new THREE.Vector2(0.0, -0.072),
  ], 8);
  smallGemGeo.rotateX(Math.PI / 2);

  for (let i = 0; i < GEAR_TREE.length; i++) {
    const def = GEAR_TREE[i];
    const m = gearMetrics(def.teeth);
    let x;
    let y;
    let phase;
    let rel;
    if (!def.parent) {
      [x, y] = def.pos;
      phase = 0.12;
      rel = 1;
    } else {
      const p = gearById[def.parent];
      const phi = (def.phi * Math.PI) / 180;
      const dist = p.m.pitchR + m.pitchR;
      x = p.x + Math.cos(phi) * dist;
      y = p.y + Math.sin(phi) * dist;
      rel = -p.rel * (p.m.teeth / def.teeth);
      phase = phi + Math.PI - (Math.PI - p.m.teeth * (phi - p.phase)) / def.teeth;
    }
    const { geo, thickness } = buildGearGeometry(def.teeth, def.spokes, m);
    const mat = gearMatMap[def.mat] || goldPolished;
    const group = new THREE.Group();
    const wheel = new THREE.Mesh(geo, mat);
    group.add(wheel);

    // hub boss + ruby bearing
    const hubMat = def.mat === 'blued' || def.mat === 'steel' ? goldSatin : rhodium;
    const hub = new THREE.Mesh(hubGeo, hubMat);
    hub.scale.set(m.hubR * 0.92, m.hubR * 0.92, thickness + 0.06);
    hub.position.z = 0.01;
    group.add(hub);
    const jewel = new THREE.Mesh(smallGemGeo, rubyMat);
    const js = Math.max(0.55, m.hubR * 4.2);
    jewel.scale.setScalar(js);
    jewel.position.z = thickness * 0.5 + 0.055;
    group.add(jewel);

    group.position.set(x, y, def.z);
    mech.add(group);
    const g = { def, i, m, x, y, phase, rel, group, jewel, z: def.z };
    gears.push(g);
    gearById[def.id] = g;
  }

  // lock pulse rings for the three giant wheels
  const lockRings = gears.slice(0, 3).map((g) => {
    const r = ringSprite({ color: '#ffd2a0', size: 1, opacity: 0 });
    r.position.set(g.x, g.y, g.z + 0.12);
    r.visible = false;
    mech.add(r);
    return { sprite: r, g, tLock: g.def.drop[0] + g.def.drop[1] };
  });

  // ── Bridges (Côtes de Genève) with jewel bearings + blued screws ───────────
  const bridgeGold = new THREE.MeshStandardMaterial({ map: texGeneva, roughnessMap: texGenevaRough, color: '#efae80', metalness: 0.92, roughness: 0.3, emissive: '#2a1206', emissiveIntensity: 0.38 });
  const bridgeRhodium = new THREE.MeshStandardMaterial({ map: texGeneva, roughnessMap: texGenevaRough, color: '#aebbe4', metalness: 0.9, roughness: 0.32, emissive: '#0d1430', emissiveIntensity: 0.42 });
  const screwGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.04, 20);
  screwGeo.rotateX(Math.PI / 2);
  const slotGeo = new THREE.BoxGeometry(0.085, 0.016, 0.02);
  const slotMat = new THREE.MeshBasicMaterial({ color: '#040814' });
  const chatonGeo = new THREE.CylinderGeometry(0.09, 0.1, 0.05, 20);
  chatonGeo.rotateX(Math.PI / 2);
  const bridgeZ = 0.42;

  function addJewel(x, y, z, scale = 1) {
    const chaton = new THREE.Mesh(chatonGeo, goldPolished);
    chaton.position.set(x, y, z);
    chaton.scale.setScalar(scale);
    mech.add(chaton);
    const gem = new THREE.Mesh(smallGemGeo, rubyMatHot);
    gem.position.set(x, y, z + 0.03);
    gem.scale.setScalar(0.8 * scale);
    mech.add(gem);
  }
  function addScrew(x, y, z, rot) {
    const s = new THREE.Mesh(screwGeo, bluedSteel);
    s.position.set(x, y, z);
    mech.add(s);
    const slot = new THREE.Mesh(slotGeo, slotMat);
    slot.position.set(x, y, z + 0.021);
    slot.rotation.z = rot;
    mech.add(slot);
  }

  const BRIDGES = [
    { a: [-1.86, 1.24], b: [-0.05, 1.15], w: 0.15, mat: bridgeGold },
    { a: [0.36, 0.6], b: [1.96, 0.92], w: 0.13, mat: bridgeRhodium },
    { a: [-1.88, -0.36], b: [-0.78, -0.8], w: 0.12, mat: bridgeGold },
  ];
  for (const b of BRIDGES) {
    const ax = b.a[0];
    const ay = b.a[1];
    const bx = b.b[0];
    const by = b.b[1];
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx);
    const mx = (ax + bx) * 0.5;
    const my = (ay + by) * 0.5;
    const geo = extrudeShape(capsuleShape(len, b.w), 0.1, 0.022);
    const mesh = new THREE.Mesh(geo, b.mat);
    mesh.position.set(mx, my, bridgeZ);
    mesh.rotation.z = ang;
    mech.add(mesh);
    // dark seat shadow under the bridge
    const seat = new THREE.Mesh(extrudeShape(capsuleShape(len + 0.04, b.w + 0.035), 0.05, 0.005), new THREE.MeshBasicMaterial({ color: '#040814' }));
    seat.position.set(mx, my, bridgeZ - 0.085);
    seat.rotation.z = ang;
    mech.add(seat);
    // jewel bearings near both ends + screws
    const ux = dx / len;
    const uy = dy / len;
    for (const s of [-1, 1]) {
      const d = len * 0.5 - 0.17;
      addJewel(mx + ux * s * d, my + uy * s * d, bridgeZ + 0.075, 1.0);
      const d2 = len * 0.5 - 0.33;
      const off = b.w * 0.42;
      addScrew(mx + ux * s * d2 - uy * off, my + uy * s * d2 + ux * off, bridgeZ + 0.07, 0.5 + s * 0.9);
    }
  }

  // ── Hands ──────────────────────────────────────────────────────────────────
  const hourHand = new THREE.Mesh(makeHandGeometry(1.42, 0.125, 0.3, true), goldSatin);
  hourHand.position.z = 0.6;
  mech.add(hourHand);
  const minuteHand = new THREE.Mesh(makeHandGeometry(1.9, 0.085, 0.26, true), goldPolished);
  minuteHand.position.z = 0.635;
  mech.add(minuteHand);

  const sweepHand = new THREE.Group();
  sweepHand.position.z = 0.675;
  mech.add(sweepHand);
  const sweepMesh = new THREE.Mesh(makeSweepHandGeometry(), bluedSteel);
  sweepHand.add(sweepMesh);
  const sweepInlay = new THREE.Mesh(new THREE.BoxGeometry(0.016, 1.25, 0.014), goldPolished);
  sweepInlay.position.set(0, 1.05, 0.03);
  sweepHand.add(sweepInlay);
  const sweepTipRing = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.02, 10, 28), goldPolished);
  sweepTipRing.position.set(0, 2.22, 0.02);
  sweepHand.add(sweepTipRing);
  const sweepTipGem = new THREE.Mesh(smallGemGeo, rubyMatHot);
  sweepTipGem.scale.setScalar(0.62);
  sweepTipGem.position.set(0, 2.22, 0.055);
  sweepHand.add(sweepTipGem);
  const sweepTipGlow = glowSprite({ color: '#ffd6a0', size: 0.5, opacity: 0.55 });
  sweepTipGlow.position.set(0, 2.5, 0.06);
  sweepHand.add(sweepTipGlow);

  // centre stack: rose-gold chaton + central ruby (MC4 focal point)
  const centerChaton = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.14, 28), goldPolished);
  centerChaton.rotation.x = Math.PI / 2;
  centerChaton.position.z = 0.71;
  mech.add(centerChaton);
  const centerRing = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.035, 12, 40), champagne);
  centerRing.position.z = 0.79;
  mech.add(centerRing);
  const centerRubyMat = new THREE.MeshPhysicalMaterial({ color: '#ff3a5c', emissive: '#ff2148', emissiveIntensity: 1.5, metalness: 0.1, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.04, flatShading: true });
  const centerRuby = new THREE.Mesh(smallGemGeo, centerRubyMat);
  centerRuby.scale.set(2.5, 2.5, 2.5);
  centerRuby.position.z = 0.86;
  mech.add(centerRuby);

  // ── Tourbillon at 6 o'clock ────────────────────────────────────────────────
  const TOURB = { x: 0, y: -1.78 };
  const tourbRecess = new THREE.Mesh(new THREE.CircleGeometry(0.4, 48), new THREE.MeshBasicMaterial({ color: '#04081a' }));
  tourbRecess.position.set(TOURB.x, TOURB.y, 0.1);
  mech.add(tourbRecess);
  const tourbBase = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.03, 10, 48), goldSatin);
  tourbBase.position.set(TOURB.x, TOURB.y, 0.3);
  mech.add(tourbBase);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * TAU + 0.5;
    const pillar = new THREE.Mesh(smallGemGeo, rubyMat);
    pillar.scale.setScalar(0.34);
    pillar.position.set(TOURB.x + Math.cos(a) * 0.4, TOURB.y + Math.sin(a) * 0.4, 0.36);
    mech.add(pillar);
  }
  // hairspring: spiral tube
  const springPts = [];
  for (let i = 0; i <= 180; i++) {
    const u = i / 180;
    const ang = u * TAU * 4.6;
    const r = 0.045 + u * 0.2;
    springPts.push(new THREE.Vector3(Math.cos(ang) * r, Math.sin(ang) * r, 0));
  }
  const springGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(springPts), 220, 0.0075, 6, false);
  const springMat = new THREE.MeshStandardMaterial({ color: '#4a82ff', metalness: 0.85, roughness: 0.25, emissive: '#1d49c8', emissiveIntensity: 0.85 });
  const hairspring = new THREE.Mesh(springGeo, springMat);
  hairspring.position.set(TOURB.x, TOURB.y, 0.37);
  mech.add(hairspring);

  const cage = new THREE.Group();
  cage.position.set(TOURB.x, TOURB.y, 0.46);
  mech.add(cage);
  const cageRing = new THREE.Mesh(new THREE.TorusGeometry(0.345, 0.02, 10, 48), goldPolished);
  cage.add(cageRing);
  const cageRing2 = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.014, 8, 40), bluedSteel);
  cage.add(cageRing2);
  const balance = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.024, 8, 40), champagne);
  balance.position.z = -0.045;
  cage.add(balance);
  for (let k = 0; k < 3; k++) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.036, 0.028), goldPolished);
    const a = (k / 3) * TAU;
    arm.position.set(Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0.012);
    arm.rotation.z = a;
    cage.add(arm);
  }
  const cageJewel = new THREE.Mesh(smallGemGeo, rubyMatHot);
  cageJewel.scale.setScalar(0.72);
  cageJewel.position.z = 0.05;
  cage.add(cageJewel);

  // ── Moonphase subdial ──────────────────────────────────────────────────────
  const MOON = { x: -1.28, y: -1.22 };
  const moonSky = new THREE.Mesh(new THREE.CircleGeometry(0.44, 48), new THREE.MeshBasicMaterial({ map: makeMoonSkyTexture() }));
  moonSky.position.set(MOON.x, MOON.y, 0.36);
  mech.add(moonSky);
  const moonDisc = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), new THREE.MeshBasicMaterial({ map: makeMoonDiscTexture(), transparent: true, depthWrite: false }));
  moonDisc.position.set(MOON.x, MOON.y, 0.375);
  mech.add(moonDisc);
  const moonMask = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.88), new THREE.MeshBasicMaterial({ map: makeMoonMaskTexture(), transparent: true, depthWrite: false }));
  moonMask.position.set(MOON.x, MOON.y, 0.39);
  mech.add(moonMask);
  const moonBezel = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.03, 10, 48), goldPolished);
  moonBezel.position.set(MOON.x, MOON.y, 0.405);
  mech.add(moonBezel);

  // ── 60-gem bezel ───────────────────────────────────────────────────────────
  const gemGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0.0, 0.08),
    new THREE.Vector2(0.056, 0.08),
    new THREE.Vector2(0.098, 0.026),
    new THREE.Vector2(0.098, -0.004),
    new THREE.Vector2(0.0, -0.074),
  ], 8);
  gemGeo.rotateX(Math.PI / 2);

  const gemMeshes = [];
  const gemMats = [];
  const gemPos = [];
  const chatonInst = new THREE.InstancedMesh(
    (() => { const gg = new THREE.CylinderGeometry(0.118, 0.134, 0.07, 8); gg.rotateX(Math.PI / 2); return gg; })(),
    goldSatin,
    gemCount
  );
  const dummy = new THREE.Object3D();
  for (let i = 0; i < gemCount; i++) {
    const gd = gemsData[i];
    const a = Math.PI / 2 - (gd.hourPos / 24) * TAU;
    const x = Math.cos(a) * GEM_R;
    const y = Math.sin(a) * GEM_R;
    gemPos.push({ x, y, a, h: gd.hourPos, norm: clamp(gd.norm, 0, 1.05), band: gd.band });
    const mat = new THREE.MeshPhysicalMaterial({
      color: '#2e4078',
      emissive: '#0d1838',
      emissiveIntensity: 0.2,
      metalness: 0.2,
      roughness: 0.08,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      flatShading: true,
    });
    gemMats.push(mat);
    const mesh = new THREE.Mesh(gemGeo, mat);
    mesh.position.set(x, y, 0.17);
    mesh.rotation.z = a;
    mech.add(mesh);
    gemMeshes.push(mesh);

    dummy.position.set(x, y, 0.1);
    dummy.rotation.set(0, 0, a);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    chatonInst.setMatrixAt(i, dummy.matrix);
  }
  chatonInst.instanceMatrix.needsUpdate = true;
  mech.add(chatonInst);

  // gem halo points (one draw call, per-gem colour + size updated each frame)
  const haloPos = new Float32Array(gemCount * 3);
  const haloCol = new Float32Array(gemCount * 3);
  const haloSize = new Float32Array(gemCount);
  for (let i = 0; i < gemCount; i++) {
    haloPos[i * 3] = gemPos[i].x;
    haloPos[i * 3 + 1] = gemPos[i].y;
    haloPos[i * 3 + 2] = 0.2;
    haloSize[i] = 0.0001;
  }
  const haloGeo = new THREE.BufferGeometry();
  haloGeo.setAttribute('position', new THREE.BufferAttribute(haloPos, 3));
  haloGeo.setAttribute('aColor', new THREE.BufferAttribute(haloCol, 3));
  haloGeo.setAttribute('aSize', new THREE.BufferAttribute(haloSize, 1));
  const haloMat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 1080 / (2 * Math.tan((CAM_FOV * Math.PI) / 360)) } },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      uniform float uScale;
      varying vec3 vColor;
      void main() {
        vColor = aColor;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.6), 1.0, 170.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float d = length(p) * 2.0;
        float core = exp(-d * d * 7.0);
        float halo = exp(-d * d * 2.3) * 0.45;
        float a = clamp((core + halo) * 0.9, 0.0, 1.0);
        if (a < 0.004) discard;
        gl_FragColor = vec4(vColor * a * 1.45, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const halos = new THREE.Points(haloGeo, haloMat);
  halos.frustumCulled = false;
  halos.renderOrder = 3;
  mech.add(halos);

  // peak-gem flare (four-way star + glow + pulsing ring)
  const peak = gemPos[peakGemIndex];
  const peakFlare = new THREE.Group();
  peakFlare.position.set(peak.x, peak.y, 0.34);
  mech.add(peakFlare);
  const peakGlow = glowSprite({ color: '#ffd89a', size: 1, opacity: 0 });
  peakFlare.add(peakGlow);
  const peakFlareMatH = new THREE.MeshBasicMaterial({ map: flareTexture(), color: '#ffe4b8', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const peakFlareH = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), peakFlareMatH);
  peakFlareH.renderOrder = 4;
  peakFlare.add(peakFlareH);
  const peakFlareMatV = peakFlareMatH.clone();
  const peakFlareV = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), peakFlareMatV);
  peakFlareV.rotation.z = Math.PI / 2;
  peakFlareV.renderOrder = 4;
  peakFlare.add(peakFlareV);
  const peakRing = ringSprite({ color: '#ffcf8a', size: 1, opacity: 0 });
  peakFlare.add(peakRing);

  // ── Opening silver guilloché dial (localT 0 → 1) ───────────────────────────
  const silverGroup = new THREE.Group();
  silverGroup.position.set(0, 0, 0.96);
  scene.add(silverGroup);
  const silverMat = new THREE.MeshBasicMaterial({ map: makeSilverDialTexture(), transparent: true, opacity: 1, depthWrite: false });
  const silverDisc = new THREE.Mesh(new THREE.CircleGeometry(1.35, 96), silverMat);
  silverDisc.renderOrder = 5;
  silverGroup.add(silverDisc);
  const silverGlow = glowSprite({ color: '#bfe2ff', size: 4.6, opacity: 0.5 });
  silverGlow.position.z = -0.06;
  silverGroup.add(silverGlow);
  const thawRings = [0, 1, 2, 3].map((k) => {
    const r = ringSprite({ color: k % 2 === 0 ? '#d8f0ff' : '#9cc8ff', size: 1, opacity: 0 });
    r.position.z = 0.02;
    silverGroup.add(r);
    return r;
  });

  // ── MC4 star / hypercube ───────────────────────────────────────────────────
  const starGroup = new THREE.Group();
  starGroup.position.set(0, 0, 1.2);
  scene.add(starGroup);
  const starGlow = glowSprite({ color: '#ffdcb2', size: 1, opacity: 0 });
  starGroup.add(starGlow);
  const starMatA = new THREE.MeshBasicMaterial({ map: makeStarTexture(false), color: '#ffd4a8', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const starA = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), starMatA);
  starA.renderOrder = 40;
  starGroup.add(starA);
  const starMatB = new THREE.MeshBasicMaterial({ map: makeStarTexture(true), color: '#ff8896', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const starB = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), starMatB);
  starB.renderOrder = 41;
  starGroup.add(starB);
  const starRings = [0, 1, 2].map((k) => {
    const r = ringSprite({ color: k === 1 ? '#ff9a86' : '#ffd2a0', size: 1, opacity: 0 });
    r.renderOrder = 39;
    starGroup.add(r);
    return r;
  });

  // tesseract wireframes (gold outer, cyan inner)
  const HC_VERTS = [];
  for (let i = 0; i < 16; i++) {
    HC_VERTS.push([i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1, i & 8 ? 1 : -1]);
  }
  const HC_EDGES = [];
  for (let i = 0; i < 16; i++) {
    for (let b = 0; b < 4; b++) {
      const j = i ^ (1 << b);
      if (j > i) HC_EDGES.push([i, j]);
    }
  }
  function makeHypercube(color, opacity) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(HC_EDGES.length * 6), 3));
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
    const lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    lines.renderOrder = 42;
    return lines;
  }
  const hyperGold = makeHypercube('#ffd2a0', 0);
  const hyperCyan = makeHypercube('#7fe6ff', 0);
  starGroup.add(hyperGold, hyperCyan);

  function updateHypercube(lines, scale, a, b, c, rotZ) {
    const attr = lines.geometry.attributes.position;
    const arr = attr.array;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const cb = Math.cos(b);
    const sb = Math.sin(b);
    const cc = Math.cos(c);
    const sc = Math.sin(c);
    const cr = Math.cos(rotZ);
    const sr = Math.sin(rotZ);
    const proj = new Float32Array(16 * 3);
    for (let i = 0; i < 16; i++) {
      const v = HC_VERTS[i];
      const x1 = v[0] * ca - v[3] * sa;
      const w1 = v[0] * sa + v[3] * ca;
      const y1 = v[1] * cb - w1 * sb;
      const w2 = v[1] * sb + w1 * cb;
      const z1 = v[2] * cc - w2 * sc;
      const w3 = v[2] * sc + w2 * cc;
      const k = (2.35 / (2.9 - w3)) * scale;
      const px = x1 * k;
      const py = y1 * k;
      proj[i * 3] = px * cr - py * sr;
      proj[i * 3 + 1] = px * sr + py * cr;
      proj[i * 3 + 2] = z1 * k;
    }
    for (let e = 0; e < HC_EDGES.length; e++) {
      const [i0, i1] = HC_EDGES[e];
      arr[e * 6] = proj[i0 * 3];
      arr[e * 6 + 1] = proj[i0 * 3 + 1];
      arr[e * 6 + 2] = proj[i0 * 3 + 2];
      arr[e * 6 + 3] = proj[i1 * 3];
      arr[e * 6 + 4] = proj[i1 * 3 + 1];
      arr[e * 6 + 5] = proj[i1 * 3 + 2];
    }
    attr.needsUpdate = true;
  }

  // centre glow (slam flash + MC4 bloom)
  const centerGlow = glowSprite({ color: '#ffd4a4', size: 1, opacity: 0 });
  centerGlow.position.set(0, 0, 1.0);
  scene.add(centerGlow);
  const slamRing = ringSprite({ color: '#ffd9a8', size: 1, opacity: 0 });
  slamRing.position.set(0, 0, 1.05);
  slamRing.visible = false;
  scene.add(slamRing);

  // ── Pelican on quantum-glider ──────────────────────────────────────────────
  const pelican = createPelicanRider({ pose: 'quantum-glider' });
  const pu = pelican.userData;
  if (pu.keyLight) pu.keyLight.intensity = 2.3;
  if (pu.rimLight) pu.rimLight.intensity = 1.7;
  if (pu.frontFill) pu.frontFill.intensity = 0.9;
  pelican.scale.setScalar(0.19);
  pelican.visible = false;
  scene.add(pelican);

  // ── Camera-attached layer: dawn horizon, ice tint, data cards ──────────────
  const dawnGroup = new THREE.Group();
  camera.add(dawnGroup);
  const dawnMat = new THREE.MeshBasicMaterial({ map: makeDawnTexture(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
  const dawnPlane = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 1.7), dawnMat);
  dawnPlane.position.set(0, -0.58, -4.2);
  dawnPlane.renderOrder = -5;
  dawnGroup.add(dawnPlane);
  const dawnGlow = glowSprite({ color: '#ff9a66', size: 1, opacity: 0, depthTest: false });
  dawnGlow.position.set(0, -0.78, -4.25);
  dawnGlow.scale.set(6.8, 2.6, 1);
  dawnGlow.renderOrder = -6;
  dawnGroup.add(dawnGlow);

  const iceMat = new THREE.MeshBasicMaterial({ color: '#2f55d8', transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
  const icePlane = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.8), iceMat);
  icePlane.position.set(0, 0, -3.6);
  icePlane.renderOrder = -4;
  camera.add(icePlane);

  // ── Data cards (camera-attached, screen-space crisp) ───────────────────────
  const cardRoot = new THREE.Group();
  cardRoot.position.set(0, 0, -CARD_DIST);
  camera.add(cardRoot);

  const PXU = PX_PER_UNIT_CARD;
  const px3 = (px, py, dz = 0) => new THREE.Vector3((px - 960) / PXU, (540 - py) / PXU, dz);
  function makeCard(cx, cy, variant) {
    const group = new THREE.Group();
    const origin = px3(cx, cy, 0);
    group.position.copy(origin);
    cardRoot.add(group);
    const at = (px, py, dz = 0) => new THREE.Vector3((px - cx) / PXU, (cy - py) / PXU, dz);
    const panelMat = new THREE.MeshBasicMaterial({ map: makeCardPanelTexture(variant), transparent: true, depthWrite: false });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(540 / PXU, 556 / PXU), panelMat);
    panel.position.copy(at(cx, cy, 0));
    panel.renderOrder = 1;
    group.add(panel);
    return { group, origin, at, panel };
  }

  const cardMats = {
    line: new THREE.MeshBasicMaterial({ color: '#ffcf94', transparent: true, opacity: 0.6, depthWrite: false }),
    barRuby: new THREE.MeshBasicMaterial({ color: '#ff4d6e', transparent: true, opacity: 0.95, depthWrite: false }),
    barGold: new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 1.0, depthWrite: false }),
    barCyan: new THREE.MeshBasicMaterial({ color: '#59e3ff', transparent: true, opacity: 0.9, depthWrite: false }),
    barAmethyst: new THREE.MeshBasicMaterial({ color: '#b48bff', transparent: true, opacity: 0.9, depthWrite: false }),
    barIndigo: new THREE.MeshBasicMaterial({ color: '#3a58c4', transparent: true, opacity: 0.72, depthWrite: false }),
    axis: null,
  };

  // LEFT CARD — calls (hero) + 24h histogram
  const LC = { cx: 334, cy: 512 };
  const leftCard = makeCard(LC.cx, LC.cy, 'left');
  const callsLabel = createLabel3D(' ', { height: 0.095, color: '#ffd9a4', weight: 700, letterSpacing: 6, glowColor: '#ff9a4a', glowOpacity: 0.3 });
  callsLabel.position.copy(leftCard.at(LC.cx, 298, 0.02));
  leftCard.group.add(callsLabel);
  for (const s of [-1, 1]) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(38 / PXU, 1.6 / PXU), cardMats.line);
    line.position.copy(leftCard.at(LC.cx + s * 144, 298, 0.02));
    line.renderOrder = 2;
    leftCard.group.add(line);
  }
  const callsText = createText3D(' ', {
    height: 0.46, depth: 0.15, layers: 9, padding: 0.06, weight: 800, letterSpacing: 2,
    gradient: ['#fff8e6', '#ffc163'], stroke: '#ffe2ad', sideColor: '#6b3410', sideBright: '#d98f42',
    glowColor: '#ffb055', glowOpacity: 0.2,
  });
  callsText.position.copy(leftCard.at(LC.cx, 468, 0.06));
  leftCard.group.add(callsText);

  const barGeo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const bars = [];
  const histBaseY = 736;
  const histX0 = 128;
  const histStep = (540 - histX0) / 24;
  for (let h = 0; h < 24; h++) {
    const norm = clamp(hourTotal[h] / peakTotal, 0, 1);
    let mat = cardMats.barIndigo;
    if (h === peakHourInt) mat = cardMats.barGold;
    else if (h >= 1 && h < 6) mat = cardMats.barRuby;
    else if (h >= 8 && h < 17) mat = cardMats.barIndigo;
    else mat = h % 2 === 0 ? cardMats.barCyan : cardMats.barAmethyst;
    const bar = new THREE.Mesh(barGeo, mat);
    bar.position.copy(leftCard.at(histX0 + (h + 0.5) * histStep, histBaseY, 0.03));
    bar.scale.set(11 / PXU, 0.001, 1);
    bar.renderOrder = 2;
    leftCard.group.add(bar);
    bars.push({ mesh: bar, hNorm: 8 + 100 * norm, delay: 4.45 + h * 0.022 });
  }
  const peakBarGlow = glowSprite({ color: '#ffd27a', size: 0.2, opacity: 0.8 });
  peakBarGlow.position.copy(leftCard.at(histX0 + (peakHourInt + 0.5) * histStep, histBaseY - (8 + 100), 0.05));
  leftCard.group.add(peakBarGlow);
  for (const [label, px] of [['00', histX0], ['12', LC.cx], ['24', 540]]) {
    const t3 = createLabel3D(label, { height: 0.044, color: '#8ea3d8', weight: 600, letterSpacing: 2 });
    t3.position.copy(leftCard.at(px, 764, 0.02));
    leftCard.group.add(t3);
  }

  // RIGHT CARD — night share + peak hour
  const RC = { cx: 1586, cy: 512 };
  const rightCard = makeCard(RC.cx, RC.cy, 'right');
  const nightLabel = createLabel3D(' ', { height: 0.095, color: '#ffd9a4', weight: 700, letterSpacing: 6, glowColor: '#ff9a4a', glowOpacity: 0.3 });
  nightLabel.position.copy(rightCard.at(RC.cx, 298, 0.02));
  rightCard.group.add(nightLabel);
  for (const s of [-1, 1]) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(38 / PXU, 1.6 / PXU), cardMats.line);
    line.position.copy(rightCard.at(RC.cx + s * 150, 298, 0.02));
    line.renderOrder = 2;
    rightCard.group.add(line);
  }
  const crescent = new THREE.Mesh(
    new THREE.PlaneGeometry(0.07, 0.07),
    new THREE.MeshBasicMaterial({ map: makeCrescentTexture(), transparent: true, opacity: 0.95, depthWrite: false })
  );
  crescent.position.copy(rightCard.at(1372, 297, 0.03));
  crescent.renderOrder = 2;
  rightCard.group.add(crescent);

  const nightText = createText3D(' ', {
    height: 0.36, depth: 0.12, layers: 8, padding: 0.06, weight: 800, letterSpacing: 2,
    gradient: ['#fff6e2', '#ffc46a'], stroke: '#ffe0aa', sideColor: '#743512', sideBright: '#dd8f45',
    glowColor: '#ffb055', glowOpacity: 0.18,
  });
  nightText.position.copy(rightCard.at(RC.cx, 400, 0.06));
  rightCard.group.add(nightText);

  // night-share progress bar
  const barLeftPx = 1376;
  const barRightPx = 1796;
  const barWidthPx = barRightPx - barLeftPx;
  const track = new THREE.Mesh(
    new THREE.PlaneGeometry(barWidthPx / PXU, 0.036),
    new THREE.MeshBasicMaterial({ map: makeBarTrackTexture(), transparent: true, depthWrite: false })
  );
  track.position.copy(rightCard.at((barLeftPx + barRightPx) / 2, 500, 0.03));
  track.renderOrder = 2;
  rightCard.group.add(track);
  const fillGeo = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0);
  const fillMat = new THREE.MeshBasicMaterial({ map: makeBarFillTexture(), transparent: true, depthWrite: false });
  const fillBar = new THREE.Mesh(fillGeo, fillMat);
  fillBar.position.copy(rightCard.at(barLeftPx, 500, 0.04));
  fillBar.scale.set(0.001, 0.028, 1);
  fillBar.renderOrder = 3;
  rightCard.group.add(fillBar);
  const fillTip = glowSprite({ color: '#ffe2b0', size: 0.16, opacity: 0.9 });
  fillTip.position.copy(rightCard.at(barLeftPx, 500, 0.05));
  rightCard.group.add(fillTip);

  const peakLabel = createLabel3D(' ', { height: 0.095, color: '#ffd9a4', weight: 700, letterSpacing: 6, glowColor: '#ff9a4a', glowOpacity: 0.3 });
  peakLabel.position.copy(rightCard.at(RC.cx, 586, 0.02));
  rightCard.group.add(peakLabel);
  for (const s of [-1, 1]) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(38 / PXU, 1.6 / PXU), cardMats.line);
    line.position.copy(rightCard.at(RC.cx + s * 150, 586, 0.02));
    line.renderOrder = 2;
    rightCard.group.add(line);
  }
  const peakText = createText3D(' ', {
    height: 0.3, depth: 0.11, layers: 8, padding: 0.06, weight: 800, letterSpacing: 2,
    gradient: ['#fff2e0', '#ff8f6c'], stroke: '#ffd0a2', sideColor: '#6e1c18', sideBright: '#cf5a40',
    glowColor: '#ff8a5a', glowOpacity: 0.2,
  });
  peakText.position.copy(rightCard.at(RC.cx, 676, 0.06));
  rightCard.group.add(peakText);

  // 24-hour dot strip (peak hour glows)
  const dotGeo = new THREE.CircleGeometry(1, 16);
  const dots = [];
  const dotX0 = 1376;
  const dotStep = (1796 - 1376) / 23;
  for (let h = 0; h < 24; h++) {
    let mat = cardMats.barIndigo;
    let r = 0.0082;
    if (h === peakHourInt) { mat = cardMats.barGold; r = 0.0165; }
    else if (h >= 1 && h < 6) { mat = cardMats.barRuby; r = 0.0105; }
    else if (h >= 8 && h < 17) { mat = cardMats.barIndigo; r = 0.0072; }
    else { mat = h % 2 === 0 ? cardMats.barCyan : cardMats.barAmethyst; r = 0.0092; }
    const dot = new THREE.Mesh(dotGeo, mat);
    dot.position.copy(rightCard.at(dotX0 + h * dotStep, 752, 0.03));
    dot.scale.setScalar(0.0001);
    dot.renderOrder = 2;
    rightCard.group.add(dot);
    dots.push({ mesh: dot, r, delay: 4.85 + h * 0.014 });
  }
  const peakDotGlow = glowSprite({ color: '#ffd27a', size: 0.17, opacity: 0.85 });
  peakDotGlow.position.copy(rightCard.at(dotX0 + peakHourInt * dotStep, 752, 0.05));
  rightCard.group.add(peakDotGlow);

  // card fade bookkeeping
  let cardFade = [];
  let lastCardAlpha = 0;
  function collectFade() {
    cardFade = [];
    const seen = new Set();
    for (const root of [leftCard.group, rightCard.group]) {
      root.traverse((o) => {
        if (!o.material) return;
        const arr = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of arr) {
          if (seen.has(m)) continue;
          seen.add(m);
          if ('opacity' in m) cardFade.push({ m, base: m.opacity });
        }
      });
    }
  }
  function applyCardAlpha(a) {
    lastCardAlpha = a;
    for (const f of cardFade) f.m.opacity = f.base * a;
  }

  // ── Locale sync ────────────────────────────────────────────────────────────
  const fits = { calls: 1, night: 1, peak: 1 };
  let curLang = null;
  function fitScale(obj, maxW) {
    const w = obj.userData.width || 1;
    return Math.min(1, maxW / w);
  }
  function syncLocale(lang) {
    const l = lang === 'en' ? 'en' : 'zh';
    if (l === curLang) return;
    curLang = l;
    const v = ctx.view(l);
    callsText.userData.setText(v.calls);
    nightText.userData.setText(v.nightShare);
    peakText.userData.setText(v.peakHour);
    callsLabel.userData.setText(ctx.t('label_calls', l));
    nightLabel.userData.setText(ctx.t('label_nightShare', l));
    peakLabel.userData.setText(ctx.t('label_peakHour', l));
    fits.calls = fitScale(callsText, 0.95);
    fits.night = fitScale(nightText, 0.95);
    fits.peak = fitScale(peakText, 0.95);
    collectFade();
    applyCardAlpha(lastCardAlpha);
  }
  syncLocale('zh');

  // ── Per-frame colour scratch ───────────────────────────────────────────────
  const C_RUBY = new THREE.Color('#ff2a4c');
  const C_GOLD = new THREE.Color('#ffd27a');
  const C_CYAN = new THREE.Color('#59e3ff');
  const C_AMETHYST = new THREE.Color('#b48bff');
  const C_DAY = new THREE.Color('#2c48b0');
  const C_DAY_EM = new THREE.Color('#223c9e');
  const C_UNLIT = new THREE.Color('#31437e');
  const C_WHITE = new THREE.Color('#fff2da');
  const cA = new THREE.Color();
  const cB = new THREE.Color();
  const cBackCool = new THREE.Color('#4f7dff');
  const cBackWarm = new THREE.Color('#ff9668');
  const cBack = new THREE.Color();
  const cIce = new THREE.Color('#59c8ff');
  const cWarm = new THREE.Color('#ffb070');

  // ── Update ─────────────────────────────────────────────────────────────────
  function update(localT, duration, env) {
    const t = clamp(Number.isFinite(localT) ? localT : 0, 0, 12.3);
    if (env && env.lang) syncLocale(env.lang);

    const power = powerAt(t);
    const slam = t >= T_SLAM ? Math.exp(-(t - T_SLAM) * 3.2) : 0;
    const revs = gearRevs(t);
    const hSweep = sweepHours(t);
    const starIn = smoothstep(10.55, 11.45, t);
    const starGrow = smoothstep(10.6, T_END, t);
    const starPow = Math.pow(starGrow, 1.35);
    const hyperIn = smoothstep(11.3, 12.05, t);
    const dawnIn = smoothstep(10.95, 12.05, t);
    const focus = smoothstep(9.4, 11.5, t);

    // ── Camera ───────────────────────────────────────────────────────────────
    const zIn = easeInOutSine(smoothstep(3.25, 9.45, t));
    const zAcc = Math.pow(smoothstep(T_ACCEL, T_END, t), 1.55);
    let k = 1.025 - 0.025 * smoothstep(0, T_SLAM, t);
    k -= 0.085 * zIn + 0.315 * zAcc + 0.022 * slam;
    const lat = 0.2 * Math.sin(zIn * Math.PI * 0.9) - 0.1 * zAcc;
    camera.position.set(lat, CAM_BASE.y * k + 0.1 * Math.sin(zIn * Math.PI), CAM_BASE.z * k);
    camera.lookAt(0, CAM_LOOK_Y * k, 0);
    camera.updateMatrixWorld();

    // ── Lights / tone ────────────────────────────────────────────────────────
    // MC4 star burst: dim the base lighting as the additive star grows, so the hand-off to dawn stays readable.
    const starDim = 1 - 0.66 * starPow;
    hemi.intensity = (lerp(0.95, 0.55, power) + slam * 0.25) * starDim;
    keyDir.intensity = (lerp(0.5, 1.9, power) + slam * 1.2) * (1 - 0.6 * starPow);
    warmPoint.intensity = (lerp(4, 24, power) + slam * 24) * (1 - 0.72 * starPow);
    cyanPoint.intensity = (lerp(24, 13, power) + slam * 8) * (1 - 0.4 * starPow);
    rosePoint.intensity = (lerp(4, 10, power) + slam * 6) * starDim;
    centerLight.intensity = 2 + 8 * focus + 3 * starPow + slam * 16;
    horizonLight.intensity = 9 * dawnIn;
    warmPoint.color.copy(cIce).lerp(cWarm, power);
    scene.environmentIntensity = (lerp(0.62, 0.95, power) + slam * 0.15) * starDim;
    ringMat.emissiveIntensity = (lerp(0.3, 0.52, power) + slam * 0.25) * (1 - 0.35 * starPow);
    iceMat.opacity = (1 - power) * 0.1;
    cBack.copy(cBackCool).lerp(cBackWarm, power * 0.8);
    backGlow.material.color.copy(cBack);
    backGlow.material.opacity = (0.24 + 0.1 * power + 0.16 * slam) * (1 - 0.7 * starPow) + 0.02 * starPow;
    backdrop.material.uniforms.uAccent.value.copy(cBack);
    backdrop.material.uniforms.uAccentStrength.value = 0.13 + 0.06 * power + 0.025 * starPow;
    stars.rotation.z = t * 0.006;
    stars.material.uniforms.uTime.value = t;

    // ── Movement emerge (0 → 1 s) ────────────────────────────────────────────
    const emerge = smoothstep(0.05, 1.05, t);
    const mechScale = lerp(0.93, 1, easeOutCubic(emerge));
    mech.scale.setScalar(mechScale);
    mech.position.z = lerp(-0.35, 0, easeOutCubic(emerge));
    orbitA.rotation.z = t * 0.06;
    orbitB.rotation.z = -t * 0.04;
    orbitA.material.opacity = 0.1 + 0.1 * power;
    orbitB.material.opacity = 0.07 + 0.07 * power;

    // ── Gears ────────────────────────────────────────────────────────────────
    for (const g of gears) {
      const d = g.def.drop;
      if (t < d[0]) {
        g.group.visible = false;
        continue;
      }
      g.group.visible = true;
      const u = clamp((t - d[0]) / d[1]);
      const e = easeOutCubic(u) + 0.055 * Math.sin(Math.PI * clamp((u - 0.55) / 0.45));
      const inv = 1 - e;
      g.group.position.set(
        g.x + g.def.lift[0] * inv,
        g.y + g.def.lift[1] * inv,
        g.z + 0.78 * inv * inv
      );
      g.group.rotation.z = g.phase + g.rel * TAU * revs + g.def.spin * inv * 2.2;
      g.group.scale.setScalar(0.8 + 0.2 * clamp(e, 0, 1.1));
      g.jewel.material = g.i < 3 ? rubyMatHot : rubyMat;
    }
    for (const lr of lockRings) {
      const dt = t - lr.tLock;
      if (dt > 0 && dt < 0.7) {
        const p = dt / 0.7;
        lr.sprite.visible = true;
        const sz = 0.7 + 3.4 * easeOutCubic(p);
        lr.sprite.scale.set(sz, sz, 1);
        lr.sprite.material.opacity = 0.55 * (1 - p) * (1 - p);
      } else {
        lr.sprite.visible = false;
      }
    }

    // ── Hands / tourbillon / moonphase ───────────────────────────────────────
    hourHand.rotation.z = -TAU * (0.012 * t + 0.035 * revs);
    minuteHand.rotation.z = -TAU * (0.045 * t + 0.5 * revs);
    const swRevs = sweepRevs(t);
    sweepHand.rotation.z = -TAU * swRevs;
    const tipPulse = 0.55 + 0.25 * Math.sin(t * 5.2);
    sweepTipGlow.material.opacity = (0.3 + 0.45 * power) * tipPulse + slam * 0.3;
    sweepTipGlow.scale.setScalar(0.42 + 0.14 * tipPulse + 0.3 * slam);

    cage.rotation.z = -TAU * 0.62 * revs;
    hairspring.rotation.z = TAU * 0.22 * revs;
    const hs = 1 + 0.055 * Math.sin(revs * TAU * 3.2);
    hairspring.scale.set(hs, hs, 1);
    springMat.emissiveIntensity = 0.5 + 0.5 * power;
    moonDisc.rotation.z = -0.3 * t * (0.35 + 0.65 * power);

    centerRubyMat.emissiveIntensity = 1.4 + 1.0 * power + 3.2 * focus + 1.2 * Math.sin(t * 7.5) * starPow + slam * 2.0;
    const crs = 2.5 * (1 + 0.1 * focus + 0.06 * Math.sin(t * 8) * starPow);
    centerRuby.scale.set(crs, crs, crs);

    // ── 60 gems ──────────────────────────────────────────────────────────────
    let peakLit = 0;
    let peakFlash = 0;
    for (let i = 0; i < gemCount; i++) {
      const gp = gemPos[i];
      const h = gp.h;
      const norm = gp.norm;
      const band = gp.band;
      const lit = smoothstep(h - 0.22, h + 0.22, hSweep);
      const flash = lit > 0.001 ? Math.exp(-Math.max(0, hSweep - h - 0.16) * 1.35) * lit : 0;
      const breath = 0.92 + 0.08 * Math.sin(t * (band === 'deepNight' ? 3.6 : band === 'dayLow' ? 1.5 : 2.6) + i * 0.61);
      let intensity;
      let hSize;
      let haloGain;
      if (band === 'deepNight') {
        const hot = smoothstep(0.8, 1.0, norm);
        cA.copy(C_RUBY).lerp(C_GOLD, hot * 0.92);
        cB.copy(C_RUBY).lerp(C_GOLD, 0.18 + hot * 0.72);
        intensity = (1.3 + 1.65 * norm) * breath;
        hSize = 0.55 + 0.62 * norm;
        haloGain = 0.85 + 0.5 * norm;
      } else if (band === 'dayLow') {
        cA.copy(C_DAY);
        cB.copy(C_DAY_EM);
        intensity = (0.24 + 0.2 * norm) * breath;
        hSize = 0.26 + 0.2 * norm;
        haloGain = 0.36;
      } else {
        const base = i % 2 === 0 ? C_CYAN : C_AMETHYST;
        cA.copy(base);
        cB.copy(base);
        intensity = (0.62 + 0.78 * norm) * breath;
        hSize = 0.38 + 0.36 * norm;
        haloGain = 0.62 + 0.4 * norm;
      }
      const mat = gemMats[i];
      mat.color.copy(C_UNLIT).lerp(cA, lit);
      mat.emissive.copy(cB).lerp(C_WHITE, clamp(flash * 0.55, 0, 0.75));
      mat.emissiveIntensity = 0.16 * (1 - lit) + lit * (intensity * (1 + 1.4 * flash) + 0.2) + flash * 1.6;
      const sc = 1 + 0.42 * flash + (i === peakGemIndex ? 0.12 * lit : 0);
      gemMeshes[i].scale.set(sc, sc, sc);
      // halo
      const gain = lit * haloGain * (1 + 0.85 * flash);
      haloCol[i * 3] = cA.r * gain;
      haloCol[i * 3 + 1] = cA.g * gain;
      haloCol[i * 3 + 2] = cA.b * gain;
      haloSize[i] = lit > 0.001 ? hSize * (1 + 0.5 * flash) * (0.9 + 0.1 * breath) : 0.0001;
      if (i === peakGemIndex) {
        peakLit = lit;
        peakFlash = flash;
      }
    }
    haloGeo.attributes.aColor.needsUpdate = true;
    haloGeo.attributes.aSize.needsUpdate = true;

    // peak gem flare
    const peakT0 = T_SW0 + (peak.h / 24) * (T_SW1 - T_SW0);
    const sincePeak = t - peakT0;
    const pulse = 0.8 + 0.2 * Math.sin(t * 5.2);
    peakFlare.visible = peakLit > 0.01;
    if (peakFlare.visible) {
      peakGlow.material.opacity = clamp(peakLit * (0.5 * pulse + 0.1) + peakFlash * 0.65, 0, 1);
      const gs = 1.0 + 0.3 * pulse + 0.7 * peakFlash;
      peakGlow.scale.set(gs, gs, 1);
      const fOp = clamp(peakLit * (0.55 + 0.22 * Math.sin(t * 4.6)) + peakFlash * 0.55, 0, 1);
      peakFlareMatH.opacity = fOp;
      peakFlareMatV.opacity = fOp;
      const fs = 2.1 + 0.35 * Math.sin(t * 4.6) + 1.3 * peakFlash;
      peakFlareH.scale.set(fs, fs, 1);
      peakFlareV.scale.set(fs, fs, 1);
      if (peakLit > 0.3 && sincePeak > 0) {
        const ph = (sincePeak * 1.1) % 1;
        peakRing.visible = true;
        const rs = 0.5 + 2.1 * ph;
        peakRing.scale.set(rs, rs, 1);
        peakRing.material.opacity = (1 - ph) * (1 - ph) * 0.6 * peakLit;
      } else {
        peakRing.visible = false;
      }
    }

    // ── Opening silver dial + thaw rings ─────────────────────────────────────
    if (t < 1.08) {
      silverGroup.visible = true;
      const fade = 1 - smoothstep(0.3, 1.0, t);
      const grow = smoothstep(0.18, 1.05, t);
      silverMat.opacity = fade;
      silverDisc.rotation.z = t * 0.28;
      silverGroup.scale.setScalar(1 + 0.24 * grow);
      silverGlow.material.opacity = 0.5 * fade;
      for (let k = 0; k < thawRings.length; k++) {
        const r = thawRings[k];
        const u = clamp((t - (0.08 + k * 0.09)) / 0.85);
        if (u > 0 && u < 1) {
          r.visible = true;
          const sz = 2.6 + k * 0.5 + 3.4 * easeOutCubic(u);
          r.scale.set(sz, sz, 1);
          r.material.opacity = 0.75 * (1 - u) * (1 - u);
        } else {
          r.visible = false;
        }
      }
    } else {
      silverGroup.visible = false;
    }

    // ── Slam flash + centre glow ─────────────────────────────────────────────
    if (t >= T_SLAM && t < T_SLAM + 0.8) {
      const p = (t - T_SLAM) / 0.8;
      slamRing.visible = true;
      const ss = 0.8 + 8.0 * easeOutCubic(p);
      slamRing.scale.set(ss, ss, 1);
      slamRing.material.opacity = 0.8 * (1 - p) * (1 - p);
    } else {
      slamRing.visible = false;
    }
    const cgOp = clamp(0.16 + 0.1 * power + 0.26 * starIn + 0.55 * slam, 0, 1);
    centerGlow.material.opacity = cgOp * 0.85;
    const cgS = 1.5 + 0.9 * starIn + 1.1 * starPow + 2.0 * slam;
    centerGlow.scale.set(cgS, cgS, 1);

    // ── MC4 star flare + hypercube + dawn ────────────────────────────────────
    const len = lerp(2.2, 10.6, starPow);
    starMatA.opacity = 0.55 * starIn;
    starA.scale.set(len, len, 1);
    starA.rotation.z = 0.045 * Math.sin(t * 0.9);
    starMatB.opacity = 0.34 * starIn;
    const lenB = len * 0.56;
    starB.scale.set(lenB, lenB, 1);
    starB.rotation.z = Math.PI / 4 + (t - 10.6) * 0.22;
    const sg = 1.05 + 1.5 * starPow;
    starGlow.scale.set(sg, sg, 1);
    starGlow.material.opacity = 0.34 * starIn;
    for (let k = 0; k < starRings.length; k++) {
      const r = starRings[k];
      if (t > 10.55) {
        const ph = ((t - 10.55) * 0.8 + k / 3) % 1;
        r.visible = true;
        const rs = 1.2 + 11.5 * ph;
        r.scale.set(rs, rs, 1);
        r.material.opacity = (1 - ph) * (1 - ph) * 0.5 * starIn;
      } else {
        r.visible = false;
      }
    }
    hyperGold.visible = hyperIn > 0.005;
    hyperCyan.visible = hyperIn > 0.005;
    if (hyperGold.visible) {
      const hT = t - 11.2;
      updateHypercube(hyperGold, 1.15 + 1.25 * hyperIn, hT * 1.3, hT * 0.85 + 0.6, hT * 0.5, 0.2 + hT * 0.35);
      updateHypercube(hyperCyan, 0.72 + 0.72 * hyperIn, -hT * 0.9 + 0.4, hT * 1.1, -hT * 0.6, -0.4 - hT * 0.5);
      hyperGold.material.opacity = 0.6 * hyperIn;
      hyperCyan.material.opacity = 0.4 * hyperIn;
    }
    dawnGroup.visible = dawnIn > 0.004;
    if (dawnGroup.visible) {
      dawnMat.opacity = 0.44 * dawnIn;
      dawnGlow.material.opacity = 0.26 * dawnIn;
    }

    // ── Pelican (quantum-glider orbit, 3.35 → 7.05 s) ────────────────────────
    if (t > T_PEL_IN && t < T_PEL_OUT) {
      pelican.visible = true;
      const u = (t - T_PEL_IN) / (T_PEL_OUT - T_PEL_IN);
      const sIn = smoothstep(0.0, 0.16, u);
      const sOut = 1 - smoothstep(0.82, 1.0, u);
      const th = 2.25 - u * 5.7;
      const rx = 2.55 * (0.82 + 0.18 * sIn);
      const ry = 1.55 * (0.82 + 0.18 * sIn);
      const px = Math.cos(th) * rx;
      const py = 0.32 + Math.sin(th) * ry;
      const pz = 1.32 + 0.26 * Math.sin(th * 2 + 0.4);
      pelican.position.set(px, py, pz);
      const heading = Math.atan2(-ry * Math.cos(th), rx * Math.sin(th));
      pelican.rotation.set(0.16, 0, heading);
      pelican.scale.setScalar(Math.max(0.0001, 0.19 * sIn * sOut));
      updatePelicanRider(pelican, t, { pose: 'quantum-glider', speed: 1.35, bob: 0.8 });
    } else {
      pelican.visible = false;
    }

    // ── Data cards ───────────────────────────────────────────────────────────
    const cardIn = smoothstep(T_CARDS_IN, T_CARDS_IN + 0.6, t);
    const cardOut = 1 - smoothstep(9.38, T_CARDS_OUT, t);
    const cardAlpha = cardIn * cardOut;
    if (Math.abs(cardAlpha - lastCardAlpha) > 0.0005) applyCardAlpha(cardAlpha);
    cardRoot.visible = cardAlpha > 0.002;
    if (cardRoot.visible) {
      const slideIn = (1 - cardIn) * 0.11;
      const slideOut = (1 - cardOut) * 0.04;
      const floatY = 0.008 * Math.sin(t * 0.9);
      leftCard.group.position.set(leftCard.origin.x - slideIn - slideOut, leftCard.origin.y + floatY, 0);
      rightCard.group.position.set(rightCard.origin.x + slideIn + slideOut, rightCard.origin.y + floatY, 0);

      const popC = 0.84 + 0.16 * easeOutBack(smoothstep(4.2, 4.95, t));
      callsText.scale.setScalar(fits.calls * popC);
      const popN = 0.84 + 0.16 * easeOutBack(smoothstep(4.32, 5.05, t));
      nightText.scale.setScalar(fits.night * popN);
      const popP = 0.84 + 0.16 * easeOutBack(smoothstep(4.5, 5.25, t));
      peakText.scale.setScalar(fits.peak * popP);

      // histogram bars
      for (const b of bars) {
        const rv = easeOutCubic(clamp((t - b.delay) / 0.55));
        b.mesh.scale.set(11 / PXU, Math.max(0.0001, b.hNorm / PXU) * rv, 1);
      }
      const peakBarRv = easeOutCubic(clamp((t - (4.45 + peakHourInt * 0.022)) / 0.55));
      const peakBarAnchor = leftCard.at(histX0 + (peakHourInt + 0.5) * histStep, histBaseY, 0.05);
      peakBarGlow.position.set(peakBarAnchor.x, peakBarAnchor.y + ((8 + 100) * peakBarRv) / PXU, 0.05);
      peakBarGlow.scale.setScalar(0.2 + 0.05 * Math.sin(t * 5.0));
      peakBarGlow.material.opacity = 0.8 * peakBarRv;

      // night-share bar
      const barRv = easeOutCubic(clamp((t - 4.85) / 0.75));
      const fillW = (barWidthPx * (nightSharePct / 100)) / PXU;
      fillBar.scale.set(Math.max(0.0001, fillW * barRv), 0.028, 1);
      fillTip.position.x = rightCard.at(barLeftPx, 500, 0.05).x + fillW * barRv;
      fillTip.material.opacity = 0.9 * barRv * (0.8 + 0.2 * Math.sin(t * 5.2));
      fillTip.scale.setScalar(0.15 + 0.03 * Math.sin(t * 5.2));

      // 24h dot strip
      for (const d of dots) {
        const rv = clamp((t - d.delay) / 0.42);
        const sc = d.r * (0.45 + 0.55 * easeOutBack(rv)) * (rv > 0 ? 1 : 0);
        d.mesh.scale.setScalar(Math.max(0.0001, sc));
      }
      const peakDotRv = clamp((t - (4.85 + peakHourInt * 0.014)) / 0.42);
      peakDotGlow.material.opacity = 0.85 * peakDotRv * (0.78 + 0.22 * Math.sin(t * 5.2));
      peakDotGlow.scale.setScalar(0.15 + 0.035 * Math.sin(t * 5.2));
    }
  }

  function onLocale(env) {
    syncLocale(env && env.lang ? env.lang : ctx.lang || 'zh');
  }

  return { scene, camera, update, onLocale };
}

// 2D energy overlay for the five Match Cut windows. Drawn above WebGL, below captions/HUD.

import { MATCH_CUTS, DURATION, clamp } from './timeline.js';
import { mulberry32, TAU, smoothstep } from '../shared/utils.js';

const W = 1920;
const H = 1080;

function makeParticles(seed, count) {
  const rng = mulberry32(seed);
  const arr = [];
  for (let i = 0; i < count; i++) {
    arr.push({
      a: rng() * TAU,
      r: 0.25 + rng() * 0.9,
      s: 0.4 + rng() * 1.2,
      d: rng(),
      hue: rng(),
    });
  }
  return arr;
}

export function createTransitionOverlay(canvas) {
  const ctx = canvas.getContext('2d');
  const parts = {
    wheel: makeParticles(1711, 90),
    infinity: makeParticles(3011, 110),
    wave: makeParticles(5011, 100),
    ripple: makeParticles(6711, 90),
    star: makeParticles(7911, 90),
  };

  function clear() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
  }

  function drawWheel(a, p, cx, cy) {
    const e = Math.sin(p * Math.PI);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalCompositeOperation = 'lighter';
    // Photon ring expanding / contracting
    const r = 130 + 260 * (1 - e) + 90 * p;
    for (let k = 0; k < 3; k++) {
      const rr = r + k * 16;
      ctx.strokeStyle = k === 0 ? `rgba(255,225,160,${0.55 * a})` : `rgba(255,170,80,${0.28 * a})`;
      ctx.lineWidth = k === 0 ? 3.2 : 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, rr, 0, TAU);
      ctx.stroke();
    }
    // spokes / streaks
    for (const s of parts.wheel) {
      const r1 = 90 + 280 * p * s.r;
      const r2 = r1 + 90 * s.s * (0.4 + e);
      ctx.strokeStyle = s.hue > 0.55 ? `rgba(255,214,140,${0.36 * a * s.d})` : `rgba(89,227,255,${0.28 * a * s.d})`;
      ctx.lineWidth = 1 + s.s;
      ctx.beginPath();
      const ang = s.a + p * 0.7 * (s.hue > 0.5 ? 1 : -1);
      ctx.moveTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
      ctx.lineTo(Math.cos(ang) * r2, Math.sin(ang) * r2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawInfinity(a, p, cx, cy) {
    const e = Math.sin(p * Math.PI);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalCompositeOperation = 'lighter';
    // Lemniscate bridge
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = `rgba(255,214,140,${0.5 * a})`;
    ctx.beginPath();
    for (let i = 0; i <= 140; i++) {
      const t = (i / 140) * TAU;
      const x = Math.cos(t) * 300 * (0.8 + 0.2 * e);
      const y = Math.sin(t * 2) * 130 * (0.8 + 0.2 * e);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.strokeStyle = `rgba(89,227,255,${0.3 * a})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i <= 140; i++) {
      const t = (i / 140) * TAU;
      const x = Math.cos(t) * 330;
      const y = Math.sin(t * 2) * 148;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    for (const s of parts.infinity) {
      const t = s.a + p * 2.2 * s.s;
      const x = Math.cos(t) * (250 + s.d * 160);
      const y = Math.sin(t * 2) * (100 + s.d * 70);
      ctx.fillStyle = s.hue > 0.5 ? `rgba(255,214,140,${0.55 * a * s.d})` : `rgba(120,235,255,${0.5 * a * s.d})`;
      ctx.beginPath();
      ctx.arc(x, y, 1.2 + s.s * 1.5, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawWave(a, p, cx, cy) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 5; k++) {
      ctx.strokeStyle = k % 2 === 0 ? `rgba(44,242,201,${(0.38 - k * 0.05) * a})` : `rgba(120,210,255,${(0.3 - k * 0.04) * a})`;
      ctx.lineWidth = 2.6 - k * 0.3;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 24) {
        const nx = x / W;
        const baseY = cy + 120 + k * 26;
        const crest = Math.exp(-((nx - 0.5) ** 2) / 0.035) * 150;
        const y = baseY - crest * (0.65 + 0.35 * p) + Math.sin(nx * 18 + p * 6 + k * 1.3) * 16;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    for (const s of parts.wave) {
      const x = W * s.d;
      const y = cy - 60 + s.r * 220 - p * 80 * s.s + Math.sin(s.a + p * 4) * 24;
      ctx.fillStyle = s.hue > 0.6 ? `rgba(190,255,240,${0.5 * a * s.d})` : `rgba(255,220,150,${0.4 * a * s.d})`;
      ctx.beginPath();
      ctx.arc(x, y, 1 + s.s * 1.6, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawRipple(a, p, cx, cy) {
    const e = Math.sin(p * Math.PI);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalCompositeOperation = 'lighter';
    // Icy concentric rings + engraved ticks
    for (let k = 0; k < 5; k++) {
      const rr = 90 + k * 58 + 50 * (1 - e);
      ctx.strokeStyle = k === 0 ? `rgba(210,245,255,${0.5 * a})` : `rgba(150,215,255,${(0.3 - k * 0.035) * a})`;
      ctx.lineWidth = k === 0 ? 3 : 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, rr, 0, TAU);
      ctx.stroke();
    }
    for (let i = 0; i < 60; i++) {
      const ang = (i / 60) * TAU + p * 0.3;
      const r1 = 190;
      const r2 = i % 5 === 0 ? 214 : 204;
      ctx.strokeStyle = `rgba(255,225,170,${0.35 * a})`;
      ctx.lineWidth = i % 5 === 0 ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
      ctx.lineTo(Math.cos(ang) * r2, Math.sin(ang) * r2);
      ctx.stroke();
    }
    // cross-hair star
    ctx.strokeStyle = `rgba(255,235,200,${0.42 * a})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-260 * e, 0);
    ctx.lineTo(260 * e, 0);
    ctx.moveTo(0, -260 * e);
    ctx.lineTo(0, 260 * e);
    ctx.stroke();
    for (const s of parts.ripple) {
      const rr = 120 + s.r * 240 * (0.5 + e);
      ctx.fillStyle = s.hue > 0.5 ? `rgba(220,250,255,${0.55 * a * s.d})` : `rgba(255,220,150,${0.5 * a * s.d})`;
      ctx.beginPath();
      ctx.arc(Math.cos(s.a) * rr, Math.sin(s.a) * rr, 1 + s.s, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawStar(a, p, cx, cy) {
    const e = Math.sin(p * Math.PI);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalCompositeOperation = 'lighter';
    // four-way ruby star flare
    const len = 180 + 380 * e;
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, len * 0.5);
    grad.addColorStop(0, `rgba(255,235,215,${0.55 * a})`);
    grad.addColorStop(0.3, `rgba(255,92,138,${0.28 * a})`);
    grad.addColorStop(1, 'rgba(255,92,138,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, len * 0.5, 0, TAU);
    ctx.fill();
    for (let k = 0; k < 4; k++) {
      ctx.save();
      ctx.rotate((k * Math.PI) / 2 + Math.PI / 4);
      const lg = ctx.createLinearGradient(0, 0, len, 0);
      lg.addColorStop(0, `rgba(255,245,225,${0.85 * a})`);
      lg.addColorStop(0.35, `rgba(255,170,120,${0.45 * a})`);
      lg.addColorStop(1, 'rgba(255,92,138,0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.lineTo(len, 0);
      ctx.lineTo(0, 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    // hypercube wireframe hint
    const s = 80 + 40 * e;
    ctx.strokeStyle = `rgba(255,214,150,${0.32 * a})`;
    ctx.lineWidth = 1.6;
    for (let layer = 0; layer < 2; layer++) {
      const r = layer === 0 ? s : s * 0.55;
      const rot = p * 0.9 + layer * 0.5;
      ctx.beginPath();
      for (let i = 0; i <= 4; i++) {
        const ang = rot + (i / 4) * TAU;
        const x = Math.cos(ang) * r;
        const y = Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    for (const sp of parts.star) {
      const rr = 60 + sp.r * (160 + 200 * e);
      ctx.fillStyle = sp.hue > 0.5 ? `rgba(255,200,150,${0.5 * a * sp.d})` : `rgba(255,120,160,${0.42 * a * sp.d})`;
      ctx.beginPath();
      ctx.arc(Math.cos(sp.a + p * sp.s) * rr, Math.sin(sp.a + p * sp.s) * rr, 1 + sp.s * 1.3, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function update(T) {
    clear();
    for (const cut of MATCH_CUTS) {
      const half = 0.62;
      const dt = T - cut.at;
      if (Math.abs(dt) > half) continue;
      const p = (dt + half) / (half * 2);
      const a = Math.sin(p * Math.PI) ** 1.3;
      const cx = W / 2;
      const cy = H / 2;
      if (cut.motif === 'wheel') drawWheel(a, p, cx, cy);
      else if (cut.motif === 'infinity') drawInfinity(a, p, cx, cy);
      else if (cut.motif === 'wave') drawWave(a, p, cx, cy + 150);
      else if (cut.motif === 'ripple') drawRipple(a, p, cx, cy);
      else if (cut.motif === 'star') drawStar(a, p, cx, cy);
    }
  }

  return { update, clear };
}

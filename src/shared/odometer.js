// Deterministic mechanical odometer DOM component with synchronized clicking SFX.
// Pure function of (value) for rendering; sound is emitted ONLY when update(..., dt>0)
// crosses digit boundaries, so window.__FILM__.setTime deterministic renders stay silent.
import { ensureV2Styles } from './typo.js';

function buildStripHTML() {
  let s = '';
  for (let round = 0; round < 3; round++) {
    for (let d = 0; d < 10; d++) s += `<span>${d}</span>`;
  }
  return s;
}

export function createOdometer({
  parent,
  value = 0,
  format = (v) => String(Math.round(v)),
  fontSize = 120,
  color = '#FFFFFF',
  glow = 'rgba(255,196,96,0.35)',
  textShadow = '0 4px 26px rgba(4,10,24,0.95), 0 0 2px #0A192F',
  className = '',
  ctx = null,
} = {}) {
  ensureV2Styles();
  const el = document.createElement('div');
  el.className = 'v2-odo ' + className;
  el.style.cssText = `font-size:${fontSize}px;font-weight:850;color:${color};letter-spacing:-0.01em;text-shadow:${textShadow};filter:drop-shadow(0 0 24px ${glow});line-height:1;pointer-events:none;`;
  parent.appendChild(el);

  const stripHTML = buildStripHTML();
  let slots = [];
  let lastValue = value;
  let lastDisplayVal = value;
  let lastLockTime = -1;
  let lastShape = '';

  function rebuild(str) {
    el.innerHTML = '';
    slots = [];
    for (const ch of str) {
      if (ch >= '0' && ch <= '9') {
        const col = document.createElement('div');
        col.className = 'v2-odo-col';
        const strip = document.createElement('div');
        strip.className = 'v2-odo-strip';
        strip.innerHTML = stripHTML;
        col.appendChild(strip);
        el.appendChild(col);
        slots.push({ ch, col, strip });
      } else {
        const sp = document.createElement('span');
        sp.className = 'v2-odo-ch';
        sp.textContent = ch === ' ' ? '\u00a0' : ch;
        el.appendChild(sp);
        slots.push({ ch, el: sp });
      }
    }
  }

  // Mechanical carry: lower digits roll continuously, carry of higher places happens near boundary.
  function placeOf(str) {
    const res = new Map();
    const dot = str.indexOf('.');
    const intEnd = dot >= 0 ? dot : str.length;
    let intCount = 0;
    for (let i = 0; i < intEnd; i++) if (str[i] >= '0' && str[i] <= '9') intCount++;
    let seen = 0;
    for (let i = 0; i < intEnd; i++) {
      const c = str[i];
      if (c >= '0' && c <= '9') { seen++; res.set(i, Math.pow(10, intCount - seen)); }
    }
    let fracExp = 1;
    for (let i = dot >= 0 ? dot + 1 : str.length; i < str.length; i++) {
      const c = str[i];
      if (c >= '0' && c <= '9') { res.set(i, Math.pow(10, -fracExp)); fracExp++; }
    }
    return res;
  }

  function update(nextValue, { dt = 0, emitSound = true, settle = false } = {}) {
    const v = Number.isFinite(nextValue) ? nextValue : value;
    const str = String(format(v));
    const shape = str.split('').map((c) => (c >= '0' && c <= '9' ? '#' : c)).join('');
    if (shape !== lastShape) { rebuild(str); lastShape = shape; }

    const places = placeOf(str);
    let displayValForRoll = v;
    for (let i = 0; i < str.length; i++) {
      const s = slots[i];
      if (!s || !s.strip) continue;
      const p = places.get(i) ?? 1;
      // Fractional digits shouldn't spin forever with tiny changes of integer part:
      // scale continuous value to this place, fractional carry near transition.
      const raw = displayValForRoll / p;
      const fl = Math.floor(raw + 1e-9);
      const frac = raw - fl;
      const win = 0.16; // last 16% of each place interval rolls into next digit
      const t = frac > 1 - win ? (frac - (1 - win)) / win : 0;
      const smooth = t * t * (3 - 2 * t);
      const pos = (((fl % 10) + smooth) % 10 + 10) % 10;
      s.strip.style.transform = `translate3d(0, ${(-(pos + 10) * 1.12).toFixed(4)}em, 0)`;
    }

    // Mechanical clicking sound when integer digit values step forward during live playback.
    if (dt > 0 && emitSound && ctx && (Math.abs(v - lastDisplayVal) > 1e-6)) {
      const prevInt = Math.round(Math.abs(lastDisplayVal));
      const currInt = Math.round(Math.abs(v));
      const delta = Math.abs(currInt - prevInt);
      if (delta >= 1 && typeof ctx.playOdoTick === 'function') {
        // Estimate roll velocity -> click rate; throttle via audio engine.
        ctx.playOdoTick(Math.min(1, delta / 80), Math.min(1, Math.abs(v - lastDisplayVal) / (dt * 1e6 + 1)));
      }
    }
    if (settle && dt > 0 && ctx && typeof ctx.playOdoLock === 'function' && lastLockTime < 0) {
      ctx.playOdoLock();
      lastLockTime = Math.round(v);
    } else if (!settle) {
      lastLockTime = -1;
    }

    lastValue = v;
    lastDisplayVal = v;
    return str;
  }

  update(value, { dt: 0 });
  return {
    el,
    update,
    setFontSize(px) { el.style.fontSize = px + 'px'; },
    setOpacity(op) { el.style.opacity = String(op); },
    dispose() { el.remove(); },
  };
}

export function easeOutOdometer(x) {
  const t = Math.max(0, Math.min(1, x));
  // Fast initial spin, long smooth deceleration — classic mechanical counter feel.
  return 1 - Math.pow(1 - t, 4.2);
}

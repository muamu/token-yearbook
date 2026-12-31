// Shared V2 typography & number formatting helpers.

let _injected = false;
export function ensureV2Styles() {
  if (_injected || typeof document === 'undefined') return;
  if (document.getElementById('v2-shared-typo-styles')) { _injected = true; return; }
  const st = document.createElement('style');
  st.id = 'v2-shared-typo-styles';
  st.textContent = `
    .bi-stack { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 4px; pointer-events: none; }
    .bi-stack .bi-zh { font-size: var(--zh-size, 30px); font-weight: 800; letter-spacing: 0.04em; line-height: 1.18; color: #F8FBFF; text-shadow: 0 2px 12px rgba(4,10,24,0.95), 0 0 2px #0A192F, 0 0 24px rgba(10,25,47,0.7); white-space: nowrap; }
    .bi-stack .bi-en { font-size: var(--en-size, 16px); font-weight: 500; letter-spacing: 0.16em; line-height: 1.2; color: rgba(228,238,255,0.74); text-transform: uppercase; text-shadow: 0 1px 8px rgba(4,10,24,0.95), 0 0 14px rgba(4,10,24,0.8); white-space: nowrap; }
    .bi-stack.bi-left { align-items: flex-start; text-align: left; }
    .v2-odo { display: inline-flex; align-items: baseline; justify-content: center; gap: 0.01em; font-variant-numeric: tabular-nums; user-select: none; }
    .v2-odo-col { display: inline-block; position: relative; overflow: hidden; width: 0.62em; height: 1.12em; vertical-align: middle; }
    .v2-odo-strip { position: absolute; left: 0; top: 0; width: 100%; text-align: center; will-change: transform; }
    .v2-odo-strip > span { display: block; height: 1.12em; line-height: 1.12em; }
    .v2-odo-ch { display: inline-block; vertical-align: middle; line-height: 1.12em; height: 1.12em; padding: 0 0.01em; }
  `;
  document.head.appendChild(st);
  _injected = true;
}

export function biStackHTML(zh, en, opts = {}) {
  ensureV2Styles();
  const cls = 'bi-stack' + (opts.left ? ' bi-left' : '') + (opts.className ? ' ' + opts.className : '');
  const zhSize = opts.zhSize ? ` style="font-size:${opts.zhSize}px"` : '';
  const enSize = opts.enSize ? ` style="font-size:${opts.enSize}px"` : '';
  const z = escapeHTML(zh);
  const e = escapeHTML(en);
  return `<div class="${cls}"><div class="bi-zh"${zhSize}>${z}</div><div class="bi-en"${enSize}>${e}</div></div>`;
}

export function escapeHTML(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Call counts: zh 万-unit (20.7万, 100万, 128万; never 0.2M); en K / M.
export function formatCalls(n, lang = 'zh') {
  const v = Number(n) || 0;
  if (lang === 'en') {
    if (v < 1000) return String(Math.round(v));
    if (v < 1e6) return (v / 1000).toFixed(v >= 100000 ? 0 : 1) + 'K';
    return (v / 1e6).toFixed(2) + 'M';
  }
  if (v < 10000) return Math.round(v).toLocaleString('en-US');
  if (v < 1e6) return (v / 10000).toFixed(1).replace(/\.0$/, '') + '万';
  return Math.round(v / 10000) + '万';
}

export const USD_CNY = 6.704;

export function formatMoneyCny(cny, currency = 'CNY', decimals = 0) {
  const usdCny = USD_CNY;
  if (currency === 'USD') {
    const usd = cny / usdCny;
    return '$' + (decimals ? usd.toFixed(decimals) : Math.round(usd).toLocaleString('en-US'));
  }
  return '¥' + (decimals ? Number(cny).toFixed(decimals) : Math.round(cny).toLocaleString('en-US'));
}

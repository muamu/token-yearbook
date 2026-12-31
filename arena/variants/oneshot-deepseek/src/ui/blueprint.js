// Time-driven SVG blueprint opening: pelican + red Riviera bicycle line drawing.
// Stroke-dashoffset is a pure function of film time T (no CSS animation clock).

import { clamp, smoothstep, TAU } from '../shared/utils.js';

const NS = 'http://www.w3.org/2000/svg';

function P(x, y) {
  return `${x.toFixed(2)} ${y.toFixed(2)}`;
}

function circleD(cx, cy, r) {
  return `M ${P(cx - r, cy)} A ${r} ${r} 0 1 0 ${P(cx + r, cy)} A ${r} ${r} 0 1 0 ${P(cx - r, cy)}`;
}

function ellipseD(cx, cy, rx, ry, rotDeg = 0) {
  const rot = (rotDeg * Math.PI) / 180;
  const pts = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * TAU;
    const x = Math.cos(a) * rx;
    const y = Math.sin(a) * ry;
    pts.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]);
  }
  return 'M ' + pts.map(([x, y]) => P(x, y)).join(' L ') + ' Z';
}

function arcD(cx, cy, r, a0Deg, a1Deg) {
  const a0 = (a0Deg * Math.PI) / 180;
  const a1 = (a1Deg * Math.PI) / 180;
  const x0 = cx + Math.cos(a0) * r;
  const y0 = cy + Math.sin(a0) * r;
  const x1 = cx + Math.cos(a1) * r;
  const y1 = cy + Math.sin(a1) * r;
  const large = Math.abs(a1 - a0) > Math.PI ? 1 : 0;
  return `M ${P(x0, y0)} A ${r} ${r} 0 ${large} 1 ${P(x1, y1)}`;
}

function spokesD(cx, cy, r0, r1, n = 28) {
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    d += `M ${P(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0)} L ${P(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1)} `;
  }
  return d;
}

function buildSvg() {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 1920 1080');
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  const defs = document.createElementNS(NS, 'defs');
  defs.innerHTML = `
    <radialGradient id="bpGlow" cx="50%" cy="48%" r="55%">
      <stop offset="0%" stop-color="#2a5c9a" stop-opacity=".28"/>
      <stop offset="100%" stop-color="#061021" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="bpBodyFill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#dff3ff" stop-opacity=".18"/>
      <stop offset="100%" stop-color="#59e3ff" stop-opacity=".04"/>
    </linearGradient>
    <linearGradient id="bpPouchFill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ffb347" stop-opacity=".32"/>
      <stop offset="100%" stop-color="#ff8a3c" stop-opacity=".08"/>
    </linearGradient>
  `;
  svg.appendChild(defs);
  const gDim = document.createElementNS(NS, 'g');
  const gFill = document.createElementNS(NS, 'g');
  const gLine = document.createElementNS(NS, 'g');
  svg.appendChild(gDim);
  svg.appendChild(gFill);
  svg.appendChild(gLine);
  return { svg, gDim, gFill, gLine };
}

const REAR = [783, 700];
const FRONT = [1137, 700];
const CRANK = [946, 693];
const SEAT = [884, 531];
const HEAD_T = [1072, 524];
const HEAD_B = [1086, 569];
const SADDLE = [874, 490];
const HANDLE = [1081, 470];

export function createBlueprint(container) {
  const wrap = container.querySelector('#bp-svg-wrap');
  const scan = container.querySelector('#bp-scan');
  wrap.innerHTML = '';
  const { svg, gDim, gFill, gLine } = buildSvg();
  wrap.appendChild(svg);

  const dimDefs = [
    { d: 'M 560 816 H 1360', w: 1.2 },
    { d: 'M 783 864 H 1137 M 783 852 V 876 M 1137 852 V 876', w: 1.0 },
    { d: 'M 960 54 V 1020', w: 0.9 },
    { d: `M ${REAR[0] - 24} ${REAR[1]} H ${REAR[0] + 24} M ${REAR[0]} ${REAR[1] - 24} V ${REAR[1] + 24}`, w: 1.0 },
    { d: `M ${FRONT[0] - 24} ${FRONT[1]} H ${FRONT[0] + 24} M ${FRONT[0]} ${FRONT[1] - 24} V ${FRONT[1] + 24}`, w: 1.0 },
    { d: ellipseD(960, 822, 300, 18), w: 1.0 },
  ];
  const dimEls = [];
  for (const def of dimDefs) {
    const el = document.createElementNS(NS, 'path');
    el.setAttribute('d', def.d);
    el.setAttribute('class', 'bp-path dim');
    el.setAttribute('stroke-width', String(def.w));
    gDim.appendChild(el);
    dimEls.push(el);
  }

  // Low-opacity fills revealed after their outline is drawn.
  const fillDefs = [
    { d: ellipseD(956, 398, 118, 128, -12), fill: 'url(#bpBodyFill)', at: 0.52 },
    { d: ellipseD(1136, 208, 76, 44, 8), fill: 'url(#bpPouchFill)', at: 0.86 },
  ];
  const fillEls = fillDefs.map((def) => {
    const el = document.createElementNS(NS, 'path');
    el.setAttribute('d', def.d);
    el.setAttribute('class', 'bp-fill');
    el.setAttribute('fill', def.fill);
    gFill.appendChild(el);
    return { el, at: def.at };
  });

  const defs = [
    // wheels
    { d: circleD(REAR[0], REAR[1], 112), cls: 'gold thick' },
    { d: circleD(FRONT[0], FRONT[1], 112), cls: 'gold thick' },
    { d: circleD(REAR[0], REAR[1], 101), cls: '' },
    { d: circleD(FRONT[0], FRONT[1], 101), cls: '' },
    { d: circleD(REAR[0], REAR[1], 93), cls: 'dim' },
    { d: circleD(FRONT[0], FRONT[1], 93), cls: 'dim' },
    { d: spokesD(REAR[0], REAR[1], 16, 92, 28), cls: 'dim' },
    { d: spokesD(FRONT[0], FRONT[1], 16, 92, 28), cls: 'dim' },
    { d: circleD(REAR[0], REAR[1], 12), cls: 'gold' },
    { d: circleD(FRONT[0], FRONT[1], 12), cls: 'gold' },
    // fenders
    { d: arcD(REAR[0], REAR[1], 124, 198, 338), cls: 'red thick' },
    { d: arcD(FRONT[0], FRONT[1], 124, 196, 352), cls: 'red thick' },
    { d: `M 783 700 L 668 668 M 1137 700 L 1242 664`, cls: 'dim' },
    // frame
    { d: `M ${P(...REAR)} L ${P(...SEAT)}`, cls: 'red thick' },
    { d: `M ${P(...REAR)} L ${P(...CRANK)}`, cls: 'red' },
    { d: `M ${P(...CRANK)} L ${P(...SEAT)}`, cls: 'red thick' },
    { d: `M ${P(...SEAT)} L ${P(...HEAD_T)}`, cls: 'red thick' },
    { d: `M ${P(...CRANK)} L ${P(...HEAD_B)}`, cls: 'red thick' },
    { d: `M ${P(...HEAD_T)} L ${P(...HEAD_B)}`, cls: 'gold thick' },
    { d: `M ${P(...HEAD_B)} L ${P(...FRONT)}`, cls: 'red thick' },
    { d: `M ${HEAD_B[0]} ${HEAD_B[1] + 12} L 1122 630 M ${HEAD_B[0]} ${HEAD_B[1] + 12} L 1106 626`, cls: 'dim' },
    // saddle
    { d: `M ${P(...SEAT)} L ${SADDLE[0]} ${SADDLE[1] + 6}`, cls: '' },
    { d: ellipseD(SADDLE[0], SADDLE[1], 56, 13, -4), cls: 'gold thick' },
    { d: ellipseD(SADDLE[0] + 34, SADDLE[1] + 2, 26, 8, -2), cls: 'gold' },
    { d: `M 842 505 q -10 14 0 28 M 854 505 q -10 14 0 28`, cls: 'dim' },
    // handlebar
    { d: `M ${P(...HEAD_T)} L ${HANDLE[0] - 1} ${HANDLE[1] - 4}`, cls: '' },
    { d: 'M 1058 470 C 1078 448 1102 456 1104 476 C 1106 492 1092 496 1082 488', cls: 'gold thick' },
    { d: 'M 1052 474 C 1058 462 1066 458 1074 460', cls: 'gold' },
    { d: circleD(1080, 447, 10), cls: 'gold thick' },
    // headlamp
    { d: circleD(1118, 548, 21), cls: 'gold thick' },
    { d: circleD(1118, 548, 12), cls: '' },
    { d: 'M 1142 534 L 1154 526 M 1146 548 L 1160 548 M 1142 562 L 1154 570', cls: 'gold' },
    // drivetrain
    { d: circleD(CRANK[0], CRANK[1], 35), cls: 'gold thick' },
    { d: spokesD(CRANK[0], CRANK[1], 8, 31, 5), cls: 'dim' },
    { d: `M ${CRANK[0] - 12} ${CRANK[1] - 31} L ${REAR[0]} ${REAR[1] - 19} M ${CRANK[0] - 12} ${CRANK[1] + 31} L ${REAR[0]} ${REAR[1] + 19}`, cls: 'dim' },
    { d: circleD(REAR[0], REAR[1], 21), cls: '' },
    { d: `M ${P(...CRANK)} L 946 748 M ${P(...CRANK)} L 946 638`, cls: 'gold' },
    { d: 'M 932 748 H 972 M 932 638 H 972', cls: 'gold thick' },
    // pelican body
    { d: ellipseD(956, 398, 118, 128, -12), cls: 'thick' },
    { d: ellipseD(1004, 420, 86, 98, -6), cls: '' },
    { d: ellipseD(868, 418, 78, 82, -14), cls: 'dim' },
    { d: 'M 862 392 C 826 372 800 368 780 378 M 858 414 C 820 400 792 400 772 414 M 862 438 C 828 436 804 446 788 464', cls: '' },
    // neck + head
    { d: 'M 998 312 C 1042 276 1014 238 1018 204 C 1020 172 1032 158 1044 150', cls: 'thick' },
    { d: 'M 1008 314 C 1050 278 1028 240 1032 204 C 1034 176 1044 164 1054 156', cls: 'dim' },
    { d: circleD(1046, 148, 44), cls: 'thick' },
    { d: 'M 1024 120 C 1006 104 994 98 980 100 M 1036 110 C 1022 92 1010 84 996 82 M 1050 112 C 1042 92 1036 82 1026 74', cls: 'gold' },
    // beak + pouch
    { d: 'M 1084 150 C 1140 162 1200 176 1238 186', cls: 'gold thick' },
    { d: 'M 1084 176 C 1140 186 1200 192 1236 192', cls: 'gold thick' },
    { d: 'M 1238 186 Q 1250 198 1234 206', cls: 'gold thick' },
    { d: 'M 1090 176 C 1112 246 1186 244 1236 192', cls: 'thick' },
    { d: 'M 1110 190 C 1130 230 1182 230 1218 196', cls: 'dim' },
    { d: 'M 1098 164 C 1150 174 1200 184 1228 190', cls: 'dim' },
    // eye
    { d: circleD(1074, 142, 12), cls: 'gold thick' },
    { d: circleD(1074, 142, 4), cls: 'gold' },
    // scarf
    { d: ellipseD(1020, 254, 39, 13, 14), cls: 'red thick' },
    { d: ellipseD(1022, 272, 37, 12, 16), cls: 'red thick' },
    { d: 'M 1000 262 C 942 248 902 280 842 258', cls: 'red thick' },
    { d: 'M 1004 276 C 948 288 912 304 850 288', cls: 'red' },
    // wing + feet
    { d: ellipseD(934, 424, 86, 44, -20), cls: 'thick' },
    { d: 'M 890 452 C 916 470 950 466 972 444 M 882 432 C 910 448 942 446 962 428 M 876 412 C 900 424 926 424 944 412', cls: '' },
    { d: ellipseD(960, 636, 22, 9, 0), cls: 'gold' },
    { d: ellipseD(960, 750, 22, 9, 0), cls: 'gold' },
    // little stars / sparkles
    { d: 'M 1290 300 l 0 26 M 1277 313 l 26 0 M 700 240 l 0 18 M 691 249 l 18 0', cls: 'gold' },
  ];

  const lineEls = [];
  for (const def of defs) {
    const el = document.createElementNS(NS, 'path');
    el.setAttribute('d', def.d);
    el.setAttribute('class', `bp-path ${def.cls || ''}`.trim());
    gLine.appendChild(el);
    lineEls.push(el);
  }

  // Tip dots
  const dots = [];
  for (let i = 0; i < 4; i++) {
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('r', String(4.4 - i * 0.8));
    c.setAttribute('class', `bp-dot${i === 0 ? ' gold' : ''}`);
    c.setAttribute('opacity', String(1 - i * 0.22));
    svg.appendChild(c);
    dots.push(c);
  }

  let ready = false;
  let items = [];
  function prepare() {
    if (ready) return;
    ready = true;
    const all = [];
    for (const el of [...dimEls, ...lineEls]) {
      let len = 0;
      try {
        len = el.getTotalLength();
      } catch (_) {
        len = 100;
      }
      if (!Number.isFinite(len) || len < 0.5) len = 1;
      el.style.strokeDasharray = `${len} ${len}`;
      el.style.strokeDashoffset = String(len);
      all.push({ el, len, weight: Math.max(4, len) });
    }
    const total = all.reduce((s, it) => s + it.weight, 0);
    let acc = 0;
    items = all.map((it) => {
      const start = acc / total;
      acc += it.weight;
      return { ...it, start, end: acc / total };
    });
  }

  function update(t) {
    const visible = t < 3.45;
    container.classList.toggle('hidden', !visible);
    if (!visible) return;
    prepare();

    const drawEnd = 2.08;
    const p = clamp(t / drawEnd);
    const ease = p < 0.5 ? 2 * p * p : 1 - ((-2 * p + 2) ** 2) / 2;
    let active = null;
    for (const it of items) {
      const local = clamp((ease - it.start) / Math.max(1e-5, it.end - it.start));
      it.el.style.strokeDashoffset = String(it.len * (1 - local));
      if (local > 0 && local < 1) active = { it, local };
    }

    // Fills bloom once their outlines have been traced.
    for (const f of fillEls) {
      f.el.style.opacity = String(clamp((ease - f.at) / 0.12) * 0.9);
    }

    // Pen-tip sparkles
    if (active) {
      let pt = { x: 960, y: 540 };
      try {
        pt = active.it.el.getPointAtLength(active.it.len * active.local);
      } catch (_) {}
      const gold = /gold|red/.test(active.it.el.getAttribute('class') || '');
      for (let i = 0; i < dots.length; i++) {
        const ang = t * 6.2 + i * 1.9;
        const rad = i * 7.5 + 2;
        dots[i].setAttribute('cx', String(pt.x + Math.cos(ang) * rad));
        dots[i].setAttribute('cy', String(pt.y + Math.sin(ang * 1.3) * rad * 0.8));
        dots[i].setAttribute('class', `bp-dot${gold ? ' gold' : ''}`);
        dots[i].setAttribute('opacity', String((1 - i * 0.23) * (0.55 + 0.45 * Math.sin(t * 18 + i))));
      }
    } else {
      for (const d of dots) d.setAttribute('opacity', '0');
    }

    // Crystal reveal: bottom-up, clipped like a rising scan line.
    const revealStart = 2.34;
    const revealDur = 0.96;
    const r = clamp((t - revealStart) / revealDur);
    const rr = r * r * (3 - 2 * r);
    if (r <= 0) {
      container.style.clipPath = 'inset(0 0 0% 0)';
      container.style.webkitClipPath = 'inset(0 0 0% 0)';
      scan.style.opacity = '0';
    } else {
      const cut = rr * 100;
      container.style.clipPath = `inset(0 0 ${cut.toFixed(2)}% 0)`;
      container.style.webkitClipPath = `inset(0 0 ${cut.toFixed(2)}% 0)`;
      const boundary = 1080 * (1 - rr);
      scan.style.top = `${(boundary - 48).toFixed(1)}px`;
      scan.style.opacity = String(clamp(r * 7) * clamp((1 - r) * 5) * 0.95);
    }
  }

  return { update, container };
}

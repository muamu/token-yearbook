export const BPM = 107.67;
export const BEAT = 60 / BPM; // 0.55726s
export const BAR = BEAT * 4;  // 2.229s
export const DOWNBEAT = 1.37;
export const DURATION = 94.85; // Plan B: native 94.85s measured timeline
export const TRANSITION_DUR = 1.2;
export const LOCK_DUR = 0.9;

// Plan B order & pacing (94.85s total):
// Prologue (17.25) -> Blackhole (13.10) -> Galaxy (20.06) -> Ocean (16.84) -> Clockwork (12.13) -> AGI (15.47).
export const CHAPTERS = [
  {
    index: 0,
    id: 'prologue',
    file: '../scenes/prologue.js',
    start: 0,
    end: 17.25,
    duration: 17.25,
    puzzleStart: null,
    solveAt: null,
    matchCut: 0,
    accent: '#59e3ff',
    accent2: '#ffbe5c',
    keyZh: '破壁点火',
    keyEn: 'Breakwall Ignition',
    shortZh: '点火',
    shortEn: 'Ignite',
    badge: '01',
  },
  {
    index: 1,
    id: 'blackhole',
    file: '../scenes/blackhole.js',
    start: 17.25,
    end: 30.35,
    duration: 13.10,
    puzzleStart: 8.6,
    solveAt: 11.2,
    matchCut: 1,
    accent: '#ffb35c',
    accent2: '#59e3ff',
    keyZh: '引力光谱',
    keyEn: 'Spectral Singularity',
    shortZh: '黑洞',
    shortEn: 'Gravity',
    badge: '02',
  },
  {
    index: 2,
    id: 'galaxy',
    file: '../scenes/galaxy.js',
    start: 30.35,
    end: 50.41,
    duration: 20.06,
    puzzleStart: 15.6,
    solveAt: 18.0,
    matchCut: 2,
    accent: '#b48bff',
    accent2: '#ffbe5c',
    keyZh: '星系碰撞',
    keyEn: 'Galactic Collision',
    shortZh: '星系',
    shortEn: 'Galaxy',
    badge: '03',
  },
  {
    index: 3,
    id: 'ocean',
    file: '../scenes/ocean.js',
    start: 50.41,
    end: 67.25,
    duration: 16.84,
    puzzleStart: 11.2,
    solveAt: 13.8,
    matchCut: 3,
    accent: '#2cf2c9',
    accent2: '#ffbe5c',
    keyZh: '潮汐与巨鲸',
    keyEn: 'Tides & Leviathan',
    shortZh: '海洋',
    shortEn: 'Ocean',
    badge: '04',
  },
  {
    index: 4,
    id: 'clockwork',
    file: '../scenes/clockwork.js',
    start: 67.25,
    end: 79.38,
    duration: 12.13,
    puzzleStart: 7.8,
    solveAt: 10.0,
    matchCut: 4,
    accent: '#ffbe5c',
    accent2: '#59e3ff',
    keyZh: '算力机械钟表',
    keyEn: 'Grand Chronometer',
    shortZh: '钟表',
    shortEn: 'Clock',
    badge: '05',
  },
  {
    index: 5,
    id: 'agi',
    file: '../scenes/agi.js',
    start: 79.38,
    end: 94.85,
    duration: 15.47,
    puzzleStart: null,
    solveAt: null,
    matchCut: null,
    accent: '#ffe29a',
    accent2: '#59e3ff',
    keyZh: 'AGI 未来与年度账单',
    keyEn: 'AGI Horizon & Yearbook',
    shortZh: 'AGI',
    shortEn: 'AGI',
    badge: '06',
  },
];

export function chapterAt(T) {
  for (let i = CHAPTERS.length - 1; i >= 0; i--) {
    if (T >= CHAPTERS[i].start) return CHAPTERS[i];
  }
  return CHAPTERS[0];
}

export function chapterLocalT(ch, T) {
  return Math.max(0, Math.min(ch.duration, T - ch.start));
}

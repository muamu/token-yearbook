// Token Yearbook 2026 · timeline (single source of truth for film time)

export const DURATION = 94.85;
export const TRANSITION_DUR = 1.2;
export const LOCK_DUR = 0.9;
export const STAGE_W = 1920;
export const STAGE_H = 1080;
export const FPS_TARGET = 60;

export const CHAPTERS = [
  {
    id: 'prologue',
    index: 0,
    start: 0,
    end: 17.25,
    duration: 17.25,
    zh: '破壁点火',
    en: 'Ignition',
    zhShort: '点火',
    enShort: 'Ignite',
    puzzle: null,
  },
  {
    id: 'blackhole',
    index: 1,
    start: 17.25,
    end: 30.35,
    duration: 13.1,
    zh: '引力光谱',
    en: 'Gravity Spectrum',
    zhShort: '引力',
    enShort: 'Gravity',
    puzzle: { start: 8.6, solveAt: 11.2 },
  },
  {
    id: 'galaxy',
    index: 2,
    start: 30.35,
    end: 50.41,
    duration: 20.06,
    zh: '星系碰撞',
    en: 'Galaxies Collide',
    zhShort: '星系',
    enShort: 'Galaxy',
    puzzle: { start: 15.6, solveAt: 18.0 },
  },
  {
    id: 'ocean',
    index: 3,
    start: 50.41,
    end: 67.25,
    duration: 16.84,
    zh: '潮汐与巨鲸',
    en: 'Tide & Leviathan',
    zhShort: '巨鲸',
    enShort: 'Tide',
    puzzle: { start: 11.2, solveAt: 13.8 },
  },
  {
    id: 'clockwork',
    index: 4,
    start: 67.25,
    end: 79.38,
    duration: 12.13,
    zh: '算力钟表',
    en: 'Clockwork of Compute',
    zhShort: '钟表',
    enShort: 'Clock',
    puzzle: { start: 7.8, solveAt: 10.0 },
  },
  {
    id: 'agi',
    index: 5,
    start: 79.38,
    end: 94.85,
    duration: 15.47,
    zh: 'AGI 黎明',
    en: 'AGI Dawn',
    zhShort: '黎明',
    enShort: 'Dawn',
    puzzle: null,
  },
];

// Match-cut windows (the last 1.2 s of each chapter 0..4).
export const MATCH_CUTS = [
  { at: 17.25, from: 'prologue', to: 'blackhole', motif: 'wheel', zh: '前轮 → 光子环', en: 'Wheel → Photon Ring' },
  { at: 30.35, from: 'blackhole', to: 'galaxy', motif: 'infinity', zh: '双核 → ∞ 星桥', en: 'Twin Cores → ∞ Bridge' },
  { at: 50.41, from: 'galaxy', to: 'ocean', motif: 'wave', zh: '潮汐尾 → 浪脊', en: 'Tidal Tail → Wave Crest' },
  { at: 67.25, from: 'ocean', to: 'clockwork', motif: 'ripple', zh: '涟漪 → 表盘', en: 'Ripple → Dial' },
  { at: 79.38, from: 'clockwork', to: 'agi', motif: 'star', zh: '红宝石星芒 → 超立方体', en: 'Ruby Star → Hypercube' },
];

// Key visual / musical anchors (global seconds).
export const ANCHORS = {
  firstDownbeat: 1.37,
  subEnter: 4.75,
  onsetDouble: 10.29,
  highOpen: 12.52,
  hollow: [14.75, 17.25],
  mainDrop: 17.25,
  blackholeHits: [18.53, 20.2, 22.43, 24.66],
  galaxyLift: 34.8,
  oceanBreath: [50.41, 53.25],
  whalePeak: [61.55, 66.01],
  freeze: [67.25, 70.47],
  slamBack: 70.47,
  clockSprint: [77.16, 83.85],
  agiBloom: 85.0,
  agiPeak: 89.25,
  posterOpen: 88.58,
  decrescendo: [90.54, 92.66],
  tail: [92.66, 94.85],
};

// Sound effect cue sheet (global seconds). Keys map to assets/audio/manifest.json -> sfx.
export const SFX_CUES = [
  { t: 0.55, key: 'ignition', gain: 0.55 },
  { t: 4.75, key: 'warp', gain: 0.35 },
  { t: 5.62, key: 'glass_shatter', gain: 0.8 },
  { t: 6.25, key: 'digit_rise', gain: 0.55 },
  { t: 8.72, key: 'glass_shatter', gain: 0.8 },
  { t: 9.25, key: 'warp', gain: 0.45 },
  { t: 11.35, key: 'inhale_riser', gain: 0.65 },
  { t: 12.1, key: 'digit_rise', gain: 0.55 },
  { t: 13.55, key: 'glass_shatter', gain: 0.7 },
  { t: 15.3, key: 'inhale_riser', gain: 0.55 },
  { t: 17.25, key: 'bass_drop', gain: 0.75 },
  { t: 18.53, key: 'bass_drop', gain: 0.65 },
  { t: 20.2, key: 'glass_shatter', gain: 0.45 },
  { t: 22.43, key: 'bass_drop', gain: 0.7 },
  { t: 24.66, key: 'tick', gain: 0.65 },
  { t: 27.45, key: 'starlink', gain: 0.5 },
  { t: 29.15, key: 'wormhole', gain: 0.55 },
  { t: 30.35, key: 'warp', gain: 0.5 },
  { t: 36.2, key: 'portal_whoosh', gain: 0.7 },
  { t: 40.0, key: 'portal_whoosh', gain: 0.7 },
  { t: 43.7, key: 'portal_whoosh', gain: 0.7 },
  { t: 46.2, key: 'warp', gain: 0.45 },
  { t: 48.25, key: 'dive_plunge', gain: 0.65 },
  { t: 49.2, key: 'starlink', gain: 0.5 },
  { t: 50.41, key: 'surf_glide', gain: 0.6 },
  { t: 53.25, key: 'lip_spray', gain: 0.5 },
  { t: 55.0, key: 'whale', gain: 0.75 },
  { t: 61.55, key: 'whale_breach', gain: 0.85 },
  { t: 64.2, key: 'land_splash', gain: 0.65 },
  { t: 65.45, key: 'whale_splash_in', gain: 0.6 },
  { t: 66.05, key: 'ice_freeze', gain: 0.6 },
  { t: 67.25, key: 'ice_freeze', gain: 0.55 },
  { t: 68.0, key: 'gear_lock', gain: 0.6 },
  { t: 70.47, key: 'bass_drop', gain: 0.7 },
  { t: 71.45, key: 'gear_lock', gain: 0.55 },
  { t: 72.8, key: 'gem_chime', gain: 0.55 },
  { t: 74.4, key: 'tick', gain: 0.5 },
  { t: 75.6, key: 'gem_chime', gain: 0.5 },
  { t: 76.4, key: 'clock_tick', gain: 0.55 },
  { t: 77.16, key: 'clock_tick', gain: 0.55 },
  { t: 78.18, key: 'digit_rise', gain: 0.55 },
  { t: 79.38, key: 'warp', gain: 0.5 },
  { t: 79.8, key: 'wormhole', gain: 0.65 },
  { t: 83.85, key: 'bass_drop', gain: 0.65 },
  { t: 85.0, key: 'agi_dawn', gain: 0.7 },
  { t: 88.58, key: 'poster_open', gain: 0.65 },
  { t: 89.25, key: 'digit_rise', gain: 0.5 },
];

export function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}

export function chapterIndexAt(T) {
  const t = clamp(T, 0, DURATION);
  for (let i = CHAPTERS.length - 1; i >= 0; i--) {
    if (t >= CHAPTERS[i].start) return i;
  }
  return 0;
}

export function chapterAt(T) {
  return CHAPTERS[chapterIndexAt(T)];
}

export function localTimeAt(T, chapter = chapterAt(T)) {
  return clamp(T - chapter.start, 0, chapter.duration);
}

export function chapterById(id) {
  return CHAPTERS.find((c) => c.id === id) || CHAPTERS[0];
}

export function formatClock(seconds) {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export const DURATION = 94.85;
export const TRANSITION_DUR = 1.2;
export const CHAPTERS = [
  { id: 'prologue', start: 0.00, end: 17.25, zh: '破壁点火', en: 'Ignition' },
  { id: 'blackhole', start: 17.25, end: 30.35, zh: '引力光谱', en: 'Gravity Spectrum' },
  { id: 'galaxy', start: 30.35, end: 50.41, zh: '星系碰撞', en: 'Galaxy Collision' },
  { id: 'ocean', start: 50.41, end: 67.25, zh: '潮汐与巨鲸', en: 'Tide & Leviathan' },
  { id: 'clockwork', start: 67.25, end: 79.38, zh: '算力机械钟表', en: 'Clockwork Compute' },
  { id: 'agi', start: 79.38, end: 94.85, zh: 'AGI 黎明', en: 'AGI Dawn' },
];

export const SFX_CUES = [
  ['ignition', 0.8], ['digit_rise', 5.6], ['glass_shatter', 7.2],
  ['glass_shatter', 9.7], ['inhale_riser', 12.4], ['bass_drop', 15.6],
  ['wormhole', 17.25], ['starlink', 20.2], ['starlink', 22.43],
  ['portal_whoosh', 34.1], ['dive_plunge', 38.2], ['portal_whoosh', 42.1],
  ['warp', 48.0], ['surf_glide', 50.41], ['whale', 56.3],
  ['whale_breach', 61.55], ['whale_splash_in', 65.4], ['ice_freeze', 66.05],
  ['gear_lock', 67.25], ['clock_tick', 71.5], ['gem_chime', 73.1],
  ['clock_tick', 77.2], ['warp', 79.38], ['agi_dawn', 84.8], ['poster_open', 88.58],
];

export function chapterAt(T) {
  return CHAPTERS.find((c) => T >= c.start && T < c.end) || CHAPTERS[CHAPTERS.length - 1];
}

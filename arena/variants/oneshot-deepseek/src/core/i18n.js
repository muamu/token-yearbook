// Localisation + number/unit formatting. Every displayed figure is formatted at runtime.

// Brand colours mirror the family palette used by data.js (used by posters / overlays).
export const BRAND_COLORS = {
  claude: '#D97757',
  gpt: '#10A37F',
  gemini: '#4285F4',
  geminiB: '#B48BFF',
  deepseek: '#4D6BFE',
  glm: '#3B82F6',
  qwen: '#8B5CF6',
  kimi: '#0EA5E9',
  minimax: '#FF5C8A',
  stepfun: '#00D2FF',
  other: '#8AA4FF',
  gold: '#ffbe5c',
  goldSoft: '#ffe29a',
  ion: '#59e3ff',
  amethyst: '#b48bff',
  emerald: '#2cf2c9',
  ha: '#ff5c8a',
  ivory: '#f6f1e7',
  navy: '#050912',
  navy2: '#0B1224',
};

export const PROJECT_DISPLAY = {
  'nebula-studio': { zh: '星云工作台', en: 'Nebula Studio' },
  'quant-lab': { zh: '量化实验室', en: 'Quant Lab' },
  'aurora-notes': { zh: '极光笔记', en: 'Aurora Notes' },
};

export const UI = {
  zh: {
    brand: 'TOKEN YEARBOOK',
    brandYear: '2026',
    soundOff: '点击任意位置开启声音',
    soundOffShort: '开启声音',
    soundOn: '声音已开启',
    soundMuted: '声音已静音',
    soundHint: '点击任意位置开启声音',
    voiceOn: '旁白',
    voiceOff: '旁白关',
    bgmOn: '配乐',
    bgmOff: '配乐关',
    prev: '上一章',
    next: '下一章',
    play: '播放',
    pause: '暂停',
    replay: '重新放映',
    download: '下载海报',
    downloadLedger: '下载账单海报',
    downloadStarmap: '下载星图海报',
    langZh: '中文',
    langEn: 'EN',
    curCny: '¥ 人民币',
    curUsd: '$ 美元',
    loading: '正在点亮年度星空',
    loadingSub: 'TOKEN YEARBOOK 2026',
    galleryTitle: '账单与星图 · 留存此年',
    gallerySub: '1600 × 2200 · PNG 高清导出',
    posterLedger: '账单海报',
    posterStarmap: '星图海报',
    posterLedgerTitle: 'Ledger',
    posterStarmapTitle: 'Star Map',
    uncovered: '未覆盖',
    label_activeDays: '活跃天',
    label_sessions: '会话',
    label_totalTokens: '年度总 Token',
    label_topFamilies: 'TOP 3 模型家族 · 详单份额',
    label_familyGemini: 'Gemini 系列',
    label_projects: 'TOP 3 项目',
    label_projectTokens: '项目算力',
    label_streak: '最长连击',
    label_streakUnit: '天',
    label_peakDay: '年度峰值日',
    label_callsUnit: '次调用',
    label_calls: '调用',
    label_night: '夜间',
    label_nightShare: '夜间占比',
    label_peakHour: '峰值小时',
    label_apiNote: 'API 官方标价折算 · 估算',
    label_period: '统计区间',
    label_annualTokens: '年度总 Token',
    label_hours: '小时',
    label_active: '活跃',
    label_low: '低谷',
    label_share: '份额',
    label_daysUnit: '天',
    label_callUnit: '次',
    band_visible: '可见光 · Visible',
    band_uv: '紫外 · UV',
    band_ir: '红外 · IR',
    band_radio: '射电 · Radio',
    band_xray: 'X 射线 · X-ray',
    bandLabel: '五波段滤镜',
    bandLabelEn: 'Five-Band Filter',
    puzzle_blackhole_title: '引力透镜校准',
    puzzle_blackhole_hint: '拖动准星，对准引力透镜焦点',
    puzzle_galaxy_title: '三星连线',
    puzzle_galaxy_hint: '依次点亮三颗星，连成星桥',
    puzzle_ocean_title: '三圈共鸣',
    puzzle_ocean_hint: '逐一点击三圈，让潮汐共振',
    puzzle_clockwork_title: '双相位齿轮',
    puzzle_clockwork_hint: '转动两枚齿轮，使刻度对齐',
    puzzle_auto: '自动穿越',
    puzzle_enter: 'Enter 直接穿越',
    puzzle_solved: '已穿越',
    puzzle_idle: '慢动作已开启 · 也可自动穿越',
    puzzle_stars: '星点',
    poster_annual: '年度总 Token',
    poster_period: '统计区间',
    poster_partial: '非完整 365 天 · 以实际统计区间为准',
    poster_ledgerTitle: 'Ledger',
    poster_ledgerSub: '年度算力账单',
    poster_starTitle: 'Star Map',
    poster_starSub: '十二个月星环与来源星团',
    poster_activeDays: '活跃天',
    poster_calls: '调用',
    poster_sessions: '会话',
    poster_sources: '数据来源',
    poster_topFamilies: 'TOP 3 模型家族',
    poster_apiValue: 'API 官方标价折算',
    poster_platform: 'Agent工具',
    poster_foot: 'TOKEN YEARBOOK 2026 · 个人 AI 算力年度留存',
    poster_footStar: 'TOKEN YEARBOOK 2026 · 十二个月星图',
    poster_months: '月度轨道',
    poster_coreSources: '核心来源星团',
    poster_topSources: 'TOP 3 来源',
    poster_centerTotal: '年度总 Token',
    poster_julyGap: '轨道留白处为真实零值',
    poster_noData: '未覆盖',
    stamp_blueprint: '蓝图',
  },
  en: {
    brand: 'TOKEN YEARBOOK',
    brandYear: '2026',
    soundOff: 'Tap anywhere for sound',
    soundOffShort: 'Sound',
    soundOn: 'Sound On',
    soundMuted: 'Sound muted',
    soundHint: 'Tap anywhere for sound',
    voiceOn: 'Voice',
    voiceOff: 'Voice Off',
    bgmOn: 'Score',
    bgmOff: 'Score Off',
    prev: 'Previous',
    next: 'Next',
    play: 'Play',
    pause: 'Pause',
    replay: 'Replay',
    download: 'Download',
    downloadLedger: 'Download Ledger',
    downloadStarmap: 'Download Star Map',
    langZh: '中文',
    langEn: 'EN',
    curCny: '¥ CNY',
    curUsd: '$ USD',
    loading: 'Lighting up the year',
    loadingSub: 'TOKEN YEARBOOK 2026',
    galleryTitle: 'Ledger & Star Map · Kept for the Year',
    gallerySub: '1600 × 2200 · PNG export',
    posterLedger: 'Ledger Poster',
    posterStarmap: 'Star Map Poster',
    posterLedgerTitle: 'Ledger',
    posterStarmapTitle: 'Star Map',
    uncovered: 'Uncovered',
    label_activeDays: 'Active Days',
    label_sessions: 'Sessions',
    label_totalTokens: 'Annual Tokens',
    label_topFamilies: 'TOP 3 MODEL FAMILIES · DETAIL SHARE',
    label_familyGemini: 'Gemini',
    label_projects: 'TOP 3 PROJECTS',
    label_projectTokens: 'PROJECT TOKENS',
    label_streak: 'LONGEST STREAK',
    label_streakUnit: 'days',
    label_peakDay: 'PEAK DAY',
    label_callsUnit: 'calls',
    label_calls: 'Calls',
    label_night: 'Night',
    label_nightShare: 'Night Share',
    label_peakHour: 'Peak Hour',
    label_apiNote: 'API Official List Price · Est.',
    label_period: 'Period',
    label_annualTokens: 'Annual Tokens',
    label_hours: 'hours',
    label_active: 'Active',
    label_low: 'Low',
    label_share: 'Share',
    label_daysUnit: 'days',
    label_callUnit: 'calls',
    band_visible: 'Visible · 可见光',
    band_uv: 'UV · 紫外',
    band_ir: 'IR · 红外',
    band_radio: 'Radio · 射电',
    band_xray: 'X-ray · X 射线',
    bandLabel: 'Five-Band Filter',
    bandLabelEn: '五波段滤镜',
    puzzle_blackhole_title: 'Gravitational Lens',
    puzzle_blackhole_hint: 'Drag the reticle onto the lens focus',
    puzzle_galaxy_title: 'Three-Star Link',
    puzzle_galaxy_hint: 'Light the three stars in turn',
    puzzle_ocean_title: 'Three-Ring Resonance',
    puzzle_ocean_hint: 'Tap all three rings to resonate',
    puzzle_clockwork_title: 'Dual-Phase Gears',
    puzzle_clockwork_hint: 'Turn both gears until marks align',
    puzzle_auto: 'Auto Pass',
    puzzle_enter: 'Enter to pass',
    puzzle_solved: 'Aligned',
    puzzle_idle: 'Slow motion on · or auto pass',
    puzzle_stars: 'Stars',
    poster_annual: 'Annual Tokens',
    poster_period: 'Period',
    poster_partial: 'Partial year · actual measured window',
    poster_ledgerTitle: 'Ledger',
    poster_ledgerSub: 'The year in compute',
    poster_starTitle: 'Star Map',
    poster_starSub: 'Twelve monthly orbits & source clusters',
    poster_activeDays: 'Active Days',
    poster_calls: 'Calls',
    poster_sessions: 'Sessions',
    poster_sources: 'Sources',
    poster_topFamilies: 'TOP 3 MODEL FAMILIES',
    poster_apiValue: 'API Official List Price',
    poster_platform: 'Agent Tools',
    poster_foot: 'TOKEN YEARBOOK 2026 · A PERSONAL AI YEAR',
    poster_footStar: 'TOKEN YEARBOOK 2026 · TWELVE MONTHS STAR MAP',
    poster_months: 'Monthly Orbits',
    poster_coreSources: 'Core Source Cluster',
    poster_topSources: 'TOP 3 SOURCES',
    poster_centerTotal: 'Annual Tokens',
    poster_julyGap: 'Blank orbit = true zero',
    poster_noData: 'Uncovered',
    stamp_blueprint: 'Blueprint',
  },
};

export function t(key, lang = 'zh') {
  const table = UI[lang] || UI.zh;
  return table[key] ?? UI.zh[key] ?? key;
}

export function formatInt(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '';
  return Math.round(Number(n)).toLocaleString('en-US');
}

// Chinese: 亿 / M. English: B / M. Never mixes the two systems.
export function fmtToken(n, lang = 'zh') {
  if (n === null || n === undefined) return t('uncovered', lang);
  const v = Number(n);
  if (!Number.isFinite(v)) return t('uncovered', lang);
  if (lang === 'zh') {
    if (v >= 1e8) {
      const y = v / 1e8;
      return `${y >= 10 ? y.toFixed(1) : y.toFixed(2)}亿`;
    }
    if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
    return formatInt(v);
  }
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e8) return `${Math.round(v / 1e6)}M`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  return formatInt(v);
}

// Chinese calls: 万 (one decimal) then comma integer. English: K / M.
export function fmtCalls(n, lang = 'zh') {
  if (n === null || n === undefined) return t('uncovered', lang);
  const v = Number(n);
  if (!Number.isFinite(v)) return t('uncovered', lang);
  if (lang === 'zh') {
    if (v >= 1e4) return `${(v / 1e4).toFixed(1)}万`;
    return formatInt(v);
  }
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e4) return `${Math.round(v / 1e3)}K`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
  return formatInt(v);
}

export function fmtPct(v, digits = 2) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '';
  return `${Number(v).toFixed(digits)}%`;
}

export function fmtMoney(currency, billing) {
  if (!billing || !billing.apiValue) return '';
  if (currency === 'USD') return `$${formatInt(billing.apiValue.totalUsd)}`;
  return `¥${formatInt(billing.apiValue.totalCny)}`;
}

export function fmtHour(hour) {
  const h = ((Math.round(Number(hour)) % 24) + 24) % 24;
  return `${String(h).padStart(2, '0')}:00`;
}

export function fmtDate(dateStr) {
  if (!dateStr) return '';
  return String(dateStr).slice(0, 10);
}

export function fmtDays(n, lang = 'zh') {
  if (n === null || n === undefined) return t('uncovered', lang);
  return lang === 'zh' ? `${formatInt(n)} 天` : `${formatInt(n)} ${Number(n) === 1 ? 'day' : 'days'}`;
}

const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function monthLabel(month, lang = 'zh', index = null) {
  if (lang === 'zh') {
    if (typeof month === 'string' && /月$/.test(month)) return month;
    const m = typeof month === 'string' ? parseInt(month.slice(5, 7), 10) : Number(month);
    return `${m}月`;
  }
  if (index !== null && index >= 0 && index < 12) return EN_MONTHS[index];
  const m = typeof month === 'string' ? parseInt(month.slice(5, 7), 10) : Number(month);
  return EN_MONTHS[(m - 1 + 12) % 12];
}

export function projectName(project, lang = 'zh') {
  const raw = typeof project === 'string' ? project : project?.name || '';
  const map = PROJECT_DISPLAY[raw];
  if (map) return map[lang] || map.zh;
  return raw;
}

export function sourceName(source, lang = 'zh') {
  if (!source) return '';
  if (lang === 'en') return source.short || source.name || '';
  return source.name || source.short || '';
}

export function bandLabel(index, lang = 'zh') {
  const keys = ['band_visible', 'band_uv', 'band_ir', 'band_radio', 'band_xray'];
  return t(keys[((index % 5) + 5) % 5], lang);
}

export function currencySymbol(currency) {
  return currency === 'USD' ? '$' : '¥';
}

export function langHtml(lang) {
  return lang === 'en' ? 'en' : 'zh-CN';
}

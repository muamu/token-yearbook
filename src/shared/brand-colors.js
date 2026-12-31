// Mainstream AI model brand colors tuned for deep-space contrast (V2 spec).
// Dark cores (GLM, Kimi) must always render with bright rim strokes.

export const MODEL_BRAND_COLORS = {
  glm: { core: '#090A0E', rim: '#FFFFFF', rim2: '#FFFFFF', glow: '#FFFFFF', nameZh: '智谱 GLM', nameEn: 'GLM', dark: true },
  claude: { core: '#D97757', rim: '#F5EBE0', rim2: '#F5EBE0', glow: '#D97757', nameZh: 'Claude', nameEn: 'Claude', dark: false },
  deepseek: { core: '#4D6BFE', rim: '#8FA8FF', rim2: '#8FA8FF', glow: '#4D6BFE', nameZh: 'DeepSeek', nameEn: 'DeepSeek', dark: false },
  gemini: { core: '#4285F4', rim: '#9B72CB', rim2: '#E8DEF8', glow: '#9B72CB', gradient: ['#4285F4', '#9B72CB', '#E8DEF8'], nameZh: 'Gemini', nameEn: 'Gemini', dark: false },
  openai: { core: '#10A37F', rim: '#D1FAE5', rim2: '#D1FAE5', glow: '#10A37F', nameZh: 'OpenAI / GPT', nameEn: 'OpenAI / GPT', dark: false },
  qwen: { core: '#615CED', rim: '#A78BFA', rim2: '#A78BFA', glow: '#615CED', nameZh: '通义千问 Qwen', nameEn: 'Qwen', dark: false },
  kimi: { core: '#1E2433', rim: '#38BDF8', rim2: '#38BDF8', glow: '#38BDF8', nameZh: 'Kimi', nameEn: 'Kimi', dark: true },
  minimax: { core: '#FF3B6B', rim: '#FF8A5B', rim2: '#FF8A5B', glow: '#FF3B6B', nameZh: 'MiniMax', nameEn: 'MiniMax', dark: false },
  stepfun: { core: '#00D2FF', rim: '#E0F7FF', rim2: '#E0F7FF', glow: '#00D2FF', nameZh: '阶跃星辰 StepFun', nameEn: 'StepFun', dark: false },
  other: { core: '#64748B', rim: '#94A3B8', rim2: '#94A3B8', glow: '#64748B', nameZh: '其他 / 未分类', nameEn: 'Other', dark: false },
};

export function brandKeyOf(name = '', vendor = '') {
  const s = `${name} ${vendor}`.toLowerCase();
  if (s.includes('glm') || s.includes('智谱') || s.includes('zai')) return 'glm';
  if (s.includes('claude') || s.includes('anthropic')) return 'claude';
  if (s.includes('deepseek') || s.includes('deep seek')) return 'deepseek';
  if (s.includes('gemini') || s.includes('google')) return 'gemini';
  if (s.includes('gpt') || s.includes('openai')) return 'openai';
  if (s.includes('qwen') || s.includes('千问') || s.includes('通义')) return 'qwen';
  if (s.includes('kimi') || s.includes('moonshot')) return 'kimi';
  if (s.includes('minimax') || s.includes('mini max')) return 'minimax';
  if (s.includes('step') || s.includes('阶跃')) return 'stepfun';
  return 'other';
}

export function modelBrandColor(name = '', vendor = '') {
  const key = brandKeyOf(name, vendor);
  return { key, ...MODEL_BRAND_COLORS[key] };
}

export function hexToInt(hex) {
  return parseInt(hex.replace('#', ''), 16);
}

// Suggested fill style (for legend swatches / CSS): dark models get high-contrast outline.
export function brandSwatchStyle(brand) {
  const b = typeof brand === 'string' ? MODEL_BRAND_COLORS[brand] || MODEL_BRAND_COLORS.other : brand;
  const bg = b.gradient ? `linear-gradient(135deg, ${b.gradient.join(',')})` : b.core;
  return `background:${bg};border:2px solid ${b.rim};box-shadow:0 0 12px ${b.glow}66;`;
}

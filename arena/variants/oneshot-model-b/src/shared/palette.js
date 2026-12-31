export const PALETTE = {
  space: '#050912', navy: '#0b1224', ink: '#0a192f', gold: '#ffbe5c',
  cream: '#ffe29a', cyan: '#59e3ff', violet: '#b48bff', emerald: '#2cf2c9',
  rose: '#ff5c8a', white: '#f5f2e9', blue: '#4d6bfe', step: '#00d2ff',
};

export const PROJECT_NAMES = {
  'nebula-studio': { zh: '星云工作台', en: 'Nebula Studio' },
  'quant-lab': { zh: '量化实验室', en: 'Quant Lab' },
  'aurora-notes': { zh: '极光笔记', en: 'Aurora Notes' },
};

export const BRAND_COLORS = {
  Claude: '#d97757', GPT: '#10a37f', Gemini: '#4285f4', DeepSeek: '#4d6bfe',
  GLM: '#3b82f6', Qwen: '#8b5cf6', Kimi: '#0ea5e9', MiniMax: '#ff5c8a', StepFun: '#00d2ff',
};

export const FAMILY_FALLBACK_PALETTE = ['#8aa4ff', '#ff9f6b', '#5ee6c4', '#c79bff', '#ffd166', '#ff7a9c'];

const FAMILY_COLOR_RULES = [
  { match: /claude|anthropic/i, color: '#d97757' },
  { match: /gpt|openai/i, color: '#10a37f' },
  { match: /gemini|google/i, color: '#4285f4' },
  { match: /deepseek/i, color: '#4d6bfe' },
  { match: /glm|zhipu|z\.ai|智谱/i, color: '#3b82f6' },
  { match: /qwen|alibaba|通义/i, color: '#8b5cf6' },
  { match: /kimi|moonshot/i, color: '#0ea5e9' },
  { match: /minimax/i, color: '#ff5c8a' },
  { match: /step/i, color: '#00d2ff' },
];

// Resolve a family colour from the dataset-provided family name (never from a fixed key list).
export function familyColor(name, index = 0) {
  const raw = String(name || '');
  const hit = FAMILY_COLOR_RULES.find((row) => row.match.test(raw));
  if (hit) return hit.color;
  const key = Object.keys(BRAND_COLORS).find((k) => k.toLowerCase() === raw.toLowerCase());
  if (key) return BRAND_COLORS[key];
  return FAMILY_FALLBACK_PALETTE[index % FAMILY_FALLBACK_PALETTE.length];
}

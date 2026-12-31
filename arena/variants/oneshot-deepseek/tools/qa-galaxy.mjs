// QA for the galaxy chapter: captures keyframes (zh + en) and reports console errors.
// Usage: node tools/qa-galaxy.mjs [zh|en] [times...]
import { launchChrome, sleep } from './cdp.mjs';

const args = process.argv.slice(2);
const lang = args[0] === 'en' ? 'en' : 'zh';
const times = args.length > 1 ? args.slice(1).map(Number) : lang === 'en'
  ? [32.0, 36.6, 41.0, 45.0, 47.0, 47.9, 48.9, 49.4]
  : [30.4, 30.9, 31.8, 32.6, 33.6, 34.45, 35.2, 35.85, 36.2, 36.6, 37.4, 38.3, 38.6, 39.4, 39.9, 40.3, 40.8, 41.5, 42.0, 42.4, 42.85, 43.3, 43.7, 44.1, 44.6, 45.0, 45.5, 46.0, 46.4, 46.7, 47.0, 47.3, 47.6, 47.9, 48.2, 48.5, 48.8, 49.2, 49.6, 50.0, 50.3];
const port = lang === 'en' ? 9343 : 9342;
const c = await launchChrome({ port, profile: `.tmp/chrome-galaxy-${lang}` });
await c.goto(`http://127.0.0.1:4188/?clean=1&lang=${lang}&t=${times[0]}`);
await sleep(1400);
for (const T of times) {
  await c.evaluate(`window.__FILM__.setTime(${T})`);
  await sleep(380);
  const file = `.shots/galaxy-${lang === 'en' ? 'en-' : ''}${String(T).replace('.', '_')}.png`;
  await c.screenshot(file);
  console.log('shot', file);
}
console.log('errors', JSON.stringify(c.errors));
await c.close();

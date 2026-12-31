// Entry point: load runtime data, wire HUD/audio/scenes, expose window.__FILM__.

import { loadFilmData } from './core/data.js';
import { FilmAudio } from './core/audio.js';
import { FilmEngine } from './core/engine.js';
import { createHud } from './ui/hud.js';
import { createBlueprint } from './ui/blueprint.js';
import { createTransitionOverlay } from './core/transition.js';

function showFatal(message) {
  const loading = document.getElementById('loading');
  const fatal = document.getElementById('fatal');
  if (loading) loading.classList.add('done');
  if (fatal) {
    fatal.textContent = message;
    fatal.classList.remove('hidden');
  }
}

async function boot() {
  let data;
  try {
    data = await loadFilmData();
  } catch (err) {
    showFatal('年度数据加载失败。请通过本地静态服务器打开（例如 node tools/serve.mjs）。\n' + (err && err.message ? err.message : ''));
    return;
  }

  const params = new URLSearchParams(window.location.search);
  const initialLang = params.get('lang') === 'en' ? 'en' : 'zh';

  const audio = new FilmAudio(data.manifest, data.subtitles);
  audio.lang = initialLang;

  let engine = null;
  const hud = createHud({
    onPlayPause: () => engine?.togglePlay(),
    onPrev: () => engine?.prevChapter(),
    onNext: () => engine?.nextChapter(),
    onToggleVoice: () => engine?.toggleVoice(),
    onToggleBgm: () => engine?.toggleBgm(),
    onToggleSound: () => engine?.toggleSound(),
    onSetLang: (lang) => engine?.setLang(lang),
    onSetCurrency: (cur) => engine?.setCurrency(cur),
    onSeek: (T) => engine?.onScrub(T),
    onSeekEnd: () => engine?.onScrubEnd(),
    onSeekChapter: (index) => engine?.seekChapter(index),
    onReplay: () => engine?.replay(),
    onDownload: (kind) => engine?.handleDownload(kind),
  });

  const blueprint = createBlueprint(document.getElementById('blueprint'));
  const transition = createTransitionOverlay(document.getElementById('fx'));

  try {
    engine = new FilmEngine({
      data,
      audio,
      hud,
      blueprint,
      transition,
      canvas: document.getElementById('gl'),
    });
  } catch (err) {
    showFatal('WebGL 初始化失败，请使用支持 WebGL 2 的现代浏览器。\n' + (err && err.message ? err.message : ''));
    return;
  }

  engine.bindKeys();
  engine.exposeGlobal();
  window.__FILM_READY__ = true;
  engine.start();
}

boot().catch((err) => {
  showFatal('影片启动失败。\n' + (err && err.message ? err.message : ''));
});

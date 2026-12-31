import { FilmAudio } from './core/audio.js';
import { FilmEngine } from './core/engine.js';
import { HUD } from './ui/hud.js';
import { exportPoster } from './ui/posters.js';

const $=(s)=>document.querySelector(s);
async function boot() {
  const [yearbook,billing,subtitles,manifest]=await Promise.all([
    fetch('./data/yearbook.json').then(r=>r.json()), fetch('./data/billing.json').then(r=>r.json()),
    fetch('./data/subtitles.json').then(r=>r.json()), fetch('./assets/audio/manifest.json').then(r=>r.json()),
  ]);
  const audio=new FilmAudio(); await audio.init(subtitles,manifest);
  let engine;
  const ui=new HUD({
    togglePlay:()=>engine.togglePlay(), unlock:()=>engine.unlock(), toggleVoice:()=>engine.toggleVoice(),
    toggleBgm:()=>engine.toggleBgm(), toggleLang:()=>engine.toggleLang(), toggleCurrency:()=>engine.toggleCurrency(),
    jump:d=>engine.jump(d), seek:t=>engine.seek(t), replay:()=>engine.replay(), solvePuzzle:()=>engine.solvePuzzle(),
    getLang:()=>engine.state.lang, key:e=>engine.key(e),
    export:kind=>exportPoster(kind,yearbook,billing,engine.state.lang,engine.state.currency),
  });
  engine=new FilmEngine($('#webgl'),yearbook,billing,subtitles,audio,ui);
  window.__FILM__={
    setTime:(T,opts={})=>engine.setTime(T,opts), getState:()=>engine.getState(),
    play:()=>engine.play(), pause:()=>engine.pause(),
    exportPoster:(kind,lang,opts={})=>exportPoster(kind,yearbook,billing,lang||engine.state.lang,opts.currency||engine.state.currency),
  };
  await engine.build();
  engine.startAudioAutoplay();
  window.__FILM_READY__=true;
  window.addEventListener('resize',()=>engine.resize());
  document.addEventListener('visibilitychange',()=>{ if(document.hidden) engine.pause(); });
}

boot().catch(err=>{
  console.error(err);
  const box=document.createElement('div');
  box.style.cssText='position:fixed;inset:0;display:grid;place-items:center;background:#050912;color:#ffbe5c;font:16px sans-serif;padding:40px;text-align:center;z-index:99';
  box.textContent='影片初始化失败，请通过本地静态服务器打开。';
  document.body.appendChild(box);
});

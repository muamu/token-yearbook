import { CHAPTERS, chapterAt } from '../core/timeline.js';
import { exportPoster, posterCanvas } from './posters.js';

export class HUD {
  constructor(callbacks) {
    this.cb = callbacks;
    this.el = {
      stage: document.querySelector('#stage'), canvas: document.querySelector('#webgl'),
      hud: document.querySelector('#hud'), top: document.querySelector('#topbar'), progress: document.querySelector('#progress'),
      subtitle: document.querySelector('#subtitle'), chapter: document.querySelector('#chapter-label'),
      play: document.querySelector('#play'), unlock: document.querySelector('#unlock'),
      voice: document.querySelector('#voice'), bgm: document.querySelector('#bgm'), lang: document.querySelector('#lang'), currency: document.querySelector('#currency'),
      fill: document.querySelector('#progress-fill'), thumb: document.querySelector('#progress-thumb'), time: document.querySelector('#time'),
      gallery: document.querySelector('#gallery'), unlock: document.querySelector('#unlock'),
      puzzle: document.querySelector('#puzzle'), puzzleText: document.querySelector('#puzzle-text'), puzzleSolve: document.querySelector('#puzzle-solve'),
    };
    this.lastMove = 0;
    this.galleryVisible = false;
    this.bind();
  }

  bind() {
    const on = (id,fn) => this.el[id].addEventListener('click',fn);
    on('play',()=>this.cb.togglePlay());
    on('unlock',()=>this.cb.unlock());
    on('voice',()=>this.cb.toggleVoice());
    on('bgm',()=>this.cb.toggleBgm());
    on('lang',()=>this.cb.toggleLang());
    on('currency',()=>this.cb.toggleCurrency());
    on('puzzleSolve',()=>this.cb.solvePuzzle());
    document.querySelector('#prev').addEventListener('click',()=>this.cb.jump(-1));
    document.querySelector('#next').addEventListener('click',()=>this.cb.jump(1));
    document.querySelector('#replay').addEventListener('click',()=>this.cb.replay());
    document.querySelector('#download-ledger').addEventListener('click',()=>this.cb.export('ledger'));
    document.querySelector('#download-starmap').addEventListener('click',()=>this.cb.export('starmap'));
    this.el.progress.addEventListener('pointerdown',e=>this.seekFromEvent(e));
    window.addEventListener('pointermove',e=>{
      this.lastMove = e.timeStamp;
      this.el.hud.classList.remove('idle');
    });
    window.addEventListener('keydown',e=>this.cb.key(e));
  }

  seekFromEvent(e) {
    const r=this.el.progress.getBoundingClientRect();
    this.cb.seek(Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*94.85);
  }

  setPlaying(v) { this.el.play.textContent=v?'Ⅱ':'▶'; this.el.play.setAttribute('aria-label',v?'暂停':'播放'); }
  setSound(v) {
    this.soundOn = !!v;
    this._syncUnlockLabel();
    this.el.unlock.classList.toggle('hidden', !!v);
  }
  _syncUnlockLabel() {
    const zh = this.cb.getLang() === 'zh';
    const strong = this.el.unlock.querySelector('strong');
    const small = this.el.unlock.querySelector('small');
    if (strong) strong.textContent = zh ? '点击任意位置开启声音' : 'Tap anywhere for sound';
    if (small) small.textContent = zh ? '点击任意位置或按任意键 · 自动解锁配乐与旁白' : 'CLICK ANYWHERE OR PRESS ANY KEY · UNLOCKS SCORE & NARRATION';
  }
  setVoice(v) { this.el.voice.classList.toggle('off',!v); }
  setBgm(v) { this.el.bgm.classList.toggle('off',!v); }
  setLang(v) { this.el.lang.textContent=v==='zh'?'EN':'中文'; this._syncUnlockLabel(); }
  setCurrency(v) { this.el.currency.textContent=v==='CNY'?'$ USD':'¥ CNY'; }

  update(T,state,subtitle=null,now=0) {
    this.el.fill.style.width=`${T/94.85*100}%`;
    this.el.thumb.style.left=`${T/94.85*100}%`;
    const mm=String(Math.floor(T/60)).padStart(2,'0'), ss=String(Math.floor(T%60)).padStart(2,'0');
    this.el.time.textContent=`${mm}:${ss} / 01:34`;
    const ch=chapterAt(T), i=CHAPTERS.indexOf(ch);
    this.el.chapter.textContent=`${String(i+1).padStart(2,'0')}  ${ch[state.lang]||ch.zh}`;
    this.el.subtitle.textContent=subtitle||'';
    this.el.subtitle.classList.toggle('visible',Boolean(subtitle));
    const showGallery=T>=88.58;
    if(showGallery!==this.galleryVisible) { this.galleryVisible=showGallery; this.el.gallery.classList.toggle('visible',showGallery); }
    if(state.playing && T>0.5 && now-this.lastMove>2000) this.el.hud.classList.add('idle');
    if(state.clean) this.el.hud.classList.add('clean');
    this.updatePuzzle(state);
  }

  updatePuzzle(state) {
    const p=state.puzzle;
    const visible=state.mode==='interactive' && p && p.active && !p.solved;
    this.el.puzzle.classList.toggle('visible',Boolean(visible));
    if(visible) this.el.puzzleText.textContent=p.text?.[state.lang]||p.text?.zh||'';
  }

  refresh(data,billing,lang,currency) {
    for(const kind of ['ledger','starmap']) {
      const src=posterCanvas(kind,data,billing,lang,currency);
      const dest=document.querySelector(`#preview-${kind}`);
      dest.width=360; dest.height=495;
      dest.getContext('2d').drawImage(src,0,0,360,495);
    }
    document.querySelector('#gallery-year').textContent=lang==='zh'?'2026 年度档案':'2026 Annual Archive';
    document.querySelector('#gallery-sub').textContent=lang==='zh'?'两张海报，留存这一年的算力轨迹':'Two posters. One year of compute.';
    document.querySelector('#ledger-title').textContent='Ledger';
    document.querySelector('#starmap-title').textContent='Star Map';
  }

  clean(v) { this.el.hud.classList.toggle('clean',v); this.el.stage.classList.toggle('clean-mode',v); }
}

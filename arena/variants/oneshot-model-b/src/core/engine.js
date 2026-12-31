import * as THREE from 'three';
import { CHAPTERS, chapterAt, DURATION } from './timeline.js';
import { setLang } from './i18n.js';
import { createHero, animateHero } from '../shared/pelican.js';
import { createLabel3D, setLabelText } from '../shared/label3d.js';
import { mulberry32 } from '../shared/utils.js';
import { PALETTE } from '../shared/palette.js';
import { createScene as createPrologue } from '../scenes/prologue.js';
import { createScene as createBlackhole } from '../scenes/blackhole.js';
import { createScene as createGalaxy } from '../scenes/galaxy.js';
import { createScene as createOcean } from '../scenes/ocean.js';
import { createScene as createClockwork } from '../scenes/clockwork.js';
import { createScene as createAgi } from '../scenes/agi.js';

const factories=[createPrologue,createBlackhole,createGalaxy,createOcean,createClockwork,createAgi];

export class FilmEngine {
  constructor(canvas,data,billing,subtitles,audio,ui) {
    this.canvas=canvas; this.data=data; this.billing=billing; this.subtitles=subtitles; this.audio=audio; this.ui=ui;
    this.state={T:0,playing:true,lang:new URLSearchParams(location.search).get('lang')==='en'?'en':'zh',currency:new URLSearchParams(location.search).get('currency')==='USD'?'USD':'CNY',mode:new URLSearchParams(location.search).get('mode')==='interactive'?'interactive':'cinema',clean:new URLSearchParams(location.search).get('clean')==='1',chapter:'prologue',puzzle:null};
    setLang(this.state.lang);
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));
    this.renderer.setSize(1920,1080,false);
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.renderer.toneMapping=THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=1.08;
    this.scene=new THREE.Scene(); this.scene.background=new THREE.Color(PALETTE.space); this.scene.fog=new THREE.FogExp2(PALETTE.space,0.0012);
    this.camera=new THREE.PerspectiveCamera(43,16/9,0.1,3000); this.camera.position.set(0,4,16);
    const hemi=new THREE.HemisphereLight(0x9ecbff,0x101426,1.25); this.scene.add(hemi);
    const key=new THREE.DirectionalLight(0xffe2ad,2.0); key.position.set(4,10,8); this.scene.add(key);
    const rim=new THREE.DirectionalLight(0x59e3ff,1.3); rim.position.set(-8,3,-6); this.scene.add(rim);
    this.ctx={data,billing,lang:this.state.lang,currency:this.state.currency,format:null,palette:PALETTE,camera:this.camera,createHero,animateHero,createLabel3D,setLabelText,rand:mulberry32(20261227),mulberry32,t:0};
    this.scenes=[];
    this.lastFrame=null; this.running=true; this.frameCount=0; this.fps=0; this.fpsAt=0; this.postersDirty=false;
  }

  async build() {
    const i18n=await import('./i18n.js'); this.ctx.format=i18n.format;
    factories.forEach((factory,i)=>{
      const s=factory(this.ctx); s.root.visible=false; this.scene.add(s.root); this.scenes.push(s);
    });
    this.resize();
    this.ui.refresh(this.data,this.billing,this.state.lang,this.state.currency);
    this.ui.setLang(this.state.lang); this.ui.setCurrency(this.state.currency); this.ui.setSound(this.audio.unlocked); this.ui.clean(this.state.clean);
    this.setTime(0); this.tick=this.tick.bind(this); requestAnimationFrame(this.tick);
  }

  resize() {
    const scale=Math.min(innerWidth/1920,innerHeight/1080);
    document.documentElement.style.setProperty('--scale',scale);
  }

  setTime(T,opts={}) {
    this.state.T=Math.max(0,Math.min(DURATION,Number(T)||0));
    this.ctx.t=this.state.T; this.ctx.lang=this.state.lang; this.ctx.currency=this.state.currency;
    const chapter=chapterAt(this.state.T); this.state.chapter=chapter.id;
    this.scenes.forEach((s,i)=>{ s.root.visible=CHAPTERS[i].id===chapter.id; });
    const idx=CHAPTERS.indexOf(chapter);
    const local=this.state.T-chapter.start;
    this.scenes[idx]?.update(local,this.state.T);
    this.renderer.render(this.scene,this.camera);
    this.ui.update(this.state.T,this.state,this.currentSubtitle());
    if(this.postersDirty && this.state.T>=88.58){this.ui.refresh(this.data,this.billing,this.state.lang,this.state.currency);this.postersDirty=false;}
    return this.getState();
  }

  currentSubtitle() {
    const cue=this.subtitles.find(c=>this.state.T>=c.start&&this.state.T<c.end);
    return cue?.[this.state.lang]||'';
  }

  getState() { return {...this.state,chapter:this.state.chapter,playing:this.state.playing,unlocked:this.audio.unlocked,soundOn:this.audio.unlocked,voiceOn:this.audio.voiceEnabled,bgmOn:this.audio.bgmEnabled}; }

  play() { this.state.playing=true; if(this.state.T>=DURATION) this.state.T=0; this.ui.setPlaying(true); }
  pause() { this.state.playing=false; this.ui.setPlaying(false); }
  togglePlay() { this.state.playing?this.pause():this.play(); }
  seek(T) { this.setTime(T); this.audio.seek(this.state.T); }
  jump(dir) {
    const ch=chapterAt(this.state.T), i=CHAPTERS.indexOf(ch), target=CHAPTERS[Math.max(0,Math.min(CHAPTERS.length-1,i+dir))];
    this.seek(target.start+0.01);
  }
  replay() { this.seek(0); this.play(); }
  startAudioAutoplay() {
    this.audio.tryAutoplay().then((ok) => {
      this.ui.setSound(ok);
      if (!ok) this._armGlobalUnlock();
    }).catch(() => {
      this.ui.setSound(false);
      this._armGlobalUnlock();
    });
  }

  _armGlobalUnlock() {
    if (this._unlockGestureArmed || this.audio.unlocked) return;
    this._unlockGestureArmed = true;
    const isAudioControl = (target) => !!(target && target.closest && target.closest('#unlock, #voice, #bgm'));
    const onGesture = (e) => {
      if (e && e.type !== 'keydown' && isAudioControl(e.target)) return;
      this.unlock();
    };
    this._unlockGestureHandlers = [
      ['pointerdown', onGesture, { capture: true, passive: true }],
      ['touchstart', onGesture, { capture: true, passive: true }],
      ['keydown', onGesture, { capture: true }],
    ];
    for (const [type, fn, opt] of this._unlockGestureHandlers) window.addEventListener(type, fn, opt);
  }

  _disarmGlobalUnlock() {
    if (!this._unlockGestureArmed) return;
    this._unlockGestureArmed = false;
    for (const [type, fn, opt] of this._unlockGestureHandlers || []) window.removeEventListener(type, fn, !!opt.capture);
    this._unlockGestureHandlers = null;
  }

  async unlock() {
    await this.audio.unlock();
    this.audio.seek(this.state.T);
    this.ui.setSound(true);
    this._disarmGlobalUnlock();
  }

  toggleLang() {
    this.state.lang=this.state.lang==='zh'?'en':'zh'; setLang(this.state.lang);
    this.ctx.lang=this.state.lang; this.ui.setLang(this.state.lang); this.audio.setLang(this.state.lang,this.state.playing);
    this.postersDirty=true; this.setTime(this.state.T);
  }
  toggleCurrency() {
    this.state.currency=this.state.currency==='CNY'?'USD':'CNY';     this.ctx.currency=this.state.currency;
    this.ui.setCurrency(this.state.currency); this.postersDirty=true; this.setTime(this.state.T);
  }
  toggleVoice() { this.audio.voiceEnabled=!this.audio.voiceEnabled; this.audio.setVoiceEnabled(this.audio.voiceEnabled); this.ui.setVoice(this.audio.voiceEnabled); }
  toggleBgm() { this.audio.bgmEnabled=!this.audio.bgmEnabled; this.audio.setBgmEnabled(this.audio.bgmEnabled); this.ui.setBgm(this.audio.bgmEnabled); }
  toggleClean() { this.state.clean=!this.state.clean; this.ui.clean(this.state.clean); }

  solvePuzzle() { if(this.state.puzzle) this.state.puzzle.solved=true; this.ui.update(this.state.T,this.state,this.currentSubtitle()); }
  updatePuzzle(local) {
    if(this.state.mode!=='interactive') { this.state.puzzle=null; return; }
    const windows={blackhole:[8.6,11.2],galaxy:[15.6,18.0],ocean:[11.2,13.8],clockwork:[7.8,10.0]};
    const labels={blackhole:{zh:'校准引力准星',en:'Calibrate gravity'},galaxy:{zh:'连接三颗星',en:'Align three stars'},ocean:{zh:'唤醒三重共鸣',en:'Resonate three rings'},clockwork:{zh:'对齐双相齿轮',en:'Mesh twin phases'}};
    const w=windows[this.state.chapter];
    if(w&&local>=w[0]&&local<=w[1]) {
      if(!this.state.puzzle||this.state.puzzle.chapter!==this.state.chapter) this.state.puzzle={chapter:this.state.chapter,active:true,solved:false,text:labels[this.state.chapter]};
      this.state.puzzle.active=true;
    } else this.state.puzzle=null;
  }

  key(e) {
    if(e.target instanceof HTMLButtonElement && (e.code==='Space'||e.code==='Enter')) return;
    const k=e.key.toLowerCase();
    if(e.code==='Space'){e.preventDefault();this.togglePlay();}
    else if(k==='v')this.toggleVoice(); else if(k==='b')this.toggleBgm(); else if(k==='c')this.toggleCurrency();
    else if(k==='l')this.toggleLang(); else if(k==='n')this.jump(1); else if(k==='h')this.toggleClean();
    else if(e.key==='ArrowLeft'){e.preventDefault();this.seek(this.state.T-5);} else if(e.key==='ArrowRight'){e.preventDefault();this.seek(this.state.T+5);}
    else if(e.key==='Enter'&&this.state.mode==='interactive')this.solvePuzzle();
  }

  tick(ts) {
    if(!this.running) return;
    const dt=this.lastFrame==null?0:Math.min(0.1,(ts-this.lastFrame)/1000); this.lastFrame=ts;
    if(this.state.playing) {
      this.state.T=Math.min(DURATION,this.state.T+dt);
      if(this.state.T>=DURATION) this.pause();
    }
    const chapter=chapterAt(this.state.T), idx=CHAPTERS.indexOf(chapter), local=this.state.T-chapter.start;
    this.updatePuzzle(local);
    this.audio.update(this.state.T,this.state.playing,this.state.lang);
    this.scenes.forEach((s,i)=>{s.root.visible=CHAPTERS[i].id===chapter.id;});
    this.ctx.t=this.state.T; this.scenes[idx]?.update(local,this.state.T);
    this.renderer.render(this.scene,this.camera);
    this.ui.update(this.state.T,this.state,this.currentSubtitle(),ts);
    if(this.postersDirty && this.state.T>=88.58){this.ui.refresh(this.data,this.billing,this.state.lang,this.state.currency);this.postersDirty=false;}
    this.frameCount++; if(ts-this.fpsAt>1000){this.fps=this.frameCount*1000/(ts-this.fpsAt);this.frameCount=0;this.fpsAt=ts;}
    requestAnimationFrame(this.tick);
  }
}

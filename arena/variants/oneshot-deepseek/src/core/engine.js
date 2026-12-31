// Film engine: deterministic timeline, WebGL renderer + restrained bloom, scene cache,
// HUD/caption/audio/puzzle/gallery orchestration and the public __FILM__ bridge.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import {
  CHAPTERS,
  DURATION,
  STAGE_W,
  STAGE_H,
  ANCHORS,
  chapterAt,
  chapterById,
  localTimeAt,
  clamp,
} from './timeline.js';
import { t, fmtToken, fmtCalls, fmtPct, fmtMoney, fmtHour, fmtDate } from './i18n.js';
import { getPosterPreviewUrl, exportPoster as renderAndExportPoster } from './posters.js';
import { createPuzzleUI } from '../ui/puzzle.js';

import { createPrologue } from '../scenes/prologue.js';
import { createBlackhole } from '../scenes/blackhole.js';
import { createGalaxy } from '../scenes/galaxy.js';
import { createOcean } from '../scenes/ocean.js';
import { createClockwork } from '../scenes/clockwork.js';
import { createAgi } from '../scenes/agi.js';

const SCENE_FACTORIES = {
  prologue: createPrologue,
  blackhole: createBlackhole,
  galaxy: createGalaxy,
  ocean: createOcean,
  clockwork: createClockwork,
  agi: createAgi,
};

export class FilmEngine {
  constructor({ data, audio, hud, blueprint, transition, canvas }) {
    this.data = data;
    this.audio = audio;
    this.hud = hud;
    this.blueprint = blueprint;
    this.transition = transition;
    this.canvas = canvas;

    const params = new URLSearchParams(window.location.search);
    const initialLang = params.get('lang') === 'en' ? 'en' : 'zh';
    const initialCurrency = params.get('currency') === 'USD' ? 'USD' : 'CNY';
    const initialMode = params.get('mode') === 'interactive' ? 'interactive' : 'cinema';
    const initialClean = params.get('clean') === '1' || params.get('clean') === 'true';
    const initialT = params.has('t') ? clamp(Number(params.get('t')) || 0, 0, DURATION) : 0;

    this.state = {
      T: initialT,
      playing: false,
      lang: initialLang,
      currency: initialCurrency,
      mode: initialMode,
      clean: initialClean,
      ended: false,
    };
    this.startParam = params.has('t');

    this.scenes = new Map();
    this.posterKey = null;
    this._slowmo = false;
    this._wasPlayingBeforeScrub = false;
    this._prefetchTimer = null;
    this._lastTs = null;
    this._raf = null;
    this._renderedOnce = false;

    const stage = document.getElementById('stage');
    this.stage = stage;
    stage.classList.toggle('clean', initialClean);
    stage.classList.toggle('interactive', initialMode === 'interactive');

    const self = this;
    this.ctx = {
      data,
      derived: data.derived,
      view: (lang) => data.derived.view(lang || self.state.lang),
      fmt: { fmtToken, fmtCalls, fmtPct, fmtMoney, fmtHour, fmtDate, t },
      t,
      stage: { w: STAGE_W, h: STAGE_H },
      get lang() {
        return self.state.lang;
      },
      get currency() {
        return self.state.currency;
      },
      get mode() {
        return self.state.mode;
      },
      getState: () => self.getState(),
    };

    this.env = {
      T: this.state.T,
      localT: 0,
      lang: this.state.lang,
      currency: this.state.currency,
      mode: this.state.mode,
      clean: this.state.clean,
      chapter: chapterAt(this.state.T),
      interactive: this.state.mode === 'interactive',
      puzzleSolved: true,
      soundOn: false,
      playing: false,
    };

    this.puzzle = createPuzzleUI({
      onSolved: () => {
        this.env.puzzleSolved = true;
      },
    });

    this._initRenderer();
    this._fitStage();
    window.addEventListener('resize', () => this._fitStage());
    window.addEventListener('orientationchange', () => this._fitStage());
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(STAGE_W, STAGE_H, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.setClearColor(0x050912, 1);

    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(1);
    this.composer.setSize(STAGE_W, STAGE_H);
    this.renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera(45, STAGE_W / STAGE_H, 0.1, 400));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(STAGE_W, STAGE_H), 0.34, 0.58, 0.9);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);
  }

  _fitStage() {
    const vw = window.innerWidth || STAGE_W;
    const vh = window.innerHeight || STAGE_H;
    const scale = Math.min(vw / STAGE_W, vh / STAGE_H);
    this.stage.style.setProperty('--scale', String(Math.max(0.05, scale)));
    this.scale = scale;
  }

  _getScene(chapterId) {
    if (this.scenes.has(chapterId)) return this.scenes.get(chapterId);
    const factory = SCENE_FACTORIES[chapterId] || SCENE_FACTORIES.prologue;
    const scene = factory(this.ctx);
    if (!scene.camera) {
      scene.camera = new THREE.PerspectiveCamera(45, STAGE_W / STAGE_H, 0.1, 400);
    }
    this.scenes.set(chapterId, scene);
    return scene;
  }

  _buildEnv(T) {
    const chapter = chapterAt(T);
    const localT = localTimeAt(T, chapter);
    const env = this.env;
    env.T = T;
    env.localT = localT;
    env.lang = this.state.lang;
    env.currency = this.state.currency;
    env.mode = this.state.mode;
    env.clean = this.state.clean;
    env.chapter = chapter;
    env.interactive = this.state.mode === 'interactive';
    env.playing = this.state.playing;
    env.soundOn = this.audio.soundOn;
    return env;
  }

  _notifyLocale() {
    const env = this._buildEnv(this.state.T);
    for (const scene of this.scenes.values()) {
      if (typeof scene.onLocale === 'function') {
        try {
          scene.onLocale(env);
        } catch (_) {}
      }
    }
  }

  ensurePosterUrls(force = false) {
    const lang = this.state.lang;
    const currency = this.state.currency;
    const key = `${lang}|${currency}`;
    if (!force && this.posterKey === key) return;
    this.posterKey = key;
    try {
      const urls = {
        ledger: getPosterPreviewUrl('ledger', lang, currency, this.data),
        starmap: getPosterPreviewUrl('starmap', lang, currency, this.data),
      };
      this.hud.setPosterUrls(urls);
    } catch (err) {
      this.posterKey = null;
    }
  }

  _schedulePosterPrefetch() {
    if (this._prefetchTimer) clearTimeout(this._prefetchTimer);
    this._prefetchTimer = setTimeout(() => {
      this._prefetchTimer = null;
      if (this.posterKey !== `${this.state.lang}|${this.state.currency}`) this.ensurePosterUrls(true);
    }, 60);
  }

  start() {
    this.audio.lang = this.state.lang;
    this._notifyLocale();
    if (this.startParam) {
      this.setTime(this.state.T);
    } else {
      this._updateAndRender(0, { pure: true });
      this.play();
    }
    this.hud.hideLoading();
    this._schedulePosterPrefetch();
    this.startAudioAutoplay();

    const frame = (ts) => {
      this._raf = requestAnimationFrame(frame);
      if (this._lastTs === null) this._lastTs = ts;
      let dt = (ts - this._lastTs) / 1000;
      this._lastTs = ts;
      if (!Number.isFinite(dt) || dt < 0) dt = 0;
      dt = Math.min(dt, 0.05);
      this._tick(dt);
    };
    this._raf = requestAnimationFrame(frame);
  }

  _tick(dt) {
    const st = this.state;

    // 1) Puzzle state uses the current local time, then decides whether slow-motion applies.
    const chBefore = chapterAt(st.T);
    const localBefore = localTimeAt(st.T, chBefore);
    const pz = this.puzzle.update({
      localT: localBefore,
      chapterId: chBefore.id,
      puzzle: chBefore.puzzle,
      mode: st.mode,
      playing: st.playing,
      dt,
      lang: st.lang,
    });
    this._slowmo = !!pz.slowmo;

    // 2) Advance film time (pure function of T for all visuals).
    if (st.playing) {
      const eff = dt * (this._slowmo ? 0.14 : 1);
      st.T = clamp(st.T + eff, 0, DURATION);
      if (st.T >= DURATION - 1e-4) {
        st.T = DURATION;
        st.playing = false;
        st.ended = true;
        this.audio.onEnded();
      } else {
        this.audio.tick(st.T, dt);
      }
    } else {
      this.audio.tick(st.T, dt);
    }

    this._updateAndRender(dt, { pure: false });
  }

  _updateAndRender(dt, { pure = false } = {}) {
    const st = this.state;
    const chapter = chapterAt(st.T);
    const localT = localTimeAt(st.T, chapter);
    const scene = this._getScene(chapter.id);

    // Puzzle solved flag for scenes (cinema always solved).
    let pzSolved = true;
    if (st.mode === 'interactive' && chapter.puzzle) {
      pzSolved = localT >= chapter.puzzle.solveAt || (this.puzzle.solved && this.puzzle.active);
    }
    const env = this.env;
    env.T = st.T;
    env.localT = localT;
    env.lang = st.lang;
    env.currency = st.currency;
    env.mode = st.mode;
    env.clean = st.clean;
    env.chapter = chapter;
    env.interactive = st.mode === 'interactive';
    env.puzzleSolved = pzSolved;
    env.soundOn = this.audio.soundOn;
    env.playing = st.playing;

    // 3D scene update (time-driven, no side effects on audio).
    scene.update(localT, chapter.duration, env);

    // Render through restrained bloom.
    this.renderPass.scene = scene.scene;
    this.renderPass.camera = scene.camera;
    this.composer.render(dt);

    // 2D overlays.
    this.blueprint.update(st.T);
    this.transition.update(st.T);

    // Poster gallery is part of the film from 88.58 s onward.
    const galleryActive = st.T >= ANCHORS.posterOpen;
    if (galleryActive) this.ensurePosterUrls(false);

    // HUD / captions / progress.
    this.hud.update({
      T: st.T,
      dt,
      playing: st.playing,
      lang: st.lang,
      currency: st.currency,
      clean: st.clean,
      chapter,
      localT,
      audio: this.audio,
      subtitles: this.data.subtitles,
      galleryActive,
      puzzleActive: this.puzzle.active,
    });

    this._renderedOnce = true;
  }

  play() {
    const st = this.state;
    if (st.playing) return;
    if (st.T >= DURATION - 0.02) {
      st.T = 0;
      st.ended = false;
    }
    st.playing = true;
    this.audio.onPlay(st.T);
    this.hud.resetIdle();
  }

  pause() {
    const st = this.state;
    if (!st.playing) return;
    st.playing = false;
    this.audio.onPause();
  }

  togglePlay() {
    if (this.state.playing) this.pause();
    else this.play();
  }

  _seek(T, { keepPlaying = true, scrub = false } = {}) {
    const st = this.state;
    const wasPlaying = st.playing;
    st.T = clamp(T, 0, DURATION);
    if (st.T < DURATION - 0.01) st.ended = false;
    if (wasPlaying) {
      if (scrub) {
        this._wasPlayingBeforeScrub = true;
        this.audio.onPause();
      } else if (keepPlaying) {
        this.audio.onSeek(st.T);
      } else {
        st.playing = false;
        this.audio.onPause();
      }
    }
    this.hud.resetIdle();
    this._updateAndRender(0, { pure: true });
  }

  seek(T) {
    this._seek(T, { keepPlaying: true, scrub: false });
  }

  onScrub(T) {
    this._seek(T, { scrub: true });
  }

  onScrubEnd() {
    const st = this.state;
    if (st.playing && this._wasPlayingBeforeScrub) {
      this._wasPlayingBeforeScrub = false;
      this.audio.onPlay(st.T);
    }
    this._wasPlayingBeforeScrub = false;
  }

  seekBy(delta) {
    this._seek(this.state.T + delta, { keepPlaying: true, scrub: false });
  }

  nextChapter() {
    const ch = chapterAt(this.state.T);
    const idx = ch.index + 1;
    if (idx >= CHAPTERS.length) {
      this._seek(DURATION, { keepPlaying: false });
      return;
    }
    this._seek(CHAPTERS[idx].start + 0.001, { keepPlaying: true });
  }

  prevChapter() {
    const ch = chapterAt(this.state.T);
    const localT = localTimeAt(this.state.T, ch);
    if (localT > 2.5 || ch.index === 0) {
      this._seek(ch.start + 0.001, { keepPlaying: true });
    } else {
      this._seek(CHAPTERS[ch.index - 1].start + 0.001, { keepPlaying: true });
    }
  }

  seekChapter(index) {
    const ch = CHAPTERS[clamp(index, 0, CHAPTERS.length - 1)];
    this._seek(ch.start + 0.001, { keepPlaying: true });
  }

  setLang(lang) {
    if (lang !== 'zh' && lang !== 'en') return;
    if (this.state.lang === lang) return;
    this.state.lang = lang;
    this.audio.setLang(lang);
    this._notifyLocale();
    this.posterKey = null;
    if (this.state.T >= ANCHORS.posterOpen) this.ensurePosterUrls(true);
    else this._schedulePosterPrefetch();
    this._updateAndRender(0, { pure: true });
  }

  toggleLang() {
    this.setLang(this.state.lang === 'zh' ? 'en' : 'zh');
  }

  setCurrency(currency) {
    if (currency !== 'CNY' && currency !== 'USD') return;
    if (this.state.currency === currency) return;
    this.state.currency = currency;
    this._notifyLocale();
    this.posterKey = null;
    if (this.state.T >= ANCHORS.posterOpen) this.ensurePosterUrls(true);
    else this._schedulePosterPrefetch();
    this._updateAndRender(0, { pure: true });
  }

  toggleCurrency() {
    this.setCurrency(this.state.currency === 'CNY' ? 'USD' : 'CNY');
  }

  toggleClean() {
    this.state.clean = !this.state.clean;
    this.stage.classList.toggle('clean', this.state.clean);
    this.hud.resetIdle();
    this._updateAndRender(0, { pure: true });
  }

  toggleVoice() {
    this.audio.setVoiceOn(!this.audio.voiceOn);
    this._updateAndRender(0, { pure: true });
  }

  toggleBgm() {
    this.audio.setBgmOn(!this.audio.bgmOn);
    this._updateAndRender(0, { pure: true });
  }

  // Try audible autoplay first; if the browser blocks it, arm a one-time global gesture unlock
  // (click / touch / key anywhere on the page, except the audio control buttons themselves).
  startAudioAutoplay() {
    this.audio
      .tryAutoplay()
      .then((ok) => {
        if (!ok) this._armGlobalUnlock();
        this._updateAndRender(0, { pure: true });
      })
      .catch(() => {
        this._armGlobalUnlock();
      });
  }

  _armGlobalUnlock() {
    if (this._unlockGestureArmed || this.audio.unlocked) return;
    this._unlockGestureArmed = true;
    const isAudioControl = (target) =>
      !!(target && target.closest && target.closest('#btn-sound, #btn-voice, #btn-bgm'));
    const onGesture = (e) => {
      if (e && e.type !== 'keydown' && isAudioControl(e.target)) return;
      this.audio.unlock();
      this._disarmGlobalUnlock();
      this._updateAndRender(0, { pure: true });
    };
    this._unlockGestureHandlers = [
      ['pointerdown', onGesture, { capture: true, passive: true }],
      ['touchstart', onGesture, { capture: true, passive: true }],
      ['keydown', onGesture, { capture: true }],
    ];
    for (const [type, fn, opt] of this._unlockGestureHandlers) {
      window.addEventListener(type, fn, opt);
    }
  }

  _disarmGlobalUnlock() {
    if (!this._unlockGestureArmed) return;
    this._unlockGestureArmed = false;
    for (const [type, fn, opt] of this._unlockGestureHandlers || []) {
      window.removeEventListener(type, fn, !!opt.capture);
    }
    this._unlockGestureHandlers = null;
  }

  toggleSound() {
    if (!this.audio.soundOn) {
      this.audio.unlock();
      this._disarmGlobalUnlock();
    } else {
      this.audio.setSoundOn(false);
    }
    this.hud.resetIdle();
    this._updateAndRender(0, { pure: true });
  }

  replay() {
    this._wasPlayingBeforeScrub = false;
    this.state.ended = false;
    this._seek(0, { keepPlaying: false });
    this.play();
  }

  async exportPoster(kind, lang = this.state.lang, opts = {}) {
    const currency = opts.currency || this.state.currency;
    return renderAndExportPoster(kind, lang, currency, this.data, opts);
  }

  async handleDownload(kind, btn) {
    const lang = this.state.lang;
    this.hud.setDownloadState(kind, 'busy', lang);
    try {
      await this.exportPoster(kind, lang, { currency: this.state.currency });
      this.hud.setDownloadState(kind, 'done', lang);
    } catch (err) {
      this.hud.setDownloadState(kind, 'idle', lang);
    }
  }

  setTime(T, opts = {}) {
    const st = this.state;
    const target = clamp(Number(T) || 0, 0, DURATION);
    if (st.playing) this.pause();
    st.T = target;
    st.ended = false;
    // Pure render: does not touch audio when already paused.
    this._updateAndRender(0, { pure: true });
    return this.getState();
  }

  getState() {
    const st = this.state;
    const ch = chapterAt(st.T);
    return {
      T: st.T,
      playing: st.playing,
      lang: st.lang,
      currency: st.currency,
      mode: st.mode,
      clean: st.clean,
      chapter: ch.id,
      chapterIndex: ch.index,
      localT: localTimeAt(st.T, ch),
      ended: st.ended,
      duration: DURATION,
      galleryActive: st.T >= ANCHORS.posterOpen,
      soundOn: this.audio.soundOn,
      unlocked: this.audio.unlocked,
      voiceOn: this.audio.voiceOn,
      bgmOn: this.audio.bgmOn,
      activeCue: this.audio.active ? this.audio.active.cue.id : null,
      activeCueLang: this.audio.active ? this.audio.active.lang : null,
      puzzleActive: this.puzzle.active,
      slowmo: this._slowmo,
      scale: this.scale || 1,
    };
  }

  getAudioState() {
    return this.audio.getState();
  }

  bindKeys() {
    window.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        if (e.code === 'Enter') this.puzzle.handleEnter();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      switch (e.code) {
        case 'Space':
          e.preventDefault();
          this.togglePlay();
          break;
        case 'KeyV':
          this.toggleVoice();
          break;
        case 'KeyB':
          this.toggleBgm();
          break;
        case 'KeyC':
          this.toggleCurrency();
          break;
        case 'KeyL':
          this.toggleLang();
          break;
        case 'KeyN':
          this.nextChapter();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          this.seekBy(-5);
          break;
        case 'ArrowRight':
          e.preventDefault();
          this.seekBy(5);
          break;
        case 'KeyH':
          this.toggleClean();
          break;
        case 'Enter':
          if (this.state.mode === 'interactive') this.puzzle.handleEnter();
          break;
        case 'KeyR':
          if (this.state.ended || this.state.T >= ANCHORS.posterOpen) this.replay();
          break;
        case 'Home':
          this._seek(0, { keepPlaying: true });
          break;
        case 'End':
          this._seek(DURATION, { keepPlaying: false });
          break;
        case 'KeyM':
        case 'KeyU':
          // Intentionally disabled in V8.
          break;
        default:
          break;
      }
    });
  }

  exposeGlobal() {
    const self = this;
    window.__FILM__ = {
      setTime(T, opts) {
        return self.setTime(T, opts);
      },
      getState() {
        return self.getState();
      },
      play() {
        self.play();
        return self.getState();
      },
      pause() {
        self.pause();
        return self.getState();
      },
      exportPoster(kind, lang, opts) {
        return self.exportPoster(kind, lang, opts);
      },
      // Convenience helpers used by the local verification harness.
      seek(T) {
        self.seek(T);
        return self.getState();
      },
      replay() {
        self.replay();
      },
      setLang(lang) {
        self.setLang(lang);
        return self.getState();
      },
      setCurrency(cur) {
        self.setCurrency(cur);
        return self.getState();
      },
      toggleSound() {
        self.toggleSound();
        return self.getState();
      },
      getAudioState() {
        return self.getAudioState();
      },
      getData() {
        return self.data;
      },
      getDerived() {
        return self.data.derived;
      },
      getSceneIds() {
        return [...self.scenes.keys()];
      },
      engine: self,
    };
  }
}

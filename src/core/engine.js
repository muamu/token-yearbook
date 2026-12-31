import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CHAPTERS, DURATION, TRANSITION_DUR, LOCK_DUR, chapterAt, chapterLocalT } from './timeline.js';
import { formatToken, formatInt, formatCalls, formatCostPair } from './i18n.js';
import { biStackHTML } from '../shared/typo.js';
import { AudioEngine } from './audio.js';
import { TransitionTunnel } from './transition.js';
import { FilmHUD } from '../ui/hud.js';
import { createGlowTexture } from '../shared/visual-kit.js';

export class FilmEngine {
  constructor() {
    this.stageEl = document.getElementById('stage');
    this.canvas = document.getElementById('gl-canvas');
    this.overlayEl = document.getElementById('scene-overlays');
    this.width = 1920;
    this.height = 1080;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
      alpha: false,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.autoClear = true;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.envRT = pmrem.fromScene(room, 0.04);
    this.envMap = this.envRT.texture;
    this.glowTexture = createGlowTexture(128);
    pmrem.dispose();
    room.dispose?.();

    this.instances = new Map();
    this.loading = new Map();
    this.activeIdx = 0;
    this.activeScene = null;
    this._preloadScheduled = false;
    this._preloadCancelled = false;
    this._passWarmScene = new THREE.Scene();
    this._passWarmCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this._passWarmQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this._passWarmQuad.frustumCulled = false;
    this._passWarmScene.add(this._passWarmQuad);
    // Tiny offscreen RT for real GPU PSO compilation without touching the visible screen buffer.
    this._warmRT = new THREE.WebGLRenderTarget(16, 16, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      stencilBuffer: false,
    });

    const qs = new URLSearchParams(location.search);
    this.lang = qs.get('lang') === 'en' ? 'en' : 'zh';
    this.currency = (qs.get('currency') || localStorage.getItem('ty_currency') || 'CNY').toUpperCase() === 'USD' ? 'USD' : 'CNY';
    this.voiceMode = 'generic';
    const rParam = qs.get('ratio') || (qs.get('portrait') === '1' ? '9:16' : '');
    this.ratio = rParam === '9:16' ? '9:16' : '16:9';
    this.portrait = this.ratio === '9:16';
    this.billing = null;
    this.mode = qs.get('mode') === 'interactive' ? 'interactive' : 'cinema';
    this.clean = qs.get('clean') === '1';
    this._globalHudEl = document.getElementById('global-hud');
    this._hudIdle = false;
    this._lastMouseMoveAt = performance.now();
    this._globalHudEl?.classList.toggle('is-clean', this.clean);
    this.T = 0;
    this.localT = 0;
    this.playing = false; // Stay paused behind preload curtain until all scenes are GPU-warmed.
    this.ended = false;
    this._endedElapsed = 0;
    this._preloadEl = document.getElementById('preload-overlay');
    this._preloadStatusEl = document.getElementById('preload-status');
    this._preloadBarEl = document.getElementById('preload-bar-fill');
    this._preloadPctEl = document.getElementById('preload-pct');
    this._preloadArcEl = document.getElementById('preload-arc');
    this._preloadSkipEl = document.getElementById('preload-skip');
    this._preloadSkipped = qs.get('nopreload') === '1';
    this._preloadDismissed = false;
    this._preloadSkipEl?.addEventListener('click', (e) => {
      e.stopPropagation();
      this._preloadSkipped = true;
      this._dismissPreload();
    });
    this.phase = 'normal'; // 'normal' | 'lock' | 'warp'
    this.phaseTimer = 0;
    this.warpFrom = 0;
    this.warpTo = 1;
    this.warpSwapped = false;
    this.puzzle = {
      active: false,
      solved: false,
      idleSec: 0,
      lastActionPerf: performance.now(),
      hint: 0,
    };
    this._cinemaSolveFired = new Set();
    this._qaSeek = false;
    this.pointer = { x: 960, y: 540, nx: 0, ny: 0, down: false };
    this.prevSceneT = 0;
    this.fps = 60;
    this._fpsFrames = 0;
    this._fpsLast = performance.now();
    this._lastFrameTime = performance.now();
    this.subtitles = [];
    this.ready = false;
    this.errors = [];
    window.__FILM_ERRORS__ = this.errors;

    this._initErrorCapture();

    this.audio = new AudioEngine();
    this.audio.lang = this.lang;
    this.audio.voiceMode = this.voiceMode;
    this.audio.onStateChange = () => { this._audioDirty = true; };
    this.hud = new FilmHUD(this);
    this.transition = new TransitionTunnel(this.renderer, this.envMap);
    this.transition.resize(this.width, this.height);

    this._bindInput();
    this._updateStageScale();
    window.addEventListener('resize', () => this._updateStageScale());
  }

  _initErrorCapture() {
    window.addEventListener('error', (e) => {
      this.errors.push(`error: ${e.message || e.error}`);
    });
    window.addEventListener('unhandledrejection', (e) => {
      this.errors.push(`unhandledrejection: ${e.reason?.stack || e.reason?.message || String(e.reason)}`);
    });
    const origErr = console.error.bind(console);
    console.error = (...args) => {
      try {
        const msg = args.map((a) => (typeof a === 'string' ? a : String(a?.message || a))).join(' ');
        this.errors.push('console.error: ' + msg.slice(0, 600));
      } catch (_) {}
      origErr(...args);
    };
  }

  _updateStageScale() {
    const vp = document.getElementById('viewport') || this.stageEl.parentElement;
    const vw = vp ? vp.clientWidth : window.innerWidth;
    const vh = vp ? vp.clientHeight : window.innerHeight;
    this.stageEl.style.position = 'absolute';
    this.stageEl.style.width = '1920px';
    this.stageEl.style.height = '1080px';
    this.stageEl.style.transformOrigin = '0 0';
    if (this.portrait) {
      // 9:16 vertical crop of the 1920x1080 composition centered on Visual Center (x=960)
      const s = vh / 1080;
      const left = (vw - 1920 * s) / 2;
      const top = (vh - 1080 * s) / 2;
      this.stageEl.style.left = left.toFixed(2) + 'px';
      this.stageEl.style.top = top.toFixed(2) + 'px';
      this.stageEl.style.transform = `scale(${s})`;
      const visW = Math.min(1920, vw / s);
      const visX = 960 - visW / 2;
      this.stageEl.style.setProperty('--ui-scale', '1');
      this.stageEl.style.setProperty('--vis-x', String(visX));
      this.stageEl.style.setProperty('--vis-w', String(visW));
      this.stageEl.classList.add('is-portrait');
    } else {
      const s = Math.min(vw / 1920, vh / 1080);
      const left = (vw - 1920 * s) / 2;
      const top = (vh - 1080 * s) / 2;
      this.stageEl.style.left = left.toFixed(2) + 'px';
      this.stageEl.style.top = top.toFixed(2) + 'px';
      this.stageEl.style.transform = `scale(${s})`;
      // #stage is already scaled by s; keep #ui-root at 1:1 to avoid double scaling (s*s).
      this.stageEl.style.setProperty('--ui-scale', '1');
      this.stageEl.style.setProperty('--vis-x', '0');
      this.stageEl.style.setProperty('--vis-w', '1920');
      this.stageEl.classList.remove('is-portrait');
    }
  }

  _makeCtx(ch) {
    const engine = this;
    return {
      THREE,
      renderer: this.renderer,
      width: this.width,
      height: this.height,
      get lang() { return engine.lang; },
      set lang(v) { engine.lang = v === 'en' ? 'en' : 'zh'; },
      data: this.data,
      get billing() { return engine.billing; },
      get currency() { return engine.currency; },
      get voiceMode() { return engine.voiceMode; },
      formatCost: (obj, decimals = 0) => formatCostPair(obj, engine.currency, decimals),
      formatMoneyCny: (cny, decimals = 0) => formatCostPair({ cny }, engine.currency, decimals),
      formatCalls: (n, lang) => formatCalls(n, lang || engine.lang),
      biStack: (zh, en, opts) => biStackHTML(zh, en, opts),
      playOdoTick: (s, i) => engine.audio.playOdoTick(s, i),
      playOdoLock: () => engine.audio.playOdoLock(),
      facts: this.data?.facts || {},
      assets: { envMap: this.envMap, glowTexture: this.glowTexture },
      stageEl: this.stageEl,
      overlay: this.overlayEl,
      onPuzzleSolved: () => engine.handlePuzzleSolved(ch.index),
      playSfx: (name, vol) => engine.audio.playSfx(name, vol),
      setUnderwater: (factor) => engine.audio.setUnderwater(factor),
      audio: engine.audio,
      project: (vec3, camera) => engine.projectToStage(vec3, camera),
      formatToken: (n, lang) => formatToken(n, lang || engine.lang),
      formatInt: (n) => formatInt(n),
    };
  }

  _projectTmp = new THREE.Vector3();
  _projectView = new THREE.Vector3();

  projectToStage(vec3, camera) {
    if (!camera) return { x: -9999, y: -9999, visible: false, behind: true };
    camera.updateMatrixWorld();
    this._projectView.copy(vec3).applyMatrix4(camera.matrixWorldInverse);
    const inFront = this._projectView.z < -0.05;
    this._projectTmp.copy(vec3).project(camera);
    return {
      x: (this._projectTmp.x * 0.5 + 0.5) * 1920,
      y: (-this._projectTmp.y * 0.5 + 0.5) * 1080,
      visible: inFront && this._projectTmp.z <= 1,
      behind: !inFront,
    };
  }

  _setPreloadProgress(pct, label) {
    if (this._preloadDismissed || !this._preloadEl) return;
    const p = Math.max(0, Math.min(100, pct));
    if (this._preloadStatusEl && label) this._preloadStatusEl.textContent = label;
    if (this._preloadBarEl) this._preloadBarEl.style.transform = `scaleX(${(p / 100).toFixed(4)})`;
    if (this._preloadPctEl) this._preloadPctEl.textContent = `${Math.round(p)}%`;
    if (this._preloadArcEl) {
      const circ = 263.89;
      this._preloadArcEl.style.strokeDashoffset = (circ * (1 - p / 100)).toFixed(2);
    }
  }

  _dismissPreload(skipAutoplay = false) {
    if (this._preloadDismissed) return;
    this._preloadDismissed = true;
    if (this._preloadEl) {
      this._preloadEl.classList.add('is-done');
      setTimeout(() => {
        if (this._preloadEl) this._preloadEl.style.display = 'none';
      }, 450);
    }
    if (!skipAutoplay && !this._qaSeek) {
      this.T = 0;
      this.localT = 0;
      this.playing = true;
      this._lastFrameTime = performance.now();
    }
  }

  _paintYield() {
    return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
  }

  async init() {
    const isEn = this.lang === 'en';
    this._setPreloadProgress(4, isEn ? 'Loading timeline & yearbook data…' : '正在载入年度数据与时间轴…');
    const [data, subs, billing] = await Promise.all([
      fetch('./data/yearbook.json').then((r) => r.json()),
      fetch('./data/subtitles.json').then((r) => r.json()),
      fetch('./data/billing.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    this.data = data;
    this.subtitles = subs;
    this.billing = billing;
    this._updateStageScale();

    // Kick off audio decode in background (wait briefly near end of preload).
    this.audio.init();

    // Preload JS modules in parallel first.
    this._setPreloadProgress(10, isEn ? 'Loading scene modules…' : '正在载入场景模块…');
    await Promise.all(
      CHAPTERS.map((ch) =>
        import(/* @vite-ignore */ ch.file).catch((e) => {
          this.errors.push(`module preload ${ch.id}: ${e.message}`);
        })
      )
    );

    if (!this._preloadSkipped) {
      this._setPreloadProgress(15, isEn ? 'Warming transition shader…' : '正在预热转场着色器…');
      await this._paintYield();
      try { this.transition.prewarm(); } catch (_) {}

      // Sequentially build & GPU-PSO prewarm all 6 chapters BEFORE autoplay starts so playback never hitches.
      const total = CHAPTERS.length;
      for (let i = 0; i < total; i++) {
        if (this._preloadSkipped) break;
        const ch = CHAPTERS[i];
        const title = isEn ? ch.keyEn : ch.keyZh;
        const startPct = 16 + (i / total) * 70;
        this._setPreloadProgress(startPct, isEn ? `Warming scene ${i + 1}/${total} · ${title}` : `正在预热第 ${i + 1}/${total} 幕 · ${title}`);
        await this._paintYield();
        try {
          await this.ensureScene(i);
        } catch (_) {}
      }
    }

    // Ensure chapter 0 is ready even if user skipped preload early.
    const first = await this.ensureScene(0);
    this._activateInstance(0, first);
    this._safeSceneFrame(first, 0, 0, this._stateForScene(CHAPTERS[0], 0));
    this._updateHUD();

    if (!this._preloadSkipped) {
      this._setPreloadProgress(92, isEn ? 'Syncing soundtrack & audio…' : '正在同步背景音乐与音效…');
      await this._paintYield();
      await this.audio.waitForInitialAudio(2500);
      this._setPreloadProgress(100, isEn ? 'Ready' : '准备就绪，即将开播');
      await this._paintYield();
    }

    this.ready = true;
    this._dismissPreload(false);
    this._lastFrameTime = performance.now();
    requestAnimationFrame((t) => this._loop(t));

    // If user clicked skip early, finish warming any remaining chapters quietly in idle frames.
    if (this._preloadSkipped) {
      this._scheduleIdlePreload();
    }
  }

  _idleYield(delayMs = 200) {
    return new Promise((resolve) => {
      setTimeout(() => {
        if (typeof window.requestIdleCallback === 'function') {
          window.requestIdleCallback(() => resolve(), { timeout: 600 });
        } else {
          requestAnimationFrame(() => resolve());
        }
      }, delayMs);
    });
  }

  _scheduleIdlePreload() {
    if (this._preloadScheduled) return;
    this._preloadScheduled = true;
    (async () => {
      await this._idleYield(180);
      if (this._preloadCancelled) return;
      try { this.transition.prewarm(); } catch (_) {}

      // Order: next chapter immediately, then remaining chapters in playback order.
      for (let idx = 1; idx < CHAPTERS.length; idx++) {
        if (this._preloadCancelled) return;
        await this._idleYield(idx === 1 ? 180 : 280);
        if (this._preloadCancelled) return;
        if (!this.instances.has(idx) && !this.loading.has(idx)) {
          try {
            await this.ensureScene(idx);
          } catch (_) {}
        }
      }
    })();
  }

  prewarmScene(inst) {
    if (!inst || inst._prewarmed || !inst.scene || !inst.camera) return;
    inst._prewarmed = true;
    const savedVis = [];
    const savedCull = [];
    const savedLights = [];
    const savedRT = this.renderer.getRenderTarget();
    try {
      // Temporarily reveal hidden branches, disable frustum culling & wake zero-intensity lights so ANGLE/Metal compiles ALL PSOs upfront.
      inst.scene.traverse((obj) => {
        if (!obj.visible) {
          savedVis.push(obj);
          obj.visible = true;
        }
        if (obj.frustumCulled) {
          savedCull.push(obj);
          obj.frustumCulled = false;
        }
        if (obj.isLight && obj.intensity === 0) {
          savedLights.push(obj);
          obj.intensity = 0.0001;
        }
      });

      // Real offscreen draw into 16x16 RT triggers true driver PSO compile + texture/VBO upload (zero flicker!).
      this.renderer.setRenderTarget(this._warmRT);
      this.renderer.render(inst.scene, inst.camera);

      // Offscreen sub-scenes (e.g. blackhole gargaScene / starScene)
      if (inst.gargaScene && inst.gargaCam) this.renderer.render(inst.gargaScene, inst.gargaCam);
      if (inst.starScene && inst.camera) this.renderer.render(inst.starScene, inst.camera);

      // Post-processing pass materials (UnrealBloomPass / OutputPass / extraPass) drawn into 16x16 RT.
      const composer = inst.fx?.composer || inst.composer;
      if (composer?.passes) {
        for (const p of composer.passes) {
          const mats = [];
          if (p.material) mats.push(p.material);
          if (p.fsQuad?.material) mats.push(p.fsQuad.material);
          if (p.materialHighPassFilter) mats.push(p.materialHighPassFilter);
          if (p.compositeMaterial) mats.push(p.compositeMaterial);
          if (p.materialCopy) mats.push(p.materialCopy);
          if (Array.isArray(p.separableBlurMaterials)) mats.push(...p.separableBlurMaterials);
          for (const mat of mats) {
            if (!mat) continue;
            this._passWarmQuad.material = mat;
            try { this.renderer.render(this._passWarmScene, this._passWarmCam); } catch (_) {}
          }
        }
        this._passWarmQuad.material = null;
      }

      // Warm composer FBOs (MSAA HalfFloat renderTarget + Bloom pyramid) without presenting to screen.
      if (composer?.passes?.length) {
        const lastPass = composer.passes[composer.passes.length - 1];
        const prevCompRTS = composer.renderToScreen;
        const prevEnabled = lastPass.enabled;
        const prevRenderToScreen = lastPass.renderToScreen;
        composer.renderToScreen = false;
        lastPass.enabled = false;
        lastPass.renderToScreen = false;
        this.renderer.setRenderTarget(savedRT);
        try { composer.render(0); } catch (_) {}
        lastPass.enabled = prevEnabled;
        lastPass.renderToScreen = prevRenderToScreen;
        composer.renderToScreen = prevCompRTS;
      }

      this.renderer.setRenderTarget(savedRT);
      this.renderer.getContext()?.flush?.();
    } catch (e) {
      inst._prewarmed = false;
    } finally {
      this.renderer.setRenderTarget(savedRT);
      for (const obj of savedLights) obj.intensity = 0;
      for (const obj of savedCull) obj.frustumCulled = true;
      for (const obj of savedVis) obj.visible = false;
    }
  }

  async ensureScene(idx) {
    idx = Math.max(0, Math.min(CHAPTERS.length - 1, idx));
    if (this.instances.has(idx)) return this.instances.get(idx);
    if (this.loading.has(idx)) return this.loading.get(idx);
    const ch = CHAPTERS[idx];
    const p = (async () => {
      const mod = await import(/* @vite-ignore */ ch.file);
      const Cls = mod.default;
      const inst = new Cls(this._makeCtx(ch));
      if (inst.init) await inst.init();
      if (inst.root && !inst.root.parentElement) this.overlayEl.appendChild(inst.root);
      inst.resize?.(this.width, this.height);
      inst.setLang?.(this.lang);
      if (inst.root) inst.root.style.display = 'none';
      this.prewarmScene(inst);
      this.instances.set(idx, inst);
      this._pruneScenes(idx);
      return inst;
    })();
    this.loading.set(idx, p);
    try {
      return await p;
    } catch (e) {
      const msg = `scene init ${ch.id}: ${e?.stack || e?.message || e}`;
      this.errors.push(msg);
      console.error(msg);
      throw e;
    } finally {
      this.loading.delete(idx);
    }
  }

  _pruneScenes(keepIdx) {
    // Only 6 chapters total: keep all warmed scenes resident to eliminate rebuild/recompile stalls on seek/switch.
    if (this.instances.size <= CHAPTERS.length) return;
    for (const [k, inst] of [...this.instances.entries()]) {
      if (Math.abs(k - keepIdx) > 3 && k !== this.activeIdx && k !== keepIdx) {
        try { inst.dispose?.(); } catch (_) {}
        this.instances.delete(k);
      }
    }
  }

  _activateInstance(idx, inst) {
    for (const [k, other] of this.instances.entries()) {
      if (other?.root) other.root.style.display = k === idx ? 'block' : 'none';
    }
    if (inst.root) inst.root.style.display = 'block';
    this.activeIdx = idx;
    this.activeScene = inst;
    if (CHAPTERS[idx]?.id !== 'ocean') this.audio.setUnderwater(0);
    inst.resize?.(this.width, this.height);
    inst.setLang?.(this.lang);
    this._resetPuzzleState();
  }

  _resetPuzzleState() {
    this.puzzle.active = false;
    this.puzzle.solved = false;
    this.puzzle.idleSec = 0;
    this.puzzle.hint = 0;
    this.puzzle.lastActionPerf = performance.now();
    this.prevSceneT = 0;
  }

  _stateForScene(ch, localT) {
    const chInfo = CHAPTERS[this.activeIdx] || ch;
    const hasPuzzle = chInfo.puzzleStart !== null && chInfo.puzzleStart !== undefined;
    const isInteractive = this.mode === 'interactive';
    const inWindow = isInteractive && hasPuzzle && localT >= chInfo.puzzleStart;
    if (inWindow && !this.puzzle.solved) {
      this.puzzle.active = true;
      const now = performance.now();
      this.puzzle.idleSec = Math.max(0, (now - this.puzzle.lastActionPerf) / 1000);
      this.puzzle.hint = Math.max(0, Math.min(1, (this.puzzle.idleSec - 6) / 2));
    } else if (!inWindow) {
      this.puzzle.active = false;
      this.puzzle.hint = 0;
    }
    return {
      mode: this.mode,
      currency: this.currency,
      voiceMode: this.voiceMode,
      globalT: this.T,
      pointer: this.pointer,
      puzzle: {
        active: isInteractive && this.puzzle.active,
        solved: this.puzzle.solved || (!isInteractive && chInfo.solveAt !== null && localT >= chInfo.solveAt),
        idleSec: this.puzzle.idleSec,
        hint: isInteractive ? this.puzzle.hint : 0,
      },
    };
  }

  _activeSubtitle(T) {
    for (const s of this.subtitles) {
      if (T >= s.start && T < s.end) {
        const pair = s.generic || { zh: s.zh, en: s.en };
        const zh = pair.zh ?? s.zh;
        const en = pair.en ?? s.en;
        if (!zh && !en) return null;
        return { ...s, zh, en };
      }
    }
    return null;
  }

  _hudState() {
    const ch = CHAPTERS[this.activeIdx] || CHAPTERS[0];
    return {
      lang: this.lang,
      mode: this.mode,
      clean: this.clean,
      playing: this.playing && this.phase === 'normal',
      chapter: ch,
      unlocked: this.audio.unlocked,
      voiceEnabled: this.audio.voiceEnabled,
      bgmEnabled: this.audio.bgmEnabled,
      voicePlaying: this.audio.voicePlaying,
      currency: this.currency,
      voiceMode: this.voiceMode,
    };
  }

  _setHudIdle(idle) {
    const next = !!idle;
    if (next === this._hudIdle) return;
    this._hudIdle = next;
    this._globalHudEl?.classList.toggle('hud-idle', next);
  }

  _wakeHud() {
    this._lastMouseMoveAt = performance.now();
    this._setHudIdle(false);
  }

  _updateHUD(subOverride) {
    const sub = subOverride !== undefined ? subOverride : this._activeSubtitle(this.T);
    this.hud.update(this.T, sub, this._hudState());
  }

  _loop(now) {
    requestAnimationFrame((t) => this._loop(t));
    const realDt = Math.min(0.1, Math.max(0.0005, (now - this._lastFrameTime) / 1000));
    this._lastFrameTime = now;

    this._fpsFrames++;
    if (now - this._fpsLast > 1000) {
      this.fps = (this._fpsFrames * 1000) / (now - this._fpsLast);
      this._fpsFrames = 0;
      this._fpsLast = now;
    }

    if (this._qaSeek) return; // deterministic QA renders on demand

    const shouldIdle = this.playing && !this.ended && !this.clean && (now - this._lastMouseMoveAt > 2000);
    this._setHudIdle(shouldIdle);

    if (this.playing) {
      if (this.phase === 'lock') {
        this.phaseTimer += realDt;
        this.T = Math.min(DURATION, this.T + realDt);
        const ch = CHAPTERS[this.activeIdx];
        this.localT = chapterLocalT(ch, this.T);
        this.audio.tick(this.T, realDt);
        const st = this._stateForScene(ch, this.localT);
        this.transition.hide();
        this._safeSceneFrame(this.activeScene, this.localT, realDt, st);
        this._updateHUD();
        if (this.phaseTimer >= LOCK_DUR) this._startWarp(ch.index, Math.min(CHAPTERS.length - 1, ch.index + 1), 'interactive');
      } else if (this.phase === 'warp') {
        this.phaseTimer += realDt;
        const u = Math.min(1, this.phaseTimer / TRANSITION_DUR);
        if (u >= 0.5 && !this.warpSwapped) {
          this.warpSwapped = true;
          this.T = CHAPTERS[this.warpTo].start;
          this._prepareSwitchAtFlash(this.warpTo);
        }
        if (this.instances.has(this.warpTo) && !this._warpInstActivated) {
          // Incoming scene is already cached and prewarmed; wait until midpoint u>=0.5 to activate.
        } else if (!this.instances.has(this.warpTo) && !this.loading.has(this.warpTo)) {
          this.ensureScene(this.warpTo).catch(() => {});
        }
        const wFromCh = CHAPTERS[this.warpFrom], wToCh = CHAPTERS[this.warpTo];
        // V3: hold the incoming chapter on its local-0 anchor beneath the overlay. The Match Cut itself carries
        // all motion; when the overlay reaches u=1 the film continues from local 0 with zero time/pose snap.
        this.T = u >= 0.5 ? wToCh.start : Math.min(wFromCh.end - 0.01, wFromCh.end - TRANSITION_DUR + u * 2.0 * 1.2);
        // V3 match cuts fade from/to transparent at their ends. Swap the live scene root at the midpoint
        // (same moment cinema mode does) so the incoming DOM overlays are already waiting beneath the overlay.
        if (u >= 0.5) {
          const tgt = this.instances.get(this.warpTo);
          if (tgt && this.activeIdx !== this.warpTo) {
            this._warpInstActivated = true;
            this._activateInstance(this.warpTo, tgt);
          }
        }
        if (this.activeScene) {
          const activeChNow = CHAPTERS[this.activeIdx];
          this.localT = Math.max(0, Math.min(activeChNow.duration, this.T - activeChNow.start));
          const stW = this._stateForScene(activeChNow, this.localT);
          this._safeSceneFrame(this.activeScene, this.localT, realDt, stW);
        }
        this.transition.render(now / 1000, realDt, u, wFromCh.accent, wToCh.accent, wFromCh.matchCut ?? 0);
        this._updateHUD();
        if (u >= 1) {
          this.transition.hide();
          this.phase = 'normal';
          this.T = CHAPTERS[this.warpTo].start;
          this.audio.resetTimelineSfxFrom(this.T);
          const target = this.instances.get(this.warpTo);
          if (target) this._activateInstance(this.warpTo, target);
          else this._asyncActivate(this.warpTo);
        }
      } else {
        // normal forward playback
        const prevT = this.T;
        this.T += realDt;
        if (this.mode === 'interactive') {
          const ch0 = CHAPTERS[this.activeIdx];
          const local0 = this.T - ch0.start;
          if (ch0.puzzleStart !== null && local0 > ch0.puzzleStart + 6.0 && !this.puzzle.solved) {
            this.T = prevT + realDt * 0.14; // gentle dream-time slow-mo while solving — zero jumps
          }
        }

        if (this.T >= DURATION) {
          this.T = DURATION;
          this.playing = false;
          this.ended = true;
        }

        const ch = chapterAt(Math.min(this.T, DURATION - 0.0001));
        const nextCh = CHAPTERS[ch.index + 1];
        const inCinemaWarp = this.mode === 'cinema' && nextCh && this.T >= ch.end - TRANSITION_DUR;

        if (ch.index !== this.activeIdx && !inCinemaWarp) {
          const inst = this.instances.get(ch.index);
          if (inst) {
            this._activateInstance(ch.index, inst);
          } else {
            this._asyncActivate(ch.index);
          }
        }

        if (inCinemaWarp && !this._warpSwapDone) {
          this.ensureScene(nextCh.index).catch(() => {});
          this.audio.playSfx('warp', 0.85);
          this._warpSwapDone = true;
          this._cinemaWarpKey = ch.index;
        }
        if (!nextCh || this.T < ch.end - TRANSITION_DUR) {
          if (this._cinemaWarpKey !== undefined && this.T < CHAPTERS[this._cinemaWarpKey].end - TRANSITION_DUR) {
            this._warpSwapDone = false;
          }
        }

        if (inCinemaWarp) {
          const u = (this.T - (ch.end - TRANSITION_DUR)) / TRANSITION_DUR;
          if (u >= 0.5 && this.activeIdx !== nextCh.index && this.instances.has(nextCh.index)) {
            this._activateInstance(nextCh.index, this.instances.get(nextCh.index));
          }
          const sceneChNow = CHAPTERS[this.activeIdx] || ch;
          const revealLocal = u >= 0.5 ? 0 : Math.max(0, Math.min(sceneChNow.duration, ch.duration - TRANSITION_DUR + (u * 2.0) * TRANSITION_DUR));
          this.localT = revealLocal;
          if (this.activeScene) {
            const stC = this._stateForScene(sceneChNow, this.localT);
            this._safeSceneFrame(this.activeScene, this.localT, realDt, stC);
          }
          this.transition.render(now / 1000, realDt, u, ch.accent, nextCh.accent, ch.matchCut ?? 0);
          this.audio.tick(this.T, realDt);
          // Keep subtitles continuous through warp, HUD chapter reflects incoming after midpoint.
          if (u >= 0.5) {
            this._updateHUDWithChapter(nextCh);
          } else {
            this._updateHUDWithChapter(ch);
          }
        } else {
          this.transition.hide();
          const activeCh = CHAPTERS[this.activeIdx];
          this.localT = chapterLocalT(activeCh, this.T);
          this.audio.tick(this.T, realDt);
          // Cinema auto-solve cue trigger for non-t based hooks (scene also handles t-based curve)
          if (
            this.mode === 'cinema' &&
            activeCh.solveAt !== null &&
            this.localT >= activeCh.solveAt &&
            !this._cinemaSolveFired.has(activeCh.index) &&
            realDt > 0
          ) {
            this._cinemaSolveFired.add(activeCh.index);
            this._qaSeek = true;
            try { this.activeScene?.triggerSolve?.(true); } catch (_) {}
            this._qaSeek = false;
          }
          if (this.activeScene) {
            const st = this._stateForScene(activeCh, this.localT);
            this._safeSceneFrame(this.activeScene, this.localT, realDt, st);
          }
          this._updateHUD();
        }

        // Preload next chapter ahead of time
        const aheadIdx = Math.min(CHAPTERS.length - 1, chapterAt(this.T).index + 1);
        if (!this.instances.has(aheadIdx) && this.T - chapterAt(this.T).start > 2.0) {
          this.ensureScene(aheadIdx).catch(() => {});
        }
      }
    } else {
      // Paused or ended: keep rendering current frame so hover/DOM interaction stays alive.
      // When ended at finale, advance a continuous ambient clock so borders, rays, stars & light motes keep flowing!
      if (this.ended && !this.playing) {
        this._endedElapsed = (this._endedElapsed || 0) + realDt;
      }
      if (this.phase === 'warp') {
        // freeze warp visual
        const u = Math.min(1, this.phaseTimer / TRANSITION_DUR);
        this.transition.render(now / 1000, 0, u, CHAPTERS[this.warpFrom].accent, CHAPTERS[this.warpTo].accent, CHAPTERS[this.warpFrom].matchCut ?? 0);
      } else if (this.activeScene && !this.activeRootHidden) {
        this.transition.hide();
        const ch = CHAPTERS[this.activeIdx];
        const st = this._stateForScene(ch, this.localT);
        st.ambientT = this.localT + (this.ended ? (this._endedElapsed || 0) : 0);
        this._safeSceneFrame(this.activeScene, this.localT, this.ended ? realDt : 0, st);
      }
      this._updateHUD();
      this.audio.tick(this.T, 0);
    }
  }

  _updateHUDWithChapter(ch) {
    const sub = this._activeSubtitle(this.T);
    const st = this._hudState();
    st.chapter = ch;
    st.playing = true;
    this.hud.update(this.T, sub, st);
  }

  _safeSceneFrame(scene, t, dt, st) {
    if (!scene) return;
    try {
      this.renderer.toneMappingExposure = 0.82;
      scene.update?.(t, dt, st);
      scene.render?.(t, dt, st);
    } catch (e) {
      const key = 'scene_err_' + this.activeIdx;
      if (!this[key]) {
        this[key] = true;
        this.errors.push(`scene ${this.activeIdx} frame error: ${e?.stack || e}`);
        console.error('Scene frame error', e);
      }
    }
  }

  _asyncActivate(idx) {
    if (this._switchPending === idx) return;
    this._switchPending = idx;
    this.ensureScene(idx)
      .then((inst) => {
        if (this.phase !== 'warp' && chapterAt(this.T).index === idx) {
          this._activateInstance(idx, inst);
        }
      })
      .catch(() => {})
      .finally(() => { if (this._switchPending === idx) this._switchPending = null; });
  }

  _prepareSwitchAtFlash(idx) {
    this.ensureScene(idx).then((inst) => {
      if (this.phase === 'warp' && this.warpSwapped && !this._flashSwappedInstance) {
        this._flashSwappedInstance = true;
        // Keep tunnel rendering until end; just swap DOM overlays readiness
        inst.setLang?.(this.lang);
      }
    }).catch(() => {});
  }

  _startWarp(fromIdx, toIdx, origin = 'interactive') {
    if (fromIdx === toIdx) return;
    this.phase = 'warp';
    this.phaseTimer = 0;
    this.warpFrom = fromIdx;
    this.warpTo = toIdx;
    this.warpSwapped = false;
    this._warpInstActivated = false;
    this._flashSwappedInstance = false;
    this.puzzle.active = false;
    this.puzzle.solved = true;
    this.ensureScene(toIdx).catch(() => {});
    this.audio.playSfx('warp', 0.95);
  }

  handlePuzzleSolved(chIdx) {
    if (this._qaSeek) return;
    if (chIdx !== this.activeIdx) return;
    if (this.mode !== 'interactive' || this.phase !== 'normal') return;
    if (this.puzzle.solved) return;
    this.puzzle.solved = true;
    this.phase = 'lock';
    this.phaseTimer = 0;
  }

  // ---------- Public control API ----------
  setLang(lang) {
    this.lang = lang === 'en' ? 'en' : 'zh';
    this.audio.setLang(this.lang);
    for (const inst of this.instances.values()) {
      try { inst.setLang?.(this.lang); } catch (e) { this.errors.push('setLang: ' + e.message); }
    }
    this._updateHUD();
  }

  setMode(mode) {
    this.mode = mode === 'interactive' ? 'interactive' : 'cinema';
    this.phase = 'normal';
    this.phaseTimer = 0;
    this.puzzle.solved = false;
    this.puzzle.active = false;
    this.puzzle.lastActionPerf = performance.now();
    if (this.playing === false && !this._qaSeek) {
      this.playing = true;
      this.ended = false;
      this.audio.setPaused(false);
    }
    this._updateHUD();
  }

  setVoice(on) {
    this.audio.setVoice(on);
    this._updateHUD();
  }

  setBgm(on) {
    this.audio.setBgm(on);
    this._updateHUD();
  }

  setCurrency(c) {
    this.currency = String(c).toUpperCase() === 'USD' ? 'USD' : 'CNY';
    try { localStorage.setItem('ty_currency', this.currency); } catch (_) {}
    this._updateHUD();
  }

  toggleCurrency() {
    this.setCurrency(this.currency === 'CNY' ? 'USD' : 'CNY');
  }

  setVoiceMode(_m) {
    this.voiceMode = 'generic';
    this.audio.setVoiceMode('generic');
    this._updateHUD();
  }

  setClean(on) {
    this.clean = !!on;
    this._globalHudEl?.classList.toggle('is-clean', this.clean);
    if (this.clean) this._setHudIdle(false);
    else this._wakeHud();
    this._updateHUD();
  }

  toggleClean() {
    this.setClean(!this.clean);
  }

  setRatio(r) {
    this.ratio = r === '9:16' ? '9:16' : '16:9';
    this.portrait = this.ratio === '9:16';
    this._updateStageScale();
  }

  toggleVoice() {
    this.setVoice(!this.audio.voiceEnabled);
  }

  toggleBgm() {
    this.setBgm(!this.audio.bgmEnabled);
  }

  async unlockAudio() {
    await this.audio.unlock();
    this._updateHUD();
    return this.audio.unlocked;
  }

  play() {
    if (this.ended || this.T >= DURATION - 0.01) this.replay();
    this.playing = true;
    this._wakeHud();
    this.audio.setScrubbing(false);
    this.audio.setPaused(false);
    this.audio.resetTimelineSfxFrom(this.T);
    this._updateHUD();
  }

  pause() {
    this.playing = false;
    this._wakeHud();
    this.audio.setPaused(true);
    this._updateHUD();
  }

  togglePlay() {
    if (this.playing) this.pause();
    else this.play();
  }

  replay() {
    this.ended = false;
    this._endedElapsed = 0;
    this.phase = 'normal';
    this.phaseTimer = 0;
    this.T = 0;
    this.localT = 0;
    this._cinemaSolveFired.clear();
    this._warpSwapDone = false;
    this.audio.firedSfx?.clear?.();
    this.audio.lastPrevT = 0;
    const inst = this.instances.get(0);
    if (inst) this._activateInstance(0, inst);
    else this._asyncActivate(0);
    this.playing = true;
    this.audio.setScrubbing(false);
    this.audio.setPaused(false);
    this.audio.resetTimelineSfxFrom(0);
    this._updateHUD();
  }

  seek(T) {
    this.T = Math.max(0, Math.min(DURATION, T));
    this.ended = this.T >= DURATION;
    if (!this.ended) this._endedElapsed = 0;
    this.phase = 'normal';
    this._cinemaSolveFired.clear();
    const ch = chapterAt(Math.min(this.T, DURATION - 0.0001));
    if (ch.index !== this.activeIdx) {
      const inst = this.instances.get(ch.index);
      if (inst) {
        this._activateInstance(ch.index, inst);
        this.localT = chapterLocalT(ch, this.T);
      } else {
        this._asyncActivate(ch.index);
      }
    }
    this.puzzle.solved = false;
    this.puzzle.active = false;
    this.puzzle.lastActionPerf = performance.now();
    this.audio.setPaused(!this.playing);
    this.audio.resetTimelineSfxFrom(this.T);
    this._updateHUD();
  }

  seekToChapter(idx) {
    const ch = CHAPTERS[Math.max(0, Math.min(CHAPTERS.length - 1, idx))];
    this.seek(ch.start + 0.02);
  }

  nextChapter() {
    const next = Math.min(CHAPTERS.length - 1, this.activeIdx + 1);
    this.seek(CHAPTERS[next].start + 0.02);
  }

  prevChapter() {
    const cur = CHAPTERS[this.activeIdx];
    const prev = this.T - cur.start > 4 ? cur.index : Math.max(0, cur.index - 1);
    this.seek(CHAPTERS[prev].start + 0.02);
  }

  solvePuzzle() {
    if (this.activeScene?.triggerSolve) {
      this.activeScene.triggerSolve(true);
    }
    if (this.mode === 'interactive' && !this.puzzle.solved) {
      this.handlePuzzleSolved(this.activeIdx);
    }
  }

  _bindInput() {
    const toLogical = (e) => {
      const r = this.stageEl.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * 1920;
      const y = ((e.clientY - r.top) / r.height) * 1080;
      return { x, y, nx: (x / 1920) * 2 - 1, ny: -(y / 1080) * 2 + 1 };
    };

    this.stageEl.addEventListener('pointerdown', (e) => {
      this._wakeHud();
      const p = toLogical(e);
      this.pointer = { ...this.pointer, ...p, down: true };
      this.puzzle.lastActionPerf = performance.now();
      if (!e.target.closest('.hud-interactive') && this.activeScene?.onPointerDown) {
        this.activeScene.onPointerDown(p.x, p.y, p.nx, p.ny);
      }
    });

    window.addEventListener('pointermove', (e) => {
      this._wakeHud();
      const p = toLogical(e);
      const moved = Math.hypot(p.x - this.pointer.x, p.y - this.pointer.y);
      this.pointer = { ...this.pointer, ...p };
      if (moved > 6) this.puzzle.lastActionPerf = performance.now();
      if (this.activeScene?.onPointerMove && !e.target.closest?.('.top-hud')) {
        this.activeScene.onPointerMove(p.x, p.y, p.nx, p.ny);
      }
    });

    window.addEventListener('pointerup', (e) => {
      this.pointer.down = false;
      if (this.activeScene?.onPointerUp) {
        const p = toLogical(e);
        this.activeScene.onPointerUp(p.x, p.y, p.nx, p.ny);
      }
    });

    // Global one-time gesture unlock: any click / touch / key on the page unlocks sound,
    // except deliberate clicks on the Voice / BGM / sound buttons (handled by their own toggles).
    const isAudioControl = (target) => !!(target && target.closest && target.closest('#btn-voice, #btn-bgm, #btn-unlock'));
    const onUnlockGesture = (e) => {
      if (this.audio.unlocked) return;
      if (e && e.type !== 'keydown' && isAudioControl(e.target)) return;
      this.audio.unlock();
    };
    this._unlockGestureHandlers = [
      ['pointerdown', onUnlockGesture, { capture: true, passive: true }],
      ['touchstart', onUnlockGesture, { capture: true, passive: true }],
      ['keydown', onUnlockGesture, { capture: true }],
    ];
    for (const [type, fn, opt] of this._unlockGestureHandlers) {
      window.addEventListener(type, fn, opt);
    }
    window.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      this._wakeHud();
      this.puzzle.lastActionPerf = performance.now();
      const key = e.key;
      if (this.activeScene?.onKeyDown && this.activeScene.onKeyDown(key) === true) {
        e.preventDefault();
        return;
      }
      if (key === ' ') {
        if (e.target?.tagName === 'BUTTON') return;
        e.preventDefault();
        this.togglePlay();
      } else if (key === 'v' || key === 'V') {
        this.toggleVoice();
      } else if (key === 'b' || key === 'B') {
        this.toggleBgm();
      } else if (key === 'h' || key === 'H') {
        this.toggleClean();
      } else if (key === 'l' || key === 'L') {
        this.setLang(this.lang === 'zh' ? 'en' : 'zh');
      } else if (key === 'c' || key === 'C') {
        this.toggleCurrency();
      } else if (key === 'n' || key === 'N') {
        this.nextChapter();
      } else if (key === 'Enter' && this.puzzle.active && this.mode === 'interactive') {
        this.solvePuzzle();
      } else if ((key === 'ArrowRight' || key === 'ArrowLeft') && !(this.puzzle.active && this.mode === 'interactive')) {
        this.seek(this.T + (key === 'ArrowRight' ? 5 : -5));
      }
    });
  }

  // Deterministic seek/render for QA screenshots.
  async setTime(T, opts = {}) {
    this._dismissPreload(true);
    this._qaSeek = true;
    try {
      this.playing = opts.play === true;
      this.phase = 'normal';
      this.T = Math.max(0, Math.min(DURATION, T));
      if (opts.lang) {
        this.lang = opts.lang === 'en' ? 'en' : 'zh';
        this.audio.lang = this.lang;
      }
      if (opts.mode) this.mode = opts.mode === 'interactive' ? 'interactive' : 'cinema';
      if (opts.currency) this.currency = opts.currency === 'USD' ? 'USD' : 'CNY';
      if (opts.voiceMode !== undefined) { this.voiceMode = 'generic'; this.audio.voiceMode = 'generic'; }
      if (opts.clean !== undefined) {
        this.clean = !!opts.clean;
        this._globalHudEl?.classList.toggle('is-clean', this.clean);
      }
      // Deterministic QA seeks never enter auto-idle fade.
      this._setHudIdle(false);
      if (opts.ratio !== undefined) this.setRatio(opts.ratio);
      this.audio.setScrubbing(true);
      if (opts.voice !== undefined) this.audio.voiceEnabled = !!opts.voice;
      if (opts.bgm !== undefined) this.audio.bgmEnabled = !!opts.bgm;

      const clampedT = Math.min(this.T, DURATION - 0.0001);
      const ch = chapterAt(clampedT);
      const localT = chapterLocalT(ch, this.T);

      // Ensure scene module/instance ready for this chapter
      const inst = await this.ensureScene(ch.index);
      // Make only active chapter root visible
      for (const [k, other] of this.instances.entries()) {
        if (other?.root) other.root.style.display = k === ch.index ? 'block' : 'none';
      }
      if (inst.root) inst.root.style.display = 'block';
      this.activeIdx = ch.index;
      this.activeScene = inst;
      this.localT = localT;
      this.activeRootHidden = !!inst.root && inst.root.style.display === 'none';
      inst.setLang?.(this.lang);

      const hasPuzzle = ch.puzzleStart !== null && ch.puzzleStart !== undefined;
      const isInteractive = this.mode === 'interactive';
      const pActive = hasPuzzle && (opts.puzzleActive !== undefined ? !!opts.puzzleActive : (isInteractive && localT >= ch.puzzleStart));
      const pSolved = !!opts.puzzleSolved;
      if (ch.id !== 'ocean') this.audio.setUnderwater(0);
      this.puzzle = {
        active: pActive && !pSolved,
        solved: pSolved,
        idleSec: opts.idleSec ?? (opts.hint ? 8 : 0),
        lastActionPerf: performance.now(),
        hint: isInteractive ? (opts.hint || 0) : 0,
      };

      const showTransition = !opts.forceScene && ch.index < CHAPTERS.length - 1 && this.T >= ch.end - TRANSITION_DUR;
      if (showTransition) {
        if (inst.root) inst.root.style.display = 'none';
        this.activeRootHidden = true;
        const nextCh = CHAPTERS[ch.index + 1];
        const u = (this.T - (ch.end - TRANSITION_DUR)) / TRANSITION_DUR;
        // Render underlying outgoing/incoming scene at localT so crossfade works in still captures
        const showCh = u >= 0.5 ? nextCh : ch;
        if (showCh !== ch && (!this.instances.has(showCh.index))) { try { await this.ensureScene(showCh.index); } catch (_) {} }
        for (const [k, other] of this.instances.entries()) {
          if (other?.root) other.root.style.display = k === showCh.index ? 'block' : 'none';
        }
        const instShow = this.instances.get(showCh.index);
        if (instShow) {
          instShow.resize?.(this.width, this.height);
          instShow.setLang?.(this.lang);
          const lt = u >= 0.5 ? 0 : (this.T - ch.start);
          this.renderer.toneMappingExposure = 0.82;
          const stU = { mode: this.mode, currency: this.currency, voiceMode: this.voiceMode, globalT: this.T, pointer: this.pointer, puzzle: { active: false, solved: false, idleSec: 0, hint: 0 } };
          try { instShow.update?.(lt, 0, stU); instShow.render?.(lt, 0, stU); } catch (_) {}
        }
        this.activeRootHidden = true;
        this.transition.render(this.T, 0, u, ch.accent, nextCh.accent, ch.matchCut ?? 0);
        const hudCh = u >= 0.5 ? nextCh : ch;
        const st = this._hudState();
        st.chapter = hudCh;
        st.playing = false;
        this.hud.update(this.T, opts.subtitleOff ? null : this._activeSubtitle(this.T), st);
      } else {
        this.transition.hide();
        this.activeRootHidden = false;
        const st = {
          mode: this.mode,
          currency: this.currency,
          voiceMode: this.voiceMode,
          globalT: this.T,
          pointer: this.pointer,
          puzzle: {
            active: this.puzzle.active,
            solved: pSolved,
            idleSec: this.puzzle.idleSec,
            hint: opts.hint || 0,
          },
        };
        inst.resize?.(this.width, this.height);
        inst.update?.(localT, 0, st);
        inst.render?.(localT, 0, st);
        const hudSt = this._hudState();
        hudSt.playing = false;
        this.hud.update(this.T, opts.subtitleOff === true ? null : this._activeSubtitle(this.T), hudSt);
      }
      this.renderer.getContext().finish?.();
      return this.getState();
    } finally {
      this._qaSeek = false;
      this.audio.setScrubbing(!this.playing);
    }
  }

  async exportPoster(kind, lang, opts = {}) {
    const mod = await import('../scenes/agi.js');
    return mod.renderPosterDataURL(kind, this.data, lang || this.lang, { currency: this.currency, billing: this.billing, ...opts });
  }

  getState() {
    return {
      T: this.T,
      localT: this.T - (CHAPTERS[this.activeIdx]?.start || 0),
      chapterId: CHAPTERS[this.activeIdx]?.id,
      chapterIndex: this.activeIdx,
      playing: this.playing,
      mode: this.mode,
      clean: this.clean,
      lang: this.lang,
      currency: this.currency,
      voiceMode: this.voiceMode,
      ratio: this.ratio,
      voiceEnabled: this.audio.voiceEnabled,
      bgmEnabled: this.audio.bgmEnabled,
      unlocked: this.audio.unlocked,
      puzzle: { ...this.puzzle },
      fps: Math.round(this.fps * 10) / 10,
      errors: this.errors.slice(),
    };
  }
}

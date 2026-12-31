// WebAudio engine with independent Voice & BGM switches.
// - Voice OFF keeps subtitles (subtitles are rendered by HUD directly from cue times).
// - BGM OFF mutes BGM and SFX, while Voice keeps playing.
// - Autoplay policy: AudioContext starts suspended; UI shows a prominent Enable Sound button.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.unlocked = false;
    this.voiceEnabled = true;
    this.bgmEnabled = true;
    this.paused = false;
    this.scrubbing = false;
    this.lang = 'zh';
    this.voiceMode = 'generic';
    this.manifest = null;
    this.bgmBuffer = null;
    this.bgmSource = null;
    this.bgmOffset = 0;
    this.bgmStartCtx = 0;
    this.sfxBuffers = {};
    this.voiceBuffers = { en: {}, zh: {} };
    this._voiceLoading = new Set();
    this._voiceLoaded = new Set();
    this._cueLoading = new Set();
    this._lastTargetBgm = null;
    this._lastOdoTickAt = 0;
    this._noiseBuf = null;
    this.voiceSource = null;
    this.voiceGainEnv = null;
    this.currentVoice = null; // { id, lang, startOffset, startedAt }
    this.lastT = 0;
    this.firedSfx = new Set();
    this.voicePlaying = false;
    this.bgmLoading = false;
    this.bgmReadyPromise = null;
    this.onStateChange = null;
  }

  _ensureCtx() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC({ latencyHint: 'interactive' });
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.95;
    this.masterGain.connect(this.ctx.destination);

    // Underwater acoustic bus: lowpass + gentle hydrophone resonance when camera is submerged.
    this.worldFilter = this.ctx.createBiquadFilter();
    this.worldFilter.type = 'lowpass';
    this.worldFilter.frequency.value = 18000;
    this.worldFilter.Q.value = 0.7;
    this.worldFilter.connect(this.masterGain);

    this.voiceFilter = this.ctx.createBiquadFilter();
    this.voiceFilter.type = 'lowpass';
    this.voiceFilter.frequency.value = 18000;
    this.voiceFilter.Q.value = 0.5;
    this.voiceFilter.connect(this.masterGain);

    this.bgmGain = this.ctx.createGain();
    this.bgmGain.gain.value = 0;
    this.bgmGain.connect(this.worldFilter);

    this.voiceGain = this.ctx.createGain();
    this.voiceGain.gain.value = 1.0;
    this.voiceGain.connect(this.voiceFilter);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.bgmEnabled ? 0.85 : 0;
    this.sfxGain.connect(this.worldFilter);

    this.underwaterGain = this.ctx.createGain();
    this.underwaterGain.gain.value = 0;
    this.underwaterGain.connect(this.masterGain);
    this._underwaterFactor = 0;
    this._underwaterAmbStarted = false;
  }

  async init() {
    try {
      const res = await fetch('./assets/audio/manifest.json');
      if (!res.ok) throw new Error('manifest ' + res.status);
      this.manifest = await res.json();
    } catch (e) {
      console.warn('Audio manifest unavailable, continuing muted visuals.', e?.message || e);
      return;
    }
    // Kick off priority voice track IN PARALLEL with BGM (never block narration behind 22 SFX MP3s!).
    const tk = this._trackKey();
    const firstCueP = this.voiceEnabled ? this._preloadPriorityCue(tk) : Promise.resolve();
    this.bgmReadyPromise = Promise.all([this._loadBgmAndSfx(), firstCueP]).then(() => {
      // Attempt automatic AudioContext resume on load so sound plays immediately whenever the browser allows autoplay!
      this.ctx?.resume?.().then(() => {
        if (this.ctx?.state === 'running') this.unlocked = true;
        this._startBgmAt(this.lastT);
        this._notify();
      }).catch(() => {
        this._startBgmAt(this.lastT);
        this._notify();
      });
      if (this.voiceEnabled) this._loadVoiceBuffers(this._trackKey());
    });
    this._initOdoSynth();
  }

  async waitForInitialAudio(timeoutMs = 2800) {
    if (!this.bgmReadyPromise) return;
    await Promise.race([
      this.bgmReadyPromise.catch(() => {}),
      new Promise((r) => setTimeout(r, timeoutMs)),
    ]);
  }

  async _decodeUrl(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url} -> ${r.status}`);
    const arr = await r.arrayBuffer();
    return await this.ctx.decodeAudioData(arr);
  }

  async _loadBgmAndSfx() {
    this._ensureCtx();
    if (!this.ctx || !this.manifest) return;
    // Read unified bgm.src first, then legacy primary/fallback, then local default.
    let bgmUrl = this.manifest.bgm?.src || this.manifest.bgm?.fallback || './assets/audio/bgm.mp3';
    if (!this.manifest.bgm?.src && this.manifest.bgm?.primary && this.manifest.bgm.primaryPresent !== false) {
      try {
        const head = await fetch(this.manifest.bgm.primary, { method: 'HEAD' });
        if (head.ok) bgmUrl = this.manifest.bgm.primary;
      } catch (_) {}
    }
    const bgmP = this._decodeUrl(bgmUrl).then((b) => { this.bgmBuffer = b; }).catch((e) => {
      console.warn('BGM decode failed:', e?.message || e);
    });
    const sfxEntries = Object.entries(this.manifest.sfx || {});
    const sfxP = Promise.all(sfxEntries.map(async ([k, info]) => {
      try { this.sfxBuffers[k] = await this._decodeUrl(info.src); } catch (_) {}
    }));
    await Promise.all([bgmP, sfxP]);
  }

  async _ensureCueBuffer(cue, key) {
    if (!cue || !this.ctx || this.voiceBuffers[key] === undefined) return null;
    if (this.voiceBuffers[key][cue.id]) return this.voiceBuffers[key][cue.id];
    const lockKey = `${key}:${cue.id}`;
    if (this._cueLoading.has(lockKey)) return null;
    const info = key === 'zh'
      ? (cue.files?.zh?.src ? cue.files.zh : cue.files?.en)
      : cue.files?.en;
    if (!info?.src) return null;
    this._cueLoading.add(lockKey);
    try {
      const buf = await this._decodeUrl(info.src);
      this.voiceBuffers[key][cue.id] = buf;
      return buf;
    } catch (_) {
      return null;
    } finally {
      this._cueLoading.delete(lockKey);
    }
  }

  async _preloadPriorityCue(key) {
    this._ensureCtx();
    if (!this.ctx || !this.manifest) return;
    const cues = this.manifest.voice?.cues || [];
    if (!cues.length) return;
    const nowT = this.lastT || 0;
    const nextCue = cues.find((c) => c.end >= nowT) || cues[0];
    if (nextCue) await this._ensureCueBuffer(nextCue, key);
  }

  async _loadVoiceBuffers(key) {
    this._ensureCtx();
    if (!this.ctx || !this.manifest || this.voiceBuffers[key] === undefined) return;
    if (this._voiceLoaded.has(key) || this._voiceLoading.has(key)) return;
    this._voiceLoading.add(key);
    try {
      const cues = this.manifest.voice?.cues || [];
      // Prioritize cues at or after the current playhead so narration starts immediately with minimal contention.
      const nowT = this.lastT || 0;
      const upcoming = cues.filter((c) => c.end >= nowT);
      const earlier = cues.filter((c) => c.end < nowT);
      const queue = [...upcoming, ...earlier];
      const workers = 2; // Mild 2-worker parallel decode finishes all 12 short voice cues in < 1s without hitching.
      const run = async () => {
        while (queue.length) {
          const c = queue.shift();
          if (this.voiceBuffers[key][c.id]) continue;
          await this._ensureCueBuffer(c, key);
        }
      };
      await Promise.all(Array.from({ length: workers }, run));
      this._voiceLoaded.add(key);
    } finally {
      this._voiceLoading.delete(key);
    }
  }

  async unlock() {
    if (this.unlocked && this.ctx?.state === 'running') return true;
    if (this._unlockPromise) return this._unlockPromise;
    this._unlockPromise = (async () => {
      this._ensureCtx();
      if (!this.ctx) return false;
      try {
        await this.ctx.resume();
      } catch (_) {}
      this.unlocked = this.ctx.state === 'running';
      if (this.unlocked) {
        this._startBgmAt(this.lastT, true);
        if (this.voiceEnabled) this._loadVoiceBuffers(this._trackKey());
      }
      this._notify();
      return this.unlocked;
    })().finally(() => {
      this._unlockPromise = null;
    });
    return this._unlockPromise;
  }

  _startBgmAt(offsetSec, force = false) {
    if (!this.ctx || !this.bgmBuffer || !this.bgmEnabled || this.paused || this.scrubbing) return;
    if (!force && this.bgmSource) return;
    this._stopBgm(0.03);
    const dur = this.bgmBuffer.duration;
    if (dur <= 0 || offsetSec >= dur - 0.02) return;
    const off = Math.max(0, offsetSec);
    const src = this.ctx.createBufferSource();
    src.buffer = this.bgmBuffer;
    src.loop = false; // Native 94.85s score aligns 1:1 with the film timeline.
    src.connect(this.bgmGain);
    src.onended = () => {
      if (this.bgmSource === src) this.bgmSource = null;
    };
    try { src.start(0, off); } catch (_) { return; }
    this.bgmSource = src;
    this.bgmOffset = off;
    this.bgmStartCtx = this.ctx.currentTime;
    const target = this.bgmEnabled ? 0.62 : 0;
    this.bgmGain.gain.cancelScheduledValues(this.ctx.currentTime);
    this.bgmGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.12);
  }

  _stopBgm(fade = 0.08) {
    if (this.bgmSource) {
      const s = this.bgmSource;
      this.bgmSource = null;
      try { s.stop(this.ctx.currentTime + fade + 0.02); } catch (_) {}
    }
    if (this.bgmGain && this.ctx) {
      this.bgmGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.bgmGain.gain.setTargetAtTime(0, this.ctx.currentTime, fade / 3 + 0.01);
    }
  }

  _stopVoice() {
    if (this.voiceSource) {
      const s = this.voiceSource;
      const g = this.voiceGainEnv;
      this.voiceSource = null;
      if (g && this.ctx) {
        g.gain.cancelScheduledValues(this.ctx.currentTime);
        g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
      }
      setTimeout(() => { try { s.stop(); } catch (_) {} }, 70);
    }
    this.currentVoice = null;
    this.voicePlaying = false;
  }

  _ensureUnderwaterAmbience() {
    if (!this.ctx || !this.underwaterGain || this._underwaterAmbStarted) return;
    this._underwaterAmbStarted = true;
    const len = Math.floor(this.ctx.sampleRate * 3.0);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Warm looping pink/brown ocean rumble noise (deterministic seeded LCG).
    let seed = 987654321;
    let last = 0;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const white = seed / 0x3fffffff - 1;
      last = (last + 0.028 * white) / 1.028;
      // Soft underwater swell modulation across the 3s loop
      const env = 0.82 + 0.18 * Math.sin((i / len) * Math.PI * 2);
      data[i] = Math.max(-1, Math.min(1, last * 3.4 * env));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    lp.Q.value = 1.8;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'peaking';
    bp.frequency.value = 115;
    bp.gain.value = 4.5;
    src.connect(lp);
    lp.connect(bp);
    bp.connect(this.underwaterGain);
    try { src.start(0); } catch (_) {}
  }

  setUnderwater(factor01 = 0) {
    const f = Math.max(0, Math.min(1, Number.isFinite(factor01) ? factor01 : 0));
    if (Math.abs(f - (this._underwaterFactor || 0)) < 0.008) return;
    this._underwaterFactor = f;
    if (!this.ctx || !this.worldFilter || !this.voiceFilter) return;
    const now = this.ctx.currentTime;
    // Exponential perceptual cutoff curve: 18kHz (air) -> 380Hz (deep underwater).
    const worldHz = 18000 * Math.pow(380 / 18000, f);
    const voiceHz = 18000 * Math.pow(1250 / 18000, f);
    this.worldFilter.frequency.setTargetAtTime(worldHz, now, 0.08);
    this.worldFilter.Q.setTargetAtTime(0.7 + 1.9 * f, now, 0.08);
    this.voiceFilter.frequency.setTargetAtTime(voiceHz, now, 0.08);
    this.voiceFilter.Q.setTargetAtTime(0.5 + 0.55 * f, now, 0.08);
    if (f > 0.01 && this.unlocked) this._ensureUnderwaterAmbience();
    if (this.underwaterGain) {
      const ambTarget = this.bgmEnabled && !this.paused && !this.scrubbing ? 0.22 * f : 0;
      this.underwaterGain.gain.setTargetAtTime(ambTarget, now, 0.12);
    }
  }

  setVoice(on) {
    this.voiceEnabled = !!on;
    if (!on) this._stopVoice();
    else this._loadVoiceBuffers(this._trackKey());
    this._notify();
  }

  setBgm(on) {
    this.bgmEnabled = !!on;
    if (!on) {
      this._stopBgm(0.1);
      if (this.sfxGain && this.ctx) this.sfxGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      if (this.underwaterGain && this.ctx) this.underwaterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
    } else {
      this._startBgmAt(this.lastT, true);
      if (this.sfxGain && this.ctx) this.sfxGain.gain.setTargetAtTime(0.85, this.ctx.currentTime, 0.05);
      if (this.underwaterGain && this.ctx && this._underwaterFactor > 0.01) {
        this.underwaterGain.gain.setTargetAtTime(0.22 * this._underwaterFactor, this.ctx.currentTime, 0.08);
      }
    }
    this._notify();
  }

  setPaused(p) {
    this.paused = !!p;
    if (this.paused) {
      this._stopBgm(0.06);
      this._stopVoice();
      if (this.underwaterGain && this.ctx) this.underwaterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
    } else {
      this._startBgmAt(this.lastT, true);
      if (this.underwaterGain && this.ctx && this._underwaterFactor > 0.01 && this.bgmEnabled) {
        this.underwaterGain.gain.setTargetAtTime(0.22 * this._underwaterFactor, this.ctx.currentTime, 0.1);
      }
    }
    this._notify();
  }

  setScrubbing(s) {
    this.scrubbing = !!s;
    if (s) {
      this._stopBgm(0.03);
      this._stopVoice();
      if (this.underwaterGain && this.ctx) this.underwaterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    }
    this._notify();
  }

  setLang(lang) {
    this.lang = lang;
    this._stopVoice();
    if (this.voiceEnabled) this._loadVoiceBuffers(this._trackKey());
  }

  setVoiceMode(_mode) {
    // Locked to generic track; retained as a compatibility no-op.
    this.voiceMode = 'generic';
  }

  _hasZhFiles() {
    const cues = this.manifest?.voice?.cues || [];
    return cues.some((c) => Boolean(c.files?.zh?.src));
  }

  _trackKey() {
    return (this.lang === 'zh' && this._hasZhFiles()) ? 'zh' : 'en';
  }

  _initOdoSynth() {
    if (!this.ctx || this._noiseBuf) return;
    const len = Math.floor(this.ctx.sampleRate * 0.05);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Deterministic LCG noise burst buffer (seeded, no random calls)
    let seed = 123456789;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      data[i] = (seed / 0x3fffffff - 1) * Math.exp(-i / (len * 0.28));
    }
    this._noiseBuf = buf;
  }

  // High-rate mechanical wheel tick (rate-limited by roll speed)
  playOdoTick(speed01 = 0.5, intensity01 = 1) {
    if (!this.ctx || !this.unlocked || !this.bgmEnabled || this.scrubbing || this.paused) return;
    this._initOdoSynth();
    const now = this.ctx.currentTime;
    const s = Math.max(0, Math.min(1, speed01));
    const interval = 0.052 - 0.033 * s; // 19ms..52ms between clicks
    if (now - this._lastOdoTickAt < interval) return;
    this._lastOdoTickAt = now;
    if (!this._noiseBuf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2100 + 1100 * s;
    bp.Q.value = 3.2;
    const g = this.ctx.createGain();
    const peak = (0.09 + 0.11 * s) * Math.max(0.25, Math.min(1, intensity01));
    g.gain.setValueAtTime(peak, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.018);
    src.connect(bp); bp.connect(g); g.connect(this.sfxGain);
    try { src.start(now, 0, 0.03); } catch (_) {}
  }

  // Final satisfying mechanical clack as the counter settles
  playOdoLock() {
    if (!this.ctx || !this.unlocked || !this.bgmEnabled || this.scrubbing || this.paused) return;
    if (this.sfxBuffers['odo_lock']) { this.playSfx('odo_lock', 0.8); return; }
    this._initOdoSynth();
    const now = this.ctx.currentTime;
    if (this._noiseBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 1650; bp.Q.value = 5;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.34, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      src.connect(bp); bp.connect(g); g.connect(this.sfxGain);
      try { src.start(now, 0, 0.06); } catch (_) {}
    }
    for (const [freq, delay] of [[1320, 0], [2780, 0.012]]) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.linearRampToValueAtTime(0.12, now + delay + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0008, now + delay + 0.07);
      o.connect(g); g.connect(this.sfxGain);
      try { o.start(now + delay); o.stop(now + delay + 0.09); } catch (_) {}
    }
  }

  _findCue(T) {
    const cues = this.manifest?.voice?.cues || [];
    const tk = this._trackKey();
    for (const c of cues) {
      const dur = c.files?.[tk]?.duration ?? c.files?.en?.duration ?? (c.end - c.start);
      const end = Math.min(c.end, c.start + dur + 0.08);
      if (T >= c.start && T < end) return c;
    }
    return null;
  }

  tick(T, dt = 0.016) {
    this.lastT = T;
    if (!this.ctx || !this.manifest || !this.unlocked || this.scrubbing) return;
    if (this.ctx.state !== 'running') return;

    // Handle pause
    if (this.paused) {
      if (this.bgmSource) this._stopBgm(0.06);
      if (this.voiceSource) this._stopVoice();
      return;
    }

    // BGM continuous (do not restart once past native track duration)
    if (this.bgmEnabled && !this.bgmSource && this.bgmBuffer && T < this.bgmBuffer.duration - 0.05) {
      this._startBgmAt(T);
    }

    // Voice sync with cue windows (on-demand fast fetch if user seeks or switches language before queue finishes!)
    const cue = this.voiceEnabled ? this._findCue(T) : null;
    const tk = this._trackKey();
    const buf = cue ? (this.voiceBuffers[tk]?.[cue.id] || this.voiceBuffers.en?.[cue.id]) : null;
    if (cue && !this.voiceBuffers[tk]?.[cue.id]) {
      this._ensureCueBuffer(cue, tk);
    }
    if (!cue || !buf) {
      if (this.voiceSource) this._stopVoice();
      this.voicePlaying = false;
    } else {
      const offset = Math.max(0, T - cue.start);
      const dur = buf.duration;
      if (offset < dur - 0.04) {
        const cur = this.currentVoice;
        let needStart = !this.voiceSource || !cur || cur.id !== cue.id || cur.track !== tk;
        if (!needStart && cur) {
          const expectedAudioT = (this.ctx.currentTime - cur.startedAt) + cur.startOffset;
          const filmOffset = offset;
          if (Math.abs(expectedAudioT - filmOffset) > 0.55 || Math.abs(T - this._lastVoiceT) > 1.2) needStart = true;
        }
        if (needStart) {
          this._stopVoice();
          const src = this.ctx.createBufferSource();
          src.buffer = buf;
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.0001, this.ctx.currentTime);
          g.gain.setTargetAtTime(1.0, this.ctx.currentTime, 0.025);
          src.connect(g);
          g.connect(this.voiceGain);
          try { src.start(0, Math.min(offset, dur - 0.05)); } catch (_) {}
          this.voiceSource = src;
          this.voiceGainEnv = g;
          this.currentVoice = { id: cue.id, track: tk, startOffset: offset, startedAt: this.ctx.currentTime };
          src.onended = () => {
            if (this.voiceSource === src) {
              this.voiceSource = null;
              this.voiceGainEnv = null;
              this.currentVoice = null;
              this.voicePlaying = false;
            }
          };
        }
        this.voicePlaying = true;
        this._lastVoiceT = T;
      } else if (this.voiceSource) {
        this._stopVoice();
      }
    }

    // Only schedule gain change when target actually changes (avoids 60x/s WebAudio automation queue buildup!).
    const duck = this.voicePlaying ? 0.34 : 1.0;
    const endFade = T > 92.66 ? Math.max(0, Math.min(1, (94.85 - T) / 2.19)) : 1.0;
    const targetBgm = this.bgmEnabled ? 0.62 * duck * endFade : 0;
    if (this._lastTargetBgm === null || Math.abs(targetBgm - this._lastTargetBgm) > 0.002) {
      this._lastTargetBgm = targetBgm;
      this.bgmGain.gain.setTargetAtTime(targetBgm, this.ctx.currentTime, 0.14);
    }

    // Time-based cinematic SFX cues (one-shot per play pass)
    this._fireTimelineSfx(T, dt);
  }

  _fireTimelineSfx(T, dt) {
    if (dt <= 0 || dt > 0.25) return;
    // Plan B 94.85s timeline SFX cues: MP3 hero SFX + crisp deterministic procedural WebAudio foley across all 6 acts.
    const cues = [
      // --- 1. Prologue (0–17.25s): digit rises, 3 crystal shatters locked to pelican impact frames, inhale riser ---
      { t: 1.37, foley: 'digit_rise', vol: 0.48, pitch: 0.92 },
      { t: 4.75, id: 'ignition', vol: 0.85 },
      { t: 5.45, foley: 'digit_rise', vol: 0.56, pitch: 1.04 },     // 277 rises ahead on right lane
      { t: 6.45, foley: 'glass_shatter', vol: 0.86, pitch: 1.08 },  // Hit 1: pelican shatters 277 (slow-mo dip!)
      { t: 8.45, foley: 'digit_rise', vol: 0.60, pitch: 1.20 },     // session count rises ahead on right lane
      { t: 9.55, foley: 'glass_shatter', vol: 0.90, pitch: 0.94 },  // Hit 2: pelican shatters the session count (slow-mo dip!)
      { t: 11.05, foley: 'digit_rise', vol: 0.62, pitch: 0.86 },    // year-total monumental arch rises
      { t: 12.30, foley: 'glass_shatter', vol: 1.00, pitch: 0.72 }, // Hit 3: year-total implode shatter into front wheel!
      { t: 14.74, foley: 'inhale_riser', vol: 0.65, dur: 2.35 },
      { t: 16.05, id: 'warp', vol: 0.78 },

      // --- 2. Blackhole (17.25–30.35s): drop slam + spectral brand chimes ---
      { t: 18.00, id: 'wormhole', vol: 0.54 },
      { t: 18.53, foley: 'bass_drop', vol: 0.88 },                  // DeepSeek
      { t: 22.43, foley: 'spectral_chime', vol: 0.58, pitch: 1.0 }, // Gemini
      { t: 24.66, foley: 'spectral_chime', vol: 0.60, pitch: 1.19 },// third family wordmark
      { t: 29.15, id: 'warp', vol: 0.72 },

      // --- 3. Galaxy (30.35–50.41s): 3 star portals + 5-band ticks + underwater plunge ---
      { t: 34.80, id: 'starlink', vol: 0.60 },
      { t: 35.10, foley: 'portal_whoosh', vol: 0.66, pitch: 0.92 }, // Portal 1
      { t: 38.60, foley: 'portal_whoosh', vol: 0.68, pitch: 1.06 }, // Portal 2
      { t: 42.40, foley: 'portal_whoosh', vol: 0.70, pitch: 1.22 }, // Portal 3
      { t: 46.20, foley: 'band_tick', vol: 0.45, pitch: 0.90 },
      { t: 46.96, foley: 'band_tick', vol: 0.48, pitch: 1.02 },
      { t: 47.55, foley: 'band_tick', vol: 0.50, pitch: 1.15 },
      { t: 48.00, foley: 'band_tick', vol: 0.52, pitch: 1.28 },
      { t: 48.34, foley: 'band_tick', vol: 0.55, pitch: 1.42 },
      { t: 49.21, foley: 'dive_plunge', vol: 0.78 },

      // --- 4. Ocean (50.41–67.25s): surf glide, lip spray, stomp splash, whale breach & splash-in, ice freeze ---
      { t: 52.65, foley: 'surf_glide', vol: 0.50, dur: 1.4 },
      { t: 54.05, foley: 'surf_glide', vol: 0.58, dur: 1.0 },
      { t: 55.02, foley: 'lip_spray', vol: 0.76 },                  // Launch crest P0
      { t: 56.76, foley: 'land_splash', vol: 0.94 },                // Stomp landing P1 (local 6.35s!)
      { t: 59.45, foley: 'whale_breach', vol: 0.72 },               // Leviathan erupts from deep
      { t: 61.55, id: 'whale', vol: 0.68 },
      { t: 64.55, foley: 'whale_splash_in', vol: 0.88 },            // Giant splash re-entry
      { t: 66.05, id: 'warp', vol: 0.48 },
      { t: 66.85, foley: 'ice_freeze', vol: 0.78 },                 // Ripple freezes to dial!

      // --- 5. Clockwork (67.25–79.38s): Swiss escapement ticks + gear slam + gem chimes ---
      { t: 71.50, id: 'gear_lock', vol: 0.72 },
      { t: 71.52, foley: 'glass_shatter', vol: 0.58, pitch: 1.28 }, // 22万 shatter pulse
      { t: 72.45, foley: 'gem_chime', vol: 0.46, pitch: 1.00 },
      { t: 73.15, foley: 'gem_chime', vol: 0.48, pitch: 1.12 },
      { t: 73.85, foley: 'gem_chime', vol: 0.50, pitch: 1.26 },
      { t: 74.55, foley: 'gem_chime', vol: 0.52, pitch: 1.33 },
      { t: 75.25, foley: 'gem_chime', vol: 0.56, pitch: 1.50 },     // Peak hour star sparkle
      { t: 78.18, id: 'warp', vol: 0.74 },

      // --- 6. AGI & Posters (79.38–94.85s): monument dawn + poster unfold ---
      { t: 85.00, id: 'agi_dawn', vol: 0.85 },
      { t: 85.06, foley: 'digit_rise', vol: 0.50, pitch: 0.84 },
      { t: 89.25, id: 'starlink', vol: 0.58 },
      { t: 89.28, foley: 'poster_open', vol: 0.68 },
    ];

    for (const c of cues) {
      const key = `${c.id || c.foley}@${c.t}`;
      if (!this.firedSfx.has(key) && this.lastPrevT !== undefined && this.lastPrevT < c.t && T >= c.t) {
        this.firedSfx.add(key);
        if (c.foley) this.playFoley(c.foley, c);
        else this.playSfx(c.id, c.vol ?? 0.9);
      } else if (!this.firedSfx.has(key) && T < c.t - 2) {
        this.firedSfx.delete(key);
      }
    }

    // Continuous precision Swiss watch tick-tock synced to 107.67 BPM beat (0.55726s) inside Clockwork act!
    if (T >= 67.35 && T < 78.25) {
      const beatLen = 60 / 107.67;
      const beatIdx = Math.floor((T - 67.35) / beatLen);
      const prevIdx = this.lastPrevT !== undefined && this.lastPrevT >= 67.35
        ? Math.floor((this.lastPrevT - 67.35) / beatLen)
        : beatIdx - 1;
      if (beatIdx > prevIdx) {
        const isHigh = beatIdx % 2 === 0;
        const boost = T >= 71.5 ? 1.0 : 0.62;
        this.playFoley('clock_tick', { vol: 0.42 * boost, high: isHigh });
      }
    }

    this.lastPrevT = T;
  }

  _ensureNoiseLong() {
    if (!this.ctx || this._noiseLongBuf) return this._noiseLongBuf;
    const len = Math.floor(this.ctx.sampleRate * 2.0);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Deterministic seeded LCG white noise for repeatable foley across renders
    let seed = 20260823;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      data[i] = seed / 0x3fffffff - 1;
    }
    this._noiseLongBuf = buf;
    return buf;
  }

  playFoley(kind, opts = {}) {
    if (!this.ctx || !this.unlocked || !this.bgmEnabled || this.scrubbing || this.paused) return;
    const now = this.ctx.currentTime;
    const vol = opts.vol ?? 0.6;
    const pitch = opts.pitch ?? 1.0;

    // Prefer studio-quality ElevenLabs MP3 SFX buffer when loaded (with natural pitch/rate variation!)
    const buf = this.sfxBuffers?.[kind];
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const rate = kind === 'clock_tick'
        ? (opts.high === false ? 0.86 : 1.04)
        : Math.max(0.55, Math.min(1.8, pitch));
      src.playbackRate.value = rate;
      const g = this.ctx.createGain();
      g.gain.value = Math.min(1.25, vol * (kind === 'clock_tick' ? 0.95 : 1.05));
      src.connect(g);
      g.connect(this.sfxGain);
      try {
        src.start(now);
        return;
      } catch (_) {}
    }

    // Automatic procedural WebAudio foley fallback (used for micro-ticks & safety fallback)
    const nBuf = this._ensureNoiseLong();
    const out = this.sfxGain;

    const envGain = (peak, attack, decay, delay = 0) => {
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), now + delay + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + attack + decay);
      g.connect(out);
      return g;
    };
    const tone = (freq0, freq1, type, peak, dur, delay = 0) => {
      const o = this.ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(freq0, now + delay);
      if (freq1 !== freq0) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq1), now + delay + dur);
      const g = envGain(peak, 0.006, dur, delay);
      o.connect(g);
      o.start(now + delay);
      o.stop(now + delay + dur + 0.03);
    };
    const noiseBand = (f0, f1, Q, peak, dur, type = 'bandpass', delay = 0) => {
      if (!nBuf) return;
      const s = this.ctx.createBufferSource();
      s.buffer = nBuf;
      const f = this.ctx.createBiquadFilter();
      f.type = type;
      f.frequency.setValueAtTime(f0, now + delay);
      if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), now + delay + dur);
      f.Q.value = Q;
      const g = envGain(peak, 0.012, dur, delay);
      s.connect(f); f.connect(g);
      s.start(now + delay, (Math.abs(Math.sin(now * 13.3 + delay)) * 0.4), dur + 0.05);
    };

    try {
      if (kind === 'digit_rise') {
        tone(340 * pitch, 680 * pitch, 'triangle', 0.16 * vol, 0.36);
        tone(680 * pitch, 1020 * pitch, 'sine', 0.10 * vol, 0.48, 0.04);
      } else if (kind === 'glass_shatter') {
        // Sub punch + bright filtered crack + sparkling falling crystal pings
        tone(125 * pitch, 38, 'sine', 0.42 * vol, 0.28);
        noiseBand(4600 * pitch, 1900 * pitch, 0.9, 0.44 * vol, 0.38, 'highpass');
        noiseBand(7800 * pitch, 3200 * pitch, 2.2, 0.28 * vol, 0.24, 'bandpass', 0.02);
        const freqs = [2480, 3120, 3890, 4640, 5280, 6100];
        for (let i = 0; i < freqs.length; i++) {
          tone(freqs[i] * pitch, freqs[i] * pitch * 0.97, 'sine', 0.055 * vol, 0.22 + i * 0.04, 0.018 * i);
        }
      } else if (kind === 'inhale_riser') {
        const dur = opts.dur ?? 2.2;
        noiseBand(220, 4400, 1.4, 0.30 * vol, dur, 'bandpass');
        tone(110, 460, 'sine', 0.14 * vol, dur);
      } else if (kind === 'bass_drop') {
        tone(112, 32, 'sine', 0.56 * vol, 0.85);
        noiseBand(320, 80, 1.1, 0.22 * vol, 0.55, 'lowpass');
      } else if (kind === 'spectral_chime' || kind === 'gem_chime') {
        const base = kind === 'gem_chime' ? 880 * pitch : 587 * pitch;
        tone(base, base, 'sine', 0.14 * vol, 0.85);
        tone(base * 1.5, base * 1.5, 'triangle', 0.08 * vol, 0.65, 0.02);
        tone(base * 2.0, base * 2.0, 'sine', 0.05 * vol, 0.55, 0.04);
      } else if (kind === 'portal_whoosh') {
        noiseBand(260 * pitch, 2600 * pitch, 1.5, 0.34 * vol, 0.62, 'bandpass');
        tone(220 * pitch, 440 * pitch, 'sine', 0.14 * vol, 0.58);
        tone(330 * pitch, 660 * pitch, 'triangle', 0.09 * vol, 0.52, 0.05);
      } else if (kind === 'band_tick') {
        noiseBand(2800 * pitch, 1800 * pitch, 4.0, 0.24 * vol, 0.06, 'bandpass');
        tone(1100 * pitch, 620 * pitch, 'square', 0.06 * vol, 0.04);
      } else if (kind === 'dive_plunge') {
        noiseBand(3400, 240, 1.1, 0.48 * vol, 1.05, 'lowpass');
        tone(160, 46, 'sine', 0.34 * vol, 0.72);
        for (let i = 0; i < 4; i++) tone(380 + i * 110, 620 + i * 140, 'sine', 0.05 * vol, 0.12, 0.25 + i * 0.11);
      } else if (kind === 'surf_glide') {
        noiseBand(680, 1950, 0.8, 0.28 * vol, opts.dur ?? 1.2, 'bandpass');
      } else if (kind === 'lip_spray') {
        noiseBand(1400, 6200, 0.7, 0.40 * vol, 0.55, 'highpass');
        tone(240, 520, 'sine', 0.09 * vol, 0.32);
      } else if (kind === 'land_splash') {
        tone(135, 36, 'sine', 0.52 * vol, 0.42);
        noiseBand(3200, 420, 0.5, 0.56 * vol, 0.92, 'lowpass');
        noiseBand(4800, 1800, 1.2, 0.32 * vol, 0.65, 'highpass', 0.03);
        for (let i = 0; i < 5; i++) tone(420 + i * 95, 760 + i * 110, 'sine', 0.045 * vol, 0.09, 0.16 + i * 0.07);
      } else if (kind === 'whale_breach') {
        noiseBand(420, 2800, 0.6, 0.42 * vol, 1.1, 'bandpass');
        tone(95, 190, 'sine', 0.24 * vol, 0.9);
      } else if (kind === 'whale_splash_in') {
        tone(110, 28, 'sine', 0.60 * vol, 0.68);
        noiseBand(2600, 280, 0.5, 0.54 * vol, 1.25, 'lowpass');
      } else if (kind === 'ice_freeze') {
        noiseBand(6800, 2400, 1.6, 0.38 * vol, 0.62, 'highpass');
        tone(1960, 1920, 'sine', 0.13 * vol, 0.95);
        tone(2940, 2890, 'sine', 0.08 * vol, 0.78, 0.04);
        tone(3920, 3860, 'triangle', 0.05 * vol, 0.62, 0.09);
      } else if (kind === 'clock_tick') {
        const hi = opts.high !== false;
        noiseBand(hi ? 3400 : 2500, hi ? 2900 : 2100, 5.5, 0.30 * vol, 0.035, 'bandpass');
        tone(hi ? 2150 : 1620, hi ? 1500 : 1120, 'triangle', 0.09 * vol, 0.025);
      } else if (kind === 'poster_open') {
        noiseBand(1200, 3800, 1.2, 0.22 * vol, 0.42, 'bandpass');
        tone(523, 784, 'sine', 0.11 * vol, 0.68);
        tone(1046, 1046, 'sine', 0.07 * vol, 0.85, 0.08);
      }
    } catch (_) {}
  }

  playSfx(name, vol = 1.0) {
    if (!this.ctx || !this.unlocked || !this.bgmEnabled || this.scrubbing || this.paused) return;
    const buf = this.sfxBuffers[name];
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(g);
    g.connect(this.sfxGain);
    try { src.start(0); } catch (_) {}
  }

  resetTimelineSfxFrom(T) {
    this.lastPrevT = T;
  }

  _notify() {
    this.onStateChange?.({
      unlocked: this.unlocked,
      voiceEnabled: this.voiceEnabled,
      bgmEnabled: this.bgmEnabled,
      voicePlaying: this.voicePlaying,
    });
  }
}

// Audio director: BGM + 12 bilingual voice cues + 24 SFX, driven by film time.
// Uses HTMLAudioElement pools (no wall-clock dependencies). All play() promises are guarded.

import { clamp } from './timeline.js';
import { SFX_CUES } from './timeline.js';

export class FilmAudio {
  constructor(manifest, subtitles) {
    this.manifest = manifest;
    this.subtitles = subtitles || [];
    this.bgmDef = manifest.bgm || {};
    this.sfxDefs = manifest.sfx || {};
    this.voiceDef = manifest.voice || {};
    this.voiceCues = (this.voiceDef.cues || []).slice().sort((a, b) => a.start - b.start);
    this.bgmDuration = Number(this.bgmDef.duration || 94.854);

    this.lang = this.voiceDef.defaultTrack === 'en' ? 'en' : 'zh';
    this.unlocked = false;
    this.soundOn = false;
    this.voiceOn = true;
    this.bgmOn = true;
    this.playing = false;
    this.T = 0;
    this.lastT = 0;

    this.baseBgmVol = 0.8;
    this.duckVol = 0.34;
    this.bgm = null;
    this.sfxPool = new Map();
    this.voicePool = new Map();
    this.active = null; // { cue, lang, el }
  }

  _safePlay(el) {
    try {
      const p = el.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) {
      // Ignore blocked playback; a later user gesture will unlock.
    }
  }

  _ensureBgm() {
    if (!this.bgm) {
      this.bgm = new Audio(this.bgmDef.primary || './assets/audio/bgm.mp3');
      this.bgm.preload = 'auto';
      this.bgm.volume = 0;
    }
    return this.bgm;
  }

  _voiceEl(lang, cue) {
    const key = `${lang}:${cue.id}`;
    let el = this.voicePool.get(key);
    if (!el) {
      const file = cue.files && cue.files[lang];
      const src = (file && file.src) || `assets/audio/voice/${lang}/${cue.id}.mp3`;
      el = new Audio(src);
      el.preload = 'auto';
      el.volume = 1;
      this.voicePool.set(key, el);
    }
    return el;
  }

  _sfxEl(key) {
    let el = this.sfxPool.get(key);
    if (!el) {
      const def = this.sfxDefs[key];
      if (!def) return null;
      el = new Audio(def.src);
      el.preload = 'auto';
      this.sfxPool.set(key, el);
    }
    return el;
  }

  _preparePools() {
    // Warm the SFX pool and the current-language voice cues on unlock.
    for (const key of Object.keys(this.sfxDefs)) this._sfxEl(key);
    for (const cue of this.voiceCues) this._voiceEl(this.lang, cue);
  }

  unlock() {
    if (this.unlocked && this.soundOn) return;
    this.unlocked = true;
    this.soundOn = true;
    this._preparePools();
    if (this.playing) {
      this._startBgm(this.T);
      this._syncVoice(this.T, true);
    }
  }

  // Startup policy: try audible autoplay first (BGM + current voice cue). Never blocks visuals;
  // if the browser rejects the play() promise the caller arms a one-time global gesture unlock.
  async tryAutoplay() {
    if (this.unlocked && this.soundOn) return true;
    this._preparePools();
    const bgm = this._ensureBgm();
    if (this.T >= this.bgmDuration - 0.05) return false;
    try {
      bgm.currentTime = clamp(this.T, 0, this.bgmDuration - 0.02);
      bgm.volume = this.playing ? this.baseBgmVol : 0;
      await bgm.play();
    } catch (_) {
      this.unlocked = false;
      this.soundOn = false;
      try {
        bgm.pause();
      } catch (_) {}
      bgm.volume = this.baseBgmVol;
      return false;
    }
    this.unlocked = true;
    this.soundOn = true;
    if (this.playing) {
      this._startBgm(this.T);
      this._syncVoice(this.T, true);
    } else {
      try {
        bgm.pause();
      } catch (_) {}
      bgm.volume = this.baseBgmVol;
    }
    return true;
  }

  setSoundOn(on) {
    if (on) {
      this.unlock();
      return;
    }
    this.soundOn = false;
    this._stopAllAudio();
  }

  _stopAllAudio() {
    this._stopVoice();
    if (this.bgm) {
      this.bgm.pause();
    }
    for (const el of this.sfxPool.values()) {
      try {
        el.pause();
      } catch (_) {}
    }
  }

  _stopVoice() {
    if (this.active && this.active.el) {
      try {
        this.active.el.pause();
        this.active.el.currentTime = 0;
      } catch (_) {}
    }
    this.active = null;
  }

  _startBgm(T) {
    if (!this.unlocked || !this.soundOn || !this.bgmOn) return;
    const bgm = this._ensureBgm();
    if (T >= this.bgmDuration - 0.05) {
      bgm.pause();
      return;
    }
    const target = clamp(T, 0, this.bgmDuration - 0.02);
    try {
      if (Math.abs(bgm.currentTime - target) > 0.08 || bgm.paused) {
        bgm.currentTime = target;
      }
    } catch (_) {}
    bgm.volume = this.active && this.voiceOn ? this.duckVol : this.baseBgmVol;
    this._safePlay(bgm);
  }

  _cueAt(T) {
    for (const cue of this.voiceCues) {
      if (T >= cue.start && T < cue.end) return cue;
    }
    return null;
  }

  _startVoice(cue, T) {
    if (!this.unlocked || !this.soundOn || !this.voiceOn) return;
    if (this.active && this.active.cue.id === cue.id && this.active.lang === this.lang) return;
    this._stopVoice();
    const el = this._voiceEl(this.lang, cue);
    const offset = clamp(T - cue.start, 0, Math.max(0, cue.end - cue.start - 0.02));
    try {
      el.currentTime = offset;
    } catch (_) {}
    el.volume = 1;
    this.active = { cue, lang: this.lang, el };
    this._safePlay(el);
  }

  _syncVoice(T, allowRestart = false) {
    const cue = this._cueAt(T);
    if (!cue) {
      this._stopVoice();
      return;
    }
    if (!this.voiceOn) {
      this._stopVoice();
      return;
    }
    if (this.active && this.active.cue.id === cue.id && this.active.lang === this.lang) return;
    if (allowRestart || !this.active) {
      this._startVoice(cue, T);
    } else {
      this._startVoice(cue, T);
    }
  }

  onPlay(T) {
    this.playing = true;
    this.T = T;
    this.lastT = T;
    if (!this.unlocked || !this.soundOn) return;
    this._startBgm(T);
    this._syncVoice(T, true);
  }

  onPause() {
    this.playing = false;
    this._stopVoice();
    if (this.bgm) this.bgm.pause();
    for (const el of this.sfxPool.values()) {
      try {
        el.pause();
      } catch (_) {}
    }
  }

  onSeek(T) {
    this.T = T;
    this.lastT = T;
    if (!this.playing || !this.unlocked || !this.soundOn) return;
    this._startBgm(T);
    this._syncVoice(T, true);
  }

  onEnded() {
    this.playing = false;
    this._stopAllAudio();
  }

  setLang(lang) {
    if (lang !== 'zh' && lang !== 'en') return;
    if (this.lang === lang) return;
    const prevCue = this.active ? this.active.cue : null;
    this.lang = lang;
    this._stopVoice();
    if (prevCue && this.playing && this.unlocked && this.soundOn && this.voiceOn) {
      if (this.T >= prevCue.start && this.T < prevCue.end) this._startVoice(prevCue, this.T);
    }
  }

  setVoiceOn(on) {
    this.voiceOn = !!on;
    if (!this.voiceOn) {
      this._stopVoice();
      return;
    }
    if (this.playing && this.unlocked && this.soundOn) {
      const cue = this._cueAt(this.T);
      if (cue) this._startVoice(cue, this.T);
    }
  }

  setBgmOn(on) {
    this.bgmOn = !!on;
    if (!this.bgmOn) {
      if (this.bgm) this.bgm.pause();
      for (const el of this.sfxPool.values()) {
        try {
          el.pause();
        } catch (_) {}
      }
      return;
    }
    if (this.playing && this.unlocked && this.soundOn) {
      this._startBgm(this.T);
    }
  }

  _playSfx(key, gain = 0.7) {
    if (!this.unlocked || !this.soundOn || !this.bgmOn) return;
    const el = this._sfxEl(key);
    if (!el) return;
    try {
      el.pause();
      el.currentTime = 0;
      el.volume = clamp(gain, 0, 1);
      this._safePlay(el);
    } catch (_) {}
  }

  // Called every animation frame while playing (and while paused for volume settling).
  tick(T, dt) {
    this.T = T;
    if (!this.unlocked || !this.soundOn) {
      this.lastT = T;
      return;
    }

    if (this.playing) {
      // 1) BGM sync + ducking
      if (this.bgmOn) {
        const bgm = this._ensureBgm();
        if (T < this.bgmDuration - 0.06) {
          if (bgm.paused) {
            this._startBgm(T);
          } else if (Math.abs(bgm.currentTime - T) > 0.38) {
            try {
              bgm.currentTime = clamp(T, 0, this.bgmDuration - 0.02);
            } catch (_) {}
          }
          const target = this.active && this.voiceOn ? this.duckVol : this.baseBgmVol;
          const k = clamp(dt * 9, 0, 1);
          bgm.volume = bgm.volume + (target - bgm.volume) * k;
        } else {
          bgm.pause();
        }
      }

      // 2) Voice cue starts / stops
      for (const cue of this.voiceCues) {
        if (this.lastT < cue.start && T >= cue.start && T - cue.start < 0.7) {
          if (this.voiceOn) this._startVoice(cue, T);
        }
      }
      if (this.active) {
        const a = this.active;
        if (T < a.cue.start || T >= a.cue.end || !this.voiceOn || a.lang !== this.lang) {
          this._stopVoice();
        }
      }

      // 3) SFX crossings (never when BGM is muted)
      if (this.bgmOn) {
        for (const c of SFX_CUES) {
          if (this.lastT < c.t && T >= c.t && T - c.t < 0.55) {
            this._playSfx(c.key, c.gain);
          }
        }
      }
      this.lastT = T;
    } else {
      // Paused: keep BGM ducked volume settled if active voice state exists.
      if (this.bgm && !this.bgm.paused) {
        const target = this.active && this.voiceOn ? this.duckVol : this.baseBgmVol;
        this.bgm.volume = this.bgm.volume + (target - this.bgm.volume) * clamp(dt * 9, 0, 1);
      }
    }
  }

  getState() {
    return {
      unlocked: this.unlocked,
      soundOn: this.soundOn,
      voiceOn: this.voiceOn,
      bgmOn: this.bgmOn,
      lang: this.lang,
      activeCue: this.active ? this.active.cue.id : null,
      activeLang: this.active ? this.active.lang : null,
      bgmTime: this.bgm ? this.bgm.currentTime : 0,
      bgmPaused: this.bgm ? this.bgm.paused : true,
      playing: this.playing,
    };
  }
}

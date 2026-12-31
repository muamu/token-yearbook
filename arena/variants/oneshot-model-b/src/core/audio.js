import { SFX_CUES } from './timeline.js';

export class FilmAudio {
  constructor() {
    this.unlocked = false;
    this.bgmEnabled = true;
    this.voiceEnabled = true;
    this.lang = 'zh';
    this.cues = [];
    this.manifest = null;
    this.activeVoice = null;
    this.lastT = 0;
    this.playedSfx = new Set();
    this.bgm = new Audio();
    this.bgm.preload = 'auto';
    this.bgm.loop = false;
    this.bgm.volume = 0.72;
    this.voices = new Map();
    this.sfx = new Map();
    this.onCueChange = null;
  }

  async init(cues, manifest) {
    this.cues = cues;
    this.manifest = manifest;
    this.bgm.src = manifest.bgm.primary;
    for (const cue of cues) {
      for (const track of ['zh','en']) {
        const a = new Audio();
        a.preload = 'auto';
        a.src = `assets/audio/voice/${track}/${cue.id}.mp3`;
        this.voices.set(`${track}:${cue.id}`, a);
      }
    }
    for (const [name, meta] of Object.entries(manifest.sfx)) {
      const a = new Audio();
      a.preload = 'auto';
      a.src = meta.src;
      this.sfx.set(name, a);
    }
  }

  async unlock() {
    this.unlocked = true;
    try {
      this.bgm.currentTime = Math.min(Math.max(0, this.lastT || 0), 94.8);
      if (this.bgmEnabled) await this.bgm.play();
    } catch (_) {}
  }

  // Startup policy: try audible autoplay first. Returns true only when playback is allowed;
  // otherwise the caller arms a one-time global gesture unlock without blocking visuals.
  async tryAutoplay() {
    if (this.unlocked) return true;
    if (!this.bgmEnabled) {
      this.unlocked = true;
      return true;
    }
    try {
      this.bgm.currentTime = Math.min(Math.max(0, this.lastT || 0), 94.8);
      await this.bgm.play();
    } catch (_) {
      this.unlocked = false;
      try {
        this.bgm.pause();
      } catch (_) {}
      return false;
    }
    this.unlocked = true;
    return true;
  }

  setLang(lang, allowPlay = true) {
    const old = this.activeVoice;
    this.lang = lang;
    if (old && allowPlay) {
      const offset = old.el.currentTime;
      this.stopVoice();
      this.startVoice(old.cue, Math.min(offset, Math.max(0, old.cue.end-old.cue.start-0.05)));
    } else if (old) this.stopVoice();
  }

  setBgmEnabled(v) {
    this.bgmEnabled = v;
    if (!v) this.bgm.pause(); else if (this.unlocked && this.bgm.paused) this.bgm.play().catch(()=>{});
  }

  setVoiceEnabled(v) {
    this.voiceEnabled = v;
    if (!v) this.stopVoice();
  }

  startVoice(cue, offset = 0) {
    if (!this.unlocked || !this.voiceEnabled) return;
    this.stopVoice();
    const el = this.voices.get(`${this.lang}:${cue.id}`);
    if (!el) return;
    el.currentTime = Math.max(0, offset);
    el.volume = 0.95;
    el.play().catch(()=>{});
    this.activeVoice = { cue, el, endAt: cue.end };
    this.onCueChange?.(cue, true);
  }

  stopVoice() {
    if (this.activeVoice) {
      this.activeVoice.el.pause();
      this.activeVoice.el.currentTime = 0;
      this.activeVoice = null;
      this.onCueChange?.(null, false);
    }
  }

  triggerSfx(name) {
    if (!this.unlocked || !this.bgmEnabled) return;
    const a = this.sfx.get(name);
    if (!a) return;
    a.currentTime = 0;
    a.volume = name === 'bass_drop' ? 0.52 : 0.30;
    a.play().catch(()=>{});
  }

  seek(T) {
    this.lastT = T;
    this.playedSfx.clear();
    this.stopVoice();
    if (this.unlocked) {
      this.bgm.currentTime = Math.min(T, 94.8);
      if (this.bgmEnabled) this.bgm.play().catch(()=>{});
      const cue = this.cues.find(c => T >= c.start && T < c.end);
      if (cue) this.startVoice(cue, T-cue.start);
      for (let i=0;i<SFX_CUES.length;i++) if (SFX_CUES[i][1] < T) this.playedSfx.add(i);
    }
  }

  update(T, playing, lang) {
    if (!this.unlocked) return;
    if (lang !== this.lang) this.setLang(lang);
    if (!playing) { this.bgm.pause(); this.activeVoice?.el.pause(); return; }
    if (this.bgmEnabled) {
      if (Math.abs(this.bgm.currentTime-T) > 0.32) this.bgm.currentTime = Math.min(T,94.8);
      if (this.bgm.paused) this.bgm.play().catch(()=>{});
    } else this.bgm.pause();

    if (T < this.lastT) { this.playedSfx.clear(); this.stopVoice(); }
    for (let i=0;i<SFX_CUES.length;i++) {
      const [name, at] = SFX_CUES[i];
      if (!this.playedSfx.has(i) && this.lastT < at && T >= at) {
        this.playedSfx.add(i); this.triggerSfx(name);
      }
    }
    this.lastT = T;

    const cue = this.cues.find(c => T >= c.start && T < c.end);
    if (!cue) { if (this.activeVoice) this.stopVoice(); }
    else if (!this.activeVoice || this.activeVoice.cue.id !== cue.id) this.startVoice(cue, T-cue.start);
    else if (this.activeVoice.el.paused) this.activeVoice.el.play().catch(()=>{});
    if (this.activeVoice && T >= this.activeVoice.endAt) this.stopVoice();

    const duck = this.activeVoice ? 0.34 : 0.72;
    this.bgm.volume += (duck-this.bgm.volume)*0.08;
  }
}

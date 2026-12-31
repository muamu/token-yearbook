// Global cinematic HUD: top controls, chapter navigation, mode switch, independent Voice/BGM toggles,
// locked-position subtitles, timeline scrubber, timecode, sound unlock prompt.
import { CHAPTERS, DURATION } from '../core/timeline.js';
import { STR, formatTimecode, formatCoverage } from '../core/i18n.js';

export class FilmHUD {
  constructor(engine) {
    this.engine = engine;
    this.el = document.getElementById('global-hud');
    this.btnVoice = document.getElementById('btn-voice');
    this.btnBgm = document.getElementById('btn-bgm');
    this.btnUnlock = document.getElementById('btn-unlock');
    this.btnCinema = document.getElementById('btn-cinema');
    this.btnInteractive = document.getElementById('btn-interactive');
    this.btnZh = document.getElementById('btn-zh');
    this.btnEn = document.getElementById('btn-en');
    this.btnCurrency = document.getElementById('btn-currency');
    this.btnVoiceMode = document.getElementById('btn-voicemode');
    this.btnPlay = document.getElementById('btn-play');
    this.btnPrev = document.getElementById('btn-prev');
    this.btnNext = document.getElementById('btn-next');
    this.chapterTitleEl = document.getElementById('hud-chapter-title');
    this.navEl = document.getElementById('chapter-nav');
    this.subWrap = document.getElementById('subtitle-wrap');
    this.subBox = document.getElementById('subtitle-box');
    this.tlFill = document.getElementById('tl-fill');
    this.tlMarks = document.querySelector('.tl-marks');
    this.tlTrack = document.getElementById('tl-track');
    this.timecodeEl = document.getElementById('timecode');
    this.coverageEl = document.getElementById('hud-coverage');
    this.lblVoiceEl = document.getElementById('lbl-voice');
    this.lblBgmEl = document.getElementById('lbl-bgm');
    this.stateVoiceEl = document.getElementById('state-voice');
    this.stateBgmEl = document.getElementById('state-bgm');
    this.unlockTxtEl = this.btnUnlock?.querySelector('.unlock-txt') || null;
    this.navLabelEls = [];
    this._lastSubText = '__init__';
    this._lastSubLang = '';
    this._lastHudKey = '';
    this._lastTimecode = '';
    this._lastPctStr = '';
    this._buildChapterNav();
    this._buildTimelineMarks();
    this._bind();
  }

  _buildTimelineMarks() {
    if (!this.tlMarks) return;
    this.tlMarks.innerHTML = '';
    CHAPTERS.forEach((ch, idx) => {
      if (idx === 0) return;
      const mark = document.createElement('i');
      mark.style.left = `${(ch.start / DURATION) * 100}%`;
      this.tlMarks.appendChild(mark);
    });
  }

  _buildChapterNav() {
    this.navEl.innerHTML = '';
    this.navLabelEls = [];
    this.navButtons = CHAPTERS.map((ch) => {
      const b = document.createElement('button');
      b.className = 'ch-pill hud-interactive';
      b.type = 'button';
      b.title = ch.keyZh;
      b.innerHTML = `<span class="ch-dot"></span><span class="ch-label">${ch.shortZh}</span>`;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        this.engine.seekToChapter(ch.index);
      });
      this.navEl.appendChild(b);
      this.navLabelEls.push(b.querySelector('.ch-label'));
      return b;
    });
  }

  _bind() {
    const eng = this.engine;
    this.btnVoice.addEventListener('click', (e) => {
      e.stopPropagation();
      eng.toggleVoice();
    });
    this.btnBgm.addEventListener('click', (e) => {
      e.stopPropagation();
      eng.toggleBgm();
    });
    this.btnUnlock.addEventListener('click', async (e) => {
      e.stopPropagation();
      await eng.unlockAudio();
    });
    this.btnCinema?.addEventListener('click', (e) => {
      e.stopPropagation();
      eng.setMode('cinema');
    });
    this.btnInteractive?.addEventListener('click', (e) => {
      e.stopPropagation();
      eng.setMode('interactive');
    });
    this.btnZh.addEventListener('click', (e) => {
      e.stopPropagation();
      eng.setLang('zh');
    });
    this.btnEn.addEventListener('click', (e) => {
      e.stopPropagation();
      eng.setLang('en');
    });
    this.btnCurrency?.addEventListener('click', (e) => {
      e.stopPropagation();
      eng.toggleCurrency();
    });
    this.btnVoiceMode?.addEventListener('click', (e) => {
      e.stopPropagation();
      eng.setVoiceMode('generic');
    });
    this.btnPlay.addEventListener('click', (e) => {
      e.stopPropagation();
      eng.togglePlay();
    });
    this.btnPrev.addEventListener('click', (e) => {
      e.stopPropagation();
      eng.prevChapter();
    });
    this.btnNext.addEventListener('click', (e) => {
      e.stopPropagation();
      eng.nextChapter();
    });

    let dragging = false;
    const seekFromEvent = (e) => {
      const r = this.tlTrack.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      eng.seek(ratio * DURATION);
    };
    this.tlTrack.addEventListener('pointerdown', (e) => {
      dragging = true;
      e.stopPropagation();
      try { this.tlTrack.setPointerCapture(e.pointerId); } catch (_) {}
      seekFromEvent(e);
    });
    this.tlTrack.addEventListener('pointermove', (e) => {
      if (dragging) seekFromEvent(e);
    });
    this.tlTrack.addEventListener('pointerup', (e) => {
      dragging = false;
      e.stopPropagation();
      try { this.tlTrack.releasePointerCapture(e.pointerId); } catch (_) {}
    });

    window.addEventListener('film:replay', () => {
      this.engine.replay();
    });
  }

  update(T, subtitles, state) {
    const lang = state.lang;
    const s = STR[lang] || STR.zh;

    // Dirty-check HUD chrome so we do not mutate 20+ DOM nodes at 60fps.
    const vOn = !!state.voiceEnabled;
    const bOn = !!state.bgmEnabled;
    const vSpeak = !!(vOn && state.voicePlaying);
    const ch = state.chapter;
    const passedMask = CHAPTERS.reduce((acc, c, i) => acc | (T >= c.end ? (1 << i) : 0), 0);
    const hudKey = `${lang}|${vOn}|${bOn}|${vSpeak}|${state.unlocked}|${state.mode}|${!!state.clean}|${state.currency}|${state.voiceMode}|${state.playing}|${ch.index}|${passedMask}`;
    if (hudKey !== this._lastHudKey) {
      this._lastHudKey = hudKey;
      this.el?.classList.toggle('is-clean', !!state.clean);
      this.btnVoice.classList.toggle('is-on', vOn);
      this.btnVoice.classList.toggle('is-off', !vOn);
      this.btnVoice.setAttribute('aria-pressed', String(vOn));
      this.btnBgm.classList.toggle('is-on', bOn);
      this.btnBgm.classList.toggle('is-off', !bOn);
      this.btnBgm.setAttribute('aria-pressed', String(bOn));

      if (this.lblVoiceEl) this.lblVoiceEl.textContent = s.voice;
      if (this.lblBgmEl) this.lblBgmEl.textContent = s.bgm;
      if (this.stateVoiceEl) this.stateVoiceEl.textContent = vOn ? `${s.on}` : `${s.off}`;
      if (this.stateBgmEl) this.stateBgmEl.textContent = bOn ? `${s.on}` : `${s.off}`;
      this.btnVoice.classList.toggle('speaking', vSpeak);
      this.btnBgm.classList.toggle('speaking', bOn);

      if (this.btnUnlock) {
        // Lightweight hint only while autoplay is blocked; any click / key unlocks.
        const locked = !state.unlocked;
        this.btnUnlock.classList.toggle('hidden', !locked);
        this.btnUnlock.style.display = locked ? '' : 'none';
        if (this.unlockTxtEl) this.unlockTxtEl.textContent = s.unlockHint || s.unlock;
        this.btnUnlock.title = s.unlockHint || s.unlock;
        this.btnUnlock.setAttribute('aria-hidden', locked ? 'false' : 'true');
      }

      if (this.btnCinema) {
        this.btnCinema.classList.toggle('active', state.mode === 'cinema');
        this.btnCinema.textContent = s.cinema;
        this.btnCinema.title = s.cinema;
      }
      if (this.btnInteractive) {
        this.btnInteractive.classList.toggle('active', state.mode === 'interactive');
        this.btnInteractive.textContent = s.interactive;
        this.btnInteractive.title = s.interactive;
      }

      this.btnZh.classList.toggle('active', lang === 'zh');
      this.btnEn.classList.toggle('active', lang === 'en');

      if (this.btnCurrency) {
        this.btnCurrency.textContent = state.currency === 'USD' ? (lang === 'zh' ? '$ 美元' : '$ USD') : (lang === 'zh' ? '¥ 人民币' : '¥ CNY');
        this.btnCurrency.title = s.currencyLabel;
        this.btnCurrency.classList.toggle('usd', state.currency === 'USD');
      }
      if (this.btnVoiceMode) {
        this.btnVoiceMode.textContent = lang === 'zh' ? '通用旁白' : 'Generic VO';
        this.btnVoiceMode.title = s.voiceModeGeneric;
        this.btnVoiceMode.classList.remove('personal');
      }

      this.btnPlay.classList.toggle('is-paused', !state.playing);
      this.btnPlay.setAttribute('aria-label', state.playing ? s.pause : s.play);
      this.btnPlay.title = state.playing ? `${s.pause} (Space)` : `${s.play} (Space)`;

      this.chapterTitleEl.textContent = lang === 'zh' ? ch.keyZh : ch.keyEn;
      this.coverageEl.textContent = formatCoverage(this.engine.data, lang);
      this.navButtons.forEach((b, i) => {
        b.classList.toggle('active', i === ch.index);
        b.classList.toggle('passed', (passedMask & (1 << i)) !== 0);
        const lbl = this.navLabelEls[i];
        if (lbl) lbl.textContent = lang === 'zh' ? CHAPTERS[i].shortZh : CHAPTERS[i].shortEn;
        b.title = lang === 'zh' ? CHAPTERS[i].keyZh : CHAPTERS[i].keyEn;
      });
    }

    // Progress (compositor-only scaleX) & timecode (only write when text changes).
    const ratio = Math.max(0, Math.min(1, T / DURATION));
    const ratioStr = ratio.toFixed(4);
    if (ratioStr !== this._lastPctStr) {
      this._lastPctStr = ratioStr;
      this.tlFill.style.transform = `scaleX(${ratioStr})`;
    }
    const tcStr = `${formatTimecode(T)} / ${formatTimecode(DURATION)}`;
    if (tcStr !== this._lastTimecode) {
      this._lastTimecode = tcStr;
      this.timecodeEl.textContent = tcStr;
    }

    // Subtitles — locked vertical position, cleared when no active cue.
    let subText = '';
    if (subtitles) subText = lang === 'zh' ? subtitles.zh : subtitles.en;
    if (subText !== this._lastSubText || lang !== this._lastSubLang) {
      this._lastSubText = subText;
      this._lastSubLang = lang;
      if (subText) {
        this.subBox.textContent = subText;
        this.subBox.style.fontSize = lang === 'zh' ? '35px' : '30px';
        this.subWrap.classList.add('visible');
        this.subBox.style.transform = 'scale(1)';
        const avail = this.subBox.parentElement.clientWidth - 40;
        const w = this.subBox.scrollWidth;
        if (w > avail && w > 0) {
          const sc = Math.max(0.72, avail / w);
          this.subBox.style.transform = `scale(${sc.toFixed(3)})`;
        }
      } else {
        this.subBox.textContent = '';
        this.subWrap.classList.remove('visible');
      }
    }
  }
}

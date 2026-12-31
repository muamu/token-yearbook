// DOM HUD: top controls, captions, chapter stamp, progress, gallery, loading state.

import { CHAPTERS, DURATION, clamp, chapterAt, formatClock } from '../core/timeline.js';
import { t } from '../core/i18n.js';

export function createHud(handlers) {
  const stage = document.getElementById('stage');
  const topbar = document.getElementById('topbar');
  const bottombar = document.getElementById('bottombar');
  const btnVoice = document.getElementById('btn-voice');
  const btnBgm = document.getElementById('btn-bgm');
  const btnPlay = document.getElementById('btn-play');
  const iconPlay = document.getElementById('icon-play');
  const iconPause = document.getElementById('icon-pause');
  const btnPrev = document.getElementById('btn-prev');
  const btnNext = document.getElementById('btn-next');
  const btnSound = document.getElementById('btn-sound');
  const soundLabel = document.getElementById('sound-label');
  const voiceLabel = document.getElementById('voice-label');
  const bgmLabel = document.getElementById('bgm-label');
  const segLang = document.getElementById('seg-lang');
  const segCur = document.getElementById('seg-currency');
  const track = document.getElementById('progress-track');
  const fill = document.getElementById('progress-fill');
  const handle = document.getElementById('progress-handle');
  const ticksWrap = document.getElementById('progress-ticks');
  const timeCur = document.getElementById('time-cur');
  const timeDur = document.getElementById('time-dur');
  const progressChapter = document.getElementById('progress-chapter');
  const capBox = document.querySelector('#captions .cap-box');
  const capText = document.getElementById('cap-text');
  const stamp = document.getElementById('chapter-stamp');
  const stampIndex = stamp.querySelector('.stamp-index');
  const stampText = stamp.querySelector('.stamp-text');
  const loading = document.getElementById('loading');
  const loadingText = document.getElementById('loading-text');
  const gallery = document.getElementById('gallery');
  const imgLedger = document.getElementById('poster-img-ledger');
  const imgStarmap = document.getElementById('poster-img-starmap');
  const galleryTitle = document.getElementById('gallery-title');
  const gallerySub = document.getElementById('gallery-sub');
  const galleryKicker = document.getElementById('gallery-kicker-text');
  const replayLabel = document.getElementById('replay-label');
  const posterLabelLedger = document.getElementById('poster-label-ledger');
  const posterLabelStarmap = document.getElementById('poster-label-starmap');
  const posterDlLedger = document.getElementById('poster-dl-ledger');
  const posterDlStarmap = document.getElementById('poster-dl-starmap');
  const galleryHint = document.getElementById('gallery-hint');

  let idle = 0;
  let dragging = false;
  let hoverControls = false;
  let lastLang = null;
  let lastCurrency = null;
  let lastSoundOn = null;
  let lastVoiceOn = null;
  let lastBgmOn = null;
  let lastPlaying = null;
  let lastCaptionKey = '';
  let lastCaptionShown = false;
  let lastStampKey = '';
  let lastStampShown = false;
  let lastActiveChapter = -1;
  let galleryShown = false;

  const tickEls = [];

  function buildTicks(lang) {
    ticksWrap.innerHTML = '';
    tickEls.length = 0;
    CHAPTERS.forEach((ch, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tick' + (i === 0 ? ' first' : '') + (i === CHAPTERS.length - 1 ? ' last' : '');
      b.style.left = `${(ch.start / DURATION) * 100}%`;
      b.textContent = lang === 'en' ? ch.enShort : ch.zhShort;
      b.title = lang === 'en' ? ch.en : ch.zh;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        handlers.onSeekChapter?.(i);
      });
      ticksWrap.appendChild(b);
      tickEls.push(b);
    });
  }

  function setHudHidden(hidden) {
    stage.classList.toggle('hud-hidden', !!hidden);
  }

  function resetIdle() {
    idle = 0;
    setHudHidden(false);
  }

  stage.addEventListener('pointermove', resetIdle, { passive: true });
  stage.addEventListener('pointerdown', resetIdle, { passive: true });
  stage.addEventListener('touchstart', resetIdle, { passive: true });
  topbar.addEventListener('pointerenter', () => {
    hoverControls = true;
    resetIdle();
  });
  topbar.addEventListener('pointerleave', () => {
    hoverControls = false;
  });
  bottombar.addEventListener('pointerenter', () => {
    hoverControls = true;
    resetIdle();
  });
  bottombar.addEventListener('pointerleave', () => {
    hoverControls = false;
  });

  btnPlay.addEventListener('click', () => handlers.onPlayPause?.());
  btnPrev.addEventListener('click', () => handlers.onPrev?.());
  btnNext.addEventListener('click', () => handlers.onNext?.());
  btnVoice.addEventListener('click', () => handlers.onToggleVoice?.());
  btnBgm.addEventListener('click', () => handlers.onToggleBgm?.());
  btnSound.addEventListener('click', () => handlers.onToggleSound?.());
  segLang.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-lang]');
    if (b) handlers.onSetLang?.(b.dataset.lang);
  });
  segCur.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-cur]');
    if (b) handlers.onSetCurrency?.(b.dataset.cur);
  });

  // Progress bar scrubbing
  function seekFromPointer(e) {
    const rect = track.getBoundingClientRect();
    const ratio = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    handlers.onSeek?.(ratio * DURATION, true);
  }
  track.addEventListener('pointerdown', (e) => {
    dragging = true;
    try {
      track.setPointerCapture(e.pointerId);
    } catch (_) {}
    seekFromPointer(e);
  });
  track.addEventListener('pointermove', (e) => {
    if (dragging) seekFromPointer(e);
  });
  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    try {
      track.releasePointerCapture(e.pointerId);
    } catch (_) {}
    handlers.onSeekEnd?.();
  };
  track.addEventListener('pointerup', endDrag);
  track.addEventListener('pointercancel', endDrag);

  // Gallery buttons
  gallery.addEventListener('click', (e) => {
    const dl = e.target.closest('.btn-download');
    if (dl) {
      handlers.onDownload?.(dl.dataset.kind, dl);
      return;
    }
    if (e.target.closest('#btn-replay')) handlers.onReplay?.();
  });

  function setDownloadState(kind, state, lang) {
    const btn = kind === 'ledger' ? posterDlLedger.closest('button') : posterDlStarmap.closest('button');
    const span = kind === 'ledger' ? posterDlLedger : posterDlStarmap;
    const base = kind === 'ledger' ? t('downloadLedger', lang) : t('downloadStarmap', lang);
    btn.classList.remove('busy', 'done');
    if (state === 'busy') {
      btn.classList.add('busy');
      span.textContent = lang === 'en' ? 'Rendering…' : '正在生成…';
    } else if (state === 'done') {
      btn.classList.add('done');
      span.textContent = lang === 'en' ? 'Saved ✓' : '已下载 ✓';
      setTimeout(() => {
        btn.classList.remove('done');
        span.textContent = base;
      }, 2200);
    } else {
      span.textContent = base;
    }
  }

  function applyLanguage(lang) {
    if (lastLang === lang) return;
    lastLang = lang;
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
    stage.classList.toggle('lang-en', lang === 'en');
    segLang.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.lang === lang));
    segCur.querySelectorAll('button').forEach((b) => {
      if (b.dataset.cur === 'CNY') b.textContent = t('curCny', lang);
      if (b.dataset.cur === 'USD') b.textContent = t('curUsd', lang);
    });
    buildTicks(lang);
    lastActiveChapter = -1;
    lastCaptionKey = '';
    lastStampKey = '';
    galleryTitle.textContent = t('galleryTitle', lang);
    gallerySub.textContent = t('gallerySub', lang);
    replayLabel.textContent = t('replay', lang);
    posterLabelLedger.textContent = t('posterLedger', lang);
    posterLabelStarmap.textContent = t('posterStarmap', lang);
    posterDlLedger.textContent = t('downloadLedger', lang);
    posterDlStarmap.textContent = t('downloadStarmap', lang);
    galleryHint.textContent = lang === 'en' ? 'R · Replay' : 'R · 重新放映';
    imgLedger.alt = `${t('posterLedgerTitle', lang)} poster`;
    imgStarmap.alt = `${t('posterStarmapTitle', lang)} poster`;
    loadingText.textContent = t('loading', lang);
    document.querySelector('.loading-brand').innerHTML = `TOKEN YEARBOOK <b>2026</b>`;
  }

  function applyCurrency(currency) {
    if (lastCurrency === currency) return;
    lastCurrency = currency;
    segCur.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.cur === currency));
  }

  function updateGalleryText() {
    galleryKicker.textContent = 'TOKEN YEARBOOK 2026';
  }

  function setPosterUrls(urls) {
    if (!urls) return;
    if (urls.ledger) imgLedger.src = urls.ledger;
    if (urls.starmap) imgStarmap.src = urls.starmap;
  }

  function setGalleryVisible(visible) {
    if (galleryShown === visible) return;
    galleryShown = visible;
    gallery.classList.toggle('hidden', !visible);
    if (visible) {
      // Force reflow so the fade/slide transition runs when the class is added.
      void gallery.offsetWidth;
      gallery.classList.add('show');
    } else {
      gallery.classList.remove('show');
      gallery.classList.add('hidden');
    }
  }

  function updateCaption(T, lang, subtitles) {
    let cue = null;
    for (const c of subtitles) {
      if (T >= c.start && T <= c.end) {
        cue = c;
        break;
      }
    }
    const text = cue ? cue[lang] || cue.zh : '';
    const key = cue ? `${cue.id}|${lang}` : '';
    if (key !== lastCaptionKey) {
      lastCaptionKey = key;
      if (cue) capText.textContent = text;
    }
    const show = !!cue && T >= cue.start + 0.02 && T <= cue.end - 0.02;
    if (show !== lastCaptionShown) {
      lastCaptionShown = show;
      capBox.classList.toggle('show', show);
    }
  }

  function updateStamp(T, chapter, localT, lang, clean) {
    let show = false;
    let from = 0.35;
    let to = 2.65;
    if (chapter.id === 'prologue') {
      from = 2.95;
      to = 5.15;
    } else if (chapter.id === 'agi') {
      from = 0.45;
      to = 2.5;
    }
    if (!clean && localT >= from && localT <= to) show = true;
    const key = `${chapter.index}|${lang}|${show ? '1' : '0'}`;
    if (key !== lastStampKey) {
      lastStampKey = key;
      stampIndex.textContent = `0${chapter.index + 1}`;
      stampText.textContent = lang === 'en' ? chapter.en : chapter.zh;
    }
    if (show !== lastStampShown) {
      lastStampShown = show;
      stamp.classList.toggle('hidden', false);
      stamp.classList.toggle('show', show);
    }
  }

  function update(state) {
    const { T, dt, playing, lang, currency, clean, chapter, localT, audio, subtitles, galleryActive, puzzleActive } = state;
    applyLanguage(lang);
    applyCurrency(currency);

    // Idle fade
    if (playing && !clean && !galleryActive && !puzzleActive && !hoverControls && !dragging) {
      idle += dt;
    } else {
      idle = 0;
    }
    const hideHud = playing && idle > 2.0 && !clean && !galleryActive && !puzzleActive;
    setHudHidden(hideHud);
    stage.classList.toggle('idle-cursor', hideHud);

    // Play icon
    if (lastPlaying !== playing) {
      lastPlaying = playing;
      iconPlay.classList.toggle('hidden', playing);
      iconPause.classList.toggle('hidden', !playing);
      btnPlay.title = playing ? t('pause', lang) : t('play', lang);
    }

    // Sound / voice / bgm labels
    const soundOn = !!audio.soundOn;
    const soundKey = `${soundOn}|${!!audio.unlocked}|${lang}`;
    if (lastSoundOn !== soundKey) {
      lastSoundOn = soundKey;
      btnSound.classList.toggle('on', soundOn);
      btnSound.title = soundOn
        ? (lang === 'en' ? 'Mute all' : '静音')
        : audio.unlocked
          ? t('soundOn', lang)
          : t('soundHint', lang);
    }
    soundLabel.textContent = soundOn ? t('soundOn', lang) : audio.unlocked ? t('soundMuted', lang) : t('soundOff', lang);
    if (lastVoiceOn !== audio.voiceOn) {
      lastVoiceOn = audio.voiceOn;
      btnVoice.classList.toggle('off', !audio.voiceOn);
      voiceLabel.textContent = audio.voiceOn ? t('voiceOn', lang) : t('voiceOff', lang);
    }
    if (lastBgmOn !== audio.bgmOn) {
      lastBgmOn = audio.bgmOn;
      btnBgm.classList.toggle('off', !audio.bgmOn);
      bgmLabel.textContent = audio.bgmOn ? t('bgmOn', lang) : t('bgmOff', lang);
    }

    // Progress
    const ratio = clamp(T / DURATION, 0, 1);
    const pct = `${(ratio * 100).toFixed(3)}%`;
    fill.style.width = pct;
    handle.style.left = pct;
    timeCur.textContent = formatClock(T);
    timeDur.textContent = formatClock(DURATION);
    progressChapter.textContent = lang === 'en' ? chapter.en : chapter.zh;
    track.setAttribute('aria-valuenow', T.toFixed(2));
    track.setAttribute('aria-valuetext', `${formatClock(T)} / ${formatClock(DURATION)}`);

    if (lastActiveChapter !== chapter.index || tickEls.length !== CHAPTERS.length) {
      lastActiveChapter = chapter.index;
      tickEls.forEach((el, i) => {
        el.classList.toggle('active', i === chapter.index);
        el.classList.toggle('passed', i < chapter.index);
      });
    }

    updateCaption(T, lang, subtitles);
    updateStamp(T, chapter, localT, lang, clean);

    // Gallery visibility
    setGalleryVisible(!!galleryActive);
    galleryHint.classList.toggle('hidden', !!puzzleActive);
  }

  function hideLoading() {
    loading.classList.add('done');
  }

  function showFatal(message) {
    const el = document.getElementById('fatal');
    el.textContent = message;
    el.classList.remove('hidden');
    loading.classList.add('done');
  }

  buildTicks('zh');
  updateGalleryText();

  return {
    update,
    setPosterUrls,
    setDownloadState,
    hideLoading,
    showFatal,
    resetIdle,
    setHudHidden,
    get galleryShown() {
      return galleryShown;
    },
  };
}

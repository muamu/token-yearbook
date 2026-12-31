// Hidden interactive mode (?mode=interactive): four light puzzles with auto-pass.
// Cinema mode never instantiates a panel and always reports solved.

import { t } from '../core/i18n.js';
import { clamp } from '../core/timeline.js';

const PUZZLE_CHAPTERS = ['blackhole', 'galaxy', 'ocean', 'clockwork'];

export function createPuzzleUI({ onSolved } = {}) {
  const layer = document.getElementById('puzzle-layer');
  let chapterId = null;
  let solved = false;
  let solvedAtLocal = -1;
  let active = false;
  let idle = 0;
  let slowmo = false;
  let panel = null;
  let lang = 'zh';
  let localT = 0;
  let titleEl, hintEl, autoEl, enterEl, idleEl, flashEl, countEl, badgeEl;
  let cleanup = null;

  function clearPanel() {
    if (cleanup) {
      try {
        cleanup();
      } catch (_) {}
      cleanup = null;
    }
    layer.innerHTML = '';
    layer.classList.add('hidden');
    panel = null;
    titleEl = hintEl = autoEl = enterEl = idleEl = flashEl = countEl = badgeEl = null;
  }

  function applyTexts() {
    if (!panel) return;
    const titleKey = `puzzle_${chapterId}_title`;
    const hintKey = `puzzle_${chapterId}_hint`;
    titleEl.textContent = t(titleKey, lang);
    hintEl.textContent = t(hintKey, lang);
    autoEl.textContent = t('puzzle_auto', lang);
    enterEl.textContent = `Enter · ${t('puzzle_enter', lang)}`;
    idleEl.textContent = t('puzzle_idle', lang);
    if (flashEl) flashEl.textContent = t('puzzle_solved', lang);
    const idx = PUZZLE_CHAPTERS.indexOf(chapterId) + 1;
    countEl.textContent = `0${idx} / 04`;
    badgeEl.textContent = 'INTERACTIVE';
  }

  function makePanel(ch, idx) {
    clearPanel();
    panel = document.createElement('div');
    panel.className = 'puzzle-panel';
    panel.innerHTML = `
      <div class="pz-top"><span class="pz-badge">INTERACTIVE</span><span class="pz-count">0${idx} / 04</span></div>
      <div class="pz-title"></div>
      <p class="pz-hint"></p>
      <div class="pz-stage"></div>
      <div class="pz-actions">
        <button type="button" class="pz-auto"></button>
        <span class="pz-enter"></span>
      </div>
      <div class="pz-idle-tip"></div>
    `;
    layer.appendChild(panel);
    layer.classList.remove('hidden');
    titleEl = panel.querySelector('.pz-title');
    hintEl = panel.querySelector('.pz-hint');
    autoEl = panel.querySelector('.pz-auto');
    enterEl = panel.querySelector('.pz-enter');
    idleEl = panel.querySelector('.pz-idle-tip');
    countEl = panel.querySelector('.pz-count');
    badgeEl = panel.querySelector('.pz-badge');
    autoEl.addEventListener('click', (e) => {
      e.stopPropagation();
      solve('auto');
    });
    const resetIdle = () => {
      idle = 0;
      slowmo = false;
      panel?.classList.remove('idle');
    };
    panel.addEventListener('pointerdown', resetIdle);
    panel.addEventListener('pointermove', resetIdle);
    const stage = panel.querySelector('.pz-stage');
    buildStage(ch.id, stage, resetIdle);
    applyTexts();
    requestAnimationFrame(() => panel?.classList.add('show'));
  }

  function buildStage(id, stage, resetIdle) {
    if (id === 'blackhole') {
      stage.innerHTML = `<div class="pz-bh-target"></div><div class="pz-reticle" style="left:30%;top:64%">
        <svg viewBox="0 0 42 42" width="42" height="42" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="21" cy="21" r="11"/><path d="M21 2v11M21 29v11M2 21h11M29 21h11"/><circle cx="21" cy="21" r="2.4" fill="currentColor" stroke="none"/>
        </svg></div>`;
      const ret = stage.querySelector('.pz-reticle');
      let drag = false;
      const updatePos = (e) => {
        const r = stage.getBoundingClientRect();
        const x = clamp(((e.clientX - r.left) / r.width) * 100, 4, 96);
        const y = clamp(((e.clientY - r.top) / r.height) * 100, 6, 94);
        ret.style.left = `${x}%`;
        ret.style.top = `${y}%`;
        const dx = ((x - 50) / 100) * r.width;
        const dy = ((y - 50) / 100) * r.height;
        const ok = Math.hypot(dx, dy) < Math.max(20, r.height * 0.14);
        ret.classList.toggle('ok', ok);
        if (ok) solve('align');
      };
      ret.addEventListener('pointerdown', (e) => {
        drag = true;
        resetIdle();
        try {
          ret.setPointerCapture(e.pointerId);
        } catch (_) {}
        e.preventDefault();
      });
      ret.addEventListener('pointermove', (e) => {
        if (!drag) return;
        resetIdle();
        updatePos(e);
      });
      const up = (e) => {
        drag = false;
        try {
          ret.releasePointerCapture(e.pointerId);
        } catch (_) {}
      };
      ret.addEventListener('pointerup', up);
      ret.addEventListener('pointercancel', up);
    } else if (id === 'galaxy') {
      const pts = [
        [24, 34],
        [72, 28],
        [52, 74],
      ];
      stage.innerHTML = `<svg class="pz-lines" viewBox="0 0 100 100" preserveAspectRatio="none"></svg>` +
        pts.map((p, i) => `<button type="button" class="pz-star" data-i="${i}" style="left:${p[0]}%;top:${p[1]}%"></button>`).join('');
      const lit = [];
      const svg = stage.querySelector('.pz-lines');
      stage.querySelectorAll('.pz-star').forEach((b) => {
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          resetIdle();
          const i = Number(b.dataset.i);
          if (lit.includes(i)) return;
          lit.push(i);
          b.classList.add('lit');
          if (lit.length >= 2) {
            const d = lit.map((k, j) => `${j === 0 ? 'M' : 'L'} ${pts[k][0]} ${pts[k][1]}`).join(' ');
            svg.innerHTML = `<path d="${d}" fill="none" stroke="#ffbe5c" stroke-width="1.2" vector-effect="non-scaling-stroke" stroke-linecap="round" opacity="0.85"/>`;
          }
          if (lit.length === 3) solve('link');
        });
      });
    } else if (id === 'ocean') {
      stage.innerHTML = `<div class="pz-ring-center"></div>` +
        [136, 98, 60].map((d, i) => `<button type="button" class="pz-ring" data-i="${i}" style="width:${d}px;height:${d}px"></button>`).join('');
      let count = 0;
      stage.querySelectorAll('.pz-ring').forEach((b) => {
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          resetIdle();
          if (b.classList.contains('lit')) return;
          b.classList.add('lit');
          count++;
          if (count === 3) solve('resonate');
        });
      });
    } else if (id === 'clockwork') {
      stage.innerHTML = `
        <div class="pz-gears">
          <div class="pz-gear-wrap"><div class="pz-gear" data-g="0"></div><div class="pz-gear-label" data-l="0">PHASE A</div></div>
          <div class="pz-gear-wrap"><div class="pz-gear" data-g="1"></div><div class="pz-gear-label" data-l="1">PHASE B</div></div>
        </div>
        <div class="pz-sliders">
          <input type="range" min="0" max="100" value="8" data-s="0" aria-label="Phase A" />
          <input type="range" min="0" max="100" value="86" data-s="1" aria-label="Phase B" />
        </div>`;
      const target = [64, 32];
      const vals = [8, 86];
      const gears = [...stage.querySelectorAll('.pz-gear')];
      const labels = [...stage.querySelectorAll('.pz-gear-label')];
      const sliders = [...stage.querySelectorAll('input[type="range"]')];
      const check = () => {
        const ok0 = Math.abs(vals[0] - target[0]) <= 8;
        const ok1 = Math.abs(vals[1] - target[1]) <= 8;
        gears.forEach((g, i) => {
          g.style.transform = `rotate(${vals[i] * 3.6}deg)`;
          g.classList.toggle('aligned', i === 0 ? ok0 : ok1);
        });
        labels[0].textContent = ok0 ? 'PHASE A ✓' : 'PHASE A';
        labels[1].textContent = ok1 ? 'PHASE B ✓' : 'PHASE B';
        if (ok0 && ok1) solve('mesh');
      };
      sliders.forEach((s, i) => {
        s.addEventListener('input', () => {
          resetIdle();
          vals[i] = Number(s.value);
          check();
        });
      });
      check();
    }
  }

  function solve(source) {
    if (!panel || solved || !active) return;
    solved = true;
    solvedAtLocal = localT;
    panel.classList.add('solved');
    const stage = panel.querySelector('.pz-stage');
    if (stage) {
      flashEl = document.createElement('div');
      flashEl.className = 'pz-solved-flash';
      flashEl.textContent = t('puzzle_solved', lang);
      stage.appendChild(flashEl);
    }
    onSolved?.(chapterId, source);
  }

  function reset(nextId) {
    chapterId = nextId;
    solved = false;
    solvedAtLocal = -1;
    active = false;
    idle = 0;
    slowmo = false;
    clearPanel();
  }

  /**
   * state: { localT, chapterId, mode, playing, dt, lang }
   * returns { active, solved, slowmo }
   */
  function update(state) {
    localT = state.localT;
    const prevLang = lang;
    lang = state.lang || 'zh';
    const id = state.chapterId;
    if (id !== chapterId) reset(id);
    const chPuzzle = state.puzzle;
    if (state.mode !== 'interactive' || !chPuzzle || !PUZZLE_CHAPTERS.includes(id)) {
      if (panel) clearPanel();
      active = false;
      solved = true;
      slowmo = false;
      return { active: false, solved: true, slowmo: false };
    }

    const inWindow = localT >= chPuzzle.start && localT < chPuzzle.solveAt + 0.9;
    if (!inWindow) {
      if (panel) clearPanel();
      active = false;
      slowmo = false;
      // Reset when rewinding before the window, keep solved until chapter ends.
      if (localT < chPuzzle.start - 0.05) solved = false;
      return { active: false, solved: localT >= chPuzzle.solveAt, slowmo: false };
    }

    if (!panel && localT >= chPuzzle.start && !solved) {
      const idx = PUZZLE_CHAPTERS.indexOf(id) + 1;
      makePanel({ id }, idx);
      active = true;
      idle = 0;
      slowmo = false;
    }
    if (!panel) {
      active = false;
      return { active: false, solved: true, slowmo: false };
    }

    if (prevLang !== lang) applyTexts();

    if (!solved) {
      if (state.playing) idle += state.dt || 0;
      if (idle > 6 && !slowmo) {
        slowmo = true;
        panel.classList.add('idle');
      }
      if (localT >= chPuzzle.solveAt) solve('timeline');
    } else {
      // Keep the solved flash for a short beat, then get out of the picture.
      const elapsed = localT - solvedAtLocal;
      if (elapsed > 0.55 || localT >= chPuzzle.solveAt + 0.55) {
        clearPanel();
        active = false;
        slowmo = false;
      }
    }
    return { active, solved, slowmo };
  }

  function handleEnter() {
    if (panel && active && !solved) {
      solve('enter');
      return true;
    }
    return false;
  }

  return {
    update,
    solve,
    handleEnter,
    get active() {
      return active;
    },
    get solved() {
      return solved;
    },
    get slowmo() {
      return slowmo;
    },
  };
}

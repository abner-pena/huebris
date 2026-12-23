/**
 * Huebris — Main Studio Application Controller
 * Coordinates Daily 4, Daily Archive, Practice Studio (Free / Custom HEX & Photo / 60s Sprint),
 * Swatch Book, Stats & Color DNA, Accessibility, Keyboard Shortcuts, and Share Cards.
 */

import {
  PIGMENTS,
  PIGMENT_MAP,
  formatDropAmount,
  getNormalizedRatios,
  getTotalDrops,
  mixPigments,
} from './pigmentEngine.js';
import {
  computeCoaching,
  deltaEHex,
  getDailyRank,
  getScoreTier,
  hexToLab,
  isLightColor,
  rgbToHex,
  scoreFromDeltaE,
} from './colorMath.js';
import {
  ROUND_TIERS,
  formatCountdown,
  formatDateDisplay,
  formatShortDate,
  generateDailyPuzzle,
  generatePracticeColor,
  getArchiveDateList,
  getMsUntilLocalMidnight,
  getRecipePigmentIds,
  getTodayDateStr,
} from './dailyGenerator.js';
import {
  exportSaveCode,
  getDailyRun,
  getDailyStatsSummary,
  getDisplayStreak,
  getSettings,
  importSaveCode,
  loadState,
  recordDailyRound,
  recordPracticeMix,
  recordSprintScore,
  resetAllProgress,
  updateSettings,
} from './storage.js';
import {
  playComplete,
  playDrop,
  playReveal,
  playSwirl,
  playUndo,
  setSoundEnabled,
} from './sound.js';
import { MixingBowlCanvas } from './canvasBowl.js';
import { buildShareText, renderStudioCardPng } from './shareCard.js';

// Expose clean read-only verification helpers for automated QA
window.__HuebrisDebug = {
  PIGMENTS,
  mixPigments,
  deltaEHex,
  scoreFromDeltaE,
  generateDailyPuzzle,
  getTodayDateStr,
};

// ==================== APPLICATION STATE ====================
const state = {
  view: 'daily', // 'daily' | 'archive' | 'practice'
  activeDailyDate: getTodayDateStr(),
  isArchivePlay: false,
  dailyPuzzle: null,
  dailyRoundIdx: 0,
  masterEye: false,

  // Practice sub-mode state
  practiceSubMode: 'free', // 'free' | 'custom' | 'sprint'
  practiceDifficulty: 'standard', // 'warmup' | 'standard' | 'master'
  practiceCompareLive: false,
  practiceTarget: null,

  // 60s Sprint state
  sprintActive: false,
  sprintTimeLeft: 60,
  sprintTotalScore: 0,
  sprintMatched: 0,
  sprintInterval: null,

  // Current round mixing state (strictly isolated per round & mode)
  drops: {},
  dropHistory: [], // stack of { pigmentId, amount } or { type: 'tossHalf', prevDrops }
  halfDropMode: false,
  hintActive: false,
  roundLocked: false,
  lastReveal: null,
  undoClearSnapshot: null,
};

let bowl = null;
let countdownInterval = null;
let pendingResetConfirm = false;

// ==================== DOM REFERENCES ====================
const dom = {
  viewStudio: document.getElementById('viewStudio'),
  viewSummary: document.getElementById('viewSummary'),
  viewArchive: document.getElementById('viewArchive'),
  studioContextBar: document.getElementById('studioContextBar'),
  customTargetBar: document.getElementById('customTargetBar'),
  customColorPicker: document.getElementById('customColorPicker'),
  customHexInput: document.getElementById('customHexInput'),
  btnApplyHex: document.getElementById('btnApplyHex'),
  photoUploadInput: document.getElementById('photoUploadInput'),
  photoSamplerWrap: document.getElementById('photoSamplerWrap'),
  photoSamplerCanvas: document.getElementById('photoSamplerCanvas'),
  sprintBar: document.getElementById('sprintBar'),
  sprintTimer: document.getElementById('sprintTimer'),
  sprintScore: document.getElementById('sprintScore'),
  sprintCount: document.getElementById('sprintCount'),
  sprintBest: document.getElementById('sprintBest'),
  btnSprintStart: document.getElementById('btnSprintStart'),

  swatchTarget: document.getElementById('swatchTarget'),
  swatchTargetTag: document.getElementById('swatchTargetTag'),
  swatchYours: document.getElementById('swatchYours'),
  targetName: document.getElementById('targetName'),
  targetSub: document.getElementById('targetSub'),
  hexReadout: document.getElementById('hexReadout'),
  assistMeters: document.getElementById('assistMeters'),

  revealCard: document.getElementById('revealCard'),
  revealScore: document.getElementById('revealScore'),
  revealTier: document.getElementById('revealTier'),
  revealDe: document.getElementById('revealDe'),
  revealCoaching: document.getElementById('revealCoaching'),
  revealFix: document.getElementById('revealFix'),
  recipeCompare: document.getElementById('recipeCompare'),
  revealActions: document.getElementById('revealActions'),

  ratioTotal: document.getElementById('ratioTotal'),
  ratioBar: document.getElementById('ratioBar'),
  ratioPills: document.getElementById('ratioPills'),

  mixingBowlCanvas: document.getElementById('mixingBowlCanvas'),
  bowlCaption: document.getElementById('bowlCaption'),
  pigmentsGrid: document.getElementById('pigmentsGrid'),

  btnUndo: document.getElementById('btnUndo'),
  btnHalfDrop: document.getElementById('btnHalfDrop'),
  btnTossHalf: document.getElementById('btnTossHalf'),
  btnClear: document.getElementById('btnClear'),
  btnHint: document.getElementById('btnHint'),
  btnSwirl: document.getElementById('btnSwirl'),
  btnLockIn: document.getElementById('btnLockIn'),

  navDaily: document.getElementById('navDaily'),
  navArchive: document.getElementById('navArchive'),
  navPractice: document.getElementById('navPractice'),
  brandBtn: document.getElementById('brandBtn'),
  btnGrayMode: document.getElementById('btnGrayMode'),
  btnSwatchBook: document.getElementById('btnSwatchBook'),
  btnStats: document.getElementById('btnStats'),
  btnSettings: document.getElementById('btnSettings'),
  btnHelp: document.getElementById('btnHelp'),

  toastContainer: document.getElementById('toastContainer'),
  modalBackdrop: document.getElementById('modalBackdrop'),
  modalTitle: document.getElementById('modalTitle'),
  modalBody: document.getElementById('modalBody'),
  btnCloseModal: document.getElementById('btnCloseModal'),
};

// ==================== INITIALIZATION ====================
function init() {
  loadState();
  applySettingsToDom();

  bowl = new MixingBowlCanvas(dom.mixingBowlCanvas, {
    onStirProgress: () => {
      updateAssistMeters();
      updatePracticeLiveCompare();
    },
    onSwirlComplete: () => {
      updateBowlCaption();
      updateAssistMeters();
      updatePracticeLiveCompare();
      updateControlStates();
    },
  });
  syncBowlAppearance();

  buildPigmentButtons();
  bindEvents();

  // Launch straight into Today's Daily (no extra splash screen to click past)
  openDailyDate(getTodayDateStr(), false);
}

function applySettingsToDom() {
  const s = getSettings();
  document.body.dataset.theme = s.theme;
  document.body.classList.toggle('neutral-gray-mode', Boolean(s.neutralGrayMode));
  document.body.classList.toggle('cb-symbols', Boolean(s.colorblindSymbols));
  dom.btnGrayMode.classList.toggle('is-active', Boolean(s.neutralGrayMode));
  dom.btnGrayMode.setAttribute('aria-pressed', String(Boolean(s.neutralGrayMode)));
  setSoundEnabled(s.sound);
  syncBowlAppearance();
}

function syncBowlAppearance() {
  if (!bowl) return;
  const s = getSettings();
  bowl.setAppearance({
    theme: s.theme,
    reducedMotion: s.reducedMotion,
    isBlindMode: state.view === 'daily' && state.masterEye,
    isLocked: state.roundLocked,
  });
}

// ==================== TOAST NOTIFICATIONS ====================
function showToast(message, { actionLabel, onAction, duration = 3200 } = {}) {
  const toast = document.createElement('div');
  toast.className = 'toast';
  const span = document.createElement('span');
  span.textContent = message;
  toast.appendChild(span);

  if (actionLabel && onAction) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-action';
    btn.textContent = actionLabel;
    btn.addEventListener('click', () => {
      onAction();
      toast.remove();
    });
    toast.appendChild(btn);
  }

  dom.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, duration);
}

// ==================== VIEW & MODE SWITCHING ====================
function setActiveNav(viewKey) {
  [dom.navDaily, dom.navArchive, dom.navPractice].forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.view === viewKey);
  });
}

function stopSprintIfRunning() {
  if (state.sprintInterval) {
    clearInterval(state.sprintInterval);
    state.sprintInterval = null;
  }
  state.sprintActive = false;
}

function openDailyDate(dateStr, isArchive = false) {
  stopSprintIfRunning();
  state.view = 'daily';
  state.activeDailyDate = dateStr;
  state.isArchivePlay = isArchive;
  state.dailyPuzzle = generateDailyPuzzle(dateStr);

  setActiveNav(isArchive ? 'archive' : 'daily');
  dom.viewArchive.classList.add('is-hidden');
  dom.customTargetBar.classList.add('is-hidden');
  dom.sprintBar.classList.add('is-hidden');

  const savedRun = getDailyRun(dateStr);
  if (savedRun && savedRun.completed) {
    renderDailySummary(savedRun, state.dailyPuzzle);
    return;
  }

  // Resume mid-daily progress cleanly if some rounds were already completed
  state.masterEye = savedRun ? Boolean(savedRun.masterEye) : false;
  const nextRoundIdx = savedRun ? Math.min(3, savedRun.rounds.length) : 0;
  state.dailyRoundIdx = nextRoundIdx;

  dom.viewSummary.classList.add('is-hidden');
  dom.viewStudio.classList.remove('is-hidden');
  resetCurrentMixingState();
  renderCurrentStudio();
}

function openArchiveView() {
  stopSprintIfRunning();
  state.view = 'archive';
  setActiveNav('archive');
  dom.viewStudio.classList.add('is-hidden');
  dom.viewSummary.classList.add('is-hidden');
  dom.viewArchive.classList.remove('is-hidden');
  renderArchiveView();
}

function openPracticeView(subMode = state.practiceSubMode, presetTarget = null) {
  stopSprintIfRunning();
  state.view = 'practice';
  state.practiceSubMode = subMode;
  setActiveNav('practice');
  dom.viewArchive.classList.add('is-hidden');
  dom.viewSummary.classList.add('is-hidden');
  dom.viewStudio.classList.remove('is-hidden');

  if (presetTarget) {
    state.practiceTarget = presetTarget;
  } else if (subMode === 'custom') {
    const hex = normalizeHexInput(dom.customHexInput.value) || '#3E8E7E';
    state.practiceTarget = { hex, name: `Custom ${hex}`, recipe: null, difficulty: 'custom' };
  } else {
    state.practiceTarget = generatePracticeColor(state.practiceDifficulty);
  }

  dom.customTargetBar.classList.toggle('is-hidden', subMode !== 'custom');
  dom.sprintBar.classList.toggle('is-hidden', subMode !== 'sprint');
  if (subMode === 'sprint') {
    resetSprintDisplay();
  }

  resetCurrentMixingState();
  renderCurrentStudio();
}

function getActiveTarget() {
  if (state.view === 'daily') {
    return state.dailyPuzzle.rounds[state.dailyRoundIdx];
  }
  return state.practiceTarget;
}

// ==================== MIXING STATE & CONTROLS ====================
function resetCurrentMixingState() {
  state.drops = {};
  state.dropHistory = [];
  state.hintActive = false;
  state.roundLocked = false;
  state.lastReveal = null;
  state.undoClearSnapshot = null;

  syncBowlAppearance();
  bowl.syncState({ totalDrops: 0, targetMixedHex: null });
  dom.revealCard.classList.add('is-hidden');
  dom.swatchYours.classList.add('is-hidden');
  clearHintGlow();
  renderPigmentCounts();
  renderRatioStrip();
  updateControlStates();
  updateBowlCaption();
}

function addPigmentDrop(pigmentId) {
  if (state.roundLocked) return;
  if (state.view === 'practice' && state.practiceSubMode === 'sprint' && !state.sprintActive) {
    startSprint();
  }

  const amount = state.halfDropMode ? 0.5 : 1;
  const currentTotal = getTotalDrops(state.drops);
  if (currentTotal + amount > 30) {
    showToast('Dish is full (30 drops max) — use Toss ½ to make room.');
    return;
  }

  state.drops[pigmentId] = Math.round(((state.drops[pigmentId] || 0) + amount) * 10) / 10;
  state.dropHistory.push({ type: 'add', pigmentId, amount });
  state.undoClearSnapshot = null;

  const mixed = mixPigments(state.drops);
  bowl.addDrop(PIGMENT_MAP[pigmentId], amount, mixed.hex, mixed.totalDrops);
  playDrop(state.halfDropMode);

  renderPigmentCounts();
  renderRatioStrip();
  updateControlStates();
  updateBowlCaption();
  updateAssistMeters();
  updatePracticeLiveCompare();
}

function undoLastDrop() {
  if (state.roundLocked || state.dropHistory.length === 0) return;
  const last = state.dropHistory.pop();

  if (last.type === 'tossHalf') {
    state.drops = { ...last.prevDrops };
  } else {
    const next = Math.round(((state.drops[last.pigmentId] || 0) - last.amount) * 10) / 10;
    if (next <= 0) delete state.drops[last.pigmentId];
    else state.drops[last.pigmentId] = next;
  }

  const mixed = mixPigments(state.drops);
  bowl.syncState({
    totalDrops: mixed ? mixed.totalDrops : 0,
    targetMixedHex: mixed ? mixed.hex : null,
    alreadyMixed: !bowl.hasUnswirledPaint(),
  });
  playUndo();

  renderPigmentCounts();
  renderRatioStrip();
  updateControlStates();
  updateBowlCaption();
  updateAssistMeters();
  updatePracticeLiveCompare();
}

function tossHalfMix() {
  if (state.roundLocked) return;
  const total = getTotalDrops(state.drops);
  if (total < 1) return;

  const prevDrops = { ...state.drops };
  const nextDrops = {};
  for (const [id, amt] of Object.entries(state.drops)) {
    if (amt <= 0) continue;
    // Keep proportions accurate to 0.5 drop resolution (min 0.5 if present)
    const halved = Math.max(0.5, Math.round((amt / 2) * 2) / 2);
    nextDrops[id] = halved;
  }

  state.dropHistory.push({ type: 'tossHalf', prevDrops });
  state.drops = nextDrops;

  const mixed = mixPigments(state.drops);
  bowl.syncState({
    totalDrops: mixed ? mixed.totalDrops : 0,
    targetMixedHex: mixed ? mixed.hex : null,
    alreadyMixed: true,
  });
  playUndo();

  renderPigmentCounts();
  renderRatioStrip();
  updateControlStates();
  updateBowlCaption();
  showToast('Tossed half the dish — ratios preserved.');
}

function clearDish() {
  if (state.roundLocked) return;
  const total = getTotalDrops(state.drops);
  if (total <= 0) return;

  const snapshot = {
    drops: { ...state.drops },
    history: [...state.dropHistory],
  };
  state.undoClearSnapshot = snapshot;
  state.drops = {};
  state.dropHistory = [];

  bowl.syncState({ totalDrops: 0, targetMixedHex: null });
  playUndo();
  renderPigmentCounts();
  renderRatioStrip();
  updateControlStates();
  updateBowlCaption();
  updateAssistMeters();
  updatePracticeLiveCompare();

  showToast('Dish cleared.', {
    actionLabel: 'Undo',
    duration: 5000,
    onAction: () => {
      if (state.roundLocked || !state.undoClearSnapshot) return;
      state.drops = { ...state.undoClearSnapshot.drops };
      state.dropHistory = [...state.undoClearSnapshot.history];
      state.undoClearSnapshot = null;
      const mixed = mixPigments(state.drops);
      bowl.syncState({
        totalDrops: mixed ? mixed.totalDrops : 0,
        targetMixedHex: mixed ? mixed.hex : null,
        alreadyMixed: true,
      });
      renderPigmentCounts();
      renderRatioStrip();
      updateControlStates();
      updateBowlCaption();
      updateAssistMeters();
      updatePracticeLiveCompare();
    },
  });
}

function toggleHalfDrop() {
  state.halfDropMode = !state.halfDropMode;
  dom.btnHalfDrop.classList.toggle('is-active', state.halfDropMode);
  dom.btnHalfDrop.setAttribute('aria-pressed', String(state.halfDropMode));
}

function triggerHint() {
  if (state.roundLocked) return;
  const target = getActiveTarget();
  if (!target || !target.recipe) {
    showToast('Hints are available for studio recipe targets.');
    return;
  }
  state.hintActive = true;
  const ids = getRecipePigmentIds(target.recipe);
  dom.pigmentsGrid.querySelectorAll('.pigment-btn').forEach((btn) => {
    btn.classList.toggle('is-hinted', ids.includes(btn.dataset.pigment));
  });
  showToast(`Glowing pigments are in ${target.name}.`);
}

function clearHintGlow() {
  dom.pigmentsGrid.querySelectorAll('.pigment-btn').forEach((btn) => {
    btn.classList.remove('is-hinted');
  });
}

async function handleSwirlClick() {
  if (state.roundLocked || getTotalDrops(state.drops) <= 0) return;
  playSwirl();
  await bowl.triggerSwirl(880);
  updateBowlCaption();
  updateAssistMeters();
  updatePracticeLiveCompare();
}

async function handleLockIn() {
  if (state.roundLocked) return;
  const mixed = mixPigments(state.drops);
  if (!mixed) return;

  // Disable buttons during brief swirl-to-lock transition
  dom.btnLockIn.disabled = true;
  dom.btnSwirl.disabled = true;

  if (bowl.hasUnswirledPaint()) {
    playSwirl();
    await bowl.triggerSwirl(520);
  }

  state.roundLocked = true;
  syncBowlAppearance();
  bowl.syncState({ totalDrops: mixed.totalDrops, targetMixedHex: mixed.hex, alreadyMixed: true });

  const target = getActiveTarget();
  const de = deltaEHex(mixed.hex, target.hex);
  const score = scoreFromDeltaE(de);
  const tier = getScoreTier(score);
  const coaching = computeCoaching(state.drops, mixed.hex, target.hex, mixPigments);

  playReveal(score);

  // Reveal seamless zero-gap edge-to-edge split comparison
  dom.swatchYours.style.backgroundColor = mixed.hex;
  dom.swatchYours.classList.remove('is-hidden');
  dom.hexReadout.textContent = `${target.hex} → ${mixed.hex}`;

  // Persist result depending on mode
  let dailyRunRef = null;
  if (state.view === 'daily') {
    const isLiveDaily = !state.isArchivePlay && state.activeDailyDate === getTodayDateStr();
    const { run, streakEvent } = recordDailyRound(state.activeDailyDate, {
      isLiveDaily,
      masterEye: state.masterEye,
      roundResult: {
        roundIndex: state.dailyRoundIdx,
        puzzleNumber: state.dailyPuzzle.puzzleNumber,
        targetHex: target.hex,
        targetName: target.name,
        targetRecipe: target.recipe,
        userHex: mixed.hex,
        userDrops: { ...state.drops },
        score,
        deltaE: Math.round(de * 100) / 100,
        hintUsed: state.hintActive,
        completedAt: Date.now(),
      },
    });
    dailyRunRef = run;

    if (streakEvent && streakEvent.shieldUsed) {
      showToast('🛡️ Streak Shield protected your streak!', { duration: 4500 });
    } else if (streakEvent && streakEvent.shieldEarned) {
      showToast('🛡️ 5-day streak milestone! Earned a Streak Shield.', { duration: 4500 });
    }
    if (run.completed) {
      playComplete();
    }
    renderStudioContextBar();
  } else if (state.view === 'practice') {
    recordPracticeMix({
      userHex: mixed.hex,
      targetHex: target.hex,
      targetName: target.name,
      targetRecipe: target.recipe,
      score,
    });
    if (state.practiceSubMode === 'sprint' && state.sprintActive) {
      state.sprintTotalScore = Math.round((state.sprintTotalScore + score) * 10) / 10;
      state.sprintMatched += 1;
      dom.sprintScore.textContent = state.sprintTotalScore.toFixed(1);
      dom.sprintCount.textContent = String(state.sprintMatched);
      // Fast-advance to next color in 60s Sprint
      showToast(`${score.toFixed(1)}% · ${tier.label}`, { duration: 1300 });
      state.practiceTarget = generatePracticeColor('standard');
      resetCurrentMixingState();
      renderCurrentStudio();
      return;
    }
    renderStudioContextBar();
  }

  // Render in-place Reveal & Coaching panel
  dom.revealScore.textContent = `${score.toFixed(1)}%`;
  dom.revealTier.textContent = tier.label;
  dom.revealDe.textContent = `ΔE ${de.toFixed(2)}`;
  dom.revealCoaching.textContent = coaching.summary;

  if (coaching.bestFix) {
    dom.revealFix.textContent = coaching.bestFix.text;
    dom.revealFix.classList.remove('is-hidden');
  } else {
    dom.revealFix.classList.add('is-hidden');
  }

  renderRecipeComparison(target.recipe, state.drops);
  renderRevealActions(target, dailyRunRef);

  dom.revealCard.classList.remove('is-hidden');
  updateControlStates();
  updateBowlCaption();
}

function renderRecipeComparison(targetRecipe, userDrops) {
  const buildChips = (dropsMap) => {
    if (!dropsMap) return '<span class="ratio-empty">Custom target (no preset recipe)</span>';
    const ratios = getNormalizedRatios(dropsMap);
    if (ratios.length === 0) return '<span class="ratio-empty">—</span>';
    return ratios
      .map(
        (r) =>
          `<span class="recipe-chip"><span class="chip-dot" style="background:${r.pigment.hex}"></span>${formatDropAmount(r.amount)} ${r.pigment.name}</span>`
      )
      .join('');
  };

  dom.recipeCompare.innerHTML = `
    <div>
      <div class="recipe-col-title">Target Recipe</div>
      <div class="recipe-chips">${buildChips(targetRecipe)}</div>
    </div>
    <div>
      <div class="recipe-col-title">Your Mix</div>
      <div class="recipe-chips">${buildChips(userDrops)}</div>
    </div>
  `;
}

function renderRevealActions(target, dailyRun) {
  dom.revealActions.innerHTML = '';

  if (state.view === 'daily') {
    const isLast = state.dailyRoundIdx >= 3 || (dailyRun && dailyRun.completed);
    const primaryBtn = document.createElement('button');
    primaryBtn.type = 'button';
    primaryBtn.className = 'btn btn-primary';
    primaryBtn.id = 'btnNextRound';
    primaryBtn.textContent = isLast ? 'View Daily Summary →' : `Next Color (${state.dailyRoundIdx + 2} of 4) →`;
    primaryBtn.addEventListener('click', () => {
      if (isLast) {
        renderDailySummary(getDailyRun(state.activeDailyDate), state.dailyPuzzle);
      } else {
        state.dailyRoundIdx += 1;
        resetCurrentMixingState();
        renderCurrentStudio();
      }
    });
    dom.revealActions.appendChild(primaryBtn);

    const practiceBtn = document.createElement('button');
    practiceBtn.type = 'button';
    practiceBtn.className = 'btn btn-ghost btn-sm';
    practiceBtn.textContent = 'Practice This Shade';
    practiceBtn.addEventListener('click', () => {
      openPracticeView('free', {
        hex: target.hex,
        name: target.name,
        recipe: target.recipe,
        difficulty: 'custom',
      });
    });
    dom.revealActions.appendChild(practiceBtn);
  } else {
    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'btn btn-secondary btn-sm';
    retryBtn.textContent = 'Try Again';
    retryBtn.addEventListener('click', () => {
      resetCurrentMixingState();
      renderCurrentStudio();
    });
    dom.revealActions.appendChild(retryBtn);

    if (state.practiceSubMode !== 'custom') {
      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'btn btn-primary';
      nextBtn.textContent = 'New Color →';
      nextBtn.addEventListener('click', () => {
        state.practiceTarget = generatePracticeColor(state.practiceDifficulty);
        resetCurrentMixingState();
        renderCurrentStudio();
      });
      dom.revealActions.appendChild(nextBtn);
    }
  }
}

// ==================== STUDIO RENDERING ====================
function buildPigmentButtons() {
  dom.pigmentsGrid.innerHTML = '';
  PIGMENTS.forEach((p) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pigment-btn';
    btn.dataset.pigment = p.id;
    btn.title = `${p.name} (${p.artistName}) — Press ${p.key}`;
    const symbolColor = isLightColor(p.hex) ? '#1F1E1B' : '#FFFFFF';
    btn.innerHTML = `
      <span class="pigment-key">${p.key}</span>
      <span class="pigment-well" style="background:${p.hex};color:${symbolColor}">
        <span class="pigment-symbol" aria-hidden="true">${p.symbol}</span>
      </span>
      <span class="pigment-name">${p.name}</span>
      <span class="pigment-artist">${p.artistName}</span>
      <span class="pigment-count is-hidden">0</span>
    `;
    btn.addEventListener('click', () => addPigmentDrop(p.id));
    dom.pigmentsGrid.appendChild(btn);
  });
}

function renderPigmentCounts() {
  dom.pigmentsGrid.querySelectorAll('.pigment-btn').forEach((btn) => {
    const id = btn.dataset.pigment;
    const amt = state.drops[id] || 0;
    const badge = btn.querySelector('.pigment-count');
    if (amt > 0) {
      badge.textContent = formatDropAmount(amt);
      badge.classList.remove('is-hidden');
    } else {
      badge.classList.add('is-hidden');
    }
    btn.disabled = state.roundLocked;
  });
}

function renderRatioStrip() {
  const total = getTotalDrops(state.drops);
  dom.ratioTotal.textContent = `${formatDropAmount(total)} ${total === 1 ? 'drop' : 'drops'}`;

  const ratios = getNormalizedRatios(state.drops);
  if (ratios.length === 0) {
    dom.ratioBar.innerHTML = '';
    dom.ratioPills.innerHTML = '<span class="ratio-empty">Pour drops to see live pigment ratios</span>';
    return;
  }

  dom.ratioBar.innerHTML = ratios
    .map(
      (r) =>
        `<div class="ratio-seg" style="width:${(r.amount / total) * 100}%;background:${r.pigment.hex}"></div>`
    )
    .join('');

  dom.ratioPills.innerHTML = ratios
    .map(
      (r) =>
        `<span class="recipe-chip"><span class="chip-dot" style="background:${r.pigment.hex}"></span>${formatDropAmount(r.amount)} ${r.pigment.name} (${r.percent}%)</span>`
    )
    .join('');
}

function renderCurrentStudio() {
  const target = getActiveTarget();
  if (!target) return;

  dom.swatchTarget.style.backgroundColor = target.hex;
  dom.targetName.textContent = target.name;

  if (state.view === 'daily') {
    const tier = ROUND_TIERS[state.dailyRoundIdx];
    dom.targetSub.textContent = `Round ${state.dailyRoundIdx + 1} of 4 · ${tier.label} (${tier.badge})`;
    dom.hexReadout.textContent = state.roundLocked ? dom.hexReadout.textContent : 'HEX hidden';
  } else {
    const diffLabel =
      state.practiceSubMode === 'custom'
        ? 'Custom HEX / Photo Target'
        : state.practiceSubMode === 'sprint'
        ? '60s Color Sprint'
        : `Practice · ${state.practiceDifficulty.charAt(0).toUpperCase() + state.practiceDifficulty.slice(1)}`;
    dom.targetSub.textContent = diffLabel;
    dom.hexReadout.textContent = state.practiceSubMode === 'custom' ? target.hex : 'HEX hidden';
  }

  renderStudioContextBar();
  updateAssistMeters();
  updatePracticeLiveCompare();
  updateControlStates();
  updateBowlCaption();
}

function renderStudioContextBar() {
  if (state.view === 'daily') {
    const puzzle = state.dailyPuzzle;
    const savedRun = getDailyRun(state.activeDailyDate);
    const completedRounds = savedRun ? savedRun.rounds : [];
    const canToggleMasterEye = completedRounds.length === 0 && !state.roundLocked;

    const pipsHtml = ROUND_TIERS.map((tier, idx) => {
      const done = completedRounds.find((r) => r.roundIndex === idx);
      const isCurrent = idx === state.dailyRoundIdx && !done;
      const dotStyle = done ? `style="background:${done.userHex}"` : '';
      return `
        <span class="round-pip ${isCurrent ? 'is-current' : ''} ${done ? 'is-done' : ''}" title="${tier.label}">
          <span class="round-pip-dot" ${dotStyle}></span>
          <span>${idx + 1}</span>
        </span>
      `;
    }).join('');

    dom.studioContextBar.innerHTML = `
      <div class="context-left">
        <span class="context-kicker">${state.isArchivePlay ? 'Archive' : 'Daily'} #${puzzle.puzzleNumber}</span>
        <span class="context-theme">${puzzle.theme.name}</span>
        ${
          state.isArchivePlay
            ? '<span class="context-badge">Past Daily · Streak unaffected</span>'
            : `<span class="context-badge">${formatShortDate(puzzle.dateStr)}</span>`
        }
      </div>
      <div class="context-right">
        <div class="round-pips" aria-label="Daily round progress">${pipsHtml}</div>
        <button type="button" class="toggle-chip ${state.masterEye ? 'is-active' : ''}" id="btnMasterEye" ${canToggleMasterEye ? '' : 'disabled'} title="Master Eye hides your swirled paint until Lock In (set before Round 1)">
          👁️ Master Eye
        </button>
        ${
          state.isArchivePlay
            ? '<button type="button" class="btn btn-sm btn-ghost" id="btnBackToday">Today\'s Daily</button>'
            : ''
        }
      </div>
    `;

    const btnMaster = document.getElementById('btnMasterEye');
    if (btnMaster && canToggleMasterEye) {
      btnMaster.addEventListener('click', () => {
        state.masterEye = !state.masterEye;
        syncBowlAppearance();
        renderStudioContextBar();
        showToast(
          state.masterEye
            ? 'Master Eye enabled — swirled color stays hidden until Lock In.'
            : 'Master Eye disabled — live bowl preview restored.'
        );
      });
    }

    const btnBackToday = document.getElementById('btnBackToday');
    if (btnBackToday) {
      btnBackToday.addEventListener('click', () => openDailyDate(getTodayDateStr(), false));
    }
  } else {
    const pStats = loadState().practiceStats;
    dom.studioContextBar.innerHTML = `
      <div class="context-left">
        <div class="practice-subtabs" role="tablist">
          <button type="button" class="subtab-btn ${state.practiceSubMode === 'free' ? 'is-active' : ''}" data-sub="free">Free Studio</button>
          <button type="button" class="subtab-btn ${state.practiceSubMode === 'custom' ? 'is-active' : ''}" data-sub="custom">Custom HEX / Photo</button>
          <button type="button" class="subtab-btn ${state.practiceSubMode === 'sprint' ? 'is-active' : ''}" data-sub="sprint">⏱ 60s Sprint</button>
        </div>
      </div>
      <div class="context-right">
        ${
          state.practiceSubMode === 'free'
            ? `
            <div class="practice-subtabs">
              <button type="button" class="subtab-btn ${state.practiceDifficulty === 'warmup' ? 'is-active' : ''}" data-diff="warmup">Warm-Up</button>
              <button type="button" class="subtab-btn ${state.practiceDifficulty === 'standard' ? 'is-active' : ''}" data-diff="standard">Standard</button>
              <button type="button" class="subtab-btn ${state.practiceDifficulty === 'master' ? 'is-active' : ''}" data-diff="master">Master</button>
            </div>
            <button type="button" class="toggle-chip ${state.practiceCompareLive ? 'is-active' : ''}" id="btnLiveCompare" title="Show your swirled mix edge-to-edge next to the target">Live Compare</button>
            <span class="context-badge">90%+ Streak: ${pStats.currentStreak90} (Best ${pStats.bestStreak90})</span>
          `
            : state.practiceSubMode === 'custom'
            ? `<button type="button" class="toggle-chip ${state.practiceCompareLive ? 'is-active' : ''}" id="btnLiveCompare">Live Compare</button>`
            : '<span class="context-badge">Match as many colors as you can in 60s</span>'
        }
      </div>
    `;

    dom.studioContextBar.querySelectorAll('[data-sub]').forEach((btn) => {
      btn.addEventListener('click', () => openPracticeView(btn.dataset.sub));
    });
    dom.studioContextBar.querySelectorAll('[data-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.practiceDifficulty = btn.dataset.diff;
        state.practiceTarget = generatePracticeColor(state.practiceDifficulty);
        resetCurrentMixingState();
        renderCurrentStudio();
      });
    });
    const btnLiveCompare = document.getElementById('btnLiveCompare');
    if (btnLiveCompare) {
      btnLiveCompare.addEventListener('click', () => {
        state.practiceCompareLive = !state.practiceCompareLive;
        renderStudioContextBar();
        updatePracticeLiveCompare();
      });
    }
  }
}

function updatePracticeLiveCompare() {
  if (state.roundLocked) return;
  const shouldShow =
    state.view === 'practice' &&
    state.practiceCompareLive &&
    getTotalDrops(state.drops) > 0 &&
    !bowl.hasUnswirledPaint();
  if (shouldShow) {
    const mixed = mixPigments(state.drops);
    dom.swatchYours.style.backgroundColor = mixed.hex;
    dom.swatchYours.classList.remove('is-hidden');
  } else {
    dom.swatchYours.classList.add('is-hidden');
  }
}

function updateAssistMeters() {
  const s = getSettings();
  if (!s.assistMeters) {
    dom.assistMeters.classList.add('is-hidden');
    return;
  }
  const target = getActiveTarget();
  if (!target) return;

  dom.assistMeters.classList.remove('is-hidden');
  const tLab = hexToLab(target.hex);
  const tL = Math.min(100, Math.max(0, tLab.L));
  const tWarm = Math.min(100, Math.max(0, 50 + (tLab.a + tLab.b) * 0.45));
  const tChroma = Math.min(100, Math.max(0, Math.hypot(tLab.a, tLab.b) * 0.9));

  const showUser =
    getTotalDrops(state.drops) > 0 &&
    !bowl.hasUnswirledPaint() &&
    !(state.view === 'daily' && state.masterEye && !state.roundLocked);
  let uL = null;
  let uWarm = null;
  let uChroma = null;
  if (showUser) {
    const mixed = mixPigments(state.drops);
    const uLab = hexToLab(mixed.hex);
    uL = Math.min(100, Math.max(0, uLab.L));
    uWarm = Math.min(100, Math.max(0, 50 + (uLab.a + uLab.b) * 0.45));
    uChroma = Math.min(100, Math.max(0, Math.hypot(uLab.a, uLab.b) * 0.9));
  }

  const meter = (label, tVal, uVal) => `
    <div class="meter-item">
      <div class="meter-head"><span>${label}</span><span>${Math.round(tVal)}</span></div>
      <div class="meter-track">
        <span class="meter-marker-target" style="left:${tVal}%"></span>
        ${uVal !== null ? `<span class="meter-marker-user" style="left:${uVal}%"></span>` : ''}
      </div>
    </div>
  `;

  dom.assistMeters.innerHTML =
    meter('Lightness', tL, uL) + meter('Warmth', tWarm, uWarm) + meter('Chroma', tChroma, uChroma);
}

function updateControlStates() {
  const total = getTotalDrops(state.drops);
  const locked = state.roundLocked;
  dom.btnUndo.disabled = locked || state.dropHistory.length === 0;
  dom.btnHalfDrop.disabled = locked;
  dom.btnTossHalf.disabled = locked || total < 1;
  dom.btnClear.disabled = locked || total <= 0;
  dom.btnHint.disabled = locked || (state.view === 'practice' && state.practiceSubMode === 'custom');
  dom.btnSwirl.disabled = locked || total <= 0;
  dom.btnLockIn.disabled = locked || total <= 0;
}

function updateBowlCaption() {
  const total = getTotalDrops(state.drops);
  if (state.roundLocked) {
    dom.bowlCaption.textContent = 'Mix locked in for this shade';
  } else if (total <= 0) {
    dom.bowlCaption.textContent = 'Tap pigments below · keys 1–7';
  } else if (state.view === 'daily' && state.masterEye) {
    dom.bowlCaption.textContent = 'Master Eye active · Swirl or press Lock In when ready';
  } else if (bowl.hasUnswirledPaint()) {
    dom.bowlCaption.textContent = 'Drag across bowl to stir · or press Swirl';
  } else {
    dom.bowlCaption.textContent = 'Blended · add drops to refine or Lock In';
  }
}

// ==================== DAILY SUMMARY VIEW ====================
function renderDailySummary(run, puzzle) {
  dom.viewStudio.classList.add('is-hidden');
  dom.viewArchive.classList.add('is-hidden');
  dom.viewSummary.classList.remove('is-hidden');

  const streak = getDisplayStreak();
  const daysToShield = Math.max(1, 5 - (streak.consecutiveSinceShield || 0));
  const shieldText =
    streak.shields >= 2
      ? '🛡️ 2/2 Streak Shields banked'
      : `🛡️ ${streak.shields}/2 Shields · ${daysToShield}d to next`;

  const badges = [];
  if (run.masterEye) badges.push('<span class="meta-pill">👁️ Master Eye</span>');
  if (run.hintsUsed === 0) badges.push('<span class="meta-pill">🌿 No Hints</span>');

  const roundsHtml = run.rounds
    .map((rd, idx) => {
      const tier = getScoreTier(rd.score);
      return `
        <div class="summary-round-card">
          <div class="summary-split-swatch">
            <div style="background:${rd.targetHex}" title="Target ${rd.targetHex}"></div>
            <div style="background:${rd.userHex}" title="Your Mix ${rd.userHex}"></div>
          </div>
          <div class="summary-round-body">
            <div class="summary-round-head">
              <span class="summary-round-name">${rd.targetName}</span>
              <span class="summary-round-score">${rd.score.toFixed(1)}% ${tier.emoji}</span>
            </div>
            <div class="summary-round-meta">
              <span>${rd.targetHex} → ${rd.userHex}</span>
              <button type="button" class="btn btn-ghost btn-sm" data-remix="${idx}">Practice</button>
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  dom.viewSummary.innerHTML = `
    <div class="summary-shell">
      <div class="summary-hero">
        <div class="summary-hero-top">
          <div>
            <div class="summary-kicker">${state.isArchivePlay ? 'Archive' : 'Daily'} #${puzzle.puzzleNumber} · ${formatDateDisplay(puzzle.dateStr)}</div>
            <h1 class="summary-title">${puzzle.theme.name}</h1>
            <p class="summary-subtitle">${puzzle.theme.subtitle}</p>
          </div>
          <div class="summary-score-pill">
            <div class="summary-score-big">${run.totalScore.toFixed(1)} / 400</div>
            <div class="summary-score-sub">${run.avgScore.toFixed(1)}% avg · ${getDailyRank(run.avgScore)}</div>
          </div>
        </div>

        <div class="summary-meta-row">
          <span class="meta-pill">🔥 ${streak.effectiveCurrent}-day streak</span>
          <span class="meta-pill">${shieldText}</span>
          <span class="meta-pill" id="nextDailyCountdown">⏳ Next palette in ${formatCountdown(getMsUntilLocalMidnight())}</span>
          ${badges.join('')}
        </div>

        <div class="summary-rounds-grid">${roundsHtml}</div>

        <div class="summary-actions">
          <button type="button" class="btn btn-primary" id="btnCopyShare">Copy Spoiler-Free Result</button>
          <button type="button" class="btn btn-secondary" id="btnDownloadCard">Save Studio Card (PNG)</button>
          <button type="button" class="btn btn-ghost" id="btnSummaryArchive">Browse Past Dailies</button>
          <button type="button" class="btn btn-ghost" id="btnSummaryPractice">Practice Studio</button>
        </div>
      </div>
    </div>
  `;

  document.getElementById('btnCopyShare').addEventListener('click', async () => {
    const text = buildShareText(run, puzzle, streak);
    try {
      await navigator.clipboard.writeText(text);
      showToast('Copied spoiler-free result to clipboard!');
    } catch {
      showToast('Share text ready — select & copy from console if clipboard is blocked.');
    }
  });

  document.getElementById('btnDownloadCard').addEventListener('click', () => {
    renderStudioCardPng(run, puzzle, streak);
    showToast(`Saved huebris-${puzzle.puzzleNumber}.png`);
  });

  document.getElementById('btnSummaryArchive').addEventListener('click', openArchiveView);
  document.getElementById('btnSummaryPractice').addEventListener('click', () => openPracticeView('free'));

  dom.viewSummary.querySelectorAll('[data-remix]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rd = run.rounds[Number(btn.dataset.remix)];
      openPracticeView('free', {
        hex: rd.targetHex,
        name: rd.targetName,
        recipe: rd.targetRecipe,
        difficulty: 'custom',
      });
    });
  });

  startMidnightCountdown();
}

function startMidnightCountdown() {
  if (countdownInterval) clearInterval(countdownInterval);
  countdownInterval = setInterval(() => {
    const el = document.getElementById('nextDailyCountdown');
    if (!el) {
      clearInterval(countdownInterval);
      return;
    }
    el.textContent = `⏳ Next palette in ${formatCountdown(getMsUntilLocalMidnight())}`;
  }, 15000);
}

// ==================== ARCHIVE CALENDAR VIEW ====================
function renderArchiveView() {
  const today = getTodayDateStr();
  const dates = getArchiveDateList(today);
  const playedCount = dates.filter((d) => {
    const r = getDailyRun(d);
    return r && r.completed;
  }).length;

  const cardsHtml = dates
    .map((dateStr) => {
      const puzzle = generateDailyPuzzle(dateStr);
      const run = getDailyRun(dateStr);
      const isDone = Boolean(run && run.completed);
      const inProgress = Boolean(run && !run.completed && run.rounds.length > 0);

      const stripHtml = isDone
        ? `<div class="archive-strip">${puzzle.rounds.map((r) => `<span style="background:${r.hex}"></span>`).join('')}</div>`
        : `<div class="archive-strip is-unplayed"><span></span><span></span><span></span><span></span></div>`;

      const footRight = isDone
        ? `<span style="color:var(--good)">${run.totalScore.toFixed(1)} / 400</span>`
        : inProgress
        ? `<span style="color:var(--warn)">${run.rounds.length}/4 done</span>`
        : `<span>Play →</span>`;

      return `
        <button type="button" class="archive-card" data-archive-date="${dateStr}">
          <div class="archive-card-top">
            <span>Daily #${puzzle.puzzleNumber}</span>
            <span>${formatShortDate(dateStr)}</span>
          </div>
          <div class="archive-card-theme">${puzzle.theme.name}</div>
          ${stripHtml}
          <div class="archive-card-foot">
            <span>${isDone ? `${run.avgScore.toFixed(1)}% avg` : '4 studio shades'}</span>
            ${footRight}
          </div>
        </button>
      `;
    })
    .join('');

  dom.viewArchive.innerHTML = `
    <div class="archive-header">
      <div>
        <h1 class="archive-title">Daily Archive</h1>
        <p class="archive-note">${playedCount} of ${dates.length} past dailies completed · Replay any past day for fun and your Swatch Book (only today's live daily counts toward your streak).</p>
      </div>
      <button type="button" class="btn btn-primary btn-sm" id="btnArchiveToToday">Play Today's Daily</button>
    </div>
    <div class="archive-grid">${cardsHtml}</div>
  `;

  document.getElementById('btnArchiveToToday').addEventListener('click', () => {
    openDailyDate(getTodayDateStr(), false);
  });

  dom.viewArchive.querySelectorAll('[data-archive-date]').forEach((card) => {
    card.addEventListener('click', () => {
      openDailyDate(card.dataset.archiveDate, true);
    });
  });
}

// ==================== CUSTOM HEX & PHOTO EYEDROPPER ====================
function normalizeHexInput(raw) {
  const clean = (raw || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return '#' + clean.toUpperCase();
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return (
      '#' +
      clean
        .split('')
        .map((c) => c + c)
        .join('')
        .toUpperCase()
    );
  }
  return null;
}

function applyCustomHex(hex) {
  const valid = normalizeHexInput(hex);
  if (!valid) {
    showToast('Enter a valid 6-digit HEX code (e.g. #3E8E7E).');
    return;
  }
  dom.customHexInput.value = valid;
  dom.customColorPicker.value = valid;
  state.practiceTarget = {
    hex: valid,
    name: `Custom ${valid}`,
    recipe: null,
    difficulty: 'custom',
  };
  resetCurrentMixingState();
  renderCurrentStudio();
}

function handlePhotoUpload(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const maxW = 460;
      const maxH = 220;
      const scale = Math.min(1, maxW / img.width, maxH / img.height);
      const w = Math.max(40, Math.round(img.width * scale));
      const h = Math.max(40, Math.round(img.height * scale));
      const canvas = dom.photoSamplerCanvas;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, w, h);
      dom.photoSamplerWrap.classList.remove('is-hidden');
      showToast('Photo loaded — click any pixel to set your target shade.');
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

// ==================== 60-SECOND SPRINT ====================
function resetSprintDisplay() {
  state.sprintTimeLeft = 60;
  state.sprintTotalScore = 0;
  state.sprintMatched = 0;
  dom.sprintTimer.textContent = '60s';
  dom.sprintScore.textContent = '0.0';
  dom.sprintCount.textContent = '0';
  dom.sprintBest.textContent = loadState().practiceStats.bestSprintScore.toFixed(1);
  dom.btnSprintStart.textContent = 'Start 60s Sprint';
}

function startSprint() {
  stopSprintIfRunning();
  resetSprintDisplay();
  state.sprintActive = true;
  dom.btnSprintStart.textContent = 'Restart Sprint';
  state.practiceTarget = generatePracticeColor('standard');
  resetCurrentMixingState();
  renderCurrentStudio();

  state.sprintInterval = setInterval(() => {
    state.sprintTimeLeft -= 1;
    dom.sprintTimer.textContent = `${state.sprintTimeLeft}s`;
    if (state.sprintTimeLeft <= 0) {
      stopSprintIfRunning();
      const best = recordSprintScore(state.sprintTotalScore);
      dom.sprintBest.textContent = best.toFixed(1);
      dom.btnSprintStart.textContent = 'Play Sprint Again';
      playComplete();
      showToast(
        `Sprint finished! ${state.sprintMatched} colors · ${state.sprintTotalScore.toFixed(1)} pts`,
        { duration: 5000 }
      );
    }
  }, 1000);
}

// ==================== MODALS (SWATCH BOOK, STATS & COLOR DNA, SETTINGS, HELP) ====================
function openModal(title, htmlOrRender) {
  dom.modalTitle.textContent = title;
  if (typeof htmlOrRender === 'string') {
    dom.modalBody.innerHTML = htmlOrRender;
  } else {
    dom.modalBody.innerHTML = '';
    htmlOrRender(dom.modalBody);
  }
  dom.modalBackdrop.classList.remove('is-hidden');
}

function closeModal() {
  dom.modalBackdrop.classList.add('is-hidden');
  pendingResetConfirm = false;
}

function openSwatchBookModal() {
  const swatches = loadState().swatchBook;
  openModal(`Swatch Book (${swatches.length})`, (body) => {
    if (swatches.length === 0) {
      body.innerHTML = `<p style="margin:0;color:var(--text-secondary)">Match any target at <strong>85%+</strong> in Daily, Archive, or Practice to collect it into your permanent studio Swatch Book.</p>`;
      return;
    }

    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'sync-input';
    search.placeholder = 'Filter by name or HEX...';
    body.appendChild(search);

    const grid = document.createElement('div');
    grid.className = 'swatch-book-grid';
    body.appendChild(grid);

    const renderList = (query = '') => {
      const q = query.trim().toLowerCase();
      const filtered = swatches.filter(
        (s) => !q || s.name.toLowerCase().includes(q) || s.hex.toLowerCase().includes(q)
      );
      grid.innerHTML = filtered
        .map(
          (s, idx) => `
          <div class="swatch-book-card">
            <div class="swatch-book-chip" style="background:${s.hex}"></div>
            <div class="swatch-book-info">
              <div class="swatch-book-name">${s.name}</div>
              <div class="swatch-book-meta">${s.hex} · ${s.bestScore.toFixed(1)}%</div>
              <div class="swatch-book-meta">${s.sourceLabel}</div>
              <button type="button" class="btn btn-ghost btn-sm" style="margin-top:4px;padding:4px 8px" data-sw-idx="${idx}">Practice</button>
            </div>
          </div>
        `
        )
        .join('');

      grid.querySelectorAll('[data-sw-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = filtered[Number(btn.dataset.swIdx)];
          closeModal();
          openPracticeView('free', {
            hex: item.hex,
            name: item.name,
            recipe: item.recipe,
            difficulty: 'custom',
          });
        });
      });
    };

    renderList();
    search.addEventListener('input', () => renderList(search.value));
  });
}

function openStatsModal() {
  const stats = getDailyStatsSummary();
  const maxBucket = Math.max(1, ...Object.values(stats.buckets));

  const distHtml = Object.entries(stats.buckets)
    .map(([label, val]) => {
      const pct = Math.round((val / maxBucket) * 100);
      return `
        <div class="bar-row">
          <span>${label}</span>
          <div class="bar-track"><div class="bar-fill" style="width:${val > 0 ? Math.max(8, pct) : 0}%"></div></div>
          <span style="text-align:right;font-family:var(--font-mono)">${val}</span>
        </div>
      `;
    })
    .join('');

  // Color DNA bias & hue-family breakdown
  const dna = stats.colorDna;
  let dnaHtml = '<p class="dna-bias-text">Mix a few colors to unlock your personal Color DNA tendencies.</p>';
  if (dna.totalMixes > 0) {
    const avgDL = dna.sumDL / dna.totalMixes;
    const avgDC = dna.sumDC / dna.totalMixes;
    const lightMsg =
      Math.abs(avgDL) < 1.5
        ? 'well-calibrated lightness'
        : avgDL > 0
        ? `slightly too light (+${avgDL.toFixed(1)} L*)`
        : `slightly too dark (${avgDL.toFixed(1)} L*)`;
    const chromaMsg =
      Math.abs(avgDC) < 2
        ? 'balanced saturation'
        : avgDC > 0
        ? `slightly vivid (+${avgDC.toFixed(1)} C*)`
        : `slightly muted (${avgDC.toFixed(1)} C*)`;

    const hueRows = Object.entries(dna.hueFamilies)
      .map(([fam, info]) => ({ fam, avg: info.sumScore / info.count, count: info.count }))
      .sort((a, b) => b.avg - a.avg)
      .map(
        (h) => `
        <div class="bar-row" style="grid-template-columns:125px 1fr 48px">
          <span>${h.fam}</span>
          <div class="bar-track"><div class="bar-fill" style="width:${Math.round(h.avg)}%"></div></div>
          <span style="text-align:right;font-family:var(--font-mono)">${h.avg.toFixed(0)}%</span>
        </div>
      `
      )
      .join('');

    dnaHtml = `
      <p class="dna-bias-text">Across <strong>${dna.totalMixes}</strong> mixes, your eye trends toward <strong>${lightMsg}</strong> and <strong>${chromaMsg}</strong>.</p>
      <div class="bar-chart">${hueRows}</div>
    `;
  }

  openModal('Stats & Color DNA', (body) => {
    body.innerHTML = `
      <div class="stats-grid">
        <div class="stat-box"><div class="stat-val">${stats.daysPlayed}</div><div class="stat-lbl">Dailies</div></div>
        <div class="stat-box"><div class="stat-val">🔥 ${stats.streak.effectiveCurrent}</div><div class="stat-lbl">Streak (Best ${stats.streak.best})</div></div>
        <div class="stat-box"><div class="stat-val">🛡️ ${stats.streak.shields}/2</div><div class="stat-lbl">Streak Shields</div></div>
        <div class="stat-box"><div class="stat-val">${stats.avgDailyTotal.toFixed(1)}</div><div class="stat-lbl">Avg / 400</div></div>
      </div>

      <div>
        <h3 class="section-subhead">Daily Score Distribution</h3>
        <div class="bar-chart">${distHtml}</div>
      </div>

      <div>
        <h3 class="section-subhead">Your Color DNA</h3>
        <div class="dna-card">${dnaHtml}</div>
      </div>

      <div>
        <h3 class="section-subhead">Portable Progress Sync</h3>
        <div class="sync-box">
          <p style="margin:0;font-size:0.8rem;color:var(--text-secondary)">Never lose your streak or Swatch Book across browsers. Export a save code and import it anywhere.</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-secondary btn-sm" id="btnExportSave">Copy Save Code</button>
          </div>
          <div style="display:flex;gap:6px">
            <input type="text" class="sync-input" id="importSaveInput" placeholder="Paste HB1:... save code to restore" />
            <button type="button" class="btn btn-primary btn-sm" id="btnImportSave">Import</button>
          </div>
        </div>
      </div>
    `;

    document.getElementById('btnExportSave').addEventListener('click', async () => {
      const code = exportSaveCode();
      try {
        await navigator.clipboard.writeText(code);
        showToast('Save code copied to clipboard!');
      } catch {
        document.getElementById('importSaveInput').value = code;
        showToast('Save code placed in input field to copy.');
      }
    });

    document.getElementById('btnImportSave').addEventListener('click', () => {
      const raw = document.getElementById('importSaveInput').value;
      const res = importSaveCode(raw);
      if (res.ok) {
        applySettingsToDom();
        closeModal();
        openDailyDate(getTodayDateStr(), false);
        showToast('Progress restored successfully!');
      } else {
        showToast(res.error || 'Could not import save code.');
      }
    });
  });
}

function openSettingsModal() {
  const s = getSettings();
  pendingResetConfirm = false;

  openModal('Settings & Accessibility', (body) => {
    body.innerHTML = `
      <div>
        <div class="setting-row">
          <div>
            <div class="setting-title">Dark Studio Theme</div>
            <div class="setting-desc">Neutral charcoal surface with zero blue cast</div>
          </div>
          <input type="checkbox" class="switch-input" id="setDark" ${s.theme === 'dark' ? 'checked' : ''} />
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-title">18% Neutral Gray Calibration (G)</div>
            <div class="setting-desc">Eliminates simultaneous contrast illusions by framing Target and Bowl in identical neutral gray</div>
          </div>
          <input type="checkbox" class="switch-input" id="setGray" ${s.neutralGrayMode ? 'checked' : ''} />
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-title">Colorblind Pigment Symbols</div>
            <div class="setting-desc">Adds unique geometric icons (● ▲ ■ ◆ ★ ○ ✕) to every pigment tube</div>
          </div>
          <input type="checkbox" class="switch-input" id="setSymbols" ${s.colorblindSymbols ? 'checked' : ''} />
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-title">Lightness / Warmth / Chroma Assist Meters</div>
            <div class="setting-desc">Shows perceptual gauges for color-vision accessibility</div>
          </div>
          <input type="checkbox" class="switch-input" id="setAssist" ${s.assistMeters ? 'checked' : ''} />
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-title">Studio Sound Effects</div>
            <div class="setting-desc">Gentle synthesized paint drops, swirl whoosh, and chimes</div>
          </div>
          <input type="checkbox" class="switch-input" id="setSound" ${s.sound ? 'checked' : ''} />
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-title">Reduced Motion</div>
            <div class="setting-desc">Instant swirl blending without animation</div>
          </div>
          <input type="checkbox" class="switch-input" id="setMotion" ${s.reducedMotion ? 'checked' : ''} />
        </div>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;padding-top:8px;border-top:1px solid var(--border)">
        <span style="font-size:0.8rem;color:var(--text-muted)">Reset all local streaks & swatches</span>
        <button type="button" class="btn btn-sm btn-danger" id="btnResetProgress">Reset Progress</button>
      </div>
    `;

    document.getElementById('setDark').addEventListener('change', (e) => {
      updateSettings({ theme: e.target.checked ? 'dark' : 'studio' });
      applySettingsToDom();
    });
    document.getElementById('setGray').addEventListener('change', (e) => {
      updateSettings({ neutralGrayMode: e.target.checked });
      applySettingsToDom();
    });
    document.getElementById('setSymbols').addEventListener('change', (e) => {
      updateSettings({ colorblindSymbols: e.target.checked });
      applySettingsToDom();
    });
    document.getElementById('setAssist').addEventListener('change', (e) => {
      updateSettings({ assistMeters: e.target.checked });
      updateAssistMeters();
    });
    document.getElementById('setSound').addEventListener('change', (e) => {
      updateSettings({ sound: e.target.checked });
      setSoundEnabled(e.target.checked);
    });
    document.getElementById('setMotion').addEventListener('change', (e) => {
      updateSettings({ reducedMotion: e.target.checked });
      syncBowlAppearance();
    });

    const resetBtn = document.getElementById('btnResetProgress');
    resetBtn.addEventListener('click', () => {
      if (!pendingResetConfirm) {
        pendingResetConfirm = true;
        resetBtn.textContent = 'Click again to confirm';
        return;
      }
      resetAllProgress();
      closeModal();
      openDailyDate(getTodayDateStr(), false);
      showToast('All local progress reset.');
    });
  });
}

function openHelpModal() {
  openModal('How to Play Huebris', `
    <div class="help-steps">
      <div class="help-step">
        <span class="help-num">1</span>
        <div>
          <strong>Match 4 Curated Shades Daily</strong>
          <div class="setting-desc">Every day features a fresh themed quartet progressing from Warm-Up to Masterpiece. Every target is 100% reachable with the 7 studio pigments using real subtractive Kubelka-Munk mixing (Blue + Yellow makes lush Green!).</div>
        </div>
      </div>
      <div class="help-step">
        <span class="help-num">2</span>
        <div>
          <strong>Pour with Precision & Stir</strong>
          <div class="setting-desc">Tap pigments to add drops, toggle <strong>½ Drop</strong> for subtle tinting, use <strong>Undo</strong> or <strong>Toss ½</strong> freely, then drag across the bowl (or press <strong>Swirl</strong>) to blend. Want PaintSwirl-style blind tension? Toggle <strong>Master Eye</strong> before Round 1!</div>
        </div>
      </div>
      <div class="help-step">
        <span class="help-num">3</span>
        <div>
          <strong>Lock In & Build Your Streak</strong>
          <div class="setting-desc">You get one official submission per daily shade, scored 0–100% via perceptual CIEDE2000. Every 5-day streak earns a <strong>Streak Shield</strong> that automatically protects your streak if you miss a day.</div>
        </div>
      </div>
    </div>
    <div>
      <h3 class="section-subhead">Keyboard Shortcuts</h3>
      <div class="shortcut-grid">
        <div><kbd>1</kbd>–<kbd>7</kbd> Pour pigment</div>
        <div><kbd>H</kbd> Toggle ½ Drop</div>
        <div><kbd>Z</kbd> Undo last drop</div>
        <div><kbd>Space</kbd> Swirl bowl</div>
        <div><kbd>Enter</kbd> Lock In / Next</div>
        <div><kbd>G</kbd> 18% Gray Calibration</div>
      </div>
    </div>
  `);
}

// ==================== EVENT BINDING ====================
function bindEvents() {
  dom.brandBtn.addEventListener('click', () => openDailyDate(getTodayDateStr(), false));
  dom.navDaily.addEventListener('click', () => openDailyDate(getTodayDateStr(), false));
  dom.navArchive.addEventListener('click', openArchiveView);
  dom.navPractice.addEventListener('click', () => openPracticeView('free'));

  dom.btnGrayMode.addEventListener('click', () => {
    const cur = getSettings().neutralGrayMode;
    updateSettings({ neutralGrayMode: !cur });
    applySettingsToDom();
    showToast(!cur ? '18% Neutral Gray Calibration ON' : '18% Neutral Gray Calibration OFF');
  });

  dom.btnSwatchBook.addEventListener('click', openSwatchBookModal);
  dom.btnStats.addEventListener('click', openStatsModal);
  dom.btnSettings.addEventListener('click', openSettingsModal);
  dom.btnHelp.addEventListener('click', openHelpModal);
  dom.btnCloseModal.addEventListener('click', closeModal);
  dom.modalBackdrop.addEventListener('click', (e) => {
    if (e.target === dom.modalBackdrop) closeModal();
  });

  dom.btnUndo.addEventListener('click', undoLastDrop);
  dom.btnHalfDrop.addEventListener('click', toggleHalfDrop);
  dom.btnTossHalf.addEventListener('click', tossHalfMix);
  dom.btnClear.addEventListener('click', clearDish);
  dom.btnHint.addEventListener('click', triggerHint);
  dom.btnSwirl.addEventListener('click', handleSwirlClick);
  dom.btnLockIn.addEventListener('click', handleLockIn);

  // Custom HEX & Photo Eyedropper
  dom.customColorPicker.addEventListener('input', (e) => {
    dom.customHexInput.value = e.target.value.toUpperCase();
  });
  dom.btnApplyHex.addEventListener('click', () => applyCustomHex(dom.customHexInput.value));
  dom.customHexInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') applyCustomHex(dom.customHexInput.value);
  });
  dom.photoUploadInput.addEventListener('change', (e) => {
    handlePhotoUpload(e.target.files && e.target.files[0]);
  });
  dom.photoSamplerCanvas.addEventListener('click', (e) => {
    const rect = dom.photoSamplerCanvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * dom.photoSamplerCanvas.width);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * dom.photoSamplerCanvas.height);
    const ctx = dom.photoSamplerCanvas.getContext('2d', { willReadFrequently: true });
    const px = ctx.getImageData(x, y, 1, 1).data;
    const hex = rgbToHex(px[0], px[1], px[2]);
    applyCustomHex(hex);
    showToast(`Sampled ${hex} from photo!`);
  });

  dom.btnSprintStart.addEventListener('click', startSprint);

  // Global keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.key === 'Escape') {
      if (!dom.modalBackdrop.classList.contains('is-hidden')) closeModal();
      return;
    }

    if (!dom.modalBackdrop.classList.contains('is-hidden')) return;
    if (dom.viewStudio.classList.contains('is-hidden')) return;

    const k = e.key.toLowerCase();
    if (k >= '1' && k <= '7') {
      const idx = Number(k) - 1;
      if (PIGMENTS[idx]) addPigmentDrop(PIGMENTS[idx].id);
    } else if (k === 'z') {
      undoLastDrop();
    } else if (k === 'h') {
      toggleHalfDrop();
    } else if (k === 'g') {
      dom.btnGrayMode.click();
    } else if (e.key === ' ') {
      e.preventDefault();
      handleSwirlClick();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (state.roundLocked) {
        const nextBtn = document.getElementById('btnNextRound');
        if (nextBtn) nextBtn.click();
      } else {
        handleLockIn();
      }
    }
  });
}

init();

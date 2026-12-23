/**
 * Huebris — LocalStorage Persistence, Streak Shields, Color DNA & Save Codes
 */

import { classifyHueFamily, hexToLab } from './colorMath.js';
import { getDayDiff, getTodayDateStr } from './dailyGenerator.js';

const STORAGE_KEY = 'huebris_v1';
const LEGACY_STORAGE_KEY = 'chromadaily_v1';

const DEFAULT_SETTINGS = {
  theme: 'studio', // 'studio' | 'dark'
  neutralGrayMode: false,
  sound: true,
  reducedMotion: false,
  colorblindSymbols: false,
  assistMeters: false,
  hasSeenIntro: false,
};

function createEmptyState() {
  return {
    version: 1,
    dailyRuns: {},
    streak: {
      current: 0,
      best: 0,
      lastLiveDate: null,
      shields: 0,
      consecutiveSinceShield: 0,
      shieldUsedDates: [],
    },
    swatchBook: [],
    colorDna: {
      totalMixes: 0,
      sumDL: 0,
      sumDC: 0,
      sumDa: 0,
      sumDb: 0,
      hueFamilies: {},
    },
    practiceStats: {
      totalMixed: 0,
      currentStreak90: 0,
      bestStreak90: 0,
      bestSprintScore: 0,
    },
    settings: { ...DEFAULT_SETTINGS },
  };
}

let cachedState = null;

export function loadState() {
  if (cachedState) return cachedState;
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacy) {
        raw = legacy;
        localStorage.setItem(STORAGE_KEY, legacy);
      }
    }
    if (!raw) {
      cachedState = createEmptyState();
      return cachedState;
    }
    const parsed = JSON.parse(raw);
    const empty = createEmptyState();
    cachedState = {
      ...empty,
      ...parsed,
      streak: { ...empty.streak, ...(parsed.streak || {}) },
      colorDna: { ...empty.colorDna, ...(parsed.colorDna || {}) },
      practiceStats: { ...empty.practiceStats, ...(parsed.practiceStats || {}) },
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
      dailyRuns: parsed.dailyRuns || {},
      swatchBook: Array.isArray(parsed.swatchBook) ? parsed.swatchBook : [],
    };
    return cachedState;
  } catch {
    cachedState = createEmptyState();
    return cachedState;
  }
}

export function saveState() {
  if (!cachedState) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cachedState));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function getSettings() {
  return loadState().settings;
}

export function updateSettings(patch) {
  const st = loadState();
  st.settings = { ...st.settings, ...patch };
  saveState();
  return st.settings;
}

export function getDailyRun(dateStr) {
  return loadState().dailyRuns[dateStr] || null;
}

export function getCompletedDailyRuns() {
  const runs = loadState().dailyRuns;
  return Object.entries(runs)
    .filter(([, run]) => run && run.completed)
    .map(([dateStr, run]) => ({ dateStr, ...run }))
    .sort((a, b) => (a.dateStr < b.dateStr ? 1 : -1));
}

/**
 * Records a completed round inside a Daily or Archive run (persisting immediately
 * so refreshing mid-daily never loses completed rounds).
 */
export function recordDailyRound(dateStr, { isLiveDaily, masterEye, roundResult }) {
  const st = loadState();
  let run = st.dailyRuns[dateStr];
  if (!run) {
    run = {
      completed: false,
      isLiveDaily: Boolean(isLiveDaily),
      masterEye: Boolean(masterEye),
      hintsUsed: 0,
      rounds: [],
      totalScore: 0,
      avgScore: 0,
      completedAt: null,
    };
    st.dailyRuns[dateStr] = run;
  }

  // Prevent duplicate submission for the same round index
  const existingIdx = run.rounds.findIndex((r) => r.roundIndex === roundResult.roundIndex);
  if (existingIdx >= 0) {
    run.rounds[existingIdx] = roundResult;
  } else {
    run.rounds.push(roundResult);
    run.rounds.sort((a, b) => a.roundIndex - b.roundIndex);
  }

  run.hintsUsed = run.rounds.filter((r) => r.hintUsed).length;
  run.totalScore = Math.round(run.rounds.reduce((s, r) => s + r.score, 0) * 10) / 10;
  run.avgScore = Math.round((run.totalScore / run.rounds.length) * 10) / 10;

  let streakEvent = null;

  if (run.rounds.length >= 4 && !run.completed) {
    run.completed = true;
    run.completedAt = Date.now();
    if (isLiveDaily && dateStr === getTodayDateStr()) {
      streakEvent = applyLiveDailyStreak(st, dateStr);
    }
  }

  // Update Color DNA & Swatch Book
  recordColorDnaSample(st, roundResult.userHex, roundResult.targetHex, roundResult.score);
  if (roundResult.score >= 85) {
    addSwatchToBook(st, {
      name: roundResult.targetName,
      hex: roundResult.targetHex,
      recipe: roundResult.targetRecipe,
      score: roundResult.score,
      sourceLabel: isLiveDaily ? `Daily #${roundResult.puzzleNumber}` : `Archive #${roundResult.puzzleNumber}`,
      dateStr,
    });
  }

  saveState();
  return { run, streakEvent };
}

function applyLiveDailyStreak(st, todayStr) {
  const s = st.streak;
  if (s.lastLiveDate === todayStr) {
    return { type: 'already_counted' };
  }

  let shieldUsed = false;
  let shieldEarned = false;

  if (!s.lastLiveDate) {
    s.current = 1;
    s.consecutiveSinceShield = 1;
  } else {
    const gap = getDayDiff(s.lastLiveDate, todayStr);
    if (gap === 1) {
      s.current += 1;
      s.consecutiveSinceShield += 1;
    } else if (gap === 2 && s.shields > 0) {
      s.shields -= 1;
      s.current += 1;
      s.consecutiveSinceShield += 1;
      shieldUsed = true;
      s.shieldUsedDates.push(todayStr);
    } else if (gap > 1) {
      s.current = 1;
      s.consecutiveSinceShield = 1;
    }
  }

  if (s.consecutiveSinceShield >= 5) {
    if (s.shields < 2) {
      s.shields += 1;
      shieldEarned = true;
    }
    s.consecutiveSinceShield = 0;
  }

  s.best = Math.max(s.best, s.current);
  s.lastLiveDate = todayStr;

  return {
    type: 'updated',
    current: s.current,
    best: s.best,
    shields: s.shields,
    shieldUsed,
    shieldEarned,
  };
}

export function recordPracticeMix({ userHex, targetHex, targetName, targetRecipe, score }) {
  const st = loadState();
  st.practiceStats.totalMixed += 1;
  if (score >= 90) {
    st.practiceStats.currentStreak90 += 1;
    st.practiceStats.bestStreak90 = Math.max(
      st.practiceStats.bestStreak90,
      st.practiceStats.currentStreak90
    );
  } else {
    st.practiceStats.currentStreak90 = 0;
  }

  recordColorDnaSample(st, userHex, targetHex, score);
  if (score >= 85 && targetName) {
    addSwatchToBook(st, {
      name: targetName,
      hex: targetHex,
      recipe: targetRecipe || null,
      score,
      sourceLabel: 'Practice Studio',
      dateStr: getTodayDateStr(),
    });
  }
  saveState();
  return st.practiceStats;
}

export function recordSprintScore(totalScore) {
  const st = loadState();
  const rounded = Math.round(totalScore * 10) / 10;
  if (rounded > st.practiceStats.bestSprintScore) {
    st.practiceStats.bestSprintScore = rounded;
    saveState();
  }
  return st.practiceStats.bestSprintScore;
}

function recordColorDnaSample(st, userHex, targetHex, score) {
  if (!userHex || !targetHex) return;
  const userLab = hexToLab(userHex);
  const targetLab = hexToLab(targetHex);
  const userC = Math.sqrt(userLab.a * userLab.a + userLab.b * userLab.b);
  const targetC = Math.sqrt(targetLab.a * targetLab.a + targetLab.b * targetLab.b);

  const dna = st.colorDna;
  dna.totalMixes += 1;
  dna.sumDL += userLab.L - targetLab.L;
  dna.sumDC += userC - targetC;
  dna.sumDa += userLab.a - targetLab.a;
  dna.sumDb += userLab.b - targetLab.b;

  const fam = classifyHueFamily(targetHex);
  if (!dna.hueFamilies[fam]) {
    dna.hueFamilies[fam] = { count: 0, sumScore: 0 };
  }
  dna.hueFamilies[fam].count += 1;
  dna.hueFamilies[fam].sumScore += score;
}

function addSwatchToBook(st, entry) {
  const key = entry.hex.toUpperCase();
  const existing = st.swatchBook.find((item) => item.hex.toUpperCase() === key);
  if (existing) {
    if (entry.score > existing.bestScore) {
      existing.bestScore = entry.score;
      existing.collectedAt = Date.now();
    }
    if (!existing.recipe && entry.recipe) existing.recipe = entry.recipe;
    return;
  }
  st.swatchBook.unshift({
    id: `${key}-${Date.now()}`,
    name: entry.name || key,
    hex: key,
    recipe: entry.recipe || null,
    bestScore: entry.score,
    sourceLabel: entry.sourceLabel || 'Studio',
    dateStr: entry.dateStr || getTodayDateStr(),
    collectedAt: Date.now(),
  });
  // Cap at 400 swatches for tidy storage
  if (st.swatchBook.length > 400) {
    st.swatchBook.length = 400;
  }
}

export function getDisplayStreak() {
  const st = loadState();
  const s = st.streak;
  if (!s.lastLiveDate) return { ...s, effectiveCurrent: 0, atRisk: false };

  const today = getTodayDateStr();
  const gap = getDayDiff(s.lastLiveDate, today);
  if (gap <= 1) {
    return { ...s, effectiveCurrent: s.current, atRisk: gap === 1 };
  }
  if (gap === 2 && s.shields > 0) {
    return { ...s, effectiveCurrent: s.current, atRisk: true, shieldWillProtect: true };
  }
  return { ...s, effectiveCurrent: 0, atRisk: false };
}

export function getDailyStatsSummary() {
  const st = loadState();
  const completed = getCompletedDailyRuns();
  const count = completed.length;
  const avgDailyTotal =
    count > 0
      ? Math.round((completed.reduce((s, r) => s + r.totalScore, 0) / count) * 10) / 10
      : 0;
  const bestDailyTotal =
    count > 0 ? Math.max(...completed.map((r) => r.totalScore)) : 0;

  let perfectMatches = 0;
  const buckets = {
    '390+': 0,
    '370–389': 0,
    '340–369': 0,
    '300–339': 0,
    '<300': 0,
  };

  for (const run of completed) {
    for (const rd of run.rounds || []) {
      if (rd.score >= 99.0) perfectMatches += 1;
    }
    if (run.totalScore >= 390) buckets['390+'] += 1;
    else if (run.totalScore >= 370) buckets['370–389'] += 1;
    else if (run.totalScore >= 340) buckets['340–369'] += 1;
    else if (run.totalScore >= 300) buckets['300–339'] += 1;
    else buckets['<300'] += 1;
  }

  return {
    daysPlayed: count,
    avgDailyTotal,
    bestDailyTotal,
    perfectMatches,
    buckets,
    streak: getDisplayStreak(),
    colorDna: st.colorDna,
    practiceStats: st.practiceStats,
    swatchCount: st.swatchBook.length,
  };
}

/**
 * Exports all progress as a portable UTF-8 Base64 save code (HB1:...).
 */
export function exportSaveCode() {
  const st = loadState();
  const json = JSON.stringify(st);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return 'HB1:' + btoa(binary);
}

/**
 * Validates and imports a portable save code (supports HB1: and legacy CD1:).
 */
export function importSaveCode(rawCode) {
  try {
    const trimmed = (rawCode || '').trim();
    if (!trimmed.startsWith('HB1:') && !trimmed.startsWith('CD1:')) {
      return { ok: false, error: 'Code must start with HB1:' };
    }
    const b64 = trimmed.slice(4);
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) {
      return { ok: false, error: 'Unrecognized Huebris save format.' };
    }
    const empty = createEmptyState();
    cachedState = {
      ...empty,
      ...parsed,
      streak: { ...empty.streak, ...(parsed.streak || {}) },
      colorDna: { ...empty.colorDna, ...(parsed.colorDna || {}) },
      practiceStats: { ...empty.practiceStats, ...(parsed.practiceStats || {}) },
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
      dailyRuns: parsed.dailyRuns || {},
      swatchBook: Array.isArray(parsed.swatchBook) ? parsed.swatchBook : [],
    };
    saveState();
    return { ok: true };
  } catch {
    return { ok: false, error: 'Invalid or corrupted save code.' };
  }
}

export function resetAllProgress() {
  const prevSettings = getSettings();
  cachedState = createEmptyState();
  cachedState.settings = { ...prevSettings, hasSeenIntro: true };
  saveState();
}

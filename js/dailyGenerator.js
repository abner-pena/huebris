/**
 * Huebris — Deterministic Daily 4 Quartet Generator, Themes & Practice Recipes
 * Every target is generated directly from valid drops of our 7 Daily pigments,
 * guaranteeing 100% physical reachability under Kubelka-Munk mixing.
 */

import { PIGMENTS, mixPigments } from './pigmentEngine.js';
import { deltaEHex, hexToLab, hexToRgb, rgbToHsl } from './colorMath.js';

export const EPOCH_DATE_STR = '2026-11-01'; // Daily #1

// Deterministic string hash (FNV-1a 32-bit)
export function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Mulberry32 PRNG
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getTodayDateStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateStr(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatDateDisplay(dateStr) {
  const dt = parseDateStr(dateStr);
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatShortDate(dateStr) {
  const dt = parseDateStr(dateStr);
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function getPuzzleNumber(dateStr) {
  const epoch = parseDateStr(EPOCH_DATE_STR);
  const current = parseDateStr(dateStr);
  const diffDays = Math.round((current.getTime() - epoch.getTime()) / 86400000);
  return Math.max(1, diffDays + 1);
}

export function getYesterdayDateStr(dateStr = getTodayDateStr()) {
  const dt = parseDateStr(dateStr);
  dt.setDate(dt.getDate() - 1);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDayDiff(dateStrA, dateStrB) {
  const a = parseDateStr(dateStrA);
  const b = parseDateStr(dateStrB);
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

export function getMsUntilLocalMidnight() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  return Math.max(0, next.getTime() - now.getTime());
}

export function formatCountdown(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

export function getArchiveDateList(todayDateStr = getTodayDateStr()) {
  const list = [];
  const start = parseDateStr(EPOCH_DATE_STR);
  const cur = parseDateStr(todayDateStr);
  // Start from yesterday going back to EPOCH_DATE_STR (today is Live Daily)
  cur.setDate(cur.getDate() - 1);
  while (cur >= start) {
    const y = cur.getFullYear();
    const m = String(cur.getMonth() + 1).padStart(2, '0');
    const d = String(cur.getDate()).padStart(2, '0');
    list.push(`${y}-${m}-${d}`);
    cur.setDate(cur.getDate() - 1);
  }
  return list;
}

const DAILY_THEMES = [
  { name: 'Kyoto Morning', subtitle: 'Soft moss, lacquer, and misty porcelain' },
  { name: 'Terracotta Courtyard', subtitle: 'Sun-baked clay, olive leaf, and plaster' },
  { name: 'Nordic Fjord', subtitle: 'Glacier slate, pine needle, and pale birch' },
  { name: 'Botanical Conservatory', subtitle: 'Fern glasshouse, petal blush, and loam' },
  { name: 'Parisian Patisserie', subtitle: 'Pistachio cream, berry glaze, and butter' },
  { name: 'Desert Dusk', subtitle: 'Canyon ochre, sagebrush, and twilight violet' },
  { name: 'Coastal Fog', subtitle: 'Seafoam glass, driftwood, and harbor navy' },
  { name: 'Autumn Orchard', subtitle: 'Spiced cider, russet leaf, and golden pear' },
  { name: 'Twilight Tidepool', subtitle: 'Deep kelp, anemone pink, and wet basalt' },
  { name: 'Alpine Meadow', subtitle: 'Wild gentian, sunlit grass, and chalk stone' },
  { name: 'Velvet Espresso', subtitle: 'Roasted crema, cocoa dust, and warm linen' },
  { name: 'Sunlit Studio', subtitle: 'Raw canvas, cobalt jar, and ochre dust' },
  { name: 'Porcelain Tea', subtitle: 'Celadon glaze, matcha whisk, and camellia' },
  { name: 'Canyon Clay', subtitle: 'Red sandstone, turquoise vein, and dry juniper' },
  { name: 'Monsoon Jade', subtitle: 'Rain-soaked bamboo, storm cloud, and lotus' },
  { name: 'Midnight Jazz', subtitle: 'Brass glow, smoky plum, and indigo velvet' },
  { name: 'Wildflower Press', subtitle: 'Dried lavender, buttercup, and herb stem' },
  { name: 'Olive Grove', subtitle: 'Silver leaf, pressed oil, and warm limestone' },
  { name: 'Mediterranean Ceramic', subtitle: 'Cobalt tile, lemon rind, and whitewash' },
  { name: 'Vintage Poster', subtitle: 'Vermilion ink, teal halftone, and newsprint' },
  { name: 'Cedar Sauna', subtitle: 'Warm timber, eucalyptus steam, and slate' },
  { name: 'Coral Atoll', subtitle: 'Lagoon shallows, reef blush, and warm sand' },
  { name: 'Paper Lantern', subtitle: 'Persimmon glow, ink wash, and rice paper' },
  { name: 'Highland Heather', subtitle: 'Moorland plum, peat moss, and silver mist' },
  { name: 'Citrus Conservatory', subtitle: 'Tangerine peel, lime zest, and marble' },
  { name: 'Harbor Dawn', subtitle: 'Oyster shell, buoy red, and calm tide' },
  { name: 'Spiced Bazaar', subtitle: 'Saffron thread, cardamom pod, and sumac' },
  { name: 'Gallery Fresco', subtitle: 'Venetian rose, verdigris, and aged gesso' },
  { name: 'Frost & Ember', subtitle: 'Hearth glow, winter sky, and birch ash' },
  { name: 'Greenhouse Citrus', subtitle: 'Yuzu rind, glossy leaf, and stoneware' },
  { name: 'Dusk Over Lisbon', subtitle: 'Apricot tile, river blue, and warm stone' },
  { name: 'Atelier Sketchbook', subtitle: 'Graphite wash, sienna chalk, and cream' },
  { name: 'Solstice Garden', subtitle: 'Marigold bloom, twilight sage, and peony' },
  { name: 'Sunken Library', subtitle: 'Oxblood leather, brass lamp, and cedar' },
  { name: 'Glacier Lagoon', subtitle: 'Ice cyan, volcanic silt, and pale cloud' },
  { name: 'Harvest Table', subtitle: 'Fig skin, honey butter, and rosemary' },
];

const CHROMATIC_IDS = ['red', 'yellow', 'blue', 'cyan', 'magenta'];

const NAME_ADJECTIVES = {
  veryDark: ['Inky', 'Midnight', 'Deep', 'Smoked', 'Espresso', 'Obsidian', 'Velvet'],
  dark: ['Rich', 'Dusk', 'Forest', 'Shadow', 'Spiced', 'Roasted', 'Antique'],
  mid: ['Studio', 'Warm', 'Painted', 'Woven', 'Coastal', 'Garden', 'Mellow', 'Pressed'],
  light: ['Pale', 'Soft', 'Airy', 'Mist', 'Morning', 'Linen', 'Powder', 'Frosted'],
  muted: ['Dusty', 'Weathered', 'Faded', 'Stone', 'Muted', 'Chalk', 'Heathered'],
  vivid: ['Sunlit', 'Bright', 'Vibrant', 'Luminous', 'Fresh', 'Radiant', 'Crisp'],
};

const NAME_NOUNS_BY_HUE = [
  { maxHue: 18, nouns: ['Crimson', 'Poppy', 'Vermilion', 'Terracotta', 'Brick', 'Garnet', 'Coral'] },
  { maxHue: 42, nouns: ['Apricot', 'Persimmon', 'Amber', 'Cinnamon', 'Ochre', 'Rust', 'Marigold'] },
  { maxHue: 68, nouns: ['Honey', 'Saffron', 'Mustard', 'Buttercup', 'Ginkgo', 'Citron', 'Flax'] },
  { maxHue: 115, nouns: ['Olive', 'Moss', 'Pistachio', 'Chartreuse', 'Pear', 'Lichen', 'Fern'] },
  { maxHue: 165, nouns: ['Sage', 'Jade', 'Eucalyptus', 'Celadon', 'Pine', 'Spruce', 'Matcha'] },
  { maxHue: 200, nouns: ['Seafoam', 'Lagoon', 'Teal', 'Glacier', 'Verdigris', 'Tidepool', 'Mint'] },
  { maxHue: 235, nouns: ['Cerulean', 'Fjord', 'Denim', 'Harbor', 'Cobalt', 'Slate', 'Aegean'] },
  { maxHue: 268, nouns: ['Indigo', 'Periwinkle', 'Iris', 'Twilight', 'Bluebell', 'Sapphire', 'Wisteria'] },
  { maxHue: 305, nouns: ['Plum', 'Lavender', 'Fig', 'Mulberry', 'Orchid', 'Heather', 'Amethyst'] },
  { maxHue: 342, nouns: ['Rose', 'Peony', 'Hibiscus', 'Blush', 'Berry', 'Camellia', 'Mauve'] },
  { maxHue: 361, nouns: ['Crimson', 'Cherry', 'Pomegranate', 'Ruby', 'Garnet', 'Coral', 'Claret'] },
];

const NEUTRAL_NOUNS = ['Linen', 'Pebble', 'Parchment', 'Clay', 'Putty', 'Ash', 'Driftwood', 'Chalk', 'Taupe', 'Flint'];

function pick(arr, rng) {
  return arr[Math.floor(rng() * arr.length)];
}

function shuffle(arr, rng) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function generateColorName(hex, rng, usedNames = new Set()) {
  const { r, g, b } = hexToRgb(hex);
  const { h, s, l } = rgbToHsl(r, g, b);

  let adjPool;
  if (l < 24) adjPool = NAME_ADJECTIVES.veryDark;
  else if (l < 40) adjPool = s < 35 ? NAME_ADJECTIVES.muted : NAME_ADJECTIVES.dark;
  else if (l > 74) adjPool = NAME_ADJECTIVES.light;
  else if (s < 32) adjPool = NAME_ADJECTIVES.muted;
  else if (s > 68) adjPool = NAME_ADJECTIVES.vivid;
  else adjPool = NAME_ADJECTIVES.mid;

  let nounPool = NEUTRAL_NOUNS;
  if (s >= 14) {
    const bucket = NAME_NOUNS_BY_HUE.find((entry) => h < entry.maxHue);
    nounPool = bucket ? bucket.nouns : NEUTRAL_NOUNS;
  }

  for (let tries = 0; tries < 20; tries++) {
    const name = `${pick(adjPool, rng)} ${pick(nounPool, rng)}`;
    if (!usedNames.has(name)) {
      usedNames.add(name);
      return name;
    }
  }
  const fallback = `${pick(adjPool, rng)} Tint`;
  usedNames.add(fallback);
  return fallback;
}

export const ROUND_TIERS = [
  { index: 0, id: 'warmup', label: 'Warm-Up', badge: '2 Pigments' },
  { index: 1, id: 'tint', label: 'Tint & Glow', badge: '3 Pigments' },
  { index: 2, id: 'earth', label: 'Earth & Muted', badge: '3 Pigments' },
  { index: 3, id: 'masterpiece', label: 'Masterpiece', badge: 'Complex' },
];

function sampleRecipeForTier(tierId, rng) {
  const chroms = shuffle(CHROMATIC_IDS, rng);
  const recipe = {};

  if (tierId === 'warmup') {
    // 2 pigments, integer drops (2-5 total)
    const useWhite = rng() < 0.35;
    if (useWhite) {
      recipe[chroms[0]] = pick([1, 2], rng);
      recipe.white = pick([1, 2, 3], rng);
    } else {
      recipe[chroms[0]] = pick([1, 2, 3], rng);
      recipe[chroms[1]] = pick([1, 2], rng);
    }
  } else if (tierId === 'tint') {
    // 3 pigments: White + 2 chromatics, integer drops (4-7 total)
    recipe.white = pick([2, 3, 4], rng);
    recipe[chroms[0]] = pick([1, 2], rng);
    recipe[chroms[1]] = 1;
  } else if (tierId === 'earth') {
    // Muted / earthy: 2 chromatics + (black or 3rd chromatic), optional white, allows 0.5
    recipe[chroms[0]] = pick([1, 2, 3], rng);
    recipe[chroms[1]] = pick([1, 1.5, 2], rng);
    if (rng() < 0.55) {
      recipe.black = pick([0.5, 1], rng);
      if (rng() < 0.55) recipe.white = pick([1, 2], rng);
    } else {
      recipe[chroms[2]] = pick([0.5, 1], rng);
      if (rng() < 0.5) recipe.white = pick([1, 2], rng);
    }
  } else {
    // Masterpiece: 3-4 pigments with subtle half-drop balance
    recipe[chroms[0]] = pick([1.5, 2, 2.5, 3], rng);
    recipe[chroms[1]] = pick([0.5, 1, 1.5, 2], rng);
    if (rng() < 0.65) {
      recipe.white = pick([1, 2, 3], rng);
      recipe[rng() < 0.55 ? 'black' : chroms[2]] = pick([0.5, 1], rng);
    } else {
      recipe[chroms[2]] = pick([0.5, 1, 1.5], rng);
      recipe.black = 0.5;
    }
  }

  return recipe;
}

function isGoodTargetHex(hex) {
  const lab = hexToLab(hex);
  // Avoid near-pure-black or near-pure-white targets
  return lab.L >= 18 && lab.L <= 90;
}

/**
 * Generates a deterministic 4-round Daily Puzzle for any YYYY-MM-DD date string.
 */
export function generateDailyPuzzle(dateStr) {
  const puzzleNumber = getPuzzleNumber(dateStr);
  const rng = mulberry32(hashString(`huebris-v1::${dateStr}`));
  const theme = DAILY_THEMES[(puzzleNumber - 1) % DAILY_THEMES.length];

  const rounds = [];
  const usedNames = new Set();

  for (const tier of ROUND_TIERS) {
    let chosen = null;

    for (let attempt = 0; attempt < 90; attempt++) {
      const recipe = sampleRecipeForTier(tier.id, rng);
      const mixed = mixPigments(recipe);
      if (!mixed || !isGoodTargetHex(mixed.hex)) continue;

      // Enforce perceptual distinctness from earlier rounds (ΔE >= 22)
      const tooClose = rounds.some((prev) => deltaEHex(prev.hex, mixed.hex) < 22);
      if (tooClose) continue;

      chosen = {
        roundIndex: tier.index,
        tierId: tier.id,
        tierLabel: tier.label,
        tierBadge: tier.badge,
        hex: mixed.hex,
        recipe,
        name: generateColorName(mixed.hex, rng, usedNames),
      };
      break;
    }

    // Guaranteed fallback if tight constraints ever exhaust attempts
    if (!chosen) {
      const fallbackRecipe = { red: 1, yellow: 1, white: tier.index + 1 };
      const mixed = mixPigments(fallbackRecipe);
      chosen = {
        roundIndex: tier.index,
        tierId: tier.id,
        tierLabel: tier.label,
        tierBadge: tier.badge,
        hex: mixed.hex,
        recipe: fallbackRecipe,
        name: generateColorName(mixed.hex, rng, usedNames),
      };
    }

    rounds.push(chosen);
  }

  return {
    dateStr,
    puzzleNumber,
    theme,
    rounds,
  };
}

/**
 * Generates a random guaranteed-mixable Practice color for the chosen difficulty.
 */
export function generatePracticeColor(difficulty = 'standard') {
  const rng = Math.random;
  const tierMap = {
    warmup: 'warmup',
    standard: rng() < 0.5 ? 'tint' : 'earth',
    master: 'masterpiece',
  };
  const tierId = tierMap[difficulty] || 'tint';

  for (let i = 0; i < 40; i++) {
    const recipe = sampleRecipeForTier(tierId, rng);
    const mixed = mixPigments(recipe);
    if (mixed && isGoodTargetHex(mixed.hex)) {
      return {
        hex: mixed.hex,
        recipe,
        name: generateColorName(mixed.hex, rng),
        difficulty,
      };
    }
  }
  const fallback = { cyan: 1, yellow: 1, white: 2 };
  const mixed = mixPigments(fallback);
  return {
    hex: mixed.hex,
    recipe: fallback,
    name: generateColorName(mixed.hex, rng),
    difficulty,
  };
}

export function getRecipePigmentIds(recipe) {
  if (!recipe) return [];
  return PIGMENTS.filter((p) => (recipe[p.id] || 0) > 0).map((p) => p.id);
}

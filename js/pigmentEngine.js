/**
 * Huebris — Kubelka-Munk Subtractive Spectral Pigment Engine
 * Simulates real acrylic/oil paint mixing across 10 visible wavelengths (410–680 nm)
 * using CIE 1931 2° D65 color matching functions and Kubelka-Munk K/S blending.
 */

// Raw CIE 1931 2° × D65 weights at 410, 440, 470, 500, 530, 560, 590, 620, 650, 680 nm
const RAW_W_X = [3.98, 36.54, 22.45, 0.54, 17.82, 59.45, 91.03, 74.93, 22.68, 3.66];
const RAW_W_Y = [0.11, 2.41, 10.46, 35.34, 92.84, 99.50, 67.15, 33.41, 8.56, 1.33];
const RAW_W_Z = [18.98, 183.27, 147.95, 29.76, 4.54, 0.39, 0.10, 0.02, 0.00, 0.00];

// Normalize so flat reflectance R(λ) = 1.0 integrates exactly to D65 reference white
const D65_XN = 0.95047;
const D65_YN = 1.00000;
const D65_ZN = 1.08883;

function normalizeWeights(arr, targetSum) {
  const sum = arr.reduce((a, b) => a + b, 0);
  return arr.map((v) => (v / sum) * targetSum);
}

const W_X = normalizeWeights(RAW_W_X, D65_XN);
const W_Y = normalizeWeights(RAW_W_Y, D65_YN);
const W_Z = normalizeWeights(RAW_W_Z, D65_ZN);

const BAND_COUNT = 10;

function reflectanceToKS(r) {
  const clamped = Math.min(0.995, Math.max(0.005, r));
  return ((1 - clamped) * (1 - clamped)) / (2 * clamped);
}

function ksToReflectance(ks) {
  const k = Math.max(0, ks);
  return 1 + k - Math.sqrt(k * k + 2 * k);
}

function linearToSrgbByte(c) {
  const clamped = Math.min(1, Math.max(0, c));
  const gamma =
    clamped <= 0.0031308
      ? 12.92 * clamped
      : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return Math.round(Math.min(255, Math.max(0, gamma * 255)));
}

function spectrumToRgb(reflectance) {
  let X = 0;
  let Y = 0;
  let Z = 0;
  for (let i = 0; i < BAND_COUNT; i++) {
    const r = reflectance[i];
    X += r * W_X[i];
    Y += r * W_Y[i];
    Z += r * W_Z[i];
  }

  // Standard CIE XYZ (D65) -> Linear sRGB matrix
  const lr = 3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z;
  const lg = -0.9692660 * X + 1.8760108 * Y + 0.0415560 * Z;
  const lb = 0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z;

  const r = linearToSrgbByte(lr);
  const g = linearToSrgbByte(lg);
  const b = linearToSrgbByte(lb);
  const hex =
    '#' +
    r.toString(16).padStart(2, '0') +
    g.toString(16).padStart(2, '0') +
    b.toString(16).padStart(2, '0');
  return { r, g, b, hex: hex.toUpperCase() };
}

const RAW_PIGMENTS = [
  {
    id: 'red',
    name: 'Red',
    artistName: 'Cadmium',
    key: '1',
    symbol: '●',
    strength: 1.1,
    spectrum: [0.03, 0.02, 0.02, 0.02, 0.03, 0.05, 0.34, 0.78, 0.88, 0.90],
  },
  {
    id: 'yellow',
    name: 'Yellow',
    artistName: 'Hansa',
    key: '2',
    symbol: '▲',
    strength: 0.95,
    spectrum: [0.02, 0.02, 0.04, 0.32, 0.82, 0.92, 0.94, 0.93, 0.92, 0.90],
  },
  {
    id: 'blue',
    name: 'Blue',
    artistName: 'Cobalt',
    key: '3',
    symbol: '■',
    strength: 1.2,
    spectrum: [0.56, 0.78, 0.68, 0.42, 0.22, 0.05, 0.02, 0.02, 0.03, 0.07],
  },
  {
    id: 'cyan',
    name: 'Cyan',
    artistName: 'Phthalo',
    key: '4',
    symbol: '◆',
    strength: 1.15,
    spectrum: [0.22, 0.60, 0.84, 0.85, 0.58, 0.14, 0.03, 0.02, 0.02, 0.03],
  },
  {
    id: 'magenta',
    name: 'Magenta',
    artistName: 'Quin.',
    key: '5',
    symbol: '★',
    strength: 1.1,
    spectrum: [0.64, 0.56, 0.26, 0.04, 0.02, 0.04, 0.24, 0.74, 0.86, 0.88],
  },
  {
    id: 'white',
    name: 'White',
    artistName: 'Titanium',
    key: '6',
    symbol: '○',
    strength: 0.85,
    spectrum: [0.92, 0.95, 0.96, 0.96, 0.96, 0.96, 0.96, 0.96, 0.96, 0.95],
  },
  {
    id: 'black',
    name: 'Black',
    artistName: 'Mars',
    key: '7',
    symbol: '✕',
    strength: 1.65,
    spectrum: [0.028, 0.028, 0.029, 0.029, 0.029, 0.029, 0.029, 0.030, 0.030, 0.031],
  },
];

export const PIGMENTS = RAW_PIGMENTS.map((p) => {
  const ks = p.spectrum.map(reflectanceToKS);
  const rgb = spectrumToRgb(p.spectrum);
  return {
    ...p,
    ks,
    rgb,
    hex: rgb.hex,
  };
});

export const PIGMENT_MAP = Object.fromEntries(PIGMENTS.map((p) => [p.id, p]));

export function getTotalDrops(drops) {
  if (!drops) return 0;
  let total = 0;
  for (const id of Object.keys(drops)) {
    const val = drops[id];
    if (val > 0) total += val;
  }
  return Math.round(total * 100) / 100;
}

/**
 * Mix a map of pigment drop counts { red: 1, yellow: 0.5, ... } using
 * Kubelka-Munk spectral subtractive blending.
 */
export function mixPigments(drops) {
  const totalDrops = getTotalDrops(drops);
  if (totalDrops <= 0) {
    return null;
  }

  let weightSum = 0;
  const ksMix = new Array(BAND_COUNT).fill(0);

  for (const pigment of PIGMENTS) {
    const amount = drops[pigment.id] || 0;
    if (amount <= 0) continue;
    const w = amount * pigment.strength;
    weightSum += w;
    for (let i = 0; i < BAND_COUNT; i++) {
      ksMix[i] += w * pigment.ks[i];
    }
  }

  if (weightSum <= 0) return null;

  const reflectance = new Array(BAND_COUNT);
  for (let i = 0; i < BAND_COUNT; i++) {
    reflectance[i] = ksToReflectance(ksMix[i] / weightSum);
  }

  const rgb = spectrumToRgb(reflectance);
  return {
    ...rgb,
    totalDrops,
  };
}

/**
 * Returns sorted array of active pigments with drop count and percentage share.
 */
export function getNormalizedRatios(drops) {
  const total = getTotalDrops(drops);
  if (total <= 0) return [];
  return PIGMENTS.filter((p) => (drops[p.id] || 0) > 0)
    .map((p) => {
      const amount = Math.round(drops[p.id] * 100) / 100;
      return {
        pigment: p,
        amount,
        percent: Math.round((amount / total) * 100),
      };
    })
    .sort((a, b) => b.amount - a.amount);
}

export function formatDropAmount(val) {
  if (val === 0.5) return '½';
  const rounded = Math.round(val * 10) / 10;
  if (Number.isInteger(rounded)) return String(rounded);
  const whole = Math.floor(rounded);
  const frac = Math.round((rounded - whole) * 10) / 10;
  if (frac === 0.5) return whole > 0 ? `${whole}½` : '½';
  return String(rounded);
}

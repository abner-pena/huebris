/**
 * Huebris — Perceptual Color Science, Exact CIEDE2000 & Actionable Coaching
 */

import { PIGMENTS, formatDropAmount, getTotalDrops } from './pigmentEngine.js';

export function hexToRgb(hex) {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex(r, g, b) {
  const clamp = (v) => Math.min(255, Math.max(0, Math.round(v)));
  return (
    '#' +
    clamp(r).toString(16).padStart(2, '0') +
    clamp(g).toString(16).padStart(2, '0') +
    clamp(b).toString(16).padStart(2, '0')
  ).toUpperCase();
}

export function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;

  let h = 0;
  let s = 0;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    switch (max) {
      case rn:
        h = ((gn - bn) / d) % 6;
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }

  return { h, s: Math.round(s * 100), l: Math.round(l * 100) };
}

function srgbToLinear(c) {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function rgbToXyz(r, g, b) {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);
  return {
    x: 0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb,
    y: 0.2126729 * lr + 0.7151522 * lg + 0.0721750 * lb,
    z: 0.0193339 * lr + 0.1191920 * lg + 0.9503041 * lb,
  };
}

export function xyzToLab(x, y, z) {
  const xn = 0.95047;
  const yn = 1.00000;
  const zn = 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x / xn);
  const fy = f(y / yn);
  const fz = f(z / zn);
  return {
    L: 116 * fy - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  };
}

export function hexToLab(hex) {
  const { r, g, b } = hexToRgb(hex);
  const { x, y, z } = rgbToXyz(r, g, b);
  return xyzToLab(x, y, z);
}

/**
 * Exact CIEDE2000 perceptual color difference (ΔE00).
 */
export function deltaE2000(lab1, lab2) {
  const rad2deg = 180 / Math.PI;
  const deg2rad = Math.PI / 180;

  const L1 = lab1.L;
  const a1 = lab1.a;
  const b1 = lab1.b;
  const L2 = lab2.L;
  const a2 = lab2.a;
  const b2 = lab2.b;

  const C1 = Math.sqrt(a1 * a1 + b1 * b1);
  const C2 = Math.sqrt(a2 * a2 + b2 * b2);
  const Cbar = (C1 + C2) / 2;
  const Cbar7 = Math.pow(Cbar, 7);
  const G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + 6103515625))); // 25^7

  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.sqrt(a1p * a1p + b1 * b1);
  const C2p = Math.sqrt(a2p * a2p + b2 * b2);

  const hp = (ap, bp) => {
    if (ap === 0 && bp === 0) return 0;
    let h = Math.atan2(bp, ap) * rad2deg;
    if (h < 0) h += 360;
    return h;
  };
  const h1p = hp(a1p, b1);
  const h2p = hp(a2p, b2);

  const dLp = L2 - L1;
  const dCp = C2p - C1p;

  let dhp = 0;
  if (C1p * C2p !== 0) {
    const diff = h2p - h1p;
    if (Math.abs(diff) <= 180) dhp = diff;
    else if (diff > 180) dhp = diff - 360;
    else dhp = diff + 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * deg2rad);

  const Lbarp = (L1 + L2) / 2;
  const Cbarp = (C1p + C2p) / 2;

  let hbarp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) hbarp = (h1p + h2p) / 2;
    else if (h1p + h2p < 360) hbarp = (h1p + h2p + 360) / 2;
    else hbarp = (h1p + h2p - 360) / 2;
  }

  const T =
    1 -
    0.17 * Math.cos((hbarp - 30) * deg2rad) +
    0.24 * Math.cos(2 * hbarp * deg2rad) +
    0.32 * Math.cos((3 * hbarp + 6) * deg2rad) -
    0.20 * Math.cos((4 * hbarp - 63) * deg2rad);

  const dTheta = 30 * Math.exp(-Math.pow((hbarp - 275) / 25, 2));
  const Cbarp7 = Math.pow(Cbarp, 7);
  const RC = 2 * Math.sqrt(Cbarp7 / (Cbarp7 + 6103515625));
  const L50sq = Math.pow(Lbarp - 50, 2);
  const SL = 1 + (0.015 * L50sq) / Math.sqrt(20 + L50sq);
  const SC = 1 + 0.045 * Cbarp;
  const SH = 1 + 0.015 * Cbarp * T;
  const RT = -Math.sin(2 * dTheta * deg2rad) * RC;

  const termL = dLp / SL;
  const termC = dCp / SC;
  const termH = dHp / SH;

  return Math.sqrt(termL * termL + termC * termC + termH * termH + RT * termC * termH);
}

export function deltaEHex(hex1, hex2) {
  return deltaE2000(hexToLab(hex1), hexToLab(hex2));
}

export function scoreFromDeltaE(de) {
  if (de <= 0.75) return 100.0;
  const d = de - 0.75;
  const raw = 100 * Math.exp(-0.0175 * Math.pow(d, 1.08));
  return Math.round(Math.min(100, Math.max(0, raw)) * 10) / 10;
}

export function getScoreTier(score) {
  if (score >= 99.0) {
    return { label: 'Perfect Match', stars: 3, emoji: '🟩✨', shortEmoji: '🟩', key: 'perfect' };
  }
  if (score >= 95.0) {
    return { label: 'Masterpiece', stars: 3, emoji: '🟩', shortEmoji: '🟩', key: 'master' };
  }
  if (score >= 88.0) {
    return { label: 'Close Eye', stars: 2, emoji: '🟨', shortEmoji: '🟨', key: 'close' };
  }
  if (score >= 76.0) {
    return { label: 'Warm', stars: 1, emoji: '🟧', shortEmoji: '🟧', key: 'warm' };
  }
  return { label: 'Keep Mixing', stars: 0, emoji: '⬜', shortEmoji: '⬜', key: 'off' };
}

export function getDailyRank(avgScore) {
  if (avgScore >= 98) return 'Grand Colorist';
  if (avgScore >= 94) return 'Master Mixer';
  if (avgScore >= 89) return 'Gallery Artist';
  if (avgScore >= 82) return 'Studio Painter';
  if (avgScore >= 72) return 'Color Apprentice';
  return 'Fresh Palette';
}

/**
 * Computes human-readable perceptual coaching + exact best 1-step corrective pigment move.
 */
export function computeCoaching(userDrops, userHex, targetHex, mixPigmentsFn) {
  const userLab = hexToLab(userHex);
  const targetLab = hexToLab(targetHex);
  const de = deltaE2000(userLab, targetLab);
  const currentScore = scoreFromDeltaE(de);

  const dL = userLab.L - targetLab.L;
  const userC = Math.sqrt(userLab.a * userLab.a + userLab.b * userLab.b);
  const targetC = Math.sqrt(targetLab.a * targetLab.a + targetLab.b * targetLab.b);
  const dC = userC - targetC;
  const da = userLab.a - targetLab.a;
  const db = userLab.b - targetLab.b;

  const traits = [];
  if (de < 1.4) {
    traits.push('Virtually indistinguishable to the human eye');
  } else {
    if (dL < -3.5) traits.push(dL < -10 ? 'Too dark' : 'Slightly too dark');
    else if (dL > 3.5) traits.push(dL > 10 ? 'Too light' : 'Slightly too light');

    if (dC > 5) traits.push('too vivid');
    else if (dC < -5) traits.push('too muted');

    // Warm/cool/green-red axis
    if (Math.abs(da) > 5 || Math.abs(db) > 5) {
      if (da > 5 && db > 3) traits.push('too warm');
      else if (da < -5 && db < -3) traits.push('too cool');
      else if (da > 6) traits.push('too reddish');
      else if (da < -6) traits.push('too greenish');
      else if (db > 6) traits.push('too yellow');
      else if (db < -6) traits.push('too blue');
    }

    if (traits.length === 0) {
      traits.push('Very close — just a tiny undertone difference');
    }
  }

  // Find best single-step pigment adjustment (guaranteed valid from our 7 Daily pigments)
  let bestFix = null;
  if (currentScore < 98.5 && userDrops && getTotalDrops(userDrops) > 0) {
    let bestGain = 1.2;
    const steps = [0.5, 1.0, -0.5, -1.0];

    for (const pigment of PIGMENTS) {
      const curAmt = userDrops[pigment.id] || 0;
      for (const delta of steps) {
        const nextAmt = Math.round((curAmt + delta) * 10) / 10;
        if (nextAmt < 0) continue;
        const candidate = { ...userDrops, [pigment.id]: nextAmt };
        if (getTotalDrops(candidate) <= 0) continue;

        const mixed = mixPigmentsFn(candidate);
        if (!mixed) continue;
        const nextScore = scoreFromDeltaE(deltaE2000(hexToLab(mixed.hex), targetLab));
        const gain = Math.round((nextScore - currentScore) * 10) / 10;
        if (gain > bestGain) {
          bestGain = gain;
          const absDelta = Math.abs(delta);
          const action =
            delta > 0
              ? `add ${formatDropAmount(absDelta)} drop ${pigment.name}`
              : `${formatDropAmount(absDelta)} less drop ${pigment.name}`;
          bestFix = {
            pigmentId: pigment.id,
            pigmentName: pigment.name,
            delta,
            gain,
            text: `Best 1-step fix: ${action} (+${gain.toFixed(1)}%)`,
          };
        }
      }
    }
  }

  const summary =
    traits[0].charAt(0).toUpperCase() +
    traits[0].slice(1) +
    (traits.length > 1 ? ' · ' + traits.slice(1).join(' · ') : '');

  return {
    summary,
    bestFix,
    deltas: { dL, dC, da, db },
  };
}

/**
 * Classifies a target hex into a hue family for Color DNA analytics.
 */
export function classifyHueFamily(hex) {
  const { r, g, b } = hexToRgb(hex);
  const { h, s, l } = rgbToHsl(r, g, b);
  if (s < 18 || l < 14 || l > 90) return 'Neutrals & Earths';
  if (h < 22 || h >= 340) return 'Reds & Corals';
  if (h < 68) return 'Oranges & Yellows';
  if (h < 175) return 'Greens & Teals';
  if (h < 252) return 'Blues & Indigos';
  return 'Purples & Pinks';
}

export function isLightColor(hex) {
  const { r, g, b } = hexToRgb(hex);
  // Relative luminance heuristic for readable text contrast
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6;
}

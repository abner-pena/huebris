/**
 * Huebris — Spoiler-Free Share Text & Museum-Grade Studio PNG Card Renderer
 */

import { getDailyRank, getScoreTier, isLightColor } from './colorMath.js';
import { formatDateDisplay } from './dailyGenerator.js';
import { getTotalDrops } from './pigmentEngine.js';

export function buildShareText(run, puzzle, streakInfo) {
  const pips = run.rounds.map((r) => getScoreTier(r.score).emoji).join(' ');
  const totalDrops = run.rounds.reduce((sum, r) => sum + getTotalDrops(r.userDrops), 0);
  const badges = [];
  if (run.masterEye) badges.push('👁️ Master Eye');
  if (run.hintsUsed === 0) badges.push('🌿 No Hints');

  const lines = [
    `Huebris #${puzzle.puzzleNumber} · ${puzzle.theme.name}`,
    `${run.totalScore.toFixed(1)} / 400 (${run.avgScore.toFixed(1)}% avg) · ${getDailyRank(run.avgScore)}`,
    `${pips}${streakInfo && streakInfo.effectiveCurrent > 0 ? `  🔥 ${streakInfo.effectiveCurrent}d streak` : ''}`,
    `${badges.length ? badges.join(' · ') + ' · ' : ''}${Math.round(totalDrops * 10) / 10} drops`,
    `https://abner-pena.github.io/huebris/`,
  ];

  return lines.join('\n');
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Renders a 1080x1350 Pantone-inspired Studio Swatch Card PNG and triggers download.
 */
export function renderStudioCardPng(run, puzzle, streakInfo) {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Gallery studio paper background
  ctx.fillStyle = '#F3F1EC';
  ctx.fillRect(0, 0, W, H);

  // Subtle museum frame border
  ctx.strokeStyle = '#DDD9D0';
  ctx.lineWidth = 4;
  roundRect(ctx, 36, 36, W - 72, H - 72, 28);
  ctx.stroke();

  // Header
  ctx.fillStyle = '#1E1D1B';
  ctx.font = '700 42px Georgia, serif';
  ctx.fillText('Huebris', 84, 126);

  ctx.fillStyle = '#6E6A62';
  ctx.font = '600 24px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`DAILY #${puzzle.puzzleNumber}  ·  ${formatDateDisplay(puzzle.dateStr).toUpperCase()}`, W - 84, 122);
  ctx.textAlign = 'left';

  // Theme title
  ctx.fillStyle = '#1E1D1B';
  ctx.font = '600 54px Georgia, serif';
  ctx.fillText(puzzle.theme.name, 84, 206);

  ctx.fillStyle = '#747068';
  ctx.font = '400 26px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(puzzle.theme.subtitle, 84, 248);

  // 4 split Target-vs-Yours swatch bars
  const startY = 296;
  const rowH = 196;
  const gap = 22;
  const cardW = W - 168;

  run.rounds.forEach((rd, i) => {
    const y = startY + i * (rowH + gap);
    const swatchH = 128;

    // White Pantone card backing
    ctx.save();
    roundRect(ctx, 84, y, cardW, rowH, 18);
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = 'rgba(20,18,14,0.07)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 4;
    ctx.fill();
    ctx.restore();

    // Clipped split swatch (zero gap between Target and Yours!)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(84 + 18, y);
    ctx.lineTo(84 + cardW - 18, y);
    ctx.quadraticCurveTo(84 + cardW, y, 84 + cardW, y + 18);
    ctx.lineTo(84 + cardW, y + swatchH);
    ctx.lineTo(84, y + swatchH);
    ctx.lineTo(84, y + 18);
    ctx.quadraticCurveTo(84, y, 84 + 18, y);
    ctx.closePath();
    ctx.clip();

    ctx.fillStyle = rd.targetHex;
    ctx.fillRect(84, y, cardW / 2, swatchH);
    ctx.fillStyle = rd.userHex;
    ctx.fillRect(84 + cardW / 2, y, cardW / 2, swatchH);

    // Subtle Target / Yours micro labels
    ctx.font = '600 18px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = isLightColor(rd.targetHex) ? 'rgba(20,20,20,0.62)' : 'rgba(255,255,255,0.78)';
    ctx.fillText('TARGET', 106, y + 34);
    ctx.textAlign = 'right';
    ctx.fillStyle = isLightColor(rd.userHex) ? 'rgba(20,20,20,0.62)' : 'rgba(255,255,255,0.78)';
    ctx.fillText('YOUR MIX', 84 + cardW - 22, y + 34);
    ctx.textAlign = 'left';
    ctx.restore();

    // Card footer info
    ctx.fillStyle = '#1E1D1B';
    ctx.font = '700 26px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(rd.targetName, 108, y + swatchH + 44);

    ctx.fillStyle = '#7A766E';
    ctx.font = '500 20px ui-monospace, monospace';
    ctx.fillText(`${rd.targetHex}  →  ${rd.userHex}`, 430, y + swatchH + 43);

    ctx.textAlign = 'right';
    ctx.fillStyle = rd.score >= 95 ? '#1D6F42' : rd.score >= 88 ? '#8A6314' : '#3C3A36';
    ctx.font = '700 30px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(`${rd.score.toFixed(1)}%`, 84 + cardW - 24, y + swatchH + 45);
    ctx.textAlign = 'left';
  });

  // Summary footer band
  const footerY = 1178;
  ctx.fillStyle = '#1E1D1B';
  roundRect(ctx, 84, footerY, cardW, 108, 20);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 38px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(`${run.totalScore.toFixed(1)} / 400`, 118, footerY + 56);

  ctx.fillStyle = '#B8B4AC';
  ctx.font = '500 22px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(`${run.avgScore.toFixed(1)}% avg · ${getDailyRank(run.avgScore)}`, 118, footerY + 88);

  const metaParts = [];
  if (streakInfo && streakInfo.effectiveCurrent > 0) {
    metaParts.push(`${streakInfo.effectiveCurrent}-day streak`);
  }
  if (run.masterEye) metaParts.push('Master Eye');
  if (run.hintsUsed === 0) metaParts.push('No Hints');

  ctx.textAlign = 'right';
  ctx.fillStyle = '#EAE6DE';
  ctx.font = '600 24px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(metaParts.join('  ·  ') || 'Huebris Studio', 84 + cardW - 34, footerY + 62);
  ctx.textAlign = 'left';

  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.download = `huebris-${puzzle.puzzleNumber}.png`;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return dataUrl;
}

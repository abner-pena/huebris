/**
 * Huebris — Tactile Interactive Porcelain Mixing Bowl Canvas
 * Renders 3D-lit paint drops, organic landing ripples, pointer/touch palette-knife
 * stirring with marbleized swirl ribbons, quick ~0.9s auto-swirl, and Master Eye cover.
 */

import { hexToRgb } from './colorMath.js';

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpHex(hexA, hexB, t) {
  if (!hexA) return hexB;
  if (!hexB) return hexA;
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const r = Math.round(lerp(a.r, b.r, t));
  const g = Math.round(lerp(a.g, b.g, t));
  const bl = Math.round(lerp(a.b, b.b, t));
  return `rgb(${r}, ${g}, ${bl})`;
}

export class MixingBowlCanvas {
  constructor(canvas, { onStirProgress, onSwirlComplete } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onStirProgress = onStirProgress || (() => {});
    this.onSwirlComplete = onSwirlComplete || (() => {});

    this.size = 300;
    this.dpr = window.devicePixelRatio || 1;

    // Bowl visual state
    this.mixedBaseColor = null; // Hex of previously swirled pool
    this.targetMixedColor = null; // True Kubelka-Munk hex of all current drops
    this.totalDrops = 0;
    this.unmixedBlobs = [];
    this.mixProgress = 1; // 0 = freshly dropped unmixed blobs, 1 = fully uniform pool
    this.swirlAngle = 0;
    this.isBlindMode = false;
    this.isLocked = false;
    this.theme = 'studio';
    this.reducedMotion = false;

    // Interactive stirring state
    this.isDragging = false;
    this.lastPointer = null;
    this.stirTrail = [];
    this.ripples = [];
    this.animatingSwirl = false;
    this.swirlResolver = null;
    this.rafId = null;
    this.lastFrameTime = 0;

    this._bindEvents();
    this.resize();
    this._startLoop();
  }

  _bindEvents() {
    const getPos = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.isLocked || this.totalDrops <= 0 || this.animatingSwirl) return;
      const pos = getPos(e);
      if (!this._isInsideBowl(pos.x, pos.y)) return;
      this.isDragging = true;
      this.lastPointer = pos;
      this.canvas.setPointerCapture(e.pointerId);
      this.stirTrail.push({ x: pos.x, y: pos.y, alpha: 0.7 });
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.isDragging || this.isLocked) return;
      const pos = getPos(e);
      if (!this.lastPointer) {
        this.lastPointer = pos;
        return;
      }
      const dx = pos.x - this.lastPointer.x;
      const dy = pos.y - this.lastPointer.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 2) return;

      const cx = this.size / 2;
      const cy = this.size / 2;
      const cross = (this.lastPointer.x - cx) * dy - (this.lastPointer.y - cy) * dx;
      const dir = cross >= 0 ? 1 : -1;

      this.swirlAngle += dir * Math.min(0.28, dist * 0.012);
      if (this.mixProgress < 1) {
        const prev = this.mixProgress;
        this.mixProgress = Math.min(1, this.mixProgress + Math.min(0.11, dist * 0.0042));
        this.onStirProgress(this.mixProgress);
        if (prev < 1 && this.mixProgress >= 0.98) {
          this.mixProgress = 1;
          this.mixedBaseColor = this.targetMixedColor;
          this.unmixedBlobs = [];
          this.onSwirlComplete();
        }
      }

      this.stirTrail.push({ x: pos.x, y: pos.y, alpha: 0.75 });
      if (this.stirTrail.length > 18) this.stirTrail.shift();
      this.lastPointer = pos;
    });

    const endDrag = () => {
      this.isDragging = false;
      this.lastPointer = null;
    };
    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);

    window.addEventListener('resize', () => this.resize());
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => this.resize());
      ro.observe(this.canvas);
    }
  }

  _isInsideBowl(x, y) {
    const cx = this.size / 2;
    const cy = this.size / 2;
    const innerR = this.size * 0.4;
    return Math.hypot(x - cx, y - cy) <= innerR;
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const measured = Math.min(rect.width || 0, rect.height || 0);
    if (measured <= 0) return;
    const size = Math.max(110, measured);
    this.size = size;
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(size * this.dpr);
    this.canvas.height = Math.round(size * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  setAppearance({ theme, reducedMotion, isBlindMode, isLocked }) {
    if (theme !== undefined) this.theme = theme;
    if (reducedMotion !== undefined) this.reducedMotion = reducedMotion;
    if (isBlindMode !== undefined) this.isBlindMode = isBlindMode;
    if (isLocked !== undefined) this.isLocked = isLocked;
  }

  /**
   * Adds a visual paint drop blob into the bowl.
   */
  addDrop(pigment, amount, newTargetMixedHex, newTotalDrops) {
    this.targetMixedColor = newTargetMixedHex;
    this.totalDrops = newTotalDrops;

    // Position organically around center using golden angle
    const idx = this.unmixedBlobs.length;
    const golden = idx * 2.39996 + (Math.random() - 0.5) * 0.35;
    const spread = Math.min(0.22, 0.06 + Math.sqrt(idx) * 0.048);
    const radius = this.size * spread;
    const cx = this.size / 2;
    const cy = this.size / 2;

    const blobR = amount < 1 ? this.size * 0.058 : this.size * 0.082;
    const x = cx + Math.cos(golden) * radius;
    const y = cy + Math.sin(golden) * radius;

    this.unmixedBlobs.push({
      pigmentId: pigment.id,
      color: pigment.hex,
      amount,
      angle: golden,
      distRatio: spread,
      r: blobR,
      bornAt: performance.now(),
    });

    this.ripples.push({
      x,
      y,
      r: blobR * 0.6,
      maxR: blobR * 2.2,
      alpha: 0.45,
      color: pigment.hex,
    });

    // Mark as needing swirl when a new blob lands
    this.mixProgress = 0;
  }

  /**
   * Synchronizes the bowl after Undo / Toss Half / Clear / Restore.
   */
  syncState({ totalDrops, targetMixedHex, alreadyMixed = false, blobList = null }) {
    this.totalDrops = totalDrops;
    this.targetMixedColor = targetMixedHex;
    if (totalDrops <= 0 || !targetMixedHex) {
      this.mixedBaseColor = null;
      this.unmixedBlobs = [];
      this.mixProgress = 1;
      this.ripples = [];
      return;
    }

    if (alreadyMixed) {
      this.mixedBaseColor = targetMixedHex;
      this.unmixedBlobs = [];
      this.mixProgress = 1;
      return;
    }

    if (blobList) {
      const cx = this.size / 2;
      this.unmixedBlobs = blobList.map((item, idx) => {
        const golden = idx * 2.39996;
        const spread = Math.min(0.22, 0.05 + Math.sqrt(idx) * 0.045);
        return {
          pigmentId: item.pigment.id,
          color: item.pigment.hex,
          amount: item.amount,
          angle: golden,
          distRatio: spread,
          r: item.amount < 1 ? cx * 0.115 : cx * 0.16,
          bornAt: performance.now() - 400,
        };
      });
      this.mixProgress = 0;
    } else if (this.unmixedBlobs.length > 0) {
      this.unmixedBlobs.pop();
      if (this.unmixedBlobs.length === 0) {
        this.mixedBaseColor = targetMixedHex;
        this.mixProgress = 1;
      }
    } else {
      this.mixedBaseColor = targetMixedHex;
      this.mixProgress = 1;
    }
  }

  /**
   * Triggers a crisp, tactile ~900ms auto-swirl animation (instant if reducedMotion).
   */
  triggerSwirl(durationMs = 880) {
    if (this.totalDrops <= 0 || !this.targetMixedColor) {
      return Promise.resolve();
    }
    if (this.reducedMotion || durationMs <= 0) {
      this.mixProgress = 1;
      this.mixedBaseColor = this.targetMixedColor;
      this.unmixedBlobs = [];
      this.onSwirlComplete();
      return Promise.resolve();
    }

    if (this.animatingSwirl) {
      return new Promise((resolve) => {
        const prev = this.swirlResolver;
        this.swirlResolver = () => {
          if (prev) prev();
          resolve();
        };
      });
    }

    this.animatingSwirl = true;
    const startTime = performance.now();
    const startProgress = this.mixProgress;
    const startAngle = this.swirlAngle;

    return new Promise((resolve) => {
      this.swirlResolver = resolve;
      const step = (now) => {
        const elapsed = now - startTime;
        const t = Math.min(1, elapsed / durationMs);
        // Smooth easeOutCubic
        const eased = 1 - Math.pow(1 - t, 3);
        this.mixProgress = lerp(startProgress, 1, eased);
        this.swirlAngle = startAngle + eased * Math.PI * 3.4;
        this.onStirProgress(this.mixProgress);

        if (t < 1) {
          requestAnimationFrame(step);
        } else {
          this.animatingSwirl = false;
          this.mixProgress = 1;
          this.mixedBaseColor = this.targetMixedColor;
          this.unmixedBlobs = [];
          this.onSwirlComplete();
          const done = this.swirlResolver;
          this.swirlResolver = null;
          if (done) done();
        }
      };
      requestAnimationFrame(step);
    });
  }

  hasUnswirledPaint() {
    return this.totalDrops > 0 && (this.mixProgress < 0.98 || this.unmixedBlobs.length > 0);
  }

  _startLoop() {
    const loop = (now) => {
      const dt = Math.min(50, now - (this.lastFrameTime || now));
      this.lastFrameTime = now;
      this._updateParticles(dt);
      this._draw(now);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  _updateParticles(dt) {
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.r += dt * 0.055;
      rp.alpha -= dt * 0.0014;
      if (rp.alpha <= 0 || rp.r >= rp.maxR) {
        this.ripples.splice(i, 1);
      }
    }
    for (let i = this.stirTrail.length - 1; i >= 0; i--) {
      this.stirTrail[i].alpha -= dt * 0.0024;
      if (this.stirTrail[i].alpha <= 0) {
        this.stirTrail.splice(i, 1);
      }
    }
  }

  _draw(now) {
    const ctx = this.ctx;
    const s = this.size;
    const cx = s / 2;
    const cy = s / 2;
    const outerR = s * 0.46;
    const innerR = s * 0.405;

    ctx.clearRect(0, 0, s, s);

    // 1. Soft studio drop shadow beneath ceramic bowl
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy + 5, outerR, 0, Math.PI * 2);
    ctx.shadowColor = this.theme === 'dark' ? 'rgba(0,0,0,0.52)' : 'rgba(26,24,20,0.16)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = this.theme === 'dark' ? '#32353B' : '#E7E4DD';
    ctx.fill();
    ctx.restore();

    // 2. Porcelain rim gradient
    const rimGrad = ctx.createLinearGradient(cx - outerR, cy - outerR, cx + outerR, cy + outerR);
    if (this.theme === 'dark') {
      rimGrad.addColorStop(0, '#464A52');
      rimGrad.addColorStop(0.5, '#35383E');
      rimGrad.addColorStop(1, '#26292E');
    } else {
      rimGrad.addColorStop(0, '#FFFFFF');
      rimGrad.addColorStop(0.45, '#F2EFE9');
      rimGrad.addColorStop(1, '#D8D4CA');
    }
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fillStyle = rimGrad;
    ctx.fill();

    // Crisp porcelain rim ring
    ctx.strokeStyle = this.theme === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 3. Inner ceramic dish cavity
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.clip();

    const wellGrad = ctx.createRadialGradient(cx - innerR * 0.18, cy - innerR * 0.18, innerR * 0.1, cx, cy, innerR);
    if (this.theme === 'dark') {
      wellGrad.addColorStop(0, '#2B2E33');
      wellGrad.addColorStop(0.82, '#24262B');
      wellGrad.addColorStop(1, '#1C1E22');
    } else {
      wellGrad.addColorStop(0, '#FCFBFA');
      wellGrad.addColorStop(0.82, '#F4F2ED');
      wellGrad.addColorStop(1, '#E5E1D8');
    }
    ctx.fillStyle = wellGrad;
    ctx.fillRect(cx - innerR, cy - innerR, innerR * 2, innerR * 2);

    // Subtle inner rim shadow on the ceramic cavity (drawn beneath paint so paint stays optically pure)
    const innerShadow = ctx.createRadialGradient(cx, cy, innerR * 0.85, cx, cy, innerR);
    innerShadow.addColorStop(0, 'rgba(0,0,0,0)');
    innerShadow.addColorStop(1, this.theme === 'dark' ? 'rgba(0,0,0,0.38)' : 'rgba(40,36,28,0.12)');
    ctx.fillStyle = innerShadow;
    ctx.fillRect(cx - innerR, cy - innerR, innerR * 2, innerR * 2);

    // 4. Paint contents
    if (this.totalDrops > 0 && this.targetMixedColor) {
      const fillRatio = Math.min(0.95, 0.44 + Math.min(14, this.totalDrops) * 0.036);
      const poolR = innerR * fillRatio;

      // In Master Eye mode before lock-in, hide blended color once swirling starts or paint is mixed
      const hideBlended = this.isBlindMode && !this.isLocked;

      if (!hideBlended) {
        // Draw base/converging paint pool as pure flat matte gouache (no glare or vignette)
        const showPool = this.mixedBaseColor || this.mixProgress > 0.04;
        if (showPool) {
          const poolColor = this.mixedBaseColor
            ? lerpHex(this.mixedBaseColor, this.targetMixedColor, this.mixProgress)
            : this.targetMixedColor;
          const poolAlpha = this.mixedBaseColor ? 1 : Math.min(1, this.mixProgress * 1.45);

          ctx.save();
          ctx.globalAlpha = poolAlpha;
          ctx.beginPath();
          ctx.arc(cx, cy, poolR, 0, Math.PI * 2);
          ctx.fillStyle = poolColor;
          ctx.fill();
          ctx.restore();
        }
      }

      // Draw unmixed droplets / swirling ribbons
      if (this.unmixedBlobs.length > 0 && (!hideBlended || this.mixProgress < 0.25)) {
        const blobAlpha = hideBlended ? 1 - this.mixProgress * 4 : Math.max(0, 1 - Math.pow(this.mixProgress, 1.35));
        if (blobAlpha > 0.02) {
          this.unmixedBlobs.forEach((blob, idx) => {
            const age = Math.min(1, (now - blob.bornAt) / 220);
            const pop = age < 1 ? 0.6 + 0.4 * Math.sin(age * Math.PI * 0.5) : 1;

            const swirlFactor = this.mixProgress;
            const angle = blob.angle + this.swirlAngle * (1 + (idx % 3) * 0.14);
            const dist = this.size * blob.distRatio * (1 - swirlFactor * 0.42);
            const bx = cx + Math.cos(angle) * dist;
            const by = cy + Math.sin(angle) * dist;
            const br = blob.r * pop * (1 + swirlFactor * 0.35);

            ctx.save();
            ctx.globalAlpha = blobAlpha;

            if (swirlFactor > 0.08 && !hideBlended) {
              // Marbleized curved paint ribbon
              ctx.beginPath();
              const arcLen = 0.55 + swirlFactor * 2.1;
              ctx.arc(cx, cy, Math.max(10, dist), angle - arcLen, angle);
              ctx.strokeStyle = lerpHex(blob.color, this.targetMixedColor, swirlFactor * 0.65);
              ctx.lineWidth = Math.max(6, br * (1.2 - swirlFactor * 0.45));
              ctx.lineCap = 'round';
              ctx.stroke();
            } else {
              // Glossy 3D paint droplet
              ctx.beginPath();
              ctx.arc(bx, by, br, 0, Math.PI * 2);
              ctx.shadowColor = 'rgba(0,0,0,0.18)';
              ctx.shadowBlur = 7;
              ctx.shadowOffsetY = 2;
              ctx.fillStyle = blob.color;
              ctx.fill();
              ctx.shadowColor = 'transparent';

              // Specular highlight dot
              ctx.beginPath();
              ctx.ellipse(
                bx - br * 0.28,
                by - br * 0.28,
                br * 0.28,
                br * 0.17,
                -Math.PI / 4,
                0,
                Math.PI * 2
              );
              ctx.fillStyle = 'rgba(255,255,255,0.42)';
              ctx.fill();
            }
            ctx.restore();
          });
        }
      }

      // Draw Master Eye frosted studio lid when hidden
      if (hideBlended && (this.mixProgress >= 0.25 || this.unmixedBlobs.length === 0)) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, poolR + 4, 0, Math.PI * 2);
        ctx.fillStyle = this.theme === 'dark' ? 'rgba(42,45,51,0.92)' : 'rgba(232,229,222,0.94)';
        ctx.fill();
        ctx.strokeStyle = this.theme === 'dark' ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.1)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 5]);
        ctx.stroke();
        ctx.setLineDash([]);

        const compact = this.size < 180;
        ctx.fillStyle = this.theme === 'dark' ? '#E5E7EB' : '#3F3D39';
        ctx.font = `600 ${compact ? 10.5 : 13}px "Plus Jakarta Sans", -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('Master Eye', cx, cy - (compact ? 3 : 4));
        ctx.fillStyle = this.theme === 'dark' ? '#9CA3AF' : '#716D65';
        ctx.font = `500 ${compact ? 9 : 11}px "Plus Jakarta Sans", -apple-system, sans-serif`;
        ctx.fillText('Hidden until Lock In', cx, cy + (compact ? 11 : 15));
        ctx.restore();
      }

      // Ripples on new drops
      for (const rp of this.ripples) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
        ctx.strokeStyle = rp.color;
        ctx.globalAlpha = Math.max(0, rp.alpha);
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }

      // Interactive pointer stir trail
      if (this.stirTrail.length > 1) {
        ctx.save();
        for (let i = 1; i < this.stirTrail.length; i++) {
          const prev = this.stirTrail[i - 1];
          const curr = this.stirTrail[i];
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.strokeStyle = `rgba(255,255,255,${Math.max(0, curr.alpha * 0.55)})`;
          ctx.lineWidth = 3.5;
          ctx.lineCap = 'round';
          ctx.stroke();
        }
        ctx.restore();
      }
    } else {
      // Empty bowl calm prompt
      const compact = this.size < 180;
      ctx.save();
      ctx.fillStyle = this.theme === 'dark' ? 'rgba(255,255,255,0.28)' : 'rgba(60,56,48,0.34)';
      ctx.font = `500 ${compact ? 10.5 : 13}px "Plus Jakarta Sans", -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('Tap pigments', cx, cy - (compact ? 4 : 5));
      ctx.font = `400 ${compact ? 9.5 : 11.5}px "Plus Jakarta Sans", -apple-system, sans-serif`;
      ctx.fillText('to pour paint', cx, cy + (compact ? 10 : 14));
      ctx.restore();
    }

    ctx.restore();
  }
}

# Huebris

A calm daily subtractive paint-mixing game — built for anyone confident enough to think they nailed the shade right before $\Delta E$ humbles them.

**Play live:** https://abner-pena.github.io/huebris/

## Highlights
- **Daily 4 Quartet:** Four themed, guaranteed-mixable shades each day progressing from *Warm-Up* to *Masterpiece*, seeded deterministically by calendar date so friends get the exact same daily palette.
- **Real Subtractive Pigment Physics:** 10-band Kubelka-Munk spectral mixing across 7 standardized studio pigments (`Red`, `Yellow`, `Blue`, `Cyan`, `Magenta`, `White`, `Black`) with pure flat matte gouache rendering.
- **Precision & Learning Tools:** `Undo (Z)`, `½ Drop (H)`, `Toss ½`, live dish ratio breakdown, interactive canvas stirring, optional **👁️ Master Eye** blind mode, **18% Neutral Gray Calibration (`G`)**, CIEDE2000 perceptual scoring, and exact 1-step coaching fixes.
- **Daily Ritual Built to Last:** Full Daily Archive, automatic **Streak Shields** (1 earned per 5-day streak), **Swatch Book**, **Color DNA** stats, portable `HB1:` save codes, spoiler-free share text, and downloadable 1080×1350 Pantone-style Studio PNG cards.
- **Practice Studio:** Free Studio, Custom HEX & local Photo Eyedropper, and an optional 60-second Color Sprint.

## Run Locally
```bash
python3 -m http.server 8765
```
Then open `http://127.0.0.1:8765/`.

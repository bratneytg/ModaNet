import { COLORS, type ColorName } from '@modanet/shared';

const PALETTE = (Object.entries(COLORS) as [ColorName, string][])
  .filter(([, hex]) => hex.startsWith('#'))
  .map(([name, hex]) => ({
    name,
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
  }));

/** Color con nombre más cercano a un RGB (distancia ponderada por percepción). */
export function nearestColorName(rgb: { r: number; g: number; b: number }): ColorName {
  let best: ColorName = 'grey';
  let bestDist = Infinity;
  for (const c of PALETTE) {
    const rMean = (rgb.r + c.r) / 2;
    const dr = rgb.r - c.r;
    const dg = rgb.g - c.g;
    const db = rgb.b - c.b;
    const dist = (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db;
    if (dist < bestDist) {
      bestDist = dist;
      best = c.name;
    }
  }
  return best;
}

import { COLORS, NEUTRAL_COLORS, type ColorName, type OutfitTension, type TensionMode } from '@modanet/shared';
import type { WardrobeItem } from './types';

/**
 * Nivel estimado de miradas de un outfit (1-100).
 * No lo inventa el modelo: sale de rasgos medibles de las prendas (color, choque cromático, estampados,
 * saltos de formalidad), de modo que dos looks parecidos puntúan parecido. El riesgo pedido pesa un poco.
 */

type Scored = Pick<WardrobeItem, 'colors' | 'pattern' | 'formality' | 'category'>;

const NEUTRALS = new Set<ColorName>(NEUTRAL_COLORS);
const QUIET_PATTERNS = new Set(['solid', 'denim']);

function hue(color: ColorName): number | null {
  const hex = COLORS[color];
  if (!hex?.startsWith('#')) return null;
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return null;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

export const isNeutralColor = (c: ColorName) => NEUTRALS.has(c);

/** Cuánto "grita" una prenda por sí sola (0 = básica). */
export function loudness(g: Scored): number {
  let n = 0;
  if (g.colors.includes('multicolor')) n += 4;
  else if (g.colors.some((c) => !NEUTRALS.has(c))) n += 3;
  if (g.pattern && !QUIET_PATTERNS.has(g.pattern)) n += 3;
  return n;
}

export const isNeutralPiece = (g: Scored) => loudness(g) === 0;

export function attentionScore(
  garments: Scored[],
  opts: { risk?: number; mode?: TensionMode; statementId?: string | null; statement?: Scored | null } = {},
): number {
  const colors = [...new Set(garments.flatMap((g) => g.colors))];
  const chromatic = colors.filter((c) => !NEUTRALS.has(c) && c !== 'multicolor');
  let s = 10;
  s += Math.min(chromatic.length, 3) * 10;
  if (colors.includes('multicolor')) s += 12;

  // Choque cromático: dos tonos casi opuestos (o en triada) en el mismo look.
  const hues = chromatic.map(hue).filter((h): h is number => h !== null);
  const clash = hues.some((a, i) =>
    hues.slice(i + 1).some((b) => {
      const d = Math.abs(a - b);
      const diff = Math.min(d, 360 - d);
      return diff >= 120;
    }),
  );
  if (clash) s += 18;

  const patterned = garments.filter((g) => g.pattern && !QUIET_PATTERNS.has(g.pattern));
  s += Math.min(patterned.length, 2) * 10;
  if (new Set(patterned.map((g) => g.pattern)).size >= 2) s += 6;

  // Salto de formalidad entre piezas de la base (arriba, abajo, calzado, abrigo).
  const base = garments.filter((g) => !['accessory', 'bag', 'jewelry', 'headwear'].includes(g.category));
  const f = base.map((g) => g.formality).filter((v): v is number => typeof v === 'number');
  if (f.length >= 2) {
    const spread = Math.max(...f) - Math.min(...f);
    if (spread >= 3) s += 20;
    else if (spread >= 2) s += 12;
  }
  if (opts.statement && loudness(opts.statement) > 0) s += 8;
  if (opts.mode === 'silhouette') s += 10;

  const computed = Math.min(100, s);
  const blended = opts.risk !== undefined ? 0.75 * computed + 0.25 * opts.risk : computed;
  return Math.max(1, Math.min(99, Math.round(blended)));
}

/** Construye la ficha de tensión a partir de lo que dice el modelo y de las prendas reales del outfit. */
export function buildTension(
  raw: { mode: TensionMode; why: string; anchorId: string | null; statementId: string | null },
  garments: (WardrobeItem & { id: string })[],
  risk: number | undefined,
): OutfitTension {
  const ids = new Set(garments.map((g) => g.id));
  const anchorId = raw.anchorId && ids.has(raw.anchorId) ? raw.anchorId : null;
  const statementId = raw.statementId && ids.has(raw.statementId) ? raw.statementId : null;
  const statement = garments.find((g) => g.id === statementId) ?? null;
  return {
    mode: raw.mode,
    why: raw.why,
    anchorId,
    statementId,
    toned: 0,
    attention: attentionScore(garments, { risk, mode: raw.mode, statement }),
  };
}

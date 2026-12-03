import {
  COLOR_NAMES,
  GARMENT_CATEGORIES,
  OCCASIONS,
  PATTERNS,
  SCALE_MAX,
  SCALE_MIN,
  SEASONS,
  STYLES,
} from '@modanet/shared';
import type { GarmentAnalysis } from './types';

/** Utilidades para aceptar la salida de un modelo sin fiarse de ella. */

const str = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s ? s.slice(0, max) : null;
};

function oneOf<T extends string>(allowed: readonly T[], v: unknown): T | null {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v.trim().toLowerCase())
    ? (v.trim().toLowerCase() as T)
    : null;
}

function manyOf<T extends string>(allowed: readonly T[], v: unknown, max: number): T[] {
  if (!Array.isArray(v)) return [];
  const out: T[] = [];
  for (const item of v) {
    const ok = oneOf(allowed, item);
    if (ok && !out.includes(ok)) out.push(ok);
    if (out.length >= max) break;
  }
  return out;
}

const scale = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  if (!Number.isFinite(n)) return null;
  return Math.min(SCALE_MAX, Math.max(SCALE_MIN, Math.round(n)));
};

export function normalizeGarmentAnalysis(raw: unknown): GarmentAnalysis {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    name: str(r.name, 80) ?? 'Prenda nueva',
    category: oneOf(GARMENT_CATEGORIES, r.category) ?? 'other',
    subcategory: str(r.subcategory, 80),
    colors: manyOf(COLOR_NAMES, r.colors, 5),
    pattern: oneOf(PATTERNS, r.pattern),
    material: str(r.material, 80),
    seasons: manyOf(SEASONS, r.seasons, 4),
    styles: manyOf(STYLES, r.styles, 5),
    occasions: manyOf(OCCASIONS, r.occasions, OCCASIONS.length),
    formality: scale(r.formality),
    warmth: scale(r.warmth),
    description: str(r.description, 600),
  };
}

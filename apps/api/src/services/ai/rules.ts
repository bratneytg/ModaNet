import {
  ACCESSORY_CATEGORIES,
  DEFAULT_LANG,
  NEUTRAL_COLORS,
  RISK_MIN,
  labelsFor,
  roleForCategory,
  type ColorName,
  type GarmentCategory,
  type Lang,
  type Occasion,
  type OutfitContext,
  type Weather,
} from '@modanet/shared';
import { AppError } from '../../lib/errors';
import { nearestColorName } from './colors';
import { RULE_TEXT } from './rules-text';
import type {
  AIProvider,
  GarmentAnalysis,
  GeneratedOutfit,
  OutfitGenerationRequest,
  OutfitGenerationResult,
  WardrobeItem,
} from './types';

/**
 * Generador de outfits sin IA, basado en reglas de estilismo sencillas.
 * Sirve para usar la app sin clave de API y como respaldo si la IA falla.
 */

type Range = readonly [number, number];

const WEATHER_WARMTH: Record<Weather, Range> = {
  hot: [1, 2],
  warm: [1, 3],
  mild: [2, 3],
  cool: [3, 4],
  cold: [4, 5],
  snowy: [4, 5],
  rainy: [2, 5],
  windy: [2, 5],
};

const SEASON_WARMTH: Record<string, Range> = {
  summer: [1, 2],
  spring: [2, 3],
  autumn: [2, 4],
  winter: [3, 5],
};

const OCCASION_FORMALITY: Record<Occasion, Range> = {
  casual: [1, 3],
  work: [3, 4],
  formal: [4, 5],
  party: [2, 5],
  date: [2, 4],
  sport: [1, 2],
  travel: [1, 3],
  beach: [1, 2],
  wedding: [4, 5],
  interview: [3, 5],
  home: [1, 2],
};

const isNeutral = (c: ColorName) => NEUTRAL_COLORS.includes(c);

function rangeScore(value: number | null, range: Range | null): number {
  if (value == null || !range) return 0;
  if (value >= range[0] && value <= range[1]) return 2;
  const dist = value < range[0] ? range[0] - value : value - range[1];
  return -1.5 * dist;
}

function targetWarmth(ctx: OutfitContext): Range | null {
  const ranges = (ctx.weathers ?? []).map((w) => WEATHER_WARMTH[w]);
  if (ranges.length) {
    return [Math.max(...ranges.map((r) => r[0])), Math.min(5, Math.max(...ranges.map((r) => r[1])))];
  }
  return ctx.season ? (SEASON_WARMTH[ctx.season] ?? null) : null;
}

function needsOuterwear(ctx: OutfitContext): boolean {
  const w = ctx.weathers ?? [];
  if (w.includes('hot')) return false;
  return w.some((x) => ['cold', 'snowy', 'rainy', 'windy', 'cool'].includes(x)) || ctx.season === 'winter';
}

/** Compatibilidad de color entre dos prendas: los neutros combinan con todo. */
function colorHarmony(a: WardrobeItem, b: WardrobeItem): number {
  const ca = a.colors[0];
  const cb = b.colors[0];
  if (!ca || !cb) return 0;
  if (isNeutral(ca) || isNeutral(cb)) return 1;
  if (ca === cb) return 0.5;
  if (ca === 'multicolor' || cb === 'multicolor') return -1;
  return -1.5;
}

/** RNG con semilla para que el resultado sea reproducible en tests. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 10_000) / 10_000;
  };
}

export function buildRuleOutfits(req: OutfitGenerationRequest, seed = Date.now()): OutfitGenerationResult {
  const ctx = req.context;
  const lang = req.lang ?? DEFAULT_LANG;
  const text = RULE_TEXT[lang];
  const random = rng(seed);
  const warmth = targetWarmth(ctx);
  const formality = ctx.occasion ? OCCASION_FORMALITY[ctx.occasion] : null;
  const preferred = new Set(req.profile.preferredStyles ?? []);
  const usage = new Map<string, number>();
  const warnings: string[] = [];
  if ((ctx.risk ?? 0) >= RISK_MIN) warnings.push(text.riskNeedsAi);

  const baseScore = (g: WardrobeItem) => {
    let s = 0;
    if (ctx.season && g.seasons.length) s += g.seasons.includes(ctx.season) ? 2 : -3;
    // El abrigo se valora aparte: aquí sólo el resto de prendas.
    if (g.category !== 'outerwear') s += rangeScore(g.warmth, warmth);
    s += rangeScore(g.formality, formality);
    if (ctx.occasion && g.occasions.includes(ctx.occasion)) s += 2;
    if (g.styles.some((st) => preferred.has(st))) s += 1;
    if (g.favorite) s += 0.5;
    s -= (usage.get(g.id) ?? 0) * 3;
    return s + random() * 1.5;
  };

  const byCat = (cats: GarmentCategory[]) => req.wardrobe.filter((g) => cats.includes(g.category));
  const tops = byCat(['top']);
  const bottoms = byCat(['bottom']);
  const onePieces = byCat(['one_piece']);
  const footwear = byCat(['footwear']);
  const outerwear = byCat(['outerwear']);
  const accessories = byCat([...ACCESSORY_CATEGORIES]);
  const anchors = req.wardrobe.filter((g) => req.anchorIds.includes(g.id));

  if (!onePieces.length && (!tops.length || !bottoms.length)) {
    throw new AppError(422, 'not_enough_garments', text.notEnough);
  }
  if (!footwear.length) warnings.push(text.noShoes);
  const wantsCoat = needsOuterwear(ctx);
  if (wantsCoat && !outerwear.length) warnings.push(text.noCoat);

  const best = (pool: WardrobeItem[], extra: (g: WardrobeItem) => number = () => 0) => {
    let winner: WardrobeItem | undefined;
    let top = -Infinity;
    for (const g of pool) {
      const s = baseScore(g) + extra(g);
      if (s > top) {
        top = s;
        winner = g;
      }
    }
    return winner;
  };

  const outfits: GeneratedOutfit[] = [];
  for (let i = 0; i < req.count; i++) {
    const chosen: WardrobeItem[] = [];
    const anchorBy = (cat: GarmentCategory[]) => anchors.find((a) => cat.includes(a.category));

    const anchorOnePiece = anchorBy(['one_piece']);
    const anchorTopOrBottom = anchorBy(['top', 'bottom']);
    const top = tops.length && bottoms.length ? (anchorBy(['top']) ?? best(tops)!) : undefined;
    const bottom = top ? (anchorBy(['bottom']) ?? best(bottoms, (g) => colorHarmony(g, top))!) : undefined;
    const onePiece = anchorOnePiece ?? (anchorTopOrBottom ? undefined : best(onePieces));
    // Vestido/mono sólo si encaja mejor con el contexto que la mejor pareja arriba + abajo.
    const useOnePiece =
      !!anchorOnePiece ||
      (!!onePiece && (!top || !bottom || baseScore(onePiece) > (baseScore(top) + baseScore(bottom)) / 2));

    if (useOnePiece) chosen.push(onePiece!);
    else if (top && bottom) chosen.push(top, bottom);
    else {
      // Caso raro: prenda obligatoria de arriba/abajo pero falta su pareja.
      const fallback = onePiece ?? best(onePieces);
      if (fallback) chosen.push(fallback);
      if (anchorTopOrBottom) chosen.push(anchorTopOrBottom);
    }
    const main = chosen[0]!;

    const shoes = anchorBy(['footwear']) ?? best(footwear, (g) => colorHarmony(g, main));
    if (shoes) chosen.push(shoes);

    const coatAnchor = anchorBy(['outerwear']);
    if (coatAnchor) chosen.push(coatAnchor);
    else if (wantsCoat && outerwear.length) {
      const coat = best(outerwear, (g) => rangeScore(g.warmth, warmth) + colorHarmony(g, main));
      if (coat) chosen.push(coat);
    }

    const extras = anchors.filter((a) => ACCESSORY_CATEGORIES.includes(a.category));
    const usedCats = new Set(extras.map((e) => e.category));
    const rankedAccessories = accessories.map((a) => ({ acc: a, score: baseScore(a) })).sort((x, y) => y.score - x.score);
    for (const { acc, score } of rankedAccessories) {
      if (extras.length >= 2) break;
      if (usedCats.has(acc.category) || extras.includes(acc)) continue;
      if (score > 0.5) {
        extras.push(acc);
        usedCats.add(acc.category);
      }
    }
    chosen.push(...extras);

    for (const g of chosen) usage.set(g.id, (usage.get(g.id) ?? 0) + 1);
    outfits.push(describe(chosen, ctx, i, lang));
  }

  return { outfits: dedupe(outfits), warnings, source: 'rules', generator: 'rules-v1' };
}

function describe(items: WardrobeItem[], ctx: OutfitContext, index: number, lang: Lang): GeneratedOutfit {
  const text = RULE_TEXT[lang];
  const labels = labelsFor(lang);
  const colors = [...new Set(items.flatMap((g) => g.colors.slice(0, 1)))].slice(0, 2);
  const colorText = colors.map((c) => labels.color[c].toLowerCase()).join(` ${text.and} `);
  const occasion = ctx.occasion ? labels.occasion[ctx.occasion] : null;
  const title = colorText ? text.titleWithColors(occasion ?? text.look, colorText) : `${occasion ?? text.look} ${index + 1}`;
  const names = items.map((g) => g.name.toLowerCase());
  const description =
    `${capitalize(joinList(names, text.and))}.` +
    (ctx.season ? ` ${text.forSeason(text.season[ctx.season])}` : '') +
    (colors.length ? ` ${text.baseColors(colorText)}` : '');
  return {
    title,
    description,
    tips: null,
    items: items.map((g) => ({ garmentId: g.id, role: roleForCategory(g.category) })),
  };
}

function dedupe(outfits: GeneratedOutfit[]): GeneratedOutfit[] {
  const seen = new Set<string>();
  return outfits.filter((o) => {
    const key = o.items
      .map((i) => i.garmentId)
      .sort()
      .join(',');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const joinList = (parts: string[], and: string) =>
  parts.length <= 1 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} ${and} ${parts[parts.length - 1]}`;

export class RulesProvider implements AIProvider {
  readonly name = 'rules';
  readonly usesRealAi = false;

  async analyzeAppearance(): Promise<never> {
    throw new AppError(409, 'ai_required', 'Esta función necesita que el servidor tenga la IA activada.');
  }

  async advise(): Promise<never> {
    throw new AppError(409, 'ai_required', 'Esta función necesita que el servidor tenga la IA activada.');
  }

  async analyzeGarment(input: {
    image: Buffer;
    dominant?: { r: number; g: number; b: number };
    lang?: Lang;
  }): Promise<GarmentAnalysis> {
    const lang = input.lang ?? DEFAULT_LANG;
    const color = input.dominant ? nearestColorName(input.dominant) : null;
    return {
      name: color ? RULE_TEXT[lang].coloredGarment(labelsFor(lang).color[color].toLowerCase()) : RULE_TEXT[lang].newGarment,
      category: 'other',
      subcategory: null,
      colors: color ? [color] : [],
      pattern: null,
      material: null,
      seasons: [],
      styles: [],
      occasions: [],
      formality: null,
      warmth: null,
      description: null,
    };
  }

  async generateOutfits(req: OutfitGenerationRequest) {
    return buildRuleOutfits(req);
  }
}

import {
  outfitGenerateSchema,
  type GarmentDTO,
  type GenerateOutfitsResponse,
  type OutfitContext,
  type OutfitDTO,
  type OutfitUpdateInput,
} from '@modanet/shared';
import { and, asc, desc, eq, inArray, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { garments, outfitItems, outfits, personalPhotos, users, type GarmentRow, type OutfitRow } from '../../db/schema';
import { AppError, notFound } from '../../lib/errors';
import { toAiImage } from '../../lib/images';
import { buildRuleOutfits, type OutfitGenerationResult, type WardrobeItem } from '../../services/ai';
import { RULE_TEXT } from '../../services/ai/rules-text';
import { toGarmentDTO } from '../mappers';

type GenerateInput = z.output<typeof outfitGenerateSchema>;

/** Máximo de prendas que se envían al estilista en una petición (armarios muy grandes se prefiltran). */
export const MAX_WARDROBE_FOR_AI = 150;

const toWardrobeItem = (g: GarmentRow): WardrobeItem => ({
  id: g.id,
  name: g.name,
  category: g.category,
  subcategory: g.subcategory,
  colors: g.colors,
  pattern: g.pattern,
  material: g.material,
  seasons: g.seasons,
  styles: g.styles,
  occasions: g.occasions,
  formality: g.formality,
  warmth: g.warmth,
  description: g.description,
  favorite: g.favorite,
});

/** Si el armario es enorme, se queda con las prendas más relevantes para el contexto. */
export function prefilterWardrobe(items: WardrobeItem[], ctx: OutfitContext, anchors: string[], max: number) {
  if (items.length <= max) return items;
  const score = (g: WardrobeItem) =>
    (ctx.season && g.seasons.length ? (g.seasons.includes(ctx.season) ? 2 : -2) : 0) +
    (ctx.occasion && g.occasions.includes(ctx.occasion) ? 2 : 0) +
    (g.favorite ? 1 : 0) +
    (g.category === 'other' ? -3 : 0);
  const anchorSet = new Set(anchors);
  const rest = items.filter((g) => !anchorSet.has(g.id)).sort((a, b) => score(b) - score(a));
  return [...items.filter((g) => anchorSet.has(g.id)), ...rest].slice(0, max);
}

export class OutfitService {
  constructor(private readonly ctx: AppContext) {}

  async generate(userId: string, input: GenerateInput): Promise<GenerateOutfitsResponse> {
    const { outfitIds, warnings } = await this.generateIds(userId, input);
    return { outfits: await this.list(userId, { ids: outfitIds }), warnings };
  }

  /** Comprobaciones rápidas antes de encolar: así el error llega al momento y no en segundo plano. */
  async precheck(userId: string, input: GenerateInput) {
    const rows = await this.ctx.db.select({ id: garments.id }).from(garments).where(eq(garments.userId, userId));
    if (!rows.length) {
      throw new AppError(422, 'empty_wardrobe', 'Tu armario está vacío: sube primero algunas prendas.');
    }
    const owned = new Set(rows.map((r) => r.id));
    if ((input.anchorGarmentIds ?? []).some((id) => !owned.has(id))) throw notFound('Prenda');
  }

  /** Genera y guarda los outfits; devuelve sus ids (lo usa también el trabajo en segundo plano). */
  async generateIds(userId: string, input: GenerateInput): Promise<{ outfitIds: string[]; warnings: string[] }> {
    const { db, storage, ai } = this.ctx;
    const [user] = await db.select().from(users).where(eq(users.id, userId));
    if (!user) throw notFound('Usuario');

    await this.precheck(userId, input);
    const rows = await db.select().from(garments).where(eq(garments.userId, userId));
    const anchorIds = input.anchorGarmentIds ?? [];

    const context: OutfitContext = {
      season: input.season,
      weathers: input.weathers,
      occasion: input.occasion,
      prompt: input.prompt,
    };
    const wardrobe = prefilterWardrobe(rows.map(toWardrobeItem), context, anchorIds, MAX_WARDROBE_FOR_AI);

    let personalPhoto: Buffer | undefined;
    if (input.usePhoto && ai.usesRealAi) {
      const cond = input.photoId
        ? and(eq(personalPhotos.id, input.photoId), eq(personalPhotos.userId, userId))
        : and(eq(personalPhotos.userId, userId), eq(personalPhotos.isPrimary, true));
      const [photo] = await db.select().from(personalPhotos).where(cond);
      if (input.photoId && !photo) throw notFound('Foto');
      const obj = photo ? await storage.get(photo.imageKey) : null;
      if (obj) personalPhoto = await toAiImage(obj.body, 768);
    }

    const request = {
      wardrobe,
      context,
      count: input.count,
      anchorIds,
      profile: user.profile ?? {},
      userName: user.name,
      lang: input.lang,
      personalPhoto,
    };

    let result: OutfitGenerationResult;
    try {
      result = await ai.generateOutfits(request);
    } catch (err) {
      // Si la IA falla (caída, cuota, respuesta rara) se recurre al generador por reglas.
      const isUserError = err instanceof AppError && err.status < 500;
      if (!ai.usesRealAi || isUserError) throw err;
      console.error('[outfits] Falló la IA, usando reglas:', err instanceof Error ? err.message : err);
      result = buildRuleOutfits(request);
      result.warnings.unshift(RULE_TEXT[input.lang].aiFailed);
    }

    const created = await db.transaction(async (tx) => {
      const ids: string[] = [];
      for (const o of result.outfits) {
        const [row] = await tx
          .insert(outfits)
          .values({
            userId,
            title: o.title,
            description: o.description,
            tips: o.tips,
            context,
            source: result.source,
            generator: result.generator,
          })
          .returning({ id: outfits.id });
        await tx
          .insert(outfitItems)
          .values(o.items.map((it, position) => ({ outfitId: row!.id, garmentId: it.garmentId, role: it.role, position })));
        ids.push(row!.id);
      }
      return ids;
    });

    return { outfitIds: created, warnings: result.warnings };
  }

  async list(userId: string, opts: { ids?: string[]; saved?: boolean; limit?: number } = {}): Promise<OutfitDTO[]> {
    const { db, storage } = this.ctx;
    const conds: SQL[] = [eq(outfits.userId, userId)];
    if (opts.ids) {
      if (!opts.ids.length) return [];
      conds.push(inArray(outfits.id, opts.ids));
    }
    if (opts.saved !== undefined) conds.push(eq(outfits.saved, opts.saved));

    const rows = await db
      .select()
      .from(outfits)
      .where(and(...conds))
      .orderBy(desc(outfits.createdAt))
      .limit(opts.limit ?? 100);
    if (!rows.length) return [];

    const items = await db
      .select({ item: outfitItems, garment: garments })
      .from(outfitItems)
      .leftJoin(garments, eq(garments.id, outfitItems.garmentId))
      .where(
        inArray(
          outfitItems.outfitId,
          rows.map((r) => r.id),
        ),
      )
      .orderBy(asc(outfitItems.position));

    const garmentCache = new Map<string, Promise<GarmentDTO>>();
    const garmentDTO = (g: GarmentRow) => {
      if (!garmentCache.has(g.id)) garmentCache.set(g.id, toGarmentDTO(storage, g));
      return garmentCache.get(g.id)!;
    };

    const byOutfit = new Map<string, OutfitDTO['items']>();
    await Promise.all(
      items.map(async ({ item, garment }) => {
        const list = byOutfit.get(item.outfitId) ?? [];
        byOutfit.set(item.outfitId, list);
        list.push({ role: item.role, position: item.position, garment: garment ? await garmentDTO(garment) : null });
      }),
    );

    // Mantener el orden que pidieron (generación) o el cronológico.
    const order = opts.ids ? new Map(opts.ids.map((id, i) => [id, i])) : null;
    const sorted = order ? [...rows].sort((a, b) => order.get(a.id)! - order.get(b.id)!) : rows;
    return sorted.map((r) => this.toDTO(r, (byOutfit.get(r.id) ?? []).sort((a, b) => a.position - b.position)));
  }

  async get(userId: string, id: string) {
    const [dto] = await this.list(userId, { ids: [id] });
    if (!dto) throw notFound('Outfit');
    return dto;
  }

  async update(userId: string, id: string, input: OutfitUpdateInput) {
    const [row] = await this.ctx.db
      .update(outfits)
      .set(input)
      .where(and(eq(outfits.id, id), eq(outfits.userId, userId)))
      .returning({ id: outfits.id });
    if (!row) throw notFound('Outfit');
    return this.get(userId, id);
  }

  async remove(userId: string, id: string) {
    const [row] = await this.ctx.db
      .delete(outfits)
      .where(and(eq(outfits.id, id), eq(outfits.userId, userId)))
      .returning({ id: outfits.id });
    if (!row) throw notFound('Outfit');
  }

  private toDTO(r: OutfitRow, items: OutfitDTO['items']): OutfitDTO {
    return {
      id: r.id,
      title: r.title,
      description: r.description,
      tips: r.tips,
      context: r.context ?? {},
      source: r.source,
      saved: r.saved,
      rating: r.rating,
      createdAt: r.createdAt.toISOString(),
      items,
    };
  }
}

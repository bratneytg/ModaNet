import {
  RISK_MIN,
  outfitGenerateSchema,
  roleForCategory,
  type GarmentDTO,
  type Lang,
  type GenerateOutfitsResponse,
  type OutfitContext,
  type OutfitDTO,
  type OutfitUpdateInput,
} from '@modanet/shared';
import { and, asc, desc, eq, inArray, type SQL } from 'drizzle-orm';
import sharp from 'sharp';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { garments, outfitItems, outfits, personalPhotos, users, type GarmentRow, type OutfitRow } from '../../db/schema';
import { AppError, notFound } from '../../lib/errors';
import { toAiImage } from '../../lib/images';
import { buildRuleOutfits, type OutfitGenerationResult, type WardrobeItem } from '../../services/ai';
import { attentionScore, buildTension, isNeutralPiece, loudness } from '../../services/ai/attention';
import { RULE_TEXT } from '../../services/ai/rules-text';
import { AdvisorService } from '../advisor/service';
import { TryOnError } from '../../services/imaging/tryon';
import { PermanentJobError } from '../../services/jobs/queue';
import { storageKeys } from '../../services/storage';
import { toGarmentDTO } from '../mappers';

type GenerateInput = z.output<typeof outfitGenerateSchema>;

export const TRYON_JOB = 'outfit.tryon';
export type TryOnPayload = { outfitId: string; photoId: string };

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
      // El riesgo sólo se guarda si hay tensión de verdad (así los looks normales no cambian).
      ...((input.risk ?? 0) >= RISK_MIN ? { risk: input.risk, clash: input.clash ?? 'auto' } : {}),
    };
    const wardrobe = prefilterWardrobe(rows.map(toWardrobeItem), context, anchorIds, MAX_WARDROBE_FOR_AI);

    // Con el modelo de apariencia ya analizado no hace falta mandar la foto en cada petición.
    const appearance = input.usePhoto && ai.usesRealAi ? await new AdvisorService(this.ctx).getAppearance(userId) : null;
    let personalPhoto: Buffer | undefined;
    if (input.usePhoto && ai.usesRealAi && !appearance) {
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
      appearance,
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

    const byId = new Map(wardrobe.map((g) => [g.id, g]));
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
            tension: o.tension
              ? buildTension(
                  o.tension,
                  o.items.map((it) => byId.get(it.garmentId)!).filter(Boolean),
                  context.risk,
                )
              : null,
          })
          .returning({ id: outfits.id });
        await tx
          .insert(outfitItems)
          .values(o.items.map((it, position) => ({ outfitId: row!.id, garmentId: it.garmentId, role: it.role, position })));
        ids.push(row!.id);
      }
      return ids;
    });

    // El probador cuesta una imagen por outfit: se puede dejar en manual desde el perfil.
    if (input.usePhoto && user.profile?.autoTryOn !== false) await this.queueTryOn(userId, created, input.photoId);
    return { outfitIds: created, warnings: result.warnings };
  }

  /** Foto con la que vestir a la persona: la pedida; si no, la que el análisis eligió como mejor; si no, la principal. */
  private async pickPhoto(userId: string, photoId?: string) {
    const { db } = this.ctx;
    const byId = async (id: string) =>
      (await db.select().from(personalPhotos).where(and(eq(personalPhotos.id, id), eq(personalPhotos.userId, userId))))[0] ?? null;
    if (photoId) return byId(photoId);
    const best = (await new AdvisorService(this.ctx).getAppearance(userId))?.bestPhotoId;
    const chosen = best ? await byId(best) : null;
    if (chosen) return chosen;
    const rows = await db
      .select()
      .from(personalPhotos)
      .where(eq(personalPhotos.userId, userId))
      .orderBy(desc(personalPhotos.isPrimary), desc(personalPhotos.createdAt))
      .limit(1);
    return rows[0] ?? null;
  }

  /**
   * Prepara el probador virtual de estos outfits (en segundo plano).
   * Devuelve false si no se puede: no hay modelo de imágenes configurado o el usuario no tiene fotos.
   */
  async queueTryOn(userId: string, outfitIds: string[], photoId?: string): Promise<boolean> {
    if (!this.ctx.tryOn.available || !outfitIds.length) return false;
    const photo = await this.pickPhoto(userId, photoId);
    if (!photo) return false;
    const owned = await this.ctx.db
      .update(outfits)
      .set({ tryOnStatus: 'pending' })
      .where(and(eq(outfits.userId, userId), inArray(outfits.id, outfitIds)))
      .returning({ id: outfits.id });
    for (const o of owned) {
      await this.ctx.jobs.enqueue<TryOnPayload>(TRYON_JOB, { outfitId: o.id, photoId: photo.id }, { userId, maxAttempts: 2 });
    }
    return owned.length > 0;
  }

  /** Trabajo en segundo plano: genera la imagen de la persona vistiendo el outfit. */
  async renderTryOn(outfitId: string, photoId: string, lastAttempt: boolean) {
    const { db, storage } = this.ctx;
    const [outfit] = await db.select().from(outfits).where(eq(outfits.id, outfitId));
    if (!outfit || outfit.tryOnStatus === 'done') return;
    const setStatus = (tryOnStatus: OutfitRow['tryOnStatus']) =>
      db.update(outfits).set({ tryOnStatus }).where(eq(outfits.id, outfitId));
    const provider = this.ctx.tryOn;
    if (!provider.available) {
      await setStatus('none');
      return;
    }
    await setStatus('processing');
    try {
      const [photo] = await db
        .select()
        .from(personalPhotos)
        .where(and(eq(personalPhotos.id, photoId), eq(personalPhotos.userId, outfit.userId)));
      const photoObj = photo ? await storage.get(photo.imageKey) : null;
      if (!photoObj) throw new TryOnError('La foto ya no existe', true);

      const rows = await db
        .select({ garment: garments })
        .from(outfitItems)
        .innerJoin(garments, eq(garments.id, outfitItems.garmentId))
        .where(eq(outfitItems.outfitId, outfitId))
        .orderBy(asc(outfitItems.position));
      const pieces = (
        await Promise.all(
          rows.map(async ({ garment: g }) => {
            const obj = await storage.get(g.imageKey);
            if (!obj) return null;
            const details = [
              [g.category, g.subcategory].filter(Boolean).join(' / '),
              g.colors.length ? `colour: ${g.colors.join(', ')}` : '',
              g.pattern && g.pattern !== 'solid' ? `pattern: ${g.pattern}` : '',
              g.material ? `material: ${g.material}` : '',
              g.description ?? '',
            ]
              .filter(Boolean)
              .join('; ');
            return { name: g.name, details, image: await toAiImage(obj.body, 896) };
          }),
        )
      ).filter((p): p is { name: string; details: string; image: Buffer } => !!p);
      if (!pieces.length) throw new TryOnError('El outfit no tiene prendas con foto', true);

      // Con el modelo de apariencia basta una foto y una descripción: así se envían menos imágenes.
      const appearance = await new AdvisorService(this.ctx).getAppearance(outfit.userId);
      const rendered = await provider.render({
        person: await toAiImage(photoObj.body, 1280),
        description: appearance?.summary || undefined,
        garments: pieces,
      });
      const webp = await sharp(rendered, { failOn: 'none' })
        .rotate()
        .resize({ width: 1280, height: 1600, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 84 })
        .toBuffer();
      const key = storageKeys.outfit(outfit.userId, outfitId).tryOn;
      await storage.put(key, webp, 'image/webp');
      await db.update(outfits).set({ tryOnKey: key, tryOnStatus: 'done' }).where(eq(outfits.id, outfitId));
    } catch (err) {
      const permanent = err instanceof TryOnError && err.permanent;
      await setStatus(lastAttempt || permanent ? 'failed' : 'pending');
      console.error('[outfits] Probador virtual:', err instanceof Error ? err.message : err);
      if (permanent) throw new PermanentJobError(err instanceof Error ? err.message : 'Error');
      throw err;
    }
  }

  /**
   * Botón de pánico: cambia la pieza más llamativa del look por una neutra del armario
   * (mismo tipo de prenda, formalidad parecida, de temporada) y recalcula el nivel de atención.
   */
  async toneDown(userId: string, id: string, lang: Lang): Promise<OutfitDTO> {
    const { db } = this.ctx;
    const [outfit] = await db.select().from(outfits).where(and(eq(outfits.id, id), eq(outfits.userId, userId)));
    if (!outfit) throw notFound('Outfit');
    const text = RULE_TEXT[lang];

    const rows = await db
      .select({ item: outfitItems, garment: garments })
      .from(outfitItems)
      .innerJoin(garments, eq(garments.id, outfitItems.garmentId))
      .where(eq(outfitItems.outfitId, id))
      .orderBy(asc(outfitItems.position));
    const current = rows.map((r) => ({ item: r.item, garment: toWardrobeItem(r.garment) }));
    const tension = outfit.tension;
    const anchorId = tension?.anchorId ?? null;

    // La pieza a cambiar: la marcada como protagonista si sigue siendo llamativa; si no, la más llamativa (nunca el ancla).
    const candidates = current.filter((c) => c.garment.id !== anchorId && loudness(c.garment) > 0);
    const target =
      candidates.find((c) => c.garment.id === tension?.statementId) ??
      [...candidates].sort((a, b) => loudness(b.garment) - loudness(a.garment))[0];
    if (!target) {
      throw new AppError(409, 'already_calm', 'Este look ya es todo lo tranquilo que puede ser con tus prendas.');
    }

    const outfitIds = new Set(current.map((c) => c.garment.id));
    const pool = (await db.select().from(garments).where(eq(garments.userId, userId)))
      .map(toWardrobeItem)
      .filter((g) => !outfitIds.has(g.id) && roleForCategory(g.category) === target.item.role && isNeutralPiece(g));
    const season = outfit.context?.season;
    const meanFormality = (() => {
      const f = current.map((c) => c.garment.formality).filter((v): v is number => typeof v === 'number');
      return f.length ? f.reduce((a, b) => a + b, 0) / f.length : 3;
    })();
    const fit = (g: WardrobeItem) =>
      (season && g.seasons.length ? (g.seasons.includes(season) ? 2 : -3) : 0) -
      Math.abs((g.formality ?? meanFormality) - meanFormality) -
      Math.abs((g.formality ?? meanFormality) - (target.garment.formality ?? meanFormality)) * 0.5 +
      (g.favorite ? 0.5 : 0);
    const replacement = [...pool].sort((a, b) => fit(b) - fit(a))[0] ?? null;

    let note: string;
    let remaining = current.map((c) => c.garment);
    if (replacement) {
      await db.update(outfitItems).set({ garmentId: replacement.id }).where(eq(outfitItems.id, target.item.id));
      remaining = current.map((c) => (c.item.id === target.item.id ? replacement : c.garment));
      note = text.toneDown(target.garment.name, replacement.name);
    } else if (target.item.role === 'accessory' && current.length > 2) {
      await db.delete(outfitItems).where(eq(outfitItems.id, target.item.id));
      remaining = current.filter((c) => c.item.id !== target.item.id).map((c) => c.garment);
      note = text.toneRemoved(target.garment.name);
    } else {
      throw new AppError(422, 'no_neutral', 'No tienes una prenda neutra parecida con la que sustituirla.');
    }

    const nextLoudest = remaining
      .filter((g) => g.id !== anchorId && loudness(g) > 0)
      .sort((a, b) => loudness(b) - loudness(a))[0];
    const risk = Math.max(0, (outfit.context?.risk ?? 0) - 25);
    const hadTryOn = outfit.tryOnStatus !== 'none';
    await db
      .update(outfits)
      .set({
        tension: {
          mode: tension?.mode ?? 'color',
          why: note,
          anchorId,
          statementId: nextLoudest?.id ?? null,
          toned: Math.min(10, (tension?.toned ?? 0) + 1),
          attention: attentionScore(remaining, { risk, mode: tension?.mode, statement: nextLoudest ?? null }),
        },
        context: { ...(outfit.context ?? {}), risk },
        // La imagen del probador ya no corresponde a este look.
        tryOnKey: null,
        tryOnStatus: 'none',
      })
      .where(eq(outfits.id, id));
    if (outfit.tryOnKey) await this.ctx.storage.delete(outfit.tryOnKey).catch(() => undefined);
    if (hadTryOn) await this.queueTryOn(userId, [id]);
    return this.get(userId, id);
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
    return Promise.all(sorted.map((r) => this.toDTO(r, (byOutfit.get(r.id) ?? []).sort((a, b) => a.position - b.position))));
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
      .returning({ id: outfits.id, tryOnKey: outfits.tryOnKey });
    if (!row) throw notFound('Outfit');
    if (row.tryOnKey) await this.ctx.storage.delete(row.tryOnKey).catch(() => undefined);
  }

  private async toDTO(r: OutfitRow, items: OutfitDTO['items']): Promise<OutfitDTO> {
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
      tryOnStatus: r.tryOnStatus,
      tryOnUrl: r.tryOnKey && r.tryOnStatus === 'done' ? await this.ctx.storage.signedUrl(r.tryOnKey) : null,
      tension: r.tension ?? null,
    };
  }
}

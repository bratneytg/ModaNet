import { randomUUID } from 'node:crypto';
import { DEFAULT_LANG, type GarmentDTO, type GarmentUpdateInput, type Lang } from '@modanet/shared';
import { and, desc, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { garments, type GarmentRow } from '../../db/schema';
import { AppError, notFound } from '../../lib/errors';
import { dominantColor, processUpload, toAiImage } from '../../lib/images';
import type { UploadedFile } from '../../lib/uploads';
import type { GarmentAnalysis } from '../../services/ai';
import { storageKeys } from '../../services/storage';
import { toGarmentDTO } from '../mappers';

export const ANALYZE_JOB = 'garment.analyze';
export const CUTOUT_JOB = 'garment.cutout';

export interface GarmentFilters {
  category?: GarmentRow['category'];
  favorite?: boolean;
  q?: string;
}

export class GarmentService {
  constructor(private readonly ctx: AppContext) {}

  toDTO = (g: GarmentRow) => toGarmentDTO(this.ctx.storage, g);

  async list(userId: string, f: GarmentFilters = {}): Promise<GarmentDTO[]> {
    const conds: SQL[] = [eq(garments.userId, userId)];
    if (f.category) conds.push(eq(garments.category, f.category));
    if (f.favorite !== undefined) conds.push(eq(garments.favorite, f.favorite));
    if (f.q) {
      const like = `%${f.q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
      conds.push(
        or(
          ilike(garments.name, like),
          ilike(garments.subcategory, like),
          ilike(garments.brand, like),
          ilike(garments.description, like),
        )!,
      );
    }
    const rows = await this.ctx.db
      .select()
      .from(garments)
      .where(and(...conds))
      .orderBy(desc(garments.createdAt));
    return Promise.all(rows.map(this.toDTO));
  }

  async getRow(userId: string, id: string): Promise<GarmentRow> {
    const [row] = await this.ctx.db
      .select()
      .from(garments)
      .where(and(eq(garments.id, id), eq(garments.userId, userId)));
    if (!row) throw notFound('Prenda');
    return row;
  }

  /** Guarda las fotos, crea las prendas y lanza su análisis en segundo plano. */
  async createFromUploads(userId: string, files: UploadedFile[], lang: Lang = DEFAULT_LANG) {
    const created: GarmentRow[] = [];
    const rejected: string[] = [];
    for (const file of files) {
      try {
        const img = await processUpload(file.data);
        const id = randomUUID();
        const keys = storageKeys.garment(userId, id);
        await this.ctx.storage.put(keys.main, img.main, 'image/webp');
        await this.ctx.storage.put(keys.thumb, img.thumb, 'image/webp');
        const [row] = await this.ctx.db
          .insert(garments)
          .values({ id, userId, imageKey: keys.main, thumbKey: keys.thumb, aiStatus: 'pending' })
          .returning();
        created.push(row!);
      } catch (err) {
        if (err instanceof AppError) rejected.push(file.filename);
        else throw err;
      }
    }
    for (const g of created) {
      await this.ctx.jobs.enqueue(ANALYZE_JOB, { garmentId: g.id, mode: 'initial', lang }, { userId });
      await this.ctx.jobs.enqueue(CUTOUT_JOB, { garmentId: g.id }, { userId });
    }
    return { garments: await Promise.all(created.map(this.toDTO)), rejected };
  }

  async update(userId: string, id: string, patch: GarmentUpdateInput) {
    await this.getRow(userId, id);
    const [row] = await this.ctx.db
      .update(garments)
      .set(patch)
      .where(and(eq(garments.id, id), eq(garments.userId, userId)))
      .returning();
    return this.toDTO(row!);
  }

  async remove(userId: string, id: string) {
    const row = await this.getRow(userId, id);
    await this.ctx.db.delete(garments).where(eq(garments.id, row.id));
    await Promise.all([this.ctx.storage.delete(row.imageKey), this.ctx.storage.delete(row.thumbKey)]);
  }

  async requestAnalysis(userId: string, id: string, lang: Lang = DEFAULT_LANG) {
    const row = await this.getRow(userId, id);
    const [updated] = await this.ctx.db
      .update(garments)
      .set({ aiStatus: 'pending', aiError: null })
      .where(eq(garments.id, row.id))
      .returning();
    await this.ctx.jobs.enqueue(ANALYZE_JOB, { garmentId: row.id, mode: 'reanalyze', lang }, { userId });
    return this.toDTO(updated!);
  }

  /** Trabajo en segundo plano: analiza la foto y rellena la ficha. */
  async analyze(garmentId: string, mode: 'initial' | 'reanalyze', lastAttempt = true, lang: Lang = DEFAULT_LANG) {
    const [row] = await this.ctx.db.select().from(garments).where(eq(garments.id, garmentId));
    if (!row) return; // borrada mientras esperaba
    await this.ctx.db.update(garments).set({ aiStatus: 'processing' }).where(eq(garments.id, garmentId));
    try {
      // Se analiza la foto original (con su fondo), no el recorte.
      const obj = await this.ctx.storage.get(row.originalKey ?? row.imageKey);
      if (!obj) throw new Error('La imagen de la prenda no existe en el almacenamiento');
      const [image, dominant] = await Promise.all([toAiImage(obj.body), dominantColor(obj.body)]);
      const analysis = await this.ctx.ai.analyzeGarment({ image, dominant, lang });
      const fields = mergeAnalysis(row, analysis, mode === 'initial' && this.ctx.ai.usesRealAi);
      await this.ctx.db
        .update(garments)
        .set({ ...fields, aiStatus: 'done', aiError: null })
        .where(eq(garments.id, garmentId));
    } catch (err) {
      // Mientras queden reintentos la prenda sigue "pendiente"; sólo el último fallo se muestra.
      await this.ctx.db
        .update(garments)
        .set(
          lastAttempt
            ? { aiStatus: 'failed', aiError: err instanceof Error ? err.message.slice(0, 300) : 'Error desconocido' }
            : { aiStatus: 'pending' },
        )
        .where(eq(garments.id, garmentId));
      throw err;
    }
  }

  /**
   * Trabajo en segundo plano: quita el fondo de la foto y deja sólo la prenda. La foto original
   * se guarda aparte. Si no se puede separar la prenda del fondo, la foto se queda como estaba.
   */
  async cutout(garmentId: string, lastAttempt = true) {
    const [row] = await this.ctx.db.select().from(garments).where(eq(garments.id, garmentId));
    if (!row || row.cutoutStatus === 'done' || row.cutoutStatus === 'skipped') return;
    // El recorte no cambia la ficha: se conserva updatedAt para no pisar lo que se esté editando.
    const quiet = { updatedAt: row.updatedAt };
    await this.ctx.db.update(garments).set({ cutoutStatus: 'processing', ...quiet }).where(eq(garments.id, garmentId));
    try {
      const source = await this.ctx.storage.get(row.originalKey ?? row.imageKey);
      if (!source) throw new Error('La imagen de la prenda no existe en el almacenamiento');
      const result = await this.ctx.cutout.remove(source.body);
      if (!result) {
        await this.ctx.db.update(garments).set({ cutoutStatus: 'skipped', ...quiet }).where(eq(garments.id, garmentId));
        return;
      }
      const originalKey = row.originalKey ?? storageKeys.garment(row.userId, row.id).original;
      if (!row.originalKey) await this.ctx.storage.put(originalKey, source.body, 'image/webp');
      await this.ctx.storage.put(row.imageKey, result.main, 'image/webp');
      await this.ctx.storage.put(row.thumbKey, result.thumb, 'image/webp');
      await this.ctx.db
        .update(garments)
        .set({ originalKey, cutoutStatus: 'done', ...quiet })
        .where(eq(garments.id, garmentId));
    } catch (err) {
      await this.ctx.db
        .update(garments)
        .set({ cutoutStatus: lastAttempt ? 'failed' : 'pending', ...quiet })
        .where(eq(garments.id, garmentId));
      throw err;
    }
  }

  /**
   * Prendas que esperan análisis pero no tienen trabajo en la cola (p. ej. subidas antes de que
   * la cola se guardara en la base de datos). Lo demás lo retoma la propia cola al arrancar.
   */
  async resumePending() {
    const rows = await this.ctx.db
      .select({ id: garments.id, userId: garments.userId })
      .from(garments)
      .where(
        and(
          inArray(garments.aiStatus, ['pending', 'processing']),
          sql`NOT EXISTS (SELECT 1 FROM jobs j WHERE j.name = ${ANALYZE_JOB} AND j.status IN ('pending', 'running') AND j.payload->>'garmentId' = ${garments.id}::text)`,
        ),
      );
    for (const r of rows) await this.ctx.jobs.enqueue(ANALYZE_JOB, { garmentId: r.id, mode: 'initial' }, { userId: r.userId });

    // Quitar el fondo: también a las prendas que ya estaban guardadas antes de que existiera esto.
    const toCut = await this.ctx.db
      .select({ id: garments.id, userId: garments.userId })
      .from(garments)
      .where(
        and(
          inArray(garments.cutoutStatus, ['pending', 'processing', 'failed']),
          sql`NOT EXISTS (SELECT 1 FROM jobs j WHERE j.name = ${CUTOUT_JOB} AND j.status IN ('pending', 'running') AND j.payload->>'garmentId' = ${garments.id}::text)`,
        ),
      );
    for (const r of toCut) await this.ctx.jobs.enqueue(CUTOUT_JOB, { garmentId: r.id }, { userId: r.userId });
    if (toCut.length) console.log(`[garments] ${toCut.length} foto(s) pendientes de quitar el fondo`);
    return rows.length;
  }
}

/**
 * Combina el análisis con lo que ya hay. En el primer análisis con IA manda la IA;
 * en el resto de casos sólo se rellenan los campos vacíos, para no pisar lo que editó el usuario.
 */
export function mergeAnalysis(row: GarmentRow, a: GarmentAnalysis, overwrite: boolean): Partial<GarmentRow> {
  const isEmpty = (v: unknown) =>
    v == null || v === '' || (Array.isArray(v) && v.length === 0) || v === 'other' || v === 'Prenda nueva';
  const out: Partial<GarmentRow> = {};
  for (const key of Object.keys(a) as (keyof GarmentAnalysis)[]) {
    const next = a[key];
    if (isEmpty(next)) continue;
    if (overwrite || isEmpty(row[key])) (out as Record<string, unknown>)[key] = next;
  }
  return out;
}

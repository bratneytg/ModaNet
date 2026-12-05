import { createHash } from 'node:crypto';
import { adviceSchema, appearanceSchema, type AdviceDTO, type AdvisorStateDTO, type AppearanceDTO, type AppearanceProfile, type Lang, type UserProfile } from '@modanet/shared';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { advice, appearanceProfiles, garments, jobs, personalPhotos, users } from '../../db/schema';
import { AppError } from '../../lib/errors';
import { toAiImage } from '../../lib/images';
import type { AdviceRequest } from '../../services/ai/types';

export const APPEARANCE_JOB = 'advisor.appearance';
export const ADVICE_JOB = 'advisor.advice';
export type AppearancePayload = { userId: string };
export type AdvicePayload = { userId: string; lang: Lang };

/** Las fotos que se envían al analizar: las que mejor representan a la persona (la principal y las más recientes). */
const MAX_ANALYSIS_PHOTOS = 4;
/** Espera antes de analizar, para agrupar varias fotos subidas seguidas en un solo análisis. */
const ANALYSIS_DELAY_MS = 20_000;

const sha = (v: unknown) => createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0, 20);

/** Del perfil solo cuenta lo que cambia los consejos. */
const profileForAdvice = (p: UserProfile) => ({
  heightCm: p.heightCm ?? null,
  weightKg: p.weightKg ?? null,
  age: p.age ?? null,
  gender: p.gender ?? null,
  goals: p.goals ?? '',
  styles: p.preferredStyles ?? [],
  styleNotes: p.styleNotes ?? '',
  fitNotes: p.fitNotes ?? '',
});

const hasProfileData = (p: UserProfile) => {
  const x = profileForAdvice(p);
  return !!(x.heightCm || x.weightKg || x.age || x.gender || x.goals || x.styles.length);
};

/** Modelo de apariencia de la cuenta y consejos de imagen. */
export class AdvisorService {
  constructor(private readonly ctx: AppContext) {}

  private async photos(userId: string, limit?: number) {
    const q = this.ctx.db
      .select()
      .from(personalPhotos)
      .where(eq(personalPhotos.userId, userId))
      .orderBy(desc(personalPhotos.isPrimary), desc(personalPhotos.createdAt));
    return limit ? q.limit(limit) : q;
  }

  /** Huella de las fotos que se usan para el análisis. */
  private async photoSig(userId: string) {
    const rows = await this.photos(userId, MAX_ANALYSIS_PHOTOS);
    return rows.length ? sha(rows.map((r) => r.id)) : null;
  }

  private async loadUser(userId: string) {
    const [user] = await this.ctx.db.select().from(users).where(eq(users.id, userId));
    if (!user) throw new AppError(404, 'not_found', 'Usuario no encontrado');
    return user;
  }

  private async appearanceRow(userId: string) {
    const [row] = await this.ctx.db.select().from(appearanceProfiles).where(eq(appearanceProfiles.userId, userId));
    return row ?? null;
  }

  /** Cómo es la persona, si ya se analizó (aunque haya fotos nuevas por revisar). */
  async getAppearance(userId: string): Promise<AppearanceProfile | null> {
    const row = await this.appearanceRow(userId);
    return row?.status === 'done' && row.data ? row.data : null;
  }

  private adviceInputSig(user: { profile: UserProfile }, appearance: AppearanceProfile | null) {
    return sha({ p: profileForAdvice(user.profile), a: appearance });
  }

  async state(userId: string): Promise<AdvisorStateDTO> {
    const user = await this.loadUser(userId);
    const [aRow, adRow, sig, photos] = await Promise.all([
      this.appearanceRow(userId),
      this.ctx.db.select().from(advice).where(eq(advice.userId, userId)).then((r) => r[0] ?? null),
      this.photoSig(userId),
      this.photos(userId),
    ]);
    const appearance: AppearanceDTO = {
      status: aRow ? aRow.status : 'none',
      data: aRow?.data ?? null,
      stale: !!sig && (!aRow || aRow.photoSig !== sig),
      photoCount: photos.length,
    };
    const adv: AdviceDTO = {
      status: adRow ? adRow.status : 'none',
      data: adRow?.data ?? null,
      lang: adRow?.lang ?? null,
      updatedAt: adRow ? adRow.updatedAt.toISOString() : null,
      stale: !!adRow?.data && adRow.inputSig !== this.adviceInputSig(user, aRow?.data ?? null),
    };
    return { appearance, advice: adv, available: this.ctx.ai.usesRealAi };
  }

  /** Programa (o repite) el análisis de las fotos. Sin fotos, borra el modelo. */
  async queueAppearance(userId: string, opts: { force?: boolean; immediate?: boolean } = {}) {
    if (!this.ctx.ai.usesRealAi) return;
    const sig = await this.photoSig(userId);
    if (!sig) {
      await this.ctx.db.delete(appearanceProfiles).where(eq(appearanceProfiles.userId, userId));
      return;
    }
    const existing = await this.appearanceRow(userId);
    if (!opts.force && existing?.status === 'done' && existing.photoSig === sig) return;
    await this.ctx.db
      .insert(appearanceProfiles)
      .values({ userId, status: 'pending', photoSig: opts.force ? null : (existing?.photoSig ?? null) })
      .onConflictDoUpdate({
        target: appearanceProfiles.userId,
        set: { status: 'pending', error: null, ...(opts.force ? { photoSig: null } : {}) },
      });
    const delayMs = opts.immediate || this.ctx.config.NODE_ENV === 'test' ? 0 : ANALYSIS_DELAY_MS;
    await this.ctx.jobs.enqueue<AppearancePayload>(APPEARANCE_JOB, { userId }, { userId, maxAttempts: 3, delayMs });
  }

  /** Trabajo en segundo plano: lee las fotos una vez y guarda cómo es la persona. */
  async runAppearance(userId: string, lastAttempt: boolean) {
    const { db, ai, storage } = this.ctx;
    const photos = await this.photos(userId, MAX_ANALYSIS_PHOTOS);
    const row = await this.appearanceRow(userId);
    if (!photos.length || !row) return;
    const sig = sha(photos.map((p) => p.id));
    if (row.status === 'done' && row.photoSig === sig) return;
    const set = (v: Partial<typeof appearanceProfiles.$inferInsert>) =>
      db.update(appearanceProfiles).set(v).where(eq(appearanceProfiles.userId, userId));
    await set({ status: 'processing' });
    try {
      const user = await this.loadUser(userId);
      const images = (
        await Promise.all(
          photos.map(async (p) => {
            const obj = await storage.get(p.imageKey);
            return obj ? { id: p.id, data: await toAiImage(obj.body, 768) } : null;
          }),
        )
      ).filter((i): i is { id: string; data: Buffer } => !!i);
      if (!images.length) throw new AppError(422, 'no_photo', 'No se han podido leer tus fotos.');
      const data = appearanceSchema.parse(await ai.analyzeAppearance({ images, gender: user.profile.gender }));
      await set({ status: 'done', data, photoSig: sig, error: null });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error';
      console.error('[advisor] Análisis de fotos:', msg);
      await set({ status: lastAttempt ? 'failed' : 'pending', error: msg.slice(0, 300) });
      throw err;
    }
  }

  /** Programa los consejos. Hace falta algún dato: fotos analizadas o datos del perfil. */
  async queueAdvice(userId: string, lang: Lang) {
    if (!this.ctx.ai.usesRealAi) {
      throw new AppError(409, 'ai_required', 'Esta función necesita que el servidor tenga la IA activada.');
    }
    const user = await this.loadUser(userId);
    const photoCount = (await this.photos(userId, 1)).length;
    if (!photoCount && !hasProfileData(user.profile)) {
      throw new AppError(422, 'advisor_needs_data', 'Añade una foto tuya o tus datos (estatura, peso…) para recibir consejos.');
    }
    await this.ctx.db
      .insert(advice)
      .values({ userId, status: 'pending', lang })
      .onConflictDoUpdate({ target: advice.userId, set: { status: 'pending', lang, error: null } });
    await this.ctx.jobs.enqueue<AdvicePayload>(ADVICE_JOB, { userId, lang }, { userId, maxAttempts: 2 });
  }

  private async wardrobeSummary(userId: string): Promise<AdviceRequest['wardrobe']> {
    const rows = await this.ctx.db.select().from(garments).where(eq(garments.userId, userId));
    const top = (counts: Map<string, number>, n: number) =>
      [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
    const categories: Record<string, number> = {};
    const colors = new Map<string, number>();
    const styles = new Map<string, number>();
    for (const g of rows) {
      categories[g.category] = (categories[g.category] ?? 0) + 1;
      for (const c of g.colors) colors.set(c, (colors.get(c) ?? 0) + 1);
      for (const s of g.styles) styles.set(s, (styles.get(s) ?? 0) + 1);
    }
    return { total: rows.length, categories, colors: top(colors, 6), styles: top(styles, 4) };
  }

  /** Trabajo en segundo plano: crea los consejos. */
  async runAdvice(userId: string, lang: Lang, lastAttempt: boolean) {
    const { db, ai } = this.ctx;
    const set = (v: Partial<typeof advice.$inferInsert>) => db.update(advice).set(v).where(eq(advice.userId, userId));
    await set({ status: 'processing' });
    try {
      // Si las fotos son nuevas y aún no se han analizado, se analizan ahora.
      const sig = await this.photoSig(userId);
      let aRow = await this.appearanceRow(userId);
      if (sig && (!aRow || aRow.photoSig !== sig || aRow.status !== 'done')) {
        await this.queueAppearance(userId, { immediate: true }).catch(() => undefined);
        await this.runAppearance(userId, true).catch(() => undefined);
        aRow = await this.appearanceRow(userId);
      }
      const user = await this.loadUser(userId);
      const appearance = aRow?.status === 'done' ? aRow.data : null;
      const data = await ai.advise({
        lang,
        userName: user.name,
        profile: user.profile,
        appearance,
        wardrobe: await this.wardrobeSummary(userId),
      });
      await set({ status: 'done', lang, data: adviceSchema.parse(data), inputSig: this.adviceInputSig(user, appearance ?? null), error: null });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error';
      console.error('[advisor] Consejos:', msg);
      await set({ status: lastAttempt ? 'failed' : 'pending', error: msg.slice(0, 300) });
      throw err;
    }
  }

  /** Al arrancar: retoma lo pendiente y analiza a quien ya tenía fotos antes de existir esta función. */
  async resumePending() {
    if (!this.ctx.ai.usesRealAi) return;
    const { db, jobs: jobs_ } = this.ctx;
    const activeFor = (name: string, userId: unknown) =>
      sql`EXISTS (SELECT 1 FROM ${jobs} j WHERE j.name = ${name} AND j.status IN ('pending', 'running') AND j.payload->>'userId' = ${userId}::text)`;

    // Cuentas con fotos que aún no tienen modelo (o lo dejaron a medias).
    const withPhotos = await db
      .selectDistinct({ userId: personalPhotos.userId })
      .from(personalPhotos)
      .leftJoin(appearanceProfiles, eq(appearanceProfiles.userId, personalPhotos.userId))
      .where(
        and(
          sql`(${appearanceProfiles.userId} IS NULL OR ${appearanceProfiles.status} IN ('pending', 'processing'))`,
          sql`NOT ${activeFor(APPEARANCE_JOB, sql`${personalPhotos.userId}`)}`,
        ),
      );
    for (const r of withPhotos) await this.queueAppearance(r.userId, { force: true, immediate: true });

    const pendingAdvice = await db
      .select({ userId: advice.userId, lang: advice.lang })
      .from(advice)
      .where(and(inArray(advice.status, ['pending', 'processing']), sql`NOT ${activeFor(ADVICE_JOB, sql`${advice.userId}`)}`));
    for (const r of pendingAdvice) {
      await jobs_.enqueue<AdvicePayload>(ADVICE_JOB, { userId: r.userId, lang: r.lang as Lang }, { userId: r.userId, maxAttempts: 2 });
    }
    if (withPhotos.length) console.log(`[advisor] ${withPhotos.length} cuenta(s) con fotos por analizar`);
  }
}

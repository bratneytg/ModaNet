import { count, desc, eq, inArray } from 'drizzle-orm';
import sharp from 'sharp';
import type { AppContext } from '../context';
import { garments, jobs, outfits, personalPhotos, sessions, users } from '../db/schema';
import { notFound } from '../lib/errors';
import { ANALYZE_JOB } from '../modules/garments/service';
import { createAI } from '../services/ai';
import type { AiSettingsPatch } from '../services/settings';
import { storageKeys } from '../services/storage';

/** Consultas y acciones del panel de control. */
export class PanelService {
  constructor(private readonly ctx: AppContext) {}

  async overview() {
    const { db, config } = this.ctx;
    const n = async (q: Promise<{ n: number }[]>) => Number((await q)[0]?.n ?? 0);
    const [usersN, garmentsN, photosN, outfitsN, savedN, sessionsN] = await Promise.all([
      n(db.select({ n: count() }).from(users)),
      n(db.select({ n: count() }).from(garments)),
      n(db.select({ n: count() }).from(personalPhotos)),
      n(db.select({ n: count() }).from(outfits)),
      n(db.select({ n: count() }).from(outfits).where(eq(outfits.saved, true))),
      n(db.select({ n: count() }).from(sessions)),
    ]);
    const byStatus = await db.select({ status: garments.aiStatus, n: count() }).from(garments).groupBy(garments.aiStatus);
    const status = Object.fromEntries(byStatus.map((r) => [r.status, Number(r.n)]));
    const [lastTryOn] = await db
      .select({ error: jobs.error, at: jobs.updatedAt })
      .from(jobs)
      .where(eq(jobs.name, 'outfit.tryon'))
      .orderBy(desc(jobs.updatedAt))
      .limit(1);
    const mem = process.memoryUsage();
    return {
      version: config.version,
      commit: config.GIT_SHA ?? null,
      builtAt: config.BUILD_TIME ?? null,
      startedAt: this.ctx.startedAt.toISOString(),
      uptimeSec: Math.round(process.uptime()),
      memoryMb: Math.round(mem.rss / 1e6),
      node: process.version,
      db: this.ctx.dbKind,
      storage: this.ctx.storage.kind,
      ai: {
        provider: this.ctx.ai.name,
        usesRealAi: this.ctx.ai.usesRealAi,
        warning: this.ctx.aiWarning,
        models: { vision: this.ctx.settings.ai.visionModel, stylist: this.ctx.settings.ai.stylistModel },
      },
      registrationOpen: this.ctx.settings.registrationOpen,
      tryOnLastError: lastTryOn?.error ? { message: lastTryOn.error, at: lastTryOn.at.toISOString() } : null,
      counts: {
        users: usersN,
        garments: garmentsN,
        photos: photosN,
        outfits: outfitsN,
        outfitsSaved: savedN,
        sessions: sessionsN,
        garmentsPending: (status.pending ?? 0) + (status.processing ?? 0),
        garmentsFailed: status.failed ?? 0,
      },
    };
  }

  async users() {
    const { db } = this.ctx;
    const rows = await db
      .select({ id: users.id, email: users.email, name: users.name, createdAt: users.createdAt })
      .from(users)
      .orderBy(desc(users.createdAt));
    const g = await db.select({ userId: garments.userId, n: count() }).from(garments).groupBy(garments.userId);
    const o = await db.select({ userId: outfits.userId, n: count() }).from(outfits).groupBy(outfits.userId);
    const gm = new Map(g.map((r) => [r.userId, Number(r.n)]));
    const om = new Map(o.map((r) => [r.userId, Number(r.n)]));
    return rows.map((u) => ({
      ...u,
      createdAt: u.createdAt.toISOString(),
      garments: gm.get(u.id) ?? 0,
      outfits: om.get(u.id) ?? 0,
    }));
  }

  async deleteUser(id: string) {
    const [user] = await this.ctx.db.select({ id: users.id }).from(users).where(eq(users.id, id));
    if (!user) throw notFound('Usuario');
    await this.ctx.storage.deletePrefix(storageKeys.userPrefix(id));
    await this.ctx.db.delete(users).where(eq(users.id, id));
  }

  /** Vuelve a analizar las prendas cuyo análisis falló (útil tras cambiar de API). */
  async retryFailedAnalyses() {
    const rows = await this.ctx.db
      .update(garments)
      .set({ aiStatus: 'pending', aiError: null })
      .where(inArray(garments.aiStatus, ['failed']))
      .returning({ id: garments.id, userId: garments.userId });
    for (const r of rows) await this.ctx.jobs.enqueue(ANALYZE_JOB, { garmentId: r.id, mode: 'reanalyze' }, { userId: r.userId });
    return rows.length;
  }

  async saveAi(patch: AiSettingsPatch) {
    await this.ctx.settings.saveAi(patch);
    this.ctx.reloadAi();
    return { ai: this.ctx.settings.publicAi, active: this.ctx.ai.name, warning: this.ctx.aiWarning };
  }

  /** Prueba una configuración (guardada o no) analizando una imagen de muestra. */
  async testAi(patch: AiSettingsPatch) {
    const { provider, warning } = createAI(this.ctx.settings.preview(patch));
    if (!provider.usesRealAi) return { ok: false, message: warning ?? 'Sin IA: no hay nada que probar.' };
    const image = await sharp({ create: { width: 256, height: 256, channels: 3, background: { r: 31, g: 47, b: 86 } } })
      .jpeg()
      .toBuffer();
    const started = Date.now();
    try {
      const result = await provider.analyzeGarment({ image });
      return {
        ok: true,
        message: `Responde en ${((Date.now() - started) / 1000).toFixed(1)} s (color detectado: ${result.colors.join(', ') || '—'}).`,
      };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message.slice(0, 300) : 'Error desconocido' };
    }
  }
}

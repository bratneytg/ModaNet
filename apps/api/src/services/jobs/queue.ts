import { and, eq, inArray, lt, sql } from 'drizzle-orm';
import type { Database } from '../../db/client';
import { jobs } from '../../db/schema';

export interface JobLogger {
  info(obj: object, msg?: string): void;
  error(obj: object, msg?: string): void;
}

export interface JobInfo {
  id: string;
  userId: string | null;
  attempt: number;
  /** true si, de fallar, ya no habrá más reintentos. */
  lastAttempt: boolean;
}

type Handler = (payload: unknown, job: JobInfo) => Promise<unknown>;

export type JobStatus = 'pending' | 'running' | 'done' | 'failed';

type ClaimedRow = {
  id: string;
  user_id: string | null;
  name: string;
  payload: unknown;
  attempts: number;
  max_attempts: number;
};

/** Error que no merece reintento (datos que ya no existen, entrada inválida...). */
export class PermanentJobError extends Error {}

const POLL_MS = 2000;
const CLEANUP_EVERY_MS = 60 * 60 * 1000;
const KEEP_FINISHED_DAYS = 7;

/**
 * Cola de trabajos en segundo plano guardada en la base de datos.
 * - Lo encolado sobrevive a reinicios: al arrancar, lo que quedó "en curso" vuelve a "pendiente".
 * - Reintentos con espera creciente; el resultado o el error quedan en la fila para consultarlos.
 * - Varios procesos pueden compartir la cola (FOR UPDATE SKIP LOCKED en Postgres).
 */
export class JobQueue {
  private readonly handlers = new Map<string, Handler>();
  private running = 0;
  private claiming = false;
  private timer: NodeJS.Timeout | undefined;
  private started = false;
  private stopped = false;
  private lastCleanup = 0;
  private inFlight = new Set<Promise<void>>();
  logger: JobLogger = { info: () => {}, error: (o, m) => console.error(m, o) };

  constructor(
    private readonly db: Database,
    private readonly concurrency = 2,
  ) {}

  register<T, R = unknown>(name: string, handler: (payload: T, job: JobInfo) => Promise<R>) {
    this.handlers.set(name, handler as Handler);
  }

  /** Arranca el trabajador y recupera lo que quedó a medias en un reinicio. */
  async start() {
    if (this.started || this.stopped) return;
    this.started = true;
    await this.db.update(jobs).set({ status: 'pending' }).where(eq(jobs.status, 'running'));
    this.kick();
  }

  async enqueue<T>(
    name: string,
    payload: T,
    opts: { maxAttempts?: number; userId?: string; delayMs?: number } = {},
  ): Promise<string> {
    if (!this.handlers.has(name)) throw new Error(`No hay handler para el trabajo "${name}"`);
    const [row] = await this.db
      .insert(jobs)
      .values({
        name,
        payload,
        userId: opts.userId ?? null,
        maxAttempts: opts.maxAttempts ?? 3,
        ...(opts.delayMs ? { runAt: new Date(Date.now() + opts.delayMs) } : {}),
      })
      .returning({ id: jobs.id });
    this.kick();
    return row!.id;
  }

  async get(id: string) {
    const [row] = await this.db.select().from(jobs).where(eq(jobs.id, id));
    return row ?? null;
  }

  /** Resuelve cuando no queda nada listo para ejecutarse ni en curso (útil en tests). */
  async onIdle(timeoutMs = 30_000): Promise<void> {
    const until = Date.now() + timeoutMs;
    while (Date.now() < until) {
      this.kick();
      const [due] = await this.db
        .select({ n: sql<number>`count(*)::int` })
        .from(jobs)
        .where(
          sql`${jobs.status} = 'running' OR (${jobs.status} = 'pending' AND ${jobs.runAt} <= now())`,
        );
      if (!this.running && !this.claiming && !(due?.n ?? 0)) return;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('La cola no terminó a tiempo');
  }

  /** Deja de coger trabajos y espera a que terminen los que están en curso. */
  async stop(graceMs = 10_000) {
    this.stopped = true;
    clearTimeout(this.timer);
    await Promise.race([Promise.allSettled([...this.inFlight]), new Promise((r) => setTimeout(r, graceMs))]);
  }

  private kick() {
    if (!this.started || this.stopped) return;
    clearTimeout(this.timer);
    void this.fill().finally(() => {
      if (!this.stopped) this.timer = setTimeout(() => this.kick(), POLL_MS);
    });
  }

  private async fill() {
    if (this.claiming) return;
    this.claiming = true;
    try {
      while (!this.stopped && this.running < this.concurrency) {
        const job = await this.claim();
        if (!job) break;
        this.running++;
        const p = this.run(job).finally(() => {
          this.running--;
          this.inFlight.delete(p);
          this.kick();
        });
        this.inFlight.add(p);
      }
      if (Date.now() - this.lastCleanup > CLEANUP_EVERY_MS) {
        this.lastCleanup = Date.now();
        await this.db
          .delete(jobs)
          .where(
            and(
              inArray(jobs.status, ['done', 'failed']),
              lt(jobs.updatedAt, new Date(Date.now() - KEEP_FINISHED_DAYS * 86_400_000)),
            ),
          );
      }
    } catch (err) {
      if (!this.stopped) this.logger.error({ err }, 'La cola de trabajos no pudo leer la base de datos');
    } finally {
      this.claiming = false;
    }
  }

  private async claim(): Promise<ClaimedRow | null> {
    const names = [...this.handlers.keys()];
    if (!names.length) return null;
    const res = await this.db.execute<ClaimedRow>(sql`
      UPDATE jobs SET status = 'running', attempts = attempts + 1, updated_at = now()
      WHERE id = (
        SELECT id FROM jobs
        WHERE status = 'pending' AND run_at <= now() AND name IN (${sql.join(names.map((n) => sql`${n}`), sql`, `)})
        ORDER BY run_at
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id, user_id, name, payload, attempts, max_attempts`);
    return (res.rows[0] as ClaimedRow | undefined) ?? null;
  }

  private async run(job: ClaimedRow) {
    const handler = this.handlers.get(job.name)!;
    try {
      const result = await handler(job.payload, {
        id: job.id,
        userId: job.user_id,
        attempt: job.attempts,
        lastAttempt: job.attempts >= job.max_attempts,
      });
      await this.db
        .update(jobs)
        .set({ status: 'done', result: result ?? null, error: null })
        .where(eq(jobs.id, job.id));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (this.stopped) {
        // Se apagó el servidor a mitad: se retoma en el próximo arranque.
        await this.db.update(jobs).set({ status: 'pending', error: message }).where(eq(jobs.id, job.id)).catch(() => {});
        return;
      }
      const retry = !(err instanceof PermanentJobError) && job.attempts < job.max_attempts;
      if (retry) {
        const delay = 5000 * 2 ** (job.attempts - 1);
        this.logger.info({ job: job.name, attempt: job.attempts, err: message }, 'Trabajo fallido, se reintentará');
        await this.db
          .update(jobs)
          .set({ status: 'pending', error: message, runAt: new Date(Date.now() + delay) })
          .where(eq(jobs.id, job.id))
          .catch(() => {});
      } else {
        this.logger.error({ job: job.name, err: message }, 'Trabajo fallido definitivamente');
        await this.db
          .update(jobs)
          .set({ status: 'failed', error: message })
          .where(eq(jobs.id, job.id))
          .catch(() => {});
      }
    }
  }
}

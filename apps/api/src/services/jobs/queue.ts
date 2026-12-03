export interface JobLogger {
  info(obj: object, msg?: string): void;
  error(obj: object, msg?: string): void;
}

type Handler = (payload: unknown) => Promise<void>;

interface Job {
  name: string;
  payload: unknown;
  attempt: number;
  maxAttempts: number;
}

/**
 * Cola de trabajos en segundo plano, en memoria (p. ej. analizar una prenda con IA).
 * La interfaz (register/enqueue) es la de cualquier cola: cuando haga falta repartir
 * trabajo entre varios servidores se puede cambiar por BullMQ o pg-boss sin tocar los módulos.
 */
export class JobQueue {
  private readonly handlers = new Map<string, Handler>();
  private readonly pending: Job[] = [];
  private running = 0;
  private idleWaiters: (() => void)[] = [];
  private stopped = false;
  logger: JobLogger = { info: () => {}, error: (o, m) => console.error(m, o) };

  constructor(private readonly concurrency = 2) {}

  register<T>(name: string, handler: (payload: T) => Promise<void>) {
    this.handlers.set(name, handler as Handler);
  }

  enqueue<T>(name: string, payload: T, opts: { maxAttempts?: number } = {}) {
    if (this.stopped) return;
    if (!this.handlers.has(name)) throw new Error(`No hay handler para el trabajo "${name}"`);
    this.pending.push({ name, payload, attempt: 1, maxAttempts: opts.maxAttempts ?? 2 });
    this.tick();
  }

  /** Resuelve cuando no queda nada pendiente (útil en tests). */
  onIdle(): Promise<void> {
    if (!this.running && !this.pending.length) return Promise.resolve();
    return new Promise((resolve) => this.idleWaiters.push(resolve));
  }

  stop() {
    this.stopped = true;
    this.pending.length = 0;
  }

  private tick() {
    while (this.running < this.concurrency && this.pending.length) {
      const job = this.pending.shift()!;
      this.running++;
      void this.run(job).finally(() => {
        this.running--;
        if (!this.running && !this.pending.length) {
          const waiters = this.idleWaiters;
          this.idleWaiters = [];
          waiters.forEach((w) => w());
        } else {
          this.tick();
        }
      });
    }
  }

  private async run(job: Job) {
    const handler = this.handlers.get(job.name)!;
    try {
      await handler(job.payload);
    } catch (err) {
      if (job.attempt < job.maxAttempts && !this.stopped) {
        this.logger.info({ job: job.name, attempt: job.attempt, err }, 'Trabajo fallido, reintentando');
        await new Promise((r) => setTimeout(r, 1000 * job.attempt));
        this.pending.push({ ...job, attempt: job.attempt + 1 });
      } else {
        this.logger.error({ job: job.name, err }, 'Trabajo fallido definitivamente');
      }
    }
  }
}

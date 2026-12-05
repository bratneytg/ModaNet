/**
 * Bloqueo temporal tras varios fallos seguidos con la misma clave (un email, o el panel).
 * No depende de la IP: así no se puede esquivar cambiando la cabecera X-Forwarded-For.
 */
export class Lockout {
  private readonly fails = new Map<string, { n: number; until: number }>();

  constructor(
    private readonly maxFails = 5,
    private readonly lockMs = 15 * 60_000,
  ) {}

  /** Milisegundos que quedan de bloqueo (0 si no está bloqueado). */
  remaining(key: string, now = Date.now()): number {
    const f = this.fails.get(key);
    return f && f.until > now ? f.until - now : 0;
  }

  fail(key: string, now = Date.now()): void {
    const f = this.fails.get(key) ?? { n: 0, until: 0 };
    f.n++;
    if (f.n >= this.maxFails) {
      f.n = 0;
      f.until = now + this.lockMs;
    }
    this.fails.set(key, f);
    if (this.fails.size > 10_000) {
      for (const [k, v] of this.fails) if (v.until < now && v.n === 0) this.fails.delete(k);
    }
  }

  success(key: string): void {
    this.fails.delete(key);
  }
}

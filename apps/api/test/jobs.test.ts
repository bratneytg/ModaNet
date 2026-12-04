import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { jobs } from '../src/db/schema';
import { JobQueue, PermanentJobError } from '../src/services/jobs/queue';
import { createTestApp } from './helpers';

describe('Cola de trabajos en la base de datos', () => {
  let t: Awaited<ReturnType<typeof createTestApp>>;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });

  const makeQueue = () => {
    const q = new JobQueue(t.ctx.db, 2);
    q.logger = { info: () => {}, error: () => {} };
    return q;
  };

  it('guarda el resultado y reintenta lo que falla', async () => {
    const q = makeQueue();
    let calls = 0;
    q.register<{ n: number }, { doubled: number }>('test.flaky', async ({ n }) => {
      calls++;
      if (calls === 1) throw new Error('fallo temporal');
      return { doubled: n * 2 };
    });
    await q.start();
    const id = await q.enqueue('test.flaky', { n: 21 });
    await q.onIdle();
    // El reintento espera unos segundos: lo adelantamos para no alargar la prueba.
    let row = await q.get(id);
    expect(row).toMatchObject({ status: 'pending', attempts: 1, error: 'fallo temporal' });
    await t.ctx.db.update(jobs).set({ runAt: new Date() }).where(eq(jobs.id, id));
    await q.onIdle();
    row = await q.get(id);
    expect(row).toMatchObject({ status: 'done', attempts: 2, result: { doubled: 42 } });
    await q.stop();
  });

  it('no reintenta los errores definitivos', async () => {
    const q = makeQueue();
    q.register('test.permanent', async () => {
      throw new PermanentJobError('La prenda ya no existe');
    });
    await q.start();
    const id = await q.enqueue('test.permanent', {});
    await q.onIdle();
    expect(await q.get(id)).toMatchObject({ status: 'failed', attempts: 1, error: 'La prenda ya no existe' });
    await q.stop();
  });

  it('retoma tras un reinicio lo que quedó a medias', async () => {
    // Simula un trabajo que estaba "en curso" cuando el servidor se apagó.
    const [row] = await t.ctx.db
      .insert(jobs)
      .values({ name: 'test.resume', payload: { x: 1 }, status: 'running', attempts: 1 })
      .returning();
    const q = makeQueue();
    const seen: unknown[] = [];
    q.register('test.resume', async (p) => {
      seen.push(p);
    });
    await q.start();
    await q.onIdle();
    expect(seen).toEqual([{ x: 1 }]);
    expect(await q.get(row!.id)).toMatchObject({ status: 'done' });
    await q.stop();
  });
});

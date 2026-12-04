import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { garments } from '../src/db/schema';
import { GarmentService } from '../src/modules/garments/service';
import type { CutoutProvider, CutoutResult } from '../src/services/imaging/cutout';
import { createTestApp, multipart, solidImage } from './helpers';

/** Recorte de mentira: devuelve un WebP transparente y recuerda qué fotos le llegaron. */
class FakeCutout implements CutoutProvider {
  readonly name = 'fake';
  received: Buffer[] = [];
  skip = false;
  async remove(image: Buffer): Promise<CutoutResult | null> {
    this.received.push(image);
    if (this.skip) return null;
    const png = await sharp({ create: { width: 80, height: 100, channels: 4, background: { r: 200, g: 30, b: 30, alpha: 0.5 } } })
      .webp()
      .toBuffer();
    return { main: png, thumb: png, coverage: 0.4 };
  }
}

describe('Quitar el fondo de las fotos de las prendas', () => {
  const cutout = new FakeCutout();
  let t: Awaited<ReturnType<typeof createTestApp>>;
  let headers: Record<string, string>;

  beforeAll(async () => {
    t = await createTestApp(undefined, {}, cutout);
    const reg = await t.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { name: 'Eva', email: 'eva@test.dev', password: 'secreto123' },
    });
    headers = { authorization: `Bearer ${reg.json().accessToken}` };
  });
  afterAll(async () => {
    await t.close();
  });

  const upload = async () => {
    const m = multipart([{ filename: 'a.jpg', type: 'image/jpeg', data: await solidImage({ r: 207, g: 58, b: 53 }) }]);
    const res = await t.app.inject({ method: 'POST', url: '/api/garments', payload: m.payload, headers: { ...headers, ...m.headers } });
    expect(res.statusCode).toBe(201);
    await t.ctx.jobs.onIdle();
    return res.json().garments[0].id as string;
  };

  it('al subir una foto se recorta, se guarda el original y se analiza la foto original', async () => {
    const id = await upload();
    const [row] = await t.ctx.db.select().from(garments).where(eq(garments.id, id));
    expect(row).toMatchObject({ cutoutStatus: 'done', aiStatus: 'done' });
    expect(row!.originalKey).toBeTruthy();

    const original = await t.ctx.storage.get(row!.originalKey!);
    const main = await t.ctx.storage.get(row!.imageKey);
    expect((await sharp(original!.body).metadata()).hasAlpha).toBe(false);
    expect(await sharp(main!.body).metadata()).toMatchObject({ width: 80, height: 100, hasAlpha: true });

    const dto = await t.app.inject({ method: 'GET', url: `/api/garments/${id}`, headers });
    expect(dto.json().cutoutStatus).toBe('done');
  });

  it('si no se separa la prenda del fondo, la foto se queda como estaba', async () => {
    cutout.skip = true;
    const id = await upload();
    cutout.skip = false;
    const [row] = await t.ctx.db.select().from(garments).where(eq(garments.id, id));
    expect(row).toMatchObject({ cutoutStatus: 'skipped', originalKey: null });
    const main = await t.ctx.storage.get(row!.imageKey);
    expect((await sharp(main!.body).metadata()).hasAlpha).toBe(false);
  });

  it('las prendas que ya estaban guardadas se recortan al arrancar', async () => {
    const id = await upload(); // se recorta al subirla…
    await t.ctx.db
      .update(garments)
      .set({ cutoutStatus: 'pending', originalKey: null })
      .where(eq(garments.id, id)); // …y la dejamos como una prenda antigua
    cutout.received.length = 0;

    await new GarmentService(t.ctx).resumePending();
    await t.ctx.jobs.onIdle();

    const [row] = await t.ctx.db.select().from(garments).where(eq(garments.id, id));
    expect(row!.cutoutStatus).toBe('done');
    expect(cutout.received).toHaveLength(1);
  });

  it('un fallo del modelo se reintenta y acaba marcado como fallido sin romper la prenda', async () => {
    const failing: CutoutProvider = {
      name: 'broken',
      remove: async () => {
        throw new Error('modelo no disponible');
      },
    };
    const id = await upload();
    await t.ctx.db.update(garments).set({ cutoutStatus: 'pending' }).where(eq(garments.id, id));
    const original = t.ctx.cutout;
    t.ctx.cutout = failing;
    await new GarmentService(t.ctx).cutout(id, false).catch(() => undefined);
    expect((await t.ctx.db.select().from(garments).where(eq(garments.id, id)))[0]!.cutoutStatus).toBe('pending');
    await new GarmentService(t.ctx).cutout(id, true).catch(() => undefined);
    expect((await t.ctx.db.select().from(garments).where(eq(garments.id, id)))[0]!.cutoutStatus).toBe('failed');
    t.ctx.cutout = original;
  });
});

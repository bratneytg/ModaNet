import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { outfits, personalPhotos } from '../src/db/schema';
import { OutfitService } from '../src/modules/outfits/service';
import { closestAspect, DEFAULT_TRYON_MODEL, TryOnError, tryOnPrompt, type TryOnProvider, type TryOnRequest } from '../src/services/imaging/tryon';
import { SettingsService } from '../src/services/settings';
import { createTestApp, multipart, solidImage, TEST_GARMENTS } from './helpers';

/** Probador de mentira: devuelve una imagen fija y recuerda qué recibió. */
class FakeTryOn implements TryOnProvider {
  readonly name = 'fake';
  readonly available = true;
  calls: TryOnRequest[] = [];
  failWith: Error | null = null;
  failTimes = 0;
  async render(req: TryOnRequest) {
    this.calls.push(req);
    if (this.failWith && this.failTimes-- > 0) throw this.failWith;
    return sharp({ create: { width: 200, height: 300, channels: 3, background: { r: 10, g: 90, b: 60 } } })
      .png()
      .toBuffer();
  }
}

describe('Probador virtual', () => {
  const tryOn = new FakeTryOn();
  let t: Awaited<ReturnType<typeof createTestApp>>;
  let headers: Record<string, string>;

  beforeAll(async () => {
    t = await createTestApp(undefined, {}, undefined, tryOn);
    const reg = await t.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { name: 'Eva', email: 'eva-tryon@test.dev', password: 'secreto123' },
    });
    headers = { authorization: `Bearer ${reg.json().accessToken}` };
    for (const g of TEST_GARMENTS) {
      const m = multipart([{ filename: 'p.jpg', type: 'image/jpeg', data: await solidImage(g.color) }]);
      await t.app.inject({ method: 'POST', url: '/api/garments', payload: m.payload, headers: { ...headers, ...m.headers } });
    }
    await t.ctx.jobs.onIdle();
  });
  afterAll(async () => {
    await t.close();
  });

  const generate = async () => {
    const res = await t.app.inject({ method: 'POST', url: '/api/outfits/generate', headers, payload: { count: 1 } });
    expect(res.statusCode).toBe(200);
    await t.ctx.jobs.onIdle();
    return res.json().outfits[0].id as string;
  };
  const getOutfit = async (id: string) =>
    (await t.app.inject({ method: 'GET', url: `/api/outfits/${id}`, headers })).json();
  const addPhoto = async () => {
    const m = multipart([{ filename: 'yo.jpg', type: 'image/jpeg', data: await solidImage({ r: 200, g: 170, b: 150 }) }]);
    const res = await t.app.inject({ method: 'POST', url: '/api/photos', payload: m.payload, headers: { ...headers, ...m.headers } });
    expect(res.statusCode).toBe(201);
    await t.ctx.jobs.onIdle(); // análisis de la foto (modelo de apariencia)
  };

  it('el servidor dice que el probador está disponible', async () => {
    const meta = await t.app.inject({ method: 'GET', url: '/api/meta' });
    expect(meta.json().tryOn).toBe(true);
  });

  it('sin foto personal no se genera nada', async () => {
    const id = await generate();
    expect(await getOutfit(id)).toMatchObject({ tryOnStatus: 'none', tryOnUrl: null });
    expect(tryOn.calls).toHaveLength(0);
    const res = await t.app.inject({ method: 'POST', url: `/api/outfits/${id}/try-on`, headers, payload: {} });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('no_photo');
  });

  it('con foto personal, al crear el outfit se genera la imagen con ella puesta', async () => {
    await addPhoto();
    const id = await generate();
    const o = await getOutfit(id);
    expect(o.tryOnStatus).toBe('done');
    expect(o.tryOnUrl).toBeTruthy();

    const call = tryOn.calls.at(-1)!;
    expect(call.garments.length).toBe(o.items.length);
    expect(call.garments[0]!.name).toBeTruthy();
    expect(call.garments[0]!.details).toBeTruthy();
    expect(call.references ?? []).toHaveLength(0); // una sola foto: el resto se resume en texto
    expect(call.description).toContain('dark brown'); // modelo de apariencia de la cuenta

    const img = await t.app.inject({ method: 'GET', url: o.tryOnUrl });
    expect(img.statusCode).toBe(200);
    expect(await sharp(img.rawPayload).metadata()).toMatchObject({ format: 'webp' });
  });

  it('un fallo temporal queda pendiente de reintento y uno definitivo se marca como fallido', async () => {
    const id = await generate();
    await t.ctx.db.update(outfits).set({ tryOnStatus: 'none', tryOnKey: null }).where(eq(outfits.id, id));

    // Fallo temporal: queda pendiente para el siguiente intento (la cola lo repite con espera)…
    const [photo] = await t.ctx.db.select().from(personalPhotos);
    const service = new OutfitService(t.ctx);
    tryOn.failWith = new TryOnError('límite de uso', false);
    tryOn.failTimes = 1;
    await expect(service.renderTryOn(id, photo!.id, false)).rejects.toThrow('límite de uso');
    expect((await getOutfit(id)).tryOnStatus).toBe('pending');
    // …y si el siguiente sale bien, queda hecho.
    await service.renderTryOn(id, photo!.id, true);
    expect((await getOutfit(id)).tryOnStatus).toBe('done');

    await t.ctx.db.update(outfits).set({ tryOnStatus: 'none', tryOnKey: null }).where(eq(outfits.id, id));
    tryOn.failWith = new TryOnError('clave incorrecta', true);
    tryOn.failTimes = 5;
    const res = await t.app.inject({ method: 'POST', url: `/api/outfits/${id}/try-on`, headers, payload: {} });
    expect(res.statusCode).toBe(202);
    await t.ctx.jobs.onIdle();
    expect((await getOutfit(id)).tryOnStatus).toBe('failed');
    tryOn.failWith = null;
    tryOn.failTimes = 0;
  });

  it('al borrar el outfit se borra también su imagen', async () => {
    const id = await generate();
    const [row] = await t.ctx.db.select().from(outfits).where(eq(outfits.id, id));
    expect(row!.tryOnKey).toBeTruthy();
    const del = await t.app.inject({ method: 'DELETE', url: `/api/outfits/${id}`, headers });
    expect(del.statusCode).toBe(204);
    expect(await t.ctx.storage.get(row!.tryOnKey!)).toBeNull();
  });
});

describe('Prompt y ajustes del probador', () => {
  it('el prompt exige conservar a la persona y describe cada prenda', () => {
    const p = tryOnPrompt([{ name: 'Camisa', details: 'top; colour: white' }, { name: 'Vaqueros' }], 2);
    expect(p).toContain('same person');
    expect(p).toContain('(1) Camisa — top; colour: white');
    expect(p).toContain('(2) Vaqueros');
    expect(p).toContain('Images 2 to 3');
  });

  it('elige la proporción admitida más cercana a la foto', () => {
    expect(closestAspect(1000, 1500)).toBe('2:3');
    expect(closestAspect(1200, 1200)).toBe('1:1');
    expect(closestAspect(1920, 1080)).toBe('16:9');
  });

  it('un modelo antiguo guardado se sustituye por el recomendado', async () => {
    const t = await createTestApp(undefined, { TRYON_PROVIDER: 'gemini', TRYON_API_KEY: 'k' });
    try {
      const settings = new SettingsService(t.ctx.db, t.ctx.config);
      await settings.saveTryOn({ model: 'gemini-2.5-flash-image' });
      expect(settings.tryOn.model).toBe(DEFAULT_TRYON_MODEL.gemini);
      await settings.saveTryOn({ model: 'gemini-3.1-flash-image' });
      expect(settings.tryOn.model).toBe('gemini-3.1-flash-image');
    } finally {
      await t.close();
    }
  });
});

describe('Probador virtual desactivado', () => {
  it('no hace nada y avisa si se pide a mano', async () => {
    const t = await createTestApp();
    try {
      const reg = await t.app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { name: 'Eva', email: 'eva-off@test.dev', password: 'secreto123' },
      });
      const headers = { authorization: `Bearer ${reg.json().accessToken}` };
      expect((await t.app.inject({ method: 'GET', url: '/api/meta' })).json().tryOn).toBe(false);
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/outfits/00000000-0000-4000-8000-000000000000/try-on',
        headers,
        payload: {},
      });
      expect([404, 409]).toContain(res.statusCode);
    } finally {
      await t.close();
    }
  });
});

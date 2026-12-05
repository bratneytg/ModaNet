import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RulesProvider } from '../src/services/ai/rules';
import { createTestApp, FakeAI, multipart, solidImage, TEST_GARMENTS } from './helpers';

describe('Modelo de apariencia y consejos', () => {
  const ai = new FakeAI();
  let t: Awaited<ReturnType<typeof createTestApp>>;
  let headers: Record<string, string>;

  const get = async (url: string) => (await t.app.inject({ method: 'GET', url, headers })).json();
  const post = (url: string, payload: unknown = {}) => t.app.inject({ method: 'POST', url, headers, payload: payload as object });
  const patchProfile = (profile: object) => t.app.inject({ method: 'PATCH', url: '/api/me', headers, payload: { profile } });
  const addPhoto = async () => {
    const m = multipart([{ filename: 'yo.jpg', type: 'image/jpeg', data: await solidImage({ r: 200, g: 170, b: 150 }) }]);
    const res = await t.app.inject({ method: 'POST', url: '/api/photos', payload: m.payload, headers: { ...headers, ...m.headers } });
    expect(res.statusCode).toBe(201);
    await t.ctx.jobs.onIdle();
    return res.json().photos[0].id as string;
  };

  beforeAll(async () => {
    t = await createTestApp(ai);
    const reg = await t.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { name: 'Eva', email: 'eva-advisor@test.dev', password: 'secreto123' },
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

  it('sin fotos ni datos no se pueden pedir consejos', async () => {
    const state = await get('/api/advisor');
    expect(state).toMatchObject({ available: true, appearance: { status: 'none', photoCount: 0 }, advice: { status: 'none' } });
    const res = await post('/api/advisor/advice', { lang: 'es' });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('advisor_needs_data');
  });

  it('al subir una foto se analiza una vez y se guarda el modelo de la cuenta', async () => {
    const photoId = await addPhoto();
    const { appearance } = await get('/api/advisor');
    expect(appearance).toMatchObject({ status: 'done', stale: false, photoCount: 1 });
    expect(appearance.data).toMatchObject({ skinTone: 'medium', undertone: 'warm', bestPhotoId: photoId });
    expect(ai.appearanceCalls).toBe(1);
  });

  it('crear outfits usa el modelo guardado en vez de reenviar la foto', async () => {
    const res = await post('/api/outfits/generate', { count: 1 });
    expect(res.statusCode).toBe(200);
    await t.ctx.jobs.onIdle();
    expect(ai.lastOutfitRequest?.appearance).toMatchObject({ hairColor: 'dark brown' });
    expect(ai.lastOutfitRequest?.personalPhoto).toBeUndefined();
    expect(ai.appearanceCalls).toBe(1); // no se vuelve a analizar
  });

  it('con los datos del perfil se crean consejos de ropa, colores, pelo y estética', async () => {
    const upd = await patchProfile({ heightCm: 172, weightKg: 68, age: 31, gender: 'female', goals: 'verme más elegante' });
    expect(upd.statusCode).toBe(200);
    expect(upd.json().profile).toMatchObject({ heightCm: 172, weightKg: 68, gender: 'female' });

    expect((await get('/api/advisor')).advice.stale).toBe(false); // aún no hay consejos
    const res = await post('/api/advisor/advice', { lang: 'es' });
    expect(res.statusCode).toBe(202);
    await t.ctx.jobs.onIdle();

    const { advice } = await get('/api/advisor');
    expect(advice).toMatchObject({ status: 'done', lang: 'es', stale: false });
    expect(advice.data.colors.best).toContain('olive');
    expect(advice.data.clothing.length).toBeGreaterThan(0);
    expect(advice.data.hair.length).toBeGreaterThan(0);

    const req = ai.lastAdviceRequest!;
    expect(req.profile).toMatchObject({ heightCm: 172, goals: 'verme más elegante' });
    expect(req.appearance?.faceShape).toBe('oval');
    expect(req.wardrobe.total).toBe(TEST_GARMENTS.length);
  });

  it('si cambian tus datos, los consejos se marcan como desfasados', async () => {
    await patchProfile({ heightCm: 180 });
    expect((await get('/api/advisor')).advice.stale).toBe(true);
    await post('/api/advisor/advice', { lang: 'en' });
    await t.ctx.jobs.onIdle();
    expect((await get('/api/advisor')).advice).toMatchObject({ lang: 'en', stale: false });
  });

  it('los datos del perfil se validan y se pueden borrar', async () => {
    expect((await patchProfile({ heightCm: 20 })).statusCode).toBe(400);
    const res = await patchProfile({ weightKg: null });
    expect(res.json().profile.weightKg).toBeNull();
  });

  it('borrar la última foto borra también el modelo', async () => {
    const photos = (await get('/api/photos')).photos as { id: string }[];
    for (const p of photos) await t.app.inject({ method: 'DELETE', url: `/api/photos/${p.id}`, headers });
    await t.ctx.jobs.onIdle();
    expect((await get('/api/advisor')).appearance).toMatchObject({ status: 'none', photoCount: 0 });
  });

  it('con el probador en manual no se genera nada al crear outfits', async () => {
    await addPhoto();
    await patchProfile({ autoTryOn: false });
    const res = await post('/api/outfits/generate', { count: 1 });
    await t.ctx.jobs.onIdle();
    const id = res.json().outfits[0].id as string;
    expect((await get(`/api/outfits/${id}`)).tryOnStatus).toBe('none');
  });
});

describe('Consejos sin IA', () => {
  it('avisan de que hace falta la IA', async () => {
    const t = await createTestApp(new RulesProvider());
    try {
      const reg = await t.app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { name: 'Eva', email: 'eva-noai@test.dev', password: 'secreto123' },
      });
      const headers = { authorization: `Bearer ${reg.json().accessToken}` };
      const state = await t.app.inject({ method: 'GET', url: '/api/advisor', headers });
      expect(state.json().available).toBe(false);
      const res = await t.app.inject({ method: 'POST', url: '/api/advisor/advice', headers, payload: {} });
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe('ai_required');
    } finally {
      await t.close();
    }
  });
});

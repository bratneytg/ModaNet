import type { AuthResponse, GarmentDTO, GenerateOutfitsResponse, OutfitDTO, OutfitJobDTO, PhotoDTO } from '@modanet/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sanitizeOutfits } from '../src/services/ai/anthropic';
import { RulesProvider } from '../src/services/ai/rules';
import { TEST_GARMENTS, createTestApp, multipart, solidImage } from './helpers';

type TestApp = Awaited<ReturnType<typeof createTestApp>>;

describe('API de ModaNet', () => {
  let t: TestApp;
  let auth: AuthResponse;
  let garments: GarmentDTO[] = [];
  const bearer = () => ({ authorization: `Bearer ${auth.accessToken}` });

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });

  it('responde a /api/health y /api/meta', async () => {
    const health = await t.app.inject({ method: 'GET', url: '/api/health' });
    expect(health.json()).toMatchObject({ ok: true, storage: 'local' });
    expect(['pglite', 'postgres']).toContain(health.json().db);
    const meta = await t.app.inject({ method: 'GET', url: '/api/meta' });
    expect(meta.json()).toMatchObject({ name: 'ModaNet', ai: { provider: 'fake', usesRealAi: true } });
  });

  it('registra, valida y no permite emails duplicados', async () => {
    const bad = await t.app.inject({ method: 'POST', url: '/api/auth/register', payload: { email: 'x', password: '1', name: '' } });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('validation_error');

    const res = await t.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: '  Ana@Example.com ', password: 'supersecreta', name: 'Ana' },
    });
    expect(res.statusCode).toBe(201);
    auth = res.json();
    expect(auth.user.email).toBe('ana@example.com');
    expect(auth.accessToken).toBeTruthy();

    const dup = await t.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'ana@example.com', password: 'otraclave123', name: 'Ana 2' },
    });
    expect(dup.statusCode).toBe(409);
  });

  it('inicia sesión y rechaza contraseñas incorrectas', async () => {
    const wrong = await t.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'ana@example.com', password: 'nopenope' },
    });
    expect(wrong.statusCode).toBe(401);
    const ok = await t.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'ANA@example.com', password: 'supersecreta' },
    });
    expect(ok.statusCode).toBe(200);
    auth = ok.json();
  });

  it('protege las rutas y rota el token de refresco', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/api/me' })).statusCode).toBe(401);
    const me = await t.app.inject({ method: 'GET', url: '/api/me', headers: bearer() });
    expect(me.json().name).toBe('Ana');

    const first = await t.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: auth.refreshToken } });
    expect(first.statusCode).toBe(200);
    const reused = await t.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: auth.refreshToken } });
    expect(reused.statusCode).toBe(401);
    auth = first.json();
  });

  it('actualiza el perfil de estilo', async () => {
    const res = await t.app.inject({
      method: 'PATCH',
      url: '/api/me',
      headers: bearer(),
      payload: { profile: { preferredStyles: ['classic', 'minimalist'], styleNotes: 'Me gustan los tonos neutros' } },
    });
    expect(res.json().profile.preferredStyles).toEqual(['classic', 'minimalist']);
  });

  it('sube prendas y la IA las cataloga en segundo plano', async () => {
    const files = await Promise.all(
      TEST_GARMENTS.map(async (g, i) => ({ filename: `p${i}.jpg`, type: 'image/jpeg', data: await solidImage(g.color) })),
    );
    const res = await t.app.inject({ method: 'POST', url: '/api/garments', ...withHeaders(bearer(), multipart(files)) });
    expect(res.statusCode).toBe(201);
    expect(res.json().garments).toHaveLength(4);
    expect(res.json().garments[0].aiStatus).toBe('pending');

    await t.ctx.jobs.onIdle();
    const list = await t.app.inject({ method: 'GET', url: '/api/garments', headers: bearer() });
    garments = list.json().garments;
    expect(garments.every((g) => g.aiStatus === 'done')).toBe(true);
    expect(garments.map((g) => g.category).sort()).toEqual(['bottom', 'footwear', 'outerwear', 'top']);

    const filtered = await t.app.inject({ method: 'GET', url: '/api/garments?category=top', headers: bearer() });
    expect(filtered.json().garments).toHaveLength(1);
  });

  it('rechaza archivos que no son imágenes', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/garments',
      ...withHeaders(bearer(), multipart([{ filename: 'a.txt', type: 'text/plain', data: Buffer.from('hola') }])),
    });
    expect(res.statusCode).toBe(415);
  });

  it('sirve las fotos sólo con URL firmada', async () => {
    const url = garments[0]!.thumbUrl;
    const ok = await t.app.inject({ method: 'GET', url });
    expect(ok.statusCode).toBe(200);
    expect(ok.headers['content-type']).toBe('image/webp');
    const tampered = await t.app.inject({ method: 'GET', url: url.replace(/s=[^&]+/, 's=falsa') });
    expect(tampered.statusCode).toBe(403);
  });

  it('edita una prenda', async () => {
    const top = garments.find((g) => g.category === 'top')!;
    const res = await t.app.inject({
      method: 'PATCH',
      url: `/api/garments/${top.id}`,
      headers: bearer(),
      payload: { name: 'Mi jersey favorito', favorite: true, warmth: 4 },
    });
    expect(res.json()).toMatchObject({ name: 'Mi jersey favorito', favorite: true });
  });

  it('genera outfits adaptados al contexto', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/outfits/generate',
      headers: bearer(),
      payload: { season: 'winter', weathers: ['cold'], occasion: 'work', prompt: 'Reunión importante', count: 2 },
    });
    expect(res.statusCode).toBe(200);
    const body: GenerateOutfitsResponse = res.json();
    expect(body.outfits.length).toBeGreaterThan(0);
    const roles = body.outfits[0]!.items.map((i) => i.role).sort();
    expect(roles).toEqual(['bottom', 'footwear', 'outerwear', 'top']);
    expect(body.outfits[0]!.context).toMatchObject({ season: 'winter', occasion: 'work' });
  });

  it('escribe los outfits en el idioma pedido y rechaza idiomas desconocidos', async () => {
    const generate = (lang: string) =>
      t.app.inject({
        method: 'POST',
        url: '/api/outfits/generate',
        headers: bearer(),
        payload: { season: 'winter', occasion: 'work', count: 1, lang },
      });
    const en = await generate('en');
    expect(en.statusCode).toBe(200);
    const english = (en.json() as GenerateOutfitsResponse).outfits[0]!;
    expect(english.description).toContain('Made for winter');
    expect(english.title.startsWith('Work')).toBe(true);

    const it_ = await generate('it');
    expect((it_.json() as GenerateOutfitsResponse).outfits[0]!.description).toContain('Pensato per l’inverno');

    expect((await generate('es')).json<GenerateOutfitsResponse>().outfits[0]!.description).toContain('Pensado para el invierno');
    expect((await generate('fr')).statusCode).toBe(400);
  });

  it('el analizador por reglas nombra las prendas en el idioma pedido', async () => {
    const rules = new RulesProvider();
    const dominant = { r: 30, g: 46, b: 88 };
    expect((await rules.analyzeGarment({ image: Buffer.alloc(0), dominant, lang: 'en' })).name).toBe('navy item');
    expect((await rules.analyzeGarment({ image: Buffer.alloc(0), dominant, lang: 'it' })).name).toBe('Capo blu notte');
  });

  it('respeta la prenda obligatoria y permite guardar el outfit', async () => {
    const coat = garments.find((g) => g.category === 'outerwear')!;
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/outfits/generate',
      headers: bearer(),
      payload: { season: 'summer', weathers: ['hot'], anchorGarmentIds: [coat.id], count: 1 },
    });
    const outfit: OutfitDTO = res.json().outfits[0];
    expect(outfit.items.some((i) => i.garment?.id === coat.id)).toBe(true);

    const saved = await t.app.inject({
      method: 'PATCH',
      url: `/api/outfits/${outfit.id}`,
      headers: bearer(),
      payload: { saved: true, rating: 5 },
    });
    expect(saved.json()).toMatchObject({ saved: true, rating: 5 });
    const list = await t.app.inject({ method: 'GET', url: '/api/outfits?saved=true', headers: bearer() });
    expect(list.json().outfits.map((o: OutfitDTO) => o.id)).toEqual([outfit.id]);
  });

  it('crea outfits en segundo plano y se recuperan al volver a la app', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/outfits/generate-jobs',
      headers: bearer(),
      payload: { season: 'winter', weathers: ['rainy'], count: 2 },
    });
    expect(res.statusCode).toBe(202);
    const job: OutfitJobDTO = res.json();
    expect(['pending', 'running']).toContain(job.status);

    await t.ctx.jobs.onIdle();
    const done: OutfitJobDTO = (await t.app.inject({ method: 'GET', url: `/api/outfits/jobs/${job.id}`, headers: bearer() })).json();
    expect(done.status).toBe('done');
    expect(done.outfits.length).toBeGreaterThan(0);
    expect(done.outfits[0]!.items.length).toBeGreaterThan(0);

    const latest = await t.app.inject({ method: 'GET', url: '/api/outfits/jobs/latest', headers: bearer() });
    expect(latest.json().job.id).toBe(job.id);
  });

  it('gestiona fotos personales con una principal', async () => {
    const img = await solidImage({ r: 200, g: 170, b: 150 });
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/photos',
      ...withHeaders(
        bearer(),
        multipart([
          { filename: 'yo1.jpg', type: 'image/jpeg', data: img },
          { filename: 'yo2.jpg', type: 'image/jpeg', data: img },
        ]),
      ),
    });
    const photos: PhotoDTO[] = res.json().photos;
    expect(photos.map((p) => p.isPrimary)).toEqual([true, false]);

    await t.app.inject({ method: 'PATCH', url: `/api/photos/${photos[1]!.id}`, headers: bearer(), payload: { isPrimary: true } });
    const list: PhotoDTO[] = (await t.app.inject({ method: 'GET', url: '/api/photos', headers: bearer() })).json().photos;
    expect(list.find((p) => p.isPrimary)!.id).toBe(photos[1]!.id);

    await t.app.inject({ method: 'DELETE', url: `/api/photos/${photos[1]!.id}`, headers: bearer() });
    const after: PhotoDTO[] = (await t.app.inject({ method: 'GET', url: '/api/photos', headers: bearer() })).json().photos;
    expect(after).toHaveLength(1);
    expect(after[0]!.isPrimary).toBe(true);
  });

  it('aísla los datos entre usuarios', async () => {
    const other: AuthResponse = (
      await t.app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { email: 'luis@example.com', password: 'clave-de-luis', name: 'Luis' },
      })
    ).json();
    const res = await t.app.inject({
      method: 'GET',
      url: `/api/garments/${garments[0]!.id}`,
      headers: { authorization: `Bearer ${other.accessToken}` },
    });
    expect(res.statusCode).toBe(404);
    const gen = await t.app.inject({
      method: 'POST',
      url: '/api/outfits/generate',
      headers: { authorization: `Bearer ${other.accessToken}` },
      payload: {},
    });
    expect(gen.statusCode).toBe(422);
    expect(gen.json().error.code).toBe('empty_wardrobe');
    // En segundo plano el error llega al momento, sin encolar nada.
    const bg = await t.app.inject({
      method: 'POST',
      url: '/api/outfits/generate-jobs',
      headers: { authorization: `Bearer ${other.accessToken}` },
      payload: {},
    });
    expect(bg.statusCode).toBe(422);
    // Y no puede ver las peticiones de otra persona.
    const latest = await t.app.inject({
      method: 'GET',
      url: '/api/outfits/jobs/latest',
      headers: { authorization: `Bearer ${other.accessToken}` },
    });
    expect(latest.json().job).toBeNull();
  });

  it('borrar una prenda conserva el outfit con un hueco', async () => {
    const shoes = garments.find((g) => g.category === 'footwear')!;
    await t.app.inject({ method: 'DELETE', url: `/api/garments/${shoes.id}`, headers: bearer() });
    const list: OutfitDTO[] = (await t.app.inject({ method: 'GET', url: '/api/outfits', headers: bearer() })).json().outfits;
    expect(list.some((o) => o.items.some((i) => i.role === 'footwear' && i.garment === null))).toBe(true);
  });

  it('borra la cuenta con la contraseña', async () => {
    const wrong = await t.app.inject({ method: 'DELETE', url: '/api/me', headers: bearer(), payload: { password: 'x' } });
    expect(wrong.statusCode).toBe(400);
    const ok = await t.app.inject({ method: 'DELETE', url: '/api/me', headers: bearer(), payload: { password: 'supersecreta' } });
    expect(ok.statusCode).toBe(204);
    const login = await t.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'ana@example.com', password: 'supersecreta' },
    });
    expect(login.statusCode).toBe(401);
  });
});

describe('Proveedores de IA', () => {
  it('sanea la salida del modelo: ids desconocidos fuera, roles según categoría y prendas obligatorias', () => {
    const wardrobe = [
      { id: 'a', category: 'top' },
      { id: 'b', category: 'bottom' },
      { id: 'c', category: 'footwear' },
    ].map((g) => ({
      ...g,
      name: g.id,
      subcategory: null,
      colors: [],
      pattern: null,
      material: null,
      seasons: [],
      styles: [],
      occasions: [],
      formality: null,
      warmth: null,
      description: null,
      favorite: false,
    })) as Parameters<typeof sanitizeOutfits>[1]['wardrobe'];
    const out = sanitizeOutfits(
      [
        { title: 'Uno', description: 'd', items: [{ garment_id: 'a', role: 'bottom' }, { garment_id: 'zzz' }, { garment_id: 'b' }] },
        { title: 'Inválido', items: [{ garment_id: 'nope' }] },
      ],
      { wardrobe, context: {}, count: 3, anchorIds: ['c'], profile: {}, userName: 'Ana' },
    );
    expect(out).toHaveLength(1);
    expect(out[0]!.items).toEqual([
      { garmentId: 'a', role: 'top' },
      { garmentId: 'b', role: 'bottom' },
      { garmentId: 'c', role: 'footwear' },
    ]);
  });

  it('sin IA, el analizador por reglas detecta el color y pide completar la categoría', async () => {
    const rules = new RulesProvider();
    const result = await rules.analyzeGarment({ image: Buffer.alloc(0), dominant: { r: 30, g: 46, b: 88 } });
    expect(result).toMatchObject({ category: 'other', colors: ['navy'], name: 'Prenda azul marino' });
  });
});

function withHeaders(auth: Record<string, string>, m: ReturnType<typeof multipart>) {
  return { payload: m.payload, headers: { ...auth, ...m.headers } };
}

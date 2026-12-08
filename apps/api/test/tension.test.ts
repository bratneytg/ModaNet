import { RISK_MIN, riskLevel, type GenerateOutfitsResponse, type OutfitDTO } from '@modanet/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { attentionScore, loudness } from '../src/services/ai/attention';
import { buildOutfitUserPrompt, isRisky, outfitSystemPrompt, outfitToolFor } from '../src/services/ai/prompts';
import { sanitizeOutfits } from '../src/services/ai/sanitize';
import { RulesProvider } from '../src/services/ai/rules';
import type { GarmentAnalysis, OutfitGenerationRequest, WardrobeItem } from '../src/services/ai';
import { createTestApp, FakeAI, multipart, solidImage, TEST_GARMENTS } from './helpers';

/** Igual que la IA de prueba, pero ve la camiseta blanca como una camiseta (una básica neutra de repuesto). */
class TensionAI extends FakeAI {
  override async analyzeGarment(input: Parameters<FakeAI['analyzeGarment']>[0]): Promise<GarmentAnalysis> {
    const base = await super.analyzeGarment(input);
    return base.colors.includes('white') ? { ...base, category: 'top', name: 'Camiseta blanca' } : base;
  }
}

const item = (over: Partial<WardrobeItem> & { id: string }): WardrobeItem => ({
  name: over.id,
  category: 'top',
  subcategory: null,
  colors: ['black'],
  pattern: 'solid',
  material: null,
  seasons: [],
  styles: [],
  occasions: [],
  formality: 3,
  warmth: 3,
  description: null,
  favorite: false,
  ...over,
});

describe('Tensión de diseño: lógica', () => {
  it('el riesgo se traduce en tramos con nombre', () => {
    expect(riskLevel(0)).toBe('calm');
    expect(riskLevel(RISK_MIN)).toBe('wink');
    expect(riskLevel(50)).toBe('noticed');
    expect(riskLevel(70)).toBe('turning');
    expect(riskLevel(100)).toBe('spotlight');
  });

  it('un look neutro llama menos la atención que uno con choque de color, estampado y salto de formalidad', () => {
    const calm = [
      item({ id: 'a', category: 'top', colors: ['white'] }),
      item({ id: 'b', category: 'bottom', colors: ['navy'] }),
      item({ id: 'c', category: 'footwear', colors: ['black'] }),
    ];
    const loud = [
      item({ id: 'd', category: 'top', colors: ['orange'], pattern: 'striped', formality: 1 }),
      item({ id: 'e', category: 'bottom', colors: ['purple'], formality: 5 }),
      item({ id: 'f', category: 'footwear', colors: ['yellow'], formality: 1 }),
    ];
    const low = attentionScore(calm);
    const high = attentionScore(loud, { risk: 80, mode: 'color' });
    expect(low).toBeLessThan(25);
    expect(high).toBeGreaterThan(70);
    expect(high).toBeLessThanOrEqual(99);
    expect(loudness(calm[0]!)).toBe(0);
    expect(loudness(loud[0]!)).toBeGreaterThan(3);
  });

  it('con riesgo el estilista recibe las reglas de tensión y la ficha obligatoria; sin riesgo, nada', () => {
    expect(outfitSystemPrompt('es', false)).not.toContain('TENSIÓN DE DISEÑO');
    expect(outfitSystemPrompt('es', true)).toContain('TENSIÓN DE DISEÑO');
    type ItemSchema = { required: string[]; properties: { tension: { properties: { mode: { enum: string[] } } } } };
    const itemsOf = (tension: boolean) => outfitToolFor('es', tension).input_schema.properties.outfits.items as unknown as ItemSchema;
    const plain = itemsOf(false);
    const risky = itemsOf(true);
    expect(plain.required).not.toContain('tension');
    expect(risky.required).toContain('tension');
    expect(risky.properties.tension.properties.mode.enum).toEqual(['color', 'context', 'silhouette']);

    const req: OutfitGenerationRequest = {
      wardrobe: [item({ id: 'a' })],
      context: { risk: 90, clash: 'silhouette' },
      count: 1,
      anchorIds: [],
      profile: {},
      userName: 'Eva',
    };
    expect(isRisky(req.context)).toBe(true);
    const prompt = buildOutfitUserPrompt(req);
    expect(prompt).toContain('Riesgo pedido: 90/100');
    expect(prompt).toContain('silhouette');
    expect(prompt).toContain('elige tú una prenda básica');
    expect(buildOutfitUserPrompt({ ...req, context: { risk: 0 } })).not.toContain('Riesgo pedido');
  });

  it('se descarta la ficha del modelo si es inválida y se ignoran ids que no están en el outfit', () => {
    const req: OutfitGenerationRequest = {
      wardrobe: [item({ id: 'a' }), item({ id: 'b', category: 'bottom' }), item({ id: 'z', category: 'footwear' })],
      context: { risk: 60 },
      count: 2,
      anchorIds: [],
      profile: {},
      userName: 'Eva',
    };
    const out = sanitizeOutfits(
      [
        {
          title: 'Uno',
          items: [{ garment_id: 'a' }, { garment_id: 'b' }],
          tension: { mode: 'color', why: 'Choque con enlace.', anchor_garment_id: 'a', statement_garment_id: 'z' },
        },
        { title: 'Dos', items: [{ garment_id: 'a' }, { garment_id: 'b' }], tension: { mode: 'inventado', why: 'x' } },
      ],
      req,
    );
    expect(out[0]!.tension).toEqual({ mode: 'color', why: 'Choque con enlace.', anchorId: 'a', statementId: null });
    expect(out[1]!.tension).toBeNull();
    // Sin riesgo pedido no hay ficha aunque el modelo la mande.
    const calm = sanitizeOutfits(
      [{ title: 'Uno', items: [{ garment_id: 'a' }, { garment_id: 'b' }], tension: { mode: 'color', why: 'x' } }],
      { ...req, context: {} },
    );
    expect(calm[0]!.tension).toBeNull();
  });
});

describe('Tensión de diseño: API', () => {
  const ai = new TensionAI();
  let t: Awaited<ReturnType<typeof createTestApp>>;
  let headers: Record<string, string>;
  const ids: Record<string, string> = {};

  const generate = async (payload: object) => {
    const res = await t.app.inject({ method: 'POST', url: '/api/outfits/generate', headers, payload: payload as object });
    expect(res.statusCode).toBe(200);
    return res.json<GenerateOutfitsResponse>();
  };
  const toneDown = (id: string, payload: object = { lang: 'es' }) =>
    t.app.inject({ method: 'POST', url: `/api/outfits/${id}/tone-down`, headers, payload: payload as object });

  beforeAll(async () => {
    t = await createTestApp(ai);
    const reg = await t.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { name: 'Eva', email: 'eva-tension@test.dev', password: 'secreto123' },
    });
    headers = { authorization: `Bearer ${reg.json().accessToken}` };
    const files = [
      ...TEST_GARMENTS.map((g) => ({ key: g.name, color: g.color })),
      { key: 'Camiseta blanca', color: { r: 247, g: 247, b: 245 } },
    ];
    for (const f of files) {
      const m = multipart([{ filename: 'p.jpg', type: 'image/jpeg', data: await solidImage(f.color) }]);
      const res = await t.app.inject({ method: 'POST', url: '/api/garments', payload: m.payload, headers: { ...headers, ...m.headers } });
      expect(res.statusCode).toBe(201);
    }
    await t.ctx.jobs.onIdle();
    const list = (await t.app.inject({ method: 'GET', url: '/api/garments', headers })).json<{ garments: { id: string; name: string }[] }>();
    for (const g of list.garments) ids[g.name] = g.id;
  });
  afterAll(async () => {
    await t.close();
  });

  it('sin riesgo el outfit no lleva ficha de tensión', async () => {
    const { outfits } = await generate({ count: 1, usePhoto: false });
    expect(outfits[0]!.tension).toBeNull();
    expect(outfits[0]!.context.risk).toBeUndefined();
  });

  it('con riesgo guarda la ficha, el nivel de atención y el contexto', async () => {
    const { outfits } = await generate({
      count: 1,
      usePhoto: false,
      risk: 70,
      clash: 'silhouette',
      anchorGarmentIds: [ids['Jersey rojo']!],
    });
    const o = outfits[0]!;
    expect(ai.lastOutfitRequest?.context).toMatchObject({ risk: 70, clash: 'silhouette' });
    expect(o.context).toMatchObject({ risk: 70, clash: 'silhouette' });
    expect(o.tension).toMatchObject({ mode: 'silhouette', toned: 0, anchorId: ids['Pantalón azul marino'] });
    expect(o.tension!.why).toContain('tres colores');
    expect(o.tension!.attention).toBeGreaterThan(0);
    expect(o.tension!.attention).toBeLessThan(100);
    const inLook = o.items.map((i) => i.garment?.id);
    expect(inLook).toContain(o.tension!.statementId);
    // Se recupera igual al consultar el outfit.
    const again = (await t.app.inject({ method: 'GET', url: `/api/outfits/${o.id}`, headers })).json<OutfitDTO>();
    expect(again.tension).toEqual(o.tension);
  });

  it('un riesgo bajo (por debajo del mínimo) se trata como look normal', async () => {
    const { outfits } = await generate({ count: 1, usePhoto: false, risk: RISK_MIN - 1 });
    expect(outfits[0]!.tension).toBeNull();
    expect(ai.lastOutfitRequest?.context.risk).toBeUndefined();
  });

  it('el riesgo fuera de rango se rechaza', async () => {
    const res = await t.app.inject({ method: 'POST', url: '/api/outfits/generate', headers, payload: { risk: 140 } });
    expect(res.statusCode).toBe(400);
  });

  it('"bajar un tono" cambia la prenda llamativa por una neutra, recalcula la atención y no toca el ancla', async () => {
    const { outfits } = await generate({ count: 1, usePhoto: false, risk: 80, anchorGarmentIds: [ids['Jersey rojo']!] });
    const before = outfits[0]!;
    expect(before.items.some((i) => i.garment?.id === ids['Jersey rojo'])).toBe(true);
    expect(before.tension!.statementId).toBe(ids['Jersey rojo']);

    const res = await toneDown(before.id);
    expect(res.statusCode).toBe(200);
    const after = res.json<OutfitDTO>();
    const names = after.items.map((i) => i.garment?.name);
    expect(names).toContain('Camiseta blanca');
    expect(names).not.toContain('Jersey rojo');
    expect(names).toContain('Pantalón azul marino');
    expect(after.tension!.toned).toBe(1);
    expect(after.tension!.attention).toBeLessThan(before.tension!.attention);
    expect(after.tension!.why).toContain('Camiseta blanca');
    expect(after.context.risk).toBe(55);

    // Ya no queda nada llamativo: se avisa en vez de seguir cambiando prendas.
    const again = await toneDown(before.id);
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe('already_calm');
  });

  it('"bajar un tono" respeta el idioma y no funciona con outfits ajenos', async () => {
    const { outfits } = await generate({ count: 1, usePhoto: false, risk: 80, anchorGarmentIds: [ids['Jersey rojo']!] });
    const res = await toneDown(outfits[0]!.id, { lang: 'en' });
    expect(res.json<OutfitDTO>().tension!.why).toContain('We toned it down');

    const other = await t.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { name: 'Otra', email: 'otra-tension@test.dev', password: 'secreto123' },
    });
    const res2 = await t.app.inject({
      method: 'POST',
      url: `/api/outfits/${outfits[0]!.id}/tone-down`,
      headers: { authorization: `Bearer ${other.json().accessToken}` },
      payload: {},
    });
    expect(res2.statusCode).toBe(404);
  });
});

describe('Tensión de diseño: sin IA', () => {
  it('los looks atrevidos avisan de que necesitan al estilista y salen clásicos', async () => {
    const t = await createTestApp(new RulesProvider());
    try {
      const reg = await t.app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { name: 'Eva', email: 'eva-sinia@test.dev', password: 'secreto123' },
      });
      const headers = { authorization: `Bearer ${reg.json().accessToken}` };
      for (const g of TEST_GARMENTS.slice(0, 3)) {
        const m = multipart([{ filename: 'p.jpg', type: 'image/jpeg', data: await solidImage(g.color) }]);
        await t.app.inject({ method: 'POST', url: '/api/garments', payload: m.payload, headers: { ...headers, ...m.headers } });
      }
      await t.ctx.jobs.onIdle();
      const res = await t.app.inject({ method: 'POST', url: '/api/outfits/generate', headers, payload: { count: 1, risk: 90 } });
      if (res.statusCode === 200) {
        const body = res.json<GenerateOutfitsResponse>();
        expect(body.warnings.join(' ')).toContain('necesitan al estilista');
        expect(body.outfits.every((o) => o.tension === null)).toBe(true);
      } else {
        // Sin IA el análisis de prendas no siempre reconoce las categorías; lo importante es que no falle por el riesgo.
        expect(res.json().error.code).toBe('not_enough_garments');
      }
    } finally {
      await t.close();
    }
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { settings } from '../src/db/schema';
import { buildPanel } from '../src/panel/server';
import { OpenAICompatibleProvider, parseJsonLoose } from '../src/services/ai/openai-compatible';
import { createTestApp } from './helpers';

type TestApp = Awaited<ReturnType<typeof createTestApp>>;

describe('Panel de control', () => {
  let t: TestApp;
  let panel: Awaited<ReturnType<typeof buildPanel>>;
  let cookie = '';

  beforeAll(async () => {
    t = await createTestApp(undefined, { PANEL_PASSWORD: 'clave-del-panel' });
    panel = await buildPanel(t.ctx);
  });
  afterAll(async () => {
    await panel.close();
    await t.close();
  });

  it('sirve la página y pide contraseña', async () => {
    const page = await panel.inject({ method: 'GET', url: '/' });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Panel de control');
    expect((await panel.inject({ method: 'GET', url: '/api/overview' })).statusCode).toBe(401);
    const wrong = await panel.inject({ method: 'POST', url: '/login', payload: { password: 'nope' } });
    expect(wrong.statusCode).toBe(401);
  });

  it('entra con la contraseña y muestra el estado', async () => {
    const ok = await panel.inject({ method: 'POST', url: '/login', payload: { password: 'clave-del-panel' } });
    expect(ok.statusCode).toBe(200);
    cookie = String(ok.headers['set-cookie']).split(';')[0]!;
    expect(cookie).toMatch(/^mn_panel=/);
    const overview = await panel.inject({ method: 'GET', url: '/api/overview', headers: { cookie } });
    expect(overview.statusCode).toBe(200);
    expect(overview.json()).toMatchObject({ counts: { users: 0, garments: 0 }, registrationOpen: true });
    // Una cookie manipulada no vale.
    const forged = await panel.inject({ method: 'GET', url: '/api/overview', headers: { cookie: 'mn_panel=9999999999.falsa' } });
    expect(forged.statusCode).toBe(401);
  });

  it('cambia de API en caliente y guarda la clave cifrada', async () => {
    const res = await panel.inject({
      method: 'PUT',
      url: '/api/settings/ai',
      headers: { cookie },
      payload: {
        provider: 'openai',
        openaiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
        openaiApiKey: 'clave-secreta-1234',
        visionModel: 'gemini-3.1-flash-lite',
        stylistModel: 'gemini-3.1-flash-lite',
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ active: 'openai', warning: null });
    expect(res.json().ai.openaiApiKey).toBe('••••1234');
    expect(t.ctx.ai.name).toBe('openai');

    const [row] = await t.ctx.db.select().from(settings);
    expect(JSON.stringify(row!.value)).not.toContain('clave-secreta-1234');

    // La app pública lo refleja sin reiniciar.
    const meta = await t.app.inject({ method: 'GET', url: '/api/meta' });
    expect(meta.json().ai).toMatchObject({ provider: 'openai', usesRealAi: true });

    // Volver a Claude sin clave avisa y usa reglas.
    const back = await panel.inject({
      method: 'PUT',
      url: '/api/settings/ai',
      headers: { cookie },
      payload: { provider: 'anthropic', visionModel: 'claude-haiku-5-5', stylistModel: 'claude-haiku-5-5' },
    });
    expect(back.json().warning).toMatch(/Falta la clave de Anthropic/);
    expect(t.ctx.ai.name).toBe('rules');
  });

  it('cierra el registro de cuentas nuevas', async () => {
    await panel.inject({ method: 'PUT', url: '/api/settings/registration', headers: { cookie }, payload: { open: false } });
    const reg = await t.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'x@y.com', password: '12345678', name: 'X' },
    });
    expect(reg.statusCode).toBe(403);
    await panel.inject({ method: 'PUT', url: '/api/settings/registration', headers: { cookie }, payload: { open: true } });
    const ok = await t.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'x@y.com', password: '12345678', name: 'X' },
    });
    expect(ok.statusCode).toBe(201);
  });

  it('lista y borra usuarios', async () => {
    const list = (await panel.inject({ method: 'GET', url: '/api/users', headers: { cookie } })).json().users;
    expect(list).toHaveLength(1);
    const del = await panel.inject({ method: 'DELETE', url: `/api/users/${list[0].id}`, headers: { cookie } });
    expect(del.statusCode).toBe(200);
    expect((await panel.inject({ method: 'GET', url: '/api/users', headers: { cookie } })).json().users).toHaveLength(0);
  });
});

describe('Proveedor compatible con OpenAI', () => {
  const image = Buffer.from('fake');

  it('envía la imagen y lee la llamada a la herramienta', async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const fakeFetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      if (calls.length === 1) {
        return new Response(JSON.stringify({ error: { message: "Unsupported parameter: 'max_tokens'. Use 'max_completion_tokens'" } }), {
          status: 400,
        });
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                tool_calls: [
                  { function: { arguments: JSON.stringify({ name: 'Camisa', category: 'top', colors: ['white', 'rosa'], warmth: 9 }) } },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const p = new OpenAICompatibleProvider('k', 'https://api.example.com/v1/', { vision: 'm1', stylist: 'm2' }, fakeFetch);
    const result = await p.analyzeGarment({ image });
    expect(calls[0]!.url).toBe('https://api.example.com/v1/chat/completions');
    expect(calls[1]!.body.max_completion_tokens).toBe(1024);
    expect(JSON.stringify(calls[1]!.body)).toContain('data:image/jpeg;base64,');
    expect(result).toMatchObject({ name: 'Camisa', category: 'top', colors: ['white'], warmth: 5 });
  });

  it('acepta JSON en el texto si el modelo ignora la herramienta', () => {
    expect(parseJsonLoose('Aquí tienes:\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJsonLoose('{"b":2}')).toEqual({ b: 2 });
  });
});

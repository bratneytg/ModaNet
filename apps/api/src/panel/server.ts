import rateLimit from '@fastify/rate-limit';
import { Lockout } from '../lib/lockout';
import Fastify, { type FastifyServerOptions } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context';
import { AppError, errorHandler, parse } from '../lib/errors';
import { AI_PROVIDERS } from '../services/settings';
import { checkPassword, clearCookie, isLoggedIn, requirePanelSession, sessionCookie } from './auth';
import { panelPage } from './page';
import { PanelService } from './service';

const model = z.string().trim().min(1).max(120);
const tryOnPatchSchema = z.object({
  provider: z.enum(['none', 'gemini', 'openai']).optional(),
  apiKey: z.string().trim().max(300).nullable().optional(),
  model: model.or(z.literal('')).optional(),
});

const aiPatchSchema = z.object({
  provider: z.enum(AI_PROVIDERS).optional(),
  anthropicApiKey: z.string().trim().max(300).nullable().optional(),
  openaiApiKey: z.string().trim().max(300).nullable().optional(),
  openaiBaseUrl: z.url({ message: 'La URL de la API no es válida' }).max(300).optional(),
  visionModel: model.optional(),
  stylistModel: model.optional(),
});

/**
 * Panel de control de ModaNet: un servidor aparte, en su propio puerto (PANEL_PORT),
 * que comparte la base de datos y la configuración con la app. Entra con PANEL_PASSWORD.
 */
/** Fallos con la contraseña del panel, sin depender de la IP (que se puede falsear). */
const panelLockout = new Lockout(10, 15 * 60_000);

export async function buildPanel(ctx: AppContext, opts: { logger?: FastifyServerOptions['logger'] } = {}) {
  const app = Fastify({ logger: opts.logger ?? false, trustProxy: true });
  const service = new PanelService(ctx);
  app.setErrorHandler(errorHandler);
  await app.register(rateLimit, { global: false });

  app.get('/', async (_req, reply) =>
    reply.header('Content-Type', 'text/html; charset=utf-8').header('Cache-Control', 'no-store').send(panelPage()),
  );

  app.post('/login', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { password } = parse(z.object({ password: z.string().min(1).max(200) }), req.body);
    if (panelLockout.remaining('panel') > 0) {
      throw new AppError(429, 'locked', 'Demasiados intentos. Espera unos minutos.');
    }
    if (!checkPassword(ctx.config, password)) {
      panelLockout.fail('panel');
      throw new AppError(401, 'invalid_password', 'Contraseña incorrecta');
    }
    panelLockout.success('panel');
    return reply.header('Set-Cookie', sessionCookie(ctx.config)).send({ ok: true });
  });

  app.post('/logout', async (_req, reply) => reply.header('Set-Cookie', clearCookie()).send({ ok: true }));

  app.get('/session', async (req) => ({ loggedIn: isLoggedIn(ctx.config, req) }));

  await app.register(
    async (api) => {
      api.addHook('onRequest', requirePanelSession(ctx.config));

      api.get('/overview', async () => service.overview());
      api.get('/users', async () => ({ users: await service.users() }));
      api.delete('/users/:id', async (req) => {
        const { id } = parse(z.object({ id: z.uuid() }), req.params);
        await service.deleteUser(id);
        return { ok: true };
      });

      api.get('/settings', async () => ({
        ai: ctx.settings.publicAi,
        active: ctx.ai.name,
        warning: ctx.aiWarning,
        registrationOpen: ctx.settings.registrationOpen,
        tryOn: { ...ctx.settings.publicTryOn, active: ctx.tryOn.available },
      }));
      api.put('/settings/tryon', async (req) => {
        await ctx.settings.saveTryOn(parse(tryOnPatchSchema, req.body ?? {}));
        ctx.reloadTryOn();
        return { tryOn: { ...ctx.settings.publicTryOn, active: ctx.tryOn.available } };
      });
      api.put('/settings/ai', async (req) => service.saveAi(parse(aiPatchSchema, req.body)));
      api.post('/settings/ai/test', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) =>
        service.testAi(parse(aiPatchSchema, req.body ?? {})),
      );
      api.put('/settings/registration', async (req) => {
        const { open } = parse(z.object({ open: z.boolean() }), req.body);
        await ctx.settings.setRegistrationOpen(open);
        return { registrationOpen: open };
      });

      api.post('/garments/retry-failed', async () => ({ requeued: await service.retryFailedAnalyses() }));
    },
    { prefix: '/api' },
  );

  return app;
}

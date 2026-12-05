import { LANGS, DEFAULT_LANG } from '@modanet/shared';
import { z } from 'zod';
import { parse } from '../../lib/errors';
import type { AppModule } from '../types';
import { ADVICE_JOB, APPEARANCE_JOB, AdvisorService, type AdvicePayload, type AppearancePayload } from './service';

const adviceBody = z.object({ lang: z.enum(LANGS).default(DEFAULT_LANG) });

/** Modelo de apariencia de la cuenta y consejos de imagen (ropa, colores, pelo, estética). */
export const advisorModule: AppModule = {
  name: 'advisor',
  prefix: '/api/advisor',
  async setup(ctx) {
    const service = new AdvisorService(ctx);
    ctx.jobs.register<AppearancePayload>(APPEARANCE_JOB, (p, job) => service.runAppearance(p.userId, job.lastAttempt));
    ctx.jobs.register<AdvicePayload>(ADVICE_JOB, (p, job) => service.runAdvice(p.userId, p.lang, job.lastAttempt));
    await service.resumePending();
  },
  async routes(app) {
    app.addHook('onRequest', app.authenticate);
    const service = new AdvisorService(app.ctx);

    app.get('/', async (req) => service.state(req.userId));

    // Vuelve a analizar tus fotos (por ejemplo, tras cambiar de look).
    app.post('/appearance', async (req, reply) => {
      await service.queueAppearance(req.userId, { force: true, immediate: true });
      return reply.status(202).send(await service.state(req.userId));
    });

    // Pide los consejos (se preparan en segundo plano).
    app.post('/advice', async (req, reply) => {
      const { lang } = parse(adviceBody, req.body ?? {});
      await service.queueAdvice(req.userId, lang);
      return reply.status(202).send(await service.state(req.userId));
    });
  },
};

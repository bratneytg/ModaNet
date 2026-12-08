import {
  outfitGenerateSchema,
  outfitListQuerySchema,
  outfitToneDownSchema,
  outfitUpdateSchema,
  type OutfitJobDTO,
} from '@modanet/shared';
import { and, desc, eq, gt } from 'drizzle-orm';
import { z } from 'zod';
import type { AppContext } from '../../context';
import { jobs } from '../../db/schema';
import { AppError, notFound, parse } from '../../lib/errors';
import { PermanentJobError } from '../../services/jobs/queue';
import type { AppModule } from '../types';
import { OutfitService, TRYON_JOB, type TryOnPayload } from './service';

export const GENERATE_JOB = 'outfits.generate';
type GeneratePayload = { userId: string; input: z.output<typeof outfitGenerateSchema> };
type GenerateResult = { outfitIds: string[]; warnings: string[] };

/** Cuánto tiempo se considera "reciente" una petición para recuperarla al volver a la app. */
const RECENT_MS = 6 * 60 * 60 * 1000;

async function jobToDTO(ctx: AppContext, service: OutfitService, row: typeof jobs.$inferSelect): Promise<OutfitJobDTO> {
  const result = (row.result ?? null) as GenerateResult | null;
  return {
    id: row.id,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    error: row.status === 'failed' ? (row.error ?? 'No se pudieron crear los outfits') : null,
    outfits: row.status === 'done' && result ? await service.list(row.userId!, { ids: result.outfitIds }) : [],
    warnings: result?.warnings ?? [],
  };
}

const idParams = z.object({ id: z.uuid() });

/** Outfits: generación con IA según el contexto, guardado, valoración e historial. */
export const outfitsModule: AppModule = {
  name: 'outfits',
  prefix: '/api/outfits',
  async routes(app) {
    app.addHook('onRequest', app.authenticate);
    const service = new OutfitService(app.ctx);

    app.post(
      '/generate',
      {
        config: {
          rateLimit: { max: 20, timeWindow: '1 minute', keyGenerator: (req) => req.userId || req.ip },
        },
      },
      async (req) => service.generate(req.userId, parse(outfitGenerateSchema, req.body ?? {})),
    );

    // En segundo plano: responde al momento con el id del trabajo y la IA trabaja en el servidor,
    // aunque cierres la app. El resultado se consulta con GET /jobs/:id o /jobs/latest.
    app.post(
      '/generate-jobs',
      {
        config: {
          rateLimit: { max: 20, timeWindow: '1 minute', keyGenerator: (req) => req.userId || req.ip },
        },
      },
      async (req, reply) => {
        const input = parse(outfitGenerateSchema, req.body ?? {});
        await service.precheck(req.userId, input);
        const id = await app.ctx.jobs.enqueue<GeneratePayload>(
          GENERATE_JOB,
          { userId: req.userId, input },
          { userId: req.userId, maxAttempts: 2 },
        );
        const row = await app.ctx.jobs.get(id);
        return reply.status(202).send(await jobToDTO(app.ctx, service, row!));
      },
    );

    app.get('/jobs/latest', async (req) => {
      const [row] = await app.ctx.db
        .select()
        .from(jobs)
        .where(
          and(
            eq(jobs.userId, req.userId),
            eq(jobs.name, GENERATE_JOB),
            gt(jobs.createdAt, new Date(Date.now() - RECENT_MS)),
          ),
        )
        .orderBy(desc(jobs.createdAt))
        .limit(1);
      return { job: row ? await jobToDTO(app.ctx, service, row) : null };
    });

    app.get('/jobs/:id', async (req) => {
      const { id } = parse(idParams, req.params);
      const [row] = await app.ctx.db
        .select()
        .from(jobs)
        .where(and(eq(jobs.id, id), eq(jobs.userId, req.userId), eq(jobs.name, GENERATE_JOB)));
      if (!row) throw notFound('Petición');
      return jobToDTO(app.ctx, service, row);
    });

    app.get('/', async (req) => {
      const q = parse(outfitListQuerySchema, req.query);
      return {
        outfits: await service.list(req.userId, {
          saved: q.saved === undefined ? undefined : q.saved === 'true',
          limit: q.limit,
        }),
      };
    });

    // Vestirte con el outfit (de nuevo): responde al momento y la imagen llega en segundo plano.
    app.post('/:id/try-on', async (req, reply) => {
      const { id } = parse(idParams, req.params);
      const { photoId } = parse(z.object({ photoId: z.uuid().optional() }), req.body ?? {});
      await service.get(req.userId, id);
      if (!app.ctx.tryOn.available) {
        throw new AppError(409, 'tryon_unavailable', 'El probador virtual no está activado en este servidor.');
      }
      if (!(await service.queueTryOn(req.userId, [id], photoId))) {
        throw new AppError(422, 'no_photo', 'Añade una foto tuya en tu perfil para poder probarte los outfits.');
      }
      return reply.status(202).send(await service.get(req.userId, id));
    });

    // Botón de pánico: baja un tono el look cambiando su pieza más llamativa por una neutra.
    app.post('/:id/tone-down', async (req) =>
      service.toneDown(req.userId, parse(idParams, req.params).id, parse(outfitToneDownSchema, req.body ?? {}).lang),
    );

    app.get('/:id', async (req) => service.get(req.userId, parse(idParams, req.params).id));

    app.patch('/:id', async (req) =>
      service.update(req.userId, parse(idParams, req.params).id, parse(outfitUpdateSchema, req.body)),
    );

    app.delete('/:id', async (req, reply) => {
      await service.remove(req.userId, parse(idParams, req.params).id);
      return reply.status(204).send();
    });
  },

  async setup(ctx) {
    const service = new OutfitService(ctx);
    ctx.jobs.register<TryOnPayload>(TRYON_JOB, (p, job) => service.renderTryOn(p.outfitId, p.photoId, job.lastAttempt));
    ctx.jobs.register<GeneratePayload, GenerateResult>(GENERATE_JOB, async ({ userId, input }) => {
      try {
        return await service.generateIds(userId, input);
      } catch (err) {
        // Los errores "tuyos" (armario vacío, prenda borrada...) no se reintentan y se muestran tal cual.
        if (err instanceof AppError && err.status < 500) throw new PermanentJobError(err.message);
        throw err;
      }
    });
  },
};

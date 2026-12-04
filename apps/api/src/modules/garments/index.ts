import { garmentListQuerySchema, garmentUpdateSchema, parseLang, type Lang } from '@modanet/shared';
import { z } from 'zod';
import { parse } from '../../lib/errors';
import { readImageUploads } from '../../lib/uploads';
import type { AppModule } from '../types';
import { ANALYZE_JOB, CUTOUT_JOB, GarmentService } from './service';

const idParams = z.object({ id: z.uuid() });

/** Armario: prendas y accesorios del usuario. */
export const garmentsModule: AppModule = {
  name: 'garments',
  prefix: '/api/garments',

  async routes(app) {
    app.addHook('onRequest', app.authenticate);
    const service = new GarmentService(app.ctx);

    app.get('/', async (req) => {
      const q = parse(garmentListQuerySchema, req.query);
      const garments = await service.list(req.userId, {
        category: q.category,
        favorite: q.favorite === undefined ? undefined : q.favorite === 'true',
        q: q.q || undefined,
      });
      return { garments };
    });

    // Subida de una o varias fotos: cada foto crea una prenda que la IA cataloga después.
    app.post('/', async (req, reply) => {
      const { files } = await readImageUploads(req, app.ctx.config.MAX_FILES_PER_UPLOAD);
      const result = await service.createFromUploads(req.userId, files, parseLang(req.headers['accept-language']));
      return reply.status(201).send(result);
    });

    app.get('/:id', async (req) => {
      const { id } = parse(idParams, req.params);
      return service.toDTO(await service.getRow(req.userId, id));
    });

    app.patch('/:id', async (req) => {
      const { id } = parse(idParams, req.params);
      return service.update(req.userId, id, parse(garmentUpdateSchema, req.body));
    });

    app.delete('/:id', async (req, reply) => {
      const { id } = parse(idParams, req.params);
      await service.remove(req.userId, id);
      return reply.status(204).send();
    });

    app.post('/:id/analyze', async (req) => {
      const { id } = parse(idParams, req.params);
      return service.requestAnalysis(req.userId, id, parseLang(req.headers['accept-language']));
    });
  },

  async setup(ctx) {
    const service = new GarmentService(ctx);
    ctx.jobs.register<{ garmentId: string; mode: 'initial' | 'reanalyze'; lang?: Lang }>(ANALYZE_JOB, (p, job) =>
      service.analyze(p.garmentId, p.mode, job.lastAttempt, p.lang),
    );
    ctx.jobs.register<{ garmentId: string }>(CUTOUT_JOB, (p, job) => service.cutout(p.garmentId, job.lastAttempt));
    await service.resumePending();
  },
};

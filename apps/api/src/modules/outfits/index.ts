import { outfitGenerateSchema, outfitListQuerySchema, outfitUpdateSchema } from '@modanet/shared';
import { z } from 'zod';
import { parse } from '../../lib/errors';
import type { AppModule } from '../types';
import { OutfitService } from './service';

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

    app.get('/', async (req) => {
      const q = parse(outfitListQuerySchema, req.query);
      return {
        outfits: await service.list(req.userId, {
          saved: q.saved === undefined ? undefined : q.saved === 'true',
          limit: q.limit,
        }),
      };
    });

    app.get('/:id', async (req) => service.get(req.userId, parse(idParams, req.params).id));

    app.patch('/:id', async (req) =>
      service.update(req.userId, parse(idParams, req.params).id, parse(outfitUpdateSchema, req.body)),
    );

    app.delete('/:id', async (req, reply) => {
      await service.remove(req.userId, parse(idParams, req.params).id);
      return reply.status(204).send();
    });
  },
};

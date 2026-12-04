import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyServerOptions } from 'fastify';
import type { AppContext } from './context';
import { errorHandler } from './lib/errors';
import { modules } from './modules';
import { mediaRoutes } from './modules/media';
import { registerAuth } from './plugins/auth';

export async function buildApp(ctx: AppContext, opts: { logger?: FastifyServerOptions['logger'] } = {}) {
  const { config } = ctx;
  const app = Fastify({
    logger: opts.logger ?? false,
    trustProxy: true,
    bodyLimit: 1024 * 1024,
  });

  app.decorate('ctx', ctx);
  ctx.jobs.logger = app.log;
  registerAuth(app);
  app.setErrorHandler(errorHandler);

  await app.register(cors, {
    // La app nativa (Capacitor) llega desde https://localhost o capacitor://localhost.
    origin: config.corsOrigins.length ? config.corsOrigins : true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    maxAge: 86400,
  });
  await app.register(rateLimit, { global: false });
  await app.register(multipart, {
    limits: {
      fileSize: config.MAX_UPLOAD_MB * 1024 * 1024,
      files: config.MAX_FILES_PER_UPLOAD + 1,
      fields: 20,
    },
  });

  for (const mod of modules) {
    await app.register(mod.routes, { prefix: mod.prefix });
  }
  await app.register(mediaRoutes);

  // La web compilada se sirve desde la propia API: un único servidor para todo.
  if (config.webDistDir) {
    await app.register(fastifyStatic, {
      root: config.webDistDir,
      wildcard: false,
      setHeaders(reply, filePath) {
        // Los archivos de /assets llevan hash en el nombre: se pueden cachear para siempre.
        reply.header('Cache-Control', /[\\/]assets[\\/]/.test(filePath) ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    });
  }

  app.setNotFoundHandler((req, reply) => {
    const isApi = req.url.startsWith('/api/') || req.url.startsWith('/media/');
    if (!isApi && req.method === 'GET' && config.webDistDir) {
      return reply.header('Cache-Control', 'no-cache').sendFile('index.html');
    }
    return reply.status(404).send({ error: { code: 'not_found', message: 'Ruta no encontrada' } });
  });

  for (const mod of modules) {
    await mod.setup?.(ctx);
  }
  // Con todos los trabajos registrados, arranca la cola (retoma lo pendiente de antes de un reinicio).
  await ctx.jobs.start();

  return app;
}

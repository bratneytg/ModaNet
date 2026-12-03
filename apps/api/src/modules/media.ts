import type { FastifyInstance } from 'fastify';
import { LocalStorage } from '../services/storage';

/**
 * Sirve las fotos guardadas en disco mediante URLs firmadas y temporales
 * (/media/<clave>?e=<caducidad>&s=<firma>). Con S3 no hace falta: S3 firma sus propias URLs.
 */
export async function mediaRoutes(app: FastifyInstance) {
  const storage = app.ctx.storage;
  if (!(storage instanceof LocalStorage)) return;

  app.get('/media/*', async (req, reply) => {
    const key = (req.params as { '*': string })['*'];
    const { e, s } = req.query as { e?: string; s?: string };
    if (!e || !s || !storage.verify(key, Number(e), s)) {
      return reply.status(403).send({ error: { code: 'forbidden', message: 'Enlace no válido o caducado' } });
    }
    const obj = await storage.get(key).catch(() => null);
    if (!obj) return reply.status(404).send({ error: { code: 'not_found', message: 'Imagen no encontrada' } });
    const maxAge = Math.max(0, Number(e) - Math.floor(Date.now() / 1000));
    return reply
      .header('Content-Type', obj.contentType)
      .header('Cache-Control', `private, max-age=${maxAge}, immutable`)
      .header('Cross-Origin-Resource-Policy', 'cross-origin')
      .send(obj.body);
  });
}

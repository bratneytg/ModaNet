import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError, type z } from 'zod';

/** Error de negocio con código HTTP y un código estable que la app puede traducir. */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what = 'Recurso') => new AppError(404, 'not_found', `${what} no encontrado`);
export const unauthorized = (message = 'Sesión no válida o caducada') => new AppError(401, 'unauthorized', message);

/** Valida datos de entrada con un esquema zod y lanza 400 si no cumplen. */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data);
  if (!result.success) throw result.error;
  return result.data;
}

export function errorHandler(error: FastifyError | Error, request: FastifyRequest, reply: FastifyReply) {
  if (error instanceof AppError) {
    return reply.status(error.status).send({ error: { code: error.code, message: error.message, details: error.details } });
  }
  if (error instanceof ZodError) {
    const first = error.issues[0];
    return reply.status(400).send({
      error: {
        code: 'validation_error',
        message: first ? `${first.path.join('.') || 'datos'}: ${first.message}` : 'Datos no válidos',
        details: error.issues.map((i) => ({ path: i.path, message: i.message })),
      },
    });
  }
  const fe = error as FastifyError;
  if (fe.code === 'FST_REQ_FILE_TOO_LARGE') {
    return reply.status(413).send({ error: { code: 'file_too_large', message: 'La imagen es demasiado grande' } });
  }
  if (fe.code === 'FST_FILES_LIMIT') {
    return reply.status(413).send({ error: { code: 'too_many_files', message: 'Demasiadas imágenes en una sola subida' } });
  }
  if (fe.statusCode && fe.statusCode < 500) {
    return reply
      .status(fe.statusCode)
      .send({ error: { code: fe.code?.toLowerCase() ?? 'bad_request', message: fe.message } });
  }
  request.log.error({ err: error }, 'Error no controlado');
  return reply.status(500).send({ error: { code: 'internal_error', message: 'Error interno del servidor' } });
}

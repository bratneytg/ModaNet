import type { FastifyRequest } from 'fastify';
import { AppError } from './errors';

export interface UploadedFile {
  filename: string;
  mimetype: string;
  data: Buffer;
}

/** Lee todas las imágenes de una petición multipart (campo "files" o cualquier otro). */
export async function readImageUploads(request: FastifyRequest, maxFiles: number) {
  if (!request.isMultipart()) {
    throw new AppError(415, 'multipart_required', 'Envía las imágenes como multipart/form-data');
  }
  const files: UploadedFile[] = [];
  const fields: Record<string, string> = {};
  for await (const part of request.parts()) {
    if (part.type === 'file') {
      if (files.length >= maxFiles) {
        throw new AppError(413, 'too_many_files', `Puedes subir como máximo ${maxFiles} imágenes a la vez`);
      }
      if (!part.mimetype.startsWith('image/')) {
        await part.toBuffer(); // consumir el flujo
        throw new AppError(415, 'unsupported_image', `"${part.filename}" no es una imagen`);
      }
      files.push({ filename: part.filename, mimetype: part.mimetype, data: await part.toBuffer() });
    } else if (typeof part.value === 'string') {
      fields[part.fieldname] = part.value;
    }
  }
  if (!files.length) throw new AppError(400, 'no_files', 'No se ha recibido ninguna imagen');
  return { files, fields };
}

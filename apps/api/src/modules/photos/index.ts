import { randomUUID } from 'node:crypto';
import { photoUpdateSchema } from '@modanet/shared';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { personalPhotos, type PhotoRow } from '../../db/schema';
import { AppError, notFound, parse } from '../../lib/errors';
import { processUpload } from '../../lib/images';
import { readImageUploads } from '../../lib/uploads';
import { storageKeys } from '../../services/storage';
import { AdvisorService } from '../advisor/service';
import { toPhotoDTO } from '../mappers';
import type { AppModule } from '../types';

const idParams = z.object({ id: z.uuid() });
const MAX_PHOTOS = 10;

/** Fotos personales: la principal se usa para adaptar los outfits a la persona. */
export const photosModule: AppModule = {
  name: 'photos',
  prefix: '/api/photos',
  async routes(app) {
    app.addHook('onRequest', app.authenticate);
    const { db, storage } = app.ctx;
    const toDTO = (p: PhotoRow) => toPhotoDTO(storage, p);
    const advisor = new AdvisorService(app.ctx);
    /** Las fotos cambian → se vuelve a analizar cómo eres (una sola vez, no en cada outfit). */
    const refreshModel = (userId: string) => advisor.queueAppearance(userId).catch((e) => console.error('[photos]', e));

    const listRows = (userId: string) =>
      db
        .select()
        .from(personalPhotos)
        .where(eq(personalPhotos.userId, userId))
        .orderBy(desc(personalPhotos.isPrimary), desc(personalPhotos.createdAt));

    const getRow = async (userId: string, id: string) => {
      const [row] = await db
        .select()
        .from(personalPhotos)
        .where(and(eq(personalPhotos.id, id), eq(personalPhotos.userId, userId)));
      if (!row) throw notFound('Foto');
      return row;
    };

    app.get('/', async (req) => ({ photos: await Promise.all((await listRows(req.userId)).map(toDTO)) }));

    app.post('/', async (req, reply) => {
      const existing = await listRows(req.userId);
      const { files } = await readImageUploads(req, MAX_PHOTOS);
      if (existing.length + files.length > MAX_PHOTOS) {
        throw new AppError(400, 'too_many_photos', `Puedes tener como máximo ${MAX_PHOTOS} fotos personales`);
      }
      const created: PhotoRow[] = [];
      for (const file of files) {
        const img = await processUpload(file.data);
        const id = randomUUID();
        const keys = storageKeys.photo(req.userId, id);
        await storage.put(keys.main, img.main, 'image/webp');
        await storage.put(keys.thumb, img.thumb, 'image/webp');
        const isPrimary = existing.length === 0 && created.length === 0;
        const [row] = await db
          .insert(personalPhotos)
          .values({ id, userId: req.userId, imageKey: keys.main, thumbKey: keys.thumb, isPrimary })
          .returning();
        created.push(row!);
      }
      await refreshModel(req.userId);
      return reply.status(201).send({ photos: await Promise.all(created.map(toDTO)) });
    });

    app.patch('/:id', async (req) => {
      const { id } = parse(idParams, req.params);
      const input = parse(photoUpdateSchema, req.body);
      await getRow(req.userId, id);
      const row = await db.transaction(async (tx) => {
        if (input.isPrimary) {
          await tx.update(personalPhotos).set({ isPrimary: false }).where(eq(personalPhotos.userId, req.userId));
        }
        const [updated] = await tx
          .update(personalPhotos)
          .set({
            ...(input.isPrimary ? { isPrimary: true } : {}),
            ...(input.caption !== undefined ? { caption: input.caption } : {}),
          })
          .where(eq(personalPhotos.id, id))
          .returning();
        return updated!;
      });
      if (input.isPrimary) await refreshModel(req.userId);
      return toDTO(row);
    });

    app.delete('/:id', async (req, reply) => {
      const { id } = parse(idParams, req.params);
      const row = await getRow(req.userId, id);
      await db.delete(personalPhotos).where(eq(personalPhotos.id, id));
      await Promise.all([storage.delete(row.imageKey), storage.delete(row.thumbKey)]);
      if (row.isPrimary) {
        const [next] = await listRows(req.userId);
        if (next) await db.update(personalPhotos).set({ isPrimary: true }).where(eq(personalPhotos.id, next.id));
      }
      await refreshModel(req.userId);
      return reply.status(204).send();
    });
  },
};

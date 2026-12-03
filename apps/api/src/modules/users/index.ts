import { changePasswordSchema, profileUpdateSchema } from '@modanet/shared';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { users } from '../../db/schema';
import { verifyPassword } from '../../lib/crypto';
import { AppError, notFound, parse } from '../../lib/errors';
import { storageKeys } from '../../services/storage';
import { AuthService } from '../auth/service';
import { toUserDTO } from '../mappers';
import type { AppModule } from '../types';

/** Cuenta del usuario conectado: perfil, contraseña y borrado de cuenta. */
export const usersModule: AppModule = {
  name: 'users',
  prefix: '/api/me',
  async routes(app) {
    app.addHook('onRequest', app.authenticate);
    const { db, storage } = app.ctx;

    const load = async (id: string) => {
      const [user] = await db.select().from(users).where(eq(users.id, id));
      if (!user) throw notFound('Usuario');
      return user;
    };

    app.get('/', async (req) => toUserDTO(await load(req.userId)));

    app.patch('/', async (req) => {
      const input = parse(profileUpdateSchema, req.body);
      const current = await load(req.userId);
      const [user] = await db
        .update(users)
        .set({
          ...(input.name ? { name: input.name } : {}),
          ...(input.profile ? { profile: { ...current.profile, ...input.profile } } : {}),
        })
        .where(eq(users.id, req.userId))
        .returning();
      return toUserDTO(user!);
    });

    app.post('/password', async (req, reply) => {
      const input = parse(changePasswordSchema, req.body);
      await new AuthService(app.ctx).changePassword(req.userId, req.sessionId, input.currentPassword, input.newPassword);
      return reply.status(204).send();
    });

    // Borrado completo de la cuenta y de todas sus fotos (derecho de supresión, RGPD).
    app.delete('/', async (req, reply) => {
      const { password } = parse(z.object({ password: z.string().min(1) }), req.body);
      const user = await load(req.userId);
      if (!(await verifyPassword(password, user.passwordHash))) {
        throw new AppError(400, 'invalid_password', 'La contraseña no es correcta');
      }
      await storage.deletePrefix(storageKeys.userPrefix(user.id));
      await db.delete(users).where(eq(users.id, user.id));
      return reply.status(204).send();
    });
  },
};

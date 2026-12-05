import type { AuthResponse, LoginInput, RegisterInput } from '@modanet/shared';
import { and, eq, gt, ne } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { sessions, users, type UserRow } from '../../db/schema';
import { hashPassword, randomToken, sha256, verifyPassword } from '../../lib/crypto';
import { Lockout } from '../../lib/lockout';

/** 5 fallos seguidos con el mismo email → 15 min bloqueado. */
export const loginLockout = new Lockout(5, 15 * 60_000);
import { AppError, unauthorized } from '../../lib/errors';
import { issueAccessToken } from '../../plugins/auth';
import { toUserDTO } from '../mappers';

/**
 * Sesiones: token de acceso corto (JWT, 15 min) + token de refresco largo (aleatorio,
 * guardado sólo como hash). Cada refresco rota el token, así uno robado deja de servir.
 */
export class AuthService {
  constructor(private readonly ctx: AppContext) {}

  private refreshExpiry() {
    return new Date(Date.now() + this.ctx.config.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
  }

  private async respond(user: UserRow, sessionId: string, refreshToken: string): Promise<AuthResponse> {
    const access = await issueAccessToken(this.ctx.config, user.id, sessionId);
    return {
      user: toUserDTO(user),
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt,
      refreshToken,
    };
  }

  private async startSession(user: UserRow, userAgent?: string) {
    const refreshToken = randomToken();
    const [session] = await this.ctx.db
      .insert(sessions)
      .values({
        userId: user.id,
        tokenHash: sha256(refreshToken),
        userAgent: userAgent?.slice(0, 200),
        expiresAt: this.refreshExpiry(),
      })
      .returning({ id: sessions.id });
    return this.respond(user, session!.id, refreshToken);
  }

  async register(input: RegisterInput, userAgent?: string) {
    if (!this.ctx.settings.registrationOpen) {
      throw new AppError(403, 'registration_closed', 'El registro de nuevas cuentas está cerrado');
    }
    const existing = await this.ctx.db.select({ id: users.id }).from(users).where(eq(users.email, input.email));
    if (existing.length) throw new AppError(409, 'email_taken', 'Ya existe una cuenta con ese email');
    const [user] = await this.ctx.db
      .insert(users)
      .values({ email: input.email, name: input.name, passwordHash: await hashPassword(input.password) })
      .returning();
    return this.startSession(user!, userAgent);
  }

  async login(input: LoginInput, userAgent?: string) {
    const lockKey = input.email.trim().toLowerCase();
    if (loginLockout.remaining(lockKey) > 0) {
      throw new AppError(429, 'account_locked', 'Demasiados intentos fallidos. Inténtalo de nuevo en unos minutos.');
    }
    const [user] = await this.ctx.db.select().from(users).where(eq(users.email, input.email));
    // Se verifica igualmente un hash ficticio para no revelar si el email existe por el tiempo de respuesta.
    const ok = await verifyPassword(input.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) {
      loginLockout.fail(lockKey);
      throw new AppError(401, 'invalid_credentials', 'Email o contraseña incorrectos');
    }
    loginLockout.success(lockKey);
    return this.startSession(user, userAgent);
  }

  async refresh(refreshToken: string) {
    const [row] = await this.ctx.db
      .select({ session: sessions, user: users })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.tokenHash, sha256(refreshToken)), gt(sessions.expiresAt, new Date())));
    if (!row) throw unauthorized('La sesión ha caducado, vuelve a iniciar sesión');
    const next = randomToken();
    await this.ctx.db
      .update(sessions)
      .set({ tokenHash: sha256(next), expiresAt: this.refreshExpiry(), lastUsedAt: new Date() })
      .where(eq(sessions.id, row.session.id));
    return this.respond(row.user, row.session.id, next);
  }

  async logout(refreshToken: string) {
    await this.ctx.db.delete(sessions).where(eq(sessions.tokenHash, sha256(refreshToken)));
  }

  async changePassword(userId: string, sessionId: string, current: string, next: string) {
    const [user] = await this.ctx.db.select().from(users).where(eq(users.id, userId));
    if (!user || !(await verifyPassword(current, user.passwordHash))) {
      throw new AppError(400, 'invalid_password', 'La contraseña actual no es correcta');
    }
    await this.ctx.db.update(users).set({ passwordHash: await hashPassword(next) }).where(eq(users.id, userId));
    // Cierra el resto de sesiones abiertas (otros móviles / navegadores).
    await this.ctx.db.delete(sessions).where(and(eq(sessions.userId, userId), ne(sessions.id, sessionId)));
  }
}

const DUMMY_HASH =
  'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';

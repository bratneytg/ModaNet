import type { FastifyInstance, FastifyRequest } from 'fastify';
import { SignJWT, jwtVerify } from 'jose';
import type { AppConfig } from '../config/env';
import type { AppContext } from '../context';
import { unauthorized } from '../lib/errors';

declare module 'fastify' {
  interface FastifyInstance {
    ctx: AppContext;
    /** Hook que exige un token de acceso válido y rellena request.userId / request.sessionId. */
    authenticate: (request: FastifyRequest) => Promise<void>;
  }
  interface FastifyRequest {
    userId: string;
    sessionId: string;
  }
}

const ISSUER = 'modanet';
const key = (config: AppConfig) => new TextEncoder().encode(config.JWT_SECRET);

export async function issueAccessToken(config: AppConfig, userId: string, sessionId: string) {
  const expiresAt = Date.now() + config.ACCESS_TOKEN_TTL_MIN * 60_000;
  const token = await new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setIssuedAt()
    .setExpirationTime(Math.floor(expiresAt / 1000))
    .sign(key(config));
  return { token, expiresAt };
}

export async function verifyAccessToken(config: AppConfig, token: string) {
  try {
    const { payload } = await jwtVerify(token, key(config), { issuer: ISSUER, algorithms: ['HS256'] });
    if (!payload.sub || typeof payload.sid !== 'string') throw new Error('token incompleto');
    return { userId: payload.sub, sessionId: payload.sid };
  } catch {
    throw unauthorized();
  }
}

export function registerAuth(app: FastifyInstance) {
  app.decorateRequest('userId', '');
  app.decorateRequest('sessionId', '');
  app.decorate('authenticate', async (request: FastifyRequest) => {
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw unauthorized('Necesitas iniciar sesión');
    const { userId, sessionId } = await verifyAccessToken(app.ctx.config, header.slice(7));
    request.userId = userId;
    request.sessionId = sessionId;
  });
}

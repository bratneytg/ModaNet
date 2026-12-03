import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AppConfig } from '../config/env';
import { hmac, safeEqual, sha256 } from '../lib/crypto';
import { unauthorized } from '../lib/errors';

/**
 * Acceso al panel con una sola contraseña (PANEL_PASSWORD).
 * La sesión es una cookie firmada que caduca a las 12 h; si cambias la contraseña,
 * todas las sesiones abiertas dejan de valer.
 */
export const PANEL_COOKIE = 'mn_panel';
const SESSION_HOURS = 12;

const signature = (config: AppConfig, exp: number) =>
  hmac(config.JWT_SECRET, `panel:${exp}:${sha256(config.PANEL_PASSWORD ?? '')}`);

export function checkPassword(config: AppConfig, password: string) {
  return !!config.PANEL_PASSWORD && safeEqual(sha256(password), sha256(config.PANEL_PASSWORD));
}

export function sessionCookie(config: AppConfig) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_HOURS * 3600;
  return `${PANEL_COOKIE}=${exp}.${signature(config, exp)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}`;
}

export const clearCookie = () => `${PANEL_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`;

function readCookie(request: FastifyRequest): string | null {
  const header = request.headers.cookie ?? '';
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === PANEL_COOKIE) return rest.join('=');
  }
  return null;
}

export function isLoggedIn(config: AppConfig, request: FastifyRequest): boolean {
  const value = readCookie(request);
  if (!value) return false;
  const [expRaw, sig] = value.split('.');
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Date.now() / 1000 || !sig) return false;
  return safeEqual(signature(config, exp), sig);
}

export function requirePanelSession(config: AppConfig) {
  return async (request: FastifyRequest, _reply: FastifyReply) => {
    if (!isLoggedIn(config, request)) throw unauthorized('Inicia sesión en el panel');
  };
}

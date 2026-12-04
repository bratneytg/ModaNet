import type { ApiErrorBody, AuthResponse } from '@modanet/shared';
import { getLang, hasKey, translate } from '../i18n';
import { validationMessage } from '../i18n/validation';
import { DEFAULT_NATIVE_SERVER } from './defaults';
import { isNative, kv } from './platform';

/**
 * Cliente HTTP de la API. Se encarga de:
 *  - la URL del servidor (misma web, variable de compilación o la que el usuario escribe en la app),
 *  - adjuntar el token y renovarlo solo cuando caduca,
 *  - convertir los errores en ApiError con un mensaje listo para mostrar.
 */

const SESSION_KEY = 'modanet.session';
const SERVER_KEY = 'modanet.server';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

interface Session {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAt: number;
}

let session: Session | null = null;
let serverUrl = '';
let refreshing: Promise<Session | null> | null = null;
const sessionListeners = new Set<(loggedIn: boolean) => void>();

const normalizeServer = (url: string) => url.trim().replace(/\/+$/, '');

export async function initApi() {
  const storedServer = await kv.get(SERVER_KEY);
  serverUrl = normalizeServer(storedServer || import.meta.env.VITE_API_URL || (isNative ? DEFAULT_NATIVE_SERVER : ''));
  const raw = await kv.get(SESSION_KEY);
  session = raw ? (JSON.parse(raw) as Session) : null;
  return { hasSession: !!session };
}

export const getServerUrl = () => serverUrl;
/** En la app Android hace falta saber a qué servidor conectarse; en la web es el mismo origen. */
export const needsServerUrl = () => isNative && !serverUrl;

export async function setServerUrl(url: string) {
  serverUrl = normalizeServer(url);
  if (serverUrl) await kv.set(SERVER_KEY, serverUrl);
  else await kv.remove(SERVER_KEY);
}

export function onSessionChange(fn: (loggedIn: boolean) => void) {
  sessionListeners.add(fn);
  return () => {
    sessionListeners.delete(fn);
  };
}

export async function saveSession(auth: AuthResponse | null) {
  session = auth
    ? { accessToken: auth.accessToken, refreshToken: auth.refreshToken, accessTokenExpiresAt: auth.accessTokenExpiresAt }
    : null;
  if (session) await kv.set(SESSION_KEY, JSON.stringify(session));
  else await kv.remove(SESSION_KEY);
  sessionListeners.forEach((fn) => fn(!!session));
}

export const getRefreshToken = () => session?.refreshToken ?? null;

/** URL absoluta para una imagen devuelta por la API (las de disco local llegan como /media/...). */
export const mediaUrl = (url: string) => (/^https?:\/\//.test(url) ? url : `${serverUrl}${url}`);

async function refreshSession(): Promise<Session | null> {
  if (!session) return null;
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${serverUrl}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: session!.refreshToken }),
      });
      if (res.status === 401) {
        await saveSession(null);
        return null;
      }
      if (!res.ok) return session; // fallo temporal: se reintentará
      const auth = (await res.json()) as AuthResponse;
      await saveSession(auth);
      return session;
    } catch {
      return session;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  form?: FormData;
  auth?: boolean;
  signal?: AbortSignal;
}

export async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, form, auth = true, signal } = opts;

  if (auth && session && session.accessTokenExpiresAt - Date.now() < 30_000) await refreshSession();

  const send = () => {
    // El servidor escribe las fichas de las prendas y los outfits en el idioma de la app.
    const headers: Record<string, string> = { 'Accept-Language': getLang() };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (auth && session) headers.Authorization = `Bearer ${session.accessToken}`;
    return fetch(`${serverUrl}${path}`, {
      method,
      headers,
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
      signal,
    });
  };

  let res: Response;
  try {
    res = await send();
    if (res.status === 401 && auth && session) {
      const renewed = await refreshSession();
      if (renewed) res = await send();
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError(
      0,
      'network_error',
      serverUrl ? translate('err.network_at', { server: serverUrl }) : translate('err.network'),
    );
  }

  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) {
    const err = (data as ApiErrorBody | null)?.error;
    if (res.status === 401 && auth) await saveSession(null);
    throw new ApiError(res.status, err?.code ?? 'http_error', serverMessage(res.status, err), err?.details);
  }
  return data as T;
}

/** El mensaje del servidor llega en español: se cambia por el texto del idioma elegido cuando lo conocemos. */
function serverMessage(status: number, err?: ApiErrorBody['error']): string {
  const code = err?.code ?? '';
  if (code === 'validation_error') {
    const first = Array.isArray(err?.details) ? (err.details[0] as { message?: string } | undefined) : undefined;
    return validationMessage(first?.message);
  }
  const key = `err.${code}`;
  if (hasKey(key)) return translate(key as Parameters<typeof translate>[0]);
  if (status >= 500) return translate('err.internal_error');
  return translate('err.generic');
}

export const errorMessage = (err: unknown) =>
  err instanceof ApiError ? err.message : err instanceof Error ? err.message : translate('err.generic');

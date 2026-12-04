import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { packageRoot } from '../lib/paths';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  /** Carpeta para datos locales: base de datos embebida y fotos (si STORAGE_DRIVER=local). */
  DATA_DIR: z.string().default('./data'),
  /** postgres://usuario:clave@host:5432/db — si se omite se usa PGlite (Postgres embebido) en DATA_DIR/db. */
  DATABASE_URL: z.string().optional(),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET debe tener al menos 32 caracteres').optional(),
  ACCESS_TOKEN_TTL_MIN: z.coerce.number().int().positive().default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(60),
  /** Orígenes permitidos separados por comas. Vacío = cualquiera (la API usa tokens Bearer, no cookies). */
  CORS_ORIGINS: z.string().default(''),
  REGISTRATION_OPEN: bool.default(true),

  MAX_UPLOAD_MB: z.coerce.number().positive().default(15),
  MAX_FILES_PER_UPLOAD: z.coerce.number().int().positive().default(20),

  /** Quitar el fondo de las fotos de las prendas (modelo local, se descarga la primera vez). */
  CUTOUT_ENABLED: bool.default(true),
  /** Dónde descargar el modelo de recorte si se quiere alojar en otro sitio. */
  CUTOUT_MODEL_URL: z.string().optional(),

  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().default('auto'),
  S3_ENDPOINT: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_FORCE_PATH_STYLE: bool.default(false),

  /**
   * auto = Claude si hay ANTHROPIC_API_KEY, si no el generador por reglas.
   * openai = cualquier API compatible con OpenAI (OpenAI, Gemini, OpenRouter, Ollama…).
   * Todo esto se puede cambiar después desde el panel de control sin reiniciar.
   */
  AI_PROVIDER: z.enum(['auto', 'anthropic', 'openai', 'rules']).default('auto'),
  ANTHROPIC_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_BASE_URL: z.string().default('https://api.openai.com/v1'),
  AI_MODEL_VISION: z.string().default('claude-haiku-5-5'),
  AI_MODEL_STYLIST: z.string().default('claude-haiku-5-5'),

  /**
   * Probador virtual (vestir a la persona con el outfit): necesita un modelo de imágenes externo.
   * none = desactivado. También se configura desde el panel de control.
   */
  TRYON_PROVIDER: z.enum(['none', 'gemini', 'openai']).default('none'),
  TRYON_API_KEY: z.string().optional(),
  TRYON_MODEL: z.string().optional(),

  /** Panel de control: puerto propio y contraseña. Sin contraseña el panel no arranca. */
  PANEL_PORT: z.coerce.number().int().positive().default(3001),
  PANEL_PASSWORD: z.string().optional(),

  /** Versión desplegada (lo rellena el script de actualización al construir la imagen). */
  GIT_SHA: z.string().optional(),
  BUILD_TIME: z.string().optional(),

  /** Carpeta con la web compilada para servirla desde la API. Por defecto apps/web/dist. */
  WEB_DIST_DIR: z.string().optional(),
});

export type RawEnv = z.infer<typeof envSchema>;

export interface AppConfig extends Omit<RawEnv, 'JWT_SECRET' | 'CORS_ORIGINS'> {
  JWT_SECRET: string;
  corsOrigins: string[];
  dataDir: string;
  webDistDir: string | null;
  version: string;
}

function loadDotEnv() {
  const candidates = [path.resolve('.env'), path.join(packageRoot(), '.env'), path.join(packageRoot(), '../../.env')];
  for (const file of candidates) {
    if (existsSync(file)) {
      process.loadEnvFile(file);
      return;
    }
  }
}

/** En desarrollo genera y guarda un secreto para que las sesiones sobrevivan reinicios. */
function devSecret(dataDir: string): string {
  const file = path.join(dataDir, '.dev-jwt-secret');
  if (existsSync(file)) return readFileSync(file, 'utf8').trim();
  mkdirSync(dataDir, { recursive: true });
  const secret = randomBytes(48).toString('base64url');
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

export function loadConfig(overrides: Record<string, string | undefined> = {}): AppConfig {
  if (!overrides.__skipDotEnv) loadDotEnv();
  const source = { ...process.env, ...overrides };
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Configuración no válida:\n${issues}`);
  }
  const env = parsed.data;
  const dataDir = path.resolve(env.DATA_DIR);

  let jwtSecret = env.JWT_SECRET;
  if (!jwtSecret) {
    if (env.NODE_ENV === 'production') {
      throw new Error('JWT_SECRET es obligatorio en producción (genera uno con: openssl rand -base64 48)');
    }
    jwtSecret = env.NODE_ENV === 'test' ? 'test-secret-test-secret-test-secret-123' : devSecret(dataDir);
  }

  if (env.STORAGE_DRIVER === 's3' && !env.S3_BUCKET) {
    throw new Error('STORAGE_DRIVER=s3 requiere S3_BUCKET');
  }

  const defaultWeb = path.resolve(packageRoot(), '../web/dist');
  const webDistDir = env.WEB_DIST_DIR ? path.resolve(env.WEB_DIST_DIR) : defaultWeb;

  const { JWT_SECRET: _omit, CORS_ORIGINS, ...rest } = env;
  return {
    ...rest,
    JWT_SECRET: jwtSecret,
    corsOrigins: CORS_ORIGINS.split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    dataDir,
    webDistDir: existsSync(path.join(webDistDir, 'index.html')) ? webDistDir : null,
    version: readVersion(),
  };
}

function readVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(path.join(packageRoot(), 'package.json'), 'utf8')) as { version?: string };
    return pkg.version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

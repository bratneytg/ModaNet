import { eq } from 'drizzle-orm';
import type { AppConfig } from '../config/env';
import type { Database } from '../db/client';
import { settings } from '../db/schema';
import { decryptSecret, encryptSecret } from '../lib/crypto';

export const AI_PROVIDERS = ['anthropic', 'openai', 'rules'] as const;
export type AiProviderName = (typeof AI_PROVIDERS)[number];

export interface AiSettings {
  provider: AiProviderName;
  anthropicApiKey: string | null;
  openaiApiKey: string | null;
  openaiBaseUrl: string;
  visionModel: string;
  stylistModel: string;
}

/** Cambios de IA desde el panel. En las claves: undefined = no tocar, '' o null = borrar. */
export type AiSettingsPatch = Partial<Omit<AiSettings, 'anthropicApiKey' | 'openaiApiKey'>> & {
  anthropicApiKey?: string | null;
  openaiApiKey?: string | null;
};

interface StoredAi extends Partial<Omit<AiSettings, 'anthropicApiKey' | 'openaiApiKey'>> {
  anthropicApiKey?: string | null; // cifrada
  openaiApiKey?: string | null; // cifrada
}

const mask = (key: string | null) => (key ? `••••${key.slice(-4)}` : null);

/**
 * Ajustes de la app. Parten del .env y se pueden sobrescribir desde el panel de control;
 * lo del panel se guarda en la tabla `settings` (claves de API cifradas) y se aplica al momento.
 */
export class SettingsService {
  private storedAi: StoredAi = {};
  private storedRegistration: boolean | undefined;

  constructor(
    private readonly db: Database,
    private readonly config: AppConfig,
  ) {}

  async load() {
    const rows = await this.db.select().from(settings);
    for (const row of rows) {
      if (row.key === 'ai') this.storedAi = row.value as StoredAi;
      if (row.key === 'registration') this.storedRegistration = (row.value as { open?: boolean }).open;
    }
  }

  /** Lo que dice el .env, antes de aplicar cambios del panel. */
  private fromEnv(): AiSettings {
    const c = this.config;
    const provider: AiProviderName =
      c.AI_PROVIDER === 'auto'
        ? c.ANTHROPIC_API_KEY
          ? 'anthropic'
          : c.OPENAI_API_KEY
            ? 'openai'
            : 'rules'
        : c.AI_PROVIDER;
    return {
      provider,
      anthropicApiKey: c.ANTHROPIC_API_KEY || null,
      openaiApiKey: c.OPENAI_API_KEY || null,
      openaiBaseUrl: c.OPENAI_BASE_URL,
      visionModel: c.AI_MODEL_VISION,
      stylistModel: c.AI_MODEL_STYLIST,
    };
  }

  private decryptKey(stored: string | null | undefined, fallback: string | null): string | null {
    if (stored === undefined) return fallback;
    if (stored === null || stored === '') return null;
    return decryptSecret(this.config.JWT_SECRET, stored) ?? fallback;
  }

  get ai(): AiSettings {
    const env = this.fromEnv();
    const s = this.storedAi;
    return {
      provider: s.provider ?? env.provider,
      anthropicApiKey: this.decryptKey(s.anthropicApiKey, env.anthropicApiKey),
      openaiApiKey: this.decryptKey(s.openaiApiKey, env.openaiApiKey),
      openaiBaseUrl: s.openaiBaseUrl ?? env.openaiBaseUrl,
      visionModel: s.visionModel ?? env.visionModel,
      stylistModel: s.stylistModel ?? env.stylistModel,
    };
  }

  /** Igual que `ai` pero con las claves ocultas, para enseñarlo en el panel. */
  get publicAi() {
    const ai = this.ai;
    return { ...ai, anthropicApiKey: mask(ai.anthropicApiKey), openaiApiKey: mask(ai.openaiApiKey) };
  }

  /** Aplica un borrador de cambios sin guardarlo (para "Probar conexión"). */
  preview(patch: AiSettingsPatch): AiSettings {
    const current = this.ai;
    return {
      ...current,
      ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
      anthropicApiKey: patch.anthropicApiKey === undefined ? current.anthropicApiKey : patch.anthropicApiKey || null,
      openaiApiKey: patch.openaiApiKey === undefined ? current.openaiApiKey : patch.openaiApiKey || null,
    } as AiSettings;
  }

  async saveAi(patch: AiSettingsPatch) {
    const next: StoredAi = { ...this.storedAi };
    for (const k of ['provider', 'openaiBaseUrl', 'visionModel', 'stylistModel'] as const) {
      if (patch[k] !== undefined) (next as Record<string, unknown>)[k] = patch[k];
    }
    for (const k of ['anthropicApiKey', 'openaiApiKey'] as const) {
      const v = patch[k];
      if (v === undefined) continue;
      next[k] = v ? encryptSecret(this.config.JWT_SECRET, v) : null;
    }
    await this.upsert('ai', next);
    this.storedAi = next;
  }

  get registrationOpen(): boolean {
    return this.storedRegistration ?? this.config.REGISTRATION_OPEN;
  }

  async setRegistrationOpen(open: boolean) {
    await this.upsert('registration', { open });
    this.storedRegistration = open;
  }

  private async upsert(key: string, value: unknown) {
    const [existing] = await this.db.select({ key: settings.key }).from(settings).where(eq(settings.key, key));
    if (existing) await this.db.update(settings).set({ value }).where(eq(settings.key, key));
    else await this.db.insert(settings).values({ key, value });
  }
}

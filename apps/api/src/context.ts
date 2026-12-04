import path from 'node:path';
import type { AppConfig } from './config/env';
import { createDatabase, type Database } from './db/client';
import { createAI, type AIProvider } from './services/ai';
import { createTryOn, type TryOnProvider } from './services/imaging/tryon';
import { NoCutout, SilhouetteCutout, type CutoutProvider } from './services/imaging/cutout';
import { JobQueue } from './services/jobs/queue';
import { SettingsService } from './services/settings';
import { createStorage, type StorageDriver } from './services/storage';

/**
 * Contenedor de dependencias compartidas. Cada módulo las recibe de aquí,
 * así es fácil sustituir piezas (otra IA, otro almacenamiento, otra cola) o usar dobles en tests.
 * Léelas siempre en el momento de usarlas (ctx.ai), no las guardes: el panel puede cambiar la IA en caliente.
 */
export interface AppContext {
  config: AppConfig;
  db: Database;
  dbKind: 'postgres' | 'pglite';
  storage: StorageDriver;
  ai: AIProvider;
  /** Quita el fondo de las fotos de las prendas. */
  cutout: CutoutProvider;
  /** Probador virtual (modelo de imágenes externo; puede no estar configurado). */
  tryOn: TryOnProvider;
  /** Aviso si la IA configurada no se pudo usar (p. ej. falta la clave). */
  aiWarning: string | null;
  settings: SettingsService;
  jobs: JobQueue;
  startedAt: Date;
  /** Vuelve a crear el proveedor de IA tras cambiar los ajustes. */
  reloadAi(): void;
  /** Vuelve a crear el probador virtual tras cambiar los ajustes. */
  reloadTryOn(): void;
  close(): Promise<void>;
}

export async function createContext(
  config: AppConfig,
  overrides: Partial<Pick<AppContext, 'ai' | 'storage' | 'cutout' | 'tryOn'>> & { inMemoryDb?: boolean } = {},
): Promise<AppContext> {
  const handle = await createDatabase({
    url: config.DATABASE_URL,
    dataDir: overrides.inMemoryDb ? 'memory' : config.dataDir,
  });
  const settingsService = new SettingsService(handle.db, config);
  await settingsService.load();
  const jobs = new JobQueue(handle.db, 2);
  const initial = overrides.ai ? { provider: overrides.ai, warning: null } : createAI(settingsService.ai);

  const ctx: AppContext = {
    config,
    db: handle.db,
    dbKind: handle.kind,
    storage: overrides.storage ?? createStorage(config),
    ai: initial.provider,
    cutout:
      overrides.cutout ??
      (config.CUTOUT_ENABLED
        ? new SilhouetteCutout(path.join(config.dataDir, 'models'), config.CUTOUT_MODEL_URL)
        : new NoCutout()),
    tryOn: overrides.tryOn ?? createTryOn(settingsService.tryOn),
    aiWarning: initial.warning,
    settings: settingsService,
    jobs,
    startedAt: new Date(),
    reloadAi() {
      const next = createAI(settingsService.ai);
      ctx.ai = next.provider;
      ctx.aiWarning = next.warning;
    },
    reloadTryOn() {
      ctx.tryOn = createTryOn(settingsService.tryOn);
    },
    async close() {
      await jobs.stop();
      await handle.close();
    },
  };
  return ctx;
}

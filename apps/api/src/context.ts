import type { AppConfig } from './config/env';
import { createDatabase, type Database } from './db/client';
import { createAI, type AIProvider } from './services/ai';
import { JobQueue } from './services/jobs/queue';
import { createStorage, type StorageDriver } from './services/storage';

/**
 * Contenedor de dependencias compartidas. Cada módulo las recibe de aquí,
 * así es fácil sustituir piezas (otra IA, otro almacenamiento, otra cola) o usar dobles en tests.
 */
export interface AppContext {
  config: AppConfig;
  db: Database;
  dbKind: 'postgres' | 'pglite';
  storage: StorageDriver;
  ai: AIProvider;
  jobs: JobQueue;
  close(): Promise<void>;
}

export async function createContext(
  config: AppConfig,
  overrides: Partial<Pick<AppContext, 'ai' | 'storage'>> & { inMemoryDb?: boolean } = {},
): Promise<AppContext> {
  const handle = await createDatabase({
    url: config.DATABASE_URL,
    dataDir: overrides.inMemoryDb ? 'memory' : config.dataDir,
  });
  const jobs = new JobQueue(2);
  return {
    config,
    db: handle.db,
    dbKind: handle.kind,
    storage: overrides.storage ?? createStorage(config),
    ai: overrides.ai ?? createAI(config),
    jobs,
    async close() {
      jobs.stop();
      await handle.close();
    },
  };
}

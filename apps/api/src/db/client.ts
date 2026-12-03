import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import pg from 'pg';
import { packageRoot } from '../lib/paths';
import * as schema from './schema';

/**
 * La app habla siempre con Postgres a través de Drizzle:
 *  - Con DATABASE_URL → servidor Postgres real (producción, varios usuarios).
 *  - Sin DATABASE_URL → PGlite, un Postgres embebido en un archivo local. Cero instalación.
 * Las consultas son idénticas en ambos casos.
 */
export type Database = NodePgDatabase<typeof schema>;

export interface DbHandle {
  db: Database;
  kind: 'postgres' | 'pglite';
  close(): Promise<void>;
}

export const migrationsFolder = () => path.join(packageRoot(), 'drizzle');

export async function createDatabase(opts: { url?: string; dataDir: string | 'memory' }): Promise<DbHandle> {
  if (opts.url) {
    const pool = new pg.Pool({ connectionString: opts.url, max: 10 });
    const db = drizzlePg({ client: pool, schema });
    await migratePg(db, { migrationsFolder: migrationsFolder() });
    return { db, kind: 'postgres', close: () => pool.end() };
  }

  let dir: string | undefined;
  if (opts.dataDir !== 'memory') {
    dir = path.join(opts.dataDir, 'db');
    mkdirSync(dir, { recursive: true });
  }
  const client = await PGlite.create(dir);
  const pgliteDb = drizzlePglite({ client, schema });
  await migratePglite(pgliteDb, { migrationsFolder: migrationsFolder() });
  // Misma API de consultas; el cast sólo unifica los tipos de ambos drivers.
  return { db: pgliteDb as unknown as Database, kind: 'pglite', close: () => client.close() };
}

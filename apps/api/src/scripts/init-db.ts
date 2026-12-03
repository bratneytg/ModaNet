import { createDatabase } from '../db/client';

/**
 * Crea la base de datos embebida (PGlite) y aplica las migraciones, y termina.
 * Se usa al construir la imagen Docker: crear la base de datos desde cero necesita
 * ~700 MB de RAM, pero abrir una ya creada sólo ~300 MB, así cabe en servidores pequeños
 * (p. ej. el plan gratuito de Render, 512 MB). Con DATABASE_URL (Postgres real) no hace nada.
 */
async function main() {
  if (process.env.DATABASE_URL) return;
  const dataDir = process.env.DATA_DIR ?? './data';
  const handle = await createDatabase({ dataDir });
  await handle.close();
  console.log(`Base de datos lista en ${dataDir}/db`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

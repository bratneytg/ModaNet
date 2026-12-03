import { defineConfig } from 'drizzle-kit';

// `npm run db:generate` compara src/db/schema.ts con las migraciones existentes
// y genera el SQL nuevo en ./drizzle. Las migraciones se aplican solas al arrancar.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
});

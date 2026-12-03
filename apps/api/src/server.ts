import { buildApp } from './app';
import { loadConfig } from './config/env';
import { createContext } from './context';

async function main() {
  const config = loadConfig();
  const ctx = await createContext(config);
  const app = await buildApp(ctx, {
    logger: {
      level: config.LOG_LEVEL,
      transport: undefined,
      redact: ['req.headers.authorization'],
    },
  });

  await app.listen({ host: config.HOST, port: config.PORT });
  app.log.info(
    {
      db: ctx.dbKind,
      storage: ctx.storage.kind,
      ai: ctx.ai.name,
      web: config.webDistDir ?? '(no servida: arranca la web con npm run dev)',
    },
    `ModaNet ${config.version} escuchando en http://${config.HOST}:${config.PORT}`,
  );
  if (!ctx.ai.usesRealAi) {
    app.log.warn('Sin ANTHROPIC_API_KEY: las prendas no se catalogan con IA y los outfits usan reglas básicas.');
  }

  const shutdown = async (signal: string) => {
    app.log.info(`Recibido ${signal}, cerrando…`);
    await app.close();
    await ctx.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

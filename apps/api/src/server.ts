import { buildApp } from './app';
import { loadConfig } from './config/env';
import { createContext } from './context';
import { buildPanel } from './panel/server';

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
      model: ctx.ai.usesRealAi ? ctx.settings.ai.stylistModel : undefined,
      web: config.webDistDir ?? '(no servida: arranca la web con npm run dev)',
    },
    `ModaNet ${config.version} escuchando en http://${config.HOST}:${config.PORT}`,
  );
  if (ctx.aiWarning) app.log.warn(ctx.aiWarning);
  else if (!ctx.ai.usesRealAi) {
    app.log.warn('Sin IA configurada: las prendas no se catalogan solas y los outfits usan reglas básicas.');
  }

  // Panel de control en su propio puerto, sólo si hay contraseña.
  let panel: Awaited<ReturnType<typeof buildPanel>> | null = null;
  if (config.PANEL_PASSWORD) {
    panel = await buildPanel(ctx, { logger: { level: config.LOG_LEVEL } });
    await panel.listen({ host: config.HOST, port: config.PANEL_PORT });
    app.log.info(`Panel de control en http://${config.HOST}:${config.PANEL_PORT}`);
  } else {
    app.log.info('Panel de control desactivado: define PANEL_PASSWORD para activarlo.');
  }

  const shutdown = async (signal: string) => {
    app.log.info(`Recibido ${signal}, cerrando…`);
    await app.close();
    await panel?.close();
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

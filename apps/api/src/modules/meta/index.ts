import type { MetaDTO } from '@modanet/shared';
import type { AppModule } from '../types';

/** Rutas públicas de estado e información del servidor. */
export const metaModule: AppModule = {
  name: 'meta',
  prefix: '/api',
  async routes(app) {
    const ctx = app.ctx;

    app.get('/health', async () => ({ ok: true, db: ctx.dbKind, storage: ctx.storage.kind }));

    app.get(
      '/meta',
      async (): Promise<MetaDTO> => ({
        name: 'ModaNet',
        version: ctx.config.version,
        ai: { provider: ctx.ai.name, usesRealAi: ctx.ai.usesRealAi },
        tryOn: ctx.tryOn.available,
        registrationOpen: ctx.settings.registrationOpen,
        limits: { maxUploadMb: ctx.config.MAX_UPLOAD_MB, maxFilesPerUpload: ctx.config.MAX_FILES_PER_UPLOAD },
      }),
    );
  },
};

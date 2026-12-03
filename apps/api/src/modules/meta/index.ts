import type { MetaDTO } from '@modanet/shared';
import type { AppModule } from '../types';

/** Rutas públicas de estado e información del servidor. */
export const metaModule: AppModule = {
  name: 'meta',
  prefix: '/api',
  async routes(app) {
    const { config, ai, dbKind, storage } = app.ctx;

    app.get('/health', async () => ({ ok: true, db: dbKind, storage: storage.kind }));

    app.get(
      '/meta',
      async (): Promise<MetaDTO> => ({
        name: 'ModaNet',
        version: config.version,
        ai: { provider: ai.name, usesRealAi: ai.usesRealAi },
        registrationOpen: config.REGISTRATION_OPEN,
        limits: { maxUploadMb: config.MAX_UPLOAD_MB, maxFilesPerUpload: config.MAX_FILES_PER_UPLOAD },
      }),
    );
  },
};

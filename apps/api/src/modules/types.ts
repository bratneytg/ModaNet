import type { FastifyPluginAsync } from 'fastify';
import type { AppContext } from '../context';

/**
 * Un módulo = una funcionalidad de la app (auth, prendas, outfits…).
 * Para añadir una nueva: crea la carpeta en src/modules/<nombre>, exporta un AppModule
 * y añádelo a la lista de src/modules/index.ts.
 */
export interface AppModule {
  name: string;
  /** Prefijo de sus rutas, p. ej. /api/garments */
  prefix: string;
  routes: FastifyPluginAsync;
  /** Arranque opcional: registrar trabajos en segundo plano, reanudar tareas pendientes… */
  setup?: (ctx: AppContext) => void | Promise<void>;
}

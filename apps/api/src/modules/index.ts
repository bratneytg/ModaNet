import { advisorModule } from './advisor';
import { authModule } from './auth';
import { garmentsModule } from './garments';
import { metaModule } from './meta';
import { outfitsModule } from './outfits';
import { photosModule } from './photos';
import type { AppModule } from './types';
import { usersModule } from './users';

/**
 * Registro de módulos. Añadir una funcionalidad nueva = crear su carpeta y añadirla aquí.
 * Ideas que encajan sin tocar lo existente: calendario de outfits, previsión del tiempo,
 * maletas de viaje, compartir looks, lista de deseos, estadísticas de uso…
 */
export const modules: AppModule[] = [
  metaModule,
  authModule,
  usersModule,
  garmentsModule,
  photosModule,
  outfitsModule,
  advisorModule,
];

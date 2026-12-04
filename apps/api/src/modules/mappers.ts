import type { GarmentDTO, PhotoDTO, UserDTO } from '@modanet/shared';
import type { GarmentRow, PhotoRow, UserRow } from '../db/schema';
import type { StorageDriver } from '../services/storage';

/** Conversión de filas de la base de datos a las respuestas públicas de la API. */

export const toUserDTO = (u: UserRow): UserDTO => ({
  id: u.id,
  email: u.email,
  name: u.name,
  profile: u.profile ?? {},
  createdAt: u.createdAt.toISOString(),
});

export async function toGarmentDTO(storage: StorageDriver, g: GarmentRow): Promise<GarmentDTO> {
  const [imageUrl, thumbUrl] = await Promise.all([storage.signedUrl(g.imageKey), storage.signedUrl(g.thumbKey)]);
  return {
    id: g.id,
    name: g.name,
    category: g.category,
    subcategory: g.subcategory,
    colors: g.colors,
    pattern: g.pattern,
    material: g.material,
    seasons: g.seasons,
    styles: g.styles,
    occasions: g.occasions,
    formality: g.formality,
    warmth: g.warmth,
    brand: g.brand,
    notes: g.notes,
    description: g.description,
    favorite: g.favorite,
    aiStatus: g.aiStatus,
    aiError: g.aiError,
    cutoutStatus: g.cutoutStatus,
    imageUrl,
    thumbUrl,
    createdAt: g.createdAt.toISOString(),
    updatedAt: g.updatedAt.toISOString(),
  };
}

export async function toPhotoDTO(storage: StorageDriver, p: PhotoRow): Promise<PhotoDTO> {
  const [imageUrl, thumbUrl] = await Promise.all([storage.signedUrl(p.imageKey), storage.signedUrl(p.thumbKey)]);
  return {
    id: p.id,
    imageUrl,
    thumbUrl,
    isPrimary: p.isPrimary,
    caption: p.caption,
    createdAt: p.createdAt.toISOString(),
  };
}

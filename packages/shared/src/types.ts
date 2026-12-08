import type {
  ColorName,
  GarmentCategory,
  Occasion,
  OutfitRole,
  Pattern,
  Season,
  Style,
} from './catalog';
import type { OutfitContext, UserProfile } from './schemas';
import type { OutfitTension } from './tension';

/** Respuestas de la API (DTOs). Fechas en ISO 8601. */

export interface UserDTO {
  id: string;
  email: string;
  name: string;
  profile: UserProfile;
  createdAt: string;
}

export interface AuthResponse {
  user: UserDTO;
  accessToken: string;
  refreshToken: string;
  /** Epoch en milisegundos. */
  accessTokenExpiresAt: number;
}

export type AiStatus = 'pending' | 'processing' | 'done' | 'failed';

/** Recorte del fondo de la foto: skipped = no hizo falta o no se pudo separar la prenda. */
/** none = sin probador; skipped = no hay foto de la persona. */
export type TryOnStatus = 'none' | 'pending' | 'processing' | 'done' | 'failed';

export type CutoutStatus = 'pending' | 'processing' | 'done' | 'skipped' | 'failed';

export interface GarmentDTO {
  id: string;
  name: string;
  category: GarmentCategory;
  subcategory: string | null;
  colors: ColorName[];
  pattern: Pattern | null;
  material: string | null;
  seasons: Season[];
  styles: Style[];
  occasions: Occasion[];
  formality: number | null;
  warmth: number | null;
  brand: string | null;
  notes: string | null;
  description: string | null;
  favorite: boolean;
  aiStatus: AiStatus;
  cutoutStatus: CutoutStatus;
  aiError: string | null;
  imageUrl: string;
  thumbUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface PhotoDTO {
  id: string;
  imageUrl: string;
  thumbUrl: string;
  isPrimary: boolean;
  caption: string | null;
  createdAt: string;
}

export interface OutfitItemDTO {
  role: OutfitRole;
  position: number;
  /** null si la prenda se borró del armario después de crear el outfit. */
  garment: GarmentDTO | null;
}

export interface OutfitDTO {
  id: string;
  title: string;
  description: string;
  tips: string | null;
  context: OutfitContext;
  source: 'ai' | 'rules' | 'manual';
  saved: boolean;
  rating: number | null;
  createdAt: string;
  items: OutfitItemDTO[];
  /** La persona vistiendo el outfit, si se pudo generar. */
  tryOnStatus: TryOnStatus;
  tryOnUrl: string | null;
  /** Ficha de "tensión de diseño" cuando se pidió riesgo; null en looks normales. */
  tension: OutfitTension | null;
}

export interface GenerateOutfitsResponse {
  outfits: OutfitDTO[];
  /** Avisos para mostrar al usuario (p. ej. "faltan zapatos en tu armario"). */
  warnings: string[];
}

export type JobStatus = 'pending' | 'running' | 'done' | 'failed';

/** Una petición de outfits que se resuelve en segundo plano en el servidor. */
export interface OutfitJobDTO {
  id: string;
  status: JobStatus;
  createdAt: string;
  /** Mensaje para el usuario si falló. */
  error: string | null;
  outfits: OutfitDTO[];
  warnings: string[];
}

export interface MetaDTO {
  name: 'ModaNet';
  version: string;
  ai: { provider: string; usesRealAi: boolean };
  /** true si el probador virtual está configurado. */
  tryOn: boolean;
  registrationOpen: boolean;
  limits: { maxUploadMb: number; maxFilesPerUpload: number };
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}

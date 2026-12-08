import { z } from 'zod';
import {
  COLOR_NAMES,
  GARMENT_CATEGORIES,
  OCCASIONS,
  PATTERNS,
  SCALE_MAX,
  SCALE_MIN,
  SEASONS,
  STYLES,
  WEATHERS,
} from './catalog';
import { GENDERS } from './advisor';
import { DEFAULT_LANG, LANGS } from './lang';
import { CLASH_MODES } from './tension';

/** Esquemas de validación de las peticiones. Los usan la API (validación) y la app (formularios). */

const email = z.preprocess(
  (v) => (typeof v === 'string' ? v.trim().toLowerCase() : v),
  z.email({ message: 'Email no válido' }).max(254),
);

export const registerSchema = z.object({
  email,
  password: z.string().min(8, 'La contraseña necesita al menos 8 caracteres').max(128),
  name: z.string().trim().min(1, 'Escribe tu nombre').max(60),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Escribe tu contraseña').max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const refreshSchema = z.object({
  refreshToken: z.string().min(20).max(200),
});

export const userProfileSchema = z.object({
  styleNotes: z.string().trim().max(500).optional(),
  fitNotes: z.string().trim().max(300).optional(),
  preferredStyles: z.array(z.enum(STYLES)).max(STYLES.length).optional(),
  /** Datos para los consejos de imagen. null = borrar el dato. */
  heightCm: z.number().int().min(100).max(230).nullable().optional(),
  weightKg: z.number().int().min(30).max(250).nullable().optional(),
  age: z.number().int().min(12).max(110).nullable().optional(),
  gender: z.enum(GENDERS).nullable().optional(),
  goals: z.string().trim().max(300).optional(),
  /** Vestirte con cada outfit nuevo automáticamente (cuesta una imagen por outfit). Por defecto sí. */
  autoTryOn: z.boolean().optional(),
});
export type UserProfile = z.infer<typeof userProfileSchema>;

export const profileUpdateSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  profile: userProfileSchema.optional(),
});
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8, 'La contraseña necesita al menos 8 caracteres').max(128),
});

const scale = z.number().int().min(SCALE_MIN).max(SCALE_MAX);
const shortText = z.string().trim().max(80);

export const garmentFieldsSchema = z.object({
  name: z.string().trim().min(1).max(80),
  category: z.enum(GARMENT_CATEGORIES),
  subcategory: shortText.nullable(),
  colors: z.array(z.enum(COLOR_NAMES)).max(5),
  pattern: z.enum(PATTERNS).nullable(),
  material: shortText.nullable(),
  seasons: z.array(z.enum(SEASONS)).max(4),
  styles: z.array(z.enum(STYLES)).max(5),
  occasions: z.array(z.enum(OCCASIONS)).max(OCCASIONS.length),
  formality: scale.nullable(),
  warmth: scale.nullable(),
  brand: shortText.nullable(),
  notes: z.string().trim().max(500).nullable(),
  favorite: z.boolean(),
});
export const garmentUpdateSchema = garmentFieldsSchema.partial();
export type GarmentUpdateInput = z.infer<typeof garmentUpdateSchema>;

export const garmentListQuerySchema = z.object({
  category: z.enum(GARMENT_CATEGORIES).optional(),
  favorite: z.enum(['true', 'false']).optional(),
  q: z.string().trim().max(80).optional(),
});

export const photoUpdateSchema = z.object({
  isPrimary: z.literal(true).optional(),
  caption: z.string().trim().max(120).nullable().optional(),
});

export const outfitContextSchema = z.object({
  season: z.enum(SEASONS).optional(),
  weathers: z.array(z.enum(WEATHERS)).max(3).optional(),
  occasion: z.enum(OCCASIONS).optional(),
  prompt: z.string().trim().max(500).optional(),
  /** Riesgo deseado, 0-100 (0 o ausente = look clásico sin tensión). */
  risk: z.number().int().min(0).max(100).optional(),
  /** Tipo de choque pedido cuando hay riesgo. */
  clash: z.enum(CLASH_MODES).optional(),
});
export type OutfitContext = z.infer<typeof outfitContextSchema>;

export const outfitGenerateSchema = outfitContextSchema.extend({
  count: z.number().int().min(1).max(4).default(3),
  /** Usar tu foto personal principal (o `photoId`) para adaptar el outfit a ti. */
  usePhoto: z.boolean().default(true),
  photoId: z.uuid().optional(),
  /** Prendas que deben aparecer sí o sí ("crea un outfit con esta camisa"). */
  anchorGarmentIds: z.array(z.uuid()).max(3).optional(),
  /** Idioma en el que se escriben el título, la descripción y los consejos. */
  lang: z.enum(LANGS).default(DEFAULT_LANG),
});
export type OutfitGenerateInput = z.input<typeof outfitGenerateSchema>;

export const outfitUpdateSchema = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  saved: z.boolean().optional(),
  rating: z.number().int().min(1).max(5).nullable().optional(),
});
export type OutfitUpdateInput = z.infer<typeof outfitUpdateSchema>;

export const outfitListQuerySchema = z.object({
  saved: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

/** Bajar un tono: cambia la pieza más llamativa por una neutra del armario. */
export const outfitToneDownSchema = z.object({
  lang: z.enum(LANGS).default(DEFAULT_LANG),
});

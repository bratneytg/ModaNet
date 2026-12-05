import { z } from 'zod';
import { COLOR_NAMES } from './catalog';

/**
 * Modelo de apariencia de la cuenta (se obtiene una vez de las fotos) y consejos de imagen.
 * Las claves son en inglés; las etiquetas por idioma están en labels*.ts.
 */

export const GENDERS = ['female', 'male', 'neutral'] as const;
export type Gender = (typeof GENDERS)[number];

export const SKIN_TONES = ['very_fair', 'fair', 'light', 'medium', 'olive', 'tan', 'brown', 'deep'] as const;
export const UNDERTONES = ['warm', 'cool', 'neutral'] as const;
export const HAIR_TYPES = ['straight', 'wavy', 'curly', 'coily'] as const;
export const HAIR_LENGTHS = ['bald', 'buzz', 'short', 'medium', 'long'] as const;
export const FACE_SHAPES = ['oval', 'round', 'square', 'heart', 'oblong', 'diamond'] as const;
export const BUILDS = ['slim', 'average', 'athletic', 'sturdy', 'full'] as const;
export const FACIAL_HAIRS = ['none', 'stubble', 'mustache', 'beard'] as const;

export type SkinTone = (typeof SKIN_TONES)[number];
export type Undertone = (typeof UNDERTONES)[number];
export type HairType = (typeof HAIR_TYPES)[number];
export type HairLength = (typeof HAIR_LENGTHS)[number];
export type FaceShape = (typeof FACE_SHAPES)[number];
export type Build = (typeof BUILDS)[number];
export type FacialHair = (typeof FACIAL_HAIRS)[number];

/** Valores que el modelo no sabe o devuelve mal pasan a null en vez de romper todo. */
const opt = <T extends z.ZodType>(s: T) => s.nullable().catch(null);

export const appearanceSchema = z.object({
  skinTone: opt(z.enum(SKIN_TONES)),
  undertone: opt(z.enum(UNDERTONES)),
  hairColor: opt(z.string().trim().max(40)),
  hairType: opt(z.enum(HAIR_TYPES)),
  hairLength: opt(z.enum(HAIR_LENGTHS)),
  eyeColor: opt(z.string().trim().max(30)),
  faceShape: opt(z.enum(FACE_SHAPES)),
  build: opt(z.enum(BUILDS)),
  facialHair: opt(z.enum(FACIAL_HAIRS)),
  glasses: z.boolean().catch(false),
  /** Descripción en inglés de cómo es la persona, para el modelo de imágenes (sin nombre ni datos personales). */
  summary: z.string().trim().max(600).catch(''),
  /** Foto más útil para vestirla: de frente, cuerpo entero y buena luz. */
  bestPhotoId: z.string().nullable().catch(null),
});
export type AppearanceProfile = z.infer<typeof appearanceSchema>;

const text = (max: number) => z.string().trim().max(max).catch('');
export const adviceItemSchema = z.object({ title: text(90), tip: text(500), why: text(400) });
export type AdviceItem = z.infer<typeof adviceItemSchema>;

const items = (max: number) =>
  z
    .array(z.unknown())
    .catch([])
    .transform((arr) =>
      arr
        .map((x) => adviceItemSchema.parse(x))
        .filter((i) => i.title && i.tip)
        .slice(0, max),
    );

const colorList = (max: number) =>
  z
    .array(z.unknown())
    .catch([])
    .transform((arr) => [...new Set(arr.filter((c): c is (typeof COLOR_NAMES)[number] => COLOR_NAMES.includes(c as never)))].slice(0, max));

export const adviceSchema = z.object({
  intro: text(700),
  colors: z
    .object({ best: colorList(8), avoid: colorList(6), note: text(500) })
    .catch({ best: [], avoid: [], note: '' }),
  clothing: items(6),
  hair: items(5),
  grooming: items(5),
  wardrobe: items(5),
});
export type AdviceContent = z.infer<typeof adviceSchema>;

export type AdvisorStatus = 'none' | 'pending' | 'processing' | 'done' | 'failed';

export interface AppearanceDTO {
  status: AdvisorStatus;
  data: AppearanceProfile | null;
  /** Hay fotos nuevas o cambiadas desde que se creó. */
  stale: boolean;
  photoCount: number;
}

export interface AdviceDTO {
  status: AdvisorStatus;
  data: AdviceContent | null;
  lang: string | null;
  updatedAt: string | null;
  /** Tus datos han cambiado desde que se crearon estos consejos. */
  stale: boolean;
}

export interface AdvisorStateDTO {
  appearance: AppearanceDTO;
  advice: AdviceDTO;
  /** false = la IA no está disponible en este servidor. */
  available: boolean;
}

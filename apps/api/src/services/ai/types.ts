import type {
  AdviceContent,
  AppearanceProfile,
  ColorName,
  Gender,
  GarmentCategory,
  Lang,
  Occasion,
  OutfitContext,
  OutfitRole,
  TensionMode,
  Pattern,
  Season,
  Style,
  UserProfile,
} from '@modanet/shared';

/** Ficha de una prenda tal y como la devuelve el analizador. */
export interface GarmentAnalysis {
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
  description: string | null;
}

/** Lo que el estilista sabe de cada prenda (sin imágenes, para escalar a armarios grandes). */
export interface WardrobeItem extends GarmentAnalysis {
  id: string;
  favorite: boolean;
}

export interface OutfitGenerationRequest {
  wardrobe: WardrobeItem[];
  context: OutfitContext;
  count: number;
  /** Prendas que deben aparecer en todos los outfits. */
  anchorIds: string[];
  profile: UserProfile;
  userName: string;
  /** Idioma en el que se escribe el texto de los outfits (español si no se indica). */
  lang?: Lang;
  /** Foto personal (JPEG) para adaptar colores y siluetas a la persona (solo si aún no hay modelo de apariencia). */
  personalPhoto?: Buffer;
  /** Cómo es la persona, ya analizado una vez: sustituye a mandar la foto en cada petición. */
  appearance?: AppearanceProfile | null;
}

/** Lo que el estilista razona sobre el riesgo de un look (el nivel de atención se calcula aparte). */
export interface GeneratedTension {
  mode: TensionMode;
  why: string;
  anchorId: string | null;
  statementId: string | null;
}

export interface GeneratedOutfit {
  title: string;
  description: string;
  tips: string | null;
  items: { garmentId: string; role: OutfitRole }[];
  /** Sólo cuando se pidió riesgo. */
  tension?: GeneratedTension | null;
}

export interface OutfitGenerationResult {
  outfits: GeneratedOutfit[];
  warnings: string[];
  source: 'ai' | 'rules';
  generator: string;
}

export interface AdviceRequest {
  lang: Lang;
  userName: string;
  profile: UserProfile;
  appearance: AppearanceProfile | null;
  /** Resumen del armario para aconsejar qué comprar: nada de fotos. */
  wardrobe: { total: number; categories: Record<string, number>; colors: string[]; styles: string[] };
}

/**
 * Proveedor de IA. Hoy: Claude (Anthropic) y un generador por reglas sin IA.
 * Para añadir otro (OpenAI, Gemini, un modelo local…) implementa esta interfaz
 * y regístralo en ./index.ts — el resto de la app no cambia.
 */
export interface AIProvider {
  readonly name: string;
  readonly usesRealAi: boolean;
  analyzeGarment(input: {
    image: Buffer;
    dominant?: { r: number; g: number; b: number };
    /** Idioma de la ficha (español si no se indica). */
    lang?: Lang;
  }): Promise<GarmentAnalysis>;
  generateOutfits(req: OutfitGenerationRequest): Promise<OutfitGenerationResult>;
  /** Saca de las fotos cómo es la persona (colores, pelo, rostro, complexión). Se hace una vez por cuenta. */
  analyzeAppearance(input: { images: { id: string; data: Buffer }[]; gender?: Gender | null }): Promise<AppearanceProfile>;
  /** Consejos de ropa, colores, pelo y estética a partir de los datos de la persona. */
  advise(req: AdviceRequest): Promise<AdviceContent>;
}

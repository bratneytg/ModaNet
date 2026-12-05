import type { ColorName, GarmentCategory, Occasion, OutfitRole, Pattern, Season, Style, Weather } from './catalog';
import type { Build, FaceShape, FacialHair, Gender, HairLength, HairType, SkinTone, Undertone } from './advisor';
import type { Lang } from './lang';
import { LABELS_EN } from './labels.en';
import {
  CATEGORY_LABELS,
  COLOR_LABELS,
  OCCASION_LABELS,
  PATTERN_LABELS,
  ROLE_LABELS,
  SEASON_LABELS,
  STYLE_LABELS,
  WEATHER_LABELS,
} from './labels.es';
import { LABELS_IT } from './labels.it';

/** Etiquetas de los catálogos en un idioma. Las claves siguen siendo las mismas (en inglés). */
export interface Labels {
  category: Record<GarmentCategory, string>;
  season: Record<Season, string>;
  weather: Record<Weather, string>;
  occasion: Record<Occasion, string>;
  style: Record<Style, string>;
  pattern: Record<Pattern, string>;
  color: Record<ColorName, string>;
  role: Record<OutfitRole, string>;
  gender: Record<Gender, string>;
  skinTone: Record<SkinTone, string>;
  undertone: Record<Undertone, string>;
  hairType: Record<HairType, string>;
  hairLength: Record<HairLength, string>;
  faceShape: Record<FaceShape, string>;
  build: Record<Build, string>;
  facialHair: Record<FacialHair, string>;
}

const LABELS_ES: Labels = {
  category: CATEGORY_LABELS,
  season: SEASON_LABELS,
  weather: WEATHER_LABELS,
  occasion: OCCASION_LABELS,
  style: STYLE_LABELS,
  pattern: PATTERN_LABELS,
  color: COLOR_LABELS,
  role: ROLE_LABELS,
  gender: { female: 'Femenino', male: 'Masculino', neutral: 'Neutro / prefiero no decirlo' },
  skinTone: { very_fair: 'Muy clara', fair: 'Clara', light: 'Clara-media', medium: 'Media', olive: 'Oliva', tan: 'Morena', brown: 'Marrón', deep: 'Oscura' },
  undertone: { warm: 'Cálido', cool: 'Frío', neutral: 'Neutro' },
  hairType: { straight: 'Liso', wavy: 'Ondulado', curly: 'Rizado', coily: 'Muy rizado' },
  hairLength: { bald: 'Rapado/calvo', buzz: 'Muy corto', short: 'Corto', medium: 'Medio', long: 'Largo' },
  faceShape: { oval: 'Ovalada', round: 'Redonda', square: 'Cuadrada', heart: 'Corazón', oblong: 'Alargada', diamond: 'Diamante' },
  build: { slim: 'Delgada', average: 'Media', athletic: 'Atlética', sturdy: 'Robusta', full: 'Corpulenta' },
  facialHair: { none: 'Sin barba', stubble: 'Barba de pocos días', mustache: 'Bigote', beard: 'Barba' },
};

const ALL: Record<Lang, Labels> = { es: LABELS_ES, en: LABELS_EN, it: LABELS_IT };

export const labelsFor = (lang: Lang): Labels => ALL[lang];

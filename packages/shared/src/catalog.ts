/**
 * Catálogos de dominio. Las claves (en inglés) son las que viajan por la API y se
 * guardan en la base de datos; las etiquetas en español viven en `labels.es.ts`.
 * Para añadir un valor nuevo basta con añadirlo aquí y en las etiquetas.
 */

export const GARMENT_CATEGORIES = [
  'top',
  'bottom',
  'one_piece',
  'outerwear',
  'footwear',
  'accessory',
  'bag',
  'jewelry',
  'headwear',
  'other',
] as const;
export type GarmentCategory = (typeof GARMENT_CATEGORIES)[number];

/** Categorías que cuentan como complemento (no forman la base del outfit). */
export const ACCESSORY_CATEGORIES: readonly GarmentCategory[] = ['accessory', 'bag', 'jewelry', 'headwear'];

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];

export const WEATHERS = ['hot', 'warm', 'mild', 'cool', 'cold', 'rainy', 'snowy', 'windy'] as const;
export type Weather = (typeof WEATHERS)[number];

export const OCCASIONS = [
  'casual',
  'work',
  'formal',
  'party',
  'date',
  'sport',
  'travel',
  'beach',
  'wedding',
  'interview',
  'home',
] as const;
export type Occasion = (typeof OCCASIONS)[number];

export const STYLES = [
  'casual',
  'elegant',
  'sporty',
  'streetwear',
  'classic',
  'minimalist',
  'boho',
  'rock',
  'romantic',
  'business',
  'vintage',
] as const;
export type Style = (typeof STYLES)[number];

export const PATTERNS = ['solid', 'striped', 'checked', 'floral', 'print', 'dotted', 'animal', 'denim', 'other'] as const;
export type Pattern = (typeof PATTERNS)[number];

export const COLOR_NAMES = [
  'black',
  'white',
  'grey',
  'beige',
  'brown',
  'navy',
  'blue',
  'lightblue',
  'green',
  'olive',
  'yellow',
  'orange',
  'red',
  'burgundy',
  'pink',
  'purple',
  'gold',
  'silver',
  'multicolor',
] as const;
export type ColorName = (typeof COLOR_NAMES)[number];

/** Colores base con su hex (o degradado) para pintar chips en la interfaz. */
export const COLORS: Record<ColorName, string> = {
  black: '#111111',
  white: '#f7f7f5',
  grey: '#8e8e8e',
  beige: '#d9c7a7',
  brown: '#7a5232',
  navy: '#1f2f56',
  blue: '#3a6fd8',
  lightblue: '#9cc7ec',
  green: '#3c8a4f',
  olive: '#6f7340',
  yellow: '#f0cd3c',
  orange: '#e9822f',
  red: '#cf3a35',
  burgundy: '#6e1f2e',
  pink: '#ee9fbc',
  purple: '#7b4ab5',
  gold: '#c9a646',
  silver: '#bfc3c7',
  multicolor: 'linear-gradient(135deg,#cf3a35,#f0cd3c,#3a6fd8)',
};

/** Colores que combinan con casi todo; los usa el generador sin IA. */
export const NEUTRAL_COLORS: readonly ColorName[] = ['black', 'white', 'grey', 'beige', 'navy', 'brown', 'silver', 'gold'];

/** Papel que cumple una prenda dentro de un outfit. */
export const OUTFIT_ROLES = ['top', 'bottom', 'one_piece', 'outerwear', 'footwear', 'accessory'] as const;
export type OutfitRole = (typeof OUTFIT_ROLES)[number];

export function roleForCategory(category: GarmentCategory): OutfitRole {
  switch (category) {
    case 'top':
    case 'bottom':
    case 'one_piece':
    case 'outerwear':
    case 'footwear':
      return category;
    default:
      return 'accessory';
  }
}

/** Escala 1-5. Formalidad: 1 = chándal, 5 = etiqueta. Abrigo: 1 = muy fresco, 5 = muy abrigado. */
export const SCALE_MIN = 1;
export const SCALE_MAX = 5;

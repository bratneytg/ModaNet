import type { ColorName, GarmentCategory, Occasion, OutfitRole, Pattern, Season, Style, Weather } from './catalog';

export const CATEGORY_LABELS: Record<GarmentCategory, string> = {
  top: 'Parte de arriba',
  bottom: 'Parte de abajo',
  one_piece: 'Vestido / mono',
  outerwear: 'Abrigo / chaqueta',
  footwear: 'Calzado',
  accessory: 'Accesorio',
  bag: 'Bolso',
  jewelry: 'Joyería',
  headwear: 'Gorro / sombrero',
  other: 'Otro',
};

export const SEASON_LABELS: Record<Season, string> = {
  spring: 'Primavera',
  summer: 'Verano',
  autumn: 'Otoño',
  winter: 'Invierno',
};

export const WEATHER_LABELS: Record<Weather, string> = {
  hot: 'Calor',
  warm: 'Templado-cálido',
  mild: 'Suave',
  cool: 'Fresco',
  cold: 'Frío',
  rainy: 'Lluvia',
  snowy: 'Nieve',
  windy: 'Viento',
};

export const OCCASION_LABELS: Record<Occasion, string> = {
  casual: 'Día a día',
  work: 'Trabajo',
  formal: 'Formal',
  party: 'Fiesta',
  date: 'Cita',
  sport: 'Deporte',
  travel: 'Viaje',
  beach: 'Playa',
  wedding: 'Boda',
  interview: 'Entrevista',
  home: 'En casa',
};

export const STYLE_LABELS: Record<Style, string> = {
  casual: 'Casual',
  elegant: 'Elegante',
  sporty: 'Deportivo',
  streetwear: 'Streetwear',
  classic: 'Clásico',
  minimalist: 'Minimalista',
  boho: 'Boho',
  rock: 'Rockero',
  romantic: 'Romántico',
  business: 'Ejecutivo',
  vintage: 'Vintage',
};

export const PATTERN_LABELS: Record<Pattern, string> = {
  solid: 'Liso',
  striped: 'Rayas',
  checked: 'Cuadros',
  floral: 'Flores',
  print: 'Estampado',
  dotted: 'Lunares',
  animal: 'Animal print',
  denim: 'Vaquero',
  other: 'Otro',
};

export const COLOR_LABELS: Record<ColorName, string> = {
  black: 'Negro',
  white: 'Blanco',
  grey: 'Gris',
  beige: 'Beige',
  brown: 'Marrón',
  navy: 'Azul marino',
  blue: 'Azul',
  lightblue: 'Celeste',
  green: 'Verde',
  olive: 'Oliva',
  yellow: 'Amarillo',
  orange: 'Naranja',
  red: 'Rojo',
  burgundy: 'Burdeos',
  pink: 'Rosa',
  purple: 'Morado',
  gold: 'Dorado',
  silver: 'Plateado',
  multicolor: 'Multicolor',
};

export const ROLE_LABELS: Record<OutfitRole, string> = {
  top: 'Arriba',
  bottom: 'Abajo',
  one_piece: 'Pieza única',
  outerwear: 'Abrigo',
  footwear: 'Calzado',
  accessory: 'Complemento',
};

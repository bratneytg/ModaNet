import type { ColorName, GarmentCategory, Occasion, OutfitRole, Pattern, Season, Style, Weather } from './catalog';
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
};

const ALL: Record<Lang, Labels> = { es: LABELS_ES, en: LABELS_EN, it: LABELS_IT };

export const labelsFor = (lang: Lang): Labels => ALL[lang];

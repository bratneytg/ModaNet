/** Idiomas de la app. El español es el de origen y el que se usa si no se elige otro. */
export const LANGS = ['es', 'en', 'it'] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = 'es';

/** Cada idioma se muestra con su propio nombre, para que se reconozca aunque la app esté en otro. */
export const LANG_NAMES: Record<Lang, string> = { es: 'Español', en: 'English', it: 'Italiano' };

export const isLang = (v: unknown): v is Lang => typeof v === 'string' && (LANGS as readonly string[]).includes(v);

/** Convierte "en-GB", "it_IT"… en un idioma de la app; si no se conoce, español. */
export function parseLang(value: unknown): Lang {
  if (typeof value !== 'string') return DEFAULT_LANG;
  const code = value.trim().toLowerCase().split(/[-_,;]/)[0];
  return isLang(code) ? code : DEFAULT_LANG;
}

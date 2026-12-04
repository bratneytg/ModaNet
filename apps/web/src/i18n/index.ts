import { DEFAULT_LANG, isLang, labelsFor, type Labels, type Lang } from '@modanet/shared';
import { useMemo, useSyncExternalStore } from 'react';
import { kv } from '../lib/platform';
import { en } from './en';
import { es, type DictKey } from './es';
import { it } from './it';

/**
 * Idioma de la app: español por defecto, inglés o italiano. Se guarda en el móvil o el navegador
 * y se aplica al momento. Los textos están en es.ts / en.ts / it.ts.
 */

const STORAGE_KEY = 'modanet.lang';
const DICTS: Record<Lang, Record<DictKey, string>> = { es, en, it };

/** Claves "base": «x_one» y «x_other» se piden como «x» y se elige según {n}. */
type PluralKey<K> = K extends `${infer B}_${'one' | 'other'}` ? B : never;
export type TKey = Exclude<DictKey, `${string}_${'one' | 'other'}`> | PluralKey<DictKey>;
export type Params = Record<string, string | number>;

function readStored(): Lang {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return isLang(v) ? v : DEFAULT_LANG;
  } catch {
    return DEFAULT_LANG;
  }
}

let current: Lang = readStored();
const listeners = new Set<() => void>();

const apply = (lang: Lang) => {
  current = lang;
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  listeners.forEach((fn) => fn());
};

if (typeof document !== 'undefined') document.documentElement.lang = current;
// En la app del móvil el idioma también vive en las preferencias nativas, por si el WebView se limpia.
void kv.get(STORAGE_KEY).then((v) => {
  if (isLang(v) && v !== current) apply(v);
});

export const getLang = () => current;

export function setLang(lang: Lang) {
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* modo privado: sólo dura mientras la app está abierta */
  }
  void kv.set(STORAGE_KEY, lang);
  apply(lang);
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

function lookup(lang: Lang, key: string, n?: number): string | undefined {
  const dict = DICTS[lang] as Record<string, string>;
  if (n !== undefined) {
    const form = new Intl.PluralRules(lang).select(n) === 'one' ? 'one' : 'other';
    const hit = dict[`${key}_${form}`] ?? dict[`${key}_other`];
    if (hit !== undefined) return hit;
  }
  return dict[key];
}

/** Traduce una clave. Si falta en el idioma elegido usa el español; {nombre} se sustituye por su valor. */
export function translate(key: TKey, params?: Params, lang: Lang = current): string {
  const n = typeof params?.n === 'number' ? params.n : undefined;
  const raw = lookup(lang, key, n) ?? lookup(DEFAULT_LANG, key, n) ?? key;
  return params ? raw.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m)) : raw;
}

/** ¿Existe este texto? (para traducir códigos de error que pueden no estar en la lista). */
export const hasKey = (key: string) => key in es;

export interface I18n {
  lang: Lang;
  setLang(lang: Lang): void;
  t(key: TKey, params?: Params): string;
  /** Nombres de categorías, colores, estaciones… en este idioma. */
  labels: Labels;
}

/** Para los componentes: se vuelven a pintar solos al cambiar de idioma. */
export function useI18n(): I18n {
  const lang = useSyncExternalStore(subscribe, getLang, () => DEFAULT_LANG);
  return useMemo(
    () => ({ lang, setLang, t: (key, params) => translate(key, params, lang), labels: labelsFor(lang) }),
    [lang],
  );
}

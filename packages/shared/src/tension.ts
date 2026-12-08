import { z } from 'zod';

/**
 * "Tensión de diseño": cuánto riesgo quiere el usuario en un outfit y cómo se rompe la regla.
 * El riesgo es un número de 0 a 100; el estilista lo traduce en un contraste controlado
 * (nunca un disfraz): siempre hay una prenda ancla y una razón por la que funciona.
 */

/** Tipo de choque que se puede pedir. `auto` deja que decida el estilista. */
export const CLASH_MODES = ['auto', 'color', 'context', 'silhouette'] as const;
export type ClashMode = (typeof CLASH_MODES)[number];

/** Tipo de choque que lleva realmente un outfit. */
export const TENSION_MODES = ['color', 'context', 'silhouette'] as const;
export type TensionMode = (typeof TENSION_MODES)[number];

/** Por debajo de este valor el outfit se crea sin tensión (look redondo de siempre). */
export const RISK_MIN = 15;

/** Escalones del control de riesgo; el valor de cada uno es el inicio de su tramo. */
export const RISK_LEVELS = ['calm', 'wink', 'noticed', 'turning', 'spotlight'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

export function riskLevel(risk: number | undefined | null): RiskLevel {
  const r = risk ?? 0;
  if (r < RISK_MIN) return 'calm';
  if (r < 40) return 'wink';
  if (r < 65) return 'noticed';
  if (r < 85) return 'turning';
  return 'spotlight';
}

/** Cómo de llamativo es un outfit, en tramos para poner una etiqueta junto al número. */
export const ATTENTION_LEVELS = ['low', 'some', 'high', 'max'] as const;
export type AttentionLevel = (typeof ATTENTION_LEVELS)[number];

export function attentionLevel(score: number): AttentionLevel {
  if (score < 30) return 'low';
  if (score < 55) return 'some';
  if (score < 80) return 'high';
  return 'max';
}

export const outfitTensionSchema = z.object({
  mode: z.enum(TENSION_MODES),
  /** "Por qué funciona": la regla que se rompe y qué mantiene el look en pie. */
  why: z.string().max(600),
  /** Nivel estimado de miradas, 1-100. */
  attention: z.number().int().min(1).max(100),
  /** Prenda básica sobre la que se construye el contraste. */
  anchorId: z.string().nullable(),
  /** Pieza más disruptiva del look (la que se cambia al "bajar un tono"). */
  statementId: z.string().nullable(),
  /** Cuántas veces se ha bajado el tono de este outfit. */
  toned: z.number().int().min(0).max(10).default(0),
});
export type OutfitTension = z.infer<typeof outfitTensionSchema>;

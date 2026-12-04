import {
  CATEGORY_LABELS,
  COLOR_NAMES,
  GARMENT_CATEGORIES,
  OCCASION_LABELS,
  OCCASIONS,
  OUTFIT_ROLES,
  PATTERNS,
  SEASON_LABELS,
  SEASONS,
  STYLE_LABELS,
  STYLES,
  WEATHER_LABELS,
} from '@modanet/shared';
import { DEFAULT_LANG, type Lang } from '@modanet/shared';
import type { OutfitGenerationRequest, WardrobeItem } from './types';

/**
 * Prompts y esquemas de herramientas para el proveedor con IA.
 * Están separados del código del proveedor para poder iterarlos sin tocar la lógica.
 */

export const GARMENT_SYSTEM_PROMPT = `Eres un experto en moda que cataloga prendas para un armario digital.
Recibirás la foto de UNA prenda o accesorio (colgada, doblada, sobre una superficie o puesta).
Identifica la pieza principal y rellena su ficha llamando a la herramienta save_garment.

Reglas:
- name: nombre corto y descriptivo en español (máximo 5 palabras). Ej.: "Camisa vaquera azul claro".
- Usa sólo los valores permitidos en cada enumeración.
- colors: de 1 a 3 colores principales, el dominante primero.
- seasons: estaciones en las que es razonable llevarla (varias si es versátil).
- formality de 1 a 5 (1 deporte / estar en casa, 3 smart casual, 5 etiqueta).
- warmth de 1 a 5 (1 muy fresca, 5 muy abrigada).
- description: 1-2 frases en español con detalles útiles para combinarla (corte, largo, tejido, estilo).
- Si la foto no muestra ropa ni complementos, usa category "other" y explícalo en description.`;

export const garmentTool = {
  name: 'save_garment',
  description: 'Guarda la ficha de la prenda analizada.',
  input_schema: {
    type: 'object' as const,
    properties: {
      name: { type: 'string' },
      category: { type: 'string', enum: [...GARMENT_CATEGORIES] },
      subcategory: { type: 'string', description: 'Tipo concreto en español: camiseta, vaqueros, botines…' },
      colors: { type: 'array', items: { type: 'string', enum: [...COLOR_NAMES] }, maxItems: 3 },
      pattern: { type: 'string', enum: [...PATTERNS] },
      material: { type: 'string', description: 'Tejido o material probable en español' },
      seasons: { type: 'array', items: { type: 'string', enum: [...SEASONS] } },
      styles: { type: 'array', items: { type: 'string', enum: [...STYLES] }, maxItems: 3 },
      occasions: { type: 'array', items: { type: 'string', enum: [...OCCASIONS] } },
      formality: { type: 'integer', minimum: 1, maximum: 5 },
      warmth: { type: 'integer', minimum: 1, maximum: 5 },
      description: { type: 'string' },
    },
    required: ['name', 'category', 'colors', 'seasons', 'styles', 'formality', 'warmth', 'description'],
  },
};

export const OUTFIT_SYSTEM_PROMPT = `Eres el estilista personal de ModaNet. Creas outfits usando EXCLUSIVAMENTE prendas del armario del usuario, identificadas por su id. Entregas el resultado llamando a la herramienta propose_outfits.

Reglas:
1. Cada outfit debe ser completo y llevable: parte de arriba + parte de abajo, o una pieza única (vestido/mono). Añade calzado si el armario tiene. Añade abrigo o chaqueta cuando el clima o la estación lo pidan. Complementos opcionales (máximo 3).
2. Nunca inventes prendas ni ids. No repitas una prenda dentro del mismo outfit.
3. Adáptate al contexto: estación, clima, ocasión y la petición libre del usuario. Si el armario no permite cumplir algo, haz lo mejor posible y explícalo en notes.
4. Si hay prendas obligatorias, deben aparecer en TODOS los outfits.
5. Los outfits deben ser distintos entre sí: varía las prendas principales cuando sea posible.
6. Cuida la armonía de color, las proporciones y que el nivel de formalidad sea coherente.
7. title: nombre corto con gracia (máximo 5 palabras). description: 2-3 frases explicando por qué funciona. tips: un consejo práctico para llevarlo.
8. Si se adjunta una foto de la persona, úsala sólo para adaptar colores, siluetas y estilo a cómo es y cómo suele vestir. Habla siempre en positivo y con respeto, sin comentarios sobre el peso o el cuerpo, y sin intentar identificarla.
9. Escribe en español y tutea al usuario.`;

const LANG_NAME: Record<Lang, string> = { es: 'español', en: 'inglés', it: 'italiano' };

/** Los prompts están escritos en español; sólo cambia el idioma en el que debe responder el modelo. */
function inLang<T>(value: T, lang: Lang): T {
  if (lang === DEFAULT_LANG) return value;
  return JSON.parse(JSON.stringify(value).replaceAll('en español', `en ${LANG_NAME[lang]}`)) as T;
}

export const garmentSystemPrompt = (lang: Lang = DEFAULT_LANG) => inLang(GARMENT_SYSTEM_PROMPT, lang);

export const outfitSystemPrompt = (lang: Lang = DEFAULT_LANG) =>
  lang === DEFAULT_LANG
    ? OUTFIT_SYSTEM_PROMPT
    : OUTFIT_SYSTEM_PROMPT.replace(
        'Escribe en español y tutea al usuario.',
        `Escribe en ${LANG_NAME[lang]}, con un tono cercano y de tú a tú. Los nombres de las prendas pueden estar en español: tradúcelos al hablar de ellas.`,
      );

export const garmentToolFor = (lang: Lang = DEFAULT_LANG) => inLang(garmentTool, lang);

export const outfitToolFor = (lang: Lang = DEFAULT_LANG) => inLang(outfitTool, lang);

export const outfitTool = {
  name: 'propose_outfits',
  description: 'Entrega los outfits propuestos.',
  input_schema: {
    type: 'object' as const,
    properties: {
      outfits: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            description: { type: 'string' },
            tips: { type: 'string' },
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  garment_id: { type: 'string' },
                  role: { type: 'string', enum: [...OUTFIT_ROLES] },
                },
                required: ['garment_id', 'role'],
              },
            },
          },
          required: ['title', 'description', 'items'],
        },
      },
      notes: {
        type: 'array',
        items: { type: 'string' },
        description: 'Avisos breves para el usuario (p. ej. qué prenda le falta para este contexto). Puede ir vacío.',
      },
    },
    required: ['outfits'],
  },
};

const list = (values: readonly string[], labels: Record<string, string>) =>
  values.length ? values.map((v) => labels[v] ?? v).join(', ') : '—';

function wardrobeLine(g: WardrobeItem): string {
  return [
    g.id,
    `${CATEGORY_LABELS[g.category]}${g.subcategory ? ` (${g.subcategory})` : ''}`,
    g.name,
    g.colors.join('/') || '—',
    g.pattern ?? '—',
    g.seasons.join('/') || 'todo el año',
    g.styles.join('/') || '—',
    g.formality ?? '—',
    g.warmth ?? '—',
    (g.description ?? '').replace(/\s+/g, ' ').slice(0, 160) || '—',
    g.favorite ? '★' : '',
  ].join(' | ');
}

export function buildOutfitUserPrompt(req: OutfitGenerationRequest): string {
  const c = req.context;
  const lines: string[] = [];
  lines.push(`Usuario: ${req.userName}`);
  lines.push('Contexto:');
  lines.push(`- Estación: ${c.season ? SEASON_LABELS[c.season] : 'no indicada'}`);
  lines.push(`- Clima: ${c.weathers?.length ? list(c.weathers, WEATHER_LABELS) : 'no indicado'}`);
  lines.push(`- Ocasión: ${c.occasion ? OCCASION_LABELS[c.occasion] : 'no indicada'}`);
  if (c.prompt) lines.push(`- Petición del usuario: "${c.prompt}"`);
  if (req.profile.preferredStyles?.length) {
    lines.push(`- Estilos que le gustan: ${list(req.profile.preferredStyles, STYLE_LABELS)}`);
  }
  if (req.profile.styleNotes) lines.push(`- Notas de estilo: ${req.profile.styleNotes}`);
  if (req.profile.fitNotes) lines.push(`- Notas de tallas/ajuste: ${req.profile.fitNotes}`);
  lines.push('');
  lines.push(`Crea ${req.count} outfit(s) distintos.`);
  if (req.anchorIds.length) lines.push(`Prendas obligatorias en todos los outfits: ${req.anchorIds.join(', ')}`);
  lines.push('');
  lines.push(
    'Armario (id | categoría | nombre | colores | estampado | estaciones | estilos | formalidad 1-5 | abrigo 1-5 | descripción | favorita):',
  );
  for (const g of req.wardrobe) lines.push(wardrobeLine(g));
  return lines.join('\n');
}

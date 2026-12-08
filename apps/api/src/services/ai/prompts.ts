import {
  CATEGORY_LABELS,
  COLOR_NAMES,
  GARMENT_CATEGORIES,
  OCCASION_LABELS,
  OCCASIONS,
  OUTFIT_ROLES,
  PATTERNS,
  RISK_MIN,
  TENSION_MODES,
  riskLevel,
  SEASON_LABELS,
  SEASONS,
  STYLE_LABELS,
  STYLES,
  WEATHER_LABELS,
  type ClashMode,
  type RiskLevel,
} from '@modanet/shared';
import { DEFAULT_LANG, type Lang } from '@modanet/shared';
import type { AdviceRequest, OutfitGenerationRequest, WardrobeItem } from './types';
import { BUILDS, FACE_SHAPES, FACIAL_HAIRS, HAIR_LENGTHS, HAIR_TYPES, SKIN_TONES, UNDERTONES } from '@modanet/shared';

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

/** Se añade al prompt del estilista sólo cuando el usuario pide riesgo: así los looks normales no pagan estos tokens. */
export const TENSION_SYSTEM_PROMPT = `

MODO TENSIÓN DE DISEÑO (el usuario ha pedido un look con riesgo)
Riesgo no es disfraz: es tensión controlada. Rompes UNA regla de moda a propósito y todo lo demás la sostiene.
- Prenda ancla: una prenda básica y neutra sobre la que construyes el contraste. Si el usuario fijó prendas obligatorias, esas son las anclas y NO se sustituyen ni se alteran: las elevas con el resto del look. Si no fijó ninguna, elige tú como ancla una prenda básica del armario (garment_id en anchor_garment_id).
- Tipo de choque (mode): "color" = choque cromático (complementarios, tonos que no deberían ir juntos pero comparten saturación o un matiz de enlace); "context" = formalidad quebrada o prenda "equivocada" (teoría del zapato equivocado de Allison Bornstein: una pieza que no es la obvia, p. ej. calzado deportivo con sastrería); "silhouette" = volúmenes contrastados (algo muy ancho frente a algo ajustado, largo frente a corto). Si el usuario pidió un tipo concreto, úsalo; si pide "auto", elige el que mejor funcione con su armario.
- Cuánto riesgo: sigue el nivel indicado en la petición. Con riesgo bajo es UN detalle (un zapato, un accesorio, un tono). Con riesgo alto el contraste es protagonista, pero siempre hay un hilo que lo une (un color que se repite, una textura, una proporción, un nivel de acabado).
- Límites con criterio: no hagas combinaciones absurdas ni poco prácticas (sandalias con nieve, prendas incompatibles con el clima). Respeta la ocasión: en entrevista, boda o evento formal rompe como mucho una regla y en detalles. No uses más de una regla rota principal por outfit.
- statement_garment_id: la pieza más disruptiva del look (la que se cambiaría para bajar el tono).
- why ("por qué funciona"): 2-3 frases, claras y sin jerga, que digan qué regla se rompe y qué la mantiene en pie (por ejemplo la regla de tres colores, equilibrio asimétrico, repetir un tono, anclar con un básico). Puedes apoyarte en un principio de estilismo o en la estética de un estilista o casa conocidos como inspiración, pero NUNCA cites colecciones, temporadas ni desfiles concretos, ni inventes referencias.
- Tras la ficha, el resto de reglas siguen igual: sólo prendas del armario, sin repetir, outfit completo y llevable.`;

const LANG_NAME: Record<Lang, string> = { es: 'español', en: 'inglés', it: 'italiano' };

/** Los prompts están escritos en español; sólo cambia el idioma en el que debe responder el modelo. */
function inLang<T>(value: T, lang: Lang): T {
  if (lang === DEFAULT_LANG) return value;
  return JSON.parse(JSON.stringify(value).replaceAll('en español', `en ${LANG_NAME[lang]}`)) as T;
}

export const garmentSystemPrompt = (lang: Lang = DEFAULT_LANG) => inLang(GARMENT_SYSTEM_PROMPT, lang);

export const outfitSystemPrompt = (lang: Lang = DEFAULT_LANG, tension = false) => {
  const base =
    lang === DEFAULT_LANG
      ? OUTFIT_SYSTEM_PROMPT
      : OUTFIT_SYSTEM_PROMPT.replace(
          'Escribe en español y tutea al usuario.',
          `Escribe en ${LANG_NAME[lang]}, con un tono cercano y de tú a tú. Los nombres de las prendas pueden estar en español: tradúcelos al hablar de ellas.`,
        );
  if (!tension) return base;
  return base + (lang === DEFAULT_LANG ? TENSION_SYSTEM_PROMPT : TENSION_SYSTEM_PROMPT.replaceAll('"por qué funciona"', `"why it works" (en ${LANG_NAME[lang]})`));
};

export const garmentToolFor = (lang: Lang = DEFAULT_LANG) => inLang(garmentTool, lang);

export const outfitToolFor = (lang: Lang = DEFAULT_LANG, tension = false) => inLang(tension ? outfitToolWithTension : outfitTool, lang);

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

/** La misma herramienta, con la ficha de tensión obligatoria en cada outfit (sólo se usa si hay riesgo). */
const outfitToolWithTension = (() => {
  const base = outfitTool;
  const itemSchema = base.input_schema.properties.outfits.items;
  return {
    ...base,
    input_schema: {
      ...base.input_schema,
      properties: {
        ...base.input_schema.properties,
        outfits: {
          type: 'array' as const,
          items: {
            ...itemSchema,
            properties: {
              ...itemSchema.properties,
              tension: {
                type: 'object',
                description: 'Ficha del riesgo de este outfit.',
                properties: {
                  mode: { type: 'string', enum: [...TENSION_MODES] },
                  why: { type: 'string', description: '2-3 frases: qué regla se rompe y qué mantiene el look en pie.' },
                  anchor_garment_id: { type: 'string', description: 'Prenda básica (del outfit) sobre la que se construye el contraste.' },
                  statement_garment_id: { type: 'string', description: 'Pieza más disruptiva del outfit.' },
                },
                required: ['mode', 'why', 'anchor_garment_id', 'statement_garment_id'],
              },
            },
            required: [...itemSchema.required, 'tension'],
          },
        },
      },
    },
  };
})();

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

export const isRisky = (c: { risk?: number }) => (c.risk ?? 0) >= RISK_MIN;

const RISK_BRIEF: Record<RiskLevel, string> = {
  calm: 'sin riesgo',
  wink: 'un guiño: un solo detalle inesperado (un zapato, un accesorio o un tono) y todo lo demás armónico',
  noticed: 'se nota: un contraste claro y bien llevado, con una pieza protagonista',
  turning: 'cabezas girando: una ruptura evidente de la regla que dé que hablar, con un hilo que lo una',
  spotlight: 'foco de la sala: el look entero gira alrededor de una ruptura deliberada y audaz, pero con criterio y sin disfraz',
};

const CLASH_BRIEF: Record<Exclude<ClashMode, 'auto'>, string> = {
  color: 'color (choque cromático)',
  context: 'context (formalidad quebrada o prenda "equivocada")',
  silhouette: 'silhouette (volúmenes contrastados)',
};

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
  const a = req.appearance;
  if (a) {
    const traits = [
      a.skinTone && `tono de piel ${a.skinTone}`,
      a.undertone && `subtono ${a.undertone}`,
      a.hairColor && `pelo ${a.hairColor}`,
      a.eyeColor && `ojos ${a.eyeColor}`,
      a.build && `complexión ${a.build}`,
    ].filter(Boolean);
    if (traits.length) lines.push(`- Cómo es (para elegir colores y siluetas que le favorezcan): ${traits.join(', ')}`);
  }
  if (req.profile.heightCm) lines.push(`- Estatura: ${req.profile.heightCm} cm`);
  lines.push('');
  lines.push(`Crea ${req.count} outfit(s) distintos.`);
  if (req.anchorIds.length) {
    lines.push(
      `Prendas obligatorias en todos los outfits: ${req.anchorIds.join(', ')}${isRisky(c) ? ' (son la prenda ancla: no se sustituyen)' : ''}`,
    );
  }
  if (isRisky(c)) {
    lines.push(`- Riesgo pedido: ${c.risk}/100 → ${RISK_BRIEF[riskLevel(c.risk)]}`);
    lines.push(
      `- Tipo de choque: ${c.clash && c.clash !== 'auto' ? CLASH_BRIEF[c.clash] : 'auto (elige el que mejor funcione con su armario)'}`,
    );
    if (!req.anchorIds.length) lines.push('- No hay prenda fijada: elige tú una prenda básica del armario como ancla de cada outfit.');
  }
  lines.push('');
  lines.push(
    'Armario (id | categoría | nombre | colores | estampado | estaciones | estilos | formalidad 1-5 | abrigo 1-5 | descripción | favorita):',
  );
  for (const g of req.wardrobe) lines.push(wardrobeLine(g));
  return lines.join('\n');
}


// ─── Apariencia de la persona (se analiza una vez por cuenta) ─────────────────

export const APPEARANCE_SYSTEM_PROMPT = `You are a fashion colour and image consultant. You receive 1 to 4 photos of the SAME person, each preceded by its id.
Describe only what is visible and useful for choosing clothes, colours, hairstyles and for reproducing the person faithfully in a virtual try-on. Call save_appearance.

Rules:
- Never identify the person, guess a name, nationality, ethnicity, age or health condition. Describe colouring, hair, face shape and build only.
- skinTone and undertone refer to the natural skin colouring in good light (ignore tan lines, filters and strong coloured lighting). If unsure use null.
- build is the general frame (slim, average, athletic, sturdy, full); be neutral and kind; null if not visible.
- summary: at most 60 words, in English, to guide an image generator to recreate this person: hair colour, length and style, facial hair, glasses, skin tone, build and distinctive visible features (freckles, moles, beard...). Use "person" unless the user hint gives a gender (then "man" or "woman"). No names.
- bestPhotoId: the id of the photo best suited to dress the person virtually: full body, facing the camera, good even light, one person only. If none shows the full body, pick the clearest one.`;

export const appearanceTool = {
  name: 'save_appearance',
  description: 'Guarda cómo es la persona de las fotos.',
  input_schema: {
    type: 'object' as const,
    properties: {
      skinTone: { type: ['string', 'null'], enum: [...SKIN_TONES, null] },
      undertone: { type: ['string', 'null'], enum: [...UNDERTONES, null] },
      hairColor: { type: ['string', 'null'], description: 'English, e.g. "dark brown"' },
      hairType: { type: ['string', 'null'], enum: [...HAIR_TYPES, null] },
      hairLength: { type: ['string', 'null'], enum: [...HAIR_LENGTHS, null] },
      eyeColor: { type: ['string', 'null'] },
      faceShape: { type: ['string', 'null'], enum: [...FACE_SHAPES, null] },
      build: { type: ['string', 'null'], enum: [...BUILDS, null] },
      facialHair: { type: ['string', 'null'], enum: [...FACIAL_HAIRS, null] },
      glasses: { type: 'boolean' },
      summary: { type: 'string' },
      bestPhotoId: { type: ['string', 'null'] },
    },
    required: ['summary', 'bestPhotoId', 'glasses'],
  },
};

// ─── Consejos de imagen ───────────────────────────────────────────────────────

export const ADVICE_SYSTEM_PROMPT = `Eres un asesor de imagen personal: estilista, colorimetría y consejos de peluquería y barbería, todo en uno.
Recibirás los datos de una persona (rasgos de su apariencia, estatura, peso, edad, género si lo ha dicho, objetivos, estilos que le gustan) y un resumen de su armario. Responde llamando a la herramienta give_advice.

Cómo trabajar:
- Basa cada consejo en los datos concretos (subtono y tono de piel, color y tipo de pelo, forma de cara, complexión, proporciones por estatura). Si falta algún dato, aconseja con lo que hay y dilo una sola vez en intro.
- Sé concreto y accionable: nombres de cortes, largos, escotes, cinturas, tejidos, estampados y proporciones, no generalidades. En "why" explica por qué le favorece según sus rasgos.
- Tono cercano, positivo y respetuoso. Habla de proporciones, ajuste y equilibrio visual; nunca juzgues el cuerpo ni digas que algo "adelgaza", "disimula defectos" ni menciones peso, IMC, dietas o salud. Usa estatura y peso solo para recomendar ajustes y proporciones.
- No asumas el género: usa el indicado; si es neutro o no consta, ofrece opciones variadas y evita estereotipos.
- No deduzcas origen, etnia ni edad por la foto; usa la edad solo si la ha dado la persona.
- colors.best: 5 a 8 colores que le favorecen; colors.avoid: 2 a 5 que le apagan o desequilibran; usa SOLO los valores permitidos. colors.note: 2-3 frases sobre contraste, subtono y qué metales (oro o plata) le sientan mejor.
- clothing: 4 a 6 consejos de ropa (cortes, largos, ajuste, capas, calzado, estampados).
- hair: 3 a 5 consejos de pelo (cortes y peinados según forma de cara y tipo de pelo, cuidado, color; barba o vello facial si procede). Aclara que un peluquero puede afinarlo.
- grooming: 3 a 5 consejos de estética (gafas o monturas, cejas, accesorios y joyería, cuidado básico como protección solar, detalles que suman).
- wardrobe: 3 a 5 consejos sobre su armario: qué prendas incorporar para completar looks y qué combinaciones aprovechar, usando el resumen. Si el armario está vacío, sugiere básicos.
- Si la persona dio objetivos (por ejemplo "verme más elegante"), orienta los consejos a ellos.
- intro: 2 frases cálidas que resumen su paleta y su estilo. Sin avisos legales ni listas largas de cautelas.
- Escribe en español y tutea al usuario.`;

export const adviceSystemPrompt = (lang: Lang = DEFAULT_LANG) =>
  lang === DEFAULT_LANG
    ? ADVICE_SYSTEM_PROMPT
    : ADVICE_SYSTEM_PROMPT.replace('Escribe en español y tutea al usuario.', `Escribe en ${LANG_NAME[lang]}, con un tono cercano y de tú a tú.`);

const adviceItems = (min: number, max: number) => ({
  type: 'array',
  minItems: min,
  maxItems: max,
  items: {
    type: 'object',
    properties: { title: { type: 'string' }, tip: { type: 'string' }, why: { type: 'string' } },
    required: ['title', 'tip', 'why'],
  },
});

export const adviceTool = {
  name: 'give_advice',
  description: 'Entrega los consejos de imagen personalizados.',
  input_schema: {
    type: 'object' as const,
    properties: {
      intro: { type: 'string' },
      colors: {
        type: 'object',
        properties: {
          best: { type: 'array', items: { type: 'string', enum: [...COLOR_NAMES] }, maxItems: 8 },
          avoid: { type: 'array', items: { type: 'string', enum: [...COLOR_NAMES] }, maxItems: 6 },
          note: { type: 'string' },
        },
        required: ['best', 'avoid', 'note'],
      },
      clothing: adviceItems(3, 6),
      hair: adviceItems(2, 5),
      grooming: adviceItems(2, 5),
      wardrobe: adviceItems(2, 5),
    },
    required: ['intro', 'colors', 'clothing', 'hair', 'grooming', 'wardrobe'],
  },
};

export function buildAdviceUserPrompt(req: AdviceRequest): string {
  const p = req.profile;
  const a = req.appearance;
  const L: string[] = [`Nombre: ${req.userName}`, 'Datos de la persona:'];
  if (p.gender) L.push(`- Género indicado: ${p.gender === 'neutral' ? 'neutro / prefiere no decirlo' : p.gender === 'female' ? 'femenino' : 'masculino'}`);
  if (p.age) L.push(`- Edad: ${p.age} años`);
  if (p.heightCm) L.push(`- Estatura: ${p.heightCm} cm`);
  if (p.weightKg) L.push(`- Peso: ${p.weightKg} kg (solo para ajustar proporciones; no lo menciones)`);
  if (p.goals) L.push(`- Lo que quiere conseguir: "${p.goals}"`);
  if (p.preferredStyles?.length) L.push(`- Estilos que le gustan: ${list(p.preferredStyles, STYLE_LABELS)}`);
  if (p.styleNotes) L.push(`- Notas de estilo: ${p.styleNotes}`);
  if (p.fitNotes) L.push(`- Tallas/ajuste: ${p.fitNotes}`);
  if (a) {
    L.push('Apariencia (vista en sus fotos):');
    const rows: [string, string | null | boolean][] = [
      ['tono de piel', a.skinTone],
      ['subtono', a.undertone],
      ['color de pelo', a.hairColor],
      ['tipo de pelo', a.hairType],
      ['largo de pelo', a.hairLength],
      ['color de ojos', a.eyeColor],
      ['forma de cara', a.faceShape],
      ['complexión', a.build],
      ['vello facial', a.facialHair],
      ['gafas', a.glasses ? 'sí' : null],
    ];
    for (const [k, v] of rows) if (v) L.push(`- ${k}: ${v}`);
  } else {
    L.push('No hay fotos analizadas: aconseja solo con los datos anteriores.');
  }
  const w = req.wardrobe;
  L.push(`Armario: ${w.total} prendas.`);
  if (w.total) {
    L.push(`- Por categoría: ${Object.entries(w.categories).map(([k, n]) => `${k} ${n}`).join(', ')}`);
    if (w.colors.length) L.push(`- Colores más frecuentes: ${w.colors.join(', ')}`);
    if (w.styles.length) L.push(`- Estilos más frecuentes: ${w.styles.join(', ')}`);
  }
  return L.join('\n');
}

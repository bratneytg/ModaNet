import sharp from 'sharp';

/**
 * "Probador virtual": genera una imagen de la persona vistiendo las prendas de un outfit.
 * Se hace con un modelo de imágenes externo (Gemini o OpenAI); si no hay ninguno configurado
 * la función queda desactivada y la app sigue enseñando el outfit como siempre.
 */

export interface TryOnGarment {
  name: string;
  /** Categoría, colores, estampado, material... para que el modelo no tenga que adivinar. */
  details?: string;
  /** Imagen de la prenda (JPEG, fondo blanco). */
  image: Buffer;
}

export interface TryOnRequest {
  /** Foto de la persona que se edita (JPEG). */
  person: Buffer;
  /** Otras fotos de la misma persona (JPEG), solo para que el modelo reconozca su cara y su cuerpo. */
  references?: Buffer[];
  /** Descripción de la persona (modelo de apariencia de la cuenta). */
  description?: string;
  garments: TryOnGarment[];
}

export interface TryOnProvider {
  readonly name: string;
  /** false = no hay ningún modelo de imágenes configurado. */
  readonly available: boolean;
  render(req: TryOnRequest): Promise<Buffer>;
}

/** Error del servicio de imágenes. `permanent` = reintentar no sirve (clave mala, contenido bloqueado...). */
export class TryOnError extends Error {
  constructor(
    message: string,
    readonly permanent: boolean,
  ) {
    super(message);
  }
}

export type TryOnProviderName = 'none' | 'gemini' | 'openai';

export interface TryOnConfig {
  provider: TryOnProviderName;
  apiKey: string | null;
  model: string;
}

export const DEFAULT_TRYON_MODEL: Record<Exclude<TryOnProviderName, 'none'>, string> = {
  gemini: 'gemini-3-pro-image',
  openai: 'gpt-image-1',
};

/** Modelos antiguos que ya no se recomiendan: si estaban guardados se usa el actual. */
export const LEGACY_TRYON_MODELS = new Set(['gemini-2.5-flash-image', 'gemini-2.5-flash-image-preview']);

const ASPECTS: [string, number][] = [
  ['9:16', 9 / 16],
  ['2:3', 2 / 3],
  ['3:4', 3 / 4],
  ['4:5', 4 / 5],
  ['1:1', 1],
  ['5:4', 5 / 4],
  ['4:3', 4 / 3],
  ['3:2', 3 / 2],
  ['16:9', 16 / 9],
];

/** Proporción admitida más parecida a la de la foto, para que el resultado no la deforme. */
export const closestAspect = (width: number, height: number): string =>
  ASPECTS.reduce((best, a) => (Math.abs(Math.log(a[1] / (width / height))) < Math.abs(Math.log(best[1] / (width / height))) ? a : best))[0];

export const tryOnPrompt = (garments: { name: string; details?: string }[], extraPhotos = 0, description?: string) =>
  [
    'VIRTUAL TRY-ON PHOTO EDIT.',
    'Image 1 is the BASE PHOTO of a real person. Edit Image 1 so that this exact person is wearing the outfit described below.',
    extraPhotos
      ? `Images 2 to ${1 + extraPhotos} are extra photos of the SAME person: use them only to recognise their face, hair and body. Do not copy their pose, clothes or background.`
      : '',
    description ? `The person in Image 1: ${description}` : '',
    'IDENTITY (the most important rule): the result must be unmistakably the same person as in Image 1. Keep exactly the same face, facial features, expression, age, skin tone, hairstyle, hair colour, body shape and proportions. Do not beautify, slim, retouch, restyle or turn them into someone else.',
    'KEEP UNCHANGED: pose, camera angle, framing, lighting and background of Image 1. Change only the clothing.',
    'OUTFIT: the reference photos that follow show every garment, in this order:',
    garments.map((g, i) => `(${i + 1}) ${g.name}${g.details ? ` — ${g.details}` : ''}`).join('; ') + '.',
    'Reproduce each garment faithfully from its reference photo: same colour, pattern, fabric, cut, length, neckline, buttons, logos and details. Remove whatever the person was wearing that these pieces replace, and add nothing that is not listed (no extra layers, bags or accessories).',
    'If a garment falls outside the frame (for example trousers or shoes in a close-up), widen the shot downwards so the whole outfit is visible, keeping the body consistent with the person.',
    'OUTPUT: one single realistic photo of the person wearing the outfit, no text, logos or watermarks, no collage.',
  ]
    .filter(Boolean)
    .join(' ');

export class NoTryOn implements TryOnProvider {
  readonly name = 'none';
  readonly available = false;
  async render(): Promise<Buffer> {
    throw new TryOnError('El probador virtual no está configurado', true);
  }
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text.slice(0, 300) };
  }
}

const errorText = (body: unknown): string => {
  const b = body as { error?: { message?: string } | string; raw?: string };
  if (typeof b?.error === 'string') return b.error;
  return b?.error?.message ?? b?.raw ?? 'respuesta inesperada';
};

/** Las caídas y los límites de uso se reintentan; lo demás (clave, petición, contenido) no. */
async function failFrom(res: Response, who: string): Promise<never> {
  const body = await readJson(res);
  const transient = res.status === 429 || res.status >= 500 || res.status === 408;
  throw new TryOnError(`${who} (${res.status}): ${errorText(body).slice(0, 300)}`, !transient);
}

export class GeminiTryOn implements TryOnProvider {
  readonly name = 'gemini';
  readonly available = true;
  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly baseUrl = 'https://generativelanguage.googleapis.com/v1beta',
  ) {}

  async render({ person, references = [], description, garments }: TryOnRequest): Promise<Buffer> {
    const part = (b: Buffer) => ({ inlineData: { mimeType: 'image/jpeg', data: b.toString('base64') } });
    const meta = await sharp(person).metadata();
    const parts: object[] = [
      { text: tryOnPrompt(garments, references.length, description) },
      { text: 'Image 1 — BASE PHOTO of the person (edit this one):' },
      part(person),
      ...references.flatMap((r, i) => [{ text: `Image ${i + 2} — extra photo of the same person (identity reference only):` }, part(r)]),
      ...garments.flatMap((g, i) => [{ text: `Garment (${i + 1}) — ${g.name}:` }, part(g.image)]),
    ];
    const res = await fetch(`${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': this.apiKey },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          responseModalities: ['IMAGE', 'TEXT'],
          // Poca creatividad: queremos a la misma persona y las mismas prendas, no una versión "inspirada".
          temperature: 0.3,
          imageConfig: { aspectRatio: closestAspect(meta.width ?? 3, meta.height ?? 4) },
        },
      }),
      signal: AbortSignal.timeout(180_000),
    });
    if (!res.ok) await failFrom(res, 'Gemini');
    const body = (await res.json()) as {
      promptFeedback?: { blockReason?: string };
      candidates?: { finishReason?: string; content?: { parts?: { inlineData?: { data?: string }; inline_data?: { data?: string } }[] } }[];
    };
    if (body.promptFeedback?.blockReason) {
      throw new TryOnError(`Gemini bloqueó la petición (${body.promptFeedback.blockReason})`, true);
    }
    for (const c of body.candidates ?? []) {
      for (const p of c.content?.parts ?? []) {
        const data = p.inlineData?.data ?? p.inline_data?.data;
        if (data) return Buffer.from(data, 'base64');
      }
    }
    const reason = body.candidates?.[0]?.finishReason;
    // A veces el modelo contesta sin imagen; un segundo intento suele salir bien.
    throw new TryOnError(`Gemini no devolvió ninguna imagen${reason ? ` (${reason})` : ''}`, false);
  }
}

export class OpenAITryOn implements TryOnProvider {
  readonly name = 'openai';
  readonly available = true;
  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly baseUrl = 'https://api.openai.com/v1',
  ) {}

  async render({ person, references = [], description, garments }: TryOnRequest): Promise<Buffer> {
    const form = new FormData();
    form.set('model', this.model);
    form.set('prompt', tryOnPrompt(garments, references.length, description));
    form.set('size', '1024x1536');
    form.set('quality', 'medium');
    form.set('input_fidelity', 'high');
    form.append('image[]', new Blob([new Uint8Array(person)], { type: 'image/jpeg' }), 'person.jpg');
    references.forEach((r, i) => form.append('image[]', new Blob([new Uint8Array(r)], { type: 'image/jpeg' }), `reference${i}.jpg`));
    garments.forEach((g, i) => form.append('image[]', new Blob([new Uint8Array(g.image)], { type: 'image/jpeg' }), `garment${i}.jpg`));
    const res = await fetch(`${this.baseUrl}/images/edits`, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.apiKey}` },
      body: form,
      signal: AbortSignal.timeout(240_000),
    });
    if (!res.ok) await failFrom(res, 'OpenAI');
    const body = (await res.json()) as { data?: { b64_json?: string }[] };
    const data = body.data?.[0]?.b64_json;
    if (!data) throw new TryOnError('OpenAI no devolvió ninguna imagen', false);
    return Buffer.from(data, 'base64');
  }
}

export function createTryOn(cfg: TryOnConfig): TryOnProvider {
  if (cfg.provider === 'none' || !cfg.apiKey) return new NoTryOn();
  const model = cfg.model || DEFAULT_TRYON_MODEL[cfg.provider];
  return cfg.provider === 'gemini' ? new GeminiTryOn(cfg.apiKey, model) : new OpenAITryOn(cfg.apiKey, model);
}

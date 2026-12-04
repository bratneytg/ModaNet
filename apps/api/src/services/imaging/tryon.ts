/**
 * "Probador virtual": genera una imagen de la persona vistiendo las prendas de un outfit.
 * Se hace con un modelo de imágenes externo (Gemini o OpenAI); si no hay ninguno configurado
 * la función queda desactivada y la app sigue enseñando el outfit como siempre.
 */

export interface TryOnGarment {
  name: string;
  /** Imagen de la prenda (JPEG, fondo blanco). */
  image: Buffer;
}

export interface TryOnRequest {
  /** Foto de la persona (JPEG). */
  person: Buffer;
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
  gemini: 'gemini-2.5-flash-image',
  openai: 'gpt-image-1',
};

export const tryOnPrompt = (garmentNames: string[]) =>
  [
    'The first image is a photo of a real person. The following images are the clothes and accessories of an outfit:',
    garmentNames.map((n, i) => `${i + 1}. ${n}`).join('; ') + '.',
    'Edit the first photo so that this same person is wearing the complete outfit.',
    'Keep the face, hair, skin tone, body shape, pose, framing and background of the photo exactly as they are.',
    'Reproduce each garment faithfully (colour, pattern, cut and details). Replace any clothing they were wearing with these pieces.',
    'The result must be a realistic, natural photo with no text, logos or watermarks.',
  ].join(' ');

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

  async render({ person, garments }: TryOnRequest): Promise<Buffer> {
    const part = (b: Buffer) => ({ inlineData: { mimeType: 'image/jpeg', data: b.toString('base64') } });
    const res = await fetch(`${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': this.apiKey },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: tryOnPrompt(garments.map((g) => g.name)) }, part(person), ...garments.map((g) => part(g.image))],
          },
        ],
        generationConfig: { responseModalities: ['IMAGE', 'TEXT'] },
      }),
      signal: AbortSignal.timeout(150_000),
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

  async render({ person, garments }: TryOnRequest): Promise<Buffer> {
    const form = new FormData();
    form.set('model', this.model);
    form.set('prompt', tryOnPrompt(garments.map((g) => g.name)));
    form.set('size', '1024x1536');
    form.set('quality', 'medium');
    form.set('input_fidelity', 'high');
    form.append('image[]', new Blob([new Uint8Array(person)], { type: 'image/jpeg' }), 'person.jpg');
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

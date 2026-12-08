import { adviceSchema, appearanceSchema, type AdviceContent, type AppearanceProfile, type Gender } from '@modanet/shared';
import { AppError } from '../../lib/errors';
import { normalizeGarmentAnalysis } from './normalize';
import {
  adviceSystemPrompt,
  adviceTool,
  APPEARANCE_SYSTEM_PROMPT,
  appearanceTool,
  buildAdviceUserPrompt,
  buildOutfitUserPrompt,
  garmentSystemPrompt,
  garmentTool,
  garmentToolFor,
  isRisky,
  outfitSystemPrompt,
  outfitTool,
  outfitToolFor,
} from './prompts';
import { sanitizeOutfits } from './sanitize';
import { DEFAULT_LANG, type Lang } from '@modanet/shared';
import type { AdviceRequest, AIProvider, GarmentAnalysis, OutfitGenerationRequest, OutfitGenerationResult } from './types';

export interface ToolDefinition {
  name: string;
  description: string;
  input_schema: { type: 'object'; properties: Record<string, unknown>; required?: string[] };
}

export type ContentPart = { type: 'text'; text: string } | { type: 'image'; data: Buffer };

export interface ToolCallParams {
  model: string;
  system: string;
  tool: ToolDefinition;
  content: ContentPart[];
  maxTokens: number;
}

export interface ModelChoice {
  /** Modelo que lee las fotos de las prendas. */
  vision: string;
  /** Modelo que crea los outfits. */
  stylist: string;
}

/**
 * Base común de los proveedores con IA de verdad: los prompts, la validación y el saneado
 * son los mismos; cada proveedor sólo implementa cómo se llama a su API (callTool).
 */
export abstract class ToolCallingProvider implements AIProvider {
  abstract readonly name: string;
  readonly usesRealAi = true;

  constructor(protected readonly models: ModelChoice) {}

  /** Llama al modelo obligándole a responder con la herramienta indicada; devuelve sus argumentos. */
  protected abstract callTool(params: ToolCallParams): Promise<unknown>;

  get description() {
    return `${this.name}:${this.models.stylist}`;
  }

  async analyzeGarment(input: { image: Buffer; lang?: Lang }): Promise<GarmentAnalysis> {
    const lang = input.lang ?? DEFAULT_LANG;
    const raw = await this.callTool({
      model: this.models.vision,
      system: garmentSystemPrompt(lang),
      tool: garmentToolFor(lang),
      maxTokens: 1024,
      content: [
        { type: 'image', data: input.image },
        { type: 'text', text: 'Analiza esta prenda y guarda su ficha.' },
      ],
    });
    return normalizeGarmentAnalysis(raw);
  }

  async generateOutfits(req: OutfitGenerationRequest): Promise<OutfitGenerationResult> {
    const content: ContentPart[] = [];
    // Con el modelo de apariencia ya no hace falta mandar la foto en cada petición (ahorra coste).
    if (req.personalPhoto && !req.appearance) {
      content.push(
        { type: 'image', data: req.personalPhoto },
        { type: 'text', text: 'Esta es una foto mía, para que adaptes los outfits a mí.' },
      );
    }
    content.push({ type: 'text', text: buildOutfitUserPrompt(req) });
    const risky = isRisky(req.context);

    const raw = (await this.callTool({
      model: this.models.stylist,
      system: outfitSystemPrompt(req.lang, risky),
      tool: outfitToolFor(req.lang, risky),
      // La ficha de tensión añade texto por outfit.
      maxTokens: risky ? 6144 : 4096,
      content,
    })) as { outfits?: unknown; notes?: unknown } | null;

    const outfits = sanitizeOutfits(raw?.outfits, req);
    if (!outfits.length) {
      throw new AppError(502, 'ai_bad_output', 'No hemos conseguido crear outfits con tu armario. Inténtalo de nuevo.');
    }
    const warnings = Array.isArray(raw?.notes)
      ? raw.notes.filter((n): n is string => typeof n === 'string' && n.trim().length > 0).slice(0, 3)
      : [];
    return { outfits, warnings, source: 'ai', generator: this.description };
  }

  async analyzeAppearance(input: { images: { id: string; data: Buffer }[]; gender?: Gender | null }): Promise<AppearanceProfile> {
    const content: ContentPart[] = input.images.flatMap((img): ContentPart[] => [
      { type: 'text', text: `Photo id: ${img.id}` },
      { type: 'image', data: img.data },
    ]);
    const hint = input.gender && input.gender !== 'neutral' ? `Hint from the user: gender ${input.gender === 'female' ? 'female (woman)' : 'male (man)'}.` : '';
    content.push({ type: 'text', text: `Describe this person and call save_appearance. ${hint}`.trim() });
    const raw = await this.callTool({
      model: this.models.vision,
      system: APPEARANCE_SYSTEM_PROMPT,
      tool: appearanceTool,
      maxTokens: 1024,
      content,
    });
    const data = appearanceSchema.parse(raw ?? {});
    const ids = new Set(input.images.map((i) => i.id));
    return { ...data, bestPhotoId: data.bestPhotoId && ids.has(data.bestPhotoId) ? data.bestPhotoId : null };
  }

  async advise(req: AdviceRequest): Promise<AdviceContent> {
    const raw = await this.callTool({
      model: this.models.stylist,
      system: adviceSystemPrompt(req.lang),
      tool: adviceTool,
      maxTokens: 4096,
      content: [{ type: 'text', text: buildAdviceUserPrompt(req) }],
    });
    const data = adviceSchema.parse(raw ?? {});
    if (!data.clothing.length && !data.hair.length && !data.colors.best.length) {
      throw new AppError(502, 'ai_bad_output', 'No hemos podido preparar los consejos. Inténtalo de nuevo.');
    }
    return data;
  }
}

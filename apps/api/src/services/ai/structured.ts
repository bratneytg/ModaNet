import { AppError } from '../../lib/errors';
import { normalizeGarmentAnalysis } from './normalize';
import {
  buildOutfitUserPrompt,
  garmentSystemPrompt,
  garmentTool,
  garmentToolFor,
  outfitSystemPrompt,
  outfitTool,
  outfitToolFor,
} from './prompts';
import { sanitizeOutfits } from './sanitize';
import { DEFAULT_LANG, type Lang } from '@modanet/shared';
import type { AIProvider, GarmentAnalysis, OutfitGenerationRequest, OutfitGenerationResult } from './types';

export type ToolDefinition = typeof garmentTool | typeof outfitTool;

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
    if (req.personalPhoto) {
      content.push(
        { type: 'image', data: req.personalPhoto },
        { type: 'text', text: 'Esta es una foto mía, para que adaptes los outfits a mí.' },
      );
    }
    content.push({ type: 'text', text: buildOutfitUserPrompt(req) });

    const raw = (await this.callTool({
      model: this.models.stylist,
      system: outfitSystemPrompt(req.lang),
      tool: outfitToolFor(req.lang),
      maxTokens: 4096,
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
}

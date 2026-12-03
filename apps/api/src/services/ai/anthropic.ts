import Anthropic from '@anthropic-ai/sdk';
import { roleForCategory, type OutfitRole } from '@modanet/shared';
import { AppError } from '../../lib/errors';
import { normalizeGarmentAnalysis } from './normalize';
import {
  GARMENT_SYSTEM_PROMPT,
  OUTFIT_SYSTEM_PROMPT,
  buildOutfitUserPrompt,
  garmentTool,
  outfitTool,
} from './prompts';
import type {
  AIProvider,
  GarmentAnalysis,
  GeneratedOutfit,
  OutfitGenerationRequest,
  OutfitGenerationResult,
} from './types';

export interface AnthropicOptions {
  apiKey: string;
  visionModel: string;
  stylistModel: string;
}

/** Proveedor basado en Claude: visión para catalogar prendas y razonamiento para los outfits. */
export class AnthropicProvider implements AIProvider {
  readonly name = 'anthropic';
  readonly usesRealAi = true;
  private readonly client: Anthropic;

  constructor(private readonly opts: AnthropicOptions) {
    this.client = new Anthropic({ apiKey: opts.apiKey, maxRetries: 2, timeout: 90_000 });
  }

  /** Llama al modelo obligándole a responder con una herramienta concreta (salida JSON estructurada). */
  private async callTool(params: {
    model: string;
    system: string;
    tool: typeof garmentTool | typeof outfitTool;
    content: Anthropic.ContentBlockParam[];
    maxTokens: number;
  }): Promise<unknown> {
    const message = await this.client.messages.create({
      model: params.model,
      max_tokens: params.maxTokens,
      system: params.system,
      tools: [params.tool],
      tool_choice: { type: 'tool', name: params.tool.name },
      messages: [{ role: 'user', content: params.content }],
    });
    const block = message.content.find((b) => b.type === 'tool_use');
    if (!block || block.type !== 'tool_use') {
      throw new AppError(502, 'ai_bad_output', 'La IA no devolvió una respuesta válida');
    }
    return block.input;
  }

  async analyzeGarment(input: { image: Buffer }): Promise<GarmentAnalysis> {
    const raw = await this.callTool({
      model: this.opts.visionModel,
      system: GARMENT_SYSTEM_PROMPT,
      tool: garmentTool,
      maxTokens: 1024,
      content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: input.image.toString('base64') } },
        { type: 'text', text: 'Analiza esta prenda y guarda su ficha.' },
      ],
    });
    return normalizeGarmentAnalysis(raw);
  }

  async generateOutfits(req: OutfitGenerationRequest): Promise<OutfitGenerationResult> {
    const content: Anthropic.ContentBlockParam[] = [];
    if (req.personalPhoto) {
      content.push(
        {
          type: 'image',
          source: { type: 'base64', media_type: 'image/jpeg', data: req.personalPhoto.toString('base64') },
        },
        { type: 'text', text: 'Esta es una foto mía, para que adaptes los outfits a mí.' },
      );
    }
    content.push({ type: 'text', text: buildOutfitUserPrompt(req) });

    const raw = (await this.callTool({
      model: this.opts.stylistModel,
      system: OUTFIT_SYSTEM_PROMPT,
      tool: outfitTool,
      maxTokens: 4096,
      content,
    })) as { outfits?: unknown; notes?: unknown };

    const outfits = sanitizeOutfits(raw.outfits, req);
    if (!outfits.length) {
      throw new AppError(502, 'ai_bad_output', 'La IA no propuso ningún outfit válido con tu armario');
    }
    const warnings = Array.isArray(raw.notes)
      ? raw.notes.filter((n): n is string => typeof n === 'string' && n.trim().length > 0).slice(0, 3)
      : [];
    return { outfits, warnings, source: 'ai', generator: `anthropic:${this.opts.stylistModel}` };
  }
}

/** No nos fiamos de la salida: sólo ids del armario, sin repetir, con un rol coherente. */
export function sanitizeOutfits(raw: unknown, req: OutfitGenerationRequest): GeneratedOutfit[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map(req.wardrobe.map((g) => [g.id, g]));
  const result: GeneratedOutfit[] = [];

  for (const o of raw.slice(0, req.count)) {
    if (!o || typeof o !== 'object') continue;
    const r = o as Record<string, unknown>;
    const seen = new Set<string>();
    const items: { garmentId: string; role: OutfitRole }[] = [];
    for (const it of Array.isArray(r.items) ? r.items : []) {
      const id = (it as { garment_id?: unknown })?.garment_id;
      if (typeof id !== 'string' || seen.has(id)) continue;
      const garment = byId.get(id);
      if (!garment) continue;
      seen.add(id);
      // El rol se deduce de la categoría real de la prenda, no de lo que diga el modelo.
      items.push({ garmentId: id, role: roleForCategory(garment.category) });
    }
    for (const anchor of req.anchorIds) {
      if (!seen.has(anchor) && byId.has(anchor)) {
        items.push({ garmentId: anchor, role: roleForCategory(byId.get(anchor)!.category) });
        seen.add(anchor);
      }
    }
    if (items.length < 2) continue;
    result.push({
      title: typeof r.title === 'string' && r.title.trim() ? r.title.trim().slice(0, 80) : `Outfit ${result.length + 1}`,
      description: typeof r.description === 'string' ? r.description.trim().slice(0, 1000) : '',
      tips: typeof r.tips === 'string' && r.tips.trim() ? r.tips.trim().slice(0, 400) : null,
      items,
    });
  }
  return result;
}

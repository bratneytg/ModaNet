import Anthropic from '@anthropic-ai/sdk';
import { AppError } from '../../lib/errors';
import { ToolCallingProvider, type ModelChoice, type ToolCallParams } from './structured';

export { sanitizeOutfits } from './sanitize';

/** Claude (Anthropic): visión para catalogar prendas y razonamiento para los outfits. */
export class AnthropicProvider extends ToolCallingProvider {
  readonly name = 'anthropic';
  private readonly client: Anthropic;

  constructor(apiKey: string, models: ModelChoice) {
    super(models);
    this.client = new Anthropic({ apiKey, maxRetries: 2, timeout: 90_000 });
  }

  protected async callTool(p: ToolCallParams): Promise<unknown> {
    const content: Anthropic.ContentBlockParam[] = p.content.map((c) =>
      c.type === 'text'
        ? { type: 'text', text: c.text }
        : { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: c.data.toString('base64') } },
    );
    const message = await this.client.messages.create({
      model: p.model,
      max_tokens: p.maxTokens,
      system: p.system,
      tools: [p.tool],
      tool_choice: { type: 'tool', name: p.tool.name },
      messages: [{ role: 'user', content }],
    });
    const block = message.content.find((b) => b.type === 'tool_use');
    if (!block || block.type !== 'tool_use') {
      throw new AppError(502, 'ai_bad_output', 'No hemos recibido una respuesta válida. Inténtalo de nuevo.');
    }
    return block.input;
  }
}

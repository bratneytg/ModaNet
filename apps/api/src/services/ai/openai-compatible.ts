import { AppError } from '../../lib/errors';
import { ToolCallingProvider, type ModelChoice, type ToolCallParams } from './structured';

/**
 * Cualquier API compatible con la de OpenAI (chat/completions con herramientas e imágenes):
 *  - OpenAI ............ https://api.openai.com/v1
 *  - Google Gemini ..... https://generativelanguage.googleapis.com/v1beta/openai
 *  - OpenRouter ........ https://openrouter.ai/api/v1
 *  - Ollama (local) .... http://localhost:11434/v1
 */
export class OpenAICompatibleProvider extends ToolCallingProvider {
  readonly name = 'openai';
  private readonly baseUrl: string;

  constructor(
    private readonly apiKey: string,
    baseUrl: string,
    models: ModelChoice,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    super(models);
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  get description() {
    return `openai:${new URL(this.baseUrl).host}:${this.models.stylist}`;
  }

  protected async callTool(p: ToolCallParams): Promise<unknown> {
    const content = p.content.map((c) =>
      c.type === 'text'
        ? { type: 'text', text: c.text }
        : { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${c.data.toString('base64')}` } },
    );
    const body: Record<string, unknown> = {
      model: p.model,
      messages: [
        { role: 'system', content: p.system },
        { role: 'user', content },
      ],
      tools: [
        { type: 'function', function: { name: p.tool.name, description: p.tool.description, parameters: p.tool.input_schema } },
      ],
      tool_choice: { type: 'function', function: { name: p.tool.name } },
      max_tokens: p.maxTokens,
    };

    let res = await this.post(body);
    // Algunos modelos nuevos de OpenAI sólo aceptan max_completion_tokens.
    if (res.status === 400 && /max_completion_tokens/.test(res.text)) {
      delete body.max_tokens;
      body.max_completion_tokens = p.maxTokens;
      res = await this.post(body);
    }
    if (res.status < 200 || res.status >= 300) {
      throw new AppError(502, 'ai_error', `La API de IA respondió ${res.status}: ${res.text.slice(0, 200)}`);
    }

    const data = JSON.parse(res.text) as {
      choices?: { message?: { content?: string | null; tool_calls?: { function?: { arguments?: string } }[] } }[];
    };
    const message = data.choices?.[0]?.message;
    const args = message?.tool_calls?.[0]?.function?.arguments ?? message?.content;
    if (!args) throw new AppError(502, 'ai_bad_output', 'No hemos recibido una respuesta válida. Inténtalo de nuevo.');
    return parseJsonLoose(args);
  }

  private async post(body: unknown) {
    const res = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90_000),
    });
    return { status: res.status, text: await res.text() };
  }
}

/** Acepta JSON puro o envuelto en ```json … ``` (algunos modelos lo devuelven así si ignoran la herramienta). */
export function parseJsonLoose(text: string): unknown {
  const trimmed = text.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1]! : trimmed.slice(trimmed.indexOf('{'), trimmed.lastIndexOf('}') + 1);
  try {
    return JSON.parse(candidate);
  } catch {
    throw new AppError(502, 'ai_bad_output', 'No hemos recibido una respuesta válida. Inténtalo de nuevo.');
  }
}

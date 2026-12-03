import type { AiSettings } from '../settings';
import { AnthropicProvider } from './anthropic';
import { OpenAICompatibleProvider } from './openai-compatible';
import { RulesProvider } from './rules';
import type { AIProvider } from './types';

export * from './types';
export { buildRuleOutfits } from './rules';

/**
 * Crea el proveedor de IA según los ajustes (.env + panel de control).
 * Si falta la clave del proveedor elegido se usan las reglas básicas y se avisa en `warning`.
 */
export function createAI(ai: AiSettings): { provider: AIProvider; warning: string | null } {
  const models = { vision: ai.visionModel, stylist: ai.stylistModel };
  if (ai.provider === 'anthropic') {
    if (ai.anthropicApiKey) return { provider: new AnthropicProvider(ai.anthropicApiKey, models), warning: null };
    return { provider: new RulesProvider(), warning: 'Falta la clave de Anthropic: se usan reglas básicas.' };
  }
  if (ai.provider === 'openai') {
    // Ollama en local no necesita clave; el resto sí.
    const local = /localhost|127\.0\.0\.1|host\.docker\.internal|192\.168\./.test(ai.openaiBaseUrl);
    if (ai.openaiApiKey || local) {
      return { provider: new OpenAICompatibleProvider(ai.openaiApiKey ?? '', ai.openaiBaseUrl, models), warning: null };
    }
    return { provider: new RulesProvider(), warning: 'Falta la clave de la API compatible con OpenAI: se usan reglas básicas.' };
  }
  return { provider: new RulesProvider(), warning: null };
}

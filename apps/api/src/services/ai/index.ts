import type { AppConfig } from '../../config/env';
import { AnthropicProvider } from './anthropic';
import { RulesProvider } from './rules';
import type { AIProvider } from './types';

export * from './types';
export { buildRuleOutfits } from './rules';

export function createAI(config: AppConfig): AIProvider {
  const wantsAnthropic =
    config.AI_PROVIDER === 'anthropic' || (config.AI_PROVIDER === 'auto' && Boolean(config.ANTHROPIC_API_KEY));
  if (wantsAnthropic) {
    return new AnthropicProvider({
      apiKey: config.ANTHROPIC_API_KEY!,
      visionModel: config.AI_MODEL_VISION,
      stylistModel: config.AI_MODEL_STYLIST,
    });
  }
  return new RulesProvider();
}

import { Provider } from '@/lib/provider-types';
import { geminiProvider } from '@/lib/providers/gemini';

// Provider registry. Add new providers here when they are ready.
const providers: Record<string, Provider> = {
  gemini: geminiProvider,
};

export const DEFAULT_PROVIDER_ID = 'gemini';

export function getProvider(id: string = DEFAULT_PROVIDER_ID): Provider {
  const provider = providers[id];
  if (!provider) throw new Error(`Unknown provider: ${id}`);
  return provider;
}

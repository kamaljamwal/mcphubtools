import type { LLMProvider, ProviderName } from "./types";
import { createAnthropicProvider } from "./anthropic";
import { createBedrockProvider } from "./bedrock";
import { createGeminiProvider } from "./gemini";
import { createOllamaProvider } from "./ollama";

export function createProvider(provider: ProviderName, model: string): LLMProvider {
  switch (provider) {
    case "anthropic": return createAnthropicProvider(model);
    case "bedrock":   return createBedrockProvider(model);
    case "gemini":    return createGeminiProvider(model);
    case "ollama":    return createOllamaProvider(model);
    default:          throw new Error(`Unknown provider: ${provider}`);
  }
}

export * from "./types";

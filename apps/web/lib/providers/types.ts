export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

// Normalized message format (Anthropic-shaped, converted per provider)
export type ContentBlock =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }
  | { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean };

export interface NormalizedMessage {
  role: "user" | "assistant";
  content: string | ContentBlock[];
}

export interface LLMResponse {
  text: string;
  toolCalls: ToolCall[];
  stopReason: "end_turn" | "tool_use";
}

export interface LLMProvider {
  chat(params: {
    messages: NormalizedMessage[];
    tools: ToolDefinition[];
    system: string;
    maxTokens?: number;
  }): Promise<LLMResponse>;
}

export type ProviderName = "anthropic" | "bedrock" | "gemini" | "ollama";

export interface ModelOption {
  id: string;
  label: string;
}

export interface ProviderConfig {
  name: ProviderName;
  label: string;
  models: ModelOption[];
  envKeys: string[];
}

export const PROVIDER_CONFIGS: ProviderConfig[] = [
  {
    name: "anthropic",
    label: "Anthropic",
    models: [
      { id: "claude-sonnet-4-6", label: "Claude Sonnet 4.6" },
      { id: "claude-opus-4-8", label: "Claude Opus 4.8" },
      { id: "claude-haiku-4-5-20251001", label: "Claude Haiku 4.5" },
    ],
    envKeys: ["ANTHROPIC_API_KEY"],
  },
  {
    name: "bedrock",
    label: "AWS Bedrock",
    models: [
      { id: "anthropic.claude-3-5-sonnet-20241022-v2:0", label: "Claude 3.5 Sonnet" },
      { id: "anthropic.claude-3-haiku-20240307-v1:0", label: "Claude 3 Haiku" },
      { id: "amazon.nova-pro-v1:0", label: "Amazon Nova Pro" },
      { id: "amazon.nova-lite-v1:0", label: "Amazon Nova Lite" },
      { id: "meta.llama3-70b-instruct-v1:0", label: "Meta Llama 3 70B" },
    ],
    envKeys: ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_REGION"],
  },
  {
    name: "gemini",
    label: "Google Gemini",
    models: [
      { id: "gemini-2.0-flash", label: "Gemini 2.0 Flash" },
      { id: "gemini-1.5-pro", label: "Gemini 1.5 Pro" },
      { id: "gemini-1.5-flash", label: "Gemini 1.5 Flash" },
    ],
    envKeys: ["GEMINI_API_KEY"],
  },
  {
    name: "ollama",
    label: "Ollama (local)",
    models: [
      { id: "llama3.1", label: "Llama 3.1" },
      { id: "llama3.1:70b", label: "Llama 3.1 70B" },
      { id: "mistral", label: "Mistral" },
      { id: "qwen2.5", label: "Qwen 2.5" },
      { id: "deepseek-r1", label: "DeepSeek R1" },
    ],
    envKeys: ["OLLAMA_BASE_URL"],
  },
];

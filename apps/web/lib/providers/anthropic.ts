import Anthropic from "@anthropic-ai/sdk";
import type { LLMProvider, LLMResponse, NormalizedMessage, ToolDefinition } from "./types";

export class AnthropicProvider implements LLMProvider {
  private client: Anthropic;

  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey });
  }

  async chat({
    messages,
    tools,
    system,
    maxTokens = 4096,
  }: {
    messages: NormalizedMessage[];
    tools: ToolDefinition[];
    system: string;
    maxTokens?: number;
  }): Promise<LLMResponse> {
    const anthropicTools: Anthropic.Tool[] = tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.inputSchema as Anthropic.Tool["input_schema"],
    }));

    const response = await this.client.messages.create({
      model: (this.client as unknown as { _model: string })._model ?? "claude-sonnet-4-6",
      max_tokens: maxTokens,
      system,
      tools: anthropicTools.length > 0 ? anthropicTools : undefined,
      messages: messages as Anthropic.MessageParam[],
    });

    let text = "";
    const toolCalls = [];

    for (const block of response.content) {
      if (block.type === "text") text += block.text;
      else if (block.type === "tool_use") {
        toolCalls.push({ id: block.id, name: block.name, input: block.input as Record<string, unknown> });
      }
    }

    return {
      text,
      toolCalls,
      stopReason: response.stop_reason === "tool_use" ? "tool_use" : "end_turn",
    };
  }
}

export function createAnthropicProvider(model: string): LLMProvider {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set");

  // Attach model to client via a wrapper
  const provider = new AnthropicProvider(apiKey);
  const client = new Anthropic({ apiKey });

  return {
    async chat(params) {
      const anthropicTools: Anthropic.Tool[] = params.tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.inputSchema as Anthropic.Tool["input_schema"],
      }));

      const response = await client.messages.create({
        model,
        max_tokens: params.maxTokens ?? 4096,
        system: params.system,
        tools: anthropicTools.length > 0 ? anthropicTools : undefined,
        messages: params.messages as Anthropic.MessageParam[],
      });

      let text = "";
      const toolCalls = [];
      for (const block of response.content) {
        if (block.type === "text") text += block.text;
        else if (block.type === "tool_use") {
          toolCalls.push({ id: block.id, name: block.name, input: block.input as Record<string, unknown> });
        }
      }

      return {
        text,
        toolCalls,
        stopReason: response.stop_reason === "tool_use" ? "tool_use" : "end_turn",
      };
    },
  };
}

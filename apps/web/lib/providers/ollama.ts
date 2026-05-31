import type { LLMProvider, LLMResponse, NormalizedMessage, ToolDefinition } from "./types";

// Ollama exposes an OpenAI-compatible API at /v1/chat/completions
interface OAIMessage {
  role: string;
  content: string | null;
  tool_calls?: Array<{ id: string; type: "function"; function: { name: string; arguments: string } }>;
  tool_call_id?: string;
  name?: string;
}

interface OAITool {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

function toOAIMessages(messages: NormalizedMessage[]): OAIMessage[] {
  const result: OAIMessage[] = [];

  for (const msg of messages) {
    if (typeof msg.content === "string") {
      result.push({ role: msg.role, content: msg.content });
      continue;
    }

    const textParts = msg.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
    const toolUseParts = msg.content.filter((b) => b.type === "tool_use");
    const toolResultParts = msg.content.filter((b) => b.type === "tool_result");

    if (toolResultParts.length > 0) {
      for (const block of toolResultParts) {
        if (block.type !== "tool_result") continue;
        result.push({
          role: "tool",
          content: block.content,
          tool_call_id: block.tool_use_id,
        });
      }
      continue;
    }

    if (toolUseParts.length > 0) {
      result.push({
        role: "assistant",
        content: textParts || null,
        tool_calls: toolUseParts
          .filter((b) => b.type === "tool_use")
          .map((b) => {
            if (b.type !== "tool_use") throw new Error("unreachable");
            return {
              id: b.id,
              type: "function" as const,
              function: { name: b.name, arguments: JSON.stringify(b.input) },
            };
          }),
      });
    } else {
      result.push({ role: msg.role, content: textParts });
    }
  }

  return result;
}

export function createOllamaProvider(model: string): LLMProvider {
  const baseUrl = (process.env.OLLAMA_BASE_URL ?? "http://ollama:11434").replace(/\/$/, "");

  return {
    async chat({ messages, tools, system, maxTokens = 4096 }) {
      const oaiTools: OAITool[] = tools.map((t) => ({
        type: "function",
        function: {
          name: t.name,
          description: t.description,
          parameters: t.inputSchema as Record<string, unknown>,
        },
      }));

      const allMessages: OAIMessage[] = [
        { role: "system", content: system },
        ...toOAIMessages(messages),
      ];

      const body: Record<string, unknown> = {
        model,
        messages: allMessages,
        max_tokens: maxTokens,
        stream: false,
      };

      if (oaiTools.length > 0) {
        body.tools = oaiTools;
        body.tool_choice = "auto";
      }

      const res = await fetch(`${baseUrl}/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const err = await res.text();
        throw new Error(`Ollama error ${res.status}: ${err}`);
      }

      const data = await res.json() as {
        choices: Array<{
          message: OAIMessage;
          finish_reason: string;
        }>;
      };

      const choice = data.choices[0];
      const text = choice.message.content ?? "";
      const toolCalls = (choice.message.tool_calls ?? []).map((tc) => ({
        id: tc.id,
        name: tc.function.name,
        input: JSON.parse(tc.function.arguments) as Record<string, unknown>,
      }));

      return {
        text,
        toolCalls,
        stopReason: choice.finish_reason === "tool_calls" ? "tool_use" : "end_turn",
      };
    },
  };
}

export async function listOllamaModels(): Promise<string[]> {
  const baseUrl = (process.env.OLLAMA_BASE_URL ?? "http://ollama:11434").replace(/\/$/, "");
  try {
    const res = await fetch(`${baseUrl}/api/tags`);
    if (!res.ok) return [];
    const data = await res.json() as { models: Array<{ name: string }> };
    return data.models.map((m) => m.name);
  } catch {
    return [];
  }
}

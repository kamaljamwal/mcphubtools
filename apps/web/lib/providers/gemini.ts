import {
  GoogleGenerativeAI,
  type FunctionDeclaration,
  type Content,
  type Part,
  type Tool as GeminiTool,
  SchemaType,
} from "@google/generative-ai";
import type { LLMProvider, LLMResponse, NormalizedMessage, ToolDefinition } from "./types";

function toGeminiContents(messages: NormalizedMessage[]): Content[] {
  const contents: Content[] = [];

  for (const msg of messages) {
    const role = msg.role === "assistant" ? "model" : "user";
    const parts: Part[] = [];

    if (typeof msg.content === "string") {
      parts.push({ text: msg.content });
    } else {
      for (const block of msg.content) {
        if (block.type === "text") {
          parts.push({ text: block.text });
        } else if (block.type === "tool_use") {
          parts.push({
            functionCall: { name: block.name, args: block.input },
          });
        } else if (block.type === "tool_result") {
          // Gemini expects functionResponse in a user turn
          parts.push({
            functionResponse: {
              name: block.tool_use_id, // we store name in tool_use_id for Gemini
              response: { result: block.content },
            },
          });
        }
      }
    }

    if (parts.length > 0) {
      contents.push({ role, parts });
    }
  }

  return contents;
}

function toGeminiTools(tools: ToolDefinition[]): GeminiTool[] {
  if (tools.length === 0) return [];

  // Cast via unknown — Gemini's FunctionDeclarationSchema has strict required
  // fields (properties, etc.) that our generic inputSchema satisfies at runtime.
  const declarations = tools.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: {
      type: SchemaType.OBJECT,
      ...(t.inputSchema as object),
    },
  })) as unknown as FunctionDeclaration[];

  return [{ functionDeclarations: declarations }];
}

export function createGeminiProvider(model: string): LLMProvider {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set");

  const genAI = new GoogleGenerativeAI(apiKey);

  return {
    async chat({ messages, tools, system, maxTokens = 4096 }) {
      const geminiModel = genAI.getGenerativeModel({
        model,
        systemInstruction: system,
        generationConfig: { maxOutputTokens: maxTokens },
        tools: toGeminiTools(tools),
      });

      const contents = toGeminiContents(messages);
      const result = await geminiModel.generateContent({ contents });
      const response = result.response;

      let text = "";
      const toolCalls = [];

      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.text) {
          text += part.text;
        } else if (part.functionCall) {
          toolCalls.push({
            id: part.functionCall.name, // Gemini has no id; use name as id
            name: part.functionCall.name,
            input: (part.functionCall.args ?? {}) as Record<string, unknown>,
          });
        }
      }

      const finishReason = response.candidates?.[0]?.finishReason;
      return {
        text,
        toolCalls,
        stopReason: finishReason === "STOP" && toolCalls.length === 0 ? "end_turn" : toolCalls.length > 0 ? "tool_use" : "end_turn",
      };
    },
  };
}

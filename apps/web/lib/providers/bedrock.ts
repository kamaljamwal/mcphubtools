import {
  BedrockRuntimeClient,
  ConverseCommand,
  type Message,
  type Tool,
  type ContentBlock,
  type ToolResultContentBlock,
} from "@aws-sdk/client-bedrock-runtime";
import type {
  LLMProvider,
  LLMResponse,
  NormalizedMessage,
  ToolDefinition,
  ContentBlock as NormalizedBlock,
} from "./types";

function toBedrockMessages(messages: NormalizedMessage[]): Message[] {
  return messages.map((m) => {
    if (typeof m.content === "string") {
      return { role: m.role, content: [{ text: m.content }] };
    }

    const content: ContentBlock[] = [];
    for (const block of m.content) {
      if (block.type === "text") {
        content.push({ text: block.text });
      } else if (block.type === "tool_use") {
        content.push({
          toolUse: {
            toolUseId: block.id,
            name: block.name,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            input: block.input as any,
          },
        });
      } else if (block.type === "tool_result") {
        const resultContent: ToolResultContentBlock[] = [{ text: block.content }];
        content.push({
          toolResult: {
            toolUseId: block.tool_use_id,
            content: resultContent,
            status: block.is_error ? "error" : "success",
          },
        });
      }
    }

    return { role: m.role, content };
  });
}

export function createBedrockProvider(model: string): LLMProvider {
  const region = process.env.AWS_REGION ?? "us-east-1";
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;

  if (!accessKeyId || !secretAccessKey) {
    throw new Error("AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY must be set");
  }

  const client = new BedrockRuntimeClient({
    region,
    credentials: { accessKeyId, secretAccessKey },
  });

  return {
    async chat({ messages, tools, system, maxTokens = 4096 }) {
      // Bedrock Tool is a discriminated union with a required $unknown member;
      // cast via unknown to satisfy the type checker at the boundary.
      const bedrockTools = tools.map((t) => ({
        toolSpec: {
          name: t.name,
          description: t.description,
          inputSchema: { json: t.inputSchema },
        },
      })) as unknown as Tool[];

      const command = new ConverseCommand({
        modelId: model,
        system: [{ text: system }],
        messages: toBedrockMessages(messages),
        toolConfig: bedrockTools.length > 0 ? { tools: bedrockTools } : undefined,
        inferenceConfig: { maxTokens },
      });

      const response = await client.send(command);
      const output = response.output?.message;

      let text = "";
      const toolCalls = [];

      for (const block of output?.content ?? []) {
        if ("text" in block && block.text) {
          text += block.text;
        } else if ("toolUse" in block && block.toolUse) {
          toolCalls.push({
            id: block.toolUse.toolUseId ?? crypto.randomUUID(),
            name: block.toolUse.name ?? "",
            input: (block.toolUse.input ?? {}) as Record<string, unknown>,
          });
        }
      }

      return {
        text,
        toolCalls,
        stopReason: response.stopReason === "tool_use" ? "tool_use" : "end_turn",
      };
    },
  };
}

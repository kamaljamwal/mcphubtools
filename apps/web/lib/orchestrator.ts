import { getAllTools, callTool } from "./mcp-client";
import { createProvider } from "./providers/index";
import type { ProviderName, NormalizedMessage, ContentBlock } from "./providers/types";

const SYSTEM_PROMPT = (filePaths: string[]) => `You are an intelligent assistant that processes files and answers questions using specialized tools.

Available tool categories:
- excel__*    : Read, write, query and analyze Excel/CSV files
- pptx__*     : Create and modify PowerPoint presentations
- database__* : Query and manage a PostgreSQL database
- browser__*  : Web scraping, screenshots, and browser automation
- pdf__*      : Read, create, and merge PDF files

Uploaded files available at: ${filePaths.length > 0 ? filePaths.join(", ") : "none"}

When asked to process files or perform tasks, use the most appropriate tool(s). You may chain multiple tools together for complex tasks. Always explain what you are doing before each tool call.`;

export async function* runOrchestration(
  prompt: string,
  filePaths: string[],
  providerName: ProviderName,
  model: string
): AsyncGenerator<string> {
  const provider = createProvider(providerName, model);
  const mcpTools = await getAllTools();

  const tools = mcpTools.map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: t.inputSchema,
  }));

  const toolMap = new Map(mcpTools.map((t) => [t.name, t]));

  yield `**Model:** ${providerName} / ${model}\n\n`;

  const messages: NormalizedMessage[] = [
    { role: "user", content: prompt },
  ];

  let continueLoop = true;

  while (continueLoop) {
    const response = await provider.chat({
      messages,
      tools,
      system: SYSTEM_PROMPT(filePaths),
    });

    if (response.text) {
      yield response.text;
    }

    if (response.stopReason === "end_turn" || response.toolCalls.length === 0) {
      continueLoop = false;
      break;
    }

    // Build assistant turn with text + tool_use blocks
    const assistantContent: ContentBlock[] = [];
    if (response.text) assistantContent.push({ type: "text", text: response.text });
    for (const tc of response.toolCalls) {
      assistantContent.push({ type: "tool_use", id: tc.id, name: tc.name, input: tc.input });
    }
    messages.push({ role: "assistant", content: assistantContent });

    // Execute all tool calls and collect results
    const toolResultBlocks: ContentBlock[] = [];

    for (const tc of response.toolCalls) {
      const mcpTool = toolMap.get(tc.name);
      if (!mcpTool) {
        yield `\n**Unknown tool:** \`${tc.name}\`\n`;
        toolResultBlocks.push({
          type: "tool_result",
          tool_use_id: tc.id,
          content: `Error: tool "${tc.name}" not found`,
          is_error: true,
        });
        continue;
      }

      const [, toolName] = tc.name.split("__");
      yield `\n**Calling:** \`${tc.name}\`\n`;

      try {
        const result = await callTool(mcpTool.serverUrl, toolName, tc.input);
        const resultStr = JSON.stringify(result);

        // Detect any output files written to /outputs and emit download links
        const outputPaths = resultStr.match(/\/outputs\/([^"'\s\\]+)/g);
        if (outputPaths) {
          for (const p of outputPaths) {
            const filename = p.split("/").pop()!;
            yield `\n%%DOWNLOAD%%${filename}%%\n`;
          }
        }

        yield `**Done.**\n`;
        toolResultBlocks.push({
          type: "tool_result",
          tool_use_id: tc.id,
          content: resultStr,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        yield `**Tool error:** ${msg}\n`;
        toolResultBlocks.push({
          type: "tool_result",
          tool_use_id: tc.id,
          content: `Error: ${msg}`,
          is_error: true,
        });
      }
    }

    messages.push({ role: "user", content: toolResultBlocks });
  }
}

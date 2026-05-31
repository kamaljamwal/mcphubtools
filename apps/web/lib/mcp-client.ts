import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";

export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  serverName: string;
  serverUrl: string;
}

const SERVER_CONFIGS = [
  { name: "excel",    url: process.env.MCP_EXCEL_URL! },
  { name: "pptx",     url: process.env.MCP_PPTX_URL! },
  { name: "database", url: process.env.MCP_DATABASE_URL! },
  { name: "browser",  url: process.env.MCP_BROWSER_URL! },
  { name: "pdf",      url: process.env.MCP_PDF_URL! },
  { name: "chart",    url: process.env.MCP_CHART_URL! },
  { name: "http",     url: process.env.MCP_HTTP_CLIENT_URL! },
  { name: "code",     url: process.env.MCP_CODE_URL! },
  { name: "vector",   url: process.env.MCP_VECTOR_URL! },
  { name: "s3",       url: process.env.MCP_S3_URL! },
  { name: "diagram",  url: process.env.MCP_FLOW_URL! },
];

export async function getAllTools(): Promise<McpTool[]> {
  const allTools: McpTool[] = [];

  await Promise.allSettled(
    SERVER_CONFIGS.map(async ({ name, url }) => {
      try {
        const client = new Client({ name: "hub-client", version: "1.0.0" });
        const transport = new SSEClientTransport(new URL(`${url}/sse`));
        await client.connect(transport);
        const { tools } = await client.listTools();
        await client.close();

        for (const tool of tools) {
          allTools.push({
            name: `${name}__${tool.name}`,
            description: `[${name.toUpperCase()}] ${tool.description}`,
            inputSchema: tool.inputSchema as Record<string, unknown>,
            serverName: name,
            serverUrl: url,
          });
        }
      } catch (err) {
        console.warn(`MCP server "${name}" at ${url} unavailable:`, err);
      }
    })
  );

  return allTools;
}

export async function callTool(
  serverUrl: string,
  toolName: string,
  args: Record<string, unknown>
): Promise<unknown> {
  const client = new Client({ name: "hub-client", version: "1.0.0" });
  const transport = new SSEClientTransport(new URL(`${serverUrl}/sse`));
  await client.connect(transport);
  const result = await client.callTool({ name: toolName, arguments: args });
  await client.close();
  return result;
}

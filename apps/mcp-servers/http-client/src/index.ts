import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { z } from "zod";

const PORT = parseInt(process.env.PORT ?? "8007");

// Block internal/private addresses to prevent SSRF
const BLOCKED = /^(localhost|127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|::1|fd|fc)/i;
function isSafeUrl(url: string): boolean {
  try {
    const { hostname } = new URL(url);
    return !BLOCKED.test(hostname);
  } catch { return false; }
}

async function doRequest(
  method: string,
  url: string,
  headers: Record<string, string>,
  body?: string
): Promise<{ status: number; headers: Record<string, string>; body: string }> {
  if (!isSafeUrl(url)) throw new Error(`Blocked URL (private/loopback): ${url}`);

  const res = await fetch(url, {
    method,
    headers,
    body: body && method !== "GET" && method !== "HEAD" ? body : undefined,
    signal: AbortSignal.timeout(30_000),
  });

  const resHeaders: Record<string, string> = {};
  res.headers.forEach((v, k) => { resHeaders[k] = v; });

  const text = await res.text();
  return { status: res.status, headers: resHeaders, body: text };
}

const server = new McpServer({ name: "http-client-mcp", version: "1.0.0" });

const commonParams = {
  url: z.string().url().describe("Full URL to call"),
  headers: z.record(z.string()).optional().describe("Request headers as key-value pairs"),
};

server.tool("http_get", "Send an HTTP GET request and return the response",
  { ...commonParams },
  async ({ url, headers }) => {
    const r = await doRequest("GET", url, headers ?? {});
    return { content: [{ type: "text", text: JSON.stringify(r, null, 2) }] };
  }
);

server.tool("http_post", "Send an HTTP POST request with a JSON or text body",
  { ...commonParams, body: z.string().describe("Request body (JSON string or plain text)"),
    content_type: z.string().optional().default("application/json") },
  async ({ url, headers, body, content_type }) => {
    const r = await doRequest("POST", url, { "Content-Type": content_type, ...headers }, body);
    return { content: [{ type: "text", text: JSON.stringify(r, null, 2) }] };
  }
);

server.tool("http_put", "Send an HTTP PUT request",
  { ...commonParams, body: z.string(), content_type: z.string().optional().default("application/json") },
  async ({ url, headers, body, content_type }) => {
    const r = await doRequest("PUT", url, { "Content-Type": content_type, ...headers }, body);
    return { content: [{ type: "text", text: JSON.stringify(r, null, 2) }] };
  }
);

server.tool("http_delete", "Send an HTTP DELETE request",
  { ...commonParams },
  async ({ url, headers }) => {
    const r = await doRequest("DELETE", url, headers ?? {});
    return { content: [{ type: "text", text: JSON.stringify(r, null, 2) }] };
  }
);

server.tool("http_request", "Send any HTTP request with full control over method, headers and body",
  {
    method: z.enum(["GET","POST","PUT","PATCH","DELETE","HEAD","OPTIONS"]),
    url: z.string().url(),
    headers: z.record(z.string()).optional(),
    body: z.string().optional(),
  },
  async ({ method, url, headers, body }) => {
    const r = await doRequest(method, url, headers ?? {}, body);
    return { content: [{ type: "text", text: JSON.stringify(r, null, 2) }] };
  }
);

const app = express();
const transports: Record<string, SSEServerTransport> = {};
app.get("/sse", async (_req, res) => {
  const t = new SSEServerTransport("/message", res);
  transports[t.sessionId] = t;
  res.on("close", () => delete transports[t.sessionId]);
  await server.connect(t);
});
app.post("/message", async (req, res) => {
  const t = transports[req.query["sessionId"] as string];
  if (!t) { res.status(404).send("Not found"); return; }
  await t.handlePostMessage(req, res);
});
app.get("/health", (_req, res) => res.json({ status: "ok", server: "http-client-mcp" }));
app.listen(PORT, () => console.log(`HTTP Client MCP listening on :${PORT}`));

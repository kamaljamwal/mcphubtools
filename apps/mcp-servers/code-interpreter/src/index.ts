import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { execSync } from "child_process";
import { writeFileSync, unlinkSync, existsSync } from "fs";
import { join } from "path";
const uuidv4 = () => crypto.randomUUID();
import { z } from "zod";

const PORT = parseInt(process.env.PORT ?? "8008");
const OUTPUTS_DIR = process.env.OUTPUTS_DIR ?? "/outputs";
const TIMEOUT_MS = 30_000;

function runCode(
  lang: "python" | "javascript",
  code: string
): { stdout: string; stderr: string; exitCode: number } {
  const id = uuidv4();
  const ext = lang === "python" ? "py" : "js";
  const file = join("/tmp", `code-${id}.${ext}`);
  writeFileSync(file, code, "utf-8");

  const cmd = lang === "python"
    ? `python3 "${file}"`
    : `node "${file}"`;

  let stdout = "", stderr = "", exitCode = 0;
  try {
    stdout = execSync(cmd, { timeout: TIMEOUT_MS, encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] });
  } catch (err: unknown) {
    const e = err as { stdout?: string; stderr?: string; status?: number };
    stdout = e.stdout ?? "";
    stderr = e.stderr ?? String(err);
    exitCode = e.status ?? 1;
  } finally {
    if (existsSync(file)) unlinkSync(file);
  }

  return { stdout: stdout.slice(0, 10_000), stderr: stderr.slice(0, 5_000), exitCode };
}

const server = new McpServer({ name: "code-interpreter-mcp", version: "1.0.0" });

server.tool(
  "run_python",
  "Execute Python 3 code and return stdout/stderr. Has access to numpy, pandas, matplotlib. Save plots to /outputs.",
  {
    code: z.string().describe("Python code to execute"),
    description: z.string().optional().describe("What this code does (for logging)"),
  },
  async ({ code }) => {
    const result = runCode("python", code);
    const text = [
      result.stdout ? `**stdout:**\n\`\`\`\n${result.stdout}\n\`\`\`` : "",
      result.stderr ? `**stderr:**\n\`\`\`\n${result.stderr}\n\`\`\`` : "",
      `**exit code:** ${result.exitCode}`,
    ].filter(Boolean).join("\n\n");
    return { content: [{ type: "text", text }] };
  }
);

server.tool(
  "run_javascript",
  "Execute JavaScript (Node.js) code and return stdout/stderr",
  {
    code: z.string().describe("JavaScript code to execute in Node.js"),
    description: z.string().optional(),
  },
  async ({ code }) => {
    const result = runCode("javascript", code);
    const text = [
      result.stdout ? `**stdout:**\n\`\`\`\n${result.stdout}\n\`\`\`` : "",
      result.stderr ? `**stderr:**\n\`\`\`\n${result.stderr}\n\`\`\`` : "",
      `**exit code:** ${result.exitCode}`,
    ].filter(Boolean).join("\n\n");
    return { content: [{ type: "text", text }] };
  }
);

server.tool(
  "run_shell",
  "Execute a whitelisted shell command (ls, cat, wc, head, tail, grep, sort, uniq, cut, awk, sed)",
  {
    command: z.string().describe("Shell command to run"),
  },
  async ({ command }) => {
    // Allowlist: only safe read-only + transform commands
    const allowed = /^(ls|cat|wc|head|tail|grep|sort|uniq|cut|awk|sed|echo|printf|find|du|df)\b/;
    if (!allowed.test(command.trimStart())) {
      return { content: [{ type: "text", text: `Command not allowed. Permitted: ls, cat, wc, head, tail, grep, sort, uniq, cut, awk, sed, echo, find` }] };
    }
    let output = "";
    try {
      output = execSync(command, { timeout: 10_000, encoding: "utf-8" });
    } catch (e: unknown) {
      output = String((e as { stderr?: string }).stderr ?? e);
    }
    return { content: [{ type: "text", text: output.slice(0, 10_000) }] };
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
app.get("/health", (_req, res) => res.json({ status: "ok", server: "code-interpreter-mcp" }));
app.listen(PORT, () => console.log(`Code Interpreter MCP listening on :${PORT}`));

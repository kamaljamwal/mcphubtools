import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { readFileSync, writeFileSync, existsSync } from "fs";
import { join } from "path";
import { z } from "zod";

const PORT = parseInt(process.env.PORT ?? "8009");
const UPLOADS_DIR = process.env.UPLOADS_DIR ?? "/uploads";
const OLLAMA_URL = (process.env.OLLAMA_BASE_URL ?? "http://host.docker.internal:11434").replace(/\/$/, "");
const STORE_PATH = join(UPLOADS_DIR, "vector-store.json");
const EMBED_MODEL = process.env.EMBED_MODEL ?? "nomic-embed-text";

interface Doc {
  id: string;
  text: string;
  embedding: number[];
  metadata: Record<string, string>;
  createdAt: string;
}

type Store = Record<string, Doc>;

function loadStore(): Store {
  if (existsSync(STORE_PATH)) {
    try { return JSON.parse(readFileSync(STORE_PATH, "utf-8")) as Store; } catch { /* empty */ }
  }
  return {};
}
function saveStore(store: Store) {
  writeFileSync(STORE_PATH, JSON.stringify(store), "utf-8");
}

async function embed(text: string): Promise<number[]> {
  const res = await fetch(`${OLLAMA_URL}/api/embeddings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: EMBED_MODEL, prompt: text }),
  });
  if (!res.ok) throw new Error(`Ollama embed failed: ${res.status} ${await res.text()}`);
  const data = await res.json() as { embedding: number[] };
  return data.embedding;
}

function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] ** 2; nb += b[i] ** 2; }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) + 1e-10);
}

const server = new McpServer({ name: "vector-search-mcp", version: "1.0.0" });

server.tool(
  "embed_document",
  "Embed and store a text document for later semantic search",
  {
    id: z.string().describe("Unique document ID"),
    text: z.string().describe("Text content to embed and store"),
    metadata: z.record(z.string()).optional().describe("Optional key-value metadata (e.g. source, title)"),
  },
  async ({ id, text, metadata }) => {
    const embedding = await embed(text);
    const store = loadStore();
    store[id] = { id, text, embedding, metadata: metadata ?? {}, createdAt: new Date().toISOString() };
    saveStore(store);
    return { content: [{ type: "text", text: `Document "${id}" embedded (${embedding.length} dims) and stored.` }] };
  }
);

server.tool(
  "embed_file",
  "Read a text/CSV/JSON file and embed its content as a document",
  {
    file_path: z.string().describe("Absolute path to the file"),
    id: z.string().optional().describe("Document ID (defaults to filename)"),
    metadata: z.record(z.string()).optional(),
  },
  async ({ file_path, id, metadata }) => {
    const text = readFileSync(file_path, "utf-8").slice(0, 50_000);
    const docId = id ?? file_path.split("/").pop() ?? file_path;
    const embedding = await embed(text);
    const store = loadStore();
    store[docId] = { id: docId, text, embedding, metadata: metadata ?? { source: file_path }, createdAt: new Date().toISOString() };
    saveStore(store);
    return { content: [{ type: "text", text: `File embedded as "${docId}" (${text.length} chars, ${embedding.length} dims).` }] };
  }
);

server.tool(
  "search_documents",
  "Semantic search over stored documents using cosine similarity",
  {
    query: z.string().describe("Natural language search query"),
    top_k: z.number().int().min(1).max(20).optional().default(5),
  },
  async ({ query, top_k }) => {
    const store = loadStore();
    const docs = Object.values(store);
    if (docs.length === 0) return { content: [{ type: "text", text: "No documents in store yet. Use embed_document first." }] };

    const qEmbed = await embed(query);
    const scored = docs
      .map((d) => ({ id: d.id, score: cosine(qEmbed, d.embedding), text: d.text.slice(0, 500), metadata: d.metadata }))
      .sort((a, b) => b.score - a.score)
      .slice(0, top_k);

    return { content: [{ type: "text", text: JSON.stringify(scored, null, 2) }] };
  }
);

server.tool(
  "list_documents",
  "List all documents in the vector store",
  {},
  async () => {
    const store = loadStore();
    const list = Object.values(store).map(({ id, metadata, createdAt, text }) => ({
      id, metadata, createdAt, preview: text.slice(0, 100),
    }));
    return { content: [{ type: "text", text: JSON.stringify(list, null, 2) }] };
  }
);

server.tool(
  "delete_document",
  "Remove a document from the vector store",
  { id: z.string() },
  async ({ id }) => {
    const store = loadStore();
    if (!store[id]) return { content: [{ type: "text", text: `Document "${id}" not found.` }] };
    delete store[id];
    saveStore(store);
    return { content: [{ type: "text", text: `Document "${id}" deleted.` }] };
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
app.get("/health", (_req, res) => res.json({ status: "ok", server: "vector-search-mcp" }));
app.listen(PORT, () => console.log(`Vector Search MCP listening on :${PORT}`));

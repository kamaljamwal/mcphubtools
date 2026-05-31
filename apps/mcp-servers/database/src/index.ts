import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import pg from "pg";
import { parse } from "csv-parse/sync";
import { readFileSync } from "fs";
import { z } from "zod";

const UPLOADS_DIR = process.env.UPLOADS_DIR ?? "/uploads";
const PORT = parseInt(process.env.PORT ?? "8003");

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

const server = new McpServer({ name: "database-mcp", version: "1.0.0" });

server.tool(
  "execute_query",
  "Execute a SQL query against the database and return results",
  {
    query: z.string().describe("SQL query to execute"),
    params: z.array(z.unknown()).optional().describe("Query parameters (parameterized queries)"),
  },
  async ({ query, params }) => {
    const result = await pool.query(query, params as unknown[]);
    return {
      content: [{
        type: "text",
        text: JSON.stringify({ rows: result.rows, rowCount: result.rowCount }, null, 2),
      }],
    };
  }
);

server.tool(
  "list_tables",
  "List all tables in the database",
  {},
  async () => {
    const result = await pool.query(
      `SELECT table_name, table_type FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name`
    );
    return { content: [{ type: "text", text: JSON.stringify(result.rows, null, 2) }] };
  }
);

server.tool(
  "describe_table",
  "Show the schema (columns and types) of a table",
  { table_name: z.string() },
  async ({ table_name }) => {
    const result = await pool.query(
      `SELECT column_name, data_type, is_nullable, column_default
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1
       ORDER BY ordinal_position`,
      [table_name]
    );
    return { content: [{ type: "text", text: JSON.stringify(result.rows, null, 2) }] };
  }
);

server.tool(
  "import_csv",
  "Import a CSV file into a new or existing database table",
  {
    file_path: z.string().describe("Absolute path to the CSV file"),
    table_name: z.string().describe("Target table name"),
    create_if_missing: z.boolean().optional().default(true),
  },
  async ({ file_path, table_name, create_if_missing }) => {
    const content = readFileSync(file_path, "utf-8");
    const records = parse(content, { columns: true, skip_empty_lines: true }) as Record<string, string>[];

    if (records.length === 0) {
      return { content: [{ type: "text", text: "CSV file is empty" }] };
    }

    const columns = Object.keys(records[0]);

    if (create_if_missing) {
      const colDefs = columns.map((c) => `"${c}" TEXT`).join(", ");
      await pool.query(`CREATE TABLE IF NOT EXISTS "${table_name}" (${colDefs})`);
    }

    let imported = 0;
    for (const record of records) {
      const vals = columns.map((c) => record[c]);
      const placeholders = columns.map((_, i) => `$${i + 1}`).join(", ");
      const cols = columns.map((c) => `"${c}"`).join(", ");
      await pool.query(`INSERT INTO "${table_name}" (${cols}) VALUES (${placeholders})`, vals);
      imported++;
    }

    return { content: [{ type: "text", text: `Imported ${imported} rows into "${table_name}"` }] };
  }
);

const app = express();
// No global body parser — SSEServerTransport reads the raw request stream on /message

const transports: Record<string, SSEServerTransport> = {};

app.get("/sse", async (_req, res) => {
  const transport = new SSEServerTransport("/message", res);
  transports[transport.sessionId] = transport;
  res.on("close", () => delete transports[transport.sessionId]);
  await server.connect(transport);
});

app.post("/message", async (req, res) => {
  const id = req.query["sessionId"] as string;
  const t = transports[id];
  if (!t) { res.status(404).send("Session not found"); return; }
  await t.handlePostMessage(req, res);
});

app.get("/health", (_req, res) => res.json({ status: "ok", server: "database-mcp" }));

app.listen(PORT, () => console.log(`Database MCP server listening on :${PORT}`));

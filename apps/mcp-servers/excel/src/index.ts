import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import * as XLSX from "xlsx";
import { readFileSync, writeFileSync } from "fs";
import { join } from "path";
import { z } from "zod";

const OUTPUTS_DIR = process.env.OUTPUTS_DIR ?? "/outputs";
const PORT = parseInt(process.env.PORT ?? "8001");

const server = new McpServer({ name: "excel-mcp", version: "1.0.0" });

server.tool(
  "read_excel",
  "Read an Excel or CSV file and return its contents as JSON",
  { file_path: z.string().describe("Absolute path to the .xlsx or .csv file") },
  async ({ file_path }) => {
    const workbook = XLSX.readFile(file_path);
    const result: Record<string, unknown[][]> = {};
    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      result[sheetName] = XLSX.utils.sheet_to_json(sheet, { header: 1 }) as unknown[][];
    }
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  }
);

server.tool(
  "analyze_excel",
  "Analyze an Excel file: count rows, detect columns, compute basic stats",
  { file_path: z.string().describe("Absolute path to the .xlsx or .csv file") },
  async ({ file_path }) => {
    const workbook = XLSX.readFile(file_path);
    const analysis: Record<string, unknown> = {};

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json(sheet) as Record<string, unknown>[];

      if (rows.length === 0) {
        analysis[sheetName] = { rowCount: 0, columns: [] };
        continue;
      }

      const columns = Object.keys(rows[0]);
      const stats: Record<string, unknown> = {};

      for (const col of columns) {
        const values = rows.map((r) => r[col]).filter((v) => v !== undefined && v !== null);
        const nums = values.filter((v) => typeof v === "number") as number[];
        if (nums.length > 0) {
          stats[col] = {
            type: "numeric",
            count: nums.length,
            min: Math.min(...nums),
            max: Math.max(...nums),
            avg: nums.reduce((a, b) => a + b, 0) / nums.length,
          };
        } else {
          stats[col] = { type: "text", count: values.length, sample: values.slice(0, 3) };
        }
      }

      analysis[sheetName] = { rowCount: rows.length, columns, stats };
    }

    return { content: [{ type: "text", text: JSON.stringify(analysis, null, 2) }] };
  }
);

server.tool(
  "write_excel",
  "Create or overwrite an Excel file with provided data",
  {
    filename: z.string().describe("Output filename (e.g. result.xlsx)"),
    sheets: z.array(
      z.object({
        name: z.string(),
        data: z.array(z.array(z.unknown())).describe("2D array — first row is headers"),
      })
    ),
  },
  async ({ filename, sheets }) => {
    const workbook = XLSX.utils.book_new();
    for (const { name, data } of sheets) {
      const ws = XLSX.utils.aoa_to_sheet(data as XLSX.CellObject[][]);
      XLSX.utils.book_append_sheet(workbook, ws, name);
    }
    const outPath = join(OUTPUTS_DIR, filename);
    XLSX.writeFile(workbook, outPath);
    return { content: [{ type: "text", text: `File written to ${outPath}` }] };
  }
);

server.tool(
  "query_excel",
  "Filter rows from an Excel sheet by a column value",
  {
    file_path: z.string(),
    sheet: z.string().optional().describe("Sheet name (defaults to first sheet)"),
    column: z.string().describe("Column name to filter on"),
    value: z.string().describe("Value to match (string comparison)"),
  },
  async ({ file_path, sheet, column, value }) => {
    const workbook = XLSX.readFile(file_path);
    const sheetName = sheet ?? workbook.SheetNames[0];
    const ws = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(ws) as Record<string, unknown>[];
    const filtered = rows.filter((r) => String(r[column]) === value);
    return { content: [{ type: "text", text: JSON.stringify(filtered, null, 2) }] };
  }
);

// Express + SSE transport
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

app.get("/health", (_req, res) => res.json({ status: "ok", server: "excel-mcp" }));

app.listen(PORT, () => console.log(`Excel MCP server listening on :${PORT}`));

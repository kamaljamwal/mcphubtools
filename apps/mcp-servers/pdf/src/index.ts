import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { readFileSync, writeFileSync } from "fs";
import { join } from "path";
import { z } from "zod";

// pdfjs-dist for text extraction
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";

const OUTPUTS_DIR = process.env.OUTPUTS_DIR ?? "/outputs";
const PORT = parseInt(process.env.PORT ?? "8005");

const server = new McpServer({ name: "pdf-mcp", version: "1.0.0" });

server.tool(
  "read_pdf",
  "Extract all text content from a PDF file",
  { file_path: z.string().describe("Absolute path to the PDF file") },
  async ({ file_path }) => {
    const data = new Uint8Array(readFileSync(file_path));
    const doc = await pdfjsLib.getDocument({ data }).promise;
    const texts: string[] = [];

    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const pageText = content.items
        .filter((item) => "str" in item)
        .map((item) => (item as { str: string }).str)
        .join(" ");
      texts.push(`--- Page ${i} ---\n${pageText}`);
    }

    return { content: [{ type: "text", text: texts.join("\n\n") }] };
  }
);

server.tool(
  "create_pdf",
  "Create a new PDF document with text content",
  {
    filename: z.string().describe("Output filename (e.g. output.pdf)"),
    pages: z.array(
      z.object({
        title: z.string().optional(),
        content: z.string().describe("Text content for this page"),
      })
    ),
  },
  async ({ filename, pages }) => {
    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    for (const pageData of pages) {
      const page = pdfDoc.addPage([595.28, 841.89]); // A4
      const { width, height } = page.getSize();
      let y = height - 50;

      if (pageData.title) {
        page.drawText(pageData.title, {
          x: 50, y,
          size: 18,
          font: boldFont,
          color: rgb(0.1, 0.1, 0.1),
        });
        y -= 30;
      }

      const lines = pageData.content.split("\n");
      for (const line of lines) {
        if (y < 50) break;
        page.drawText(line.substring(0, 90), {
          x: 50, y,
          size: 11,
          font,
          color: rgb(0.2, 0.2, 0.2),
        });
        y -= 16;
      }
    }

    const pdfBytes = await pdfDoc.save();
    const outPath = join(OUTPUTS_DIR, filename);
    writeFileSync(outPath, pdfBytes);
    return { content: [{ type: "text", text: `PDF written to ${outPath} with ${pages.length} page(s)` }] };
  }
);

server.tool(
  "merge_pdfs",
  "Merge multiple PDF files into one",
  {
    file_paths: z.array(z.string()).describe("Ordered list of PDF file paths to merge"),
    filename: z.string().describe("Output filename"),
  },
  async ({ file_paths, filename }) => {
    const merged = await PDFDocument.create();

    for (const fp of file_paths) {
      const bytes = readFileSync(fp);
      const doc = await PDFDocument.load(bytes);
      const pages = await merged.copyPages(doc, doc.getPageIndices());
      pages.forEach((p) => merged.addPage(p));
    }

    const outBytes = await merged.save();
    const outPath = join(OUTPUTS_DIR, filename);
    writeFileSync(outPath, outBytes);
    return {
      content: [{
        type: "text",
        text: `Merged ${file_paths.length} PDFs into ${outPath}`,
      }],
    };
  }
);

server.tool(
  "get_pdf_info",
  "Get metadata and page count of a PDF file",
  { file_path: z.string() },
  async ({ file_path }) => {
    const bytes = readFileSync(file_path);
    const doc = await PDFDocument.load(bytes);
    const info = {
      pageCount: doc.getPageCount(),
      title: doc.getTitle(),
      author: doc.getAuthor(),
      subject: doc.getSubject(),
      creator: doc.getCreator(),
      creationDate: doc.getCreationDate()?.toISOString(),
    };
    return { content: [{ type: "text", text: JSON.stringify(info, null, 2) }] };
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

app.get("/health", (_req, res) => res.json({ status: "ok", server: "pdf-mcp" }));

app.listen(PORT, () => console.log(`PDF MCP server listening on :${PORT}`));

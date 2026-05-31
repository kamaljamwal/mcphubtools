import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import PptxGenJSModule from "pptxgenjs";
// pptxgenjs ships a namespace type, not a class — cast to any for construction
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const PptxGenJS = PptxGenJSModule as any;
import { join } from "path";
import { z } from "zod";

const OUTPUTS_DIR = process.env.OUTPUTS_DIR ?? "/outputs";
const PORT = parseInt(process.env.PORT ?? "8002");

const server = new McpServer({ name: "pptx-mcp", version: "1.0.0" });

server.tool(
  "create_presentation",
  "Create a PowerPoint presentation with multiple slides",
  {
    filename: z.string().describe("Output filename (e.g. presentation.pptx)"),
    title: z.string().describe("Presentation title for the first slide"),
    slides: z.array(
      z.object({
        title: z.string(),
        content: z.string().describe("Bullet points separated by newlines"),
        notes: z.string().optional(),
      })
    ).describe("Slides to add after the title slide"),
    theme: z.enum(["OFFICE_THEME", "DARK", "CUSTOM"]).optional().default("OFFICE_THEME"),
  },
  async ({ filename, title, slides, theme }) => {
    const pptx = new PptxGenJS();

    if (theme === "DARK") {
      pptx.defineLayout({ name: "CUSTOM", width: 10, height: 5.63 });
    }

    // Title slide
    const titleSlide = pptx.addSlide();
    titleSlide.addText(title, {
      x: 1, y: 1.5, w: 8, h: 2,
      fontSize: 36, bold: true, align: "center",
      color: theme === "DARK" ? "FFFFFF" : "363636",
    });
    if (theme === "DARK") titleSlide.background = { color: "1a1a2e" };

    // Content slides
    for (const slide of slides) {
      const s = pptx.addSlide();
      if (theme === "DARK") s.background = { color: "16213e" };

      s.addText(slide.title, {
        x: 0.5, y: 0.3, w: 9, h: 0.8,
        fontSize: 24, bold: true,
        color: theme === "DARK" ? "e94560" : "363636",
      });

      const bullets = slide.content.split("\n").filter(Boolean).map((text) => ({
        text,
        options: { bullet: true, fontSize: 16, color: theme === "DARK" ? "a8dadc" : "444444" },
      }));

      if (bullets.length > 0) {
        s.addText(bullets, { x: 0.5, y: 1.3, w: 9, h: 3.5 });
      }

      if (slide.notes) s.addNotes(slide.notes);
    }

    const outPath = join(OUTPUTS_DIR, filename);
    await pptx.writeFile({ fileName: outPath });
    return {
      content: [{
        type: "text",
        text: `Presentation created at ${outPath} with ${slides.length + 1} slides`,
      }],
    };
  }
);

server.tool(
  "add_table_slide",
  "Add a slide with a table to an existing presentation (or create new)",
  {
    filename: z.string().describe("Output filename"),
    slide_title: z.string(),
    headers: z.array(z.string()),
    rows: z.array(z.array(z.string())),
  },
  async ({ filename, slide_title, headers, rows }) => {
    const pptx = new PptxGenJS();
    const slide = pptx.addSlide();

    slide.addText(slide_title, {
      x: 0.5, y: 0.3, w: 9, h: 0.7,
      fontSize: 22, bold: true, color: "363636",
    });

    const tableData = [
      headers.map((h) => ({ text: h, options: { bold: true, fill: { color: "4472C4" }, color: "FFFFFF" } })),
      ...rows.map((row) => row.map((cell) => ({ text: cell }))),
    ];

    slide.addTable(tableData, { x: 0.5, y: 1.2, w: 9, fontSize: 12 });

    const outPath = join(OUTPUTS_DIR, filename);
    await pptx.writeFile({ fileName: outPath });
    return { content: [{ type: "text", text: `Table slide written to ${outPath}` }] };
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

app.get("/health", (_req, res) => res.json({ status: "ok", server: "pptx-mcp" }));

app.listen(PORT, () => console.log(`PPTX MCP server listening on :${PORT}`));

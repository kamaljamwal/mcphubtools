import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { chromium, Browser, Page } from "playwright";
import { join } from "path";
import { v4 as uuidv4 } from "uuid";
import { z } from "zod";

const OUTPUTS_DIR = process.env.OUTPUTS_DIR ?? "/outputs";
const PORT = parseInt(process.env.PORT ?? "8004");

let browser: Browser | null = null;

async function getBrowser() {
  if (!browser) {
    browser = await chromium.launch({
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });
  }
  return browser;
}

async function withPage<T>(fn: (page: Page) => Promise<T>): Promise<T> {
  const b = await getBrowser();
  const page = await b.newPage();
  try {
    return await fn(page);
  } finally {
    await page.close();
  }
}

const server = new McpServer({ name: "browser-mcp", version: "1.0.0" });

server.tool(
  "scrape_text",
  "Navigate to a URL and extract all visible text content",
  {
    url: z.string().url().describe("URL to scrape"),
    selector: z.string().optional().describe("CSS selector to limit extraction (optional)"),
  },
  async ({ url, selector }) => {
    const text = await withPage(async (page) => {
      await page.goto(url, { waitUntil: "networkidle" });
      if (selector) {
        const el = page.locator(selector).first();
        return el.innerText();
      }
      return page.innerText("body");
    });
    return { content: [{ type: "text", text }] };
  }
);

server.tool(
  "screenshot",
  "Take a screenshot of a URL and save it as PNG",
  {
    url: z.string().url(),
    filename: z.string().optional().describe("Output filename (auto-generated if omitted)"),
    full_page: z.boolean().optional().default(true),
  },
  async ({ url, filename, full_page }) => {
    const fname = filename ?? `screenshot-${uuidv4()}.png`;
    const outPath = join(OUTPUTS_DIR, fname);

    await withPage(async (page) => {
      await page.goto(url, { waitUntil: "networkidle" });
      await page.screenshot({ path: outPath, fullPage: full_page });
    });

    return { content: [{ type: "text", text: `Screenshot saved to ${outPath}` }] };
  }
);

server.tool(
  "extract_links",
  "Extract all hyperlinks from a page",
  { url: z.string().url() },
  async ({ url }) => {
    const links = await withPage(async (page) => {
      await page.goto(url, { waitUntil: "networkidle" });
      return page.evaluate(() =>
        Array.from(document.querySelectorAll("a[href]")).map((a) => ({
          text: (a as HTMLAnchorElement).innerText.trim(),
          href: (a as HTMLAnchorElement).href,
        }))
      );
    });
    return { content: [{ type: "text", text: JSON.stringify(links, null, 2) }] };
  }
);

server.tool(
  "get_page_html",
  "Get the raw HTML source of a page",
  { url: z.string().url() },
  async ({ url }) => {
    const html = await withPage(async (page) => {
      await page.goto(url, { waitUntil: "networkidle" });
      return page.content();
    });
    return { content: [{ type: "text", text: html }] };
  }
);

server.tool(
  "extract_table",
  "Extract an HTML table from a page as JSON",
  {
    url: z.string().url(),
    table_index: z.number().int().min(0).optional().default(0),
  },
  async ({ url, table_index }) => {
    const data = await withPage(async (page) => {
      await page.goto(url, { waitUntil: "networkidle" });
      return page.evaluate((idx: number) => {
        const tables = document.querySelectorAll("table");
        const table = tables[idx];
        if (!table) return null;

        const headers = Array.from(table.querySelectorAll("th")).map((th) => th.innerText.trim());
        const rows = Array.from(table.querySelectorAll("tr")).slice(headers.length > 0 ? 1 : 0).map((tr) =>
          Array.from(tr.querySelectorAll("td")).map((td) => td.innerText.trim())
        );
        return { headers, rows };
      }, table_index);
    });

    if (!data) return { content: [{ type: "text", text: `No table found at index ${table_index}` }] };
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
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

app.get("/health", (_req, res) => res.json({ status: "ok", server: "browser-mcp" }));

process.on("SIGTERM", async () => {
  await browser?.close();
  process.exit(0);
});

app.listen(PORT, () => console.log(`Browser MCP server listening on :${PORT}`));

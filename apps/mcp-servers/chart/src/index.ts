import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { ChartJSNodeCanvas } from "chartjs-node-canvas";
import { join } from "path";
import { z } from "zod";
const uuidv4 = () => crypto.randomUUID();

const OUTPUTS_DIR = process.env.OUTPUTS_DIR ?? "/outputs";
const PORT = parseInt(process.env.PORT ?? "8006");

const renderer = new ChartJSNodeCanvas({ width: 900, height: 500, backgroundColour: "#1a1a2e" });

const COLORS = [
  "#7c3aed", "#2563eb", "#059669", "#d97706", "#dc2626",
  "#7c3aed88", "#2563eb88", "#05966988", "#d9770688", "#dc262688",
];

async function renderChart(config: object, filename?: string): Promise<string> {
  const image = await renderer.renderToBuffer(config as never);
  const fname = filename ?? `chart-${uuidv4()}.png`;
  const outPath = join(OUTPUTS_DIR, fname);
  const { writeFileSync } = await import("fs");
  writeFileSync(outPath, image);
  return outPath;
}

const server = new McpServer({ name: "chart-mcp", version: "1.0.0" });

server.tool(
  "bar_chart",
  "Generate a bar chart as PNG from labels and data series",
  {
    title: z.string().describe("Chart title"),
    labels: z.array(z.string()).describe("X-axis labels"),
    datasets: z.array(z.object({
      label: z.string(),
      data: z.array(z.number()),
    })).describe("One or more data series"),
    filename: z.string().optional().describe("Output filename (e.g. chart.png)"),
    horizontal: z.boolean().optional().default(false),
  },
  async ({ title, labels, datasets, filename, horizontal }) => {
    const path = await renderChart({
      type: horizontal ? "bar" : "bar",
      data: {
        labels,
        datasets: datasets.map((d, i) => ({
          label: d.label,
          data: d.data,
          backgroundColor: COLORS[i % COLORS.length],
          borderColor: COLORS[i % 5],
          borderWidth: 1,
        })),
      },
      options: {
        indexAxis: horizontal ? "y" : "x",
        plugins: { title: { display: true, text: title, color: "#e2e8f0", font: { size: 18 } },
                    legend: { labels: { color: "#94a3b8" } } },
        scales: { x: { ticks: { color: "#94a3b8" }, grid: { color: "#334155" } },
                  y: { ticks: { color: "#94a3b8" }, grid: { color: "#334155" } } },
      },
    }, filename);
    return { content: [{ type: "text", text: `Bar chart saved to ${path}` }] };
  }
);

server.tool(
  "line_chart",
  "Generate a line chart as PNG",
  {
    title: z.string(),
    labels: z.array(z.string()),
    datasets: z.array(z.object({ label: z.string(), data: z.array(z.number()) })),
    filename: z.string().optional(),
    fill: z.boolean().optional().default(false),
  },
  async ({ title, labels, datasets, filename, fill }) => {
    const path = await renderChart({
      type: "line",
      data: {
        labels,
        datasets: datasets.map((d, i) => ({
          label: d.label, data: d.data, fill,
          borderColor: COLORS[i % 5],
          backgroundColor: COLORS[(i + 5) % COLORS.length],
          tension: 0.3, pointRadius: 4,
        })),
      },
      options: {
        plugins: { title: { display: true, text: title, color: "#e2e8f0", font: { size: 18 } },
                    legend: { labels: { color: "#94a3b8" } } },
        scales: { x: { ticks: { color: "#94a3b8" }, grid: { color: "#334155" } },
                  y: { ticks: { color: "#94a3b8" }, grid: { color: "#334155" } } },
      },
    }, filename);
    return { content: [{ type: "text", text: `Line chart saved to ${path}` }] };
  }
);

server.tool(
  "pie_chart",
  "Generate a pie or doughnut chart as PNG",
  {
    title: z.string(),
    labels: z.array(z.string()),
    data: z.array(z.number()),
    filename: z.string().optional(),
    doughnut: z.boolean().optional().default(false),
  },
  async ({ title, labels, data, filename, doughnut }) => {
    const path = await renderChart({
      type: doughnut ? "doughnut" : "pie",
      data: { labels, datasets: [{ data, backgroundColor: COLORS, borderColor: "#0f172a", borderWidth: 2 }] },
      options: {
        plugins: { title: { display: true, text: title, color: "#e2e8f0", font: { size: 18 } },
                    legend: { labels: { color: "#94a3b8" } } },
      },
    }, filename);
    return { content: [{ type: "text", text: `${doughnut ? "Doughnut" : "Pie"} chart saved to ${path}` }] };
  }
);

server.tool(
  "scatter_chart",
  "Generate a scatter plot as PNG",
  {
    title: z.string(),
    datasets: z.array(z.object({
      label: z.string(),
      points: z.array(z.object({ x: z.number(), y: z.number() })),
    })),
    filename: z.string().optional(),
  },
  async ({ title, datasets, filename }) => {
    const path = await renderChart({
      type: "scatter",
      data: {
        datasets: datasets.map((d, i) => ({
          label: d.label, data: d.points,
          backgroundColor: COLORS[i % 5], pointRadius: 6,
        })),
      },
      options: {
        plugins: { title: { display: true, text: title, color: "#e2e8f0", font: { size: 18 } },
                    legend: { labels: { color: "#94a3b8" } } },
        scales: { x: { ticks: { color: "#94a3b8" }, grid: { color: "#334155" } },
                  y: { ticks: { color: "#94a3b8" }, grid: { color: "#334155" } } },
      },
    }, filename);
    return { content: [{ type: "text", text: `Scatter chart saved to ${path}` }] };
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
app.get("/health", (_req, res) => res.json({ status: "ok", server: "chart-mcp" }));
app.listen(PORT, () => console.log(`Chart MCP listening on :${PORT}`));

import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { writeFileSync } from "fs";
import { join } from "path";
import { z } from "zod";

const PORT = parseInt(process.env.PORT ?? "8011");
const OUTPUTS_DIR = process.env.OUTPUTS_DIR ?? "/outputs";

function saveDiagram(syntax: string, filename: string): { mmdPath: string; liveUrl: string } {
  const mmdPath = join(OUTPUTS_DIR, filename);
  writeFileSync(mmdPath, syntax, "utf-8");
  // Encode for mermaid.live
  const encoded = Buffer.from(JSON.stringify({ code: syntax, mermaid: { theme: "dark" } })).toString("base64");
  const liveUrl = `https://mermaid.live/edit#base64:${encoded}`;
  return { mmdPath, liveUrl };
}

const server = new McpServer({ name: "flow-diagram-mcp", version: "1.0.0" });

server.tool(
  "generate_flowchart",
  "Generate a Mermaid flowchart diagram from steps and decisions",
  {
    title: z.string().optional(),
    direction: z.enum(["TD", "LR", "BT", "RL"]).optional().default("TD").describe("Flow direction: TD=top-down, LR=left-right"),
    nodes: z.array(z.object({
      id: z.string(),
      label: z.string(),
      shape: z.enum(["rect", "round", "diamond", "stadium", "cylinder", "circle"]).optional().default("rect"),
    })).describe("Diagram nodes"),
    edges: z.array(z.object({
      from: z.string(),
      to: z.string(),
      label: z.string().optional(),
      style: z.enum(["solid", "dotted", "thick"]).optional().default("solid"),
    })).describe("Connections between nodes"),
    filename: z.string().optional(),
  },
  async ({ title, direction, nodes, edges, filename }) => {
    const shapeMap: Record<string, [string, string]> = {
      rect:     ["[", "]"],
      round:    ["(", ")"],
      diamond:  ["{", "}"],
      stadium:  ["([", "])"],
      cylinder: ["[(", ")]"],
      circle:   ["((", "))"],
    };
    const styleMap: Record<string, string> = { solid: "-->", dotted: "-.->", thick: "==>" };

    const nodeLines = nodes.map((n) => {
      const [open, close] = shapeMap[n.shape ?? "rect"];
      return `  ${n.id}${open}"${n.label}"${close}`;
    });
    const edgeLines = edges.map((e) => {
      const arrow = styleMap[e.style ?? "solid"];
      return e.label ? `  ${e.from} ${arrow}|"${e.label}"| ${e.to}` : `  ${e.from} ${arrow} ${e.to}`;
    });

    const syntax = [
      `flowchart ${direction}`,
      title ? `  subgraph " ${title} "` : "",
      ...nodeLines,
      ...edgeLines,
      title ? "  end" : "",
    ].filter(Boolean).join("\n");

    const fname = filename ?? `flowchart-${Date.now()}.mmd`;
    const { mmdPath, liveUrl } = saveDiagram(syntax, fname);

    return { content: [{ type: "text", text: `Flowchart saved to ${mmdPath}\n\n**Preview:** ${liveUrl}\n\n\`\`\`mermaid\n${syntax}\n\`\`\`` }] };
  }
);

server.tool(
  "generate_sequence_diagram",
  "Generate a Mermaid sequence diagram showing interactions between actors",
  {
    title: z.string().optional(),
    participants: z.array(z.string()).describe("List of actors/participants"),
    messages: z.array(z.object({
      from: z.string(),
      to: z.string(),
      label: z.string(),
      type: z.enum(["sync", "async", "return", "note"]).optional().default("sync"),
    })),
    filename: z.string().optional(),
  },
  async ({ title, participants, messages, filename }) => {
    const arrowMap: Record<string, string> = { sync: "->>", async: "-->>", return: "-->>" };
    const lines = [
      "sequenceDiagram",
      title ? `  title ${title}` : "",
      ...participants.map((p) => `  participant ${p}`),
      ...messages.map((m) => {
        if (m.type === "note") return `  Note over ${m.from},${m.to}: ${m.label}`;
        return `  ${m.from}${arrowMap[m.type ?? "sync"]}${m.to}: ${m.label}`;
      }),
    ].filter(Boolean).join("\n");

    const fname = filename ?? `sequence-${Date.now()}.mmd`;
    const { mmdPath, liveUrl } = saveDiagram(lines, fname);
    return { content: [{ type: "text", text: `Sequence diagram saved to ${mmdPath}\n\n**Preview:** ${liveUrl}\n\n\`\`\`mermaid\n${lines}\n\`\`\`` }] };
  }
);

server.tool(
  "generate_er_diagram",
  "Generate an Entity-Relationship diagram",
  {
    title: z.string().optional(),
    entities: z.array(z.object({
      name: z.string(),
      attributes: z.array(z.object({
        type: z.string(),
        name: z.string(),
        key: z.boolean().optional(),
      })).optional(),
    })),
    relationships: z.array(z.object({
      from: z.string(),
      to: z.string(),
      label: z.string(),
      cardinality: z.enum(["one-to-one", "one-to-many", "many-to-many"]).optional().default("one-to-many"),
    })),
    filename: z.string().optional(),
  },
  async ({ title, entities, relationships, filename }) => {
    const cardMap: Record<string, string> = {
      "one-to-one":  "||--||",
      "one-to-many": "||--o{",
      "many-to-many": "}o--o{",
    };
    const entityLines = entities.map((e) => {
      if (!e.attributes?.length) return `  ${e.name} {}`;
      const attrs = e.attributes.map((a) => `    ${a.type} ${a.name}${a.key ? " PK" : ""}`).join("\n");
      return `  ${e.name} {\n${attrs}\n  }`;
    });
    const relLines = relationships.map((r) =>
      `  ${r.from} ${cardMap[r.cardinality ?? "one-to-many"]} ${r.to} : "${r.label}"`
    );

    const syntax = ["erDiagram", title ? `  %%title: ${title}` : "", ...entityLines, ...relLines].filter(Boolean).join("\n");
    const fname = filename ?? `er-diagram-${Date.now()}.mmd`;
    const { mmdPath, liveUrl } = saveDiagram(syntax, fname);
    return { content: [{ type: "text", text: `ER diagram saved to ${mmdPath}\n\n**Preview:** ${liveUrl}\n\n\`\`\`mermaid\n${syntax}\n\`\`\`` }] };
  }
);

server.tool(
  "generate_gantt",
  "Generate a Gantt chart for project timelines",
  {
    title: z.string(),
    sections: z.array(z.object({
      name: z.string(),
      tasks: z.array(z.object({
        name: z.string(),
        status: z.enum(["done", "active", "crit", "milestone"]).optional(),
        start: z.string().describe("Start date or 'after <taskId>'"),
        duration: z.string().describe("Duration like '3d', '1w', '2h'"),
        id: z.string().optional(),
      })),
    })),
    filename: z.string().optional(),
  },
  async ({ title, sections, filename }) => {
    const taskLines = sections.flatMap((s) => [
      `  section ${s.name}`,
      ...s.tasks.map((t) => {
        const status = t.status ? `${t.status}, ` : "";
        const id = t.id ? `${t.id}, ` : "";
        return `  ${t.name} : ${status}${id}${t.start}, ${t.duration}`;
      }),
    ]);

    const syntax = [`gantt`, `  title ${title}`, `  dateFormat YYYY-MM-DD`, ...taskLines].join("\n");
    const fname = filename ?? `gantt-${Date.now()}.mmd`;
    const { mmdPath, liveUrl } = saveDiagram(syntax, fname);
    return { content: [{ type: "text", text: `Gantt chart saved to ${mmdPath}\n\n**Preview:** ${liveUrl}\n\n\`\`\`mermaid\n${syntax}\n\`\`\`` }] };
  }
);

server.tool(
  "generate_mindmap",
  "Generate a mind map from a central topic and branches",
  {
    root: z.string().describe("Central topic"),
    branches: z.array(z.object({
      label: z.string(),
      children: z.array(z.string()).optional(),
    })),
    filename: z.string().optional(),
  },
  async ({ root, branches, filename }) => {
    const branchLines = branches.flatMap((b) => [
      `    ${b.label}`,
      ...(b.children ?? []).map((c) => `      ${c}`),
    ]);
    const syntax = ["mindmap", `  root((${root}))`, ...branchLines].join("\n");
    const fname = filename ?? `mindmap-${Date.now()}.mmd`;
    const { mmdPath, liveUrl } = saveDiagram(syntax, fname);
    return { content: [{ type: "text", text: `Mind map saved to ${mmdPath}\n\n**Preview:** ${liveUrl}\n\n\`\`\`mermaid\n${syntax}\n\`\`\`` }] };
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
app.get("/health", (_req, res) => res.json({ status: "ok", server: "flow-diagram-mcp" }));
app.listen(PORT, () => console.log(`Flow Diagram MCP listening on :${PORT}`));

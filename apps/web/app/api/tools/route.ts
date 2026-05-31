import { NextResponse } from "next/server";
import { getAllTools } from "@/lib/mcp-client";

export interface ToolGroup {
  server: string;
  label: string;
  color: string;
  icon: string;
  tools: Array<{ name: string; fullName: string; description: string }>;
}

const SERVER_META: Record<string, { label: string; color: string; icon: string }> = {
  excel:    { label: "Excel",            color: "text-green-400",   icon: "📊" },
  pptx:     { label: "PowerPoint",       color: "text-orange-400",  icon: "📑" },
  database: { label: "Database",         color: "text-blue-400",    icon: "🗄️" },
  browser:  { label: "Browser",          color: "text-purple-400",  icon: "🌐" },
  pdf:      { label: "PDF",              color: "text-red-400",     icon: "📄" },
  chart:    { label: "Chart Generator",  color: "text-yellow-400",  icon: "📈" },
  http:     { label: "HTTP Client",      color: "text-cyan-400",    icon: "🔗" },
  code:     { label: "Code Interpreter", color: "text-pink-400",    icon: "💻" },
  vector:   { label: "Vector Search",    color: "text-indigo-400",  icon: "🔍" },
  s3:       { label: "S3 Storage",       color: "text-amber-400",   icon: "☁️" },
  diagram:  { label: "Flow Diagram",     color: "text-teal-400",    icon: "🔀" },
};

export async function GET() {
  const allTools = await getAllTools();

  const grouped = new Map<string, ToolGroup>();

  for (const tool of allTools) {
    const [server, toolName] = tool.name.split("__");
    if (!grouped.has(server)) {
      const meta = SERVER_META[server] ?? { label: server, color: "text-muted-foreground", icon: "🔧" };
      grouped.set(server, { server, ...meta, tools: [] });
    }
    grouped.get(server)!.tools.push({
      name: toolName,
      fullName: tool.name,
      description: tool.description.replace(/^\[.*?\]\s*/, ""), // strip [SERVER] prefix
    });
  }

  return NextResponse.json(Array.from(grouped.values()));
}

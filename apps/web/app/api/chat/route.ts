import { NextRequest } from "next/server";
import { runOrchestration } from "@/lib/orchestrator";
import type { ProviderName } from "@/lib/providers/types";

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const { prompt, filePaths, provider, model } = await req.json() as {
    prompt: string;
    filePaths?: string[];
    provider: ProviderName;
    model: string;
  };

  if (!prompt) return new Response("Missing prompt", { status: 400 });
  if (!provider) return new Response("Missing provider", { status: 400 });
  if (!model) return new Response("Missing model", { status: 400 });

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const chunk of runOrchestration(prompt, filePaths ?? [], provider, model)) {
          controller.enqueue(encoder.encode(chunk));
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unknown error";
        controller.enqueue(encoder.encode(`\n**Error:** ${msg}`));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Transfer-Encoding": "chunked",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

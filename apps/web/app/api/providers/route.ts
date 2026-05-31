import { NextResponse } from "next/server";
import { PROVIDER_CONFIGS } from "@/lib/providers/types";
import { listOllamaModels } from "@/lib/providers/ollama";

export async function GET() {
  // For each provider, check if its env keys are set
  const providers = await Promise.all(
    PROVIDER_CONFIGS.map(async (config) => {
      const available = config.envKeys.every((key) => !!process.env[key]);

      // For Ollama, dynamically fetch installed models
      let models = config.models;
      if (config.name === "ollama" && available) {
        const liveModels = await listOllamaModels();
        if (liveModels.length > 0) {
          models = liveModels.map((m) => ({ id: m, label: m }));
        }
      }

      return { ...config, available, models };
    })
  );

  return NextResponse.json(providers);
}

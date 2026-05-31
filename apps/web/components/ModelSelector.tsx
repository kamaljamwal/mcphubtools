"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Circle } from "lucide-react";
import type { ProviderName, ModelOption } from "@/lib/providers/types";

interface ProviderInfo {
  name: ProviderName;
  label: string;
  available: boolean;
  models: ModelOption[];
}

interface Props {
  provider: ProviderName;
  model: string;
  onChange: (provider: ProviderName, model: string) => void;
}

const PROVIDER_ICONS: Record<ProviderName, string> = {
  anthropic: "🟣",
  bedrock:   "🟠",
  gemini:    "🔵",
  ollama:    "🟢",
};

export function ModelSelector({ provider, model, onChange }: Props) {
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    fetch("/api/providers")
      .then((r) => r.json())
      .then((data: ProviderInfo[]) => {
        setProviders(data);
        // Only auto-switch if the current provider itself is unavailable
        const currentProvider = data.find((p) => p.name === provider);
        if (!currentProvider?.available) {
          const first = data.find((p) => p.available);
          if (first) onChange(first.name, first.models[0]?.id ?? "");
        }
        // If model not in list but provider is available, add it (e.g. user-specified model)
        if (currentProvider?.available) {
          const modelInList = currentProvider.models.some((m) => m.id === model);
          if (!modelInList) {
            currentProvider.models.unshift({ id: model, label: model });
          }
        }
      })
      .catch(() => {});
  }, []);

  const currentProvider = providers.find((p) => p.name === provider);
  const currentModel = currentProvider?.models.find((m) => m.id === model);

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-sm transition-colors"
      >
        <span>{PROVIDER_ICONS[provider] ?? "🤖"}</span>
        <span className="font-medium">{currentProvider?.label ?? provider}</span>
        <span className="text-muted-foreground">/</span>
        <span className="text-muted-foreground text-xs">{currentModel?.label ?? model}</span>
        <ChevronDown className="w-3.5 h-3.5 text-muted-foreground ml-1" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute bottom-full mb-2 left-0 z-20 w-72 rounded-xl border border-border bg-card shadow-2xl overflow-hidden">
            {providers.map((p) => (
              <div key={p.name}>
                <div className="flex items-center gap-2 px-3 py-2 bg-muted/50 border-b border-border">
                  <span>{PROVIDER_ICONS[p.name]}</span>
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    {p.label}
                  </span>
                  {!p.available && (
                    <span className="ml-auto text-xs text-yellow-500/80">credentials missing</span>
                  )}
                </div>
                {p.models.map((m) => (
                  <button
                    key={m.id}
                    disabled={!p.available}
                    onClick={() => {
                      onChange(p.name, m.id);
                      setOpen(false);
                    }}
                    className={`w-full flex items-center gap-2 px-4 py-2 text-sm text-left transition-colors
                      ${!p.available ? "opacity-40 cursor-not-allowed" : "hover:bg-accent cursor-pointer"}
                      ${provider === p.name && model === m.id ? "bg-primary/10 text-primary font-medium" : ""}
                    `}
                  >
                    <Circle
                      className={`w-2 h-2 shrink-0 ${
                        provider === p.name && model === m.id
                          ? "fill-primary text-primary"
                          : "fill-transparent text-border"
                      }`}
                    />
                    {m.label}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

"use client";

import { useState, useRef } from "react";
import { FileUploader } from "@/components/FileUploader";
import { PromptInput } from "@/components/PromptInput";
import { ResultViewer } from "@/components/ResultViewer";
import { ToolList } from "@/components/ToolList";
import { ModelSelector } from "@/components/ModelSelector";
import type { ProviderName } from "@/lib/providers/types";

export default function HomePage() {
  const [filePaths, setFilePaths] = useState<string[]>([]);
  const [uploadedNames, setUploadedNames] = useState<string[]>([]);
  const [response, setResponse] = useState("");
  const [loading, setLoading] = useState(false);
  const [provider, setProvider] = useState<ProviderName>("ollama");
  const [model, setModel] = useState("qwen3.4:latest");
  const abortRef = useRef<AbortController | null>(null);

  async function handleSubmit(prompt: string) {
    setLoading(true);
    setResponse("");
    abortRef.current = new AbortController();

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, filePaths, provider, model }),
        signal: abortRef.current.signal,
      });

      if (!res.ok || !res.body) throw new Error(await res.text());

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let full = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        full += decoder.decode(value, { stream: true });
        setResponse(full);
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name !== "AbortError") {
        setResponse(`**Error:** ${err.message}`);
      }
    } finally {
      setLoading(false);
    }
  }

  function handleStop() {
    abortRef.current?.abort();
    setLoading(false);
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="border-b border-border px-6 py-3 flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center text-primary-foreground font-bold text-sm">
          M
        </div>
        <h1 className="text-xl font-semibold tracking-tight">MCP Tools Hub</h1>
        <span className="text-muted-foreground text-sm ml-1 hidden sm:block">
          AI-powered file &amp; data processing
        </span>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <aside className="w-64 border-r border-border p-4 flex flex-col gap-4 shrink-0 overflow-hidden">
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
              Upload Files
            </p>
            <FileUploader
              onUploaded={(paths, names) => {
                setFilePaths((p) => [...p, ...paths]);
                setUploadedNames((n) => [...n, ...names]);
              }}
            />
          </div>

          {uploadedNames.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                Attached Files
              </p>
              <ul className="space-y-1">
                {uploadedNames.map((name, i) => (
                  <li
                    key={i}
                    className="text-xs text-foreground bg-muted rounded px-2 py-1 truncate"
                    title={name}
                  >
                    {name}
                  </li>
                ))}
              </ul>
              <button
                onClick={() => { setFilePaths([]); setUploadedNames([]); }}
                className="mt-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                Clear all
              </button>
            </div>
          )}

          <div className="flex-1 overflow-hidden flex flex-col">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
              Available Commands
            </p>
            <div className="overflow-y-auto flex-1 -mx-1 px-1">
              <ToolList />
            </div>
          </div>
        </aside>

        {/* Main */}
        <main className="flex-1 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-auto p-6">
            {response ? (
              <ResultViewer content={response} loading={loading} />
            ) : (
              <div className="h-full flex items-center justify-center">
                <div className="text-center space-y-2 max-w-lg">
                  <p className="text-muted-foreground text-sm">
                    Upload files and enter a prompt. The selected model will automatically
                    pick and chain the right tools to handle your request.
                  </p>
                  <div className="flex flex-wrap gap-2 justify-center mt-4">
                    {EXAMPLE_PROMPTS.map((p) => (
                      <button
                        key={p}
                        onClick={() => handleSubmit(p)}
                        className="text-xs bg-muted hover:bg-accent px-3 py-1.5 rounded-full transition-colors text-foreground"
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Input bar */}
          <div className="border-t border-border p-4 space-y-2">
            <div className="flex items-center justify-between">
              <ModelSelector
                provider={provider}
                model={model}
                onChange={(p, m) => { setProvider(p); setModel(m); }}
              />
              {response && !loading && (
                <button
                  onClick={() => setResponse("")}
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  Clear
                </button>
              )}
            </div>
            <PromptInput
              onSubmit={handleSubmit}
              onStop={handleStop}
              loading={loading}
              disabled={false}
            />
          </div>
        </main>
      </div>
    </div>
  );
}

const EXAMPLE_PROMPTS = [
  "Summarize the uploaded Excel file",
  "Create a PowerPoint from this data",
  "List all tables in the database",
  "Scrape a URL and extract its text",
  "Extract text from this PDF",
];

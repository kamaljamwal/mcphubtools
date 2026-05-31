"use client";

import { useState, useRef, useEffect, KeyboardEvent } from "react";
import { Send, Square } from "lucide-react";

interface Tool {
  name: string;
  fullName: string;
  description: string;
  icon: string;
  color: string;
}

interface Props {
  onSubmit: (prompt: string) => void;
  onStop: () => void;
  loading: boolean;
  disabled: boolean;
}

// Fetch and cache tool list once
let cachedTools: Tool[] | null = null;
async function fetchTools(): Promise<Tool[]> {
  if (cachedTools) return cachedTools;
  const res = await fetch("/api/tools");
  const groups = await res.json() as Array<{
    server: string; icon: string; color: string;
    tools: Array<{ name: string; fullName: string; description: string }>;
  }>;
  cachedTools = groups.flatMap((g) =>
    g.tools.map((t) => ({ ...t, icon: g.icon, color: g.color }))
  );
  return cachedTools;
}

export function PromptInput({ onSubmit, onStop, loading, disabled }: Props) {
  const [value, setValue] = useState("");
  const [tools, setTools] = useState<Tool[]>([]);
  const [slashQuery, setSlashQuery] = useState<string | null>(null); // null = picker closed
  const [filtered, setFiltered] = useState<Tool[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const slashStartRef = useRef<number>(0); // caret position where slash was typed

  // Load tools once on mount
  useEffect(() => { fetchTools().then(setTools).catch(() => {}); }, []);

  // Detect slash command as user types
  function handleChange(newVal: string) {
    setValue(newVal);

    const el = textareaRef.current;
    const caret = el?.selectionStart ?? newVal.length;

    // Find the last '/' before the caret on the same "word"
    const before = newVal.slice(0, caret);
    const match = before.match(/\/(\w*)$/);

    if (match) {
      slashStartRef.current = before.lastIndexOf("/");
      const query = match[1].toLowerCase();
      setSlashQuery(query);
      setFiltered(
        tools.filter(
          (t) =>
            t.name.includes(query) ||
            t.fullName.includes(query) ||
            t.description.toLowerCase().includes(query)
        )
      );
      setSelectedIdx(0);
    } else {
      setSlashQuery(null);
    }
  }

  function insertTool(tool: Tool) {
    const el = textareaRef.current;
    const caret = el?.selectionStart ?? value.length;
    const slashPos = slashStartRef.current;

    // Replace /query with the tool name + space
    const before = value.slice(0, slashPos);
    const after = value.slice(caret);
    const inserted = `${tool.name} `;
    const newVal = before + inserted + after;
    setValue(newVal);
    setSlashQuery(null);

    // Restore focus + move caret after inserted text
    setTimeout(() => {
      el?.focus();
      const pos = slashPos + inserted.length;
      el?.setSelectionRange(pos, pos);
    }, 0);
  }

  function submit() {
    const trimmed = value.trim();
    if (!trimmed || loading) return;
    setValue("");
    setSlashQuery(null);
    onSubmit(trimmed);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (slashQuery !== null && filtered.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIdx((i) => Math.min(i + 1, filtered.length - 1));
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIdx((i) => Math.max(i - 1, 0));
        return;
      }
      if (e.key === "Tab" || e.key === "Enter") {
        e.preventDefault();
        insertTool(filtered[selectedIdx]);
        return;
      }
      if (e.key === "Escape") {
        setSlashQuery(null);
        return;
      }
    }

    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  }

  const showPicker = slashQuery !== null && filtered.length > 0;

  return (
    <div className="relative flex gap-2 items-end">
      {/* Slash command picker */}
      {showPicker && (
        <div className="absolute bottom-full mb-2 left-0 right-8 z-30 rounded-xl border border-border bg-card shadow-2xl overflow-hidden max-h-64 overflow-y-auto">
          <p className="text-xs text-muted-foreground px-3 py-1.5 border-b border-border bg-muted/40">
            Tool commands — <kbd className="text-xs bg-muted px-1 rounded">Tab</kbd> or <kbd className="text-xs bg-muted px-1 rounded">Enter</kbd> to insert
          </p>
          {filtered.map((tool, i) => (
            <button
              key={tool.fullName}
              onMouseDown={(e) => { e.preventDefault(); insertTool(tool); }}
              className={`w-full flex items-start gap-3 px-3 py-2 text-left transition-colors ${
                i === selectedIdx ? "bg-primary/10" : "hover:bg-muted"
              }`}
            >
              <span className="text-base shrink-0 mt-0.5">{tool.icon}</span>
              <div className="min-w-0">
                <span className={`text-sm font-mono font-medium ${tool.color}`}>
                  /{tool.name}
                </span>
                <p className="text-xs text-muted-foreground truncate">{tool.description}</p>
              </div>
            </button>
          ))}
        </div>
      )}

      <textarea
        ref={textareaRef}
        rows={2}
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder='Ask anything, or type "/" to use a specific tool command'
        disabled={disabled || loading}
        className="flex-1 resize-none rounded-lg border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
      />
      <button
        onClick={loading ? onStop : submit}
        disabled={disabled || (!loading && !value.trim())}
        className="flex items-center justify-center w-9 h-9 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shrink-0"
      >
        {loading
          ? <Square className="w-4 h-4" fill="currentColor" />
          : <Send className="w-4 h-4" />}
      </button>
    </div>
  );
}

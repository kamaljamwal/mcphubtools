"use client";

import { useEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";
import { Loader2, Download } from "lucide-react";
import { MermaidBlock } from "./MermaidBlock";

interface Props {
  content: string;
  loading: boolean;
}

const EXT_ICONS: Record<string, string> = {
  pdf: "📄", xlsx: "📊", xls: "📊", pptx: "📑", csv: "📋",
  png: "🖼️", jpg: "🖼️", json: "📝", txt: "📝",
};

function DownloadLink({ filename }: { filename: string }) {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  const icon = EXT_ICONS[ext] ?? "📁";
  return (
    <a
      href={`/api/download?file=${encodeURIComponent(filename)}`}
      download={filename}
      className="inline-flex items-center gap-2 px-3 py-1.5 my-1 rounded-lg border border-primary/40 bg-primary/10 hover:bg-primary/20 text-primary text-sm font-medium transition-colors no-underline"
    >
      <Download className="w-3.5 h-3.5" />
      <span>{icon} {filename}</span>
    </a>
  );
}

/** Split content on %%DOWNLOAD%%filename%% markers */
function parseContent(raw: string): Array<{ type: "md"; text: string } | { type: "download"; filename: string }> {
  const parts: Array<{ type: "md"; text: string } | { type: "download"; filename: string }> = [];
  const regex = /%%DOWNLOAD%%([^%]+)%%/g;
  let last = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > last) {
      parts.push({ type: "md", text: raw.slice(last, match.index) });
    }
    parts.push({ type: "download", filename: match[1] });
    last = match.index + match[0].length;
  }
  if (last < raw.length) {
    parts.push({ type: "md", text: raw.slice(last) });
  }
  return parts;
}

export function ResultViewer({ content, loading }: Props) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [content]);

  const parts = parseContent(content);

  return (
    <div className="space-y-2">
      {parts.map((part, i) =>
        part.type === "download" ? (
          <DownloadLink key={i} filename={part.filename} />
        ) : (
          <div key={i} className="prose prose-sm prose-invert max-w-none">
            <ReactMarkdown
              components={{
                code({ children, className }) {
                  const lang = className?.replace("language-", "") ?? "";
                  const text = String(children);
                  if (lang === "mermaid") return <MermaidBlock code={text} />;
                  return lang ? (
                    <pre className="bg-muted rounded-lg p-3 overflow-x-auto text-xs">
                      <code>{children}</code>
                    </pre>
                  ) : (
                    <code className="bg-muted px-1 py-0.5 rounded text-xs">{children}</code>
                  );
                },
              }}
            >
              {part.text}
            </ReactMarkdown>
          </div>
        )
      )}

      {loading && (
        <div className="flex items-center gap-2 text-muted-foreground text-sm">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Processing…</span>
        </div>
      )}
      <div ref={bottomRef} />
    </div>
  );
}

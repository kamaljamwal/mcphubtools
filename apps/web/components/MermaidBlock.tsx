"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";

interface Props {
  code: string;
}

export function MermaidBlock({ code }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const mermaid = (await import("mermaid")).default;
        mermaid.initialize({ startOnLoad: false, theme: "dark", securityLevel: "loose" });
        const id = `mermaid-${Math.random().toString(36).slice(2)}`;
        const { svg } = await mermaid.render(id, code.trim());
        if (!cancelled && ref.current) ref.current.innerHTML = svg;
      } catch (e) {
        if (!cancelled) setError(String(e));
      }
    })();
    return () => { cancelled = true; };
  }, [code]);

  const liveUrl = `https://mermaid.live/edit#base64:${btoa(JSON.stringify({ code: code.trim(), mermaid: { theme: "dark" } }))}`;

  return (
    <div className="my-2 rounded-xl border border-border bg-muted/30 overflow-hidden">
      {error ? (
        <pre className="text-xs text-red-400 p-3 overflow-x-auto">{code}</pre>
      ) : (
        <div ref={ref} className="p-4 flex justify-center [&_svg]:max-w-full" />
      )}
      <div className="border-t border-border px-3 py-1.5 flex justify-end">
        <a
          href={liveUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <ExternalLink className="w-3 h-3" />
          Open in Mermaid Live
        </a>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Loader2 } from "lucide-react";
import type { ToolGroup } from "@/app/api/tools/route";

export function ToolList() {
  const [groups, setGroups] = useState<ToolGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    fetch("/api/tools")
      .then((r) => r.json())
      .then((data: ToolGroup[]) => {
        setGroups(data);
        // Collapsed by default
        const open: Record<string, boolean> = {};
        data.forEach((g) => (open[g.server] = false));
        setExpanded(open);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  function toggle(server: string) {
    setExpanded((e) => ({ ...e, [server]: !e[server] }));
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground text-xs py-2">
        <Loader2 className="w-3 h-3 animate-spin" />
        Loading tools…
      </div>
    );
  }

  if (groups.length === 0) {
    return <p className="text-xs text-muted-foreground">No MCP tools available</p>;
  }

  return (
    <div className="space-y-1">
      {groups.map((g) => (
        <div key={g.server}>
          {/* Section header */}
          <button
            onClick={() => toggle(g.server)}
            className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-muted transition-colors text-left"
          >
            {expanded[g.server]
              ? <ChevronDown className="w-3 h-3 text-muted-foreground shrink-0" />
              : <ChevronRight className="w-3 h-3 text-muted-foreground shrink-0" />}
            <span className="text-sm">{g.icon}</span>
            <span className={`text-xs font-semibold ${g.color}`}>{g.label}</span>
            <span className="ml-auto text-xs text-muted-foreground/60">{g.tools.length}</span>
          </button>

          {/* Tool rows */}
          {expanded[g.server] && (
            <div className="ml-5 space-y-0.5">
              {g.tools.map((t) => (
                <div
                  key={t.fullName}
                  className="group px-2 py-1.5 rounded-md hover:bg-muted/50 transition-colors cursor-default"
                  title={t.description}
                >
                  <p className="text-xs font-mono text-foreground/80 leading-none">{t.name}</p>
                  <p className="text-xs text-muted-foreground/70 mt-0.5 leading-snug line-clamp-2">
                    {t.description}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

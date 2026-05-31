const TOOLS = [
  { name: "Excel", color: "bg-green-500/20 text-green-400", icon: "📊" },
  { name: "PowerPoint", color: "bg-orange-500/20 text-orange-400", icon: "📑" },
  { name: "Database", color: "bg-blue-500/20 text-blue-400", icon: "🗄️" },
  { name: "Browser", color: "bg-purple-500/20 text-purple-400", icon: "🌐" },
  { name: "PDF", color: "bg-red-500/20 text-red-400", icon: "📄" },
];

export function ToolBadges() {
  return (
    <div className="flex flex-col gap-1">
      {TOOLS.map((t) => (
        <div
          key={t.name}
          className={`flex items-center gap-2 text-xs px-2 py-1.5 rounded-md ${t.color}`}
        >
          <span>{t.icon}</span>
          <span className="font-medium">{t.name}</span>
        </div>
      ))}
    </div>
  );
}

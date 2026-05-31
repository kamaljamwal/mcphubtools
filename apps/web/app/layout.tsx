import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MCP Tools Hub",
  description: "AI-powered file processing with Excel, PowerPoint, Database, Browser, and PDF tools",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-background antialiased">{children}</body>
    </html>
  );
}

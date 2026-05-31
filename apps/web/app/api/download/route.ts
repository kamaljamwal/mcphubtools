import { NextRequest, NextResponse } from "next/server";
import { createReadStream, existsSync, statSync } from "fs";
import { join, basename } from "path";
import { Readable } from "stream";

const OUTPUTS_DIR = process.env.OUTPUTS_DIR ?? "/outputs";

export async function GET(req: NextRequest) {
  const file = req.nextUrl.searchParams.get("file");

  // Basic path traversal guard
  if (!file || file.includes("..") || file.includes("/")) {
    return new NextResponse("Invalid filename", { status: 400 });
  }

  const filepath = join(OUTPUTS_DIR, basename(file));

  if (!existsSync(filepath)) {
    return new NextResponse("File not found", { status: 404 });
  }

  const stat = statSync(filepath);
  const ext = file.split(".").pop()?.toLowerCase() ?? "";

  const MIME: Record<string, string> = {
    pdf:  "application/pdf",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    xls:  "application/vnd.ms-excel",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    csv:  "text/csv",
    png:  "image/png",
    jpg:  "image/jpeg",
    json: "application/json",
    txt:  "text/plain",
  };

  const contentType = MIME[ext] ?? "application/octet-stream";
  const nodeStream = createReadStream(filepath);
  const webStream = Readable.toWeb(nodeStream) as ReadableStream;

  return new NextResponse(webStream, {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${file}"`,
      "Content-Length": stat.size.toString(),
    },
  });
}

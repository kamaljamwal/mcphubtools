import { NextRequest, NextResponse } from "next/server";
import { writeFile } from "fs/promises";
import { join } from "path";
import { v4 as uuidv4 } from "uuid";

const UPLOADS_DIR = process.env.UPLOADS_DIR ?? "/uploads";

export async function POST(req: NextRequest) {
  const formData = await req.formData();
  const files = formData.getAll("files") as File[];

  if (files.length === 0) {
    return NextResponse.json({ error: "No files provided" }, { status: 400 });
  }

  const savedPaths: string[] = [];

  for (const file of files) {
    const ext = (file.name ?? "upload").split(".").pop() ?? "bin";
    const filename = `${uuidv4()}.${ext}`;
    const filepath = join(UPLOADS_DIR, filename);
    const buffer = Buffer.from(await file.arrayBuffer());
    await writeFile(filepath, buffer);
    savedPaths.push(filepath);
  }

  return NextResponse.json({ paths: savedPaths });
}

import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import {
  S3Client, PutObjectCommand, GetObjectCommand,
  ListObjectsV2Command, DeleteObjectCommand, HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createReadStream, createWriteStream, existsSync } from "fs";
import { join, basename } from "path";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import { z } from "zod";

const PORT = parseInt(process.env.PORT ?? "8010");
const UPLOADS_DIR = process.env.UPLOADS_DIR ?? "/uploads";
const OUTPUTS_DIR = process.env.OUTPUTS_DIR ?? "/outputs";

function makeClient() {
  const region = process.env.AWS_REGION ?? "us-east-1";
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  const endpoint = process.env.S3_ENDPOINT; // for MinIO / custom S3

  if (!accessKeyId || !secretAccessKey) throw new Error("AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY must be set");

  return new S3Client({
    region,
    credentials: { accessKeyId, secretAccessKey },
    ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
  });
}

const DEFAULT_BUCKET = process.env.S3_BUCKET ?? "";

const server = new McpServer({ name: "s3-mcp", version: "1.0.0" });

server.tool(
  "upload_file",
  "Upload a local file (from /uploads or /outputs) to an S3 bucket",
  {
    file_path: z.string().describe("Absolute local path to upload"),
    bucket: z.string().optional().describe("S3 bucket name (uses S3_BUCKET env default)"),
    key: z.string().optional().describe("S3 object key (defaults to filename)"),
    content_type: z.string().optional(),
  },
  async ({ file_path, bucket, key, content_type }) => {
    const s3 = makeClient();
    const b = bucket ?? DEFAULT_BUCKET;
    if (!b) throw new Error("Bucket name required (pass bucket or set S3_BUCKET env var)");
    const k = key ?? basename(file_path);
    const stream = createReadStream(file_path);
    await s3.send(new PutObjectCommand({
      Bucket: b, Key: k, Body: stream,
      ContentType: content_type ?? "application/octet-stream",
    }));
    return { content: [{ type: "text", text: `Uploaded "${file_path}" → s3://${b}/${k}` }] };
  }
);

server.tool(
  "download_file",
  "Download a file from S3 to /outputs",
  {
    bucket: z.string().optional(),
    key: z.string().describe("S3 object key"),
    filename: z.string().optional().describe("Local output filename"),
  },
  async ({ bucket, key, filename }) => {
    const s3 = makeClient();
    const b = bucket ?? DEFAULT_BUCKET;
    if (!b) throw new Error("Bucket name required");
    const res = await s3.send(new GetObjectCommand({ Bucket: b, Key: key }));
    const outPath = join(OUTPUTS_DIR, filename ?? basename(key));
    await pipeline(res.Body as Readable, createWriteStream(outPath));
    return { content: [{ type: "text", text: `Downloaded s3://${b}/${key} → ${outPath}` }] };
  }
);

server.tool(
  "list_objects",
  "List objects in an S3 bucket with optional prefix filter",
  {
    bucket: z.string().optional(),
    prefix: z.string().optional().describe("Key prefix to filter by"),
    max: z.number().int().min(1).max(1000).optional().default(50),
  },
  async ({ bucket, prefix, max }) => {
    const s3 = makeClient();
    const b = bucket ?? DEFAULT_BUCKET;
    if (!b) throw new Error("Bucket name required");
    const res = await s3.send(new ListObjectsV2Command({ Bucket: b, Prefix: prefix, MaxKeys: max }));
    const objects = (res.Contents ?? []).map((o) => ({
      key: o.Key, size: o.Size, lastModified: o.LastModified?.toISOString(),
    }));
    return { content: [{ type: "text", text: JSON.stringify(objects, null, 2) }] };
  }
);

server.tool(
  "delete_object",
  "Delete an object from S3",
  { bucket: z.string().optional(), key: z.string() },
  async ({ bucket, key }) => {
    const s3 = makeClient();
    const b = bucket ?? DEFAULT_BUCKET;
    if (!b) throw new Error("Bucket name required");
    await s3.send(new DeleteObjectCommand({ Bucket: b, Key: key }));
    return { content: [{ type: "text", text: `Deleted s3://${b}/${key}` }] };
  }
);

server.tool(
  "get_presigned_url",
  "Generate a pre-signed URL for temporary access to an S3 object",
  {
    bucket: z.string().optional(),
    key: z.string(),
    operation: z.enum(["get", "put"]).optional().default("get"),
    expires_in: z.number().int().min(60).max(604800).optional().default(3600).describe("Expiry in seconds"),
  },
  async ({ bucket, key, operation, expires_in }) => {
    const s3 = makeClient();
    const b = bucket ?? DEFAULT_BUCKET;
    if (!b) throw new Error("Bucket name required");
    const cmd = operation === "put"
      ? new PutObjectCommand({ Bucket: b, Key: key })
      : new GetObjectCommand({ Bucket: b, Key: key });
    const url = await getSignedUrl(s3, cmd as never, { expiresIn: expires_in });
    return { content: [{ type: "text", text: url }] };
  }
);

const app = express();
const transports: Record<string, SSEServerTransport> = {};
app.get("/sse", async (_req, res) => {
  const t = new SSEServerTransport("/message", res);
  transports[t.sessionId] = t;
  res.on("close", () => delete transports[t.sessionId]);
  await server.connect(t);
});
app.post("/message", async (req, res) => {
  const t = transports[req.query["sessionId"] as string];
  if (!t) { res.status(404).send("Not found"); return; }
  await t.handlePostMessage(req, res);
});
app.get("/health", (_req, res) => res.json({ status: "ok", server: "s3-mcp" }));
app.listen(PORT, () => console.log(`S3 MCP listening on :${PORT}`));

import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import path from "node:path";
import { getUpload, uploadsDirectory } from "@/app/lib/uploads-store";

type RouteContext = { params: Promise<{ id: string }> };

function contentDisposition(filename: string) {
  const fallback = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  const record = await getUpload(id);
  if (!record || record.status !== "published") return new Response("Not found", { status: 404 });

  try {
    const filePath = path.join(uploadsDirectory, `${id}.exe`);
    const fileInfo = await stat(filePath);
    if (!fileInfo.isFile() || fileInfo.size !== record.size) return new Response("Not found", { status: 404 });

    return new Response(Readable.toWeb(createReadStream(filePath)) as ReadableStream, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": contentDisposition(record.name),
        "Content-Length": String(fileInfo.size),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "public, max-age=60",
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return new Response("Not found", { status: 404 });
    console.error("Failed to stream a public program.", error);
    return new Response("Program unavailable", { status: 500 });
  }
}

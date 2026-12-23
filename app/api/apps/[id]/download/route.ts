import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { appAssetPath, findApp } from "../../../../lib/apps-store";

type RouteContext = { params: Promise<{ id: string }> };

function contentDisposition(filename: string) {
  const fallback = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  const app = await findApp(id);
  const file = app?.package;
  if (!app || app.status !== "published" || app.platform !== "android" || file?.kind !== "apk") {
    return new Response("Not found", { status: 404 });
  }

  try {
    const filePath = appAssetPath(file);
    const fileInfo = await stat(filePath);
    if (!fileInfo.isFile() || fileInfo.size !== file.size) return new Response("Not found", { status: 404 });
    return new Response(Readable.toWeb(createReadStream(filePath)) as ReadableStream, {
      headers: {
        "Content-Type": "application/vnd.android.package-archive",
        "Content-Disposition": contentDisposition(file.name),
        "Content-Length": String(fileInfo.size),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "public, max-age=60",
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return new Response("Not found", { status: 404 });
    console.error("Failed to stream Android APK.", error);
    return new Response("App package unavailable", { status: 500 });
  }
}

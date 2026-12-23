import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { isAdminRequest } from "../../../../lib/admin-auth";
import { appAssetPath, findAppAsset } from "../../../../lib/apps-store";

type RouteContext = { params: Promise<{ assetId: string }> };

export async function GET(request: Request, context: RouteContext) {
  const { assetId } = await context.params;
  const found = await findAppAsset(assetId);
  const admin = await isAdminRequest(request);
  if (!found || (!admin && found.app.status !== "published") || (found.asset.kind !== "icon" && found.asset.kind !== "screenshot")) {
    return new Response("Not found", { status: 404 });
  }

  try {
    const filePath = appAssetPath(found.asset);
    const fileInfo = await stat(filePath);
    if (!fileInfo.isFile() || fileInfo.size !== found.asset.size) return new Response("Not found", { status: 404 });
    return new Response(Readable.toWeb(createReadStream(filePath)) as ReadableStream, {
      headers: {
        "Content-Type": found.asset.mimeType,
        "Content-Length": String(fileInfo.size),
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(found.asset.name)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": found.app.status === "published" ? "public, max-age=300" : "private, no-store",
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return new Response("Not found", { status: 404 });
    console.error("Failed to serve app image.", error);
    return new Response("Asset unavailable", { status: 500 });
  }
}

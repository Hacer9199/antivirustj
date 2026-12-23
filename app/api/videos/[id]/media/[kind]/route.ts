import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { isAdminRequest } from "../../../../../lib/admin-auth";
import { findVideo, videoAssetPath } from "../../../../../lib/videos-store";

type RouteContext = { params: Promise<{ id: string; kind: string }> };

function rangeResponse(request: Request, size: number) {
  const range = request.headers.get("range");
  if (!range) return { status: 200, start: 0, end: size - 1 };
  const match = range.match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (!match[1] && !match[2]) || size <= 0) return null;

  let start: number;
  let end: number;
  if (!match[1]) {
    const suffixLength = Number(match[2]);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) return null;
    start = Math.max(0, size - suffixLength);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : size - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || start > end) return null;
    end = Math.min(end, size - 1);
  }
  return { status: 206, start, end };
}

export async function GET(request: Request, context: RouteContext) {
  const { id, kind } = await context.params;
  if (!/^[\da-f-]{36}$/i.test(id) || (kind !== "video" && kind !== "thumbnail")) return new Response("Not found", { status: 404 });

  const video = await findVideo(id);
  const isAdmin = await isAdminRequest(request);
  if (!video || (video.status !== "published" && !isAdmin)) return new Response("Not found", { status: 404 });
  const asset = kind === "video" ? video.video : video.thumbnail;
  if (!asset) return new Response("Not found", { status: 404 });

  try {
    const filePath = videoAssetPath(asset);
    const fileInfo = await stat(filePath);
    if (!fileInfo.isFile() || fileInfo.size !== asset.size) return new Response("Not found", { status: 404 });

    const selectedRange = kind === "video" ? rangeResponse(request, fileInfo.size) : { status: 200, start: 0, end: fileInfo.size - 1 };
    if (!selectedRange) {
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${fileInfo.size}`, "Accept-Ranges": "bytes", "Cache-Control": "no-store" },
      });
    }

    const headers = new Headers({
      "Content-Type": asset.mimeType,
      "Content-Length": String(selectedRange.end - selectedRange.start + 1),
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(asset.name)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": video.status === "published" ? "public, max-age=60" : "private, no-store",
    });
    if (kind === "video") {
      headers.set("Accept-Ranges", "bytes");
      if (selectedRange.status === 206) headers.set("Content-Range", `bytes ${selectedRange.start}-${selectedRange.end}/${fileInfo.size}`);
    }
    const stream = createReadStream(filePath, { start: selectedRange.start, end: selectedRange.end });
    return new Response(Readable.toWeb(stream) as ReadableStream, { status: selectedRange.status, headers });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return new Response("Not found", { status: 404 });
    console.error("Failed to stream video media.", error);
    return new Response("Media unavailable", { status: 500 });
  }
}

import { isAdminConfigured, isAdminRequest, isSameOriginMutation } from "../../../lib/admin-auth";
import {
  consumeStagedVideoAssets,
  deleteVideo,
  findVideo,
  readStagedVideoAsset,
  removeUnreferencedVideoAssets,
  updateVideo,
  type VideoStatus,
} from "../../../lib/videos-store";

type RouteContext = { params: Promise<{ id: string }> };

function adminError() {
  if (!isAdminConfigured()) return Response.json({ error: "Калиди сервер танзим нашудааст." }, { status: 503 });
  return Response.json({ error: "Барои ин амал ворид шудан лозим аст." }, { status: 401 });
}

function validVideoStatus(value: unknown): value is VideoStatus {
  return value === "draft" || value === "published";
}

async function readJson(request: Request) {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && (!/^\d+$/.test(contentLength) || Number(contentLength) > 16 * 1024)) return null;
  try {
    return await request.json() as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function PUT(request: Request, context: RouteContext) {
  if (!(await isAdminRequest(request))) return adminError();
  if (!isSameOriginMutation(request)) return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });

  const input = await readJson(request);
  if (!input) return Response.json({ error: "Маълумоти видео бояд JSON-и дуруст бошад." }, { status: 400 });
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const description = typeof input.description === "string" ? input.description.trim() : "";
  const status = input.status;
  if (!title || title.length > 160 || description.length > 3000 || !validVideoStatus(status)) {
    return Response.json({ error: "Номи видео, тавсиф ва ҳолати дурустро ворид кунед." }, { status: 400 });
  }

  const { id } = await context.params;
  const existing = await findVideo(id);
  if (!existing) return Response.json({ error: "Видео ёфт нашуд." }, { status: 404 });

  const videoAssetId = typeof input.videoAssetId === "string" ? input.videoAssetId : "";
  const thumbnailAssetId = typeof input.thumbnailAssetId === "string" ? input.thumbnailAssetId : "";
  const removeThumbnail = input.removeThumbnail === true;
  try {
    const video = videoAssetId ? await readStagedVideoAsset(videoAssetId, "video") : existing.video;
    const newThumbnail = thumbnailAssetId ? await readStagedVideoAsset(thumbnailAssetId, "thumbnail") : undefined;
    const thumbnail = newThumbnail ?? (removeThumbnail ? undefined : existing.thumbnail);
    if (!video || (videoAssetId && video.id === existing.video.id) || (thumbnailAssetId && !newThumbnail)) {
      return Response.json({ error: "Файли нав интихобшуда ёфт нашуданд; онҳоро аз нав бор кунед." }, { status: 400 });
    }
    if (status === "published" && !thumbnail) return Response.json({ error: "Барои нашри видео thumbnail бор кунед." }, { status: 400 });

    const updated = await updateVideo(id, { title, description, status, video, thumbnail });
    if (!updated) return Response.json({ error: "Видео ҳангоми таҳрир ёфт нашуд." }, { status: 404 });
    await consumeStagedVideoAssets([videoAssetId, thumbnailAssetId].filter(Boolean));
    await removeUnreferencedVideoAssets([existing.video, existing.thumbnail]);
    return Response.json({ video: updated }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to update video.", error);
    return Response.json({ error: "Тағйироти видеоро дар сервер сабт кардан нашуд." }, { status: 500 });
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  if (!(await isAdminRequest(request))) return adminError();
  if (!isSameOriginMutation(request)) return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });
  const input = await readJson(request);
  if (!input || !validVideoStatus(input.status)) return Response.json({ error: "Ҳолати видео бояд draft ё published бошад." }, { status: 400 });

  const { id } = await context.params;
  const existing = await findVideo(id);
  if (!existing) return Response.json({ error: "Видео ёфт нашуд." }, { status: 404 });
  if (input.status === "published" && !existing.thumbnail) return Response.json({ error: "Барои нашри видео thumbnail бор кунед." }, { status: 400 });
  const video = await updateVideo(id, { status: input.status });
  return Response.json({ video }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(request: Request, context: RouteContext) {
  if (!(await isAdminRequest(request))) return adminError();
  if (!isSameOriginMutation(request)) return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });

  const { id } = await context.params;
  const removed = await deleteVideo(id);
  if (!removed) return Response.json({ error: "Видео ёфт нашуд." }, { status: 404 });
  await removeUnreferencedVideoAssets([removed.video, removed.thumbnail]);
  return Response.json({ deleted: true }, { headers: { "Cache-Control": "no-store" } });
}

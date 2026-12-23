import { isAdminConfigured, isAdminRequest, isSameOriginMutation } from "../../lib/admin-auth";
import {
  consumeStagedVideoAssets,
  createVideo,
  listVideos,
  readStagedVideoAsset,
  type VideoStatus,
} from "../../lib/videos-store";

function adminError() {
  if (!isAdminConfigured()) return Response.json({ error: "Калиди сервер танзим нашудааст." }, { status: 503 });
  return Response.json({ error: "Барои ин амал ворид шудан лозим аст." }, { status: 401 });
}

function validVideoStatus(value: unknown): value is VideoStatus {
  return value === "draft" || value === "published";
}

export async function GET(request: Request) {
  try {
    const videos = await listVideos();
    const visibleVideos = (await isAdminRequest(request)) ? videos : videos.filter((video) => video.status === "published");
    return Response.json({ videos: visibleVideos }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to read videos.", error);
    return Response.json({ error: "Рӯйхати видеоҳоро аз сервер хондан нашуд." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!(await isAdminRequest(request))) return adminError();
  if (!isSameOriginMutation(request)) return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });

  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && (!/^\d+$/.test(contentLength) || Number(contentLength) > 16 * 1024)) {
    return Response.json({ error: "Маълумоти видео нодуруст ё аз ҳад калон аст." }, { status: 413 });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Маълумоти видео бояд JSON-и дуруст бошад." }, { status: 400 });
  }

  const value = input as Record<string, unknown> | null;
  const title = typeof value?.title === "string" ? value.title.trim() : "";
  const description = typeof value?.description === "string" ? value.description.trim() : "";
  const status = value?.status;
  const videoAssetId = typeof value?.videoAssetId === "string" ? value.videoAssetId : "";
  const thumbnailAssetId = typeof value?.thumbnailAssetId === "string" ? value.thumbnailAssetId : "";
  if (!title || title.length > 160 || description.length > 3000 || !validVideoStatus(status) || !videoAssetId) {
    return Response.json({ error: "Номи видео, тавсиф ва ҳолати дурустро ворид кунед." }, { status: 400 });
  }
  if (status === "published" && !thumbnailAssetId) {
    return Response.json({ error: "Барои нашри видео thumbnail бор кунед." }, { status: 400 });
  }

  try {
    const video = await readStagedVideoAsset(videoAssetId, "video");
    const thumbnail = thumbnailAssetId ? await readStagedVideoAsset(thumbnailAssetId, "thumbnail") : null;
    if (!video || (thumbnailAssetId && !thumbnail)) return Response.json({ error: "Файли видео ё thumbnail ёфт нашуд; онро аз нав бор кунед." }, { status: 400 });
    const record = await createVideo({ title, description, status, video, thumbnail: thumbnail ?? undefined });
    await consumeStagedVideoAssets([videoAssetId, ...(thumbnailAssetId ? [thumbnailAssetId] : [])]);
    return Response.json({ video: record }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to save video metadata.", error);
    return Response.json({ error: "Маълумоти видеоро дар сервер сабт кардан нашуд." }, { status: 500 });
  }
}

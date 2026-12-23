import { isAdminConfigured, isAdminRequest, isSameOriginMutation } from "../../../lib/admin-auth";
import {
  pruneExpiredStagedVideoAssets,
  storeVideoAsset,
  VideoAssetValidationError,
  VideoUploadTooLargeError,
  type VideoAssetKind,
} from "../../../lib/videos-store";

const VIDEO_MAX_SIZE = 1024 * 1024 * 1024;
const THUMBNAIL_MAX_SIZE = 8 * 1024 * 1024;

export async function POST(request: Request) {
  if (!isAdminConfigured()) return Response.json({ error: "Калиди сервер танзим нашудааст." }, { status: 503 });
  if (!(await isAdminRequest(request))) return Response.json({ error: "Барои ин амал ворид шудан лозим аст." }, { status: 401 });
  if (!isSameOriginMutation(request)) return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });

  const url = new URL(request.url);
  const kind = url.searchParams.get("kind");
  const filename = url.searchParams.get("filename") ?? "";
  if (kind !== "video" && kind !== "thumbnail") return Response.json({ error: "Навъи файл нодуруст аст." }, { status: 400 });
  if (!filename || filename.length > 255) return Response.json({ error: "Номи файл нодуруст аст." }, { status: 400 });

  const contentLength = request.headers.get("content-length");
  const maximumSize = kind === "video" ? VIDEO_MAX_SIZE : THUMBNAIL_MAX_SIZE;
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) return Response.json({ error: "Андозаи дархост нодуруст аст." }, { status: 400 });
    if (Number(contentLength) > maximumSize) return Response.json({ error: "Андозаи файл аз ҳадди иҷозатшуда зиёд аст." }, { status: 413 });
  }
  if (!request.body) return Response.json({ error: "Файл интихоб нашудааст." }, { status: 400 });

  try {
    await pruneExpiredStagedVideoAssets();
    const asset = await storeVideoAsset(request.body, kind as VideoAssetKind, filename);
    return Response.json({ asset }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof VideoUploadTooLargeError) return Response.json({ error: "Видео то 1 ГБ ва thumbnail то 8 МБ буда метавонад." }, { status: 413 });
    if (error instanceof VideoAssetValidationError) return Response.json({ error: error.message }, { status: 415 });
    console.error("Failed to store a video asset.", error);
    return Response.json({ error: "Файлро дар нигоҳдории сервер сабт кардан нашуд." }, { status: 500 });
  }
}

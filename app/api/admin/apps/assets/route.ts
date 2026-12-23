import { isAdminConfigured, isAdminRequest, isSameOriginMutation } from "../../../../lib/admin-auth";
import {
  AppAssetValidationError,
  AppUploadTooLargeError,
  MAX_APP_IMAGE_SIZE,
  MAX_APP_PACKAGE_SIZE,
  pruneExpiredStagedAppAssets,
  storeAppAsset,
  type AppAssetKind,
  type AppPlatform,
} from "../../../../lib/apps-store";

const packageKinds = new Set<AppAssetKind>(["apk", "aab", "ipa"]);
const imageKinds = new Set<AppAssetKind>(["icon", "screenshot"]);

export async function POST(request: Request) {
  if (!isAdminConfigured()) return Response.json({ error: "Калиди сервер танзим нашудааст." }, { status: 503 });
  if (!(await isAdminRequest(request))) return Response.json({ error: "Барои ин амал ворид шудан лозим аст." }, { status: 401 });
  if (!isSameOriginMutation(request)) return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });

  const url = new URL(request.url);
  const kind = url.searchParams.get("kind") as AppAssetKind | null;
  const filename = url.searchParams.get("filename") ?? "";
  const platform = url.searchParams.get("platform") as AppPlatform | null;
  if ((!kind || (!packageKinds.has(kind) && !imageKinds.has(kind))) || (platform !== "android" && platform !== "ios")) {
    return Response.json({ error: "Платформа ё навъи файл нодуруст аст." }, { status: 400 });
  }
  if (!filename || filename.length > 255) return Response.json({ error: "Номи файл нодуруст аст." }, { status: 400 });
  const maximumSize = packageKinds.has(kind) ? MAX_APP_PACKAGE_SIZE : MAX_APP_IMAGE_SIZE;
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) return Response.json({ error: "Андозаи дархост нодуруст аст." }, { status: 400 });
    if (Number(contentLength) > maximumSize) return Response.json({ error: "Андозаи файл аз ҳадди иҷозатшуда зиёд аст." }, { status: 413 });
  }
  if (!request.body) return Response.json({ error: "Файл интихоб нашудааст." }, { status: 400 });

  try {
    await pruneExpiredStagedAppAssets();
    const asset = await storeAppAsset(request.body, kind, filename, platform);
    return Response.json({ asset }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AppUploadTooLargeError) return Response.json({ error: "Пакет то 4 ГБ ва ҳар тасвир то 8 МБ буда метавонад." }, { status: 413 });
    if (error instanceof AppAssetValidationError) return Response.json({ error: error.message }, { status: 415 });
    console.error("Failed to store an app asset.", error);
    return Response.json({ error: "Файлро дар нигоҳдории сервер сабт кардан нашуд." }, { status: 500 });
  }
}

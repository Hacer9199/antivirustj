import { isAdminConfigured, isAdminRequest, isSameOriginMutation } from "../../../../lib/admin-auth";
import {
  consumeStagedAppAssets,
  deleteApp,
  findApp,
  readStagedAppAsset,
  removeUnreferencedAppAssets,
  updateApp,
  validateAppDetails,
  type AppAssetKind,
  type AppInput,
} from "../../../../lib/apps-store";

type RouteContext = { params: Promise<{ id: string }> };
const MAX_METADATA_SIZE = 32 * 1024;

function adminError() {
  if (!isAdminConfigured()) return Response.json({ error: "Калиди сервер танзим нашудааст." }, { status: 503 });
  return Response.json({ error: "Барои ин амал ворид шудан лозим аст." }, { status: 401 });
}

async function readJson(request: Request) {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && (!/^\d+$/.test(contentLength) || Number(contentLength) > MAX_METADATA_SIZE)) return null;
  try {
    return await request.json() as Record<string, unknown>;
  } catch {
    return null;
  }
}

function readAssetIds(value: unknown) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 6 || !value.every((id) => typeof id === "string" && id.length <= 64)) return null;
  return [...new Set(value as string[])];
}

function packageKindMatches(kind: AppAssetKind, platform: "android" | "ios") {
  return platform === "android" ? kind === "apk" || kind === "aab" : kind === "ipa";
}

export async function PUT(request: Request, context: RouteContext) {
  if (!(await isAdminRequest(request))) return adminError();
  if (!isSameOriginMutation(request)) return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });
  const input = await readJson(request);
  if (!input) return Response.json({ error: "Маълумоти барнома бояд JSON-и дуруст ва хурд бошад." }, { status: 400 });
  const details = validateAppDetails(input);
  const screenshotAssetIds = readAssetIds(input.screenshotAssetIds);
  if (!details || !screenshotAssetIds) return Response.json({ error: "Номи барнома, версия ва ҳолати дурустро ворид кунед." }, { status: 400 });

  const { id } = await context.params;
  const existing = await findApp(id);
  if (!existing) return Response.json({ error: "Барнома ёфт нашуд." }, { status: 404 });
  if (details.platform !== existing.platform) return Response.json({ error: "Платформаи барномаи мавҷуда тағйир дода намешавад." }, { status: 400 });

  const packageAssetId = typeof input.packageAssetId === "string" ? input.packageAssetId : "";
  const iconAssetId = typeof input.iconAssetId === "string" ? input.iconAssetId : "";
  const removeIcon = input.removeIcon === true;
  const removeScreenshots = input.removeScreenshots === true;
  try {
    const packageAsset = packageAssetId ? await readStagedAppAsset(packageAssetId) : existing.package;
    const newIcon = iconAssetId ? await readStagedAppAsset(iconAssetId, "icon") : undefined;
    const newScreenshots = await Promise.all(screenshotAssetIds.map((assetId) => readStagedAppAsset(assetId, "screenshot")));
    if ((packageAssetId && (!packageAsset || !packageKindMatches(packageAsset.kind, details.platform))) ||
      (iconAssetId && !newIcon) || newScreenshots.some((asset) => !asset)) {
      return Response.json({ error: "Яке аз файлҳои нав нодуруст ё кӯҳна аст; онро аз нав бор кунед." }, { status: 400 });
    }
    const icon = newIcon ?? (removeIcon ? undefined : existing.icon);
    const screenshots = screenshotAssetIds.length > 0 ? newScreenshots.filter((asset) => asset !== null) : removeScreenshots ? [] : existing.screenshots;
    if (details.platform === "android" && !packageAsset) return Response.json({ error: "Барои Android файли APK ё AAB лозим аст." }, { status: 400 });

    const updated = await updateApp(id, {
      ...details,
      package: packageAsset ?? undefined,
      icon,
      screenshots,
    } satisfies Partial<AppInput>);
    if (!updated) return Response.json({ error: "Барнома ҳангоми таҳрир ёфт нашуд." }, { status: 404 });
    await consumeStagedAppAssets([packageAssetId, iconAssetId, ...screenshotAssetIds].filter(Boolean));
    await removeUnreferencedAppAssets([existing.package, existing.icon, ...existing.screenshots]);
    return Response.json({ app: updated }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to update app.", error);
    return Response.json({ error: "Тағйироти барномаро дар сервер сабт кардан нашуд." }, { status: 500 });
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  if (!(await isAdminRequest(request))) return adminError();
  if (!isSameOriginMutation(request)) return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });
  const input = await readJson(request);
  if (!input || (input.status !== "published" && input.status !== "hidden")) {
    return Response.json({ error: "Ҳолати барнома бояд published ё hidden бошад." }, { status: 400 });
  }
  const { id } = await context.params;
  const existing = await findApp(id);
  if (!existing) return Response.json({ error: "Барнома ёфт нашуд." }, { status: 404 });
  if (input.status === "published" && existing.platform === "android" && !existing.package) {
    return Response.json({ error: "Барои нашри Android файли APK ё AAB лозим аст." }, { status: 400 });
  }
  try {
    const app = await updateApp(id, { status: input.status });
    return Response.json({ app }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to change app visibility.", error);
    return Response.json({ error: "Ҳолати барномаро тағйир додан нашуд." }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  if (!(await isAdminRequest(request))) return adminError();
  if (!isSameOriginMutation(request)) return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });
  const { id } = await context.params;
  try {
    const removed = await deleteApp(id);
    if (!removed) return Response.json({ error: "Барнома ёфт нашуд." }, { status: 404 });
    await removeUnreferencedAppAssets([removed.package, removed.icon, ...removed.screenshots]);
    return Response.json({ deleted: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to delete app.", error);
    return Response.json({ error: "Барнома ё файлҳои вобастааш нест карда нашуданд." }, { status: 500 });
  }
}

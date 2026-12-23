import {
  consumeStagedAppAssets,
  createApp,
  listApps,
  readStagedAppAsset,
  validateAppDetails,
  type AppAssetKind,
  type AppInput,
} from "../../../lib/apps-store";
import { isAdminConfigured, isAdminRequest, isSameOriginMutation } from "../../../lib/admin-auth";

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

export async function GET(request: Request) {
  if (!(await isAdminRequest(request))) return adminError();
  try {
    return Response.json({ apps: await listApps() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to read admin apps.", error);
    return Response.json({ error: "Рӯйхати барномаҳоро аз сервер хондан нашуд." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!(await isAdminRequest(request))) return adminError();
  if (!isSameOriginMutation(request)) return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });

  const input = await readJson(request);
  if (!input) return Response.json({ error: "Маълумоти барнома бояд JSON-и дуруст ва хурд бошад." }, { status: 400 });
  const details = validateAppDetails(input);
  const packageAssetId = typeof input.packageAssetId === "string" ? input.packageAssetId : "";
  const iconAssetId = typeof input.iconAssetId === "string" ? input.iconAssetId : "";
  const screenshotAssetIds = readAssetIds(input.screenshotAssetIds);
  if (!details || !screenshotAssetIds || (details.platform === "android" && !packageAssetId)) {
    return Response.json({ error: "Ном, версия, платформа ва файлҳои лозимиро дуруст ворид кунед." }, { status: 400 });
  }

  try {
    const packageAsset = packageAssetId ? await readStagedAppAsset(packageAssetId) : null;
    const icon = iconAssetId ? await readStagedAppAsset(iconAssetId, "icon") : null;
    const screenshots = await Promise.all(screenshotAssetIds.map((id) => readStagedAppAsset(id, "screenshot")));
    if ((packageAssetId && (!packageAsset || !packageKindMatches(packageAsset.kind, details.platform))) ||
      (iconAssetId && !icon) || screenshots.some((asset) => !asset) ||
      (details.platform === "android" && !packageAsset)) {
      return Response.json({ error: "Яке аз файлҳои боршуда нодуруст ё кӯҳна аст; онро аз нав бор кунед." }, { status: 400 });
    }

    const record = await createApp({
      ...details,
      package: packageAsset ?? undefined,
      icon: icon ?? undefined,
      screenshots: screenshots.filter((asset) => asset !== null),
    } satisfies AppInput);
    await consumeStagedAppAssets([packageAssetId, iconAssetId, ...screenshotAssetIds].filter(Boolean));
    return Response.json({ app: record }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to save app metadata.", error);
    return Response.json({ error: "Маълумоти барномаро дар сервер сабт кардан нашуд." }, { status: 500 });
  }
}

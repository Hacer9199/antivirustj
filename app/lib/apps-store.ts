import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readFile, readdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

export type AppPlatform = "android" | "ios";
export type AppStatus = "published" | "hidden";
export type AppAssetKind = "apk" | "aab" | "ipa" | "icon" | "screenshot";

export type StoredAppAsset = {
  id: string;
  name: string;
  kind: AppAssetKind;
  mimeType: string;
  extension: string;
  size: number;
};

export type StoredApp = {
  id: string;
  platform: AppPlatform;
  name: string;
  description: string;
  version: string;
  category: string;
  status: AppStatus;
  package?: StoredAppAsset;
  icon?: StoredAppAsset;
  screenshots: StoredAppAsset[];
  appStoreUrl: string;
  testFlightUrl: string;
  createdAt: string;
  updatedAt: string;
};

export type AppDetails = Pick<StoredApp, "platform" | "name" | "description" | "version" | "category" | "status" | "appStoreUrl" | "testFlightUrl">;
export type AppInput = AppDetails & Pick<StoredApp, "package" | "icon" | "screenshots">;

type StagedAppAsset = StoredAppAsset & { stagedAt: string };

export class AppUploadTooLargeError extends Error {}
export class AppAssetValidationError extends Error {}

export const appMediaDirectory = path.join(process.cwd(), "data", "app-media");
export const MAX_APP_PACKAGE_SIZE = 4 * 1024 * 1024 * 1024;
export const MAX_APP_IMAGE_SIZE = 8 * 1024 * 1024;
export const MAX_APP_SCREENSHOTS = 6;
const appsFile = path.join(process.cwd(), "data", "apps.json");
let mutationQueue: Promise<void> = Promise.resolve();

function isUuid(value: string) {
  return /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(value);
}

function safeFilename(filename: string) {
  const cleaned = filename.replace(/[\\/\u0000-\u001f\u007f]/g, "").trim().slice(0, 160);
  return cleaned || "upload";
}

function imageType(bytes: Buffer) {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mimeType: "image/png", extension: "png" };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mimeType: "image/jpeg", extension: "jpg" };
  }
  if (bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP") {
    return { mimeType: "image/webp", extension: "webp" };
  }
  const gifHeader = bytes.subarray(0, 6).toString("ascii");
  if (gifHeader === "GIF87a" || gifHeader === "GIF89a") {
    return { mimeType: "image/gif", extension: "gif" };
  }
  return null;
}

function isZipSignature(bytes: Buffer) {
  return bytes.length >= 4 && (
    bytes.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])) ||
    bytes.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x05, 0x06])) ||
    bytes.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x07, 0x08]))
  );
}

async function writeApps(apps: StoredApp[]) {
  await mkdir(path.dirname(appsFile), { recursive: true });
  const temporaryFile = `${appsFile}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryFile, JSON.stringify(apps, null, 2), { encoding: "utf8", flag: "wx" });
    await rename(temporaryFile, appsFile);
  } catch (error) {
    await unlink(temporaryFile).catch(() => undefined);
    throw error;
  }
}

async function mutateApps<T>(change: (apps: StoredApp[]) => { apps: StoredApp[]; result: T }) {
  const operation = mutationQueue.then(async () => {
    const currentApps = await listApps();
    const { apps, result } = change(currentApps);
    await writeApps(apps);
    return result;
  });
  mutationQueue = operation.then(() => undefined, () => undefined);
  return operation;
}

export async function listApps() {
  try {
    const value: unknown = JSON.parse(await readFile(appsFile, "utf8"));
    if (!Array.isArray(value)) throw new Error("Stored apps have an invalid format.");
    return (value as StoredApp[]).sort((first, second) => second.createdAt.localeCompare(first.createdAt));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export async function findApp(id: string) {
  return (await listApps()).find((app) => app.id === id) ?? null;
}

export async function createApp(input: AppInput) {
  const now = new Date().toISOString();
  const app: StoredApp = { ...input, id: randomUUID(), createdAt: now, updatedAt: now };
  return mutateApps((apps) => ({ apps: [app, ...apps], result: app }));
}

export async function updateApp(id: string, input: Partial<AppInput>) {
  return mutateApps((apps) => {
    const index = apps.findIndex((app) => app.id === id);
    if (index < 0) return { apps, result: null };
    const updated: StoredApp = { ...apps[index], ...input, updatedAt: new Date().toISOString() };
    const nextApps = [...apps];
    nextApps[index] = updated;
    return { apps: nextApps, result: updated };
  });
}

export async function deleteApp(id: string) {
  return mutateApps((apps) => {
    const removed = apps.find((app) => app.id === id) ?? null;
    return { apps: apps.filter((app) => app.id !== id), result: removed };
  });
}

export function appAssetPath(asset: StoredAppAsset) {
  if (!isUuid(asset.id) || !/^[a-z\d]{1,10}$/i.test(asset.extension)) {
    throw new Error("Stored app asset reference is invalid.");
  }
  return path.join(appMediaDirectory, `${asset.id}.${asset.extension}`);
}

export async function storeAppAsset(
  body: ReadableStream<Uint8Array>,
  kind: AppAssetKind,
  filename: string,
  platform: AppPlatform,
) {
  const name = safeFilename(filename);
  const filenameExtension = name.match(/\.([a-z\d]{1,10})$/i)?.[1].toLowerCase();
  const packageKind = kind === "apk" || kind === "aab" || kind === "ipa";
  const validPackagePlatform = (kind === "apk" || kind === "aab") ? platform === "android" : kind === "ipa" ? platform === "ios" : true;
  if (!validPackagePlatform || (packageKind && filenameExtension !== kind)) {
    throw new AppAssetValidationError("Формати файл ва платформа мувофиқат намекунанд.");
  }
  if ((kind === "icon" || kind === "screenshot") && !["png", "jpg", "jpeg", "webp", "gif"].includes(filenameExtension ?? "")) {
    throw new AppAssetValidationError("Лого ва скриншот бояд PNG, JPEG, WEBP ё GIF бошанд.");
  }

  const maximumSize = packageKind ? MAX_APP_PACKAGE_SIZE : MAX_APP_IMAGE_SIZE;
  const id = randomUUID();
  const temporaryPath = path.join(appMediaDirectory, `${id}.tmp`);
  const signature = Buffer.alloc(12);
  let signatureLength = 0;
  let size = 0;
  const validate = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      size += chunk.length;
      if (size > maximumSize) {
        callback(new AppUploadTooLargeError());
        return;
      }
      const bytes = Buffer.from(chunk);
      const signatureBytes = Math.min(signature.length - signatureLength, bytes.length);
      if (signatureBytes > 0) {
        bytes.copy(signature, signatureLength, 0, signatureBytes);
        signatureLength += signatureBytes;
      }
      callback(null, bytes);
    },
  });

  let finalPath: string | null = null;
  let metadataPath: string | null = null;
  try {
    await mkdir(appMediaDirectory, { recursive: true });
    await pipeline(
      Readable.fromWeb(body as import("node:stream/web").ReadableStream<Uint8Array>),
      validate,
      createWriteStream(temporaryPath, { flags: "wx" }),
    );

    let detectedType: { mimeType: string; extension: string } | null = null;
    if (packageKind) {
      if (!isZipSignature(signature.subarray(0, signatureLength))) {
        throw new AppAssetValidationError("Файли APK, AAB ва IPA бояд бастаи ZIP-и дуруст бошанд.");
      }
      detectedType = {
        mimeType: kind === "apk" ? "application/vnd.android.package-archive" : "application/octet-stream",
        extension: kind,
      };
    } else {
      detectedType = imageType(signature.subarray(0, signatureLength));
      if (!detectedType || (filenameExtension !== detectedType.extension && !(filenameExtension === "jpeg" && detectedType.extension === "jpg"))) {
        throw new AppAssetValidationError("Мундариҷаи тасвир бо формати номи файл мувофиқат намекунад.");
      }
    }

    const asset: StoredAppAsset = { id, name, kind, mimeType: detectedType.mimeType, extension: detectedType.extension, size };
    finalPath = appAssetPath(asset);
    metadataPath = path.join(appMediaDirectory, `${id}.json`);
    await rename(temporaryPath, finalPath);
    await writeFile(metadataPath, JSON.stringify({ ...asset, stagedAt: new Date().toISOString() } satisfies StagedAppAsset), {
      encoding: "utf8",
      flag: "wx",
    });
    return asset;
  } catch (error) {
    await Promise.all([temporaryPath, ...(finalPath ? [finalPath] : []), ...(metadataPath ? [metadataPath] : [])].map((file) => unlink(file).catch(() => undefined)));
    throw error;
  }
}

export async function readStagedAppAsset(id: string, expectedKind?: AppAssetKind): Promise<StoredAppAsset | null> {
  if (!isUuid(id)) return null;
  try {
    const staged = JSON.parse(await readFile(path.join(appMediaDirectory, `${id}.json`), "utf8")) as StagedAppAsset;
    if (staged.id !== id || (expectedKind && staged.kind !== expectedKind) || !Number.isSafeInteger(staged.size) || staged.size <= 0) return null;
    const file = await stat(appAssetPath(staged));
    return file.isFile() && file.size === staged.size ? staged : null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function consumeStagedAppAssets(ids: string[]) {
  await Promise.all(ids.filter(isUuid).map((id) => unlink(path.join(appMediaDirectory, `${id}.json`)).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  })));
}

export async function removeUnreferencedAppAssets(candidates: Array<StoredAppAsset | undefined>) {
  const apps = await listApps();
  const referencedIds = new Set(apps.flatMap((app) => [app.package, app.icon, ...app.screenshots].flatMap((asset) => asset ? [asset.id] : [])));
  await Promise.all(candidates.filter((asset): asset is StoredAppAsset => asset !== undefined && !referencedIds.has(asset.id)).map(async (asset) => {
    const filePath = appAssetPath(asset);
    await Promise.all([filePath, path.join(appMediaDirectory, `${asset.id}.json`)].map((item) => unlink(item).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    })));
  }));
}

export async function removeStagedAppAsset(id: string) {
  if (!isUuid(id)) return;
  const apps = await listApps();
  const referencedIds = new Set(apps.flatMap((app) => [app.package, app.icon, ...app.screenshots].flatMap((asset) => asset ? [asset.id] : [])));
  if (referencedIds.has(id)) return;
  const asset = await readStagedAppAsset(id);
  if (asset) await removeUnreferencedAppAssets([asset]);
}

export async function pruneExpiredStagedAppAssets() {
  let entries;
  try {
    entries = await readdir(appMediaDirectory, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const stagedIds = entries.filter((entry) => entry.isFile() && /^[\da-f-]{36}\.json$/i.test(entry.name)).map((entry) => entry.name.slice(0, -5));
  for (const id of stagedIds) {
    try {
      const staged = JSON.parse(await readFile(path.join(appMediaDirectory, `${id}.json`), "utf8")) as StagedAppAsset;
      if (Date.parse(staged.stagedAt) < cutoff) await removeStagedAppAsset(id);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
}

export async function findAppAsset(id: string) {
  if (!isUuid(id)) return null;
  const app = (await listApps()).find((item) => [item.package, item.icon, ...item.screenshots].some((asset) => asset?.id === id));
  if (!app) return null;
  const asset = [app.package, app.icon, ...app.screenshots].find((item) => item?.id === id) ?? null;
  return asset ? { app, asset } : null;
}

function officialUrl(value: unknown, hostname: string) {
  if (typeof value !== "string" || !value.trim()) return "";
  if (value.trim().length > 2048) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.hostname !== hostname || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function validateAppDetails(value: unknown): AppDetails | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const platform = record.platform;
  const status = record.status;
  const name = typeof record.name === "string" ? record.name.trim() : "";
  const description = typeof record.description === "string" ? record.description.trim() : "";
  const version = typeof record.version === "string" ? record.version.trim() : "";
  const category = typeof record.category === "string" ? record.category.trim() : "";
  if ((platform !== "android" && platform !== "ios") || (status !== "published" && status !== "hidden")) return null;
  if (!name || name.length > 120 || description.length > 3000 || !category || category.length > 60) return null;
  if (!/^[\da-z][\da-z.+_-]{0,31}$/i.test(version)) return null;

  const appStoreUrl = platform === "ios" ? officialUrl(record.appStoreUrl, "apps.apple.com") : "";
  const testFlightUrl = platform === "ios" ? officialUrl(record.testFlightUrl, "testflight.apple.com") : "";
  if (appStoreUrl === null || testFlightUrl === null) return null;
  return { platform, status, name, description, version, category, appStoreUrl, testFlightUrl };
}

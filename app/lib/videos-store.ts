import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readFile, readdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

export type VideoStatus = "draft" | "published";
export type VideoAssetKind = "video" | "thumbnail";

export type StoredVideoAsset = {
  id: string;
  name: string;
  kind: VideoAssetKind;
  mimeType: string;
  extension: string;
  size: number;
};

export type StoredVideo = {
  id: string;
  title: string;
  description: string;
  status: VideoStatus;
  video: StoredVideoAsset;
  thumbnail?: StoredVideoAsset;
  createdAt: string;
  updatedAt: string;
};

export type VideoInput = Pick<StoredVideo, "title" | "description" | "status" | "video" | "thumbnail">;

type StagedVideoAsset = StoredVideoAsset & { stagedAt: string };

export class VideoUploadTooLargeError extends Error {}
export class VideoAssetValidationError extends Error {}

export const videoMediaDirectory = path.join(process.cwd(), "data", "video-media");
const videosFile = path.join(process.cwd(), "data", "videos.json");
const VIDEO_MAX_SIZE = 1024 * 1024 * 1024;
const THUMBNAIL_MAX_SIZE = 8 * 1024 * 1024;
let mutationQueue: Promise<void> = Promise.resolve();

function safeFilename(filename: string) {
  const cleaned = filename.replace(/[\\/\u0000-\u001f\u007f]/g, "").trim().slice(0, 140);
  return cleaned || "upload";
}

function isUuid(value: string) {
  return /^[\da-f-]{36}$/i.test(value);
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

function videoType(bytes: Buffer) {
  if (bytes.subarray(4, 8).toString("ascii") === "ftyp") return { mimeType: "video/mp4", extension: "mp4" };
  if (bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) {
    return { mimeType: "video/webm", extension: "webm" };
  }
  return null;
}

async function writeVideos(videos: StoredVideo[]) {
  await mkdir(path.dirname(videosFile), { recursive: true });
  const temporaryFile = `${videosFile}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryFile, JSON.stringify(videos, null, 2), { encoding: "utf8", flag: "wx" });
    await rename(temporaryFile, videosFile);
  } catch (error) {
    await unlink(temporaryFile).catch(() => undefined);
    throw error;
  }
}

async function mutateVideos<T>(change: (videos: StoredVideo[]) => { videos: StoredVideo[]; result: T }) {
  const operation = mutationQueue.then(async () => {
    const currentVideos = await listVideos();
    const { videos, result } = change(currentVideos);
    await writeVideos(videos);
    return result;
  });
  mutationQueue = operation.then(() => undefined, () => undefined);
  return operation;
}

export async function listVideos() {
  try {
    const value: unknown = JSON.parse(await readFile(videosFile, "utf8"));
    if (!Array.isArray(value)) throw new Error("Stored videos have an invalid format.");
    return (value as StoredVideo[]).sort((first, second) => second.createdAt.localeCompare(first.createdAt));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export async function findVideo(id: string) {
  return (await listVideos()).find((video) => video.id === id) ?? null;
}

export async function createVideo(input: VideoInput) {
  const now = new Date().toISOString();
  const video: StoredVideo = { ...input, id: randomUUID(), createdAt: now, updatedAt: now };
  return mutateVideos((videos) => ({ videos: [video, ...videos], result: video }));
}

export async function updateVideo(id: string, input: Partial<VideoInput>) {
  return mutateVideos((videos) => {
    const index = videos.findIndex((video) => video.id === id);
    if (index < 0) return { videos, result: null };

    const updated: StoredVideo = { ...videos[index], ...input, updatedAt: new Date().toISOString() };
    const nextVideos = [...videos];
    nextVideos[index] = updated;
    return { videos: nextVideos, result: updated };
  });
}

export async function deleteVideo(id: string) {
  return mutateVideos((videos) => {
    const removed = videos.find((video) => video.id === id) ?? null;
    return { videos: videos.filter((video) => video.id !== id), result: removed };
  });
}

export function videoAssetPath(asset: StoredVideoAsset) {
  if (!isUuid(asset.id) || !/^[a-z\d]{1,10}$/i.test(asset.extension)) {
    throw new Error("Stored video asset reference is invalid.");
  }
  return path.join(videoMediaDirectory, `${asset.id}.${asset.extension}`);
}

export async function storeVideoAsset(body: ReadableStream<Uint8Array>, kind: VideoAssetKind, filename: string) {
  const name = safeFilename(filename);
  const filenameExtension = name.match(/\.([a-z\d]{1,10})$/i)?.[1].toLowerCase();
  if (kind === "video" && filenameExtension !== "mp4" && filenameExtension !== "webm") {
    throw new VideoAssetValidationError("Видео бояд MP4 ё WebM бошад.");
  }

  const maximumSize = kind === "video" ? VIDEO_MAX_SIZE : THUMBNAIL_MAX_SIZE;
  const id = randomUUID();
  const temporaryPath = path.join(videoMediaDirectory, `${id}.tmp`);
  const signature = Buffer.alloc(12);
  let signatureLength = 0;
  let size = 0;
  const validate = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      size += chunk.length;
      if (size > maximumSize) {
        callback(new VideoUploadTooLargeError());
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
    await mkdir(videoMediaDirectory, { recursive: true });
    await pipeline(
      Readable.fromWeb(body as import("node:stream/web").ReadableStream<Uint8Array>),
      validate,
      createWriteStream(temporaryPath, { flags: "wx" }),
    );

    const detectedType = kind === "video" ? videoType(signature.subarray(0, signatureLength)) : imageType(signature.subarray(0, signatureLength));
    if (!detectedType) {
      throw new VideoAssetValidationError(kind === "video" ? "Файл ба формати MP4 ё WebM мувофиқат намекунад." : "Thumbnail бояд PNG, JPEG, WEBP ё GIF-и дуруст бошад.");
    }
    if (kind === "video" && detectedType.extension !== filenameExtension) {
      throw new VideoAssetValidationError("Формати воқеии видео ба васеъшавии номи файл мувофиқат намекунад.");
    }

    const asset: StoredVideoAsset = {
      id,
      name,
      kind,
      mimeType: detectedType.mimeType,
      extension: detectedType.extension,
      size,
    };
    finalPath = videoAssetPath(asset);
    metadataPath = path.join(videoMediaDirectory, `${id}.json`);
    await rename(temporaryPath, finalPath);
    await writeFile(metadataPath, JSON.stringify({ ...asset, stagedAt: new Date().toISOString() } satisfies StagedVideoAsset), {
      encoding: "utf8",
      flag: "wx",
    });
    return asset;
  } catch (error) {
    await Promise.all([temporaryPath, ...(finalPath ? [finalPath] : []), ...(metadataPath ? [metadataPath] : [])].map((file) => unlink(file).catch(() => undefined)));
    throw error;
  }
}

export async function readStagedVideoAsset(id: string, kind: VideoAssetKind): Promise<StoredVideoAsset | null> {
  if (!isUuid(id)) return null;
  try {
    const staged = JSON.parse(await readFile(path.join(videoMediaDirectory, `${id}.json`), "utf8")) as StagedVideoAsset;
    if (staged.id !== id || staged.kind !== kind || !Number.isSafeInteger(staged.size) || staged.size <= 0) return null;
    const file = await stat(videoAssetPath(staged));
    return file.isFile() && file.size === staged.size ? staged : null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function consumeStagedVideoAssets(ids: string[]) {
  await Promise.all(ids.filter(isUuid).map((id) => unlink(path.join(videoMediaDirectory, `${id}.json`)).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  })));
}

export async function removeUnreferencedVideoAssets(candidates: Array<StoredVideoAsset | undefined>) {
  const videos = await listVideos();
  const referencedIds = new Set(videos.flatMap((video) => [video.video.id, video.thumbnail?.id].filter((id): id is string => Boolean(id))));
  await Promise.all(candidates.filter((asset): asset is StoredVideoAsset => asset !== undefined && !referencedIds.has(asset.id)).map(async (asset) => {
    const filePath = videoAssetPath(asset);
    await Promise.all([filePath, path.join(videoMediaDirectory, `${asset.id}.json`)].map((item) => unlink(item).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    })));
  }));
}

export async function removeStagedVideoAssets(ids: string[]) {
  const videos = await listVideos();
  const referencedIds = new Set(videos.flatMap((video) => [video.video.id, video.thumbnail?.id].filter((id): id is string => Boolean(id))));
  await Promise.all(ids.filter((id) => isUuid(id) && !referencedIds.has(id)).map(async (id) => {
    const asset = (await readStagedVideoAsset(id, "video")) ?? (await readStagedVideoAsset(id, "thumbnail"));
    if (asset) await removeUnreferencedVideoAssets([asset]);
  }));
}

export async function pruneExpiredStagedVideoAssets() {
  let entries;
  try {
    entries = await readdir(videoMediaDirectory, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }

  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const stagedIds = entries.filter((entry) => entry.isFile() && /^[\da-f-]{36}\.json$/i.test(entry.name)).map((entry) => entry.name.slice(0, -5));
  for (const id of stagedIds) {
    const asset = (await readStagedVideoAsset(id, "video")) ?? (await readStagedVideoAsset(id, "thumbnail"));
    if (!asset) continue;
    const raw = JSON.parse(await readFile(path.join(videoMediaDirectory, `${id}.json`), "utf8")) as StagedVideoAsset;
    if (Date.parse(raw.stagedAt) < cutoff) await removeStagedVideoAssets([id]);
  }
}

import { randomBytes } from "node:crypto";
import { mkdir, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export const MAX_UPLOAD_SIZE = 4 * 1024 * 1024 * 1024;
export const DEFAULT_UPLOAD_CATEGORY = "Барномаи боршуда";

export type UploadStatus = "published" | "hidden";

export type UploadRecord = {
  id: string;
  name: string;
  title: string;
  description: string;
  category: string;
  status: UploadStatus;
  size: number;
  sha256: string;
  createdAt: string;
};

export type UploadMetadata = Pick<UploadRecord, "title" | "description" | "category">;

export const uploadsDirectory = path.join(process.cwd(), "data", "uploads");

export function isUploadId(id: string) {
  return /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id);
}

export function validateUploadMetadata(value: unknown, fallback: UploadMetadata): UploadMetadata | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const title = record.title === undefined ? fallback.title : record.title;
  const description = record.description === undefined ? fallback.description : record.description;
  const category = record.category === undefined ? fallback.category : record.category;
  if (
    typeof title !== "string" || typeof description !== "string" || typeof category !== "string" ||
    title.trim().length === 0 || title.trim().length > 120 || /[\\/\u0000-\u001f\u007f]/.test(title) ||
    description.length > 1000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(description) ||
    category.trim().length === 0 || category.trim().length > 80 || /[\\/\u0000-\u001f\u007f]/.test(category)
  ) return null;

  return { title: title.trim(), description: description.trim(), category: category.trim() };
}

function normalizeUploadRecord(value: unknown): UploadRecord | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (
    typeof record.id !== "string" || !isUploadId(record.id) ||
    typeof record.name !== "string" || record.name.length === 0 || record.name.length > 160 ||
    !record.name.toLowerCase().endsWith(".exe") || /[\\/\u0000-\u001f\u007f]/.test(record.name) ||
    !Number.isSafeInteger(record.size) || Number(record.size) <= 0 ||
    typeof record.sha256 !== "string" || !/^[\da-f]{64}$/i.test(record.sha256) ||
    typeof record.createdAt !== "string" || !Number.isFinite(Date.parse(record.createdAt))
  ) return null;

  const metadata = validateUploadMetadata(
    {
      title: record.title === undefined ? record.name.replace(/\.exe$/i, "") : record.title,
      description: record.description === undefined ? "" : record.description,
      category: record.category === undefined ? DEFAULT_UPLOAD_CATEGORY : record.category,
    },
    { title: "", description: "", category: DEFAULT_UPLOAD_CATEGORY },
  );
  const status = record.status === undefined ? "published" : record.status;
  if (!metadata || (status !== "published" && status !== "hidden")) return null;

  return {
    id: record.id,
    name: record.name,
    ...metadata,
    status,
    size: Number(record.size),
    sha256: record.sha256,
    createdAt: record.createdAt,
  };
}

async function readUploadRecord(recordPath: string, expectedId: string) {
  try {
    const value: unknown = JSON.parse(await readFile(recordPath, "utf8"));
    const record = normalizeUploadRecord(value);
    return record?.id === expectedId ? record : null;
  } catch {
    return null;
  }
}

export async function listUploads() {
  try {
    const entries = await readdir(uploadsDirectory, { withFileTypes: true });
    const records = await Promise.all(
      entries
        .filter((entry) => entry.isFile() && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\.json$/i.test(entry.name))
        .map((entry) => readUploadRecord(path.join(uploadsDirectory, entry.name), entry.name.slice(0, -5))),
    );
    return records
      .filter((record): record is UploadRecord => record !== null)
      .sort((first, second) => second.createdAt.localeCompare(first.createdAt));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export async function writeUploadRecord(record: UploadRecord) {
  await mkdir(uploadsDirectory, { recursive: true });
  const recordPath = path.join(uploadsDirectory, `${record.id}.json`);
  const temporaryPath = `${recordPath}.${randomBytes(8).toString("hex")}.tmp`;
  try {
    await writeFile(temporaryPath, JSON.stringify(record), { encoding: "utf8", flag: "wx" });
    await rename(temporaryPath, recordPath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => undefined);
    throw error;
  }
}

export async function deleteUpload(id: string) {
  if (!isUploadId(id)) return false;
  const record = await getUpload(id);
  if (!record) return false;

  for (const extension of [".exe", ".json"]) {
    try {
      await unlink(path.join(uploadsDirectory, `${id}${extension}`));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  return true;
}

export async function getUpload(id: string) {
  if (!isUploadId(id)) return null;
  return readUploadRecord(path.join(uploadsDirectory, `${id}.json`), id);
}

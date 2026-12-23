import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rename, unlink } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { isAdminConfigured, isAdminRequest, isSameOriginMutation } from "../../../../lib/admin-auth";
import {
  MAX_UPLOAD_SIZE,
  getUpload,
  isUploadId,
  validateUploadMetadata,
  writeUploadRecord,
  uploadsDirectory,
} from "../../../../lib/uploads-store";

type RouteContext = { params: Promise<{ id: string }> };

class UploadTooLargeError extends Error {}

async function authorize(request: Request) {
  if (!isAdminConfigured()) {
    return Response.json({ error: "Калиди админ танзим нашудааст." }, { status: 503 });
  }
  if (!(await isAdminRequest(request))) return Response.json({ error: "Барои ин амал ворид шудан лозим аст." }, { status: 401 });
  if (!isSameOriginMutation(request)) return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });
  return null;
}

function parseMetadataHeader(value: string | null, current: { title: string; description: string; category: string }) {
  if (!value) return current;
  try {
    return validateUploadMetadata(JSON.parse(decodeURIComponent(value)), current);
  } catch {
    return null;
  }
}

export async function PUT(request: Request, context: RouteContext) {
  const authError = await authorize(request);
  if (authError) return authError;

  const { id } = await context.params;
  if (!isUploadId(id)) return Response.json({ error: "Файл ёфт нашуд." }, { status: 404 });
  const current = await getUpload(id);
  if (!current) return Response.json({ error: "Файл ёфт нашуд." }, { status: 404 });

  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const contentLength = Number(contentLengthHeader);
    if (!Number.isSafeInteger(contentLength) || contentLength < 0) {
      return Response.json({ error: "Андозаи дархост нодуруст аст." }, { status: 400 });
    }
    if (contentLength > MAX_UPLOAD_SIZE) {
      return Response.json({ error: "Андозаи файл набояд аз 4 ГБ зиёд бошад." }, { status: 413 });
    }
  }
  if (!request.body) return Response.json({ error: "Файли нави EXE интихоб нашудааст." }, { status: 400 });

  const searchParams = new URL(request.url).searchParams;
  const filename = searchParams.get("filename") ?? "";
  if (!filename.toLowerCase().endsWith(".exe")) {
    return Response.json({ error: "Танҳо файлҳои .exe қабул мешаванд." }, { status: 415 });
  }
  const metadata = parseMetadataHeader(request.headers.get("x-program-metadata"), current);
  if (!metadata) return Response.json({ error: "Маълумоти таҳрир нодуруст аст." }, { status: 400 });

  const safeName = filename.replace(/[\\/\u0000-\u001f]/g, "").slice(0, 160) || "program.exe";
  const binaryPath = path.join(uploadsDirectory, `${id}.exe`);
  const temporaryPath = path.join(uploadsDirectory, `${id}.${randomUUID()}.tmp`);
  const backupPath = path.join(uploadsDirectory, `${id}.${randomUUID()}.bak`);
  const hash = createHash("sha256");
  const signature = Buffer.alloc(2);
  let signatureLength = 0;
  let size = 0;
  let hasBackup = false;
  let installed = false;
  const validateAndHash = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      size += chunk.length;
      if (size > MAX_UPLOAD_SIZE) {
        callback(new UploadTooLargeError());
        return;
      }
      hash.update(chunk);
      const signatureBytes = Math.min(signature.length - signatureLength, chunk.length);
      if (signatureBytes > 0) {
        chunk.copy(signature, signatureLength, 0, signatureBytes);
        signatureLength += signatureBytes;
      }
      callback(null, chunk);
    },
  });

  try {
    await mkdir(uploadsDirectory, { recursive: true });
    await pipeline(
      Readable.fromWeb(request.body as import("node:stream/web").ReadableStream<Uint8Array>),
      validateAndHash,
      createWriteStream(temporaryPath, { flags: "wx" }),
    );
    if (size < 2 || signature[0] !== 0x4d || signature[1] !== 0x5a) {
      await unlink(temporaryPath).catch(() => undefined);
      return Response.json({ error: "Сарлавҳаи файл ба формати маъмули EXE мувофиқат намекунад." }, { status: 415 });
    }

    const updated = {
      ...current,
      ...metadata,
      name: safeName,
      size,
      sha256: hash.digest("hex"),
    };
    try {
      await rename(binaryPath, backupPath);
      hasBackup = true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    await rename(temporaryPath, binaryPath);
    installed = true;
    await writeUploadRecord(updated);
    if (hasBackup) await unlink(backupPath).catch((error) => console.error("Failed to remove replaced EXE backup.", error));
    return Response.json({ file: updated }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (installed) await unlink(binaryPath).catch(() => undefined);
    if (hasBackup) await rename(backupPath, binaryPath).catch(() => undefined);
    await unlink(temporaryPath).catch(() => undefined);
    if (error instanceof UploadTooLargeError) {
      return Response.json({ error: "Андозаи файл набояд аз 4 ГБ зиёд бошад." }, { status: 413 });
    }
    console.error("Failed to replace uploaded EXE.", error);
    return Response.json({ error: "Файли навро дар нигоҳдории сервер сабт кардан нашуд." }, { status: 500 });
  }
}

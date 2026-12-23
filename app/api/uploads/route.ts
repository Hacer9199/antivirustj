import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, unlink } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { isAdminConfigured, isAdminRequest, isSameOriginMutation } from "../../lib/admin-auth";

import {
  DEFAULT_UPLOAD_CATEGORY,
  MAX_UPLOAD_SIZE,
  listUploads,
  validateUploadMetadata,
  writeUploadRecord,
  uploadsDirectory,
} from "../../lib/uploads-store";

class UploadTooLargeError extends Error {}

async function authorize(request: Request) {
  if (!isAdminConfigured()) {
    return Response.json(
      { error: "Пароли админ (ҳадди ақал 16 аломат) ва калиди сессия (ҳадди ақал 32 аломат) бояд дар сервер танзим шаванд." },
      { status: 503 },
    );
  }
  if (!(await isAdminRequest(request))) return Response.json({ error: "Барои ин амал ворид шудан лозим аст." }, { status: 401 });
  return null;
}

export async function GET(request: Request) {
  const authError = await authorize(request);
  if (authError) return authError;

  try {
    const files = await listUploads();
    return Response.json({ files }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return Response.json({ files: [] }, { headers: { "Cache-Control": "no-store" } });
    }
    return Response.json({ error: "Рӯйхати файлҳоро хондан нашуд." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const authError = await authorize(request);
  if (authError) return authError;
  if (!isSameOriginMutation(request)) {
    return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });
  }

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
  if (!request.body) {
    return Response.json({ error: "Файли EXE интихоб нашудааст." }, { status: 400 });
  }

  const filename = new URL(request.url).searchParams.get("filename") ?? "";
  if (!filename.toLowerCase().endsWith(".exe")) {
    return Response.json({ error: "Танҳо файлҳои .exe қабул мешаванд." }, { status: 415 });
  }

  const id = randomUUID();
  const safeName = filename.replace(/[\\/\u0000-\u001f]/g, "").slice(0, 160) || "program.exe";
  const searchParams = new URL(request.url).searchParams;
  const metadata = validateUploadMetadata(
    {
      title: searchParams.has("title") ? searchParams.get("title") : undefined,
      description: searchParams.has("description") ? searchParams.get("description") : undefined,
      category: searchParams.has("category") ? searchParams.get("category") : undefined,
    },
    { title: safeName.replace(/\.exe$/i, ""), description: "", category: DEFAULT_UPLOAD_CATEGORY },
  );
  if (!metadata) return Response.json({ error: "Номи барнома, тавсиф ё категория нодуруст аст." }, { status: 400 });

  const binaryPath = path.join(uploadsDirectory, `${id}.exe`);
  const recordPath = path.join(uploadsDirectory, `${id}.json`);
  const hash = createHash("sha256");
  const signature = Buffer.alloc(2);
  let signatureLength = 0;
  let size = 0;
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
      createWriteStream(binaryPath, { flags: "wx" }),
    );
    if (size < 2 || signature[0] !== 0x4d || signature[1] !== 0x5a) {
      await unlink(binaryPath).catch(() => undefined);
      return Response.json({ error: "Сарлавҳаи файл ба формати маъмули EXE мувофиқат намекунад." }, { status: 415 });
    }

    const record = {
      id,
      name: safeName,
      ...metadata,
      status: "published" as const,
      size,
      sha256: hash.digest("hex"),
      createdAt: new Date().toISOString(),
    };
    await writeUploadRecord(record);
    return Response.json({ file: record }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    await unlink(binaryPath).catch(() => undefined);
    await unlink(recordPath).catch(() => undefined);
    if (error instanceof UploadTooLargeError) {
      return Response.json({ error: "Андозаи файл набояд аз 4 ГБ зиёд бошад." }, { status: 413 });
    }
    return Response.json({ error: "Файлро дар нигоҳдории сервер сабт кардан нашуд." }, { status: 500 });
  }
}

import { isAdminConfigured, isAdminRequest, isSameOriginMutation } from "../../../lib/admin-auth";
import {
  deleteUpload,
  getUpload,
  isUploadId,
  validateUploadMetadata,
  writeUploadRecord,
  type UploadStatus,
} from "../../../lib/uploads-store";

type RouteContext = { params: Promise<{ id: string }> };

function isUploadStatus(value: unknown): value is UploadStatus {
  return value === "published" || value === "hidden";
}

async function authorize(request: Request) {
  if (!isAdminConfigured()) {
    return Response.json({ error: "Калиди админ танзим нашудааст." }, { status: 503 });
  }
  if (!(await isAdminRequest(request))) return Response.json({ error: "Барои ин амал ворид шудан лозим аст." }, { status: 401 });
  if (!isSameOriginMutation(request)) return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });
  return null;
}

export async function PATCH(request: Request, context: RouteContext) {
  const authError = await authorize(request);
  if (authError) return authError;

  const { id } = await context.params;
  if (!isUploadId(id)) return Response.json({ error: "Файл ёфт нашуд." }, { status: 404 });

  const current = await getUpload(id);
  if (!current) return Response.json({ error: "Файл ёфт нашуд." }, { status: 404 });

  const value: unknown = await request.json().catch(() => null);
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return Response.json({ error: "Маълумоти таҳрир нодуруст аст." }, { status: 400 });
  }

  const input = value as Record<string, unknown>;
  const allowedFields = new Set(["title", "description", "category", "status"]);
  if (Object.keys(input).length === 0 || Object.keys(input).some((key) => !allowedFields.has(key))) {
    return Response.json({ error: "Майдонҳои таҳрир нодурустанд." }, { status: 400 });
  }

  const metadata = validateUploadMetadata(
    {
      title: "title" in input ? input.title : undefined,
      description: "description" in input ? input.description : undefined,
      category: "category" in input ? input.category : undefined,
    },
    current,
  );
  const status = "status" in input ? input.status : current.status;
  if (!metadata || !isUploadStatus(status)) {
    return Response.json({ error: "Номи барнома, тавсиф, категория ё ҳолат нодуруст аст." }, { status: 400 });
  }

  const updated = { ...current, ...metadata, status };
  try {
    await writeUploadRecord(updated);
    return Response.json({ file: updated }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to update uploaded program metadata.", error);
    return Response.json({ error: "Тағйироти файлро нигоҳ доштан нашуд." }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const authError = await authorize(request);
  if (authError) return authError;

  const { id } = await context.params;
  if (!isUploadId(id)) return Response.json({ error: "Файл ёфт нашуд." }, { status: 404 });

  try {
    const deleted = await deleteUpload(id);
    if (!deleted) return Response.json({ error: "Файл ёфт нашуд." }, { status: 404 });
    return Response.json({ deleted: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to delete uploaded program.", error);
    return Response.json({ error: "Файлро аз нигоҳдории сервер нест кардан нашуд." }, { status: 500 });
  }
}

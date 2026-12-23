import { isAdminConfigured, isAdminRequest, isSameOriginMutation } from "../../../lib/admin-auth";
import {
  deletePost,
  findPost,
  removeUnreferencedMedia,
  storeMedia,
  updatePost,
  type PostStatus,
  type StoredMedia,
} from "../../../lib/posts-store";

const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const MAX_ATTACHMENT_SIZE = 25 * 1024 * 1024;
const MAX_REQUEST_SIZE = MAX_IMAGE_SIZE + MAX_ATTACHMENT_SIZE + 1024 * 1024;

type RouteContext = { params: Promise<{ id: string }> };

function adminError() {
  if (!isAdminConfigured()) {
    return Response.json({ error: "Калиди сервер танзим нашудааст." }, { status: 503 });
  }
  return Response.json({ error: "Барои ин амал ворид шудан лозим аст." }, { status: 401 });
}

function isFile(value: FormDataEntryValue | null): value is File {
  return typeof value === "object" && value !== null && "arrayBuffer" in value && "name" in value;
}

function fileFromForm(value: FormDataEntryValue | null) {
  return isFile(value) && value.name && value.size > 0 ? value : null;
}

function textField(form: FormData, name: string, maximumLength: number) {
  const value = form.get(name);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= maximumLength ? trimmed : null;
}

function postStatus(value: unknown): PostStatus | null {
  return value === "draft" || value === "published" ? value : null;
}

export async function PUT(request: Request, context: RouteContext) {
  if (!(await isAdminRequest(request))) return adminError();
  if (!isSameOriginMutation(request)) {
    return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && (!/^\d+$/.test(contentLength) || Number(contentLength) > MAX_REQUEST_SIZE)) {
    return Response.json({ error: "Ҳаҷми дархост аз ҳадди иҷозатшуда зиёд аст." }, { status: 413 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "Формати дархост multipart/form-data бояд бошад." }, { status: 400 });
  }

  const { id } = await context.params;
  const existing = await findPost(id);
  if (!existing) return Response.json({ error: "Пост ёфт нашуд." }, { status: 404 });

  const title = textField(form, "title", 120);
  const body = textField(form, "body", 5000);
  const status = postStatus(form.get("status"));
  const imageFile = fileFromForm(form.get("image"));
  const attachmentFile = fileFromForm(form.get("attachment"));
  if (!title || !body || !status) {
    return Response.json({ error: "Сарлавҳа, матни пост ва ҳолати дурустро ворид кунед." }, { status: 400 });
  }
  if (imageFile && imageFile.size > MAX_IMAGE_SIZE) {
    return Response.json({ error: "Андозаи тасвир набояд аз 8 МБ зиёд бошад." }, { status: 413 });
  }
  if (attachmentFile && attachmentFile.size > MAX_ATTACHMENT_SIZE) {
    return Response.json({ error: "Андозаи файл набояд аз 25 МБ зиёд бошад." }, { status: 413 });
  }

  const savedMedia: StoredMedia[] = [];
  try {
    const newImage = imageFile ? await storeMedia(imageFile, "image") : undefined;
    if (newImage) savedMedia.push(newImage);
    const newAttachment = attachmentFile ? await storeMedia(attachmentFile, "file") : undefined;
    if (newAttachment) savedMedia.push(newAttachment);

    const image = newImage ?? (form.get("removeImage") === "true" ? undefined : existing.image);
    const attachment = newAttachment ?? (form.get("removeAttachment") === "true" ? undefined : existing.attachment);
    const post = await updatePost(id, { title, body, status, image, attachment });
    if (!post) {
      await removeUnreferencedMedia(savedMedia);
      return Response.json({ error: "Пост ҳангоми таҳрир ёфт нашуд." }, { status: 404 });
    }

    await removeUnreferencedMedia([existing.image, existing.attachment]);
    return Response.json({ post }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    await removeUnreferencedMedia(savedMedia).catch(() => undefined);
    if (error instanceof Error && (error.message.startsWith("Тасвир") || error.message.startsWith("Формати файл"))) {
      return Response.json({ error: error.message }, { status: 415 });
    }
    console.error("Failed to update a post.", error);
    return Response.json({ error: "Тағйироти постро дар сервер сабт кардан нашуд." }, { status: 500 });
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  if (!(await isAdminRequest(request))) return adminError();
  if (!isSameOriginMutation(request)) {
    return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Маълумоти тағйир додани ҳолати пост нодуруст аст." }, { status: 400 });
  }
  const status = postStatus((input as { status?: unknown } | null)?.status);
  if (!status) return Response.json({ error: "Ҳолати пост бояд draft ё published бошад." }, { status: 400 });

  const { id } = await context.params;
  const post = await updatePost(id, { status });
  if (!post) return Response.json({ error: "Пост ёфт нашуд." }, { status: 404 });
  return Response.json({ post }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(request: Request, context: RouteContext) {
  if (!(await isAdminRequest(request))) return adminError();
  if (!isSameOriginMutation(request)) {
    return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });
  }

  const { id } = await context.params;
  const deleted = await deletePost(id);
  if (!deleted) return Response.json({ error: "Пост ёфт нашуд." }, { status: 404 });
  await removeUnreferencedMedia([deleted.image, deleted.attachment]);
  return Response.json({ deleted: true }, { headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const post = await findPost(id);
  if (!post || (post.status !== "published" && !(await isAdminRequest(request)))) {
    return Response.json({ error: "Пост ёфт нашуд." }, { status: 404 });
  }
  return Response.json({ post }, { headers: { "Cache-Control": "no-store" } });
}

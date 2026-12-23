import { isAdminRequest } from "../../../lib/admin-auth";
import { listPosts, readMedia, type StoredMedia } from "../../../lib/posts-store";

type RouteContext = { params: Promise<{ id: string }> };

function contentDisposition(filename: string) {
  const fallback = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export async function GET(request: Request, context: RouteContext) {
  const { id } = await context.params;
  if (!/^[\da-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });

  try {
    const posts = await listPosts();
    const isAdmin = await isAdminRequest(request);
    const availablePosts = isAdmin ? posts : posts.filter((post) => post.status === "published");
    const asset = availablePosts
      .flatMap((post) => [post.image, post.attachment])
      .find((candidate): candidate is StoredMedia => candidate?.id === id);
    if (!asset) return new Response("Not found", { status: 404 });

    const bytes = await readMedia(asset);
    const headers = new Headers({
      "Content-Type": asset.kind === "image" ? asset.mimeType : "application/octet-stream",
      "Content-Disposition": contentDisposition(asset.name),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": isAdmin ? "private, no-store" : "public, max-age=60",
    });
    if (asset.kind === "image") headers.set("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(asset.name)}`);
    return new Response(new Uint8Array(bytes), { headers });
  } catch (error) {
    console.error("Failed to read post media.", error);
    return new Response("Media unavailable", { status: 500 });
  }
}

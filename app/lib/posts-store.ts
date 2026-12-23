import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export type PostStatus = "draft" | "published";

export type StoredMedia = {
  id: string;
  name: string;
  kind: "image" | "file";
  mimeType: string;
  extension: string;
  size: number;
};

export type StoredPost = {
  id: string;
  title: string;
  body: string;
  status: PostStatus;
  image?: StoredMedia;
  attachment?: StoredMedia;
  createdAt: string;
  updatedAt: string;
};

export type PostInput = Pick<StoredPost, "title" | "body" | "status" | "image" | "attachment">;

const postsFile = path.join(process.cwd(), "data", "posts.json");
const mediaDirectory = path.join(process.cwd(), "data", "content-media");
const allowedAttachmentExtensions = new Set(["pdf", "txt", "csv", "zip", "7z", "doc", "docx", "xls", "xlsx", "ppt", "pptx"]);
let mutationQueue: Promise<void> = Promise.resolve();

function safeFilename(filename: string) {
  const cleaned = filename.replace(/[\\/\u0000-\u001f\u007f]/g, "").trim().slice(0, 120);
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

async function writePosts(posts: StoredPost[]) {
  await mkdir(path.dirname(postsFile), { recursive: true });
  const temporaryFile = `${postsFile}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryFile, JSON.stringify(posts, null, 2), { encoding: "utf8", flag: "wx" });
    await rename(temporaryFile, postsFile);
  } catch (error) {
    await unlink(temporaryFile).catch(() => undefined);
    throw error;
  }
}

async function mutatePosts<T>(change: (posts: StoredPost[]) => { posts: StoredPost[]; result: T }) {
  const operation = mutationQueue.then(async () => {
    const currentPosts = await listPosts();
    const { posts, result } = change(currentPosts);
    await writePosts(posts);
    return result;
  });
  mutationQueue = operation.then(() => undefined, () => undefined);
  return operation;
}

export async function listPosts() {
  try {
    const value: unknown = JSON.parse(await readFile(postsFile, "utf8"));
    if (!Array.isArray(value)) throw new Error("Stored posts have an invalid format.");
    return (value as StoredPost[]).sort((first, second) => second.createdAt.localeCompare(first.createdAt));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export async function findPost(id: string) {
  return (await listPosts()).find((post) => post.id === id) ?? null;
}

export async function createPost(input: PostInput) {
  const now = new Date().toISOString();
  const post: StoredPost = { ...input, id: randomUUID(), createdAt: now, updatedAt: now };
  return mutatePosts((posts) => ({ posts: [post, ...posts], result: post }));
}

export async function updatePost(id: string, input: Partial<PostInput>) {
  return mutatePosts((posts) => {
    const index = posts.findIndex((post) => post.id === id);
    if (index < 0) return { posts, result: null };

    const updated: StoredPost = { ...posts[index], ...input, updatedAt: new Date().toISOString() };
    const nextPosts = [...posts];
    nextPosts[index] = updated;
    return { posts: nextPosts, result: updated };
  });
}

export async function deletePost(id: string) {
  return mutatePosts((posts) => {
    const removed = posts.find((post) => post.id === id) ?? null;
    return { posts: posts.filter((post) => post.id !== id), result: removed };
  });
}

export async function storeMedia(file: File, kind: StoredMedia["kind"]): Promise<StoredMedia> {
  const bytes = Buffer.from(await file.arrayBuffer());
  let mimeType = "application/octet-stream";
  let extension = "bin";

  if (kind === "image") {
    const detectedType = imageType(bytes);
    if (!detectedType) throw new Error("Тасвир бояд PNG, JPEG, WEBP ё GIF-и дуруст бошад.");
    ({ mimeType, extension } = detectedType);
  } else {
    const match = safeFilename(file.name).match(/\.([a-z\d]{1,10})$/i);
    extension = match?.[1].toLowerCase() ?? "";
    if (!allowedAttachmentExtensions.has(extension)) {
      throw new Error("Формати файл дастгирӣ намешавад. PDF, TXT, CSV, ZIP ва ҳуҷҷатҳои маъмулро истифода баред.");
    }
  }

  const id = randomUUID();
  const asset: StoredMedia = {
    id,
    name: safeFilename(file.name),
    kind,
    mimeType,
    extension,
    size: bytes.length,
  };
  await mkdir(mediaDirectory, { recursive: true });
  await writeFile(path.join(mediaDirectory, `${id}.${extension}`), bytes, { flag: "wx" });
  return asset;
}

export async function readMedia(asset: StoredMedia) {
  if (!/^[\da-f-]{36}$/i.test(asset.id) || !/^[a-z\d]{1,10}$/i.test(asset.extension)) {
    throw new Error("Stored media reference is invalid.");
  }
  return readFile(path.join(mediaDirectory, `${asset.id}.${asset.extension}`));
}

export async function removeUnreferencedMedia(candidates: Array<StoredMedia | undefined>) {
  const posts = await listPosts();
  const referencedIds = new Set(
    posts.flatMap((post) => [post.image?.id, post.attachment?.id].filter((id): id is string => Boolean(id))),
  );

  await Promise.all(
    candidates
      .filter((asset): asset is StoredMedia => asset !== undefined && !referencedIds.has(asset.id))
      .map((asset) => {
        if (!/^[\da-f-]{36}$/i.test(asset.id) || !/^[a-z\d]{1,10}$/i.test(asset.extension)) return Promise.resolve();
        return unlink(path.join(mediaDirectory, `${asset.id}.${asset.extension}`)).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== "ENOENT") throw error;
        });
      }),
  );
}

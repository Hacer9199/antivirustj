import assert from "node:assert/strict";
import { unlink, readFile } from "node:fs/promises";
import path from "node:path";

const baseUrl = process.env.ADMIN_TEST_URL ?? process.argv[2] ?? "http://localhost:3000";
const localEnv = await readFile(new URL("../.env.local", import.meta.url), "utf8").catch(() => "");
function readLocalSecret(name) {
  const line = localEnv.split(/\r?\n/).find((entry) => new RegExp(`^\\s*${name}\\s*=`).test(entry));
  return line
    ?.replace(new RegExp(`^\\s*${name}\\s*=\\s*`), "")
    .trim()
    .replace(/^(?:"(.*)"|'(.*)')$/, (_match, doubleQuoted, singleQuoted) => doubleQuoted ?? singleQuoted);
}
const localPassword = readLocalSecret("ADMIN_PASSWORD") ?? readLocalSecret("UPLOAD_ADMIN_TOKEN");
const password = process.env.ADMIN_TEST_PASSWORD ?? process.env.ADMIN_TEST_TOKEN ?? localPassword;
if (!password || password.length < 16) {
  throw new Error("Set ADMIN_TEST_PASSWORD or ADMIN_PASSWORD in .env.local to a password of at least 16 characters before running this test.");
}

const origin = new URL(baseUrl).origin;
let sessionCookie = null;
let createdPostId = null;
let createdExeId = null;
let createdVideoId = null;
let createdVideoAssetIds = [];

async function removeTestExe() {
  if (!createdExeId) return;
  const uploadsDirectory = path.join(process.cwd(), "data", "uploads");
  await Promise.all([".exe", ".json"].map(async (extension) => {
    try {
      await unlink(path.join(uploadsDirectory, `${createdExeId}${extension}`));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }));
  createdExeId = null;
}

async function removeTestVideo() {
  if (!createdVideoId) return;
  await send(`/api/videos/${createdVideoId}`, { method: "DELETE" }).catch(() => undefined);
  createdVideoId = null;
}

async function removeStagedVideoAssets() {
  await Promise.all(createdVideoAssetIds.map((id) => send(`/api/videos/assets/${id}`, { method: "DELETE" }).catch(() => undefined)));
  createdVideoAssetIds = [];
}

async function send(path, options = {}, withSession = true) {
  const headers = new Headers(options.headers ?? {});
  if (["POST", "PUT", "PATCH", "DELETE"].includes((options.method ?? "GET").toUpperCase()) && !headers.has("origin")) {
    headers.set("Origin", origin);
  }
  if (withSession && sessionCookie) headers.set("Cookie", sessionCookie);
  return fetch(new URL(path, baseUrl), { ...options, headers, redirect: "manual" });
}

async function json(response) {
  return response.json();
}

async function run() {
  const initialSession = await send("/api/admin/session", {}, false);
  assert.equal(initialSession.status, 200);
  assert.equal((await json(initialSession)).authenticated, false);

  const deniedUploads = await send("/api/uploads", {}, false);
  assert.equal(deniedUploads.status, 401, "uploads must require an admin session");

  const deniedPosts = await send("/api/posts", { method: "POST", body: new FormData() }, false);
  assert.equal(deniedPosts.status, 401, "post creation must require an admin session");

  const deniedVideos = await send("/api/videos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) }, false);
  assert.equal(deniedVideos.status, 401, "video creation must require an admin session");
  const deniedVideoUpload = await send("/api/videos/assets?kind=video&filename=unauthorized.mp4", {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: Buffer.from("unauthorized"),
  }, false);
  assert.equal(deniedVideoUpload.status, 401, "video asset uploads must require an admin session");

  const invalidLoginForm = new FormData();
  invalidLoginForm.set("password", "invalid-test-password");
  const invalidLogin = await send("/api/admin/session", { method: "POST", body: invalidLoginForm }, false);
  assert.equal(invalidLogin.status, 303);
  assert.match(invalidLogin.headers.get("location") ?? "", /login=invalid/);

  const loginForm = new FormData();
  loginForm.set("password", password);
  const login = await send("/api/admin/session", { method: "POST", body: loginForm }, false);
  assert.equal(login.status, 303, "valid admin key should establish a session");
  assert.match(login.headers.get("location") ?? "", /login=success/, "valid admin key should complete login");
  const setCookie = login.headers.get("set-cookie");
  assert.ok(setCookie?.includes("HttpOnly"), "session cookie must be HttpOnly");
  assert.match(setCookie ?? "", /SameSite=Lax/);
  sessionCookie = setCookie?.split(";", 1)[0] ?? null;
  assert.ok(sessionCookie, "login must return a session cookie");

  const authenticated = await send("/api/admin/session");
  assert.equal((await json(authenticated)).authenticated, true);
  const existingUploads = await send("/api/uploads");
  assert.equal(existingUploads.status, 200, "existing EXE storage must remain accessible");
  const existingUploadData = await json(existingUploads);
  assert.ok(Array.isArray(existingUploadData.files), "the upload API must return an array");
  const previousUploadIds = existingUploadData.files.map((file) => file.id).sort();
  const existingVideos = await send("/api/videos");
  assert.equal(existingVideos.status, 200, "video storage must be accessible to an authenticated admin");
  const previousVideoIds = (await json(existingVideos)).videos.map((video) => video.id).sort();

  const exeBytes = Buffer.alloc(64);
  exeBytes.write("MZ");
  const exeUpload = await send(`/api/uploads?${new URLSearchParams({ filename: "admin-api-integration.exe" })}`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: exeBytes,
  });
  assert.equal(exeUpload.status, 201, "authorized EXE uploads should succeed");
  const uploadedExe = (await json(exeUpload)).file;
  assert.equal(uploadedExe.name, "admin-api-integration.exe");
  createdExeId = uploadedExe.id;

  const publicPrograms = await send("/api/programs", {}, false);
  assert.equal(publicPrograms.status, 200, "the public catalog must be readable without an admin session");
  const publicProgramData = await json(publicPrograms);
  const publishedExe = publicProgramData.programs.find((program) => program.id === createdExeId);
  assert.ok(publishedExe, "newly uploaded EXEs must appear in the public catalog");
  assert.equal(publishedExe.name, uploadedExe.name);
  assert.equal("sha256" in publishedExe, false, "public program metadata must not expose the private checksum");

  const publicExeDownload = await send(`/api/programs/${createdExeId}`, {}, false);
  assert.equal(publicExeDownload.status, 200, "published EXEs must be downloadable without an admin session");
  assert.match(publicExeDownload.headers.get("content-disposition") ?? "", /attachment/);
  assert.equal(publicExeDownload.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(Buffer.from(await publicExeDownload.arrayBuffer()), exeBytes);

  const exeMetadata = {
    title: "Admin API integration program",
    description: "Temporary EXE used to verify editing, visibility, and deletion.",
    category: "Integration tests",
  };
  const deniedExeEdit = await send(`/api/uploads/${createdExeId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Unauthorized change" }),
  }, false);
  assert.equal(deniedExeEdit.status, 401, "EXE metadata edits must require an admin session");
  const deniedExeReplace = await send(`/api/uploads/${createdExeId}/file?filename=unauthorized.exe`, {
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream" },
    body: exeBytes,
  }, false);
  assert.equal(deniedExeReplace.status, 401, "EXE replacement uploads must require an admin session");
  const deniedExeDelete = await send(`/api/uploads/${createdExeId}`, { method: "DELETE" }, false);
  assert.equal(deniedExeDelete.status, 401, "EXE deletion must require an admin session");

  const editedExeResponse = await send(`/api/uploads/${createdExeId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(exeMetadata),
  });
  assert.equal(editedExeResponse.status, 200, "authorized EXE metadata edits should succeed");
  assert.deepEqual(
    ((await json(editedExeResponse)).file),
    { ...uploadedExe, ...exeMetadata },
    "editing EXE metadata must persist title, description, and category",
  );

  const invalidReplacement = await send(`/api/uploads/${createdExeId}/file?filename=invalid.exe`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/octet-stream",
      "x-program-metadata": encodeURIComponent(JSON.stringify(exeMetadata)),
    },
    body: Buffer.from("not an EXE"),
  });
  assert.equal(invalidReplacement.status, 415, "replacement EXEs must validate their MZ signature");
  const originalExeAfterRejectedReplace = await send(`/api/programs/${createdExeId}`, {}, false);
  assert.equal(originalExeAfterRejectedReplace.status, 200, "a rejected replacement must preserve the previous EXE");
  assert.deepEqual(Buffer.from(await originalExeAfterRejectedReplace.arrayBuffer()), exeBytes);

  const replacementBytes = Buffer.alloc(96);
  replacementBytes.write("MZ");
  const replacementMetadata = {
    title: "Updated integration program",
    description: "Metadata and executable replaced together.",
    category: "Updated tests",
  };
  const replacementResponse = await send(
    `/api/uploads/${createdExeId}/file?${new URLSearchParams({ filename: "admin-api-integration-replacement.exe" })}`,
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/octet-stream",
        "x-program-metadata": encodeURIComponent(JSON.stringify(replacementMetadata)),
      },
      body: replacementBytes,
    },
  );
  assert.equal(replacementResponse.status, 200, "valid EXE replacement should succeed");
  const replacedExe = (await json(replacementResponse)).file;
  assert.equal(replacedExe.id, createdExeId);
  assert.equal(replacedExe.name, "admin-api-integration-replacement.exe");
  assert.equal(replacedExe.size, replacementBytes.length);
  assert.deepEqual(
    { title: replacedExe.title, description: replacedExe.description, category: replacedExe.category },
    replacementMetadata,
  );
  const replacedExeDownload = await send(`/api/programs/${createdExeId}`, {}, false);
  assert.equal(replacedExeDownload.status, 200);
  assert.deepEqual(Buffer.from(await replacedExeDownload.arrayBuffer()), replacementBytes);

  const hiddenResponse = await send(`/api/uploads/${createdExeId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "hidden" }),
  });
  assert.equal(hiddenResponse.status, 200);
  assert.equal((await json(hiddenResponse)).file.status, "hidden");
  const adminUploadsWithHidden = await send("/api/uploads");
  const hiddenAdminFile = (await json(adminUploadsWithHidden)).files.find((file) => file.id === createdExeId);
  assert.equal(hiddenAdminFile?.status, "hidden", "hidden EXEs must remain visible to admins with their status");
  const hiddenPrograms = await send("/api/programs", {}, false);
  assert.equal((await json(hiddenPrograms)).programs.some((program) => program.id === createdExeId), false);
  const hiddenExeDownload = await send(`/api/programs/${createdExeId}`, {}, false);
  assert.equal(hiddenExeDownload.status, 404, "hidden EXEs must not be publicly downloadable");

  const shownResponse = await send(`/api/uploads/${createdExeId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "published" }),
  });
  assert.equal(shownResponse.status, 200);
  assert.equal((await json(shownResponse)).file.status, "published");
  const shownPrograms = await send("/api/programs", {}, false);
  assert.ok((await json(shownPrograms)).programs.some((program) => program.id === createdExeId));

  const invalidVideo = await send("/api/videos/assets?kind=video&filename=invalid.mp4", {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: Buffer.from("not a video"),
  });
  assert.equal(invalidVideo.status, 415, "video content must be checked instead of trusting its extension");

  const mp4Bytes = Buffer.alloc(32);
  mp4Bytes.writeUInt32BE(mp4Bytes.length, 0);
  mp4Bytes.write("ftyp", 4);
  mp4Bytes.write("isom", 8);
  mp4Bytes.writeUInt32BE(0, 12);
  mp4Bytes.write("isomiso2", 16);
  const videoUpload = await send(`/api/videos/assets?${new URLSearchParams({ kind: "video", filename: "admin-api-video-test.mp4" })}`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: mp4Bytes,
  });
  assert.equal(videoUpload.status, 201, "valid MP4 uploads should stream to server storage");
  const videoAsset = (await json(videoUpload)).asset;
  assert.equal(videoAsset.mimeType, "video/mp4");
  createdVideoAssetIds.push(videoAsset.id);

  const thumbnailBytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXxkAAAAASUVORK5CYII=", "base64");
  const thumbnailUpload = await send(`/api/videos/assets?${new URLSearchParams({ kind: "thumbnail", filename: "admin-api-thumbnail.png" })}`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: thumbnailBytes,
  });
  assert.equal(thumbnailUpload.status, 201, "valid thumbnail uploads should be accepted");
  const thumbnailAsset = (await json(thumbnailUpload)).asset;
  assert.equal(thumbnailAsset.mimeType, "image/png");
  createdVideoAssetIds.push(thumbnailAsset.id);

  const createVideoResponse = await send("/api/videos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Admin API video integration check",
      description: "Temporary video used to verify server storage and publishing.",
      status: "draft",
      videoAssetId: videoAsset.id,
      thumbnailAssetId: thumbnailAsset.id,
    }),
  });
  assert.equal(createVideoResponse.status, 201);
  let video = (await json(createVideoResponse)).video;
  createdVideoId = video.id;
  assert.equal(video.status, "draft");
  assert.ok(video.video?.id && video.thumbnail?.id, "video and thumbnail metadata should be stored together");

  const publicDraftVideos = await send("/api/videos", {}, false);
  assert.equal(publicDraftVideos.status, 200);
  assert.equal((await json(publicDraftVideos)).videos.some((item) => item.id === createdVideoId), false, "draft videos must not be public");
  const hiddenDraftMedia = await send(`/api/videos/${createdVideoId}/media/video`, {}, false);
  assert.equal(hiddenDraftMedia.status, 404, "draft video media must not be publicly accessible");

  const publishVideo = await send(`/api/videos/${createdVideoId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "published" }),
  });
  assert.equal(publishVideo.status, 200);
  assert.equal((await json(publishVideo)).video.status, "published");
  const publicVideos = await send("/api/videos", {}, false);
  const publishedVideo = (await json(publicVideos)).videos.find((item) => item.id === createdVideoId);
  assert.ok(publishedVideo, "published videos should be visible without an admin session");
  assert.ok(publishedVideo.thumbnail?.id, "public video metadata should include its thumbnail");

  const publicVideoMedia = await send(`/api/videos/${createdVideoId}/media/video`, {}, false);
  assert.equal(publicVideoMedia.status, 200);
  assert.equal(publicVideoMedia.headers.get("content-type"), "video/mp4");
  assert.equal(publicVideoMedia.headers.get("accept-ranges"), "bytes");
  assert.deepEqual(Buffer.from(await publicVideoMedia.arrayBuffer()), mp4Bytes);
  const rangedVideo = await send(`/api/videos/${createdVideoId}/media/video`, { headers: { Range: "bytes=0-7" } }, false);
  assert.equal(rangedVideo.status, 206, "video playback should support byte-range seeking");
  assert.equal(rangedVideo.headers.get("content-range"), `bytes 0-7/${mp4Bytes.length}`);
  assert.deepEqual(Buffer.from(await rangedVideo.arrayBuffer()), mp4Bytes.subarray(0, 8));
  const invalidRange = await send(`/api/videos/${createdVideoId}/media/video`, { headers: { Range: "bytes=999-" } }, false);
  assert.equal(invalidRange.status, 416, "unsatisfiable byte ranges should be rejected");
  const publicThumbnail = await send(`/api/videos/${createdVideoId}/media/thumbnail`, {}, false);
  assert.equal(publicThumbnail.status, 200);
  assert.equal(publicThumbnail.headers.get("content-type"), "image/png");

  const editVideo = await send(`/api/videos/${createdVideoId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Admin API video integration check — edited", description: "Edited server-side video description.", status: "published" }),
  });
  assert.equal(editVideo.status, 200);
  video = (await json(editVideo)).video;
  assert.match(video.title, /edited/);
  assert.ok(video.video?.id && video.thumbnail?.id, "editing metadata must preserve the uploaded assets");
  const refreshedPublicVideos = await send("/api/videos", {}, false);
  assert.match((await json(refreshedPublicVideos)).videos.find((item) => item.id === createdVideoId).title, /edited/, "public readers should see edited server data after refresh");

  const foreignVideoOrigin = await send(`/api/videos/${createdVideoId}`, {
    method: "PATCH",
    headers: { Origin: "https://attacker.invalid", "Content-Type": "application/json" },
    body: JSON.stringify({ status: "draft" }),
  });
  assert.equal(foreignVideoOrigin.status, 403, "cross-origin video mutations must be rejected");

  const hideVideo = await send(`/api/videos/${createdVideoId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "draft" }),
  });
  assert.equal(hideVideo.status, 200);
  const hiddenVideos = await send("/api/videos", {}, false);
  assert.equal((await json(hiddenVideos)).videos.some((item) => item.id === createdVideoId), false, "hidden videos must disappear from public pages");
  const showVideo = await send(`/api/videos/${createdVideoId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "published" }),
  });
  assert.equal(showVideo.status, 200);

  const deleteVideoResponse = await send(`/api/videos/${createdVideoId}`, { method: "DELETE" });
  assert.equal(deleteVideoResponse.status, 200);
  assert.equal((await json(deleteVideoResponse)).deleted, true);
  const removedVideoMedia = await send(`/api/videos/${createdVideoId}/media/video`, {}, false);
  assert.equal(removedVideoMedia.status, 404, "deleted video files must no longer be served");
  createdVideoId = null;
  createdVideoAssetIds = [];
  const videosAfterCleanup = await send("/api/videos");
  assert.deepEqual((await json(videosAfterCleanup)).videos.map((item) => item.id).sort(), previousVideoIds, "the integration test must preserve pre-existing videos");

  const invalidImageForm = new FormData();
  invalidImageForm.set("title", "Invalid image test");
  invalidImageForm.set("body", "This should be rejected.");
  invalidImageForm.set("status", "draft");
  invalidImageForm.set("image", new Blob(["not an image"], { type: "image/png" }), "invalid.png");
  const invalidImage = await send("/api/posts", { method: "POST", body: invalidImageForm });
  assert.equal(invalidImage.status, 415, "invalid image content must be rejected");

  const createForm = new FormData();
  createForm.set("title", "Admin API integration check");
  createForm.set("body", "Temporary post used to verify server storage and publishing.");
  createForm.set("status", "draft");
  createForm.set(
    "image",
    new Blob([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXxkAAAAASUVORK5CYII=", "base64")], { type: "image/png" }),
    "integration.png",
  );
  createForm.set("attachment", new Blob(["temporary integration attachment"], { type: "text/plain" }), "integration.txt");
  const createdResponse = await send("/api/posts", { method: "POST", body: createForm });
  assert.equal(createdResponse.status, 201);
  let post = (await json(createdResponse)).post;
  createdPostId = post.id;
  assert.ok(post.image?.id, "image upload should be saved with the post");
  assert.ok(post.attachment?.id, "file upload should be saved with the post");
  assert.equal(post.status, "draft");

  const publicDrafts = await send("/api/posts", {}, false);
  assert.equal(publicDrafts.status, 200);
  assert.equal((await json(publicDrafts)).posts.some((item) => item.id === createdPostId), false, "draft must not be public");

  const editForm = new FormData();
  editForm.set("title", "Admin API integration check — edited");
  editForm.set("body", "Edited post remains stored on the server.");
  editForm.set("status", "draft");
  const editedResponse = await send(`/api/posts/${createdPostId}`, { method: "PUT", body: editForm });
  assert.equal(editedResponse.status, 200);
  post = (await json(editedResponse)).post;
  assert.match(post.title, /edited/);
  assert.ok(post.image?.id && post.attachment?.id, "editing text should preserve existing uploads");

  const publishResponse = await send(`/api/posts/${createdPostId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "published" }),
  });
  assert.equal(publishResponse.status, 200);
  assert.equal((await json(publishResponse)).post.status, "published");

  const publishedFromAnotherDevice = await send("/api/posts", {}, false);
  assert.ok((await json(publishedFromAnotherDevice)).posts.some((item) => item.id === createdPostId));
  const deniedPostDelete = await send(`/api/posts/${createdPostId}`, { method: "DELETE" }, false);
  assert.equal(deniedPostDelete.status, 401, "post deletion must require an admin session");
  const postAfterDeniedDelete = await send("/api/posts", {}, false);
  assert.ok((await json(postAfterDeniedDelete)).posts.some((item) => item.id === createdPostId), "unauthorized deletion must leave the published post visible");
  const imageResponse = await send(`/api/media/${post.image.id}`, {}, false);
  assert.equal(imageResponse.status, 200);
  assert.equal(imageResponse.headers.get("content-type"), "image/png");
  const attachmentResponse = await send(`/api/media/${post.attachment.id}`, {}, false);
  assert.equal(attachmentResponse.status, 200);
  assert.equal(attachmentResponse.headers.get("content-type"), "application/octet-stream");
  assert.match(await attachmentResponse.text(), /temporary integration attachment/);

  const foreignOrigin = await send(`/api/posts/${createdPostId}`, {
    method: "PATCH",
    headers: { Origin: "https://attacker.invalid", "Content-Type": "application/json" },
    body: JSON.stringify({ status: "draft" }),
  });
  assert.equal(foreignOrigin.status, 403, "cross-origin state changes must be rejected");

  const deleteResponse = await send(`/api/posts/${createdPostId}`, { method: "DELETE" });
  assert.equal(deleteResponse.status, 200);
  assert.equal((await json(deleteResponse)).deleted, true);
  createdPostId = null;

  const afterDelete = await send("/api/posts", {}, false);
  assert.equal((await json(afterDelete)).posts.some((item) => item.id === post.id), false);
  const adminPostsAfterDelete = await send("/api/posts");
  assert.equal((await json(adminPostsAfterDelete)).posts.some((item) => item.id === post.id), false, "deleted posts must disappear from the admin list");
  const deletedPost = await send(`/api/posts/${post.id}`, {}, false);
  assert.equal(deletedPost.status, 404, "deleted posts must no longer be publicly retrievable");
  const removedMedia = await send(`/api/media/${post.image.id}`, {}, false);
  assert.equal(removedMedia.status, 404, "images for deleted posts should be removed");
  const removedAttachment = await send(`/api/media/${post.attachment.id}`, {}, false);
  assert.equal(removedAttachment.status, 404, "attachments for deleted posts should be removed");

  const exeDelete = await send(`/api/uploads/${createdExeId}`, { method: "DELETE" });
  assert.equal(exeDelete.status, 200, "authorized EXE deletion should succeed");
  assert.equal((await json(exeDelete)).deleted, true);
  const uploadsAfterExeDelete = await send("/api/uploads");
  assert.equal((await json(uploadsAfterExeDelete)).files.some((file) => file.id === createdExeId), false);
  const programsAfterExeDelete = await send("/api/programs", {}, false);
  assert.equal((await json(programsAfterExeDelete)).programs.some((program) => program.id === createdExeId), false);
  const deletedExeDownload = await send(`/api/programs/${createdExeId}`, {}, false);
  assert.equal(deletedExeDownload.status, 404);
  const uploadsDirectory = path.join(process.cwd(), "data", "uploads");
  for (const extension of [".exe", ".json"]) {
    await assert.rejects(readFile(path.join(uploadsDirectory, `${createdExeId}${extension}`)), { code: "ENOENT" });
  }
  createdExeId = null;
  const uploadsAfterCleanup = await send("/api/uploads");
  const remainingUploadIds = (await json(uploadsAfterCleanup)).files.map((file) => file.id).sort();
  assert.deepEqual(remainingUploadIds, previousUploadIds, "the integration test must preserve pre-existing uploads");

  const cookieBeforeLogout = sessionCookie;
  const logout = await send("/api/admin/session", { method: "DELETE" });
  assert.equal(logout.status, 204);
  sessionCookie = null;
  const loggedOut = await send("/api/admin/session", {}, false);
  assert.equal((await json(loggedOut)).authenticated, false);
  const replayedSession = await fetch(new URL("/api/admin/session", baseUrl), {
    headers: { Cookie: cookieBeforeLogout },
  });
  assert.equal((await json(replayedSession)).authenticated, false, "logout must revoke previously issued session cookies");
  const deniedAfterLogout = await send("/api/uploads", {}, false);
  assert.equal(deniedAfterLogout.status, 401);
}

try {
  await run();
  console.log("Admin API integration checks passed: login/logout, protected endpoints, EXE metadata editing, replacement, hidden/published visibility, deletion, image/file/video uploads, video byte-range streaming, CRUD, and preservation of existing content.");
} finally {
  if (createdPostId && sessionCookie) {
    await send(`/api/posts/${createdPostId}`, { method: "DELETE" }).catch(() => undefined);
  }
  await removeTestVideo();
  if (sessionCookie) await removeStagedVideoAssets();
  await removeTestExe();
  if (sessionCookie) {
    await send("/api/admin/session", { method: "DELETE" }).catch(() => undefined);
  }
}

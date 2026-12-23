import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const baseUrl = process.env.APPS_TEST_URL ?? process.argv[2] ?? "http://localhost:3000";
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
if (!password || password.length < 16) throw new Error("Set ADMIN_TEST_PASSWORD or ADMIN_PASSWORD in .env.local before running this test.");

const origin = new URL(baseUrl).origin;
let sessionCookie = null;
const createdAppIds = [];
const stagedAssetIds = [];

async function send(route, options = {}, withSession = true) {
  const headers = new Headers(options.headers ?? {});
  if (["POST", "PUT", "PATCH", "DELETE"].includes((options.method ?? "GET").toUpperCase()) && !headers.has("origin")) headers.set("Origin", origin);
  if (withSession && sessionCookie) headers.set("Cookie", sessionCookie);
  return fetch(new URL(route, baseUrl), { ...options, headers, redirect: "manual" });
}

async function json(response) {
  return response.json();
}

async function upload(kind, platform, filename, bytes) {
  const query = new URLSearchParams({ kind, platform, filename });
  const response = await send(`/api/admin/apps/assets?${query}`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: bytes,
  });
  const result = await json(response);
  assert.equal(response.status, 201, result.error ?? `upload ${filename} should succeed`);
  assert.ok(result.asset?.id);
  stagedAssetIds.push(result.asset.id);
  return result.asset;
}

async function createApp(fields) {
  const response = await send("/api/admin/apps", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fields),
  });
  const result = await json(response);
  assert.equal(response.status, 201, result.error ?? "admin should create app metadata");
  assert.ok(result.app?.id);
  createdAppIds.push(result.app.id);
  for (const id of [fields.packageAssetId, fields.iconAssetId, ...(fields.screenshotAssetIds ?? [])]) {
    if (id) stagedAssetIds.splice(stagedAssetIds.indexOf(id), 1);
  }
  return result.app;
}

async function cleanup() {
  if (sessionCookie) {
    for (const id of createdAppIds.splice(0)) {
      await send(`/api/admin/apps/${id}`, { method: "DELETE" }).catch(() => undefined);
    }
    for (const id of stagedAssetIds.splice(0)) {
      await send(`/api/admin/apps/assets/${id}`, { method: "DELETE" }).catch(() => undefined);
    }
    await send("/api/admin/session", { method: "DELETE" }).catch(() => undefined);
  }
}

async function run() {
  const unauthorizedList = await send("/api/admin/apps", {}, false);
  assert.equal(unauthorizedList.status, 401, "admin app listing must require an authenticated session");
  const unauthorizedCreate = await send("/api/admin/apps", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  }, false);
  assert.equal(unauthorizedCreate.status, 401, "app creation must require an authenticated session");
  const unauthorizedUpload = await send("/api/admin/apps/assets?kind=apk&platform=android&filename=unauthorized.apk", {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  }, false);
  assert.equal(unauthorizedUpload.status, 401, "app files must require an authenticated session");

  const crossOriginLoginForm = new FormData();
  crossOriginLoginForm.set("password", "not-a-real-admin-password");
  const crossOriginLogin = await send("/api/admin/session", {
    method: "POST",
    headers: { Origin: "https://attacker.example" },
    body: crossOriginLoginForm,
  }, false);
  assert.equal(crossOriginLogin.status, 403, "admin login must reject a cross-origin request");

  const loginForm = new FormData();
  loginForm.set("password", password);
  const login = await send("/api/admin/session", { method: "POST", body: loginForm }, false);
  assert.equal(login.status, 303, `Admin login failed: ${await login.clone().text()}`);
  sessionCookie = login.headers.get("set-cookie")?.split(";", 1)[0] ?? null;
  assert.ok(sessionCookie, "admin login must issue a session cookie");

  const initialAdminApps = await send("/api/admin/apps");
  assert.equal(initialAdminApps.status, 200);
  const initialIds = (await json(initialAdminApps)).apps.map((app) => app.id).sort();
  const crossOriginCreate = await send("/api/admin/apps", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://attacker.example" },
    body: JSON.stringify({}),
  });
  assert.equal(crossOriginCreate.status, 403, "authenticated mutations must reject a cross-origin request");
  const initialPublicApps = await send("/api/apps", {}, false);
  assert.equal(initialPublicApps.status, 200);
  assert.ok(Array.isArray((await json(initialPublicApps)).apps));

  const crossOriginUpload = await send("/api/admin/apps/assets?kind=apk&platform=android&filename=foreign.apk", {
    method: "POST",
    headers: { Origin: "https://attacker.invalid", "Content-Type": "application/octet-stream" },
    body: Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  });
  assert.equal(crossOriginUpload.status, 403, "cross-origin app uploads must be rejected");
  const invalidPackage = await send("/api/admin/apps/assets?kind=apk&platform=android&filename=invalid.apk", {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: Buffer.from("not a package"),
  });
  assert.equal(invalidPackage.status, 415, "invalid package signatures must be rejected");

  const apkBytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0, 0, 0]);
  const apk = await upload("apk", "android", "integration.apk", apkBytes);
  const pngBytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXxkAAAAASUVORK5CYII=", "base64");
  const icon = await upload("icon", "android", "integration.png", pngBytes);
  const screenshot = await upload("screenshot", "android", "screen.png", pngBytes);
  const androidApp = await createApp({
    platform: "android",
    name: "Apps API test Android",
    description: "Temporary record to verify upload, publishing and editing.",
    version: "1.0.0",
    category: "Восита",
    status: "published",
    appStoreUrl: "",
    testFlightUrl: "",
    packageAssetId: apk.id,
    iconAssetId: icon.id,
    screenshotAssetIds: [screenshot.id],
  });
  assert.equal(androidApp.package.kind, "apk");
  assert.equal(androidApp.package.size, apkBytes.length);

  const publicAndroidList = await send("/api/apps", {}, false);
  const publicAndroid = (await json(publicAndroidList)).apps.find((app) => app.id === androidApp.id);
  assert.ok(publicAndroid, "published Android apps should be visible to visitors");
  assert.equal(publicAndroid.package.kind, "apk");
  assert.equal(publicAndroid.package.size, apkBytes.length);
  assert.ok(publicAndroid.icon?.id && publicAndroid.screenshots.length === 1);
  const apkDownload = await send(`/api/apps/${androidApp.id}/download`, {}, false);
  assert.equal(apkDownload.status, 200);
  assert.equal(apkDownload.headers.get("content-type"), "application/vnd.android.package-archive");
  assert.deepEqual(Buffer.from(await apkDownload.arrayBuffer()), apkBytes);
  const publicIcon = await send(`/api/apps/assets/${icon.id}`, {}, false);
  assert.equal(publicIcon.status, 200);
  assert.equal(publicIcon.headers.get("content-type"), "image/png");

  const deniedEdit = await send(`/api/admin/apps/${androidApp.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "hidden" }),
  }, false);
  assert.equal(deniedEdit.status, 401, "publishing changes must require an admin session");

  const replacementBytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x22, 0, 0, 0]);
  const replacement = await upload("apk", "android", "replacement.apk", replacementBytes);
  const editAndroid = await send(`/api/admin/apps/${androidApp.id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      platform: "android",
      name: "Apps API test Android edited",
      description: "Metadata and package replacement are persisted on the server.",
      version: "2.0.1",
      category: "Амният",
      status: "published",
      appStoreUrl: "",
      testFlightUrl: "",
      packageAssetId: replacement.id,
    }),
  });
  assert.equal(editAndroid.status, 200, (await json(editAndroid)).error ?? "app editing should succeed");
  const refreshedPublic = await send("/api/apps", {}, false);
  const editedPublicApp = (await json(refreshedPublic)).apps.find((app) => app.id === androidApp.id);
  assert.equal(editedPublicApp.name, "Apps API test Android edited", "public clients should read updated server metadata");
  assert.equal(editedPublicApp.version, "2.0.1");
  assert.equal(editedPublicApp.package.size, replacementBytes.length);
  const replacementDownload = await send(`/api/apps/${androidApp.id}/download`, {}, false);
  assert.deepEqual(Buffer.from(await replacementDownload.arrayBuffer()), replacementBytes, "APK replacement should serve the new package");
  stagedAssetIds.splice(stagedAssetIds.indexOf(replacement.id), 1);

  const hideAndroid = await send(`/api/admin/apps/${androidApp.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "hidden" }),
  });
  assert.equal(hideAndroid.status, 200);
  assert.equal((await json(hideAndroid)).app.status, "hidden");
  const hiddenList = await send("/api/apps", {}, false);
  assert.equal((await json(hiddenList)).apps.some((app) => app.id === androidApp.id), false, "hidden apps must not be public");
  assert.equal((await send(`/api/apps/${androidApp.id}/download`, {}, false)).status, 404, "hidden APK downloads must be unavailable");
  assert.equal((await send(`/api/apps/assets/${icon.id}`, {}, false)).status, 404, "hidden app images must not be public");
  const adminHidden = await send("/api/admin/apps");
  assert.equal((await json(adminHidden)).apps.find((app) => app.id === androidApp.id).status, "hidden", "admins should still see hidden apps");
  const showAndroid = await send(`/api/admin/apps/${androidApp.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "published" }),
  });
  assert.equal(showAndroid.status, 200);
  assert.ok((await json(await send("/api/apps", {}, false))).apps.some((app) => app.id === androidApp.id));

  const ipaBytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x31, 0, 0, 0]);
  const ipa = await upload("ipa", "ios", "private.ipa", ipaBytes);
  const iosApp = await createApp({
    platform: "ios",
    name: "Apps API test iOS",
    description: "iOS installs use official Apple distribution.",
    version: "1.2.0",
    category: "Восита",
    status: "published",
    appStoreUrl: "https://apps.apple.com/app/example/id123456789",
    testFlightUrl: "https://testflight.apple.com/join/AbCdEf12",
    packageAssetId: ipa.id,
  });
  const iosPublic = (await json(await send("/api/apps", {}, false))).apps.find((app) => app.id === iosApp.id);
  assert.ok(iosPublic, "published iOS apps should be visible");
  assert.equal(iosPublic.appStoreUrl, "https://apps.apple.com/app/example/id123456789");
  assert.equal(iosPublic.testFlightUrl, "https://testflight.apple.com/join/AbCdEf12");
  assert.equal(iosPublic.package, undefined, "private IPA metadata must not be sent to visitors");
  assert.equal((await send(`/api/apps/${iosApp.id}/download`, {}, false)).status, 404, "IPA must never be exposed as an ordinary public download");
  const invalidStoreLink = await send("/api/admin/apps", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      platform: "ios", name: "Invalid URL", description: "", version: "1.0", category: "Дигар", status: "published",
      appStoreUrl: "javascript:alert(1)", testFlightUrl: "",
    }),
  });
  assert.equal(invalidStoreLink.status, 400, "only official HTTPS Apple URLs should be accepted");

  const comingSoon = await createApp({
    platform: "ios",
    name: "Apps API test Coming Soon",
    description: "No store link is available yet.",
    version: "0.1.0",
    category: "Дигар",
    status: "published",
    appStoreUrl: "",
    testFlightUrl: "",
  });
  const publicComingSoon = (await json(await send("/api/apps", {}, false))).apps.find((app) => app.id === comingSoon.id);
  assert.ok(publicComingSoon, "iOS listings without a store link can be published as Coming Soon");
  assert.equal(publicComingSoon.appStoreUrl, "");
  assert.equal(publicComingSoon.testFlightUrl, "");

  const deleteAndroid = await send(`/api/admin/apps/${androidApp.id}`, { method: "DELETE" });
  assert.equal(deleteAndroid.status, 200);
  assert.equal((await json(deleteAndroid)).deleted, true);
  createdAppIds.splice(createdAppIds.indexOf(androidApp.id), 1);
  assert.equal((await send("/api/apps", {}, false)).status, 200);
  assert.equal((await send(`/api/apps/${androidApp.id}/download`, {}, false)).status, 404);
  assert.equal((await send(`/api/apps/assets/${icon.id}`, {}, false)).status, 404);

  for (const app of [iosApp, comingSoon]) {
    const removed = await send(`/api/admin/apps/${app.id}`, { method: "DELETE" });
    assert.equal(removed.status, 200);
    createdAppIds.splice(createdAppIds.indexOf(app.id), 1);
  }
  stagedAssetIds.splice(stagedAssetIds.indexOf(ipa.id), 1);

  const finalAdminApps = await send("/api/admin/apps");
  assert.deepEqual((await json(finalAdminApps)).apps.map((app) => app.id).sort(), initialIds, "all test records must be removed while existing apps remain intact");
  const finalPublicApps = await send("/api/apps", {}, false);
  assert.equal((await json(finalPublicApps)).apps.some((app) => [androidApp.id, iosApp.id, comingSoon.id].includes(app.id)), false);
  const logout = await send("/api/admin/session", { method: "DELETE" });
  assert.equal(logout.status, 204);
  sessionCookie = null;
}

try {
  await run();
  console.log("Apps API integration checks passed: admin authorization, validated uploads, Android APK download and replacement, hidden/published visibility, iOS Store/TestFlight URLs, private IPA handling, deletion, and preservation of existing apps.");
} finally {
  await cleanup();
}

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const baseUrl = process.env.FEATURES_TEST_URL ?? process.argv[2] ?? "http://localhost:3001";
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
let adminCookie = null;
let settingsBeforeTest = null;
const createdCodeIds = [];
let testContact = null;

async function send(route, options = {}, withAdmin = true) {
  const headers = new Headers(options.headers ?? {});
  if (["POST", "PUT", "PATCH", "DELETE"].includes((options.method ?? "GET").toUpperCase()) && !headers.has("origin")) headers.set("Origin", origin);
  if (withAdmin && adminCookie) headers.set("Cookie", adminCookie);
  return fetch(new URL(route, baseUrl), { ...options, headers, redirect: "manual" });
}

async function readJson(response) {
  return response.json();
}

async function createCode({ plan = "STANDARD", maxUses = 1, expiresAt = null } = {}) {
  const response = await send("/api/admin/activation-codes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ plan, maxUses, expiresAt }),
  });
  const result = await readJson(response);
  assert.equal(response.status, 201, result.error ?? "admin should create an activation code");
  assert.match(result.generatedCode, /^MSU(?:-[A-F0-9]{6}){6}$/);
  assert.ok(result.code?.id);
  createdCodeIds.push(result.code.id);
  return result;
}

async function patchCode(id, changes) {
  const response = await send(`/api/admin/activation-codes/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(changes),
  });
  return { response, result: await readJson(response) };
}

async function activate(code, cookie = null) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (cookie) headers.set("Cookie", cookie);
  return send("/api/activation", { method: "POST", headers, body: JSON.stringify({ code }) }, false);
}

async function submitContact(contact, origin = null) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (origin) headers.set("Origin", origin);
  return send("/api/contact-requests", { method: "POST", headers, body: JSON.stringify(contact) }, false);
}

async function cleanup() {
  if (adminCookie) {
    if (settingsBeforeTest) {
      await send("/api/admin/site-settings", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settingsBeforeTest),
      }).catch(() => undefined);
    }
    for (const id of createdCodeIds) {
      await send(`/api/admin/activation-codes/${id}`, { method: "DELETE" }).catch(() => undefined);
    }
    if (testContact) {
      const requests = await send("/api/admin/contact-requests").then(readJson).catch(() => ({ requests: [] }));
      const createdRequest = requests.requests?.find((item) => item.whatsappNumber === testContact.whatsappNumber);
      if (createdRequest) {
        await send(`/api/admin/contact-requests?id=${encodeURIComponent(createdRequest.id)}`, { method: "DELETE" }).catch(() => undefined);
      }
    }
    await send("/api/admin/session", { method: "DELETE" }).catch(() => undefined);
    adminCookie = null;
  }
}

async function run() {
  const unauthorizedSettings = await send("/api/admin/site-settings", {}, false);
  assert.equal(unauthorizedSettings.status, 401, "site settings must require an admin session");
  const unauthorizedCodes = await send("/api/admin/activation-codes", {}, false);
  assert.equal(unauthorizedCodes.status, 401, "activation code management must require an admin session");
  const unauthorizedContactRequests = await send("/api/admin/contact-requests", {}, false);
  assert.equal(unauthorizedContactRequests.status, 401, "contact requests must require an admin session");

  const invalidContact = await submitContact({ firstName: "", lastName: "", telegramNumber: "abc", whatsappNumber: "abc" });
  assert.equal(invalidContact.status, 400, "invalid contact details must be rejected");
  const crossOriginContact = await submitContact({ firstName: "Test", lastName: "User", telegramNumber: "+992900000001", whatsappNumber: "+992900000002" }, "https://attacker.example");
  assert.equal(crossOriginContact.status, 403, "contact submission must reject cross-origin requests");

  const suffix = Date.now().toString().slice(-8);
  testContact = { firstName: "Contact", lastName: "Tester", telegramNumber: `+99290${suffix}`, whatsappNumber: `+99291${suffix}` };
  const contactSubmission = await submitContact(testContact);
  assert.equal(contactSubmission.status, 201, "visitors should be able to submit valid contact details");
  const contactSubmissionResult = await readJson(contactSubmission);
  assert.equal(contactSubmissionResult.success, true);
  assert.equal(JSON.stringify(contactSubmissionResult).includes(testContact.whatsappNumber), false, "public submission response must not expose stored contact details");

  const publicSettingsResponse = await send("/api/site-settings", {}, false);
  assert.equal(publicSettingsResponse.status, 200);
  const publicSettings = await readJson(publicSettingsResponse);
  assert.deepEqual(publicSettings.socials.map((item) => item.platform).sort(), ["instagram", "telegram", "tiktok", "twitch", "whatsapp"]);
  assert.deepEqual(publicSettings.pricing.map((item) => item.plan), ["FREE", "STANDARD", "PREMIUM"]);
  assert.equal((await send("/api/activation", {}, false)).status, 200);

  const login = await send("/api/admin/session", {
    method: "POST",
    body: new URLSearchParams({ password }),
  }, false);
  assert.equal(login.status, 303, "admin should be able to sign in");
  adminCookie = login.headers.get("set-cookie")?.split(";", 1)[0] ?? null;
  assert.ok(adminCookie?.startsWith("safeshield_admin_session="), "login should issue an admin session cookie");

  const contactRequestsResponse = await send("/api/admin/contact-requests");
  assert.equal(contactRequestsResponse.status, 200, "admins should be able to see submitted contact requests");
  const contactRequests = await readJson(contactRequestsResponse);
  const savedContact = contactRequests.requests.find((item) => item.lastName === testContact.lastName);
  assert.ok(savedContact, "contact details should be stored for admins");
  assert.equal(savedContact.telegramNumber, testContact.telegramNumber);
  assert.equal(savedContact.whatsappNumber, testContact.whatsappNumber);
  const removeContact = await send(`/api/admin/contact-requests?id=${encodeURIComponent(savedContact.id)}`, { method: "DELETE" });
  assert.equal(removeContact.status, 200, "admins should be able to delete contact requests");
  const remainingContacts = await readJson(await send("/api/admin/contact-requests"));
  assert.equal(remainingContacts.requests.some((item) => item.id === savedContact.id), false, "deleted contact requests should no longer be listed");

  const settingsResponse = await send("/api/admin/site-settings");
  assert.equal(settingsResponse.status, 200);
  settingsBeforeTest = await readJson(settingsResponse);
  const updatedSettings = {
    socials: settingsBeforeTest.socials.map((social) => ({
      ...social,
      username: social.platform === "tiktok" ? "@feature_test" : social.platform === "whatsapp" ? "+992900000001" : social.platform === "twitch" ? "feature_test" : social.username,
      url: social.platform === "tiktok" ? "https://www.tiktok.com/@feature_test" : social.platform === "whatsapp" ? "https://wa.me/992900000001" : social.platform === "twitch" ? "https://www.twitch.tv/feature_test" : social.url,
      enabled: social.platform !== "instagram",
      sortOrder: ({ telegram: 0, tiktok: 1, instagram: 2, whatsapp: 3, twitch: 4 })[social.platform],
    })),
    pricing: settingsBeforeTest.pricing.map((plan) => ({
      ...plan,
      price: plan.plan === "STANDARD" ? 12.34 : plan.plan === "PREMIUM" ? 98.76 : 0,
    })),
  };
  const saveSettings = await send("/api/admin/site-settings", {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(updatedSettings),
  });
  assert.equal(saveSettings.status, 200, "admin should update social links and prices");
  const updatedPublicSettings = await readJson(await send("/api/site-settings", {}, false));
  assert.equal(updatedPublicSettings.socials.length, 4, "hidden social links should not be public");
  assert.equal(updatedPublicSettings.socials[0].platform, "telegram", "configured order should be respected");
  assert.equal(updatedPublicSettings.socials.find((item) => item.platform === "whatsapp").url, "https://wa.me/992900000001");
  assert.equal(updatedPublicSettings.socials.find((item) => item.platform === "twitch").url, "https://www.twitch.tv/feature_test");
  assert.equal(updatedPublicSettings.pricing.find((item) => item.plan === "STANDARD").price, 12.34);

  const invalidSocialUrl = await send("/api/admin/site-settings", {
    method: "PUT", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...updatedSettings, socials: updatedSettings.socials.map((social) => ({ ...social, url: social.platform === "tiktok" ? "https://not-tiktok.example/path" : social.url })) }),
  });
  assert.equal(invalidSocialUrl.status, 400, "social links must be restricted to the platform's secure domain");

  for (const platform of ["whatsapp", "twitch"]) {
    const invalidPlatformUrl = await send("/api/admin/site-settings", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...updatedSettings, socials: updatedSettings.socials.map((social) => ({ ...social, url: social.platform === platform ? "https://not-official.example/profile" : social.url })) }),
    });
    assert.equal(invalidPlatformUrl.status, 400, `${platform} links must be restricted to their official domains`);
  }

  const crossOriginSave = await send("/api/admin/site-settings", {
    method: "PUT", headers: { "Content-Type": "application/json", Origin: "https://attacker.example" }, body: JSON.stringify(updatedSettings),
  });
  assert.equal(crossOriginSave.status, 403, "admin settings must reject cross-origin mutations");

  const reusable = await createCode({ plan: "STANDARD", maxUses: 1 });
  const adminCodes = await readJson(await send("/api/admin/activation-codes"));
  const storedCode = adminCodes.codes.find((item) => item.id === reusable.code.id);
  assert.ok(storedCode, "created activation code should be listed to admins");
  assert.equal(JSON.stringify(storedCode).includes(reusable.generatedCode), false, "full codes must not be returned after creation");
  const search = await readJson(await send(`/api/admin/activation-codes?q=${encodeURIComponent(reusable.generatedCode)}`));
  assert.equal(search.codes[0]?.id, reusable.code.id, "admins should be able to search by an exact code");

  const invalidCodeResponse = await activate("MSU-000000-000000-000000-000000-000000-000000");
  assert.equal(invalidCodeResponse.status, 400, "invalid codes must be rejected");

  const successfulActivation = await activate(reusable.generatedCode);
  assert.equal(successfulActivation.status, 200);
  const activationResult = await readJson(successfulActivation);
  assert.equal(activationResult.activation.plan, "STANDARD");
  const activationCookie = successfulActivation.headers.get("set-cookie")?.split(";", 1)[0] ?? null;
  assert.ok(activationCookie?.startsWith("msu_activation="));
  assert.match(successfulActivation.headers.get("set-cookie") ?? "", /HttpOnly/i);
  const currentActivation = await send("/api/activation", { headers: { Cookie: activationCookie } }, false);
  assert.equal((await readJson(currentActivation)).activation.plan, "STANDARD", "the HttpOnly session should preserve the active plan");

  const reuseAttempt = await activate(reusable.generatedCode);
  assert.equal(reuseAttempt.status, 400, "a one-use code must not be redeemed twice");
  assert.equal((await readJson(reuseAttempt)).errorCode, "exhausted");
  const afterUse = await readJson(await send("/api/admin/activation-codes"));
  assert.equal(afterUse.codes.find((item) => item.id === reusable.code.id).usedCount, 1);
  assert.ok(afterUse.history.some((entry) => entry.codeHint.endsWith(reusable.generatedCode.slice(-4))), "successful use should be recorded in history");

  const expiring = await createCode({ plan: "PREMIUM", maxUses: 2, expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString() });
  const expiredUpdate = await patchCode(expiring.code.id, {
    plan: "PREMIUM", maxUses: 2, expiresAt: "2000-01-01T00:00:00.000Z", isActive: true,
  });
  assert.equal(expiredUpdate.response.status, 200);
  const expiredAttempt = await activate(expiring.generatedCode);
  assert.equal(expiredAttempt.status, 400);
  assert.equal((await readJson(expiredAttempt)).errorCode, "expired", "expired codes must be rejected");

  const disabled = await createCode({ plan: "FREE", maxUses: 2 });
  const disabledUpdate = await patchCode(disabled.code.id, { plan: "FREE", maxUses: 2, expiresAt: null, isActive: false });
  assert.equal(disabledUpdate.response.status, 200);
  const disabledAttempt = await activate(disabled.generatedCode);
  assert.equal(disabledAttempt.status, 400);
  assert.equal((await readJson(disabledAttempt)).errorCode, "inactive", "disabled codes must be rejected");

  const loweredLimit = await patchCode(reusable.code.id, { plan: "STANDARD", maxUses: 0, expiresAt: null, isActive: true });
  assert.equal(loweredLimit.response.status, 400, "use limits cannot be lowered below completed redemptions");

  for (const id of [...createdCodeIds]) {
    const removed = await send(`/api/admin/activation-codes/${id}`, { method: "DELETE" });
    assert.equal(removed.status, 200, "admin should delete generated test codes");
    createdCodeIds.splice(createdCodeIds.indexOf(id), 1);
  }
  const deletedSearch = await readJson(await send(`/api/admin/activation-codes?q=${encodeURIComponent(reusable.generatedCode)}`));
  assert.equal(deletedSearch.codes.length, 0, "deleted codes should no longer be listed");

  const logout = await send("/api/admin/session", { method: "DELETE" });
  assert.equal(logout.status, 204, "admin logout should revoke the session");
  adminCookie = null;
  assert.equal((await send("/api/admin/contact-requests", {}, false)).status, 401, "contact requests must remain private after admin logout");
}

try {
  await run();
  console.log("Site features API checks passed: public social links and pricing, admin authorization and configuration, private contact request submission/listing/deletion, code generation/search, invalid/expired/disabled/reused code rejection, usage history, browser-scoped activation, deletion, and logout.");
} finally {
  await cleanup();
}

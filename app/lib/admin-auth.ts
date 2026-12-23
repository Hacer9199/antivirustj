import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export const ADMIN_SESSION_COOKIE = "safeshield_admin_session";
export const ADMIN_SESSION_MAX_AGE = 8 * 60 * 60;
export const ADMIN_PASSWORD_MIN_LENGTH = 16;

type AdminSession = { nonce: string; expiresAt: number };

const revokedSessionsFile = path.join(process.cwd(), "data", "admin-session-revocations.json");
let revocationQueue: Promise<void> = Promise.resolve();

function getAdminPassword() {
  const password = process.env.ADMIN_PASSWORD;
  if (password !== undefined) return password.length >= ADMIN_PASSWORD_MIN_LENGTH ? password : null;

  const legacyToken = process.env.UPLOAD_ADMIN_TOKEN;
  return legacyToken && legacyToken.length >= 32 ? legacyToken : null;
}

function getAdminSessionSecret() {
  const sessionSecret = process.env.ADMIN_SESSION_SECRET;
  if (sessionSecret !== undefined) return sessionSecret.length >= 32 ? sessionSecret : null;

  const legacyToken = process.env.UPLOAD_ADMIN_TOKEN;
  return legacyToken && legacyToken.length >= 32 ? legacyToken : null;
}

export function isAdminConfigured() {
  return getAdminPassword() !== null && getAdminSessionSecret() !== null;
}

export function verifyAdminPassword(supplied: string) {
  const expected = getAdminPassword();
  if (!expected) return false;

  const expectedBuffer = Buffer.from(expected);
  const suppliedBuffer = Buffer.from(supplied);
  return expectedBuffer.length === suppliedBuffer.length && timingSafeEqual(expectedBuffer, suppliedBuffer);
}

export function createAdminSession() {
  const secret = getAdminSessionSecret();
  if (!secret) throw new Error("Admin authentication is not configured.");

  const expiresAt = Math.floor(Date.now() / 1000) + ADMIN_SESSION_MAX_AGE;
  const payload = `${expiresAt}.${randomBytes(32).toString("base64url")}`;
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function adminSessionCookie(value: string, maxAge = ADMIN_SESSION_MAX_AGE) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${ADMIN_SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

async function readRevokedSessions(): Promise<AdminSession[]> {
  let contents: string;
  try {
    contents = await readFile(revokedSessionsFile, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }

  const value: unknown = JSON.parse(contents);
  if (!Array.isArray(value) || !value.every(isAdminSession)) {
    throw new Error("Stored admin session revocations have an invalid format.");
  }
  return value;
}

function isAdminSession(value: unknown): value is AdminSession {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.nonce === "string" && Number.isSafeInteger(record.expiresAt);
}

async function writeRevokedSessions(sessions: AdminSession[]) {
  await mkdir(path.dirname(revokedSessionsFile), { recursive: true });
  const temporaryFile = `${revokedSessionsFile}.${randomBytes(8).toString("hex")}.tmp`;
  try {
    await writeFile(temporaryFile, JSON.stringify(sessions), { encoding: "utf8", flag: "wx" });
    await rename(temporaryFile, revokedSessionsFile);
  } catch (error) {
    await unlink(temporaryFile).catch(() => undefined);
    throw error;
  }
}

function getRequestOrigin(request: Request) {
  const requestUrl = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",", 1)[0].trim();
  const host = forwardedHost || request.headers.get("host");
  if (!host) return requestUrl.origin;

  const forwardedProtocol = request.headers.get("x-forwarded-proto")?.split(",", 1)[0].trim().toLowerCase();
  const protocol = forwardedProtocol === "http" || forwardedProtocol === "https"
    ? forwardedProtocol
    : requestUrl.protocol.slice(0, -1);
  try {
    return new URL(`${protocol}://${host}`).origin;
  } catch {
    return null;
  }
}

export function isSameOriginMutation(request: Request) {
  const requestOrigin = getRequestOrigin(request);
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      return new URL(origin).origin === requestOrigin;
    } catch {
      return false;
    }
  }

  const referer = request.headers.get("referer");
  if (!referer) return false;
  try {
    return new URL(referer).origin === requestOrigin;
  } catch {
    return false;
  }
}

function getAdminSession(request: Request): AdminSession | null {
  const secret = getAdminSessionSecret();
  if (!secret) return null;

  const cookie = (request.headers.get("cookie") ?? "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${ADMIN_SESSION_COOKIE}=`));
  if (!cookie) return null;

  const value = cookie.slice(ADMIN_SESSION_COOKIE.length + 1);
  const [expiresAt, nonce, suppliedSignature, ...extra] = value.split(".");
  if (!expiresAt || !nonce || !suppliedSignature || extra.length > 0 || !/^\d+$/.test(expiresAt)) return null;
  if (!/^[\da-zA-Z_-]{40,50}$/.test(nonce) || !/^[\da-zA-Z_-]{40,50}$/.test(suppliedSignature)) return null;
  const expiration = Number(expiresAt);
  if (!Number.isSafeInteger(expiration) || expiration <= Math.floor(Date.now() / 1000)) return null;

  const payload = `${expiresAt}.${nonce}`;
  const expectedSignature = Buffer.from(createHmac("sha256", secret).update(payload).digest("base64url"));
  const actualSignature = Buffer.from(suppliedSignature);
  if (expectedSignature.length !== actualSignature.length || !timingSafeEqual(expectedSignature, actualSignature)) return null;
  return { nonce, expiresAt: expiration };
}

export async function isAdminRequest(request: Request) {
  const session = getAdminSession(request);
  if (!session) return false;

  await revocationQueue;
  try {
    const revokedSessions = await readRevokedSessions();
    return !revokedSessions.some((revoked) => revoked.nonce === session.nonce);
  } catch {
    return false;
  }
}

export async function revokeAdminSession(request: Request) {
  const session = getAdminSession(request);
  if (!session) return;

  const operation = revocationQueue.then(async () => {
    const now = Math.floor(Date.now() / 1000);
    const revokedSessions = (await readRevokedSessions()).filter(
      (revoked) => revoked.expiresAt > now && revoked.nonce !== session.nonce,
    );
    revokedSessions.push(session);
    await writeRevokedSessions(revokedSessions);
  });
  revocationQueue = operation.then(() => undefined, () => undefined);
  await operation;
}

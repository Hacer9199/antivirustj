import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

export const SOCIAL_PLATFORMS = ["tiktok", "instagram", "telegram", "whatsapp", "twitch"] as const;
export const ACTIVATION_PLANS = ["FREE", "STANDARD", "PREMIUM"] as const;

export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];
export type ActivationPlan = (typeof ACTIVATION_PLANS)[number];
export type SocialLink = {
  platform: SocialPlatform;
  username: string;
  url: string;
  enabled: boolean;
  sortOrder: number;
};
export type PricingPlan = {
  plan: ActivationPlan;
  price: number | null;
  currency: "TJS";
};
export type SiteSettings = { socials: SocialLink[]; pricing: PricingPlan[] };
export type ActivationCodeStatus = "active" | "inactive" | "expired" | "exhausted";
export type ActivationCode = {
  id: string;
  codeHint: string;
  plan: ActivationPlan;
  expiresAt: string | null;
  maxUses: number;
  usedCount: number;
  isActive: boolean;
  status: ActivationCodeStatus;
  createdAt: string;
  updatedAt: string;
};
export type ActivationHistoryEntry = {
  id: string;
  codeHint: string;
  plan: ActivationPlan;
  activatedAt: string;
  sessionExpiresAt: string;
};

type SqlValue = string | number | bigint | Uint8Array | null;
type SqlRow = Record<string, SqlValue>;
type SqlRunResult = { changes: number | bigint; lastInsertRowid: number | bigint };
type SqlStatement = {
  all(...values: SqlValue[]): SqlRow[];
  get(...values: SqlValue[]): SqlRow | undefined;
  run(...values: SqlValue[]): SqlRunResult;
};
type SqlDatabase = {
  exec(sql: string): void;
  prepare(sql: string): SqlStatement;
};
type SqliteModule = { DatabaseSync: new (location: string) => SqlDatabase };

const requireFromProject = createRequire(path.join(process.cwd(), "package.json"));
const { DatabaseSync } = requireFromProject("node:sqlite") as SqliteModule;
const databasePath = path.resolve(/*turbopackIgnore: true*/ process.env.SITE_FEATURES_DB_PATH || path.join(process.cwd(), "data", "site-features.sqlite"));
let database: SqlDatabase | null = null;

function getDatabase() {
  if (database) return database;
  mkdirSync(path.dirname(databasePath), { recursive: true });
  const db = new DatabaseSync(databasePath);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS social_links (
      platform TEXT PRIMARY KEY CHECK (platform IN ('tiktok', 'instagram', 'telegram', 'whatsapp', 'twitch')),
      username TEXT NOT NULL DEFAULT '',
      url TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
      sort_order INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS pricing_plans (
      plan TEXT PRIMARY KEY CHECK (plan IN ('FREE', 'STANDARD', 'PREMIUM')),
      price_minor INTEGER CHECK (price_minor IS NULL OR price_minor >= 0),
      currency TEXT NOT NULL DEFAULT 'TJS' CHECK (currency = 'TJS')
    );
    CREATE TABLE IF NOT EXISTS activation_codes (
      id TEXT PRIMARY KEY,
      code_hash TEXT NOT NULL UNIQUE,
      code_tail TEXT NOT NULL,
      plan TEXT NOT NULL CHECK (plan IN ('FREE', 'STANDARD', 'PREMIUM')),
      expires_at TEXT,
      max_uses INTEGER NOT NULL CHECK (max_uses >= 1),
      used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS activation_history (
      id TEXT PRIMARY KEY,
      code_id TEXT NOT NULL,
      code_tail TEXT NOT NULL,
      plan TEXT NOT NULL CHECK (plan IN ('FREE', 'STANDARD', 'PREMIUM')),
      activated_at TEXT NOT NULL,
      session_expires_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS activation_history_date_idx ON activation_history(activated_at DESC);
    CREATE TABLE IF NOT EXISTS activation_sessions (
      token_hash TEXT PRIMARY KEY,
      code_id TEXT NOT NULL,
      plan TEXT NOT NULL CHECK (plan IN ('FREE', 'STANDARD', 'PREMIUM')),
      activated_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS contact_requests (
      id TEXT PRIMARY KEY,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      telegram_number TEXT NOT NULL,
      whatsapp_number TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS contact_requests_created_idx ON contact_requests(created_at DESC);
  `);

  const socialTable = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'social_links'").get();
  const socialSchema = String(socialTable?.sql ?? "");
  if (!SOCIAL_PLATFORMS.every((platform) => socialSchema.includes(`'${platform}'`))) {
    db.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE social_links RENAME TO social_links_legacy;
      CREATE TABLE social_links (
        platform TEXT PRIMARY KEY CHECK (platform IN ('tiktok', 'instagram', 'telegram', 'whatsapp', 'twitch')),
        username TEXT NOT NULL DEFAULT '',
        url TEXT NOT NULL DEFAULT '',
        enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
        sort_order INTEGER NOT NULL DEFAULT 0
      );
      INSERT INTO social_links (platform, username, url, enabled, sort_order)
        SELECT platform, username, url, enabled, sort_order FROM social_links_legacy;
      DROP TABLE social_links_legacy;
      COMMIT;
    `);
  }

  const insertSocial = db.prepare("INSERT OR IGNORE INTO social_links (platform, username, url, enabled, sort_order) VALUES (?, '', '', 1, ?)");
  SOCIAL_PLATFORMS.forEach((platform, index) => insertSocial.run(platform, index));
  const insertPlan = db.prepare("INSERT OR IGNORE INTO pricing_plans (plan, price_minor, currency) VALUES (?, ?, 'TJS')");
  insertPlan.run("FREE", 0);
  insertPlan.run("STANDARD", null);
  insertPlan.run("PREMIUM", null);
  database = db;
  return db;
}

function transaction<T>(operation: (db: SqlDatabase) => T): T {
  const db = getDatabase();
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = operation(db);
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function isSocialPlatform(value: unknown): value is SocialPlatform {
  return typeof value === "string" && SOCIAL_PLATFORMS.includes(value as SocialPlatform);
}

function isActivationPlan(value: unknown): value is ActivationPlan {
  return typeof value === "string" && ACTIVATION_PLANS.includes(value as ActivationPlan);
}

function mapSocial(row: SqlRow): SocialLink {
  return {
    platform: row.platform as SocialPlatform,
    username: String(row.username ?? ""),
    url: String(row.url ?? ""),
    enabled: Number(row.enabled) === 1,
    sortOrder: Number(row.sort_order),
  };
}

function mapPricing(row: SqlRow): PricingPlan {
  const priceMinor = row.price_minor === null ? null : Number(row.price_minor);
  return {
    plan: row.plan as ActivationPlan,
    price: priceMinor === null ? null : priceMinor / 100,
    currency: "TJS",
  };
}

export function getSiteSettings(includeHiddenSocials = false): SiteSettings {
  const db = getDatabase();
  const socials = db.prepare(`SELECT platform, username, url, enabled, sort_order FROM social_links
    ${includeHiddenSocials ? "" : "WHERE enabled = 1"} ORDER BY sort_order ASC, platform ASC`).all().map(mapSocial);
  const pricing = db.prepare(`SELECT plan, price_minor FROM pricing_plans
    ORDER BY CASE plan WHEN 'FREE' THEN 0 WHEN 'STANDARD' THEN 1 ELSE 2 END`).all().map(mapPricing);
  return { socials, pricing };
}

export function saveSiteSettings(settings: SiteSettings) {
  transaction((db) => {
    const saveSocial = db.prepare(`INSERT INTO social_links (platform, username, url, enabled, sort_order) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(platform) DO UPDATE SET username=excluded.username, url=excluded.url, enabled=excluded.enabled, sort_order=excluded.sort_order`);
    for (const social of settings.socials) {
      saveSocial.run(social.platform, social.username, social.url, social.enabled ? 1 : 0, social.sortOrder);
    }
    const savePlan = db.prepare(`INSERT INTO pricing_plans (plan, price_minor, currency) VALUES (?, ?, 'TJS')
      ON CONFLICT(plan) DO UPDATE SET price_minor=excluded.price_minor, currency='TJS'`);
    for (const plan of settings.pricing) savePlan.run(plan.plan, plan.price === null ? null : Math.round(plan.price * 100));
  });
  return getSiteSettings(true);
}

export function normalizeActivationCode(value: string) {
  return value.trim().toUpperCase().replace(/\s+/g, "");
}

export function isValidActivationCodeFormat(value: string) {
  return /^MSU(?:-[A-F0-9]{6}){6}$/.test(normalizeActivationCode(value));
}

export function hashActivationCode(value: string) {
  return createHash("sha256").update(normalizeActivationCode(value)).digest("hex");
}

function mapCode(row: SqlRow): ActivationCode {
  const expiresAt = row.expires_at === null ? null : String(row.expires_at);
  const maxUses = Number(row.max_uses);
  const usedCount = Number(row.used_count);
  const isActive = Number(row.is_active) === 1;
  const status: ActivationCodeStatus = !isActive
    ? "inactive"
    : expiresAt && Date.parse(expiresAt) <= Date.now()
      ? "expired"
      : usedCount >= maxUses
        ? "exhausted"
        : "active";
  return {
    id: String(row.id),
    codeHint: `MSU-••••••-••••••-••••••-••••••-••••••-${String(row.code_tail)}`,
    plan: row.plan as ActivationPlan,
    expiresAt,
    maxUses,
    usedCount,
    isActive,
    status,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function codeRow(db: SqlDatabase, id: string) {
  return db.prepare("SELECT id, code_hash, code_tail, plan, expires_at, max_uses, used_count, is_active, created_at, updated_at FROM activation_codes WHERE id = ?").get(id);
}

export function listActivationCodes(query = "") {
  const db = getDatabase();
  const rows = db.prepare("SELECT id, code_hash, code_tail, plan, expires_at, max_uses, used_count, is_active, created_at, updated_at FROM activation_codes ORDER BY created_at DESC").all();
  const term = query.trim().toUpperCase();
  const exactHash = isValidActivationCodeFormat(term) ? hashActivationCode(term) : null;
  const codes = rows.map(mapCode).filter((code, index) => {
    if (!term) return true;
    const row = rows[index];
    return (exactHash !== null && row.code_hash === exactHash) ||
      code.id.toUpperCase().includes(term) ||
      code.codeHint.toUpperCase().includes(term) ||
      code.plan.includes(term) ||
      code.status.toUpperCase().includes(term);
  });
  const history = db.prepare(`SELECT id, code_tail, plan, activated_at, session_expires_at
    FROM activation_history ORDER BY activated_at DESC LIMIT 100`).all().map((row): ActivationHistoryEntry => ({
    id: String(row.id),
    codeHint: `MSU-••••••-••••••-••••••-••••••-••••••-${String(row.code_tail)}`,
    plan: row.plan as ActivationPlan,
    activatedAt: String(row.activated_at),
    sessionExpiresAt: String(row.session_expires_at),
  }));
  return { codes, history };
}

export type NewActivationCode = { plan: ActivationPlan; expiresAt: string | null; maxUses: number };

export function createActivationCode(input: NewActivationCode) {
  return transaction((db) => {
    const now = new Date().toISOString();
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const groups = randomBytes(18).toString("hex").toUpperCase().match(/.{6}/g);
      if (!groups) throw new Error("Failed to generate activation code.");
      const code = `MSU-${groups.join("-")}`;
      const id = randomUUID();
      try {
        db.prepare(`INSERT INTO activation_codes (id, code_hash, code_tail, plan, expires_at, max_uses, used_count, is_active, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, 0, 1, ?, ?)`).run(id, hashActivationCode(code), code.slice(-4), input.plan, input.expiresAt, input.maxUses, now, now);
        const row = codeRow(db, id);
        if (!row) throw new Error("Created activation code could not be read.");
        return { code, record: mapCode(row) };
      } catch (error) {
        if (attempt === 3) throw error;
      }
    }
    throw new Error("Could not generate a unique activation code.");
  });
}

export type ActivationCodeUpdate = { plan: ActivationPlan; expiresAt: string | null; maxUses: number; isActive: boolean };

export function updateActivationCode(id: string, input: ActivationCodeUpdate) {
  return transaction((db) => {
    const current = codeRow(db, id);
    if (!current) return null;
    if (input.maxUses < Number(current.used_count)) throw new Error("MAX_USES_BELOW_USED");
    const updatedAt = new Date().toISOString();
    db.prepare(`UPDATE activation_codes SET plan=?, expires_at=?, max_uses=?, is_active=?, updated_at=? WHERE id=?`)
      .run(input.plan, input.expiresAt, input.maxUses, input.isActive ? 1 : 0, updatedAt, id);
    const updated = codeRow(db, id);
    return updated ? mapCode(updated) : null;
  });
}

export function deleteActivationCode(id: string) {
  return transaction((db) => Number(db.prepare("DELETE FROM activation_codes WHERE id = ?").run(id).changes) > 0);
}

export type RedeemResult =
  | { ok: true; plan: ActivationPlan; activatedAt: string; sessionExpiresAt: string; sessionToken: string }
  | { ok: false; reason: "invalid" | "inactive" | "expired" | "exhausted" };

export function redeemActivationCode(rawCode: string): RedeemResult {
  const code = normalizeActivationCode(rawCode);
  if (!isValidActivationCodeFormat(code)) return { ok: false, reason: "invalid" };
  return transaction((db) => {
    const row = db.prepare("SELECT id, code_tail, plan, expires_at, max_uses, used_count, is_active FROM activation_codes WHERE code_hash = ?")
      .get(hashActivationCode(code));
    if (!row) return { ok: false, reason: "invalid" };
    if (Number(row.is_active) !== 1) return { ok: false, reason: "inactive" };
    if (row.expires_at !== null && Date.parse(String(row.expires_at)) <= Date.now()) return { ok: false, reason: "expired" };
    if (Number(row.used_count) >= Number(row.max_uses)) return { ok: false, reason: "exhausted" };

    const activatedAt = new Date().toISOString();
    const sessionExpiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    const sessionToken = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
    db.prepare("UPDATE activation_codes SET used_count = used_count + 1, updated_at = ? WHERE id = ?")
      .run(activatedAt, String(row.id));
    db.prepare("INSERT INTO activation_sessions (token_hash, code_id, plan, activated_at, expires_at) VALUES (?, ?, ?, ?, ?)")
      .run(tokenHash, String(row.id), String(row.plan), activatedAt, sessionExpiresAt);
    db.prepare("INSERT INTO activation_history (id, code_id, code_tail, plan, activated_at, session_expires_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(randomUUID(), String(row.id), String(row.code_tail), String(row.plan), activatedAt, sessionExpiresAt);
    db.prepare("DELETE FROM activation_sessions WHERE expires_at <= ?").run(activatedAt);
    return { ok: true, plan: row.plan as ActivationPlan, activatedAt, sessionExpiresAt, sessionToken };
  });
}

export function getActivationSession(sessionToken: string | null) {
  if (!sessionToken || sessionToken.length > 100) return null;
  const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
  const row = getDatabase().prepare("SELECT plan, activated_at, expires_at FROM activation_sessions WHERE token_hash = ? AND expires_at > ?")
    .get(tokenHash, new Date().toISOString());
  if (!row || !isActivationPlan(row.plan)) return null;
  return { plan: row.plan, activatedAt: String(row.activated_at), expiresAt: String(row.expires_at) };
}

export type ContactRequest = {
  id: string;
  firstName: string;
  lastName: string;
  telegramNumber: string;
  whatsappNumber: string;
  createdAt: string;
};

export type NewContactRequest = Omit<ContactRequest, "id" | "createdAt">;

function mapContactRequest(row: SqlRow): ContactRequest {
  return {
    id: String(row.id),
    firstName: String(row.first_name),
    lastName: String(row.last_name),
    telegramNumber: String(row.telegram_number),
    whatsappNumber: String(row.whatsapp_number),
    createdAt: String(row.created_at),
  };
}

export function createContactRequest(input: NewContactRequest) {
  const request = { id: randomUUID(), ...input, createdAt: new Date().toISOString() };
  getDatabase().prepare(`INSERT INTO contact_requests (id, first_name, last_name, telegram_number, whatsapp_number, created_at)
    VALUES (?, ?, ?, ?, ?, ?)`).run(request.id, request.firstName, request.lastName, request.telegramNumber, request.whatsappNumber, request.createdAt);
  return request;
}

export function listContactRequests() {
  return getDatabase().prepare(`SELECT id, first_name, last_name, telegram_number, whatsapp_number, created_at
    FROM contact_requests ORDER BY created_at DESC, rowid DESC`).all().map(mapContactRequest);
}

export function deleteContactRequest(id: string) {
  return transaction((db) => Number(db.prepare("DELETE FROM contact_requests WHERE id = ?").run(id).changes) > 0);
}

export function isSocialPlatformValue(value: unknown): value is SocialPlatform {
  return isSocialPlatform(value);
}

export function isActivationPlanValue(value: unknown): value is ActivationPlan {
  return isActivationPlan(value);
}

import { isAdminConfigured, isAdminRequest, isSameOriginMutation } from "../../../lib/admin-auth";
import {
  ACTIVATION_PLANS,
  SOCIAL_PLATFORMS,
  getSiteSettings,
  isActivationPlanValue,
  isSocialPlatformValue,
  saveSiteSettings,
  type PricingPlan,
  type SocialLink,
} from "../../../lib/site-features-store";

const MAX_SETTINGS_SIZE = 24 * 1024;

function authorizationError() {
  if (!isAdminConfigured()) return Response.json({ error: "Калиди админ танзим нашудааст." }, { status: 503 });
  return Response.json({ error: "Барои ин амал ворид шудан лозим аст." }, { status: 401 });
}

async function readJson(request: Request) {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && (!/^\d+$/.test(contentLength) || Number(contentLength) > MAX_SETTINGS_SIZE)) return null;
  try {
    const text = await request.text();
    if (text.length > MAX_SETTINGS_SIZE) return null;
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function validSocialUrl(platform: string, value: string) {
  if (!value) return true;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return false;
    const hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    if (platform === "tiktok") return hostname === "tiktok.com" || hostname.endsWith(".tiktok.com");
    if (platform === "instagram") return hostname === "instagram.com" || hostname.endsWith(".instagram.com");
    if (platform === "telegram") return hostname === "t.me" || hostname === "telegram.me" || hostname === "telegram.org";
    if (platform === "whatsapp") return hostname === "wa.me" || hostname === "whatsapp.com" || hostname.endsWith(".whatsapp.com");
    return hostname === "twitch.tv" || hostname.endsWith(".twitch.tv");
  } catch {
    return false;
  }
}

function parseSettings(value: Record<string, unknown>) {
  if (!Array.isArray(value.socials) || value.socials.length !== SOCIAL_PLATFORMS.length ||
    !Array.isArray(value.pricing) || value.pricing.length !== ACTIVATION_PLANS.length) return null;

  const socials: SocialLink[] = [];
  const seenPlatforms = new Set<string>();
  const seenOrders = new Set<number>();
  for (const item of value.socials) {
    if (typeof item !== "object" || item === null) return null;
    const social = item as Record<string, unknown>;
    if (!isSocialPlatformValue(social.platform) || seenPlatforms.has(social.platform) ||
      typeof social.username !== "string" || social.username.trim().length > 64 ||
      typeof social.url !== "string" || social.url.length > 500 || !validSocialUrl(social.platform, social.url.trim()) ||
      typeof social.enabled !== "boolean" || !Number.isInteger(social.sortOrder) ||
       Number(social.sortOrder) < 0 || Number(social.sortOrder) >= SOCIAL_PLATFORMS.length || seenOrders.has(Number(social.sortOrder))) return null;
    seenPlatforms.add(social.platform);
    seenOrders.add(Number(social.sortOrder));
    socials.push({
      platform: social.platform,
      username: social.username.trim().replace(/[\u0000-\u001f\u007f]/g, ""),
      url: social.url.trim(),
      enabled: social.enabled,
      sortOrder: Number(social.sortOrder),
    });
  }
  if (seenPlatforms.size !== SOCIAL_PLATFORMS.length || seenOrders.size !== SOCIAL_PLATFORMS.length) return null;

  const pricing: PricingPlan[] = [];
  const seenPlans = new Set<string>();
  for (const item of value.pricing) {
    if (typeof item !== "object" || item === null) return null;
    const plan = item as Record<string, unknown>;
    if (!isActivationPlanValue(plan.plan) || seenPlans.has(plan.plan)) return null;
    if (plan.price !== null && (typeof plan.price !== "number" || !Number.isFinite(plan.price) ||
      plan.price < 0 || plan.price > 100_000_000 || Math.abs(plan.price * 100 - Math.round(plan.price * 100)) > 0.000001)) return null;
    seenPlans.add(plan.plan);
    pricing.push({ plan: plan.plan, price: plan.price as number | null, currency: "TJS" });
  }
  if (seenPlans.size !== ACTIVATION_PLANS.length) return null;
  return { socials, pricing };
}

export async function GET(request: Request) {
  if (!(await isAdminRequest(request))) return authorizationError();
  try {
    return Response.json(getSiteSettings(true), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to read admin site settings.", error);
    return Response.json({ error: "Танзимоти идоракуниро хондан нашуд." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  if (!(await isAdminRequest(request))) return authorizationError();
  if (!isSameOriginMutation(request)) return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });
  const body = await readJson(request);
  const settings = body && parseSettings(body);
  if (!settings) return Response.json({ error: "Истинод, тартиб ё нарх нодуруст аст." }, { status: 400 });

  try {
    return Response.json(saveSiteSettings(settings), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to save admin site settings.", error);
    return Response.json({ error: "Танзимоти сайтро нигоҳ доштан нашуд." }, { status: 500 });
  }
}

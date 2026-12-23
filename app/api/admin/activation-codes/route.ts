import { isAdminConfigured, isAdminRequest, isSameOriginMutation } from "../../../lib/admin-auth";
import {
  createActivationCode,
  isActivationPlanValue,
  listActivationCodes,
  type ActivationPlan,
} from "../../../lib/site-features-store";

const MAX_BODY_SIZE = 8 * 1024;
const MAX_CODE_USES = 100_000;

function authorizationError() {
  if (!isAdminConfigured()) return Response.json({ error: "Калиди админ танзим нашудааст." }, { status: 503 });
  return Response.json({ error: "Барои ин амал ворид шудан лозим аст." }, { status: 401 });
}

async function readJson(request: Request) {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && (!/^\d+$/.test(contentLength) || Number(contentLength) > MAX_BODY_SIZE)) return null;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_SIZE) return null;
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function expiry(value: unknown, allowExpired: boolean) {
  if (value === null || value === "") return null;
  if (typeof value !== "string" || value.length > 64) return undefined;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || (!allowExpired && timestamp <= Date.now())) return undefined;
  return new Date(timestamp).toISOString();
}

function codeInput(body: Record<string, unknown>, allowExpired: boolean) {
  const plan = body.plan;
  const maxUses = body.maxUses;
  const expiresAt = expiry(body.expiresAt, allowExpired);
  if (!isActivationPlanValue(plan) || !Number.isSafeInteger(maxUses) || Number(maxUses) < 1 ||
    Number(maxUses) > MAX_CODE_USES || expiresAt === undefined || typeof body.isActive !== "boolean") return null;
  return { plan: plan as ActivationPlan, maxUses: Number(maxUses), expiresAt, isActive: body.isActive };
}

export async function GET(request: Request) {
  if (!(await isAdminRequest(request))) return authorizationError();
  const query = new URL(request.url).searchParams.get("q") ?? "";
  if (query.length > 100) return Response.json({ error: "Ҷустуҷӯ аз ҳад дароз аст." }, { status: 400 });
  try {
    return Response.json(listActivationCodes(query), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to read activation codes.", error);
    return Response.json({ error: "Рӯйхати кодҳоро хондан нашуд." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!(await isAdminRequest(request))) return authorizationError();
  if (!isSameOriginMutation(request)) return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });
  const body = await readJson(request);
  const input = body && codeInput({ ...body, isActive: true }, false);
  if (!input) return Response.json({ error: "Нақша, муҳлат ё шумораи истифодаро дуруст интихоб кунед." }, { status: 400 });
  try {
    const created = createActivationCode(input);
    return Response.json({ code: created.record, generatedCode: created.code }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to create activation code.", error);
    return Response.json({ error: "Коди фаъолсозиро сохтан нашуд." }, { status: 500 });
  }
}

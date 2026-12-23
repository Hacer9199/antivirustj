import { isAdminConfigured, isAdminRequest, isSameOriginMutation } from "../../../../lib/admin-auth";
import { deleteActivationCode, isActivationPlanValue, updateActivationCode, type ActivationPlan } from "../../../../lib/site-features-store";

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

function expiry(value: unknown) {
  if (value === null || value === "") return null;
  if (typeof value !== "string" || value.length > 64 || !Number.isFinite(Date.parse(value))) return undefined;
  return new Date(Date.parse(value)).toISOString();
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await isAdminRequest(request))) return authorizationError();
  if (!isSameOriginMutation(request)) return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });
  const body = await readJson(request);
  if (!body || !isActivationPlanValue(body.plan) || !Number.isSafeInteger(body.maxUses) ||
    Number(body.maxUses) < 1 || Number(body.maxUses) > MAX_CODE_USES || typeof body.isActive !== "boolean") {
    return Response.json({ error: "Маълумоти код нодуруст аст." }, { status: 400 });
  }
  const expiresAt = expiry(body.expiresAt);
  if (expiresAt === undefined) return Response.json({ error: "Муҳлати код нодуруст аст." }, { status: 400 });
  const { id } = await context.params;
  if (!/^[\da-f-]{36}$/i.test(id)) return Response.json({ error: "Код ёфт нашуд." }, { status: 404 });

  try {
    const code = updateActivationCode(id, {
      plan: body.plan as ActivationPlan,
      maxUses: Number(body.maxUses),
      expiresAt,
      isActive: body.isActive,
    });
    if (!code) return Response.json({ error: "Код ёфт нашуд." }, { status: 404 });
    return Response.json({ code }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "MAX_USES_BELOW_USED") {
      return Response.json({ error: "Шумораи иҷозатшуда аз истифодаҳои аллакай анҷомшуда кам буда наметавонад." }, { status: 400 });
    }
    console.error("Failed to update activation code.", error);
    return Response.json({ error: "Кодро нав кардан нашуд." }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await isAdminRequest(request))) return authorizationError();
  if (!isSameOriginMutation(request)) return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });
  const { id } = await context.params;
  if (!/^[\da-f-]{36}$/i.test(id)) return Response.json({ error: "Код ёфт нашуд." }, { status: 404 });
  try {
    const deleted = deleteActivationCode(id);
    if (!deleted) return Response.json({ error: "Код ёфт нашуд." }, { status: 404 });
    return Response.json({ deleted: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to delete activation code.", error);
    return Response.json({ error: "Кодро нест кардан нашуд." }, { status: 500 });
  }
}

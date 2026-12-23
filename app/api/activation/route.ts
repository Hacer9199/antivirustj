import { getActivationSession, redeemActivationCode } from "../../lib/site-features-store";
import { isSameOriginMutation } from "../../lib/admin-auth";

const ACTIVATION_COOKIE = "msu_activation";
const SESSION_MAX_AGE = 365 * 24 * 60 * 60;
const MAX_REQUEST_SIZE = 2048;

function readSessionToken(request: Request) {
  const prefix = `${ACTIVATION_COOKIE}=`;
  const value = request.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(prefix));
  return value ? value.slice(prefix.length) : null;
}

export async function GET(request: Request) {
  try {
    const activation = getActivationSession(readSessionToken(request));
    return Response.json({ activation }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to read activation session.", error);
    return Response.json({ error: "Ҳолати фаъолсозӣ хонда нашуд." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && (!/^\d+$/.test(contentLength) || Number(contentLength) > MAX_REQUEST_SIZE)) {
    return Response.json({ error: "Код нодуруст аст.", errorCode: "invalid" }, { status: 400 });
  }
  let body: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > MAX_REQUEST_SIZE) return Response.json({ error: "Код нодуруст аст.", errorCode: "invalid" }, { status: 400 });
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return Response.json({ error: "Код нодуруст аст.", errorCode: "invalid" }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Код нодуруст аст.", errorCode: "invalid" }, { status: 400 });
  }
  if (typeof body.code !== "string" || body.code.length > 100) {
    return Response.json({ error: "Код нодуруст аст.", errorCode: "invalid" }, { status: 400 });
  }

  try {
    const result = redeemActivationCode(body.code);
    if (!result.ok) {
      const errors = {
        invalid: "Коди фаъолсозӣ нодуруст аст.",
        inactive: "Ин код ғайрифаъол аст.",
        expired: "Муҳлати коди фаъолсозӣ гузаштааст.",
        exhausted: "Шумораи истифодаи ин код ба охир расидааст.",
      };
      return Response.json({ error: errors[result.reason], errorCode: result.reason }, { status: 400, headers: { "Cache-Control": "no-store" } });
    }
    const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
    return Response.json(
      { activation: { plan: result.plan, activatedAt: result.activatedAt, expiresAt: result.sessionExpiresAt } },
      {
        headers: {
          "Cache-Control": "no-store",
          "Set-Cookie": `${ACTIVATION_COOKIE}=${result.sessionToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE}${secure}`,
        },
      },
    );
  } catch (error) {
    console.error("Failed to redeem activation code.", error);
    return Response.json({ error: "Кодро фаъол кардан нашуд." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

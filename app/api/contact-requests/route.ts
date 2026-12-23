import { createContactRequest, type NewContactRequest } from "../../lib/site-features-store";
import { isSameOriginMutation } from "../../lib/admin-auth";

const MAX_BODY_SIZE = 2048;
const namePattern = /^[\p{L}\p{M}][\p{L}\p{M} '\u2019.-]{0,79}$/u;
const phonePattern = /^\+?[0-9][0-9 ()-]{6,23}$/;

function parseContactRequest(value: unknown): NewContactRequest | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  if (typeof body.firstName !== "string" || typeof body.lastName !== "string" ||
    typeof body.telegramNumber !== "string" || typeof body.whatsappNumber !== "string") return null;

  const firstName = body.firstName.normalize("NFC").trim();
  const lastName = body.lastName.normalize("NFC").trim();
  const telegramNumber = body.telegramNumber.trim();
  const whatsappNumber = body.whatsappNumber.trim();
  const validPhone = (phone: string) => phonePattern.test(phone) && phone.replace(/\D/g, "").length >= 7 && phone.replace(/\D/g, "").length <= 15;

  if (!namePattern.test(firstName) || !namePattern.test(lastName) || !validPhone(telegramNumber) || !validPhone(whatsappNumber)) return null;
  return { firstName, lastName, telegramNumber, whatsappNumber };
}

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });

  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && (!/^\d+$/.test(contentLength) || Number(contentLength) > MAX_BODY_SIZE)) {
    return Response.json({ error: "Маълумоти тамос нодуруст аст." }, { status: 400 });
  }

  let body: unknown;
  try {
    const text = await request.text();
    if (Buffer.byteLength(text, "utf8") > MAX_BODY_SIZE) return Response.json({ error: "Маълумоти тамос нодуруст аст." }, { status: 400 });
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "Маълумоти тамос нодуруст аст." }, { status: 400 });
  }

  const input = parseContactRequest(body);
  if (!input) return Response.json({ error: "Ном, насаб ва рақамҳои Telegram ва WhatsApp-ро дуруст ворид кунед." }, { status: 400 });

  try {
    createContactRequest(input);
    return Response.json({ success: true }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to save contact request.", error);
    return Response.json({ error: "Маълумоти тамос сабт карда нашуд." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

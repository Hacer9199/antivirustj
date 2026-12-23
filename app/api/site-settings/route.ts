import { connection } from "next/server";
import { getSiteSettings } from "../../lib/site-features-store";

export async function GET() {
  await connection();
  try {
    return Response.json(getSiteSettings(), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to read public site settings.", error);
    return Response.json({ error: "Танзимоти сайт бор карда нашуд." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

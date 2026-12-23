import { isAdminConfigured, isAdminRequest, isSameOriginMutation } from "../../../../../lib/admin-auth";
import { removeStagedAppAsset } from "../../../../../lib/apps-store";

type RouteContext = { params: Promise<{ assetId: string }> };

export async function DELETE(request: Request, context: RouteContext) {
  if (!isAdminConfigured()) return Response.json({ error: "Калиди сервер танзим нашудааст." }, { status: 503 });
  if (!(await isAdminRequest(request))) return Response.json({ error: "Барои ин амал ворид шудан лозим аст." }, { status: 401 });
  if (!isSameOriginMutation(request)) return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });
  const { assetId } = await context.params;
  try {
    await removeStagedAppAsset(assetId);
    return Response.json({ deleted: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to remove staged app asset.", error);
    return Response.json({ error: "Файли муваққатиро нест кардан нашуд." }, { status: 500 });
  }
}

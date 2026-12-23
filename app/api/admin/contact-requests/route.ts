import { isAdminConfigured, isAdminRequest, isSameOriginMutation } from "../../../lib/admin-auth";
import { deleteContactRequest, listContactRequests } from "../../../lib/site-features-store";

function authorizationError() {
  if (!isAdminConfigured()) return Response.json({ error: "Калиди админ танзим нашудааст." }, { status: 503 });
  return Response.json({ error: "Барои ин амал ворид шудан лозим аст." }, { status: 401 });
}

export async function GET(request: Request) {
  if (!(await isAdminRequest(request))) return authorizationError();
  try {
    return Response.json({ requests: listContactRequests() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to read contact requests.", error);
    return Response.json({ error: "Дархостҳои тамос хонда нашуданд." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

export async function DELETE(request: Request) {
  if (!(await isAdminRequest(request))) return authorizationError();
  if (!isSameOriginMutation(request)) return Response.json({ error: "Дархост бояд аз ҳамин сайт фиристода шавад." }, { status: 403 });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!id || id.length > 80) return Response.json({ error: "ID-и дархост нодуруст аст." }, { status: 400 });

  try {
    if (!deleteContactRequest(id)) return Response.json({ error: "Дархост ёфт нашуд." }, { status: 404 });
    return Response.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to delete contact request.", error);
    return Response.json({ error: "Дархости тамос нест карда нашуд." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

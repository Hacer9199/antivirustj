import { listApps } from "../../lib/apps-store";

export async function GET() {
  try {
    const apps = (await listApps())
      .filter((app) => app.status === "published")
      .map(({ id, platform, name, description, version, category, package: appPackage, icon, screenshots, appStoreUrl, testFlightUrl, createdAt, updatedAt }) => ({
        id,
        platform,
        name,
        description,
        version,
        category,
        package: appPackage && platform === "android" ? { kind: appPackage.kind, size: appPackage.size } : undefined,
        icon: icon ? { id: icon.id, name: icon.name } : undefined,
        screenshots: screenshots.map(({ id: assetId, name: assetName }) => ({ id: assetId, name: assetName })),
        appStoreUrl,
        testFlightUrl,
        createdAt,
        updatedAt,
      }));
    return Response.json({ apps }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to read public apps.", error);
    return Response.json({ error: "Феҳристи барномаҳоро хондан нашуд." }, { status: 500 });
  }
}

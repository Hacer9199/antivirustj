import { listUploads } from "../../lib/uploads-store";

export async function GET() {
  try {
    const programs = (await listUploads())
      .filter((record) => record.status === "published")
      .map(({ id, name, title, description, category, size, createdAt }) => ({
        id,
        name,
        title,
        description,
        category,
        size,
        createdAt,
      }));
    return Response.json({ programs }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to read public programs.", error);
    return Response.json({ error: "Феҳристи барномаҳоро хондан нашуд." }, { status: 500 });
  }
}

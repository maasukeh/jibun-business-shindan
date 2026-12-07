import { requireAdminApi } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { badRequest, json, readJson, serverError } from "@/lib/server/http";
import { sanitizeCourse } from "@/lib/admin/schemas";

export async function POST(req: Request) {
  const admin = await requireAdminApi(req);
  if (admin instanceof Response) return admin;
  const body = await readJson(req);
  if (!body) return badRequest();
  const r = sanitizeCourse(body);
  if (!r.ok) return badRequest("入力内容を確認してください", r.errors);
  try {
    const [row] = await db.insert("courses", r.data);
    return json({ ok: true, course: row });
  } catch {
    return serverError();
  }
}

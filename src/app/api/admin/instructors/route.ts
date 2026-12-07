import { requireAdminApi } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { badRequest, json, readJson, serverError } from "@/lib/server/http";
import { sanitizeInstructor } from "@/lib/admin/schemas";

export async function POST(req: Request) {
  const admin = await requireAdminApi(req);
  if (admin instanceof Response) return admin;
  const body = await readJson(req);
  if (!body) return badRequest();
  const r = sanitizeInstructor(body);
  if (!r.ok) return badRequest("入力内容を確認してください", r.errors);
  try {
    const [row] = await db.insert("instructors", r.data);
    return json({ ok: true, instructor: row });
  } catch {
    return serverError();
  }
}

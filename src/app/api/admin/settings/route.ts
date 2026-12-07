import { requireAdminApi } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { badRequest, json, readJson, serverError } from "@/lib/server/http";
import { sanitizeSettings } from "@/lib/admin/schemas";

export async function PUT(req: Request) {
  const admin = await requireAdminApi(req);
  if (admin instanceof Response) return admin;
  const body = await readJson(req, 128 * 1024);
  if (!body) return badRequest();
  const r = sanitizeSettings(body);
  if (!r.ok) return badRequest("入力内容を確認してください", r.errors);
  try {
    await db.upsert("app_settings", { id: 1, ...r.data }, "id");
    return json({ ok: true });
  } catch {
    return serverError();
  }
}

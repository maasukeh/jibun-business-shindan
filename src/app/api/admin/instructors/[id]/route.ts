import { requireAdminApi } from "@/lib/server/auth";
import { db, enc } from "@/lib/server/db";
import { badRequest, json, readJson, serverError } from "@/lib/server/http";
import { sanitizeInstructor } from "@/lib/admin/schemas";
import { isUuid } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  const admin = await requireAdminApi(req);
  if (admin instanceof Response) return admin;
  const { id } = await ctx.params;
  if (!isUuid(id)) return badRequest();
  const body = await readJson(req);
  if (!body) return badRequest();
  const r = sanitizeInstructor(body);
  if (!r.ok) return badRequest("入力内容を確認してください", r.errors);
  try {
    const rows = await db.update("instructors", `id=eq.${enc(id)}`, r.data);
    return rows.length ? json({ ok: true, instructor: rows[0] }) : json({ error: "見つかりません" }, 404);
  } catch {
    return serverError();
  }
}

export async function DELETE(req: Request, ctx: Ctx) {
  const admin = await requireAdminApi(req);
  if (admin instanceof Response) return admin;
  const { id } = await ctx.params;
  if (!isUuid(id)) return badRequest();
  try {
    await db.remove("instructors", `id=eq.${enc(id)}`);
    return json({ ok: true });
  } catch {
    return serverError();
  }
}

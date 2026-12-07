import { requireAdminApi } from "@/lib/server/auth";
import { db, enc } from "@/lib/server/db";
import { badRequest, json, readJson, serverError } from "@/lib/server/http";
import { isUuid } from "@/lib/validation";

// 管理者の権限変更・無効化（オーナーのみ。自分自身の無効化・降格は不可）
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const admin = await requireAdminApi(req, { owner: true });
  if (admin instanceof Response) return admin;
  const { id } = await ctx.params;
  if (!isUuid(id)) return badRequest();
  const body = await readJson(req, 1024);
  if (!body) return badRequest();
  const patch: Record<string, unknown> = {};
  if (body.role === "owner" || body.role === "editor") patch.role = body.role;
  if (typeof body.is_active === "boolean") patch.is_active = body.is_active;
  if (Object.keys(patch).length === 0) return badRequest();
  if (patch.role) {
    const target = await db.select<{ role: string }>("admin_users", `select=role&id=eq.${enc(id)}`).catch(() => []);
    if (target[0]?.role === "instructor") return badRequest("インストラクターのアカウントは権限を変更できません（有効／無効のみ）");
  }
  if (id === admin.id && (patch.is_active === false || patch.role === "editor"))
    return badRequest("ご自身の無効化・権限変更はできません（他のオーナーに依頼してください）");
  try {
    await db.update("admin_users", `id=eq.${enc(id)}`, patch);
    return json({ ok: true });
  } catch {
    return serverError();
  }
}

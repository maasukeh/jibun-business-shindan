import { requireAdminApi } from "@/lib/server/auth";
import { db, enc } from "@/lib/server/db";
import { badRequest, json, readJson, serverError } from "@/lib/server/http";
import { loadScoped } from "@/lib/server/trialsAccess";
import { sanitizeApplicationUpdate } from "@/lib/trials";

type Ctx = { params: Promise<{ id: string }> };

// 参加状況・結果・どんな方か等の入力（インストラクターは自分の申込者のみ）
export async function PATCH(req: Request, ctx: Ctx) {
  const admin = await requireAdminApi(req, { allowInstructor: true });
  if (admin instanceof Response) return admin;
  const { id } = await ctx.params;
  const body = await readJson(req, 32 * 1024);
  if (!body) return badRequest();
  const v = sanitizeApplicationUpdate(body);
  if (!v.ok) return badRequest("入力内容を確認してください", v.errors);
  try {
    if (!(await loadScoped("trial_applications", id, admin))) return json({ error: "見つかりません" }, 404);
    await db.update("trial_applications", `id=eq.${enc(id)}`, { ...v.data, updated_by: admin.email });
    return json({ ok: true });
  } catch {
    return serverError();
  }
}

// 申込データの削除（本人からの削除依頼など。運営スタッフのみ）
export async function DELETE(req: Request, ctx: Ctx) {
  const admin = await requireAdminApi(req);
  if (admin instanceof Response) return admin;
  const { id } = await ctx.params;
  try {
    if (!(await loadScoped("trial_applications", id, admin))) return json({ error: "見つかりません" }, 404);
    await db.remove("trial_applications", `id=eq.${enc(id)}`);
    return json({ ok: true });
  } catch {
    return serverError();
  }
}

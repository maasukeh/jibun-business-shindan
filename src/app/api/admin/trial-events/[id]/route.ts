import { requireAdminApi } from "@/lib/server/auth";
import { db, enc } from "@/lib/server/db";
import { badRequest, json, readJson, serverError } from "@/lib/server/http";
import { loadScoped } from "@/lib/server/trialsAccess";
import { sanitizeTrialEvent } from "@/lib/trials";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  const admin = await requireAdminApi(req, { allowInstructor: true });
  if (admin instanceof Response) return admin;
  const { id } = await ctx.params;
  const body = await readJson(req);
  if (!body) return badRequest();
  const v = sanitizeTrialEvent(body);
  if (!v.ok) return badRequest("入力内容を確認してください", v.errors);
  try {
    if (!(await loadScoped("trial_events", id, admin))) return json({ error: "見つかりません" }, 404);
    await db.update("trial_events", `id=eq.${enc(id)}`, { ...v.data, updated_by: admin.email });
    return json({ ok: true });
  } catch {
    return serverError();
  }
}

export async function DELETE(req: Request, ctx: Ctx) {
  const admin = await requireAdminApi(req, { allowInstructor: true });
  if (admin instanceof Response) return admin;
  const { id } = await ctx.params;
  try {
    if (!(await loadScoped("trial_events", id, admin))) return json({ error: "見つかりません" }, 404);
    const apps = await db.select("trial_applications", `select=id&event_id=eq.${enc(id)}&limit=1`);
    if (apps.length)
      return json({ error: "申込がある日程は削除できません。開催しない場合は状態を「中止」にしてください（申込者の記録は残ります）。" }, 409);
    await db.remove("trial_events", `id=eq.${enc(id)}`);
    return json({ ok: true });
  } catch {
    return serverError();
  }
}

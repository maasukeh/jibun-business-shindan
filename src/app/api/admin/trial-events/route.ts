import { isStaff, requireAdminApi } from "@/lib/server/auth";
import { db, enc } from "@/lib/server/db";
import { badRequest, json, readJson, serverError } from "@/lib/server/http";
import { sanitizeTrialEvent } from "@/lib/trials";
import { isUuid } from "@/lib/validation";

// 体験会日程の追加（インストラクターは自分の日程のみ）
export async function POST(req: Request) {
  const admin = await requireAdminApi(req, { allowInstructor: true });
  if (admin instanceof Response) return admin;
  const body = await readJson(req);
  if (!body) return badRequest();
  const instructorId = isStaff(admin) ? body.instructor_id : admin.instructor_id;
  if (!isUuid(instructorId)) return badRequest("インストラクターを選んでください");
  const v = sanitizeTrialEvent(body);
  if (!v.ok) return badRequest("入力内容を確認してください", v.errors);
  try {
    const exists = await db.select("instructors", `select=id&id=eq.${enc(String(instructorId))}`);
    if (!exists.length) return badRequest("インストラクターが見つかりません");
    const [row] = await db.insert("trial_events", { ...v.data, instructor_id: instructorId, updated_by: admin.email });
    return json({ ok: true, event: row });
  } catch {
    return serverError();
  }
}

import { requireAdminApi } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { badRequest, json, readJson, serverError } from "@/lib/server/http";
import { isUuid } from "@/lib/validation";

// 選択した診断データの一括削除（最大200件）
export async function POST(req: Request) {
  const admin = await requireAdminApi(req);
  if (admin instanceof Response) return admin;
  const body = await readJson(req, 32 * 1024);
  const ids = Array.isArray(body?.ids) ? body.ids : [];
  if (ids.length === 0 || ids.length > 200 || !ids.every(isUuid)) return badRequest();
  try {
    await db.remove("diagnosis_sessions", `id=in.(${ids.join(",")})`);
    return json({ ok: true, deleted: ids.length });
  } catch {
    return serverError();
  }
}

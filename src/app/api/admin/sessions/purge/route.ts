import { requireAdminApi } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { getSettings } from "@/lib/server/data";
import { json, serverError } from "@/lib/server/http";

// 保存期間（基本設定）を過ぎた診断データを削除
export async function POST(req: Request) {
  const admin = await requireAdminApi(req);
  if (admin instanceof Response) return admin;
  try {
    const s = await getSettings();
    const deleted = await db.rpc<number>("purge_old_sessions", { p_days: s.retention_days });
    return json({ ok: true, deleted });
  } catch {
    return serverError();
  }
}

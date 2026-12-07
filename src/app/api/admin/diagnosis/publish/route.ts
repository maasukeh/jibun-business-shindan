import { requireAdminApi } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { badRequest, json, serverError } from "@/lib/server/http";
import { validateConfig } from "@/lib/diagnosis/validateConfig";

// 下書きを公開（新しい診断バージョンになる）。過去の診断結果は当時のバージョンのまま保持される。
export async function POST(req: Request) {
  const admin = await requireAdminApi(req);
  if (admin instanceof Response) return admin;
  try {
    const drafts = await db.select<{ id: number; config: unknown }>("diagnosis_versions", "select=id,config&status=eq.draft");
    if (!drafts[0]) return badRequest("公開する下書きがありません");
    const v = validateConfig(drafts[0].config);
    if (!v.ok) return badRequest("下書きにエラーがあります", v.errors);
    await db.rpc("publish_diagnosis_version", { p_version_id: drafts[0].id });
    return json({ ok: true });
  } catch {
    return serverError();
  }
}

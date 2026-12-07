import { requireAdminApi } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { badRequest, json, readJson, serverError } from "@/lib/server/http";
import { validateConfig } from "@/lib/diagnosis/validateConfig";
import { cleanText } from "@/lib/validation";

// 診断設定の下書き保存。公開中のバージョンは変更せず、常に「下書き」を編集する。
export async function PUT(req: Request) {
  const admin = await requireAdminApi(req);
  if (admin instanceof Response) return admin;
  const body = await readJson(req, 256 * 1024);
  if (!body) return badRequest();
  const v = validateConfig(body.config);
  if (!v.ok) return badRequest("診断設定にエラーがあります", v.errors);
  const note = cleanText(body.note, 300);
  try {
    const drafts = await db.select<{ id: number }>("diagnosis_versions", "select=id&status=eq.draft");
    if (drafts[0]) {
      await db.update("diagnosis_versions", `id=eq.${drafts[0].id}`, {
        config: v.config,
        note: note === "invalid" ? null : note,
        created_by: admin.email,
      });
      return json({ ok: true, id: drafts[0].id });
    }
    const max = await db.select<{ version_no: number }>("diagnosis_versions", "select=version_no&order=version_no.desc&limit=1");
    const [row] = await db.insert<{ id: number }>("diagnosis_versions", {
      version_no: (max[0]?.version_no ?? 0) + 1,
      status: "draft",
      config: v.config,
      note: note === "invalid" ? null : note,
      created_by: admin.email,
    });
    return json({ ok: true, id: row.id });
  } catch {
    return serverError();
  }
}

export async function DELETE(req: Request) {
  const admin = await requireAdminApi(req);
  if (admin instanceof Response) return admin;
  try {
    await db.remove("diagnosis_versions", "status=eq.draft");
    return json({ ok: true });
  } catch {
    return serverError();
  }
}

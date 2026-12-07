import { requireAdminApi } from "@/lib/server/auth";
import { db, enc } from "@/lib/server/db";
import { badRequest, json, readJson, serverError } from "@/lib/server/http";
import { sanitizeMetric } from "@/lib/admin/schemas";

// 管理者が入力する実績（LINE友だち数・予約数・成約数・売上）。クリック数からは推測しない。
export async function PUT(req: Request) {
  const admin = await requireAdminApi(req);
  if (admin instanceof Response) return admin;
  const body = await readJson(req);
  if (!body) return badRequest();
  const r = sanitizeMetric(body);
  if (!r.ok) return badRequest("入力内容を確認してください", r.errors);
  try {
    await db.upsert("manual_metrics", { ...r.data, updated_by: admin.email }, "month");
    return json({ ok: true });
  } catch {
    return serverError();
  }
}

export async function DELETE(req: Request) {
  const admin = await requireAdminApi(req);
  if (admin instanceof Response) return admin;
  const month = new URL(req.url).searchParams.get("month") || "";
  if (!/^\d{4}-\d{2}-01$/.test(month)) return badRequest();
  try {
    await db.remove("manual_metrics", `month=eq.${enc(month)}`);
    return json({ ok: true });
  } catch {
    return serverError();
  }
}

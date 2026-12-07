import { createAuthUser, requireAdminApi } from "@/lib/server/auth";
import { db, enc } from "@/lib/server/db";
import { badRequest, json, readJson, serverError } from "@/lib/server/http";
import { cleanText, isUuid } from "@/lib/validation";

// 管理者の追加（オーナーのみ）
export async function POST(req: Request) {
  const admin = await requireAdminApi(req, { owner: true });
  if (admin instanceof Response) return admin;
  const body = await readJson(req, 4096);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const name = cleanText(body?.display_name, 60);
  const role = body?.role === "owner" ? "owner" : body?.role === "instructor" ? "instructor" : "editor";
  const instructorId = role === "instructor" ? body?.instructor_id : null;
  if (role === "instructor" && !isUuid(instructorId)) return badRequest("インストラクターを選んでください");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return badRequest("メールアドレスを確認してください");
  if (password && (password.length < 12 || password.length > 72))
    return badRequest("初期パスワードは12文字以上にしてください");
  try {
    if (role === "instructor") {
      const ins = await db.select("instructors", `select=id&id=eq.${enc(String(instructorId))}`);
      if (!ins.length) return badRequest("インストラクターが見つかりません");
    }
    const exists = await db.select("admin_users", `select=id&email=eq.${enc(email)}`);
    if (exists.length) return badRequest("このメールアドレスは既に管理者として登録されています");
    let note = "";
    if (password) {
      const r = await createAuthUser(email, password);
      if (!r.ok) note = r.message;
    } else {
      note = "認証ユーザーは作成していません。Supabase の Authentication 画面でユーザーを作成（または招待）してください。";
    }
    await db.insert("admin_users", { email, display_name: name === "invalid" ? null : name, role, instructor_id: instructorId });
    return json({ ok: true, note });
  } catch {
    return serverError();
  }
}

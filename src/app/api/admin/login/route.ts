import { adminRecordFor, passwordGrant, setSessionCookies } from "@/lib/server/auth";
import { db, enc } from "@/lib/server/db";
import { isAuthConfigured } from "@/lib/server/env";
import { badRequest, ipKey, isSameOrigin, json, rateLimit, readJson, sha256, tooMany } from "@/lib/server/http";

export async function POST(req: Request) {
  if (!isAuthConfigured()) return json({ error: "管理者認証が未設定です。環境変数（SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY / APP_SECRET）を設定してください。" }, 503);
  if (!isSameOrigin(req)) return json({ error: "不正なリクエストです" }, 403);
  const body = await readJson(req, 2048);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!email || !password || email.length > 200 || password.length > 200) return badRequest("メールアドレスとパスワードを入力してください");
  // 総当たり対策：IP単位とメールアドレス単位の両方で制限
  if (!(await rateLimit(ipKey(req, "login"), 10, 900)) || !(await rateLimit(`login-email:${sha256(email).slice(0, 32)}`, 10, 900)))
    return tooMany();
  const generic = json({ error: "メールアドレスまたはパスワードが正しくないか、管理者として登録されていません" }, 401);
  const t = await passwordGrant(email, password);
  if (!t) return generic;
  const admin = await adminRecordFor({ id: t.user.id, email: (t.user.email || email).toLowerCase() });
  if (!admin) return generic;
  await setSessionCookies(t);
  await db.update("admin_users", `id=eq.${enc(admin.id)}`, { last_login_at: new Date().toISOString() }).catch(() => {});
  return json({ ok: true, home: admin.role === "instructor" ? "/admin/trials" : "/admin" });
}

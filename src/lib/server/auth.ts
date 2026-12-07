import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db, enc } from "./db";
import { env, isAuthConfigured, serviceAuthHeaders } from "./env";
import { isSameOrigin, json } from "./http";

// 管理者認証：Supabase Auth（メール＋パスワード）でログインし、
// さらに admin_users テーブルに有効な管理者として登録されているかをサーバー側で毎回確認する。
// トークンは httpOnly Cookie に保存し、JavaScript からは読めない。

export interface AdminUser {
  id: string;
  email: string;
  display_name: string | null;
  /** owner/editor＝運営スタッフ、instructor＝自分の体験会・申込者・プロフィールのみ */
  role: "owner" | "editor" | "instructor";
  instructor_id: string | null;
}

export const isStaff = (a: AdminUser) => a.role === "owner" || a.role === "editor";

const AT = "jbs_at";
const RT = "jbs_rt";
const secure = process.env.NODE_ENV === "production";

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: { id: string; email?: string };
}

async function authFetch(path: string, init: RequestInit & { bearer?: string }) {
  const { bearer, ...rest } = init;
  return fetch(`${env.supabaseUrl}/auth/v1/${path}`, {
    ...rest,
    headers: {
      apikey: env.supabaseAnonKey,
      "Content-Type": "application/json",
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
    },
    cache: "no-store",
  });
}

export async function passwordGrant(email: string, password: string): Promise<TokenResponse | null> {
  const res = await authFetch("token?grant_type=password", { method: "POST", body: JSON.stringify({ email, password }) });
  return res.ok ? ((await res.json()) as TokenResponse) : null;
}

async function refreshGrant(refreshToken: string): Promise<TokenResponse | null> {
  const res = await authFetch("token?grant_type=refresh_token", {
    method: "POST",
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  return res.ok ? ((await res.json()) as TokenResponse) : null;
}

async function fetchAuthUser(accessToken: string): Promise<{ id: string; email: string } | null> {
  const res = await authFetch("user", { method: "GET", bearer: accessToken });
  if (!res.ok) return null;
  const u = (await res.json()) as { id?: string; email?: string };
  return u.id && u.email ? { id: u.id, email: u.email.toLowerCase() } : null;
}

/** 認証ユーザーに対応する有効な管理者レコード（初回ログイン時に Auth ユーザーIDを紐づける） */
export async function adminRecordFor(user: { id: string; email: string }): Promise<AdminUser | null> {
  const rows = await db.select<AdminUser & { user_id: string | null; is_active: boolean }>(
    "admin_users",
    `select=id,email,display_name,role,instructor_id,user_id,is_active&email=eq.${enc(user.email)}`,
  );
  const r = rows[0];
  if (!r || !r.is_active) return null;
  if (r.user_id && r.user_id !== user.id) return null;
  if (!r.user_id) await db.update("admin_users", `id=eq.${enc(r.id)}`, { user_id: user.id });
  if (r.role === "instructor" && !r.instructor_id) return null;
  return { id: r.id, email: r.email, display_name: r.display_name, role: r.role, instructor_id: r.instructor_id ?? null };
}

export async function setSessionCookies(t: TokenResponse) {
  const c = await cookies();
  c.set(AT, t.access_token, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: Math.max(60, t.expires_in - 30) });
  c.set(RT, t.refresh_token, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 7 });
}

export async function clearSessionCookies() {
  const c = await cookies();
  c.delete(AT);
  c.delete(RT);
}

/** 現在の管理者（サーバーコンポーネント用。Cookieの更新はしない） */
export const getAdmin = cache(async (): Promise<AdminUser | null> => {
  if (!isAuthConfigured()) return null;
  const c = await cookies();
  const at = c.get(AT)?.value;
  if (!at) return null;
  try {
    const user = await fetchAuthUser(at);
    return user ? await adminRecordFor(user) : null;
  } catch {
    return null;
  }
});

/** 管理画面ページの先頭で呼ぶ。未ログインならログイン画面へ（期限切れならトークン更新へ） */
export async function requireAdminPage(path = "/admin", opts: { allowInstructor?: boolean } = {}): Promise<AdminUser> {
  const admin = await getAdmin();
  if (admin) {
    // インストラクターは体験会の画面と自分のプロフィールだけ
    if (!isStaff(admin) && !opts.allowInstructor) redirect("/admin/trials");
    return admin;
  }
  const c = await cookies();
  if (c.get(RT)?.value) redirect(`/api/admin/refresh?next=${encodeURIComponent(path)}`);
  redirect("/admin/login");
}

export async function requireOwnerPage(path: string): Promise<AdminUser> {
  const admin = await requireAdminPage(path);
  if (admin.role !== "owner") redirect("/admin");
  return admin;
}

/** トークン更新（ルートハンドラー内でのみ使用可能） */
export async function refreshSession(): Promise<AdminUser | null> {
  const c = await cookies();
  const rt = c.get(RT)?.value;
  if (!rt) return null;
  const t = await refreshGrant(rt);
  if (!t) {
    await clearSessionCookies();
    return null;
  }
  await setSessionCookies(t);
  const user = await fetchAuthUser(t.access_token);
  return user ? adminRecordFor(user) : null;
}

/**
 * 管理APIの認可。状態を変更するメソッドは同一オリジンからのみ受け付ける（CSRF対策）。
 * 返り値が Response の場合はそのまま返すこと。
 */
export async function requireAdminApi(
  req: Request,
  opts: { owner?: boolean; allowInstructor?: boolean } = {},
): Promise<AdminUser | Response> {
  if (!isAuthConfigured()) return json({ error: "管理者認証が未設定です（環境変数を確認してください）" }, 503);
  if (req.method !== "GET" && req.method !== "HEAD" && !isSameOrigin(req)) return json({ error: "不正なリクエストです" }, 403);
  let admin = await getAdmin();
  if (!admin) {
    try {
      admin = await refreshSession();
    } catch {
      admin = null;
    }
  }
  if (!admin) return json({ error: "ログインが必要です" }, 401);
  if (opts.owner && admin.role !== "owner") return json({ error: "この操作はオーナー権限の管理者のみ可能です" }, 403);
  if (!isStaff(admin) && !opts.allowInstructor) return json({ error: "この操作の権限がありません" }, 403);
  return admin;
}

/** 管理者の作成（Supabase Auth にユーザーを作成） */
export async function createAuthUser(email: string, password: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const res = await fetch(`${env.supabaseUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers: { ...serviceAuthHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, email_confirm: true }),
    cache: "no-store",
  });
  if (res.ok) return { ok: true };
  const body = (await res.json().catch(() => ({}))) as { msg?: string; message?: string; error_code?: string };
  if (res.status === 422 || body.error_code === "email_exists")
    return { ok: false, message: "このメールアドレスは認証ユーザーとして既に存在します（既存のパスワードでログインできます）" };
  return { ok: false, message: "認証ユーザーを作成できませんでした" };
}

export async function revokeSession() {
  const c = await cookies();
  const at = c.get(AT)?.value;
  if (at) await authFetch("logout", { method: "POST", bearer: at }).catch(() => {});
  await clearSessionCookies();
}

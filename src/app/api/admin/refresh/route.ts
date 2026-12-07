import { NextResponse } from "next/server";
import { clearSessionCookies, refreshSession } from "@/lib/server/auth";

// アクセストークンの期限切れ時に、リフレッシュトークンで更新して元の画面へ戻す
export async function GET(req: Request) {
  const url = new URL(req.url);
  const next = url.searchParams.get("next") || "/admin";
  const safeNext = /^\/admin(\/[A-Za-z0-9\-_/?=&%.]*)?$/.test(next) && !next.startsWith("//") ? next : "/admin";
  const admin = await refreshSession().catch(() => null);
  if (!admin) await clearSessionCookies();
  return NextResponse.redirect(new URL(admin ? safeNext : "/admin/login", url), 303);
}

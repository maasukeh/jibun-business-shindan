import { db, enc } from "@/lib/server/db";
import { isDbConfigured } from "@/lib/server/env";
import { getSettings } from "@/lib/server/data";
import { ipKey, rateLimit } from "@/lib/server/http";
import { CLICK_TARGETS, type ClickTarget, type Course, type Instructor } from "@/lib/types";
import { isUuid } from "@/lib/validation";

// 計測付きリダイレクト：/r/{種類}/{ID}?s={診断セッションID}
// 遷移先URLは必ずDBに管理者が登録した値から取得する（オープンリダイレクトを防ぐ）。
// 未登録・非公開・募集停止で非表示の場合はトップへ戻す。
export async function GET(req: Request, ctx: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await ctx.params;
  const url = new URL(req.url);
  const home = new URL("/", url);
  if (!CLICK_TARGETS.includes(kind as ClickTarget) || !isDbConfigured()) return Response.redirect(home, 302);
  const target = kind as ClickTarget;
  const sessionParam = url.searchParams.get("s");
  const sessionId = isUuid(sessionParam) ? sessionParam : null;

  let dest: string | null = null;
  let targetId: string | null = null;
  try {
    if (target === "line" || target === "booking" || target === "contact") {
      const s = await getSettings();
      dest = target === "line" ? s.line_url : target === "booking" ? s.booking_url : s.contact_url;
    } else if (target === "instructor_list") {
      dest = new URL("/instructors", url).toString();
    } else if (target.startsWith("course_") && isUuid(id)) {
      const rows = await db.select<Course>("courses", `select=*&id=eq.${enc(id)}&is_published=eq.true`);
      const c = rows[0];
      if (c) {
        targetId = c.id;
        dest =
          target === "course_detail" ? c.detail_url
          : target === "course_line" ? c.line_url
          : target === "course_apply" ? c.apply_url
          : c.video_url;
      }
    } else if (target.startsWith("instructor_") && isUuid(id)) {
      const rows = await db.select<Instructor>("instructors", `select=*&id=eq.${enc(id)}&is_published=eq.true`);
      const i = rows[0];
      if (i && (target === "instructor_web" || target === "instructor_sns")) {
        // ホームページ・SNSは募集状況に関係なく案内する
        targetId = i.id;
        dest = target === "instructor_web" ? i.website_url : i.sns_url;
      } else if (i && !(i.recruiting === "closed" && i.hide_links_when_closed)) {
        targetId = i.id;
        dest = target === "instructor_line" ? i.line_url : i.trial_url;
      }
    }
  } catch {
    dest = null;
  }
  if (!dest) return Response.redirect(home, 302);

  // 計測（失敗しても遷移は妨げない。短時間の大量クリックは記録しない）
  try {
    if (await rateLimit(ipKey(req, "click"), 60, 60)) {
      await db.rpc("record_click", { p_session_id: sessionId, p_target_type: target, p_target_id: targetId });
    }
  } catch {
    /* noop */
  }
  return new Response(null, { status: 302, headers: { Location: dest, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}

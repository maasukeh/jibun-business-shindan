import { requireAdminApi } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { serverError } from "@/lib/server/http";
import { appFilterQuery, readAppFilter } from "@/lib/server/trialsAccess";
import { jst, toCsv } from "@/lib/csv";
import { APP_STATUS_LABEL, OUTCOME_LABEL, formatEventTime, type AppStatus, type Outcome } from "@/lib/trials";

// 体験会申込者のCSV出力（個人情報を含むため取り扱いに注意。インストラクターは自分の申込者のみ）
export async function GET(req: Request) {
  const admin = await requireAdminApi(req, { allowInstructor: true });
  if (admin instanceof Response) return admin;
  const q = appFilterQuery(readAppFilter(new URL(req.url).searchParams), admin);
  try {
    const rows = await db.select<any>(
      "trial_applications",
      `select=*,instructors(name),trial_events(title,starts_at,ends_at)${q ? `&${q}` : ""}&order=created_at.desc&limit=10000`,
    );
    const header = [
      "申込日時", "インストラクター", "体験会", "開催日時", "お名前", "メールアドレス", "電話番号", "年代", "地域",
      "LINE ID", "Facebookのお名前", "相談したいこと", "診断結果の共有", "成長ステージ", "参加状況", "結果", "受講する講座",
      "どんな方か", "結果・次の対応", "次回フォロー日", "最終更新者",
    ];
    const body = rows.map((r) => [
      jst(r.created_at), r.instructors?.name, r.trial_events?.title,
      r.trial_events ? formatEventTime(r.trial_events.starts_at, r.trial_events.ends_at) : "",
      r.name, r.email, r.phone, r.age_group, r.area, r.line_id, r.facebook_name, r.message,
      r.consent_share_result ? "同意あり" : "なし",
      r.shared_result ? `STAGE ${r.shared_result.stage} ${r.shared_result.stage_name ?? ""}` : "",
      APP_STATUS_LABEL[r.status as AppStatus], OUTCOME_LABEL[r.outcome as Outcome], r.enrolled_course,
      r.client_profile, r.result_note, r.follow_up_on, r.updated_by,
    ]);
    const stamp = jst(new Date().toISOString()).slice(0, 10).replace(/-/g, "");
    return new Response(toCsv(header, body), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="trial-applications-${stamp}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("[trial-export]", e);
    return serverError();
  }
}

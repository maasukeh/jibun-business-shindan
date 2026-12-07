import { notFound } from "next/navigation";
import { isStaff, requireAdminPage } from "@/lib/server/auth";
import { db, enc } from "@/lib/server/db";
import { loadScoped } from "@/lib/server/trialsAccess";
import { ApplicationEditor } from "@/components/admin/ApplicationEditor";
import { FORMAT_LABEL, formatEventTime, type TrialFormat } from "@/lib/trials";

export default async function ApplicationDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const admin = await requireAdminPage("/admin/trials", { allowInstructor: true });
  const a = await loadScoped<any>("trial_applications", id, admin);
  if (!a) notFound();
  const [ev, ins, history] = await Promise.all([
    db.select<any>("trial_events", `select=*&id=eq.${enc(a.event_id)}`).then((r) => r[0]),
    db.select<{ name: string }>("instructors", `select=name&id=eq.${enc(a.instructor_id)}`).then((r) => r[0]),
    // 同じメールアドレスの過去の申込（同じ方の履歴）
    db.select<any>(
      "trial_applications",
      `select=id,created_at,status,outcome,instructor_id,instructors(name)&email=eq.${enc(a.email)}&id=neq.${enc(id)}${isStaff(admin) ? "" : `&instructor_id=eq.${enc(admin.instructor_id!)}`}&order=created_at.desc`,
    ),
  ]);
  const row = (label: string, v: unknown) => (v ? <tr><th>{label}</th><td className="prose">{String(v)}</td></tr> : null);
  return (
    <div>
      <p><a href="/admin/trials#applications">← 申込者一覧へ</a></p>
      <h1>{a.name} さん</h1>
      <div className="form-grid two">
        <section className="card">
          <h2>お申し込み内容</h2>
          <table className="tbl">
            <tbody>
              {row("申込日時", new Date(a.created_at).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" }))}
              {row("インストラクター", ins?.name)}
              {ev && row("体験会", `${formatEventTime(ev.starts_at, ev.ends_at)}　${ev.title}（${FORMAT_LABEL[ev.format as TrialFormat]}）${ev.venue ? `　${ev.venue}` : ""}`)}
              {row("メールアドレス", a.email)}
              {row("電話番号", a.phone)}
              {row("年代", a.age_group)}
              {row("お住まいの地域", a.area)}
              {row("LINE ID", a.line_id)}
              {row("Facebookのお名前", a.facebook_name)}
              {row("今のお悩み・相談したいこと", a.message)}
              {row("最終更新", a.updated_by ? `${a.updated_by}（${new Date(a.updated_at).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })}）` : null)}
            </tbody>
          </table>
        </section>
        <section className="card">
          <h2>診断結果</h2>
          {a.shared_result ? (
            <>
              <p style={{ margin: 0 }}>
                <strong>STAGE {a.shared_result.stage} {a.shared_result.stage_name}</strong>
              </p>
              <table className="tbl" style={{ marginTop: 8 }}>
                <tbody>
                  {(a.shared_result.scores ?? []).map((s: { name: string; score: number }) => (
                    <tr key={s.name}><th>{s.name}</th><td className="num">{s.score}点</td></tr>
                  ))}
                </tbody>
              </table>
              <p className="muted">ご本人が共有に同意したため表示しています（個別の回答内容は含みません）。</p>
            </>
          ) : (
            <p className="muted">診断結果の共有はありません（診断を受けていない、または共有に同意していません）。</p>
          )}
          {history.length > 0 && (
            <>
              <h3 style={{ marginTop: 16 }}>同じ方の過去のお申し込み</h3>
              <ul>
                {history.map((h: any) => (
                  <li key={h.id}>
                    <a href={`/admin/trials/${h.id}`}>{new Date(h.created_at).toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo" })}</a>（{h.instructors?.name}）
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
      <section className="card">
        <h2>参加状況・どんな方か・結果の記録</h2>
        <ApplicationEditor id={a.id} canDelete={isStaff(admin)} initial={{
          status: a.status, outcome: a.outcome, enrolled_course: a.enrolled_course, follow_up_on: a.follow_up_on,
          client_profile: a.client_profile, result_note: a.result_note,
        }} />
      </section>
    </div>
  );
}

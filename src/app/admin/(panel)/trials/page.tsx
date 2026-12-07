import { isStaff, requireAdminPage } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { appFilterQuery, appFilterSearch, readAppFilter, scopeQuery } from "@/lib/server/trialsAccess";
import { TrialEventsAdmin, type AdminEvent } from "@/components/admin/TrialEventsAdmin";
import { APP_STATUS_LABEL, OUTCOME_LABEL, formatEventTime, type AppStatus, type Outcome } from "@/lib/trials";

interface Summary {
  applications: number;
  attended: number;
  no_show: number;
  cancelled: number;
  enrolled: number;
  by_instructor: { id: string; name: string; applications: number; attended: number; enrolled: number }[];
}

export default async function TrialsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdminPage("/admin/trials", { allowInstructor: true });
  const staff = isStaff(admin);
  const sp = await searchParams;
  const f = readAppFilter(sp);
  const scope = scopeQuery(admin);
  const [instructors, events, counts, apps, summary] = await Promise.all([
    db.select<{ id: string; name: string }>("instructors", `select=id,name${staff ? "" : `&id=eq.${admin.instructor_id}`}&order=sort_order.asc,name.asc`),
    db.select<Omit<AdminEvent, "applied">>("trial_events", `select=*${scope ? `&${scope}` : ""}&order=starts_at.desc&limit=300`),
    db.select<{ event_id: string; status: string }>("trial_applications", `select=event_id,status${scope ? `&${scope}` : ""}&limit=20000`),
    db.select<any>(
      "trial_applications",
      `select=id,created_at,name,email,phone,age_group,area,status,outcome,follow_up_on,consent_share_result,instructors(name),trial_events(title,starts_at,ends_at)${(() => {
        const q = appFilterQuery(f, admin);
        return q ? `&${q}` : "";
      })()}&order=created_at.desc&limit=300`,
    ),
    db.rpc<Summary>("trial_summary", { p_from: "2000-01-01T00:00:00Z", p_to: new Date(Date.now() + 60_000).toISOString(), p_instructor: staff ? null : admin.instructor_id }),
  ]);
  const applied = new Map<string, number>();
  for (const c of counts) if (c.status !== "cancelled") applied.set(c.event_id, (applied.get(c.event_id) ?? 0) + 1);
  const evs: AdminEvent[] = events.map((e) => ({ ...e, applied: applied.get(e.id) ?? 0 }));
  const search = appFilterSearch(f);
  const fmtDate = (v: string) => new Date(v).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

  return (
    <div>
      <h1>体験会・申込者</h1>
      {!staff && <p className="muted">あなたが担当する体験会の日程と申込者だけが表示されます。</p>}
      {staff && instructors.length === 0 && <p className="notice">先に「インストラクター」画面でインストラクターを登録してください。</p>}

      <div className="grid-cards">
        <div className="stat"><div className="label">申込（累計）</div><div className="value">{summary.applications}</div></div>
        <div className="stat"><div className="label">参加済み</div><div className="value">{summary.attended}</div></div>
        <div className="stat"><div className="label">欠席</div><div className="value">{summary.no_show}</div></div>
        <div className="stat"><div className="label">受講決定</div><div className="value">{summary.enrolled}</div></div>
      </div>
      {staff && summary.by_instructor.length > 0 && (
        <details className="box">
          <summary>インストラクター別の集計</summary>
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>インストラクター</th><th className="num">申込</th><th className="num">参加</th><th className="num">受講決定</th></tr></thead>
              <tbody>
                {summary.by_instructor.map((i) => (
                  <tr key={i.id}>
                    <td><a href={`/admin/trials?instructor=${i.id}#applications`}>{i.name}</a></td>
                    <td className="num">{i.applications}</td><td className="num">{i.attended}</td><td className="num">{i.enrolled}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      <section className="card">
        <h2>体験会の日程</h2>
        <TrialEventsAdmin events={evs} instructors={instructors} staff={staff} />
      </section>

      <section className="card" id="applications">
        <h2>申込者一覧</h2>
        <form method="get" className="form-grid two" aria-label="申込者の絞り込み">
          <div className="field">
            <label htmlFor="q">検索（お名前・メール・電話・地域）</label>
            <input id="q" name="q" className="input" defaultValue={f.q} />
          </div>
          {staff && (
            <div className="field">
              <label htmlFor="instructor">インストラクター</label>
              <select id="instructor" name="instructor" defaultValue={f.instructor ?? ""}>
                <option value="">すべて</option>
                {instructors.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
            </div>
          )}
          <div className="field">
            <label htmlFor="status">参加状況</label>
            <select id="status" name="status" defaultValue={f.status ?? ""}>
              <option value="">すべて</option>
              {Object.entries(APP_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="outcome">結果</label>
            <select id="outcome" name="outcome" defaultValue={f.outcome ?? ""}>
              <option value="">すべて</option>
              {Object.entries(OUTCOME_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="field">
            <span className="label">申込日</span>
            <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input aria-label="開始日" name="from" type="date" className="input" defaultValue={f.from} />〜
              <input aria-label="終了日" name="to" type="date" className="input" defaultValue={f.to} />
            </span>
          </div>
          {f.event && <input type="hidden" name="event" value={f.event} />}
          <div className="toolbar" style={{ gridColumn: "1 / -1" }}>
            <button className="btn btn-primary">絞り込む</button>
            <a className="btn btn-secondary" href="/admin/trials#applications">条件をクリア</a>
            <a className="btn btn-secondary" href={`/api/admin/trial-applications/export${search ? `?${search}` : ""}`}>この条件でCSV出力</a>
          </div>
        </form>
        {f.event && <p className="muted">特定の日程の申込者を表示しています。</p>}
        <p>{apps.length}件{apps.length === 300 ? "（最新300件まで表示。CSVはすべて出力されます）" : ""}</p>
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>申込日</th><th>体験会</th>{staff && <th>講師</th>}<th>お名前</th><th>連絡先</th><th>年代・地域</th>
                <th>参加状況</th><th>結果</th><th>次回フォロー</th><th />
              </tr>
            </thead>
            <tbody>
              {apps.map((a: any) => (
                <tr key={a.id}>
                  <td>{fmtDate(a.created_at)}</td>
                  <td>{a.trial_events ? formatEventTime(a.trial_events.starts_at, a.trial_events.ends_at) : ""}</td>
                  {staff && <td>{a.instructors?.name}</td>}
                  <td><a href={`/admin/trials/${a.id}`}>{a.name}</a>{a.consent_share_result && <span className="tag tag-green" style={{ marginLeft: 6 }}>診断共有</span>}</td>
                  <td>{a.email}<br />{a.phone}</td>
                  <td>{[a.age_group, a.area].filter(Boolean).join("・")}</td>
                  <td>{APP_STATUS_LABEL[a.status as AppStatus]}</td>
                  <td>{OUTCOME_LABEL[a.outcome as Outcome]}</td>
                  <td className={a.follow_up_on && a.follow_up_on <= today ? "status-off" : ""}>{a.follow_up_on ?? ""}</td>
                  <td><a href={`/admin/trials/${a.id}`}>詳細・結果入力</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {apps.length === 0 && <p className="muted">該当する申込はありません。</p>}
        <p className="muted">申込者の情報は個人情報です。体験会の連絡・運営とその後のご案内以外には使わず、CSVの保存先にもご注意ください。</p>
      </section>
    </div>
  );
}

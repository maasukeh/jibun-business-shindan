// お試し版（データベースなし）：診断 → インストラクター → 体験会申込 → 管理画面での一元管理・結果入力までを
// この端末のブラウザ内だけで体験できるようにしたもの。本番ではデータはサーバー（Supabase）に保存される。
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { DiagnosisApp } from "../../src/components/DiagnosisApp";
import { InstructorList } from "../../src/components/InstructorList";
import { TrialApplyForm } from "../../src/components/TrialApplyForm";
import { TrialEventsAdmin, type AdminEvent } from "../../src/components/admin/TrialEventsAdmin";
import { ApplicationEditor } from "../../src/components/admin/ApplicationEditor";
import { Sprout } from "../../src/components/Sprout";
import { DEFAULT_CONFIG } from "../../src/lib/diagnosis/defaultConfig";
import { diagnose } from "../../src/lib/diagnosis/engine";
import type { PublicCourse } from "../../src/lib/types";
import { TIER_LABEL } from "../../src/lib/types";
import type { PublicInstructor } from "../../src/lib/server/data";
import {
  APP_STATUS_LABEL, FORMAT_LABEL, OUTCOME_LABEL, formatEventTime, sanitizeApplication, sanitizeApplicationUpdate, sanitizeTrialEvent,
  type AppStatus, type Outcome,
} from "../../src/lib/trials";

window.confirm = () => true;
window.alert = (m?: unknown) => console.log(String(m));

// ───── この端末内の「お試し用データベース」
interface DemoApp {
  id: string; event_id: string; instructor_id: string; created_at: string; name: string; email: string; phone: string;
  age_group: string | null; area: string | null; line_id: string | null; facebook_name: string | null; message: string | null;
  shared_result: { stage: number; stage_name: string; scores: { name: string; score: number }[] } | null;
  status: AppStatus; outcome: Outcome; enrolled_course: string | null; client_profile: string | null; result_note: string | null; follow_up_on: string | null;
}
interface Store { events: Omit<AdminEvent, "applied">[]; apps: DemoApp[] }
const KEY = "jbs-demo-trials";
const INS = [
  { id: "11111111-1111-4111-8111-111111111111", name: "サンプル講師A", tier: "new" as const, fee_total: 66000, bio: "ここにインストラクターの自己紹介が入ります。（表示確認用のサンプルです）", specialties: "（得意分野）", area: "（活動地域）", online: true },
  { id: "22222222-2222-4222-8222-222222222222", name: "サンプル講師B", tier: "senior" as const, fee_total: 88000, bio: "ここにインストラクターの自己紹介が入ります。（表示確認用のサンプルです）", specialties: "（得意分野）", area: "（活動地域）", online: false },
];
const uid = () => crypto.randomUUID();
const at = (days: number, h: number) => {
  const d = new Date(Date.now() + days * 86400e3);
  const jst = new Date(d.getTime() + 9 * 3600e3);
  return new Date(Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate(), 0, Math.round((h - 9) * 60))).toISOString();
};
function seed(): Store {
  const e = (ins: string, days: number, h: number, format: "online" | "offline", cap: number, venue: string) => ({
    id: uid(), instructor_id: ins, title: "体験会", starts_at: at(days, h), ends_at: at(days, h + 1.5), format, venue,
    capacity: cap, fee_text: null, note: null, status: "open" as const, is_published: true,
  });
  return { events: [e(INS[0].id, 6, 10, "online", 5, "Zoom（URLはお申し込み後にご連絡）"), e(INS[0].id, 13, 20, "online", 5, "Zoom"), e(INS[1].id, 9, 14, "offline", 3, "都内（詳細は個別にご連絡）")], apps: [] };
}
function load(): Store {
  try { const s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s?.events) return s; } catch { /* noop */ }
  const s = seed(); save(s); return s;
}
function save(s: Store) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* noop */ } }
const res = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

window.fetch = (async (input: RequestInfo, init?: RequestInit) => {
  const path = String(input);
  const method = init?.method ?? "GET";
  const body = init?.body ? JSON.parse(String(init.body)) : {};
  const s = load();
  if (path === "/api/trials/apply") {
    const v = sanitizeApplication(body);
    if (!v.ok) return res({ errors: v.errors }, 400);
    const ev = s.events.find((e) => e.id === body.eventId);
    if (!ev || ev.status !== "open") return res({ error: "この日程は現在お申し込みを受け付けていません。" }, 409);
    const used = s.apps.filter((a) => a.event_id === ev.id && a.status !== "cancelled").length;
    if (used >= ev.capacity) return res({ error: "申し訳ありません。この日程は満席になりました。" }, 409);
    let shared: DemoApp["shared_result"] = null;
    if (v.data.share_result) {
      try {
        const d = JSON.parse(localStorage.getItem("jbs-diagnosis") || "null");
        const r = diagnose(DEFAULT_CONFIG, d.answers);
        shared = { stage: r.stage, stage_name: DEFAULT_CONFIG.stages.find((x) => x.stage === r.stage)!.name, scores: r.abilities.map((a) => ({ name: a.name, score: a.score })) };
      } catch { /* noop */ }
    }
    s.apps.unshift({ id: uid(), event_id: ev.id, instructor_id: ev.instructor_id, created_at: new Date().toISOString(), ...v.data, shared_result: shared,
      status: "applied", outcome: "undecided", enrolled_course: null, client_profile: null, result_note: null, follow_up_on: null } as DemoApp);
    save(s);
    return res({ ok: true });
  }
  if (path === "/api/admin/trial-events" && method === "POST") {
    const v = sanitizeTrialEvent(body);
    if (!v.ok) return res({ errors: v.errors }, 400);
    if (!body.instructor_id) return res({ errors: ["インストラクターを選んでください"] }, 400);
    s.events.push({ ...(v.data as any), id: uid(), instructor_id: body.instructor_id });
    save(s); return res({ ok: true });
  }
  const m = path.match(/^\/api\/admin\/(trial-events|trial-applications)\/([\w-]+)$/);
  if (m && m[1] === "trial-events") {
    const i = s.events.findIndex((e) => e.id === m[2]);
    if (method === "DELETE") {
      if (s.apps.some((a) => a.event_id === m[2])) return res({ error: "申込がある日程は削除できません。開催しない場合は状態を「中止」にしてください。" }, 409);
      s.events.splice(i, 1); save(s); return res({ ok: true });
    }
    const v = sanitizeTrialEvent(body);
    if (!v.ok) return res({ errors: v.errors }, 400);
    s.events[i] = { ...s.events[i], ...(v.data as any) }; save(s); return res({ ok: true });
  }
  if (m && m[1] === "trial-applications") {
    const i = s.apps.findIndex((a) => a.id === m[2]);
    if (method === "DELETE") { s.apps.splice(i, 1); save(s); return res({ ok: true }); }
    const v = sanitizeApplicationUpdate(body);
    if (!v.ok) return res({ errors: v.errors }, 400);
    s.apps[i] = { ...s.apps[i], ...(v.data as any) }; save(s); return res({ ok: true });
  }
  return res({ ok: true });
}) as typeof fetch;

// ───── 診断で表示する講座
const c = (id: number, name: string, description: string | null, rec: number[], rel: number[] = [], extra: Partial<PublicCourse> = {}): PublicCourse => ({
  id: `00000000-0000-4000-8000-00000000000${id}`, name, description, point_a: null, point_b: null, fee_text: null, owner_name: "平野雅之",
  recommend_stages: rec, related_stages: rel, video_embed: null, has_video_link: false, has_detail: true, has_line: false, has_apply: false, links_to_instructors: false, ...extra,
});
const courses: PublicCourse[] = [
  c(1, "やさしい自分ビジネスの教習所 初級編", "自分の好きなこと・経験・強みを仕事にするための第一歩を学ぶ講座です。2027年からは初級編インストラクターが担当します。インストラクターのプロフィールを比べて、ご自身で選ぶことができます。", [1], [], { owner_name: "初級編インストラクター", links_to_instructors: true, has_detail: false }),
  c(2, "あなたの経験を10万円の商品に変える実践講座", "受講生ご自身が、販売価格10万円の商品を完成させる講座です（10万円商品作成講座）。※「10万円」は完成させる商品の販売価格であり、講座の受講料ではありません。", [2]),
  c(3, "ビジネスマインド中級編", "毎月15万円の安定売上を目指し、安定した売上を作るための行動を実践する講座です。", [3]),
  c(4, "商人の学校", null, [3], [4]),
  c(5, "30万円商品作成講座", "受講生ご自身が、販売価格30万円の商品と販売導線を完成させる講座です。※「30万円」は完成させる商品の販売価格であり、講座の受講料ではありません。", [4]),
  c(6, "インストラクター養成", null, [], [4]),
  c(7, "年収1,000万円を目指す経営者育成プロジェクト", "年収1,000万円を目指せる事業基盤づくりに取り組む、5名限定の経営者育成プロジェクトです。収入の達成を保証するものではありません。個別相談で現在の事業や適性を確認したうえでご案内します。", [5]),
];

function publicInstructors(s: Store): PublicInstructor[] {
  return INS.map((i) => ({
    ...i, photo_url: null, schedule: null, recruiting: "open", show_line: false, show_trial: false,
    events: s.events
      .filter((e) => e.instructor_id === i.id && e.is_published && e.status === "open" && new Date(e.starts_at).getTime() > Date.now())
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
      .map((e) => ({ ...e, seats_left: e.capacity - s.apps.filter((a) => a.event_id === e.id && a.status !== "cancelled").length })),
  }));
}

type View = { v: "app" } | { v: "instructors" } | { v: "profile"; id: string } | { v: "apply"; id: string } | { v: "admin" } | { v: "app-detail"; id: string };

function Demo() {
  const [view, setView] = useState<View>({ v: "app" });
  const [store, setStore] = useState<Store>(load);
  const [toast, setToast] = useState<string | null>(null);
  const go = (v: View) => {
    if (v.v === "apply") {
      // お試し版はサーバーが無いため、診断済みなら共有の選択肢を出せるよう仮の識別子を付ける
      try {
        const d = JSON.parse(localStorage.getItem("jbs-diagnosis") || "null");
        if (d?.view === "result" && !d.sessionId) localStorage.setItem("jbs-diagnosis", JSON.stringify({ ...d, sessionId: "demo", token: "demo" }));
      } catch { /* noop */ }
    }
    setView(v); setStore(load()); window.scrollTo({ top: 0 });
  };
  useEffect(() => {
    const onRefresh = () => setStore(load());
    window.addEventListener("demo-refresh", onRefresh);
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest("a");
      const href = a?.getAttribute("href") || "";
      if (!a || !href.startsWith("/")) return;
      e.preventDefault();
      let m: RegExpMatchArray | null;
      if (href.startsWith("/r/instructor_list") || href === "/instructors") return go({ v: "instructors" });
      if ((m = href.match(/^\/instructors\/([\w-]+)/))) return go({ v: "profile", id: m[1] });
      if ((m = href.match(/^\/trial\/([\w-]+)/))) return go({ v: "apply", id: m[1] });
      if ((m = href.match(/^\/admin\/trials\/([\w-]+)/))) return go({ v: "app-detail", id: m[1] });
      if (href.startsWith("/admin")) return go({ v: "admin" });
      if (href === "/") return go({ v: "app" });
      setToast("お試し版のため、このボタンのリンク先はまだありません。本番では管理画面で登録したページへ移動し、クリック数が集計されます。");
      setTimeout(() => setToast(null), 6000);
    };
    document.addEventListener("click", onClick);
    return () => { document.removeEventListener("click", onClick); window.removeEventListener("demo-refresh", onRefresh); };
  }, []);

  const ins = publicInstructors(store);
  const insName = (id: string) => INS.find((i) => i.id === id)?.name ?? "";
  const isAdmin = view.v === "admin" || view.v === "app-detail";

  return (
    <div className={`page${isAdmin ? " admin" : ""}`}>
      <div style={{ background: "#fff8e8", borderBottom: "1px solid #ecd9a8", padding: "10px 16px", fontSize: 16, textAlign: "center" }}>
        お試し版です。入力した内容はこの端末にだけ保存され、どこにも送信されません。{" "}
        {isAdmin ? (
          <button type="button" className="btn btn-secondary btn-inline" onClick={() => go({ v: "app" })}>利用者の画面に戻る</button>
        ) : (
          <button type="button" className="btn btn-secondary btn-inline" onClick={() => go({ v: "admin" })}>管理画面（体験会）を見る</button>
        )}
      </div>
      {!isAdmin && (
        <header className="site-header">
          <a href="/"><Sprout size={28} /><span>自分ビジネス成長ステージ診断</span></a>
        </header>
      )}
      <main className={isAdmin ? "admin-main" : "container"}>
        {view.v === "app" && (
          <DiagnosisApp versionId={1} offline config={DEFAULT_CONFIG} courses={courses} settings={{
            app_title: "自分ビジネス成長ステージ診断", catch_copy: "今のあなたに必要な、次の一歩を見つけよう。",
            sub_copy: "15の質問から、自分ビジネスの現在地と、これから伸ばしていく力がわかります。",
            operator_name: null, operator_title: null, operator_profile: null, operator_photo_url: null,
            has_line: true, has_booking: true, has_contact: false,
          }} />
        )}
        {view.v === "instructors" && (
          <div>
            <h1>初級編インストラクター</h1>
            <p>プロフィールを比べて、あなたに合うインストラクターを選び、体験会にお申し込みください。</p>
            <div className="card card-soft">受講料は<strong>半年間の受講料総額</strong>です（月額ではありません）。新米インストラクター：66,000円／先輩インストラクター：88,000円</div>
            <p className="notice">2名とも表示確認用のサンプルです（実在の講師ではありません）。本番では管理画面で登録したインストラクターが表示されます。</p>
            <InstructorList randomOrder={false} instructors={ins} />
            <p style={{ marginTop: 24 }}><a href="/">← 診断に戻る</a></p>
          </div>
        )}
        {view.v === "profile" && (() => {
          const i = ins.find((x) => x.id === view.id)!;
          return (
            <div>
              <p><a href="/instructors">← インストラクター一覧へ</a></p>
              <article className="card">
                <div className="instructor-head">
                  <div className="avatar" aria-hidden="true" style={{ width: 112, height: 112 }}><Sprout size={56} /></div>
                  <div>
                    <h1 style={{ fontSize: "1.5rem", margin: 0 }}>{i.name}</h1>
                    <span className={`tag ${i.tier === "senior" ? "tag-green" : "tag-pink"}`}>{TIER_LABEL[i.tier]}</span> <span className="tag">募集中</span>
                  </div>
                </div>
                <dl className="dl">
                  <dt>受講料</dt><dd>半年間の受講料総額 <strong>{i.fee_total!.toLocaleString("ja-JP")}円</strong></dd>
                  <dt>得意分野</dt><dd>{i.specialties}</dd><dt>活動地域</dt><dd>{i.area}</dd>
                  <dt>オンライン</dt><dd>{i.online ? "対応" : "非対応"}</dd>
                </dl>
                <p className="prose">{i.bio}</p>
              </article>
              <section className="section" id="schedule">
                <h2 className="section-title">体験会の日程</h2>
                {i.events.length === 0 && <p className="card">体験会の日程は準備中です。</p>}
                <div className="stack">
                  {i.events.map((e) => (
                    <div key={e.id} className="card" style={{ marginBottom: 0 }}>
                      <p style={{ margin: 0, fontWeight: 700 }}>{formatEventTime(e.starts_at, e.ends_at)}</p>
                      <p style={{ margin: "2px 0" }}>{e.title}／{FORMAT_LABEL[e.format]}{e.venue ? `／${e.venue}` : ""}</p>
                      <div style={{ marginTop: 10 }}>
                        {e.seats_left > 0 ? <a className="btn btn-pink" href={`/trial/${e.id}`}>この日程で申し込む（残り{e.seats_left}席）</a> : <p className="tag tag-gray">満席</p>}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          );
        })()}
        {view.v === "apply" && (() => {
          const e = store.events.find((x) => x.id === view.id)!;
          return (
            <div>
              <h1 style={{ fontSize: "1.4rem" }}>体験会のお申し込み</h1>
              <div className="card card-soft">
                <p style={{ margin: 0 }}>インストラクター：<strong>{insName(e.instructor_id)}</strong></p>
                <p style={{ margin: 0 }}>日時：{formatEventTime(e.starts_at, e.ends_at)}</p>
                <p style={{ margin: 0 }}>{e.title}／{FORMAT_LABEL[e.format]}{e.venue ? `／${e.venue}` : ""}</p>
              </div>
              <TrialApplyForm eventId={e.id} instructorName={insName(e.instructor_id)} />
              <p className="muted small">お試し版では、送信した申込が「管理画面（体験会）を見る」に表示されます。</p>
            </div>
          );
        })()}
        {view.v === "admin" && (
          <div>
            <h1>体験会・申込者（管理画面のお試し）</h1>
            <p className="muted">本番では、平野さん（運営）は全インストラクター分を、各インストラクターは自分の分だけを、専用ログインで見て入力します。</p>
            <section className="card">
              <h2>体験会の日程</h2>
              <TrialEventsAdmin staff instructors={INS} events={store.events.map((e) => ({ ...e, applied: store.apps.filter((a) => a.event_id === e.id && a.status !== "cancelled").length }))} />
            </section>
            <section className="card" id="applications">
              <h2>申込者一覧</h2>
              {store.apps.length === 0 ? <p className="muted">まだ申込はありません。利用者の画面から体験会に申し込むと、ここに表示されます。</p> : (
                <div className="table-wrap">
                  <table className="tbl">
                    <thead><tr><th>申込日</th><th>体験会</th><th>講師</th><th>お名前</th><th>連絡先</th><th>参加状況</th><th>結果</th><th /></tr></thead>
                    <tbody>
                      {store.apps.map((a) => {
                        const e = store.events.find((x) => x.id === a.event_id);
                        return (
                          <tr key={a.id}>
                            <td>{new Date(a.created_at).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                            <td>{e ? formatEventTime(e.starts_at, e.ends_at) : ""}</td>
                            <td>{insName(a.instructor_id)}</td>
                            <td><a href={`/admin/trials/${a.id}`}>{a.name}</a>{a.shared_result && <span className="tag tag-green" style={{ marginLeft: 6 }}>診断共有</span>}</td>
                            <td>{a.email}<br />{a.phone}</td>
                            <td>{APP_STATUS_LABEL[a.status]}</td>
                            <td>{OUTCOME_LABEL[a.outcome]}</td>
                            <td><a href={`/admin/trials/${a.id}`}>詳細・結果入力</a></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="muted">本番では、検索・講師別／状況別の絞り込み・CSV出力ができます。</p>
            </section>
          </div>
        )}
        {view.v === "app-detail" && (() => {
          const a = store.apps.find((x) => x.id === view.id);
          if (!a) return <p><a href="/admin">← 申込者一覧へ</a></p>;
          const e = store.events.find((x) => x.id === a.event_id);
          const row = (l: string, v: unknown) => (v ? <tr><th>{l}</th><td className="prose">{String(v)}</td></tr> : null);
          return (
            <div>
              <p><a href="/admin">← 申込者一覧へ</a></p>
              <h1>{a.name} さん</h1>
              <div className="form-grid two">
                <section className="card">
                  <h2>お申し込み内容</h2>
                  <table className="tbl"><tbody>
                    {row("インストラクター", insName(a.instructor_id))}
                    {e && row("体験会", `${formatEventTime(e.starts_at, e.ends_at)}　${e.title}（${FORMAT_LABEL[e.format]}）`)}
                    {row("メールアドレス", a.email)}{row("電話番号", a.phone)}{row("年代", a.age_group)}{row("お住まいの地域", a.area)}
                    {row("LINE ID", a.line_id)}{row("Facebookのお名前", a.facebook_name)}{row("今のお悩み・相談したいこと", a.message)}
                  </tbody></table>
                </section>
                <section className="card">
                  <h2>診断結果</h2>
                  {a.shared_result ? (
                    <>
                      <p style={{ margin: 0 }}><strong>STAGE {a.shared_result.stage} {a.shared_result.stage_name}</strong></p>
                      <table className="tbl" style={{ marginTop: 8 }}><tbody>
                        {a.shared_result.scores.map((s) => <tr key={s.name}><th>{s.name}</th><td className="num">{s.score}点</td></tr>)}
                      </tbody></table>
                      <p className="muted">ご本人が共有に同意したため表示しています。</p>
                    </>
                  ) : <p className="muted">診断結果の共有はありません。</p>}
                </section>
              </div>
              <section className="card">
                <h2>参加状況・どんな方か・結果の記録</h2>
                <ApplicationEditor key={a.id} id={a.id} canDelete={false} initial={{ status: a.status, outcome: a.outcome, enrolled_course: a.enrolled_course, follow_up_on: a.follow_up_on, client_profile: a.client_profile, result_note: a.result_note }} />
              </section>
            </div>
          );
        })()}
      </main>
      {toast && (
        <div role="status" style={{ position: "fixed", left: 12, right: 12, bottom: 16, maxWidth: 600, margin: "0 auto", background: "#34332f", color: "#fff", borderRadius: 14, padding: "14px 18px", fontSize: 16, zIndex: 50 }}>{toast}</div>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Demo />);

import { requireAdminPage } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { integrationStatus, isDbConfigured } from "@/lib/server/env";
import { getActiveVersion } from "@/lib/server/data";
import { HBarList, TrendChart } from "@/components/admin/Charts";
import { CLICK_LABEL, CLICK_TARGETS, TIER_LABEL } from "@/lib/types";

interface Dashboard {
  starts: number;
  completes: number;
  completion_rate: number;
  stages: { stage: number; count: number }[];
  ability_avg: Record<string, number>;
  clicks: Record<string, number>;
  sources: { source: string; starts: number; completes: number }[];
  reached: { question: number; count: number }[];
  daily: { day: string; starts: number; completes: number }[];
  monthly: { month: string; starts: number; completes: number }[];
  instructors: { id: string; name: string; tier: "new" | "senior"; line: number; trial: number }[];
  courses: { id: string; name: string; detail: number; line: number; apply: number; video: number }[];
}

interface Metric {
  month: string;
  line_friends: number | null;
  trial_bookings: number | null;
  consultations: number | null;
  contracts: number | null;
  revenue: number | null;
  note: string | null;
}

const RANGES: Record<string, string> = { "7": "過去7日", "30": "過去30日", "90": "過去90日", "365": "過去1年" };

function jstDate(d: Date) {
  return new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdminPage("/admin");
  const sp = await searchParams;
  const status = integrationStatus();
  if (!isDbConfigured()) {
    return (
      <div>
        <h1>ダッシュボード</h1>
        <p className="errors">データベースが未接続です。環境変数 SUPABASE_URL と SUPABASE_SERVICE_ROLE_KEY を設定してください。</p>
      </div>
    );
  }

  const DATE = /^\d{4}-\d{2}-\d{2}$/;
  let from: string;
  let to: string;
  let label: string;
  if (sp.from && sp.to && DATE.test(sp.from) && DATE.test(sp.to)) {
    from = sp.from;
    to = sp.to;
    label = `${from} 〜 ${to}`;
  } else {
    const days = Number(RANGES[sp.range ?? ""] ? sp.range : "30");
    const now = new Date();
    to = jstDate(now);
    from = jstDate(new Date(now.getTime() - (days - 1) * 86400e3));
    label = RANGES[String(days)];
  }
  const pTo = new Date(`${to}T00:00:00+09:00`);
  pTo.setUTCDate(pTo.getUTCDate() + 1);

  const [d, metrics, version, trials] = await Promise.all([
    db.rpc<Dashboard>("admin_dashboard", { p_from: `${from}T00:00:00+09:00`, p_to: pTo.toISOString() }),
    db.select<Metric>("manual_metrics", `select=*&month=gte.${from.slice(0, 7)}-01&month=lte.${to}&order=month.asc`),
    getActiveVersion(),
    db.rpc<{ applications: number; attended: number; enrolled: number; no_show: number }>("trial_summary", {
      p_from: `${from}T00:00:00+09:00`,
      p_to: pTo.toISOString(),
      p_instructor: null,
    }),
  ]);
  const abilityNames = Object.fromEntries(version.config.abilities.map((a) => [a.key, a.name]));
  const stageNames = Object.fromEntries(version.config.stages.map((s) => [s.stage, s.name]));
  const pct = (n: number, t: number) => (t ? `${Math.round((n / t) * 1000) / 10}%` : "0%");
  const clicks = (k: string) => d.clicks[k] ?? 0;
  const totalQuestions = version.config.questions.filter((q) => q.published).length;

  return (
    <div>
      <h1>ダッシュボード</h1>
      <form className="toolbar" method="get" aria-label="集計期間">
        {Object.entries(RANGES).map(([k, v]) => (
          <a key={k} className={`btn ${sp.range === k || (!sp.range && !sp.from && k === "30") ? "btn-primary" : "btn-secondary"}`} href={`/admin?range=${k}`}>
            {v}
          </a>
        ))}
        <label className="sr-only" htmlFor="from">開始日</label>
        <input id="from" name="from" type="date" className="input" style={{ width: "auto" }} defaultValue={from} />
        <span>〜</span>
        <label className="sr-only" htmlFor="to">終了日</label>
        <input id="to" name="to" type="date" className="input" style={{ width: "auto" }} defaultValue={to} />
        <button className="btn btn-secondary">期間を指定</button>
      </form>
      <p className="muted">
        集計期間：{label}（日本時間）／公開中の診断バージョン：v{version.version_no}
      </p>

      <div className="grid-cards">
        <div className="stat">
          <div className="label">診断開始人数</div>
          <div className="value">{d.starts}</div>
          <div className="sub">匿名セッション数</div>
        </div>
        <div className="stat">
          <div className="label">診断完了人数</div>
          <div className="value">{d.completes}</div>
        </div>
        <div className="stat">
          <div className="label">診断完了率</div>
          <div className="value">{d.completion_rate}%</div>
        </div>
        <div className="stat">
          <div className="label">LINEリンクのクリック</div>
          <div className="value">{clicks("line")}</div>
          <div className="sub">登録人数ではありません</div>
        </div>
        <div className="stat">
          <div className="label">講座紹介リンクのクリック</div>
          <div className="value">{clicks("course_detail") + clicks("course_line") + clicks("course_apply") + clicks("course_video")}</div>
        </div>
        <div className="stat">
          <div className="label">体験会／相談予約リンクのクリック</div>
          <div className="value">{clicks("booking") + clicks("instructor_trial")}</div>
          <div className="sub">予約人数ではありません</div>
        </div>
      </div>

      <div className="form-grid two">
        <section className="card">
          <h2>各ステージの人数と割合</h2>
          <HBarList
            items={version.config.stages.map((s) => {
              const c = d.stages.find((x) => x.stage === s.stage)?.count ?? 0;
              return { label: `STAGE ${s.stage} ${stageNames[s.stage]}`, value: c, note: pct(c, d.completes) };
            })}
            unit="人"
          />
        </section>
        <section className="card">
          <h2>各能力の平均点</h2>
          <HBarList
            items={Object.keys(abilityNames).map((k) => ({ label: abilityNames[k], value: Number(d.ability_avg[k] ?? 0) }))}
            max={100}
            unit="点"
          />
        </section>
      </div>

      <section className="card">
        <h2>日別の推移</h2>
        <TrendChart data={d.daily.map((x) => ({ label: x.day.slice(5).replace("-", "/"), a: x.starts, b: x.completes }))} />
        <h3 style={{ marginTop: 20 }}>月別</h3>
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>月</th>
                <th className="num">開始</th>
                <th className="num">完了</th>
                <th className="num">完了率</th>
              </tr>
            </thead>
            <tbody>
              {d.monthly.map((m) => (
                <tr key={m.month}>
                  <td>{m.month}</td>
                  <td className="num">{m.starts}</td>
                  <td className="num">{m.completes}</td>
                  <td className="num">{pct(m.completes, m.starts)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="form-grid two">
        <section className="card">
          <h2>流入元別</h2>
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>流入元</th>
                  <th className="num">開始</th>
                  <th className="num">完了</th>
                  <th className="num">完了率</th>
                </tr>
              </thead>
              <tbody>
                {d.sources.map((s) => (
                  <tr key={s.source}>
                    <td>{s.source}</td>
                    <td className="num">{s.starts}</td>
                    <td className="num">{s.completes}</td>
                    <td className="num">{pct(s.completes, s.starts)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">広告やSNSのリンクに utm_source などを付けると、流入元ごとに集計できます。</p>
        </section>
        <section className="card">
          <h2>離脱した質問（未完了のみ）</h2>
          <HBarList
            items={d.reached.map((r) => ({
              label: r.question === 0 ? "1問も回答せず離脱" : `Q${r.question}まで回答して離脱`,
              value: r.count,
            }))}
            unit="人"
          />
          {d.reached.length === 0 && <p className="muted">離脱はありません。</p>}
          <p className="muted">全{totalQuestions}問</p>
        </section>
      </div>

      <section className="card">
        <h2>リンククリック数（種類別）</h2>
        <div className="table-wrap">
          <table className="tbl">
            <tbody>
              {CLICK_TARGETS.map((k) => (
                <tr key={k}>
                  <th>{CLICK_LABEL[k]}</th>
                  <td className="num">{clicks(k)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="form-grid two">
        <section className="card">
          <h2>インストラクター別の紹介クリック数</h2>
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>インストラクター</th>
                  <th className="num">LINE</th>
                  <th className="num">体験会</th>
                </tr>
              </thead>
              <tbody>
                {d.instructors.map((i) => (
                  <tr key={i.id}>
                    <td>
                      {i.name} <span className="muted">（{TIER_LABEL[i.tier]}）</span>
                    </td>
                    <td className="num">{i.line}</td>
                    <td className="num">{i.trial}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {d.instructors.length === 0 && <p className="muted">インストラクターが未登録です。</p>}
        </section>
        <section className="card">
          <h2>講座別のクリック数</h2>
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>講座</th>
                  <th className="num">詳細</th>
                  <th className="num">LINE</th>
                  <th className="num">申込み</th>
                  <th className="num">動画</th>
                </tr>
              </thead>
              <tbody>
                {d.courses.map((c) => (
                  <tr key={c.id}>
                    <td>{c.name}</td>
                    <td className="num">{c.detail}</td>
                    <td className="num">{c.line}</td>
                    <td className="num">{c.apply}</td>
                    <td className="num">{c.video}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section className="card">
        <h2>体験会（このアプリで受け付けた申込の実数）</h2>
        <div className="grid-cards" style={{ marginBottom: 0 }}>
          <div className="stat"><div className="label">申込</div><div className="value">{trials.applications}</div></div>
          <div className="stat"><div className="label">参加済み</div><div className="value">{trials.attended}</div></div>
          <div className="stat"><div className="label">欠席</div><div className="value">{trials.no_show}</div></div>
          <div className="stat"><div className="label">受講決定</div><div className="value">{trials.enrolled}</div></div>
        </div>
        <p className="muted">参加・結果はインストラクター／管理者が「体験会・申込者」で入力した内容です。<a href="/admin/trials">詳しく見る</a></p>
      </section>

      <section className="card">
        <h2>実績（管理者入力）</h2>
        <p className="muted">
          LINE友だち登録数・予約数・成約数・売上は、クリック数からは推測せず、「実績入力」で入力した値だけを表示します。
        </p>
        {metrics.length === 0 ? (
          <p>この期間の実績は入力されていません。</p>
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>月</th>
                  <th className="num">LINE友だち登録</th>
                  <th className="num">体験会予約</th>
                  <th className="num">個別相談</th>
                  <th className="num">成約</th>
                  <th className="num">売上</th>
                </tr>
              </thead>
              <tbody>
                {metrics.map((m) => (
                  <tr key={m.month}>
                    <td>{m.month.slice(0, 7)}</td>
                    <td className="num">{m.line_friends ?? "—"}</td>
                    <td className="num">{m.trial_bookings ?? "—"}</td>
                    <td className="num">{m.consultations ?? "—"}</td>
                    <td className="num">{m.contracts ?? "—"}</td>
                    <td className="num">{m.revenue === null ? "—" : `${Number(m.revenue).toLocaleString("ja-JP")}円`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <h2>外部連携の状態</h2>
        <table className="tbl">
          <tbody>
            {[
              ["データベース（Supabase）", status.database],
              ["管理者認証", status.adminAuth],
              ["LINE Messaging API（フェーズ3）", status.lineMessaging],
              ["LINEログイン（フェーズ3）", status.lineLogin],
            ].map(([n, ok]) => (
              <tr key={String(n)}>
                <th>{n}</th>
                <td className={ok ? "status-on" : "status-off"}>{ok ? "設定済み" : "未接続"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted">
          LINE関連は認証情報が設定されていても、現在のバージョンでは自動送信などの連携機能は有効化していません（フェーズ3で実装予定）。
        </p>
      </section>
    </div>
  );
}

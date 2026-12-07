import { requireAdminPage } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { getSettings } from "@/lib/server/data";
import { filterToQuery, filterToSearch, readFilter } from "@/lib/server/sessionQuery";
import { DataTable, PurgeButton } from "@/components/admin/DataActions";

const PER = 50;

export default async function DataPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdminPage("/admin/data");
  const sp = await searchParams;
  const f = readFilter(sp as Record<string, string>);
  const page = Math.max(1, Number(sp.page) || 1);
  const q = filterToQuery(f);
  const [{ rows, total }, versions, settings] = await Promise.all([
    db.selectWithCount<any>(
      "diagnosis_sessions",
      `select=id,created_at,source,utm_campaign,device,reached_question,completed,stage,diagnosis_versions(version_no)${q ? `&${q}` : ""}&order=created_at.desc`,
      (page - 1) * PER,
      page * PER - 1,
    ),
    db.select<{ id: number; version_no: number; status: string }>("diagnosis_versions", "select=id,version_no,status&order=version_no.desc"),
    getSettings(),
  ]);
  const search = filterToSearch(f);
  const pages = Math.max(1, Math.ceil(total / PER));
  const link = (p: number) => `/admin/data?${search}${search ? "&" : ""}page=${p}`;

  return (
    <div>
      <h1>診断データ</h1>
      <form method="get" className="card form-grid two" aria-label="検索・絞り込み">
        <div className="field">
          <label htmlFor="q">検索（セッションID・流入元・キャンペーン）</label>
          <input id="q" name="q" className="input" defaultValue={f.q} />
        </div>
        <div className="field">
          <span className="label">期間（日本時間）</span>
          <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input aria-label="開始日" name="from" type="date" className="input" defaultValue={f.from} />〜
            <input aria-label="終了日" name="to" type="date" className="input" defaultValue={f.to} />
          </span>
        </div>
        <div className="field">
          <label htmlFor="stage">ステージ</label>
          <select id="stage" name="stage" defaultValue={f.stage ?? ""}>
            <option value="">すべて</option>
            {[1, 2, 3, 4, 5].map((s) => (
              <option key={s} value={s}>
                STAGE {s}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="completed">状態</label>
          <select id="completed" name="completed" defaultValue={f.completed ?? ""}>
            <option value="">すべて</option>
            <option value="yes">完了</option>
            <option value="no">未完了（途中離脱）</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="version">診断バージョン</label>
          <select id="version" name="version" defaultValue={f.version ?? ""}>
            <option value="">すべて</option>
            {versions
              .filter((v) => v.status !== "draft")
              .map((v) => (
                <option key={v.id} value={v.id}>
                  v{v.version_no}
                  {v.status === "published" ? "（公開中）" : ""}
                </option>
              ))}
          </select>
        </div>
        <div className="toolbar" style={{ gridColumn: "1 / -1" }}>
          <button className="btn btn-primary">絞り込む</button>
          <a className="btn btn-secondary" href="/admin/data">
            条件をクリア
          </a>
          <a className="btn btn-secondary" href={`/api/admin/export${search ? `?${search}` : ""}`}>
            この条件でCSV出力
          </a>
        </div>
      </form>

      <p>
        {total}件中 {total === 0 ? 0 : (page - 1) * PER + 1}〜{Math.min(page * PER, total)}件を表示
      </p>
      <DataTable
        rows={rows.map((r: any) => ({ ...r, version_no: r.diagnosis_versions?.version_no ?? null }))}
      />
      <nav className="toolbar" aria-label="ページ送り">
        {page > 1 && (
          <a className="btn btn-secondary" href={link(page - 1)}>
            前へ
          </a>
        )}
        <span>
          {page} / {pages}
        </span>
        {page < pages && (
          <a className="btn btn-secondary" href={link(page + 1)}>
            次へ
          </a>
        )}
      </nav>

      <section className="card">
        <h2>データの保存期間</h2>
        <p className="muted">保存期間は「基本設定」で変更できます。削除したデータは復元できません。</p>
        <PurgeButton days={settings.retention_days} />
      </section>
    </div>
  );
}

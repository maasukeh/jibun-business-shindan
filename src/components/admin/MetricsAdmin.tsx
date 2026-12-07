"use client";

import { useRouter } from "next/navigation";
import { adminFetch } from "./api";
import { RecordForm, type FieldSpec } from "./RecordForm";

const FIELDS: FieldSpec[] = [
  { name: "month", label: "対象月（YYYY-MM）", type: "text", required: true, maxLength: 7 },
  { name: "line_friends", label: "LINE友だち登録数（LINE公式アカウントの管理画面の実数）", type: "number" },
  { name: "trial_bookings", label: "体験会予約数（実数）", type: "number" },
  { name: "consultations", label: "個別相談数（実数）", type: "number" },
  { name: "contracts", label: "成約数（実数）", type: "number" },
  { name: "revenue", label: "売上（円・実数）", type: "number" },
  { name: "note", label: "メモ", type: "textarea", maxLength: 500 },
];

export function MetricsAdmin({ rows }: { rows: Record<string, unknown>[] }) {
  const router = useRouter();
  const thisMonth = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7);
  return (
    <div>
      <section className="card">
        <h2>実績を入力・更新</h2>
        <p className="muted">同じ月を入力すると上書きされます。空欄の項目は「未入力」として扱い、ダッシュボードには「—」と表示します。</p>
        <RecordForm
          fields={FIELDS}
          initial={{ month: thisMonth }}
          onSubmit={async (v) => {
            const r = await adminFetch("/api/admin/metrics", "PUT", v);
            if (!r.ok) return r.errors;
            router.refresh();
            return null;
          }}
        />
      </section>
      <div className="table-wrap card">
        <table className="tbl">
          <thead>
            <tr>
              <th>月</th>
              <th className="num">LINE友だち</th>
              <th className="num">体験会予約</th>
              <th className="num">個別相談</th>
              <th className="num">成約</th>
              <th className="num">売上</th>
              <th>メモ</th>
              <th>更新</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={String(m.month)}>
                <td>{String(m.month).slice(0, 7)}</td>
                {["line_friends", "trial_bookings", "consultations", "contracts"].map((k) => (
                  <td key={k} className="num">
                    {m[k] === null ? "—" : String(m[k])}
                  </td>
                ))}
                <td className="num">{m.revenue === null ? "—" : `${Number(m.revenue).toLocaleString("ja-JP")}円`}</td>
                <td>{String(m.note ?? "")}</td>
                <td className="muted">{String(m.updated_by ?? "")}</td>
                <td>
                  <button
                    type="button"
                    className="btn btn-danger btn-inline"
                    onClick={async () => {
                      if (!window.confirm("この月の実績を削除しますか？")) return;
                      const r = await adminFetch(`/api/admin/metrics?month=${m.month}`, "DELETE");
                      if (r.ok) router.refresh();
                    }}
                  >
                    削除
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="muted">まだ入力されていません。</p>}
      </div>
    </div>
  );
}

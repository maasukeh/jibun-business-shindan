"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { adminFetch } from "./api";

interface Row {
  id: string;
  created_at: string;
  source: string;
  utm_campaign: string | null;
  device: string | null;
  reached_question: number;
  completed: boolean;
  stage: number | null;
  version_no: number | null;
}

export function DataTable({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const [sel, setSel] = useState<string[]>([]);
  const all = rows.length > 0 && sel.length === rows.length;
  return (
    <div>
      <div className="toolbar">
        <button
          type="button"
          className="btn btn-danger"
          disabled={sel.length === 0}
          onClick={async () => {
            if (!window.confirm(`選択した ${sel.length} 件の診断データを削除しますか？この操作は取り消せません。`)) return;
            const r = await adminFetch("/api/admin/sessions/delete", "POST", { ids: sel });
            if (r.ok) {
              setSel([]);
              router.refresh();
            } else window.alert(r.errors.join("\n"));
          }}
        >
          選択したデータを削除（{sel.length}件）
        </button>
      </div>
      <div className="table-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>
                <input type="checkbox" aria-label="すべて選択" checked={all} onChange={(e) => setSel(e.target.checked ? rows.map((r) => r.id) : [])} />
              </th>
              <th>診断日時</th>
              <th>状態</th>
              <th className="num">ステージ</th>
              <th className="num">到達</th>
              <th>流入元</th>
              <th>キャンペーン</th>
              <th>端末</th>
              <th className="num">版</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <input
                    type="checkbox"
                    aria-label="選択"
                    checked={sel.includes(r.id)}
                    onChange={(e) => setSel((s) => (e.target.checked ? [...s, r.id] : s.filter((x) => x !== r.id)))}
                  />
                </td>
                <td>{new Date(r.created_at).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })}</td>
                <td>{r.completed ? "完了" : "未完了"}</td>
                <td className="num">{r.stage ?? "—"}</td>
                <td className="num">Q{r.reached_question}</td>
                <td>{r.source}</td>
                <td>{r.utm_campaign ?? ""}</td>
                <td>{r.device === "mobile" ? "スマホ" : r.device === "tablet" ? "タブレット" : r.device === "desktop" ? "PC" : ""}</td>
                <td className="num">{r.version_no ? `v${r.version_no}` : ""}</td>
                <td>
                  <a href={`/admin/data/${r.id}`}>詳細</a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function PurgeButton({ days }: { days: number }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span>
      <button
        type="button"
        className="btn btn-danger"
        onClick={async () => {
          if (!window.confirm(`${days}日より前の診断データをすべて削除しますか？この操作は取り消せません。`)) return;
          const r = await adminFetch("/api/admin/sessions/purge", "POST");
          setMsg(r.ok ? `${r.data.deleted}件を削除しました` : r.errors.join(" "));
          router.refresh();
        }}
      >
        保存期間（{days}日）を過ぎたデータを削除
      </button>
      {msg && <span className="muted"> {msg}</span>}
    </span>
  );
}

export function DeleteOne({ id }: { id: string }) {
  return (
    <button
      type="button"
      className="btn btn-danger btn-inline"
      onClick={async () => {
        if (!window.confirm("この診断データを削除しますか？この操作は取り消せません。")) return;
        const r = await adminFetch(`/api/admin/sessions/${id}`, "DELETE");
        if (r.ok) window.location.href = "/admin/data";
      }}
    >
      このデータを削除
    </button>
  );
}

import { notFound } from "next/navigation";
import { requireAdminPage } from "@/lib/server/auth";
import { db, enc } from "@/lib/server/db";
import { DeleteOne } from "@/components/admin/DataActions";
import { isUuid } from "@/lib/validation";
import type { DiagnosisConfig } from "@/lib/diagnosis/types";

export default async function SessionDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireAdminPage("/admin/data");
  if (!isUuid(id)) notFound();
  const rows = await db.select<any>(
    "diagnosis_sessions",
    `select=*,diagnosis_versions(version_no,config),diagnosis_answers(question_id,question_text,value,label,score)&id=eq.${enc(id)}`,
  );
  const s = rows[0];
  if (!s) notFound();
  const config: DiagnosisConfig | undefined = s.diagnosis_versions?.config;
  const stage = config?.stages.find((x) => x.stage === s.stage);
  const order = new Map((config?.questions ?? []).map((q, i) => [q.id, i]));
  const answers = [...(s.diagnosis_answers ?? [])].sort((a: any, b: any) => (order.get(a.question_id) ?? 99) - (order.get(b.question_id) ?? 99));
  const fmt = (v: string | null) => (v ? new Date(v).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" }) : "—");

  return (
    <div>
      <p>
        <a href="/admin/data">← 診断データ一覧へ</a>
      </p>
      <h1>診断データの詳細</h1>
      <div className="card">
        <table className="tbl">
          <tbody>
            <tr><th>セッションID</th><td>{s.id}</td></tr>
            <tr><th>診断開始</th><td>{fmt(s.created_at)}</td></tr>
            <tr><th>診断完了</th><td>{fmt(s.completed_at)}</td></tr>
            <tr><th>診断バージョン</th><td>v{s.diagnosis_versions?.version_no}（この診断の判定は当時の設定のまま保存されています）</td></tr>
            <tr><th>成長ステージ</th><td>{s.stage ? `STAGE ${s.stage} ${stage?.name ?? ""}（ルール：${s.matched_rule_id ?? "該当なし→既定"}）` : "—"}</td></tr>
            <tr><th>流入元</th><td>{s.source}{s.referrer_host ? `（${s.referrer_host}）` : ""}</td></tr>
            <tr><th>UTM</th><td>{["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"].map((k) => s[k] && `${k}=${s[k]}`).filter(Boolean).join(" / ") || "—"}</td></tr>
            <tr><th>端末</th><td>{s.device ?? "—"}</td></tr>
            <tr><th>到達した質問</th><td>Q{s.reached_question}</td></tr>
          </tbody>
        </table>
      </div>
      {s.ability_scores && (
        <div className="card">
          <h2>能力別スコア</h2>
          <table className="tbl">
            <tbody>
              {(config?.abilities ?? []).map((a) => (
                <tr key={a.key}><th>{a.name}</th><td className="num">{s.ability_scores[a.key]}点</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="card">
        <h2>回答</h2>
        {answers.length === 0 ? (
          <p className="muted">完了前のため、回答は保存されていません（途中経過は端末内のみに保存されます）。</p>
        ) : (
          <table className="tbl">
            <thead><tr><th>質問</th><th>回答</th><th className="num">配点</th></tr></thead>
            <tbody>
              {answers.map((a: any) => (
                <tr key={a.question_id}><td>{a.question_id.toUpperCase()}. {a.question_text}</td><td>{a.label}</td><td className="num">{a.score}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <DeleteOne id={s.id} />
    </div>
  );
}

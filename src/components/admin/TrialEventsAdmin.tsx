"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { adminFetch } from "./api";
import { RecordForm, type FieldSpec } from "./RecordForm";
import { EVENT_STATUS_LABEL, FORMAT_LABEL, formatEventTime, isoToJstLocal } from "@/lib/trials";

export interface AdminEvent {
  id: string;
  instructor_id: string;
  title: string;
  starts_at: string;
  ends_at: string | null;
  format: keyof typeof FORMAT_LABEL;
  venue: string | null;
  capacity: number;
  fee_text: string | null;
  note: string | null;
  status: keyof typeof EVENT_STATUS_LABEL;
  is_published: boolean;
  applied: number;
}

export function TrialEventsAdmin({
  events,
  instructors,
  staff,
}: {
  events: AdminEvent[];
  instructors: { id: string; name: string }[];
  staff: boolean;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const now = Date.now();
  const name = (id: string) => instructors.find((i) => i.id === id)?.name ?? "";
  const fields: FieldSpec[] = [
    ...(staff
      ? [{ name: "instructor_id", label: "インストラクター", type: "select", options: [["", "選択してください"], ...instructors.map((i) => [i.id, i.name])] } as FieldSpec]
      : []),
    { name: "title", label: "体験会の名称", type: "text", maxLength: 80 },
    { name: "starts_at", label: "開始日時", type: "datetime", required: true },
    { name: "ends_at", label: "終了日時（任意）", type: "datetime" },
    { name: "format", label: "開催方法", type: "select", options: Object.entries(FORMAT_LABEL) },
    { name: "capacity", label: "定員（人）", type: "number" },
    { name: "venue", label: "会場・開催方法の補足", type: "text", maxLength: 200, hint: "例：Zoom（URLはお申し込み後にご連絡）／渋谷駅近くのカフェ（詳細は個別にご連絡）", wide: true },
    { name: "fee_text", label: "参加費", type: "text", maxLength: 100, hint: "管理用のメモです。公開画面には表示されません（参加費はお申し込み後に個別にご案内ください）。" },
    { name: "status", label: "受付状態", type: "select", options: Object.entries(EVENT_STATUS_LABEL) },
    { name: "note", label: "補足（持ち物・内容など）", type: "textarea", maxLength: 1000 },
    { name: "is_published", label: "公開する（プロフィールに日程を表示）", type: "checkbox" },
  ];
  const visible = events.filter((e) => showPast || new Date(e.starts_at).getTime() > now - 86400e3);

  return (
    <div>
      <div className="toolbar">
        <button type="button" className="btn btn-primary" onClick={() => setAdding((v) => !v)}>
          {adding ? "追加をやめる" : "体験会の日程を追加"}
        </button>
        <label className="check">
          <input type="checkbox" checked={showPast} onChange={(e) => setShowPast(e.target.checked)} />
          終了した日程も表示
        </label>
      </div>
      {adding && (
        <section className="card">
          <h3>新しい日程</h3>
          <RecordForm
            fields={fields}
            initial={{ instructor_id: staff ? "" : undefined, title: "体験会", format: "online", capacity: "5", status: "open", is_published: true }}
            submitLabel="追加する"
            onSubmit={async (v) => {
              const r = await adminFetch("/api/admin/trial-events", "POST", { ...v, capacity: Number(v.capacity) });
              if (!r.ok) return r.errors;
              setAdding(false);
              router.refresh();
              return null;
            }}
          />
        </section>
      )}
      {visible.length === 0 && <p className="muted">表示できる日程はありません。</p>}
      {visible.map((e) => (
        <details key={e.id} className="box">
          <summary>
            {formatEventTime(e.starts_at, e.ends_at)}
            {staff && `／${name(e.instructor_id)}`}{" "}
            <span className="muted" style={{ fontWeight: 400 }}>
              {e.title}・{FORMAT_LABEL[e.format]}・申込 {e.applied}/{e.capacity}人・{EVENT_STATUS_LABEL[e.status]}
              {!e.is_published && "・非公開"}
            </span>
          </summary>
          <p style={{ marginTop: 8 }}>
            <a href={`/admin/trials?event=${e.id}#applications`}>この日程の申込者を見る（{e.applied}人）</a>
          </p>
          <RecordForm
            fields={fields.filter((f) => f.name !== "instructor_id")}
            initial={{ ...e, starts_at: isoToJstLocal(e.starts_at), ends_at: isoToJstLocal(e.ends_at), capacity: String(e.capacity) }}
            onSubmit={async (v) => {
              const r = await adminFetch(`/api/admin/trial-events/${e.id}`, "PATCH", { ...v, capacity: Number(v.capacity) });
              if (!r.ok) return r.errors;
              router.refresh();
              return null;
            }}
          />
          <div className="toolbar">
            <button
              type="button"
              className="btn btn-danger"
              onClick={async () => {
                if (!window.confirm("この日程を削除しますか？")) return;
                const r = await adminFetch(`/api/admin/trial-events/${e.id}`, "DELETE");
                if (r.ok) router.refresh();
                else window.alert(r.errors.join("\n"));
              }}
            >
              日程を削除
            </button>
          </div>
        </details>
      ))}
    </div>
  );
}

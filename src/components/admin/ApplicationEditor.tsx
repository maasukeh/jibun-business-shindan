"use client";

import { useRouter } from "next/navigation";
import { adminFetch } from "./api";
import { RecordForm, type FieldSpec } from "./RecordForm";
import { APP_STATUS_LABEL, OUTCOME_LABEL } from "@/lib/trials";

const FIELDS: FieldSpec[] = [
  { name: "status", label: "参加状況", type: "select", options: Object.entries(APP_STATUS_LABEL) },
  { name: "outcome", label: "結果", type: "select", options: Object.entries(OUTCOME_LABEL) },
  { name: "enrolled_course", label: "受講する講座（受講決定の場合）", type: "text", maxLength: 100 },
  { name: "follow_up_on", label: "次回フォロー日", type: "date" },
  { name: "client_profile", label: "どんな方か（お仕事・経験・目指していること・参加時の様子など）", type: "textarea", maxLength: 2000 },
  { name: "result_note", label: "結果・次の対応（体験会でお伝えしたこと、検討中の理由、次に連絡すること など）", type: "textarea", maxLength: 2000 },
];

export function ApplicationEditor({ id, initial, canDelete }: { id: string; initial: Record<string, unknown>; canDelete: boolean }) {
  const router = useRouter();
  return (
    <div>
      <RecordForm
        fields={FIELDS}
        initial={initial}
        submitLabel="記録を保存する"
        onSubmit={async (v) => {
          const r = await adminFetch(`/api/admin/trial-applications/${id}`, "PATCH", v);
          if (!r.ok) return r.errors;
          router.refresh();
          return null;
        }}
      />
      {canDelete && (
        <div className="toolbar" style={{ marginTop: 24 }}>
          <button
            type="button"
            className="btn btn-danger"
            onClick={async () => {
              if (!window.confirm("この申込者の情報をすべて削除しますか？（ご本人から削除の依頼があった場合など）この操作は取り消せません。")) return;
              const r = await adminFetch(`/api/admin/trial-applications/${id}`, "DELETE");
              if (r.ok) window.location.href = "/admin/trials#applications";
              else window.alert(r.errors.join("\n"));
            }}
          >
            申込者の情報を削除
          </button>
        </div>
      )}
    </div>
  );
}

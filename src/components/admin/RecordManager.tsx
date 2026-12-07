"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { adminFetch } from "./api";
import { RecordForm, type FieldSpec } from "./RecordForm";

// 講座・インストラクターの一覧／追加／編集／削除
export function RecordManager({
  items,
  fields,
  endpoint,
  newDefaults,
  itemTitle,
  itemSummary,
  noun,
  tierFee,
}: {
  items: Record<string, unknown>[];
  fields: FieldSpec[];
  endpoint: string;
  newDefaults: Record<string, unknown>;
  itemTitle: (i: Record<string, unknown>) => string;
  itemSummary: (i: Record<string, unknown>) => string;
  noun: string;
  /** インストラクターの区分変更時に受講料の初期値を自動入力 */
  tierFee?: Record<string, number>;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const onChange = tierFee
    ? (name: string, value: unknown, set: (n: string, v: unknown) => void) => {
        if (name === "tier" && typeof value === "string" && tierFee[value]) set("fee_total", tierFee[value]);
      }
    : undefined;

  return (
    <div>
      <div className="toolbar">
        <button type="button" className="btn btn-primary" onClick={() => setAdding((v) => !v)}>
          {adding ? "追加をやめる" : `${noun}を追加`}
        </button>
        <span className="muted">{items.length}件</span>
      </div>
      {adding && (
        <section className="card">
          <h2>新しい{noun}</h2>
          <RecordForm
            fields={fields}
            initial={newDefaults}
            onChangeValues={onChange}
            submitLabel="追加する"
            onSubmit={async (v) => {
              const r = await adminFetch(endpoint, "POST", v);
              if (!r.ok) return r.errors;
              setAdding(false);
              router.refresh();
              return null;
            }}
          />
        </section>
      )}
      {items.map((item) => (
        <details key={String(item.id)} className="box">
          <summary>
            {itemTitle(item)}{" "}
            <span className="muted" style={{ fontWeight: 400 }}>
              {itemSummary(item)}
            </span>
          </summary>
          <div style={{ marginTop: 12 }}>
            <RecordForm
              fields={fields}
              initial={item}
              onChangeValues={onChange}
              onSubmit={async (v) => {
                const r = await adminFetch(`${endpoint}/${item.id}`, "PATCH", v);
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
                  if (!window.confirm(`「${itemTitle(item)}」を削除しますか？この操作は取り消せません。非表示にするだけなら「公開」のチェックを外してください。`)) return;
                  const r = await adminFetch(`${endpoint}/${item.id}`, "DELETE");
                  if (r.ok) router.refresh();
                  else window.alert(r.errors.join("\n"));
                }}
              >
                削除する
              </button>
            </div>
          </div>
        </details>
      ))}
    </div>
  );
}

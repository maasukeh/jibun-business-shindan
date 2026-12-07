"use client";

import { useState } from "react";
import { adminFetch, Errors } from "./api";

export type FieldSpec = {
  name: string;
  label: string;
  type: "text" | "textarea" | "url" | "number" | "checkbox" | "select" | "stages" | "image" | "date" | "datetime";
  hint?: string;
  options?: [string, string][];
  required?: boolean;
  maxLength?: number;
  wide?: boolean;
};

type Values = Record<string, unknown>;

export function RecordForm({
  fields,
  initial,
  onSubmit,
  submitLabel = "保存する",
  onChangeValues,
}: {
  fields: FieldSpec[];
  initial: Values;
  onSubmit: (v: Values) => Promise<string[] | null>;
  submitLabel?: string;
  onChangeValues?: (name: string, value: unknown, set: (n: string, v: unknown) => void) => void;
}) {
  const [values, setValues] = useState<Values>(initial);
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (n: string, v: unknown) => setValues((s) => ({ ...s, [n]: v }));
  const change = (n: string, v: unknown) => {
    set(n, v);
    setSaved(false);
    onChangeValues?.(n, v, set);
  };

  return (
    <form
      className="form-grid two"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const errs = await onSubmit(values);
        setBusy(false);
        setErrors(errs ?? []);
        setSaved(!errs);
      }}
    >
      {fields.map((f) => (
        <div key={f.name} className="field" style={f.wide || f.type === "textarea" ? { gridColumn: "1 / -1" } : undefined}>
          <Field f={f} value={values[f.name]} onChange={(v) => change(f.name, v)} />
          {f.hint && <p className="hint">{f.hint}</p>}
        </div>
      ))}
      <div style={{ gridColumn: "1 / -1" }} className="stack">
        <Errors errors={errors} />
        {saved && (
          <p className="okmsg" role="status">
            保存しました。
          </p>
        )}
        <button className="btn btn-primary" disabled={busy} style={{ maxWidth: 320 }}>
          {busy ? "保存中…" : submitLabel}
        </button>
      </div>
    </form>
  );
}

function Field({ f, value, onChange }: { f: FieldSpec; value: unknown; onChange: (v: unknown) => void }) {
  const id = `f-${f.name}`;
  const str = value === null || value === undefined ? "" : String(value);
  switch (f.type) {
    case "checkbox":
      return (
        <label className="check" htmlFor={id}>
          <input id={id} type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
          {f.label}
        </label>
      );
    case "textarea":
      return (
        <>
          <label htmlFor={id}>{f.label}</label>
          <textarea id={id} value={str} maxLength={f.maxLength} onChange={(e) => onChange(e.target.value)} />
        </>
      );
    case "select":
      return (
        <>
          <label htmlFor={id}>{f.label}</label>
          <select id={id} value={str} onChange={(e) => onChange(e.target.value)}>
            {f.options!.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </>
      );
    case "stages": {
      const arr = Array.isArray(value) ? (value as number[]) : [];
      return (
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="label">{f.label}</legend>
          {[1, 2, 3, 4, 5].map((s) => (
            <label key={s} className="check">
              <input
                type="checkbox"
                checked={arr.includes(s)}
                onChange={(e) => onChange(e.target.checked ? [...arr, s].sort() : arr.filter((x) => x !== s))}
              />
              STAGE {s}
            </label>
          ))}
        </fieldset>
      );
    }
    case "image":
      return <ImageField id={id} label={f.label} value={str} onChange={onChange} />;
    default:
      return (
        <>
          <label htmlFor={id}>
            {f.label}
            {f.required && <span className="muted">（必須）</span>}
          </label>
          <input
            id={id}
            className="input"
            type={f.type === "url" ? "url" : f.type === "date" ? "date" : f.type === "datetime" ? "datetime-local" : "text"}
            inputMode={f.type === "number" ? "numeric" : undefined}
            value={str}
            maxLength={f.maxLength}
            placeholder={f.type === "url" ? "https://" : undefined}
            onChange={(e) => onChange(e.target.value)}
          />
        </>
      );
  }
}

function ImageField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: unknown) => void }) {
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="" className="avatar" style={{ width: 64, height: 64 }} />
        ) : null}
        <input id={id} className="input" type="url" value={value} placeholder="https://" onChange={(e) => onChange(e.target.value)} />
      </div>
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label={`${label}をアップロード`}
        style={{ marginTop: 6 }}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          setMsg("アップロード中…");
          const fd = new FormData();
          fd.append("file", file);
          const r = await adminFetch("/api/admin/upload", "POST", fd);
          if (r.ok) {
            onChange(r.data.url);
            setMsg("アップロードしました（保存ボタンで確定します）");
          } else setMsg(r.errors.join(" "));
        }}
      />
      <p className="hint">{msg ?? "JPEG・PNG・WebP、3MBまで。使用許諾を得た写真のみ登録してください。"}</p>
    </>
  );
}

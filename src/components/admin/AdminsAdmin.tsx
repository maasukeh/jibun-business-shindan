"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { adminFetch, Errors } from "./api";

interface Row {
  id: string;
  email: string;
  display_name: string | null;
  role: "owner" | "editor" | "instructor";
  instructor_id: string | null;
  is_active: boolean;
  user_id: string | null;
  last_login_at: string | null;
}

export function AdminsAdmin({ rows, selfId, instructors }: { rows: Row[]; selfId: string; instructors: { id: string; name: string }[] }) {
  const [role, setRole] = useState("editor");
  const insName = (id: string | null) => instructors.find((i) => i.id === id)?.name ?? "";
  const router = useRouter();
  const [errors, setErrors] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const patch = async (id: string, body: object) => {
    const r = await adminFetch(`/api/admin/admins/${id}`, "PATCH", body);
    if (r.ok) router.refresh();
    else window.alert(r.errors.join("\n"));
  };
  return (
    <div>
      <div className="table-wrap card">
        <table className="tbl">
          <thead>
            <tr>
              <th>メールアドレス</th>
              <th>表示名</th>
              <th>権限</th>
              <th>状態</th>
              <th>最終ログイン</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.email}</td>
                <td>{r.display_name}</td>
                <td>{r.role === "owner" ? "オーナー" : r.role === "editor" ? "編集者" : `インストラクター（${insName(r.instructor_id)}）`}</td>
                <td>{r.is_active ? (r.user_id ? "有効" : "有効（未ログイン）") : "無効"}</td>
                <td>{r.last_login_at ? new Date(r.last_login_at).toLocaleString("ja-JP") : "—"}</td>
                <td>
                  {r.id !== selfId && (
                    <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {r.role !== "instructor" && (
                        <button type="button" className="btn btn-secondary btn-inline" onClick={() => patch(r.id, { role: r.role === "owner" ? "editor" : "owner" })}>
                          {r.role === "owner" ? "編集者にする" : "オーナーにする"}
                        </button>
                      )}
                      <button type="button" className="btn btn-danger btn-inline" onClick={() => patch(r.id, { is_active: !r.is_active })}>
                        {r.is_active ? "無効にする" : "有効にする"}
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <section className="card">
        <h2>管理者を追加</h2>
        <form
          className="form-grid two"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const r = await adminFetch("/api/admin/admins", "POST", {
              email: f.get("email"),
              display_name: f.get("display_name"),
              role: f.get("role"),
              instructor_id: f.get("instructor_id"),
              password: f.get("password"),
            });
            setErrors(r.errors);
            if (r.ok) {
              setNote(r.data.note || "追加しました。初期パスワードを安全な方法でお伝えし、初回ログイン後に変更していただいてください。");
              (e.target as HTMLFormElement).reset();
              router.refresh();
            }
          }}
        >
          <div className="field">
            <label htmlFor="a-email">メールアドレス</label>
            <input id="a-email" name="email" type="email" className="input" required />
          </div>
          <div className="field">
            <label htmlFor="a-name">表示名</label>
            <input id="a-name" name="display_name" className="input" maxLength={60} />
          </div>
          <div className="field">
            <label htmlFor="a-role">権限</label>
            <select id="a-role" name="role" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="editor">編集者（管理者の追加・変更以外のすべて）</option>
              <option value="owner">オーナー（すべて）</option>
              <option value="instructor">インストラクター（自分の体験会・申込者・プロフィールのみ）</option>
            </select>
          </div>
          {role === "instructor" && (
            <div className="field">
              <label htmlFor="a-ins">対象のインストラクター</label>
              <select id="a-ins" name="instructor_id" defaultValue="">
                <option value="">選択してください</option>
                {instructors.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
              <p className="hint">先に「インストラクター」画面で登録しておいてください。</p>
            </div>
          )}
          <div className="field">
            <label htmlFor="a-pass">初期パスワード（12文字以上）</label>
            <input id="a-pass" name="password" type="password" className="input" minLength={12} autoComplete="new-password" />
            <p className="hint">空欄の場合は、Supabase の Authentication 画面でユーザーを作成・招待してください。</p>
          </div>
          <div style={{ gridColumn: "1 / -1" }} className="stack">
            <Errors errors={errors} />
            {note && <p className="okmsg">{note}</p>}
            <button className="btn btn-primary" style={{ maxWidth: 320 }}>
              追加する
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

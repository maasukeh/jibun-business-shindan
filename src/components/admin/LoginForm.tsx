"use client";

import { useState } from "react";
import { adminFetch, Errors } from "./api";

export function LoginForm() {
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="card form-grid"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const f = new FormData(e.currentTarget);
        const r = await adminFetch("/api/admin/login", "POST", { email: f.get("email"), password: f.get("password") });
        setBusy(false);
        if (r.ok) window.location.href = r.data.home || "/admin";
        else setErrors(r.errors);
      }}
    >
      <div className="field">
        <label htmlFor="email">メールアドレス</label>
        <input id="email" name="email" type="email" className="input" autoComplete="username" required />
      </div>
      <div className="field">
        <label htmlFor="password">パスワード</label>
        <input id="password" name="password" type="password" className="input" autoComplete="current-password" required />
      </div>
      <Errors errors={errors} />
      <button className="btn btn-primary" disabled={busy}>
        {busy ? "確認中…" : "ログイン"}
      </button>
    </form>
  );
}

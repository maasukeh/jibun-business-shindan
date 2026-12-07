"use client";

import { useEffect, useState } from "react";
import { AGE_GROUPS } from "@/lib/trials";

interface SavedDiagnosis {
  sessionId: string | null;
  token: string | null;
  view: string;
}

export function TrialApplyForm({ eventId, instructorName }: { eventId: string; instructorName: string }) {
  const [diag, setDiag] = useState<SavedDiagnosis | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem("jbs-diagnosis") || "null");
      if (s?.view === "result" && s.sessionId && s.token) setDiag(s);
    } catch {
      /* noop */
    }
  }, []);

  if (done) {
    return (
      <div className="card" role="status">
        <h2 style={{ fontSize: "1.2rem" }}>お申し込みを受け付けました</h2>
        <p>
          {instructorName}さんの体験会へのお申し込みありがとうございます。参加方法などの詳細は、{instructorName}
          さんから、ご入力いただいた連絡先へご連絡します。
        </p>
        <p className="small">数日たっても連絡がない場合は、お手数ですがお問い合わせ窓口までご連絡ください。</p>
        <a className="btn btn-secondary" href="/">
          診断のトップへ戻る
        </a>
      </div>
    );
  }

  return (
    <form
      className="card"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const share = f.get("share_result") === "on";
        setBusy(true);
        setErrors([]);
        try {
          const res = await fetch("/api/trials/apply", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              eventId,
              name: f.get("name"),
              email: f.get("email"),
              phone: f.get("phone"),
              age_group: f.get("age_group") || null,
              area: f.get("area"),
              line_id: f.get("line_id"),
              facebook_name: f.get("facebook_name"),
              message: f.get("message"),
              consent_privacy: f.get("consent_privacy") === "on",
              share_result: share && Boolean(diag),
              diagnosis: share && diag ? { sessionId: diag.sessionId, token: diag.token } : null,
              website: f.get("website"),
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok) setDone(true);
          else setErrors(data.errors?.length ? data.errors : [data.error || "送信できませんでした。時間をおいて再度お試しください。"]);
        } catch {
          setErrors(["通信に失敗しました。接続を確認して、もう一度お試しください。"]);
        } finally {
          setBusy(false);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      }}
    >
      {errors.length > 0 && (
        <div className="notice" role="alert" style={{ marginBottom: 16 }}>
          <ul style={{ margin: 0, paddingLeft: "1.2em" }}>
            {errors.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="form-public">
        <Field id="name" label="お名前" required autoComplete="name" />
        <Field id="email" label="メールアドレス" required type="email" autoComplete="email" inputMode="email" />
        <Field id="phone" label="電話番号" required type="tel" autoComplete="tel" inputMode="tel" placeholder="例：090-1234-5678" />
        <div className="pf">
          <label htmlFor="age_group">年代</label>
          <select id="age_group" name="age_group" defaultValue="">
            <option value="">選択してください</option>
            {AGE_GROUPS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>
        <Field id="area" label="お住まいの地域" placeholder="例：東京都・大阪府など" />
        <Field id="line_id" label="LINE ID" optional />
        <Field id="facebook_name" label="Facebookのお名前" optional />
        <div className="pf">
          <label htmlFor="message">今のお悩み・相談したいこと</label>
          <textarea id="message" name="message" maxLength={1000} rows={5} />
        </div>
        {/* ボット対策（画面には表示しない） */}
        <div aria-hidden="true" style={{ position: "absolute", left: "-9999px" }}>
          <label htmlFor="website">ウェブサイト</label>
          <input id="website" name="website" tabIndex={-1} autoComplete="off" />
        </div>

        {diag && (
          <label className="consent">
            <input type="checkbox" name="share_result" />
            <span>
              <strong>診断結果を{instructorName}さんと共有する（任意）</strong>
              <br />
              共有するのは、成長ステージと6つの能力の点数だけです。個別の回答内容（売上金額など）は共有しません。
            </span>
          </label>
        )}
        <label className="consent">
          <input type="checkbox" name="consent_privacy" required />
          <span>
            ご入力いただいた情報を、体験会のご連絡・運営と、その後のご案内のために、運営者（株式会社日商平野）と担当インストラクターが利用することに同意します（
            <a href="/privacy" target="_blank" rel="noopener">
              プライバシーポリシー
            </a>
            ）。<span className="req">必須</span>
          </span>
        </label>
      </div>
      <button className="btn btn-pink" disabled={busy} style={{ marginTop: 20 }}>
        {busy ? "送信中…" : "この内容で申し込む"}
      </button>
    </form>
  );
}

function Field({
  id,
  label,
  required,
  optional,
  type = "text",
  ...rest
}: {
  id: string;
  label: string;
  required?: boolean;
  optional?: boolean;
  type?: string;
  autoComplete?: string;
  inputMode?: "email" | "tel" | "text";
  placeholder?: string;
}) {
  return (
    <div className="pf">
      <label htmlFor={id}>
        {label}
        {required && <span className="req">必須</span>}
        {optional && <span className="opt">任意</span>}
      </label>
      <input id={id} name={id} type={type} required={required} maxLength={200} {...rest} />
    </div>
  );
}

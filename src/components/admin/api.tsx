"use client";

// 管理画面のAPI呼び出し（401ならログイン画面へ、エラー詳細は配列で返す）
export async function adminFetch(
  path: string,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  body?: unknown,
): Promise<{ ok: boolean; data: any; errors: string[] }> {
  try {
    const res = await fetch(path, {
      method,
      headers: body instanceof FormData ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
      credentials: "same-origin",
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      window.location.href = "/admin/login";
      return { ok: false, data, errors: ["ログインの有効期限が切れました"] };
    }
    if (!res.ok) return { ok: false, data, errors: data.errors?.length ? data.errors : [data.error || "エラーが発生しました"] };
    return { ok: true, data, errors: [] };
  } catch {
    return { ok: false, data: null, errors: ["通信に失敗しました。接続を確認してください"] };
  }
}

export function Errors({ errors }: { errors: string[] }) {
  if (!errors.length) return null;
  return (
    <div className="errors" role="alert">
      <ul style={{ margin: 0, paddingLeft: "1.2em" }}>
        {errors.map((e, i) => (
          <li key={i}>{e}</li>
        ))}
      </ul>
    </div>
  );
}

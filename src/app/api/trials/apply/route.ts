import { db, enc } from "@/lib/server/db";
import { isDbConfigured } from "@/lib/server/env";
import { getVersionConfig } from "@/lib/server/data";
import { badRequest, ipKey, json, rateLimit, readJson, serverError, sha256, tooMany } from "@/lib/server/http";
import { sanitizeApplication } from "@/lib/trials";
import { isUuid } from "@/lib/validation";

const REASONS: Record<string, string> = {
  not_found: "この日程は現在お申し込みを受け付けていません。",
  not_recruiting: "このインストラクターは現在、募集を停止しています。",
  closed: "この日程の受付は終了しました。",
  past: "この日程はすでに開催済みです。",
  full: "申し訳ありません。この日程は満席になりました。",
  duplicate: "このメールアドレスで、同じ日程にすでにお申し込みいただいています。",
};

// 体験会への申込（個人情報を含むため、同意必須・送信回数制限・入力検証を行う）
export async function POST(req: Request) {
  if (!isDbConfigured()) return json({ error: "現在お申し込みを受け付けていません。" }, 503);
  const body = await readJson(req, 16 * 1024);
  if (!body || !isUuid(body.eventId)) return badRequest();
  if (!(await rateLimit(ipKey(req, "trial-apply"), 5, 600))) return tooMany();
  const v = sanitizeApplication(body);
  if (!v.ok) return badRequest("入力内容を確認してください", v.errors);
  const a = v.data;

  try {
    // 本人が共有に同意した場合のみ、本人の端末のトークンで確認できた診断結果を添付する
    let sessionId: string | null = null;
    let shared: Record<string, unknown> | null = null;
    const d = body.diagnosis as { sessionId?: unknown; token?: unknown } | null;
    if (a.share_result && d && isUuid(d.sessionId) && typeof d.token === "string" && d.token.length <= 100) {
      const rows = await db.select<{ id: string; version_id: number; stage: number | null; ability_scores: Record<string, number> | null; completed: boolean }>(
        "diagnosis_sessions",
        `select=id,version_id,stage,ability_scores,completed&id=eq.${enc(String(d.sessionId))}&token_hash=eq.${enc(sha256(d.token))}`,
      );
      const s = rows[0];
      if (s?.completed && s.stage && s.ability_scores) {
        const cfg = await getVersionConfig(s.version_id);
        sessionId = s.id;
        shared = {
          stage: s.stage,
          stage_name: cfg?.stages.find((x) => x.stage === s.stage)?.name ?? null,
          scores: (cfg?.abilities ?? []).map((ab) => ({ name: ab.name, score: s.ability_scores![ab.key] ?? null })),
        };
      }
    }
    const r = await db.rpc<{ ok: boolean; reason?: string }>("apply_trial", {
      p_event_id: body.eventId,
      p_name: a.name,
      p_email: a.email,
      p_phone: a.phone,
      p_age_group: a.age_group,
      p_area: a.area,
      p_line_id: a.line_id,
      p_facebook_name: a.facebook_name,
      p_message: a.message,
      p_share_result: Boolean(shared),
      p_diagnosis_session_id: sessionId,
      p_shared_result: shared,
    });
    if (!r.ok) return json({ error: REASONS[r.reason ?? ""] ?? "お申し込みを受け付けられませんでした。" }, 409);
    return json({ ok: true });
  } catch {
    return serverError();
  }
}

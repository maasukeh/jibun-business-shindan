import { db, enc } from "@/lib/server/db";
import { isDbConfigured } from "@/lib/server/env";
import { getVersionConfig } from "@/lib/server/data";
import { badRequest, ipKey, json, rateLimit, readJson, serverError, sha256, tooMany } from "@/lib/server/http";
import { diagnose, isComplete, publishedQuestions, sanitizeAnswers } from "@/lib/diagnosis/engine";
import { isUuid } from "@/lib/validation";

// 診断完了：点数・ステージはクライアントの値を信用せず、そのセッションの診断バージョンでサーバー側が再計算して保存する
export async function POST(req: Request) {
  const body = await readJson(req, 8192);
  if (!body || !isUuid(body.sessionId) || typeof body.token !== "string" || body.token.length > 100) return badRequest();
  if (!isDbConfigured()) return json({ ok: false, offline: true });
  if (!(await rateLimit(ipKey(req, "complete"), 60, 600))) return tooMany();
  try {
    const tokenHash = sha256(body.token);
    const rows = await db.select<{ version_id: number }>(
      "diagnosis_sessions",
      `select=version_id&id=eq.${enc(String(body.sessionId))}&token_hash=eq.${enc(tokenHash)}`,
    );
    if (!rows[0]) return json({ error: "診断セッションが見つかりません" }, 404);
    const config = await getVersionConfig(rows[0].version_id);
    if (!config) return serverError();
    const answers = sanitizeAnswers(config, body.answers);
    if (!isComplete(config, answers)) return badRequest("未回答の質問があります");
    const result = diagnose(config, answers);
    const qs = publishedQuestions(config);
    const answerRows = qs.map((q) => {
      const opt = q.options.find((o) => o.value === answers[q.id])!;
      return { question_id: q.id, question_text: q.text, value: opt.value, label: opt.label, score: opt.score };
    });
    const scores = Object.fromEntries(result.abilities.map((a) => [a.key, a.score]));
    const ok = await db.rpc<boolean>("complete_diagnosis_session", {
      p_session_id: body.sessionId,
      p_token_hash: tokenHash,
      p_answers: answers,
      p_answer_rows: answerRows,
      p_scores: scores,
      p_stage: result.stage,
      p_rule_id: result.matchedRuleId,
      p_reached: qs.length,
    });
    return json({ ok, stage: result.stage });
  } catch {
    return serverError();
  }
}

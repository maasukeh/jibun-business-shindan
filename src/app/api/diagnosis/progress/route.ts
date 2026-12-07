import { db } from "@/lib/server/db";
import { isDbConfigured } from "@/lib/server/env";
import { badRequest, ipKey, json, rateLimit, readJson, sha256, tooMany } from "@/lib/server/http";
import { isUuid } from "@/lib/validation";

// 到達した質問番号（離脱分析用）
export async function POST(req: Request) {
  const body = await readJson(req, 2048);
  if (!body || !isUuid(body.sessionId) || typeof body.token !== "string" || body.token.length > 100) return badRequest();
  const reached = Number(body.reached);
  if (!Number.isInteger(reached) || reached < 0 || reached > 100) return badRequest();
  if (!isDbConfigured()) return json({ ok: false, offline: true });
  if (!(await rateLimit(ipKey(req, "progress"), 400, 600))) return tooMany();
  try {
    const ok = await db.rpc<boolean>("record_diagnosis_progress", {
      p_session_id: body.sessionId,
      p_token_hash: sha256(body.token),
      p_reached: reached,
    });
    return json({ ok });
  } catch {
    return json({ ok: false }, 500);
  }
}

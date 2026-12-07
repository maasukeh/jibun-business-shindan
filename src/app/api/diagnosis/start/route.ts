import { db } from "@/lib/server/db";
import { isDbConfigured } from "@/lib/server/env";
import { getActiveVersion } from "@/lib/server/data";
import { badRequest, deviceOf, ipKey, json, newToken, rateLimit, readJson, serverError, sha256, tooMany } from "@/lib/server/http";
import { classifySource, pickUtm } from "@/lib/validation";

// 診断開始：匿名セッションを作成し、本人端末用のトークンを返す
export async function POST(req: Request) {
  const body = await readJson(req, 4096);
  if (!body) return badRequest();
  const active = await getActiveVersion();
  if (!isDbConfigured() || active.offline) return json({ sessionId: null, token: null, offline: true });
  if (body.versionId !== active.id) return json({ error: "診断内容が更新されました。ページを再読み込みしてください。", reload: true }, 409);
  if (!(await rateLimit(ipKey(req, "start"), 30, 600))) return tooMany();

  const utm = pickUtm((body.utm && typeof body.utm === "object" ? body.utm : {}) as Record<string, unknown>);
  let referrerHost: string | null = null;
  if (typeof body.referrer === "string" && body.referrer) {
    try {
      const h = new URL(body.referrer).hostname.slice(0, 100);
      const self = req.headers.get("x-forwarded-host") || req.headers.get("host");
      if (h && h !== self?.split(":")[0]) referrerHost = h;
    } catch {
      /* noop */
    }
  }
  const token = newToken();
  try {
    const sessionId = await db.rpc<string>("create_diagnosis_session", {
      p_token_hash: sha256(token),
      p_version_id: active.id,
      p_source: classifySource(utm, referrerHost),
      p_referrer_host: referrerHost,
      p_utm: utm,
      p_device: deviceOf(req.headers.get("user-agent")),
    });
    return json({ sessionId, token });
  } catch {
    return serverError();
  }
}

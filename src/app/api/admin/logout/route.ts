import { revokeSession } from "@/lib/server/auth";
import { isSameOrigin, json } from "@/lib/server/http";

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return json({ error: "不正なリクエストです" }, 403);
  await revokeSession();
  return json({ ok: true });
}

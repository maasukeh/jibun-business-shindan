import { requireAdminApi } from "@/lib/server/auth";
import { db, enc } from "@/lib/server/db";
import { badRequest, json, serverError } from "@/lib/server/http";
import { isUuid } from "@/lib/validation";

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const admin = await requireAdminApi(req);
  if (admin instanceof Response) return admin;
  const { id } = await ctx.params;
  if (!isUuid(id)) return badRequest();
  try {
    await db.remove("diagnosis_sessions", `id=eq.${enc(id)}`);
    return json({ ok: true });
  } catch {
    return serverError();
  }
}

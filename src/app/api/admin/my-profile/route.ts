import { requireAdminApi } from "@/lib/server/auth";
import { db, enc } from "@/lib/server/db";
import { badRequest, json, readJson, serverError } from "@/lib/server/http";
import { cleanText, normalizeUrl } from "@/lib/validation";

// インストラクター本人によるプロフィール更新（区分・受講料・公開状態・募集状況は運営のみ変更可）
export async function PATCH(req: Request) {
  const admin = await requireAdminApi(req, { allowInstructor: true });
  if (admin instanceof Response) return admin;
  if (!admin.instructor_id) return json({ error: "インストラクターのアカウントではありません" }, 403);
  const b = await readJson(req, 32 * 1024);
  if (!b) return badRequest();
  const e: string[] = [];
  const t = (label: string, v: unknown, max: number) => {
    const r = cleanText(v, max);
    if (r === "invalid") e.push(`${label}は${max}文字以内です`);
    return r === "invalid" ? null : r;
  };
  const u = (label: string, v: unknown) => {
    const r = normalizeUrl(v);
    if (r === "invalid") e.push(`${label}は https:// から始まるURLを入力してください`);
    return r === "invalid" ? null : r;
  };
  const patch = {
    photo_url: u("プロフィール写真", b.photo_url),
    bio: t("自己紹介", b.bio, 2000),
    specialties: t("得意分野", b.specialties, 300),
    area: t("活動地域", b.area, 200),
    online: b.online === true,
    schedule: t("講座日程", b.schedule, 1000),
    line_url: u("公式LINE URL", b.line_url),
    website_url: u("ホームページ・ブログ URL", b.website_url),
    sns_url: u("SNS URL", b.sns_url),
    updated_at: new Date().toISOString(),
  };
  if (e.length) return badRequest("入力内容を確認してください", e);
  try {
    await db.update("instructors", `id=eq.${enc(admin.instructor_id)}`, patch);
    return json({ ok: true });
  } catch {
    return serverError();
  }
}

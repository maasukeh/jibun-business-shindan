import { randomUUID } from "node:crypto";
import { requireAdminApi } from "@/lib/server/auth";
import { uploadPublicImage } from "@/lib/server/db";
import { badRequest, json, serverError } from "@/lib/server/http";

const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

// 写真アップロード（JPEG/PNG/WebP、3MBまで）。使用許諾済みの写真のみ登録してください。
export async function POST(req: Request) {
  const admin = await requireAdminApi(req, { allowInstructor: true });
  if (admin instanceof Response) return admin;
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return badRequest("ファイルを選択してください");
    const ext = TYPES[file.type];
    if (!ext) return badRequest("JPEG・PNG・WebP の画像のみアップロードできます");
    if (file.size > 3 * 1024 * 1024) return badRequest("画像は3MB以下にしてください");
    const buf = await file.arrayBuffer();
    // 拡張子だけでなく先頭バイトでも形式を確認
    const b = new Uint8Array(buf.slice(0, 12));
    const isJpeg = b[0] === 0xff && b[1] === 0xd8;
    const isPng = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
    const isWebp = b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50;
    if (!(isJpeg || isPng || isWebp)) return badRequest("画像ファイルの形式を確認できませんでした");
    const url = await uploadPublicImage(`${new Date().getFullYear()}/${randomUUID()}.${ext}`, buf, file.type);
    return json({ ok: true, url });
  } catch {
    return serverError();
  }
}

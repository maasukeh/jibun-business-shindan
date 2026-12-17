// 管理画面から送信されるデータの検証（許可した項目だけを保存する）
import { cleanText, normalizeUrl } from "../validation";

type Result<T> = { ok: true; data: T } | { ok: false; errors: string[] };

function text(errors: string[], label: string, v: unknown, max: number, required = false): string | null {
  const r = cleanText(v, max);
  if (r === "invalid") {
    errors.push(`${label}は${max}文字以内で入力してください`);
    return null;
  }
  if (required && !r) errors.push(`${label}を入力してください`);
  return r;
}

function url(errors: string[], label: string, v: unknown): string | null {
  const r = normalizeUrl(v);
  if (r === "invalid") {
    errors.push(`${label}は https:// から始まる正しいURLを入力してください`);
    return null;
  }
  return r;
}

function int(errors: string[], label: string, v: unknown, min: number, max: number, nullable = false): number | null {
  if ((v === "" || v === null || v === undefined) && nullable) return null;
  const n = typeof v === "string" ? Number(v.replace(/[,，]/g, "")) : v;
  if (typeof n !== "number" || !Number.isInteger(n) || n < min || n > max) {
    errors.push(`${label}は${min}〜${max}の整数で入力してください`);
    return null;
  }
  return n;
}

function bool(v: unknown): boolean {
  return v === true || v === "true" || v === "on";
}

function stages(errors: string[], label: string, v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  const out = [...new Set(v.map(Number))].filter((n) => Number.isInteger(n) && n >= 1 && n <= 10).sort();
  if (out.length !== v.length) errors.push(`${label}の値が不正です`);
  return out;
}

export function sanitizeCourse(input: Record<string, unknown>): Result<Record<string, unknown>> {
  const e: string[] = [];
  const data = {
    name: text(e, "講座名", input.name, 100, true),
    description: text(e, "説明", input.description, 2000),
    point_a: text(e, "A地点", input.point_a, 500),
    point_b: text(e, "B地点", input.point_b, 500),
    fee_text: text(e, "受講料", input.fee_text, 300),
    owner_name: text(e, "担当者", input.owner_name, 100),
    recommend_stages: stages(e, "おすすめ対象ステージ", input.recommend_stages),
    related_stages: stages(e, "関連講座として表示するステージ", input.related_stages),
    video_url: url(e, "紹介動画URL", input.video_url),
    detail_url: url(e, "講座詳細URL", input.detail_url),
    line_url: url(e, "公式LINE URL", input.line_url),
    apply_url: url(e, "申込みURL", input.apply_url),
    links_to_instructors: bool(input.links_to_instructors),
    is_published: bool(input.is_published),
    sort_order: int(e, "表示順", input.sort_order ?? 100, 0, 9999) ?? 100,
    image_url: url(e, "案内画像URL", input.image_url),
    next_step_title: text(e, "次のステップの見出し", input.next_step_title, 100),
    next_step_text: text(e, "次のステップの文章", input.next_step_text, 2000),
    catch_copy: text(e, "キャッチコピー", input.catch_copy, 200),
    start_label: text(e, "開始時期", input.start_label, 100),
    learnings: text(e, "講座で学べること", input.learnings, 2000),
    regular_price_text: text(e, "通常価格", input.regular_price_text, 50),
    sale_price_label: text(e, "特別価格の名前", input.sale_price_label, 50),
    sale_price_text: text(e, "特別価格", input.sale_price_text, 50),
    apply_label: text(e, "申込みボタンの文字", input.apply_label, 60),
    updated_at: new Date().toISOString(),
  };
  return e.length ? { ok: false, errors: e } : { ok: true, data };
}

export function sanitizeInstructor(input: Record<string, unknown>): Result<Record<string, unknown>> {
  const e: string[] = [];
  const tier = input.tier === "senior" ? "senior" : input.tier === "new" ? "new" : null;
  if (!tier) e.push("新米／先輩の区分を選んでください");
  const data = {
    name: text(e, "インストラクター名", input.name, 60, true),
    photo_url: url(e, "プロフィール写真URL", input.photo_url),
    bio: text(e, "自己紹介", input.bio, 2000),
    tier,
    fee_total: int(e, "半年間の受講料総額", input.fee_total, 0, 10_000_000, true),
    specialties: text(e, "得意分野", input.specialties, 300),
    area: text(e, "活動地域", input.area, 200),
    online: bool(input.online),
    schedule: text(e, "講座日程", input.schedule, 1000),
    line_url: url(e, "公式LINE URL", input.line_url),
    trial_url: url(e, "体験会申込みURL", input.trial_url),
    website_url: url(e, "ホームページ・ブログ URL", input.website_url),
    sns_url: url(e, "SNS URL", input.sns_url),
    recruiting: input.recruiting === "closed" ? "closed" : "open",
    hide_links_when_closed: bool(input.hide_links_when_closed),
    sort_order: int(e, "表示順", input.sort_order ?? 100, 0, 9999) ?? 100,
    is_published: bool(input.is_published),
    updated_at: new Date().toISOString(),
  };
  return e.length ? { ok: false, errors: e } : { ok: true, data };
}

export function sanitizeSettings(input: Record<string, unknown>): Result<Record<string, unknown>> {
  const e: string[] = [];
  const ga = text(e, "GA4 測定ID", input.ga4_id, 30);
  if (ga && !/^G-[A-Z0-9]{4,20}$/.test(ga)) e.push("GA4 測定IDは「G-」から始まる形式で入力してください");
  const px = text(e, "Meta ピクセルID", input.meta_pixel_id, 30);
  if (px && !/^\d{6,20}$/.test(px)) e.push("Meta ピクセルIDは数字のみで入力してください");
  const data = {
    app_title: text(e, "アプリタイトル", input.app_title, 60, true),
    catch_copy: text(e, "キャッチコピー", input.catch_copy, 100, true),
    sub_copy: text(e, "サブコピー", input.sub_copy, 200, true),
    operator_name: text(e, "運営者名", input.operator_name, 60),
    operator_title: text(e, "肩書き", input.operator_title, 120),
    operator_profile: text(e, "運営者プロフィール", input.operator_profile, 2000),
    operator_photo_url: url(e, "運営者写真URL", input.operator_photo_url),
    line_url: url(e, "公式LINE URL", input.line_url),
    booking_url: url(e, "体験会・個別相談の予約URL", input.booking_url),
    contact_url: url(e, "問い合わせURL", input.contact_url),
    privacy_policy: text(e, "プライバシーポリシー", input.privacy_policy, 20000),
    terms: text(e, "利用規約", input.terms, 20000),
    is_public: bool(input.is_public),
    ga4_id: ga,
    meta_pixel_id: px,
    retention_days: int(e, "保存期間（日）", input.retention_days, 30, 3650) ?? 730,
    instructor_order_mode: input.instructor_order_mode === "manual" ? "manual" : "random",
    updated_at: new Date().toISOString(),
  };
  return e.length ? { ok: false, errors: e } : { ok: true, data };
}

export function sanitizeMetric(input: Record<string, unknown>): Result<Record<string, unknown>> {
  const e: string[] = [];
  const m = typeof input.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(input.month) ? `${input.month}-01` : null;
  if (!m) e.push("対象月を YYYY-MM 形式で指定してください");
  const data = {
    month: m,
    line_friends: int(e, "LINE友だち登録数", input.line_friends, 0, 10_000_000, true),
    trial_bookings: int(e, "体験会予約数", input.trial_bookings, 0, 10_000_000, true),
    consultations: int(e, "個別相談数", input.consultations, 0, 10_000_000, true),
    contracts: int(e, "成約数", input.contracts, 0, 10_000_000, true),
    revenue: int(e, "売上（円）", input.revenue, 0, 100_000_000_000, true),
    note: text(e, "メモ", input.note, 500),
    updated_at: new Date().toISOString(),
  };
  return e.length ? { ok: false, errors: e } : { ok: true, data };
}

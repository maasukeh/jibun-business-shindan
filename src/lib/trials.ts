// 体験会：表示ラベルと入力検証（公開画面・管理画面・API共通）
import { cleanText } from "./validation";

export const FORMAT_LABEL = { online: "オンライン", offline: "対面", both: "オンライン・対面" } as const;
export const EVENT_STATUS_LABEL = { open: "受付中", closed: "受付終了", cancelled: "中止" } as const;
export const APP_STATUS_LABEL = {
  applied: "申込受付",
  confirmed: "参加確定（連絡済み）",
  attended: "参加済み",
  no_show: "欠席",
  cancelled: "キャンセル",
} as const;
export const OUTCOME_LABEL = { undecided: "未定", considering: "検討中", enrolled: "受講決定", declined: "見送り" } as const;
export const AGE_GROUPS = ["20代以下", "30代", "40代", "50代", "60代", "70代以上", "回答しない"] as const;

export type TrialFormat = keyof typeof FORMAT_LABEL;
export type EventStatus = keyof typeof EVENT_STATUS_LABEL;
export type AppStatus = keyof typeof APP_STATUS_LABEL;
export type Outcome = keyof typeof OUTCOME_LABEL;

export interface TrialEvent {
  id: string;
  instructor_id: string;
  title: string;
  starts_at: string;
  ends_at: string | null;
  format: TrialFormat;
  venue: string | null;
  capacity: number;
  fee_text: string | null;
  note: string | null;
  status: EventStatus;
  is_published: boolean;
}

export interface PublicTrialEvent {
  id: string;
  instructor_id: string;
  title: string;
  starts_at: string;
  ends_at: string | null;
  format: TrialFormat;
  venue: string | null;
  fee_text: string | null;
  note: string | null;
  seats_left: number;
}

type Result<T> = { ok: true; data: T } | { ok: false; errors: string[] };

/** 日本時間の "YYYY-MM-DDTHH:mm" を ISO 文字列へ */
export function jstLocalToIso(v: unknown): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const d = new Date(`${v}:00+09:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** ISO → 日本時間の "YYYY-MM-DDTHH:mm"（フォームの初期値用） */
export function isoToJstLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() + 9 * 3600e3);
  return d.toISOString().slice(0, 16);
}

const WEEK = ["日", "月", "火", "水", "木", "金", "土"];
/** 例：2027年1月16日（土）10:00〜11:30 */
export function formatEventTime(startIso: string, endIso?: string | null): string {
  const s = new Date(new Date(startIso).getTime() + 9 * 3600e3);
  const hm = (d: Date) => `${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  let out = `${s.getUTCFullYear()}年${s.getUTCMonth() + 1}月${s.getUTCDate()}日（${WEEK[s.getUTCDay()]}）${hm(s)}`;
  if (endIso) out += `〜${hm(new Date(new Date(endIso).getTime() + 9 * 3600e3))}`;
  return out;
}

function txt(e: string[], label: string, v: unknown, max: number, required = false) {
  const r = cleanText(v, max);
  if (r === "invalid") {
    e.push(`${label}は${max}文字以内で入力してください`);
    return null;
  }
  if (required && !r) e.push(`${label}を入力してください`);
  return r;
}

export function sanitizeTrialEvent(input: Record<string, unknown>): Result<Record<string, unknown>> {
  const e: string[] = [];
  const starts = jstLocalToIso(input.starts_at);
  if (!starts) e.push("開始日時を入力してください");
  const endsRaw = input.ends_at;
  const ends = endsRaw ? jstLocalToIso(endsRaw) : null;
  if (endsRaw && !ends) e.push("終了日時の形式が正しくありません");
  if (starts && ends && ends <= starts) e.push("終了日時は開始日時より後にしてください");
  const format = input.format === "offline" || input.format === "both" ? input.format : "online";
  const cap = Number(input.capacity);
  if (!Number.isInteger(cap) || cap < 1 || cap > 500) e.push("定員は1〜500の整数で入力してください");
  const status = input.status === "closed" || input.status === "cancelled" ? input.status : "open";
  const data = {
    title: txt(e, "体験会の名称", input.title, 80) ?? "体験会",
    starts_at: starts,
    ends_at: ends,
    format,
    venue: txt(e, "会場・開催方法", input.venue, 200),
    capacity: cap,
    fee_text: txt(e, "参加費", input.fee_text, 100),
    note: txt(e, "補足", input.note, 1000),
    status,
    is_published: input.is_published === true,
    updated_at: new Date().toISOString(),
  };
  return e.length ? { ok: false, errors: e } : { ok: true, data };
}

export interface ApplicationInput {
  name: string;
  email: string;
  phone: string;
  age_group: string | null;
  area: string | null;
  line_id: string | null;
  facebook_name: string | null;
  message: string | null;
  share_result: boolean;
}

export function sanitizeApplication(input: Record<string, unknown>): Result<ApplicationInput> {
  const e: string[] = [];
  // ボット対策：人には見えない入力欄に値が入っていたら拒否
  if (typeof input.website === "string" && input.website !== "") e.push("送信できませんでした");
  const name = txt(e, "お名前", input.name, 60, true);
  const email = typeof input.email === "string" ? input.email.trim() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) e.push("メールアドレスを正しく入力してください");
  const phone = typeof input.phone === "string" ? input.phone.trim().replace(/[－ー―‐]/g, "-").replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)) : "";
  if (!/^\+?[0-9-]{10,20}$/.test(phone)) e.push("電話番号を正しく入力してください（例：090-1234-5678）");
  const age = typeof input.age_group === "string" && (AGE_GROUPS as readonly string[]).includes(input.age_group) ? input.age_group : null;
  if (input.age_group && !age) e.push("年代を選び直してください");
  if (input.consent_privacy !== true) e.push("個人情報の取り扱いへの同意が必要です");
  const data: ApplicationInput = {
    name: name ?? "",
    email,
    phone,
    age_group: age,
    area: txt(e, "お住まいの地域", input.area, 60),
    line_id: txt(e, "LINE ID", input.line_id, 60),
    facebook_name: txt(e, "Facebookのお名前", input.facebook_name, 60),
    message: txt(e, "今のお悩み・相談したいこと", input.message, 1000),
    share_result: input.share_result === true,
  };
  return e.length ? { ok: false, errors: e } : { ok: true, data };
}

export function sanitizeApplicationUpdate(input: Record<string, unknown>): Result<Record<string, unknown>> {
  const e: string[] = [];
  const status = typeof input.status === "string" && input.status in APP_STATUS_LABEL ? input.status : null;
  const outcome = typeof input.outcome === "string" && input.outcome in OUTCOME_LABEL ? input.outcome : null;
  if (!status) e.push("参加状況を選んでください");
  if (!outcome) e.push("結果を選んでください");
  let follow: string | null = null;
  if (input.follow_up_on) {
    if (typeof input.follow_up_on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.follow_up_on)) follow = input.follow_up_on;
    else e.push("次回フォロー日の形式が正しくありません");
  }
  const data = {
    status,
    outcome,
    enrolled_course: txt(e, "受講する講座", input.enrolled_course, 100),
    client_profile: txt(e, "どんな方か", input.client_profile, 2000),
    result_note: txt(e, "結果・次の対応", input.result_note, 2000),
    follow_up_on: follow,
    updated_at: new Date().toISOString(),
  };
  return e.length ? { ok: false, errors: e } : { ok: true, data };
}

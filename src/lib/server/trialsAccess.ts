import "server-only";
import { isStaff, type AdminUser } from "./auth";
import { db, enc } from "./db";
import { isUuid } from "../validation";

/** インストラクターは自分のデータだけ。スタッフは全員分 */
export function scopeQuery(admin: AdminUser): string {
  return isStaff(admin) ? "" : `instructor_id=eq.${enc(admin.instructor_id ?? "00000000-0000-0000-0000-000000000000")}`;
}

export function canAccessInstructor(admin: AdminUser, instructorId: string): boolean {
  return isStaff(admin) || admin.instructor_id === instructorId;
}

/** 権限内のレコードだけを取得（範囲外・存在しない場合は null） */
export async function loadScoped<T extends { instructor_id: string }>(
  table: "trial_events" | "trial_applications",
  id: string,
  admin: AdminUser,
): Promise<T | null> {
  if (!isUuid(id)) return null;
  const rows = await db.select<T>(table, `select=*&id=eq.${enc(id)}`);
  const r = rows[0];
  return r && canAccessInstructor(admin, r.instructor_id) ? r : null;
}

export interface AppFilter {
  instructor?: string;
  event?: string;
  status?: string;
  outcome?: string;
  q?: string;
  from?: string;
  to?: string;
}

const KEYS = ["instructor", "event", "status", "outcome", "q", "from", "to"] as const;

export function readAppFilter(sp: URLSearchParams | Record<string, string | undefined>): AppFilter {
  const out: AppFilter = {};
  for (const k of KEYS) {
    const v = sp instanceof URLSearchParams ? sp.get(k) : sp[k];
    if (typeof v === "string" && v) out[k] = v.slice(0, 100);
  }
  return out;
}

export function appFilterSearch(f: AppFilter): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  return p.toString();
}

/** 申込一覧の PostgREST 条件（権限による絞り込みを必ず含める） */
export function appFilterQuery(f: AppFilter, admin: AdminUser): string {
  const parts: string[] = [];
  const scope = scopeQuery(admin);
  if (scope) parts.push(scope);
  else if (f.instructor && isUuid(f.instructor)) parts.push(`instructor_id=eq.${f.instructor}`);
  if (f.event && isUuid(f.event)) parts.push(`event_id=eq.${f.event}`);
  if (f.status && /^[a-z_]{1,20}$/.test(f.status)) parts.push(`status=eq.${f.status}`);
  if (f.outcome && /^[a-z_]{1,20}$/.test(f.outcome)) parts.push(`outcome=eq.${f.outcome}`);
  const D = /^\d{4}-\d{2}-\d{2}$/;
  if (f.from && D.test(f.from)) parts.push(`created_at=gte.${enc(`${f.from}T00:00:00+09:00`)}`);
  if (f.to && D.test(f.to)) {
    const d = new Date(`${f.to}T00:00:00+09:00`);
    d.setUTCDate(d.getUTCDate() + 1);
    parts.push(`created_at=lt.${enc(d.toISOString())}`);
  }
  if (f.q) {
    const s = f.q.replace(/[^\p{L}\p{N}@._\- ]/gu, "").slice(0, 50);
    if (s) parts.push(`or=(name.ilike.*${enc(s)}*,email.ilike.*${enc(s)}*,phone.ilike.*${enc(s)}*,area.ilike.*${enc(s)}*)`);
  }
  return parts.join("&");
}

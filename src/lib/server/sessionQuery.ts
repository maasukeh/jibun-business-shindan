import "server-only";
import { enc } from "./db";
import { isUuid } from "../validation";

export interface SessionFilter {
  from?: string; // YYYY-MM-DD（日本時間）
  to?: string; // YYYY-MM-DD（日本時間、当日を含む）
  stage?: string;
  version?: string;
  completed?: string; // "yes" | "no"
  source?: string;
  q?: string;
}

export function readFilter(sp: URLSearchParams | Record<string, string | string[] | undefined>): SessionFilter {
  const get = (k: string) => {
    const v = sp instanceof URLSearchParams ? sp.get(k) : sp[k];
    return typeof v === "string" ? v.slice(0, 100) : undefined;
  };
  return {
    from: get("from"),
    to: get("to"),
    stage: get("stage"),
    version: get("version"),
    completed: get("completed"),
    source: get("source"),
    q: get("q"),
  };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** PostgREST のフィルタ文字列に変換（値はすべて検証・エンコードする） */
export function filterToQuery(f: SessionFilter): string {
  const parts: string[] = [];
  if (f.from && DATE.test(f.from)) parts.push(`created_at=gte.${enc(`${f.from}T00:00:00+09:00`)}`);
  if (f.to && DATE.test(f.to)) {
    const d = new Date(`${f.to}T00:00:00+09:00`);
    d.setUTCDate(d.getUTCDate() + 1);
    parts.push(`created_at=lt.${enc(d.toISOString())}`);
  }
  if (f.stage && /^\d{1,2}$/.test(f.stage)) parts.push(`stage=eq.${f.stage}`);
  if (f.version && /^\d{1,9}$/.test(f.version)) parts.push(`version_id=eq.${f.version}`);
  if (f.completed === "yes") parts.push("completed=is.true");
  if (f.completed === "no") parts.push("completed=is.false");
  if (f.source && /^[\p{L}\p{N}_\-.~ ]{1,100}$/u.test(f.source)) parts.push(`source=eq.${enc(f.source)}`);
  if (f.q) {
    const q: string = f.q;
    if (isUuid(q)) parts.push(`id=eq.${q}`);
    else {
      const s = q.replace(/[^\p{L}\p{N}_\-. ]/gu, "").slice(0, 50);
      if (s) parts.push(`or=(source.ilike.*${enc(s)}*,utm_campaign.ilike.*${enc(s)}*,utm_source.ilike.*${enc(s)}*,referrer_host.ilike.*${enc(s)}*)`);
    }
  }
  return parts.join("&");
}

export function filterToSearch(f: SessionFilter): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  return p.toString();
}

import "server-only";
import { env, isDbConfigured, serviceAuthHeaders } from "./env";

// Supabase（PostgREST）への最小クライアント。service_role キーを使うためサーバー専用。
// 依存ライブラリを増やさないよう fetch のみで実装している。

export class DbError extends Error {
  constructor(message: string, public status: number, public detail?: unknown) {
    super(message);
  }
}

function headers(extra?: Record<string, string>): HeadersInit {
  return {
    ...serviceAuthHeaders(),
    "Content-Type": "application/json",
    ...extra,
  };
}

async function request<T>(path: string, init: RequestInit & { prefer?: string } = {}): Promise<T> {
  if (!isDbConfigured()) throw new DbError("database is not configured", 503);
  const { prefer, ...rest } = init;
  const res = await fetch(`${env.supabaseUrl}/rest/v1/${path}`, {
    ...rest,
    headers: headers(prefer ? { Prefer: prefer } : undefined),
    cache: "no-store",
  });
  const text = await res.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  if (!res.ok) {
    // 詳細はサーバーログのみに出し、利用者には返さない
    console.error("[db]", res.status, path.split("?")[0], body);
    throw new DbError("database request failed", res.status, body);
  }
  return body as T;
}

/** PostgREST のフィルタ値をエンコード */
export const enc = (v: string | number | boolean) => encodeURIComponent(String(v));

export const db = {
  select<T = Record<string, unknown>>(table: string, query = "select=*"): Promise<T[]> {
    return request<T[]>(`${table}?${query}`);
  },
  async selectWithCount<T = Record<string, unknown>>(
    table: string,
    query: string,
    from: number,
    to: number,
  ): Promise<{ rows: T[]; total: number }> {
    if (!isDbConfigured()) throw new DbError("database is not configured", 503);
    const res = await fetch(`${env.supabaseUrl}/rest/v1/${table}?${query}`, {
      headers: { ...(headers() as Record<string, string>), Prefer: "count=exact", Range: `${from}-${to}`, "Range-Unit": "items" },
      cache: "no-store",
    });
    if (!res.ok && res.status !== 416) {
      console.error("[db]", res.status, table, await res.text());
      throw new DbError("database request failed", res.status);
    }
    const rows = res.status === 416 ? [] : ((await res.json()) as T[]);
    const range = res.headers.get("content-range") || "*/0";
    const total = Number(range.split("/")[1]) || 0;
    return { rows, total };
  },
  insert<T = Record<string, unknown>>(table: string, row: object | object[]): Promise<T[]> {
    return request<T[]>(table, { method: "POST", body: JSON.stringify(row), prefer: "return=representation" });
  },
  upsert<T = Record<string, unknown>>(table: string, row: object | object[], onConflict: string): Promise<T[]> {
    return request<T[]>(`${table}?on_conflict=${enc(onConflict)}`, {
      method: "POST",
      body: JSON.stringify(row),
      prefer: "return=representation,resolution=merge-duplicates",
    });
  },
  update<T = Record<string, unknown>>(table: string, filter: string, patch: object): Promise<T[]> {
    if (!filter) throw new Error("update without filter is not allowed");
    return request<T[]>(`${table}?${filter}`, { method: "PATCH", body: JSON.stringify(patch), prefer: "return=representation" });
  },
  remove(table: string, filter: string): Promise<unknown> {
    if (!filter) throw new Error("delete without filter is not allowed");
    return request(`${table}?${filter}`, { method: "DELETE", prefer: "return=minimal" });
  },
  rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
    return request<T>(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) });
  },
};

/** Supabase Storage へ画像をアップロードし、公開URLを返す */
export async function uploadPublicImage(path: string, data: ArrayBuffer, contentType: string): Promise<string> {
  if (!isDbConfigured()) throw new DbError("database is not configured", 503);
  const res = await fetch(`${env.supabaseUrl}/storage/v1/object/public-images/${path}`, {
    method: "POST",
    headers: {
      ...serviceAuthHeaders(),
      "Content-Type": contentType,
      "x-upsert": "false",
      "cache-control": "31536000",
    },
    body: data,
  });
  if (!res.ok) {
    console.error("[storage]", res.status, await res.text());
    throw new DbError("upload failed", res.status);
  }
  return `${env.supabaseUrl}/storage/v1/object/public/public-images/${path}`;
}

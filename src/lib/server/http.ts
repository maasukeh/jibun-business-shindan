import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { db } from "./db";
import { env, isDbConfigured } from "./env";

export function json(data: unknown, status = 200, extra?: HeadersInit): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });
}

export const badRequest = (message = "入力内容を確認してください", errors?: string[]) =>
  json({ error: message, ...(errors ? { errors } : {}) }, 400);
export const tooMany = () => json({ error: "短時間に送信が集中しています。少し時間をおいてお試しください。" }, 429);
export const serverError = () => json({ error: "処理中にエラーが発生しました。時間をおいて再度お試しください。" }, 500);

export function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "unknown";
}

export function sha256(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

/** IPアドレスは保存せず、秘密値付きハッシュでのみ送信回数制限に使う */
export function ipKey(req: Request, scope: string): string {
  return `${scope}:${sha256(`${env.appSecret}|${clientIp(req)}`).slice(0, 32)}`;
}

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

/** 送信回数制限。DBが使えない場合は制限しない（診断自体は止めない） */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  if (!isDbConfigured()) return true;
  try {
    return await db.rpc<boolean>("hit_rate_limit", { p_key: key, p_limit: limit, p_window_seconds: windowSeconds });
  } catch {
    return true;
  }
}

/** JSON本文の読み取り（サイズ上限つき） */
export async function readJson(req: Request, maxBytes = 64 * 1024): Promise<Record<string, unknown> | null> {
  const len = Number(req.headers.get("content-length") || "0");
  if (len > maxBytes) return null;
  try {
    const text = await req.text();
    if (text.length > maxBytes) return null;
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** 状態を変更するリクエストが同一オリジンから来たか（CSRF対策） */
export function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function deviceOf(ua: string | null): "mobile" | "tablet" | "desktop" {
  const s = (ua || "").toLowerCase();
  if (/ipad|tablet|(android(?!.*mobile))/.test(s)) return "tablet";
  if (/mobi|iphone|android/.test(s)) return "mobile";
  return "desktop";
}

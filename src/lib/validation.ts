// 入力検証ユーティリティ（外部ライブラリ非依存・サーバー/クライアント共通）

/** 管理者が登録するリンク：https のみ許可（javascript: などは拒否）。空は null */
export function normalizeUrl(v: unknown): string | null | "invalid" {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string") return "invalid";
  const s = v.trim();
  if (s === "") return null;
  if (s.length > 2000) return "invalid";
  try {
    const u = new URL(s);
    if (u.protocol !== "https:") return "invalid";
    if (!u.hostname.includes(".")) return "invalid";
    return u.toString();
  } catch {
    return "invalid";
  }
}

export function cleanText(v: unknown, max: number): string | null | "invalid" {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string") return "invalid";
  // 制御文字（改行・タブ以外）を除去
  const s = v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  if (s === "") return null;
  if (s.length > max) return "invalid";
  return s;
}

export function isUuid(v: unknown): boolean {
  return typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
}

/** YouTube / Vimeo の URL を埋め込み用URLに変換。対応外は null（リンクボタンで表示） */
export function toEmbedUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "").replace(/^m\./, "");
    let id: string | null = null;
    if (host === "youtu.be") id = u.pathname.slice(1);
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      if (u.pathname === "/watch") id = u.searchParams.get("v");
      else if (u.pathname.startsWith("/embed/") || u.pathname.startsWith("/shorts/")) id = u.pathname.split("/")[2];
    }
    if (id && /^[A-Za-z0-9_-]{6,20}$/.test(id)) return `https://www.youtube-nocookie.com/embed/${id}`;
    if (host === "vimeo.com") {
      const vid = u.pathname.split("/").filter(Boolean)[0];
      if (vid && /^\d+$/.test(vid)) return `https://player.vimeo.com/video/${vid}`;
    }
  } catch {
    /* noop */
  }
  return null;
}

export function formatYen(n: number | null | undefined): string {
  if (n === null || n === undefined) return "";
  return `${n.toLocaleString("ja-JP")}円`;
}

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const;
export type Utm = Partial<Record<(typeof UTM_KEYS)[number], string>>;

export function pickUtm(params: URLSearchParams | Record<string, unknown>): Utm {
  const out: Utm = {};
  for (const k of UTM_KEYS) {
    const raw = params instanceof URLSearchParams ? params.get(k) : params[k];
    if (typeof raw === "string") {
      const s = raw.trim().slice(0, 100).replace(/[^\p{L}\p{N}_\-.~ ]/gu, "");
      if (s) out[k] = s;
    }
  }
  return out;
}

/** 流入元の分類（UTM優先、なければリファラーのドメイン） */
export function classifySource(utm: Utm, referrerHost: string | null): string {
  if (utm.utm_source) return utm.utm_source.toLowerCase();
  if (!referrerHost) return "direct";
  const h = referrerHost.toLowerCase();
  if (h.includes("line.me") || h.includes("line.naver")) return "line";
  if (h.includes("instagram")) return "instagram";
  if (h.includes("facebook") || h === "fb.com" || h.endsWith(".fb.com")) return "facebook";
  if (h.includes("youtube") || h === "youtu.be") return "youtube";
  if (h.includes("google")) return "google";
  if (h.includes("yahoo")) return "yahoo";
  if (h === "t.co" || h.includes("twitter") || h === "x.com") return "x";
  return h.slice(0, 100);
}

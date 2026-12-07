import "server-only";

// 環境変数はサーバー側でのみ参照する。未設定の外部連携は「未接続」として扱う。

export const env = {
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, ""),
  supabaseUrl: (process.env.SUPABASE_URL || "").replace(/\/$/, ""),
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY || "",
  supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
  appSecret: process.env.APP_SECRET || "",
};

export function isDbConfigured(): boolean {
  return Boolean(env.supabaseUrl && env.supabaseServiceKey);
}

export function isAuthConfigured(): boolean {
  return Boolean(env.supabaseUrl && env.supabaseAnonKey && env.supabaseServiceKey && env.appSecret.length >= 32);
}

/** 外部連携の接続状態（管理画面に表示。値は表示しない） */
export function integrationStatus() {
  return {
    database: isDbConfigured(),
    adminAuth: isAuthConfigured(),
    lineMessaging: Boolean(
      process.env.LINE_CHANNEL_ID && process.env.LINE_CHANNEL_SECRET && process.env.LINE_CHANNEL_ACCESS_TOKEN,
    ),
    lineLogin: Boolean(process.env.LINE_LOGIN_CHANNEL_ID && process.env.LINE_LOGIN_CHANNEL_SECRET),
  };
}

/**
 * service_role キーでの認証ヘッダー。
 * 新形式の Secret キー（sb_secret_…）は JWT ではないため apikey ヘッダーのみで送る。
 */
export function serviceAuthHeaders(): Record<string, string> {
  const k = env.supabaseServiceKey;
  return k.startsWith("sb_") ? { apikey: k } : { apikey: k, Authorization: `Bearer ${k}` };
}

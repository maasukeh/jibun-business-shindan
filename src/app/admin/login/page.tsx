import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/server/auth";
import { isAuthConfigured } from "@/lib/server/env";
import { LoginForm } from "@/components/admin/LoginForm";

export const metadata = { title: "管理者ログイン", robots: { index: false, follow: false } };

export default async function LoginPage() {
  const a = await getAdmin();
  if (a) redirect(a.role === "instructor" ? "/admin/trials" : "/admin");
  return (
    <div className="admin">
      <main className="container" style={{ maxWidth: 440 }}>
        <h1 style={{ fontSize: "1.4rem" }}>管理者ログイン</h1>
        {!isAuthConfigured() && (
          <p className="errors">
            管理者認証が未設定です。環境変数 SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY / APP_SECRET（32文字以上）を設定してください。
          </p>
        )}
        <LoginForm />
      </main>
    </div>
  );
}

import type { ReactNode } from "react";
import { requireAdminPage } from "@/lib/server/auth";
import { AdminNav, LogoutButton } from "@/components/admin/AdminNav";

export const metadata = { title: "管理画面", robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const admin = await requireAdminPage("/admin", { allowInstructor: true });
  return (
    <div className="admin">
      <header className="admin-top">
        <strong>自分ビジネス成長ステージ診断 管理画面</strong>
        <span style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <span className="muted">
            {admin.display_name || admin.email}（{admin.role === "owner" ? "オーナー" : admin.role === "editor" ? "編集者" : "インストラクター"}）
          </span>
          <a href="/" target="_blank" rel="noopener">
            公開画面を開く
          </a>
          <LogoutButton />
        </span>
      </header>
      <AdminNav role={admin.role} />
      <main className="admin-main">{children}</main>
    </div>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { adminFetch } from "./api";

type Role = "owner" | "editor" | "instructor";
const ITEMS: [string, string, Role[]][] = [
  ["/admin", "ダッシュボード", ["owner", "editor"]],
  ["/admin/trials", "体験会・申込者", ["owner", "editor", "instructor"]],
  ["/admin/my-profile", "わたしのプロフィール", ["instructor"]],
  ["/admin/diagnosis", "診断の質問・判定", ["owner", "editor"]],
  ["/admin/test", "診断テスト", ["owner", "editor"]],
  ["/admin/courses", "講座", ["owner", "editor"]],
  ["/admin/instructors", "インストラクター", ["owner", "editor"]],
  ["/admin/data", "診断データ", ["owner", "editor"]],
  ["/admin/metrics", "実績入力", ["owner", "editor"]],
  ["/admin/settings", "基本設定", ["owner", "editor"]],
  ["/admin/admins", "管理者", ["owner"]],
];

export function AdminNav({ role }: { role: Role }) {
  const path = usePathname();
  return (
    <nav className="admin-nav" aria-label="管理メニュー">
      {ITEMS.filter(([, , roles]) => roles.includes(role)).map(([href, label]) => {
        const active = href === "/admin" ? path === "/admin" : path.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined}>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function LogoutButton() {
  return (
    <button
      type="button"
      className="btn btn-ghost btn-inline"
      onClick={async () => {
        await adminFetch("/api/admin/logout", "POST");
        window.location.href = "/admin/login";
      }}
    >
      ログアウト
    </button>
  );
}

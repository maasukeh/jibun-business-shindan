import { requireOwnerPage } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { AdminsAdmin } from "@/components/admin/AdminsAdmin";

export default async function AdminsPage() {
  const me = await requireOwnerPage("/admin/admins");
  const [rows, instructors] = await Promise.all([
    db.select<any>("admin_users", "select=id,email,display_name,role,instructor_id,is_active,user_id,last_login_at&order=created_at.asc"),
    db.select<{ id: string; name: string }>("instructors", "select=id,name&order=sort_order.asc,name.asc"),
  ]);
  return (
    <div>
      <h1>管理者</h1>
      <p className="muted">管理者は複数登録できます。オーナーのみが管理者の追加・権限変更・無効化を行えます。インストラクターにログインを発行すると、そのインストラクターは自分の体験会日程・申込者・プロフィールだけを見て入力できます。</p>
      <AdminsAdmin rows={rows} selfId={me.id} instructors={instructors} />
    </div>
  );
}

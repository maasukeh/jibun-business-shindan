import { requireAdminPage } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { CoursesAdmin } from "@/components/admin/CoursesAdmin";

export default async function CoursesPage() {
  await requireAdminPage("/admin/courses");
  const items = await db.select("courses", "select=*&order=sort_order.asc,name.asc");
  return (
    <div>
      <h1>講座管理</h1>
      <p className="muted">
        「おすすめ講座として表示するステージ」に該当する診断結果に表示されます。URLが空欄のボタンは表示されません。存在しないURLや架空の申込み先は登録しないでください。
      </p>
      <CoursesAdmin items={items} />
    </div>
  );
}

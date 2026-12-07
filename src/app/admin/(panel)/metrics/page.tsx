import { requireAdminPage } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { MetricsAdmin } from "@/components/admin/MetricsAdmin";

export default async function MetricsPage() {
  await requireAdminPage("/admin/metrics");
  const rows = await db.select("manual_metrics", "select=*&order=month.desc");
  return (
    <div>
      <h1>実績入力</h1>
      <p className="muted">
        LINEの友だち登録人数・体験会予約人数・成約数・売上は、リンクのクリック数からは分かりません。外部サービスと正式に連携するまでは、ここに実数を入力した場合のみダッシュボードに表示します。
      </p>
      <MetricsAdmin rows={rows} />
    </div>
  );
}

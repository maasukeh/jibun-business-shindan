import { requireAdminPage } from "@/lib/server/auth";
import { getSettings } from "@/lib/server/data";
import { SettingsAdmin } from "@/components/admin/SettingsAdmin";

export default async function SettingsPage() {
  await requireAdminPage("/admin/settings");
  const s = await getSettings();
  return (
    <div>
      <h1>基本設定</h1>
      <p className="muted">
        初期のプライバシーポリシー・利用規約は下書きです。公開前に内容（制定日・お問い合わせ先・外部サービスの記載など）を必ずご確認ください。
      </p>
      <div className="card">
        <SettingsAdmin initial={{ ...s }} />
      </div>
    </div>
  );
}

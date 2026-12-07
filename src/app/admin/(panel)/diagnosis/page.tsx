import { requireAdminPage } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { DiagnosisEditor } from "@/components/admin/DiagnosisEditor";
import type { DiagnosisConfig } from "@/lib/diagnosis/types";

export default async function DiagnosisAdminPage() {
  await requireAdminPage("/admin/diagnosis");
  const versions = await db.select<{
    id: number;
    version_no: number;
    status: string;
    note: string | null;
    created_by: string | null;
    published_at: string | null;
    created_at: string;
    config: DiagnosisConfig;
  }>("diagnosis_versions", "select=*&order=version_no.desc&limit=30");
  const draft = versions.find((v) => v.status === "draft");
  const published = versions.find((v) => v.status === "published");
  if (!published) return <p className="errors">公開中の診断バージョンがありません。初期データ（supabase/seed.sql）を登録してください。</p>;
  return (
    <div>
      <h1>診断の質問・判定ルール</h1>
      <p className="muted">
        編集内容は「下書き」として保存され、「公開する」を押すまで診断には反映されません。公開すると新しいバージョンになり、過去の診断結果は変更されません。
      </p>
      <DiagnosisEditor
        initial={(draft ?? published).config}
        hasDraft={Boolean(draft)}
        publishedNo={published.version_no}
        versions={versions}
      />
    </div>
  );
}

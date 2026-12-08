import { requireAdminPage } from "@/lib/server/auth";
import { getPublicCourses } from "@/lib/server/data";
import { countPublishedInstructors, loadTestConfig } from "@/lib/server/testData";
import { DiagnosisTestRunner } from "@/components/admin/DiagnosisTestRunner";

export const metadata = { title: "診断テスト" };

export default async function DiagnosisTestPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdminPage("/admin/test");
  const sp = await searchParams;
  const [loaded, draft, courses, instructors] = await Promise.all([
    loadTestConfig(sp.v),
    loadTestConfig("draft"),
    getPublicCourses(),
    countPublishedInstructors(),
  ]);
  if (!loaded) return <p className="errors">公開中の診断バージョンがありません。</p>;
  return (
    <div>
      <h1>診断テスト</h1>
      <p className="muted">
        5つの成長ステージに対応したサンプル回答で、採点・判定・おすすめ講座の表示と、スマートフォン画面での表示を自動でチェックします。テストはこの画面の中だけで行い、データベースには記録しないため、本番の診断人数・集客データには含まれません。
      </p>
      <DiagnosisTestRunner
        key={loaded.version}
        config={loaded.config}
        versionLabel={loaded.label}
        version={loaded.version}
        hasDraft={draft?.version === "draft"}
        courses={courses}
        publishedInstructors={instructors}
      />
    </div>
  );
}

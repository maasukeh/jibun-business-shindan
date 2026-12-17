import { requireAdminPage } from "@/lib/server/auth";
import { getPublicCourses, getSettings, toPublicSettings } from "@/lib/server/data";
import { loadTestConfig } from "@/lib/server/testData";
import { PreviewResult } from "@/components/admin/PreviewResult";
import { SAMPLES, decodeAnswers, fitAnswers } from "@/lib/diagnosis/testSuite";

export const metadata = { title: "診断結果プレビュー", robots: { index: false, follow: false } };

// 管理者専用：サンプル回答（または指定した回答）で診断結果画面を表示する。記録は行わない。
export default async function PreviewPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdminPage("/admin/test");
  const sp = await searchParams;
  const [loaded, courses, settings] = await Promise.all([loadTestConfig(sp.v), getPublicCourses(), getSettings()]);
  if (!loaded) return <main className="container"><p>公開中の診断バージョンがありません。</p></main>;
  const sample = SAMPLES.find((s) => s.id === sp.sample) ?? SAMPLES[0];
  const base = sp.a ? decodeAnswers(sp.a) : sample.answers;
  const { answers } = fitAnswers(loaded.config, base);
  return (
    <div className="page theme-pastel">
    <main className="container">
      <PreviewResult
        config={loaded.config}
        answers={answers}
        courses={courses}
        settings={toPublicSettings(settings)}
        label={`${sp.a ? "指定した回答" : sample.title}／診断設定：${loaded.label}`}
      />
    </main>
    </div>
  );
}

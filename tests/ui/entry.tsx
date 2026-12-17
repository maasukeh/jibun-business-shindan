// ブラウザ実機テスト用の起動ファイル（Next.js サーバーなしで公開画面のクライアント部品を描画する）
import { createRoot } from "react-dom/client";
import { DiagnosisApp } from "../../src/components/DiagnosisApp";
import { InstructorList } from "../../src/components/InstructorList";
import { DEFAULT_CONFIG } from "../../src/lib/diagnosis/defaultConfig";
import type { PublicCourse } from "../../src/lib/types";
import { DiagnosisEditor } from "../../src/components/admin/DiagnosisEditor";
import { CoursesAdmin } from "../../src/components/admin/CoursesAdmin";
import { HBarList, TrendChart } from "../../src/components/admin/Charts";
import { DiagnosisTestRunner } from "../../src/components/admin/DiagnosisTestRunner";
import { PreviewResult } from "../../src/components/admin/PreviewResult";
import { SAMPLES, decodeAnswers, fitAnswers } from "../../src/lib/diagnosis/testSuite";

const calls: { path: string; body: unknown }[] = JSON.parse(sessionStorage.getItem("__calls") || "[]");
(window as any).__calls = calls;
window.fetch = (async (input: RequestInfo, init?: RequestInit) => {
  const path = String(input);
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  calls.push({ path, body });
  sessionStorage.setItem("__calls", JSON.stringify(calls));
  const data = path.endsWith("/start") ? { sessionId: "3f1e2d4c-1234-4abc-8def-1234567890ab", token: "tok" } : { ok: true };
  return new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;

const course = (id: string, name: string, rec: number[], rel: number[] = [], extra: Partial<PublicCourse> = {}): PublicCourse => ({
  id, name, description: "講座の説明文です。", point_a: null, point_b: null, fee_text: null, owner_name: "平野雅之",
  recommend_stages: rec, related_stages: rel, video_embed: null, has_video_link: false, has_detail: false, has_line: false, has_apply: false, links_to_instructors: false,
  featured: false, image_url: null, next_step_title: null, next_step_text: null, catch_copy: null, start_label: null, learnings: [],
  regular_price_text: null, sale_price_label: null, sale_price_text: null, apply_label: null, ...extra,
});
const courses: PublicCourse[] = [
  // 特集講座（supabase/migrations/0006_featured_course.sql と同じ内容）
  course("00000000-0000-4000-8000-000000000010", "AI×まーちゃん式 10万円商品作成講座", [2], [], {
    description: "知識を学ぶだけではなく、実践ワークを通じて自分の商品を具体化する講座です。\nやさしい自分ビジネスの教習所・中級編へ進む前の、商品づくりのステップとしてご案内しています。",
    has_apply: true, featured: true,
    image_url: (window as any).__featuredImage ?? null,
    next_step_title: "あなたにおすすめの次のステップ",
    next_step_text: "あなたはすでに、自分の商品を提供するための土台ができています。\n\n次のステップは、あなたの経験・知識・想いを、より深くお客様の役に立てる商品へと育てることです。\n\n「私に10万円の商品なんて作れるのかな？」\n\nそう思っていても大丈夫です。\n\nAIとまーちゃん式の商品づくりを組み合わせて、あなたらしい商品を一緒に考えていきましょう。",
    catch_copy: "あなたの経験が、誰かの未来を変える商品になる。",
    start_label: "2027年スタート！",
    learnings: ["自分の経験や強みの棚卸し", "10万円の商品を作るための考え方", "お客様のA地点とB地点の設定", "AIを活用した商品コンセプトの作成", "商品づくりに役立つプロンプトの考え方", "自分の商品に自信を持つためのマインド", "10万円商品のカリキュラム設計"],
    regular_price_text: "66,000円", sale_price_label: "今回のモニター価格", sale_price_text: "39,800円",
    apply_label: "モニター価格39,800円で申し込む",
  }),
  course("00000000-0000-4000-8000-000000000001", "やさしい自分ビジネスの教習所 初級編", [1], [], {
    owner_name: "初級編インストラクター", links_to_instructors: true,
    has_detail: false, point_a: "何から始めればよいかわからない", point_b: "毎月3万円の売上を安定して作る",
  }),
  course("00000000-0000-4000-8000-000000000002", "あなたの経験を10万円の商品に変える実践講座", [2]),
  course("00000000-0000-4000-8000-000000000003", "ビジネスマインド中級編", [3]),
  course("00000000-0000-4000-8000-000000000004", "商人の学校", [3], [4]),
  course("00000000-0000-4000-8000-000000000005", "30万円商品作成講座", [4]),
  course("00000000-0000-4000-8000-000000000006", "インストラクター養成", [], [4]),
  course("00000000-0000-4000-8000-000000000007", "年収1,000万円を目指す経営者育成プロジェクト", [5]),
];

const page = new URLSearchParams(location.search).get("page");
const root = createRoot(document.getElementById("root")!);
const previewSettings = {
  app_title: "自分ビジネス成長ステージ診断", catch_copy: "", sub_copy: "",
  operator_name: null, operator_title: null, operator_profile: null, operator_photo_url: null,
  has_line: true, has_booking: true, has_contact: false,
};
const money = new URLSearchParams(location.search).get("money") === "1" || sessionStorage.getItem("money") === "1";
if (money) sessionStorage.setItem("money", "1");
const testCourses = courses.map((c) => (c.id.endsWith("0001") ? { ...c, has_detail: false, links_to_instructors: true, description: money ? "受講料 66,000円" : c.description } : c));
if (location.pathname === "/admin/preview") {
  const sp = new URLSearchParams(location.search);
  const sample = SAMPLES.find((x) => x.id === sp.get("sample")) ?? SAMPLES[0];
  const cfg = (window as any).__cfg ?? DEFAULT_CONFIG;
  const { answers } = fitAnswers(cfg, sp.get("a") ? decodeAnswers(sp.get("a")) : sample.answers);
  root.render(<PreviewResult config={cfg} answers={answers} courses={testCourses} settings={previewSettings} label={sample.title} />);
} else if (page === "admin-test") {
  document.body.classList.add("admin");
  root.render(
    <DiagnosisTestRunner config={DEFAULT_CONFIG} versionLabel="公開中（v1）" version="published" hasDraft courses={testCourses} publishedInstructors={2} />,
  );
} else if (page === "admin-diagnosis") {
  document.body.classList.add("admin");
  root.render(
    <DiagnosisEditor
      initial={DEFAULT_CONFIG}
      hasDraft={false}
      publishedNo={1}
      versions={[{ id: 1, version_no: 1, status: "published", note: "初期設定", created_by: "seed", published_at: new Date().toISOString(), created_at: new Date().toISOString(), config: DEFAULT_CONFIG }]}
    />,
  );
} else if (page === "admin-courses") {
  document.body.classList.add("admin");
  root.render(
    <div>
      <CoursesAdmin items={courses.map((c) => ({ ...c, is_published: true, sort_order: 10, video_url: null, detail_url: null, line_url: null, apply_url: null }))} />
      <div className="card"><HBarList items={[{ label: "STAGE 1 可能性発見ステージ", value: 12, note: "40%" }, { label: "STAGE 2 商品づくりステージ", value: 6, note: "20%" }]} unit="人" /></div>
      <div className="card"><TrendChart data={Array.from({ length: 30 }, (_, i) => ({ label: `12/${i + 1}`, a: (i * 7) % 13, b: (i * 5) % 9 }))} /></div>
    </div>,
  );
} else if (page === "instructors") {
  root.render(
    <InstructorList
      randomOrder
      instructors={[
        { id: "a", name: "（テスト用ダミー）講師A", photo_url: null, bio: "テスト表示用の自己紹介です。", tier: "new", fee_total: 66000, specialties: "テスト", area: "テスト", online: true, schedule: "テスト日程", recruiting: "open", show_line: true, show_trial: true, events: [] },
        { id: "b", name: "（テスト用ダミー）講師B", photo_url: null, bio: null, tier: "senior", fee_total: 88000, specialties: null, area: null, online: false, schedule: null, recruiting: "closed", show_line: false, show_trial: false, events: [] },
      ]}
    />,
  );
} else {
  root.render(
    <DiagnosisApp
      versionId={1}
      offline={false}
      config={DEFAULT_CONFIG}
      courses={courses}
      settings={{
        app_title: "自分ビジネス成長ステージ診断",
        catch_copy: "今のあなたに必要な、次の一歩を見つけよう。",
        sub_copy: "15の質問から、自分ビジネスの現在地と、これから伸ばしていく力がわかります。",
        operator_name: null, operator_title: null, operator_profile: null, operator_photo_url: null,
        has_line: true, has_booking: true, has_contact: false,
      }}
    />,
  );
}

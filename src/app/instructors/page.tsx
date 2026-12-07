import { InstructorList } from "@/components/InstructorList";
import { ClosedNotice, PublicShell } from "@/components/PublicShell";
import { getPublicInstructors, getSettings } from "@/lib/server/data";

export const metadata = { title: "初級編インストラクター一覧" };

function shuffle<T>(a: T[]): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

export default async function InstructorsPage() {
  const [settings, list] = await Promise.all([getSettings(), getPublicInstructors()]);
  if (!settings.is_public) return <ClosedNotice title={settings.app_title} />;
  const random = settings.instructor_order_mode === "random";
  const instructors = random ? shuffle(list) : list;
  return (
    <PublicShell title={settings.app_title} wide contactHref={settings.contact_url ? "/r/contact/-" : null}>
      <h1>初級編インストラクター</h1>
      <p>
        やさしい自分ビジネスの教習所 初級編を担当するインストラクターです。プロフィールを比べて、あなたに合うインストラクターを選び、体験会にお申し込みください。
      </p>
      <div className="card card-soft small">
        受講料は<strong>半年間の受講料総額</strong>です（月額ではありません）。新米インストラクター：66,000円／先輩インストラクター：88,000円
      </div>
      {instructors.length > 0 ? (
        <InstructorList instructors={instructors} randomOrder={random} />
      ) : (
        <p className="card">インストラクターの情報は現在準備中です。</p>
      )}
      <p style={{ marginTop: 32 }}>
        <a href="/">← 診断結果に戻る</a>
      </p>
    </PublicShell>
  );
}

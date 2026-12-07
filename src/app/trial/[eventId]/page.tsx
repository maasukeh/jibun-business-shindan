import { PublicShell } from "@/components/PublicShell";
import { TrialApplyForm } from "@/components/TrialApplyForm";
import { getPublicInstructor, getSettings } from "@/lib/server/data";
import { db, enc } from "@/lib/server/db";
import { isDbConfigured } from "@/lib/server/env";
import { FORMAT_LABEL, formatEventTime } from "@/lib/trials";
import { isUuid } from "@/lib/validation";

export const metadata = { title: "体験会のお申し込み", robots: { index: false } };

export default async function TrialApplyPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const settings = await getSettings();
  let instructorId: string | null = null;
  if (isDbConfigured() && isUuid(eventId)) {
    const rows = await db.select<{ instructor_id: string }>("trial_events", `select=instructor_id&id=eq.${enc(eventId)}`).catch(() => []);
    instructorId = rows[0]?.instructor_id ?? null;
  }
  const ins = instructorId ? await getPublicInstructor(instructorId) : null;
  const ev = ins?.events.find((e) => e.id === eventId);
  return (
    <PublicShell title={settings.app_title} contactHref={settings.contact_url ? "/r/contact/-" : null}>
      <h1 style={{ fontSize: "1.4rem" }}>体験会のお申し込み</h1>
      {!settings.is_public || !ins || !ev ? (
        <div className="card">
          <p>この日程は、現在お申し込みを受け付けていません（受付終了・中止・開催済みの可能性があります）。</p>
          <a href="/instructors">インストラクター一覧へ</a>
        </div>
      ) : ev.seats_left <= 0 ? (
        <div className="card">
          <p>申し訳ありません。この日程は満席になりました。</p>
          <a href={`/instructors/${ins.id}#schedule`}>ほかの日程を見る</a>
        </div>
      ) : (
        <>
          <div className="card card-soft">
            <p style={{ margin: 0 }}>
              インストラクター：<strong>{ins.name}</strong>
            </p>
            <p style={{ margin: 0 }}>日時：{formatEventTime(ev.starts_at, ev.ends_at)}</p>
            <p style={{ margin: 0 }}>
              {ev.title}／{FORMAT_LABEL[ev.format]}
              {ev.venue ? `／${ev.venue}` : ""}
            </p>
            {ev.fee_text && <p style={{ margin: 0 }}>参加費：{ev.fee_text}</p>}
          </div>
          <TrialApplyForm eventId={ev.id} instructorName={ins.name} />
        </>
      )}
    </PublicShell>
  );
}

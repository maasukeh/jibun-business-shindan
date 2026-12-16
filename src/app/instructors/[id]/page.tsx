import { notFound } from "next/navigation";
import { ClosedNotice, PublicShell } from "@/components/PublicShell";
import { Sprout } from "@/components/Sprout";
import { getPublicInstructor, getSettings } from "@/lib/server/data";
import { TIER_LABEL } from "@/lib/types";
import { FORMAT_LABEL, formatEventTime } from "@/lib/trials";

export default async function InstructorProfile({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [settings, i] = await Promise.all([getSettings(), getPublicInstructor(id)]);
  if (!settings.is_public) return <ClosedNotice title={settings.app_title} />;
  if (!i) notFound();
  return (
    <PublicShell title={settings.app_title} contactHref={settings.contact_url ? "/r/contact/-" : null}>
      <p>
        <a href="/instructors">← インストラクター一覧へ</a>
      </p>
      <article className="card">
        <div className="instructor-head">
          {i.photo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={i.photo_url} alt={`${i.name}さんの写真`} className="avatar" style={{ width: 112, height: 112 }} />
          ) : (
            <div className="avatar" aria-hidden="true" style={{ width: 112, height: 112 }}>
              <Sprout size={56} />
            </div>
          )}
          <div>
            <h1 style={{ fontSize: "1.5rem", margin: 0 }}>{i.name}</h1>
            <span className={`tag ${i.tier === "senior" ? "tag-green" : "tag-pink"}`}>{TIER_LABEL[i.tier]}</span>{" "}
            {i.recruiting === "closed" ? <span className="tag tag-gray">募集停止中</span> : <span className="tag">募集中</span>}
          </div>
        </div>
        <dl className="dl">
          {i.specialties && (<><dt>得意分野</dt><dd>{i.specialties}</dd></>)}
          {i.area && (<><dt>活動地域</dt><dd>{i.area}</dd></>)}
          <dt>オンライン</dt>
          <dd>{i.online ? "対応" : "非対応"}</dd>
          {i.schedule && (<><dt>講座日程</dt><dd className="prose">{i.schedule}</dd></>)}
        </dl>
        {i.bio && <p className="prose">{i.bio}</p>}
        {(i.show_web || i.show_sns) && (
          <div className="link-row" style={{ marginTop: 12 }}>
            {i.show_web && (
              <a className="btn btn-secondary" href={`/r/instructor_web/${i.id}`} target="_blank" rel="noopener">
                ホームページを見る
              </a>
            )}
            {i.show_sns && (
              <a className="btn btn-secondary" href={`/r/instructor_sns/${i.id}`} target="_blank" rel="noopener">
                SNSを見る
              </a>
            )}
          </div>
        )}
      </article>

      <section className="section" id="schedule" aria-labelledby="schedule-title">
        <h2 className="section-title" id="schedule-title">体験会の日程</h2>
        {i.recruiting === "closed" ? (
          <p className="card">現在、新しい受講生の募集を停止しています。</p>
        ) : i.events.length === 0 ? (
          <p className="card">体験会の日程は準備中です。{i.show_line ? "公式LINEからお気軽にご相談ください。" : ""}</p>
        ) : (
          <div className="stack">
            {i.events.map((e) => (
              <div key={e.id} className="card" style={{ marginBottom: 0 }}>
                <p style={{ margin: 0, fontWeight: 700 }}>{formatEventTime(e.starts_at, e.ends_at)}</p>
                <p style={{ margin: "2px 0" }}>
                  {e.title}／{FORMAT_LABEL[e.format]}
                  {e.venue ? `／${e.venue}` : ""}
                </p>
                {e.note && <p className="small prose" style={{ margin: "4px 0 0" }}>{e.note}</p>}
                <div style={{ marginTop: 10 }}>
                  {e.seats_left > 0 ? (
                    <a className="btn btn-pink" href={`/trial/${e.id}`}>
                      この日程で申し込む（残り{e.seats_left}席）
                    </a>
                  ) : (
                    <p className="tag tag-gray" style={{ margin: 0 }}>満席</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        {i.show_line && (
          <a className="btn btn-line" style={{ marginTop: 16 }} href={`/r/instructor_line/${i.id}`} target="_blank" rel="noopener">
            公式LINEで相談する
          </a>
        )}
      </section>
    </PublicShell>
  );
}

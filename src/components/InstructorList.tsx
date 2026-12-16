"use client";

import { useEffect, useMemo, useState } from "react";
import type { PublicInstructor } from "@/lib/server/data";
import { TIER_LABEL } from "@/lib/types";
import { Sprout } from "./Sprout";
import { FORMAT_LABEL, formatEventTime } from "@/lib/trials";

type TierFilter = "all" | "new" | "senior";

export function InstructorList({ instructors, randomOrder }: { instructors: PublicInstructor[]; randomOrder: boolean }) {
  const [tier, setTier] = useState<TierFilter>("all");
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);
  const list = useMemo(
    () =>
      instructors.filter(
        (i) => (tier === "all" || i.tier === tier) && (!onlineOnly || i.online) && (!openOnly || i.recruiting === "open"),
      ),
    [instructors, tier, onlineOnly, openOnly],
  );
  const [session, setSession] = useState<string | null>(null);
  useEffect(() => setSession(readSession()), []);
  const href = (kind: string, id: string) => `/r/${kind}/${id}${session ? `?s=${encodeURIComponent(session)}` : ""}`;

  return (
    <div>
      <div className="filters" role="group" aria-label="絞り込み">
        {(["all", "new", "senior"] as const).map((t) => (
          <button key={t} type="button" className="chip" aria-pressed={tier === t} onClick={() => setTier(t)}>
            {t === "all" ? "すべて" : TIER_LABEL[t]}
          </button>
        ))}
        <button type="button" className="chip" aria-pressed={onlineOnly} onClick={() => setOnlineOnly((v) => !v)}>
          オンライン対応
        </button>
        <button type="button" className="chip" aria-pressed={openOnly} onClick={() => setOpenOnly((v) => !v)}>
          募集中のみ
        </button>
      </div>
      <p className="muted small" aria-live="polite">
        {list.length}名を表示しています
        {randomOrder ? "（表示順はアクセスごとに入れ替わります。特定の講師をおすすめするものではありません）" : ""}
      </p>
      <div className="instructor-grid">
        {list.map((i) => (
          <article key={i.id} className="card" aria-labelledby={`ins-${i.id}`}>
            <div className="instructor-head">
              {i.photo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={i.photo_url} alt={`${i.name}さんの写真`} className="avatar" loading="lazy" />
              ) : (
                <div className="avatar" aria-hidden="true">
                  <Sprout size={44} />
                </div>
              )}
              <div>
                <h2 id={`ins-${i.id}`} style={{ fontSize: "1.2rem", margin: 0 }}>
                  {i.name}
                </h2>
                <span className={`tag ${i.tier === "senior" ? "tag-green" : "tag-pink"}`}>{TIER_LABEL[i.tier]}</span>{" "}
                {i.recruiting === "closed" ? (
                  <span className="tag tag-gray">募集停止中</span>
                ) : (
                  <span className="tag">募集中</span>
                )}
              </div>
            </div>
            <dl className="dl">
              {i.specialties && (
                <>
                  <dt>得意分野</dt>
                  <dd>{i.specialties}</dd>
                </>
              )}
              {i.area && (
                <>
                  <dt>活動地域</dt>
                  <dd>{i.area}</dd>
                </>
              )}
              <dt>オンライン</dt>
              <dd>{i.online ? "対応" : "非対応"}</dd>
              {i.schedule && (
                <>
                  <dt>講座日程</dt>
                  <dd className="prose">{i.schedule}</dd>
                </>
              )}
            </dl>
            {i.bio && <p className="prose small">{i.bio.length > 120 ? `${i.bio.slice(0, 120)}…` : i.bio}</p>}
            {i.events.length > 0 && (
              <div className="card card-soft" style={{ padding: "12px 14px", margin: "8px 0 12px" }}>
                <strong>体験会の日程</strong>
                <ul style={{ margin: "4px 0 0", paddingLeft: "1.2em" }}>
                  {i.events.slice(0, 3).map((e) => (
                    <li key={e.id}>
                      {formatEventTime(e.starts_at, e.ends_at)}（{FORMAT_LABEL[e.format]}）
                      {e.seats_left > 0 ? `残り${e.seats_left}席` : "満席"}
                    </li>
                  ))}
                </ul>
                {i.events.length > 3 && <p className="small" style={{ margin: 0 }}>ほか{i.events.length - 3}件</p>}
              </div>
            )}
            <div className="stack">
              {i.events.some((e) => e.seats_left > 0) && (
                <a className="btn btn-pink" href={`/instructors/${i.id}#schedule`}>
                  {i.name}さんの体験会に申し込む
                </a>
              )}
              {!i.events.some((e) => e.seats_left > 0) && i.show_trial && (
                <a className="btn btn-pink" href={href("instructor_trial", i.id)} target="_blank" rel="noopener">
                  {i.name}さんの体験会に申し込む
                </a>
              )}
              {i.recruiting === "open" && !i.show_trial && !i.events.some((e) => e.seats_left > 0) && (
                <p className="muted small" style={{ margin: 0 }}>{i.events.length ? "現在の日程はすべて満席です。" : "体験会の日程は準備中です。"}</p>
              )}
              {i.recruiting === "closed" && (
                <p className="muted small" style={{ margin: 0 }}>現在、新しい受講生の募集を停止しています。</p>
              )}
              <a className="btn btn-secondary" href={`/instructors/${i.id}`}>
                プロフィールを詳しく見る
              </a>
              {i.show_line && (
                <a className="btn btn-line" href={href("instructor_line", i.id)} target="_blank" rel="noopener">
                  公式LINEで相談する
                </a>
              )}
              {(i.show_web || i.show_sns) && (
                <div className="link-row">
                  {i.show_web && (
                    <a className="btn btn-secondary" href={href("instructor_web", i.id)} target="_blank" rel="noopener">
                      ホームページを見る
                    </a>
                  )}
                  {i.show_sns && (
                    <a className="btn btn-secondary" href={href("instructor_sns", i.id)} target="_blank" rel="noopener">
                      SNSを見る
                    </a>
                  )}
                </div>
              )}
            </div>
          </article>
        ))}
      </div>
      {list.length === 0 && <p className="card">条件に合うインストラクターが見つかりませんでした。絞り込みを変更してください。</p>}
    </div>
  );
}

function readSession(): string | null {
  try {
    const s = JSON.parse(localStorage.getItem("jbs-diagnosis") || "null");
    return typeof s?.sessionId === "string" ? s.sessionId : null;
  } catch {
    return null;
  }
}

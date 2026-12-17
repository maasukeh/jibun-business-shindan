"use client";

import { useMemo, useState, type RefObject } from "react";
import type { Answers, DiagnosisConfig } from "@/lib/diagnosis/types";
import { diagnose, scoreFloorOf } from "@/lib/diagnosis/engine";
import type { PublicCourse, PublicSettings } from "@/lib/types";
import { AbilityBars, RadarChart } from "./RadarChart";
import { renderShareImage } from "./shareImage";
import { LeafDivider } from "./Sprout";

interface Props {
  headingRef: RefObject<HTMLHeadingElement | null>;
  config: DiagnosisConfig;
  answers: Answers;
  courses: PublicCourse[];
  settings: PublicSettings;
  sessionId: string | null;
  onReview: (questionId: string) => void;
  onRestart: () => void;
}

export function trackedHref(kind: string, id: string | null, sessionId: string | null) {
  const q = sessionId ? `?s=${encodeURIComponent(sessionId)}` : "";
  return `/r/${kind}/${id ?? "-"}${q}`;
}

export function ResultView({ headingRef, config, answers, courses, settings, sessionId, onReview, onRestart }: Props) {
  const result = useMemo(() => diagnose(config, answers), [config, answers]);
  const stage = config.stages.find((s) => s.stage === result.stage) ?? config.stages[0];
  const recommendedAll = courses.filter((c) => c.recommend_stages.includes(result.stage));
  // 「次のステップ」として大きく案内する講座（特集）と、通常の講座カード
  const featured = recommendedAll.filter((c) => c.featured);
  const recommended = recommendedAll.filter((c) => !c.featured);
  const related = courses.filter((c) => c.related_stages.includes(result.stage) && !recommended.includes(c));
  const totalStages = config.stages.length;
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const qNo = (id: string) => config.questions.filter((q) => q.published).findIndex((q) => q.id === id) + 1;

  const saveImage = async (mode: "save" | "share") => {
    setBusy(true);
    setShareMsg(null);
    try {
      const blob = await renderShareImage({
        appTitle: settings.app_title,
        stage: stage.stage,
        stageName: stage.name,
        totalStages,
        abilities: result.abilities.map((a) => ({ name: a.name, score: a.score })),
      });
      const file = new File([blob], "shindan-result.png", { type: "image/png" });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (mode === "share" && nav.share && nav.canShare?.({ files: [file] })) {
        await nav.share({ files: [file], title: settings.app_title });
        setShareMsg("共有画面を開きました。");
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "shindan-result.png";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        setShareMsg(
          mode === "share"
            ? "この端末では共有機能が使えないため、画像を保存しました。"
            : "画像を保存しました。スマートフォンで保存できない場合は、表示された画像を長押しして保存してください。",
        );
      }
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") setShareMsg("画像を作成できませんでした。画面のスクリーンショットをご利用ください。");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {/* 1〜3 ステージ番号・名称・メッセージ */}
      <section className="stage-hero" aria-labelledby="stage-name">
        <p className="muted small" style={{ margin: 0 }}>
          あなたの現在地は
        </p>
        <span className="stage-no">STAGE {stage.stage}</span>
        <div className="stage-steps" aria-label={`全${totalStages}段階中 ${stage.stage}段階目`}>
          {config.stages.map((s) => (
            <span key={s.stage} className={s.stage <= stage.stage ? "on" : ""} />
          ))}
        </div>
        <h1 className="stage-name" id="stage-name" ref={headingRef} tabIndex={-1}>
          {stage.name}
        </h1>
        <p className="message">{stage.message}</p>
        <p className="muted small" style={{ margin: 0 }}>
          成長ステージは人の優劣ではなく、今のあなたに合った次の一歩を考えるための目安です。
        </p>
      </section>

      {result.inconsistencies.length > 0 && (
        <section className="notice section" aria-labelledby="inconsistency">
          <h2 id="inconsistency" style={{ fontSize: "1.05rem" }}>
            回答を見直してみませんか？
          </h2>
          <ul style={{ paddingLeft: "1.2em" }}>
            {result.inconsistencies.map((i) => (
              <li key={i.id}>
                {i.message}
                <div className="btn-row" style={{ margin: "8px 0 4px", flexWrap: "wrap" }}>
                  {i.questionIds.map((qid) => (
                    <button key={qid} type="button" className="btn btn-secondary btn-inline" onClick={() => onReview(qid)}>
                      Q{qNo(qid)}を見直す
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          <p className="small" style={{ margin: 0 }}>
            このままでよい場合は、見直さずにお進みください。
          </p>
        </section>
      )}

      {/* 4〜5 レーダーチャート・点数と説明 */}
      <section className="section" aria-labelledby="abilities">
        <h2 className="section-title" id="abilities">
          6つのビジネス能力
        </h2>
        <div className="card">
          <RadarChart items={result.abilities.map((a) => ({ label: a.name, value: a.score }))} />
        </div>
        <div className="card">
          <AbilityBars items={result.abilities} />
          <p className="muted small" style={{ marginTop: 16, marginBottom: 0 }}>
            各能力は2つの質問の回答から、{scoreFloorOf(config)}〜100点で算出しています。
          </p>
        </div>
      </section>

      {/* 6 強み */}
      <section className="section" aria-labelledby="strengths">
        <h2 className="section-title" id="strengths">
          回答から見えるあなたの強み
        </h2>
        {result.strengths.length > 0 ? (
          <ul className="pill-list">
            {result.strengths.map((s) => (
              <li key={s.key}>
                <strong>{s.name}</strong>（{s.score}点）— {s.comment}
                <ul className="evidence">
                  {s.evidence.map((e) => (
                    <li key={e.questionId}>
                      「{e.questionText}」に「{e.answerLabel}」と回答
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        ) : (
          <p className="card">
            今回の回答では、強みとして表示できる項目（{config.strengthMinScore}点以上）はまだありません。どの力も、これから取り組みを重ねることで育てていけます。
          </p>
        )}
      </section>

      {/* 7 優先して育てたい力 */}
      <section className="section" aria-labelledby="growth">
        <h2 className="section-title" id="growth">
          優先して育てたい力
        </h2>
        {result.growthAreas.length > 0 ? (
          <ul className="pill-list">
            {result.growthAreas.map((g) => (
              <li key={g.key}>
                <strong>{g.name}</strong>（{g.score}点）— {g.comment}
                <p className="bar-desc" style={{ marginTop: 4 }}>
                  {g.description}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="card">今回の回答では、6つの力がいずれも高い水準です。強みを活かしながら次の段階に進みましょう。</p>
        )}
      </section>

      {/* 8 3つの行動 */}
      <section className="section" aria-labelledby="actions">
        <h2 className="section-title" id="actions">
          これから取り組みたい{stage.actions.length}つの行動
        </h2>
        <ol className="actions-list">
          {stage.actions.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ol>
        <div className="card card-pink" style={{ marginTop: 16 }}>
          <strong>目標</strong>
          <p style={{ margin: "4px 0 0" }}>{stage.goal}</p>
          {stage.note && (
            <p className="small" style={{ margin: "8px 0 0" }}>
              ※ {stage.note}
            </p>
          )}
        </div>
      </section>

      <LeafDivider />

      {/* 特集講座：あなたにおすすめの次のステップ */}
      {featured.map((c) => (
        <FeaturedCourse key={c.id} c={c} sessionId={sessionId} />
      ))}

      {/* 9〜11 おすすめ講座・理由・詳細ボタン */}
      <section className="section" aria-labelledby="courses">
        <h2 className="section-title" id="courses">
          あなたにおすすめの講座
        </h2>
        <div className="card card-soft">
          <strong>おすすめする理由</strong>
          <p style={{ margin: "4px 0 8px" }}>
            {result.matchedRuleDescription}今の段階で取り組みたい「{stage.actions[0]}」などの行動に、順を追って取り組める内容です。
          </p>
          {result.ruleEvidence.length > 0 && (
            <ul className="evidence">
              {result.ruleEvidence.map((e) => (
                <li key={e.questionId}>
                  Q{qNo(e.questionId)}「{e.questionText}」→「{e.answerLabel}」
                </li>
              ))}
            </ul>
          )}
        </div>
        {stage.extra && <p className="center"><span className="tag tag-pink">{stage.extra}</span></p>}
        {recommendedAll.length === 0 && <p className="card">講座のご案内は準備中です。</p>}
        {recommended.map((c) => (
          <CourseCard key={c.id} c={c} sessionId={sessionId} />
        ))}
        {stage.showInstructors && !recommended.some((c) => c.links_to_instructors) && (
          <div className="card">
            <h3>初級編インストラクターを選ぶ</h3>
            <p>
              やさしい自分ビジネスの教習所 初級編は、新米インストラクター・先輩インストラクターが担当します。プロフィールを比べて、ご自身に合う講師を選べます。
            </p>
            <a className="btn btn-primary" href={trackedHref("instructor_list", null, sessionId)}>
              インストラクター一覧を見る
            </a>
          </div>
        )}
        {related.length > 0 && (
          <>
            <h3 style={{ marginTop: 28 }}>関連講座</h3>
            {related.map((c) => (
              <CourseCard key={c.id} c={c} sessionId={sessionId} related />
            ))}
          </>
        )}
      </section>

      {/* 12〜13 LINE・予約（登録は任意） */}
      {(settings.has_line || settings.has_booking) && (
        <section className="section" aria-labelledby="next-step">
          <h2 className="section-title" id="next-step">
            次の一歩を相談したい方へ
          </h2>
          <div className="stack">
            {settings.has_line && (
              <a className="btn btn-line" href={trackedHref("line", null, sessionId)} target="_blank" rel="noopener">
                公式LINEに登録する
              </a>
            )}
            {settings.has_booking && (
              <a className="btn btn-pink" href={trackedHref("booking", null, sessionId)} target="_blank" rel="noopener">
                体験会・個別相談を予約する
              </a>
            )}
          </div>
          <p className="muted small" style={{ marginTop: 10 }}>
            登録や予約は任意です。登録しなくても、この診断結果はいつでもご覧いただけます。
          </p>
        </section>
      )}

      {/* 14 画像保存・共有 */}
      <section className="section" aria-labelledby="share">
        <h2 className="section-title" id="share">
          結果を保存・共有する
        </h2>
        <p className="small">
          画像には、ステージ名と6つの能力の点数だけが入ります。お名前・売上金額・回答の内容は含まれません。
        </p>
        <div className="btn-row">
          <button type="button" className="btn btn-secondary" onClick={() => saveImage("save")} disabled={busy}>
            画像を保存
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => saveImage("share")} disabled={busy}>
            共有する
          </button>
        </div>
        {shareMsg && (
          <p className="small" role="status" style={{ marginTop: 8 }}>
            {shareMsg}
          </p>
        )}
      </section>

      {/* 15 もう一度診断 */}
      <section className="section">
        <button type="button" className="btn btn-ghost" onClick={onRestart}>
          もう一度診断する
        </button>
      </section>

      <p className="disclaimer">
        この診断は、ご自身の回答を整理するためのものです。科学的に検証された能力検査や、売上・収入の予測ではありません。表示している目標は取り組みの目安であり、成果を保証するものではありません。成長ステージの判定条件は、今後の運用を通じて見直すことがあります。
      </p>
    </div>
  );
}

function FeaturedCourse({ c, sessionId }: { c: PublicCourse; sessionId: string | null }) {
  const hid = `featured-${c.id}`;
  return (
    <section className="section featured" aria-labelledby={hid}>
      <h2 className="section-title" id={hid}>
        {c.next_step_title?.trim() || "あなたにおすすめの次のステップ"}
      </h2>
      <div className="card featured-intro">
        {(c.next_step_text ?? "")
          .split(/\n{2,}/)
          .map((para) => para.trim())
          .filter(Boolean)
          .map((para, i) =>
            /^「.*」$/.test(para) ? (
              <p key={i} className="featured-quote">{para}</p>
            ) : (
              <p key={i}>{para}</p>
            ),
          )}
      </div>
      <article className="card featured-course" aria-label={c.name}>
        {c.image_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="featured-image" src={c.image_url} alt={`${c.name}のご案内`} loading="lazy" />
        )}
        {c.start_label && <p className="featured-start">{c.start_label}</p>}
        <h3 className="featured-name">
          {c.name.split(/[ 　](.*)/s).filter(Boolean).map((part, i, arr) => (
            <span key={i} style={{ display: "block" }}>
              {part}
              {i < arr.length - 1 ? " " : ""}
            </span>
          ))}
        </h3>
        {c.catch_copy && <p className="featured-catch">{c.catch_copy}</p>}
        {c.learnings.length > 0 && (
          <div className="featured-learn">
            <h4>講座で学べること</h4>
            <ul>
              {c.learnings.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </div>
        )}
        {c.description && <p className="prose">{c.description}</p>}
        {c.owner_name && <p className="muted small">担当：{c.owner_name}</p>}
        {c.sale_price_text && (
          <div className="course-price" data-price-ok="">
            <p className="course-price-title">受講料</p>
            {c.regular_price_text && (
              <p className="course-price-regular">
                通常価格 <s aria-label={`通常価格 ${c.regular_price_text}`}>{c.regular_price_text}</s>
              </p>
            )}
            <p className="course-price-sale">
              <span className="course-price-label">{c.sale_price_label || "特別価格"}</span>
              <strong>{c.sale_price_text}</strong>
            </p>
          </div>
        )}
        <div className="stack">
          {c.has_apply && (
            <a className="btn btn-apply" data-price-ok="" href={trackedHref("course_apply", c.id, sessionId)} target="_blank" rel="noopener">
              {c.apply_label?.trim() || "この講座に申し込む"}
            </a>
          )}
          {c.has_apply && (
            <p className="small muted" style={{ margin: 0 }}>
              お申し込みフォームが開きます。フォームの送信後に、お支払い方法のご案内があります。
            </p>
          )}
          {c.has_detail && (
            <a className="btn btn-secondary" href={trackedHref("course_detail", c.id, sessionId)} target="_blank" rel="noopener">
              講座を詳しく見る
            </a>
          )}
          {c.has_video_link && (
            <a className="btn btn-secondary" href={trackedHref("course_video", c.id, sessionId)} target="_blank" rel="noopener">
              紹介動画を見る
            </a>
          )}
          {c.has_line && (
            <a className="btn btn-line" href={trackedHref("course_line", c.id, sessionId)} target="_blank" rel="noopener">
              この講座の公式LINE
            </a>
          )}
        </div>
      </article>
    </section>
  );
}

function CourseCard({ c, sessionId, related }: { c: PublicCourse; sessionId: string | null; related?: boolean }) {
  return (
    <article className={`card course${related ? " course-related" : ""}`}>
      <h3>{c.name}</h3>
      {c.owner_name && <p className="muted small" style={{ marginTop: -6 }}>担当：{c.owner_name}</p>}
      {c.description && <p className="prose">{c.description}</p>}
      {(c.point_a || c.point_b) && (
        <div className="ab">
          {c.point_a && (
            <div>
              <strong>受講前（A地点）</strong>
              {c.point_a}
            </div>
          )}
          {c.point_b && (
            <div>
              <strong>目指す姿（B地点）</strong>
              {c.point_b}
            </div>
          )}
        </div>
      )}
      {c.video_embed && (
        <div className="video">
          <iframe
            src={c.video_embed}
            title={`${c.name} 紹介動画`}
            loading="lazy"
            allow="encrypted-media; picture-in-picture"
            allowFullScreen
          />
        </div>
      )}
      <div className="stack">
        {c.links_to_instructors && (
          <>
            <p className="small" style={{ margin: 0 }}>
              インストラクターのプロフィールを比べて、気になる方の体験会にお申し込みいただけます。
            </p>
            <a className="btn btn-pink" href={trackedHref("instructor_list", null, sessionId)}>
              インストラクターを選んで体験会に申し込む
            </a>
          </>
        )}
        {c.has_detail && (
          <a className="btn btn-primary" href={trackedHref("course_detail", c.id, sessionId)} target="_blank" rel="noopener">
            講座を詳しく見る
          </a>
        )}
        {c.has_video_link && (
          <a className="btn btn-secondary" href={trackedHref("course_video", c.id, sessionId)} target="_blank" rel="noopener">
            紹介動画を見る
          </a>
        )}
        {c.has_line && (
          <a className="btn btn-line" href={trackedHref("course_line", c.id, sessionId)} target="_blank" rel="noopener">
            この講座の公式LINE
          </a>
        )}
        {c.has_apply && (
          <a className="btn btn-pink" href={trackedHref("course_apply", c.id, sessionId)} target="_blank" rel="noopener">
            申込みページへ
          </a>
        )}
      </div>
    </article>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Answers, DiagnosisConfig } from "@/lib/diagnosis/types";
import { diagnose, isComplete, publishedQuestions, sanitizeAnswers } from "@/lib/diagnosis/engine";
import type { PublicCourse, PublicSettings } from "@/lib/types";
import { Sprout } from "./Sprout";
import { ResultView } from "./ResultView";

const STORAGE_KEY = "jbs-diagnosis";

type View = "intro" | "question" | "result";

interface Saved {
  v: number; // 診断バージョンID
  answers: Answers;
  index: number;
  view: View;
  sessionId: string | null;
  token: string | null;
  reviewing: boolean;
}

export interface DiagnosisAppProps {
  versionId: number;
  offline: boolean;
  config: DiagnosisConfig;
  courses: PublicCourse[];
  settings: PublicSettings;
}

function load(versionId: number): Saved | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Saved;
    if (!s || s.v !== versionId || typeof s.answers !== "object") return null;
    return s;
  } catch {
    return null;
  }
}

function save(s: Saved) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* プライベートブラウズ等で保存できない場合も診断は続けられる */
  }
}

function ga(event: string, params?: Record<string, string | number>) {
  const w = window as unknown as { gtag?: (...a: unknown[]) => void; fbq?: (...a: unknown[]) => void };
  try {
    w.gtag?.("event", event, params ?? {});
    if (event === "diagnosis_complete") w.fbq?.("trackCustom", "DiagnosisComplete", params ?? {});
  } catch {
    /* noop */
  }
}

async function post(path: string, body: unknown) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

export function DiagnosisApp({ versionId, offline, config, courses, settings }: DiagnosisAppProps) {
  const questions = useMemo(() => publishedQuestions(config), [config]);
  const [state, setState] = useState<Saved>({
    v: versionId,
    answers: {},
    index: 0,
    view: "intro",
    sessionId: null,
    token: null,
    reviewing: false,
  });
  const [hydrated, setHydrated] = useState(false);
  const [hasSaved, setHasSaved] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const advanceTimer = useRef<number | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  // 再読み込み時の復元
  useEffect(() => {
    const s = load(versionId);
    if (s) {
      const answers = sanitizeAnswers(config, s.answers);
      const index = Math.min(Math.max(0, s.index | 0), questions.length - 1);
      const view: View = s.view === "result" && !isComplete(config, answers) ? "question" : s.view;
      if (view === "intro") setHasSaved(Object.keys(answers).length > 0);
      setState({ ...s, answers, index, view });
    } else {
      try {
        if (localStorage.getItem(STORAGE_KEY)) {
          localStorage.removeItem(STORAGE_KEY);
          setNotice("診断の内容が更新されたため、最初からのご回答をお願いしています。");
        }
      } catch {
        /* noop */
      }
    }
    setHydrated(true);
  }, [versionId, config, questions.length]);

  useEffect(() => {
    if (hydrated) save(state);
  }, [state, hydrated]);

  // 画面切り替え時は先頭へ移動し、見出しにフォーカス（読み上げ対応）
  useEffect(() => {
    if (!hydrated) return;
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [state.view, state.index, hydrated]);

  const update = useCallback((patch: Partial<Saved>) => setState((s) => ({ ...s, ...patch })), []);

  const reportProgress = useCallback(
    (reached: number) => {
      const s = stateRef.current;
      if (offline || !s.sessionId || !s.token) return;
      post("/api/diagnosis/progress", { sessionId: s.sessionId, token: s.token, reached }).catch(() => {});
    },
    [offline],
  );

  const createSession = useCallback(async () => {
    if (offline) return;
    try {
      const params = new URLSearchParams(window.location.search);
      const utm: Record<string, string> = {};
      params.forEach((v, k) => {
        if (k.startsWith("utm_")) utm[k] = v;
      });
      const { status, data } = await post("/api/diagnosis/start", { versionId, utm, referrer: document.referrer });
      if (status === 409 && data.reload) {
        try {
          localStorage.removeItem(STORAGE_KEY);
        } catch {
          /* noop */
        }
        window.location.reload();
        return;
      }
      if (data.sessionId && data.token) setState((s) => ({ ...s, sessionId: data.sessionId, token: data.token }));
    } catch {
      /* 計測に失敗しても診断は続けられる */
    }
  }, [offline, versionId]);

  const start = () => {
    setNotice(null);
    setHasSaved(false);
    setState({ v: versionId, answers: {}, index: 0, view: "question", sessionId: null, token: null, reviewing: false });
    ga("diagnosis_start");
    void createSession();
  };

  const resume = () => {
    setHasSaved(false);
    const firstUnanswered = questions.findIndex((q) => state.answers[q.id] === undefined);
    update({ view: "question", index: firstUnanswered === -1 ? questions.length - 1 : firstUnanswered });
    if (!state.sessionId) void createSession();
  };

  const finish = useCallback(
    (answers: Answers) => {
      update({ view: "result", reviewing: false });
      const r = diagnose(config, answers);
      ga("diagnosis_complete", { stage: r.stage });
      const s = stateRef.current;
      if (!offline && s.sessionId && s.token) {
        post("/api/diagnosis/complete", { sessionId: s.sessionId, token: s.token, answers }).catch(() => {});
      }
    },
    [config, offline, update],
  );

  const q = questions[state.index];
  const current = q ? state.answers[q.id] : undefined;
  const isLast = state.index === questions.length - 1;
  const answeredCount = questions.filter((x) => state.answers[x.id] !== undefined).length;

  const choose = (value: number) => {
    if (!q) return;
    const wasUnanswered = state.answers[q.id] === undefined;
    const answers = { ...state.answers, [q.id]: value };
    update({ answers });
    if (wasUnanswered) reportProgress(state.index + 1);
    if (advanceTimer.current) window.clearTimeout(advanceTimer.current);
    // 初めて回答した質問は自動で次へ（見直し中・最後の質問は自動で進めない）
    if (wasUnanswered && !isLast && !state.reviewing) {
      advanceTimer.current = window.setTimeout(() => {
        setState((s) => (s.view === "question" && s.index === state.index ? { ...s, index: s.index + 1 } : s));
      }, 280);
    }
  };

  const next = () => {
    if (current === undefined) return;
    if (isLast) {
      if (isComplete(config, state.answers)) finish(state.answers);
      else {
        const first = questions.findIndex((x) => state.answers[x.id] === undefined);
        update({ index: first });
      }
      return;
    }
    update({ index: state.index + 1 });
  };

  const back = () => {
    if (advanceTimer.current) window.clearTimeout(advanceTimer.current);
    if (state.index === 0) update({ view: "intro" });
    else update({ index: state.index - 1 });
  };

  const restart = () => {
    if (!window.confirm("回答をすべて消去して、最初から診断しますか？")) return;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* noop */
    }
    setState({ v: versionId, answers: {}, index: 0, view: "intro", sessionId: null, token: null, reviewing: false });
  };

  const reviewQuestion = (questionId: string) => {
    const idx = questions.findIndex((x) => x.id === questionId);
    if (idx >= 0) update({ view: "question", index: idx, reviewing: true });
  };

  // ───── 結果
  if (hydrated && state.view === "result" && isComplete(config, state.answers)) {
    return (
      <ResultView
        headingRef={headingRef}
        config={config}
        answers={state.answers}
        courses={courses}
        settings={settings}
        sessionId={state.sessionId}
        onReview={reviewQuestion}
        onRestart={restart}
      />
    );
  }

  // ───── 質問
  if (hydrated && state.view === "question" && q) {
    const pct = Math.round((answeredCount / questions.length) * 100);
    return (
      <div>
        <div className="progress-wrap">
          <div className="progress-label">
            <span>
              質問 {state.index + 1} / {questions.length}
            </span>
            <span>回答済み {answeredCount}問</span>
          </div>
          <div
            className="progress"
            role="progressbar"
            aria-label="回答の進み具合"
            aria-valuemin={0}
            aria-valuemax={questions.length}
            aria-valuenow={answeredCount}
          >
            <span style={{ width: `${pct}%` }} />
          </div>
        </div>

        <p className="q-number">Q{state.index + 1}.</p>
        <h1 className="q-text" ref={headingRef} tabIndex={-1} id="q-heading">
          {q.text}
        </h1>
        {q.help && <p className="muted">{q.help}</p>}

        <div className="options" role="radiogroup" aria-labelledby="q-heading">
          {q.options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={current === o.value}
              className="option"
              onClick={() => choose(o.value)}
            >
              <span className="mark" aria-hidden="true" />
              <span>{o.label}</span>
            </button>
          ))}
        </div>

        {current === undefined && (
          <p className="muted center" aria-live="polite">
            いずれか1つを選んでください
          </p>
        )}

        <div className="stack">
          {state.reviewing && isComplete(config, state.answers) ? (
            <button type="button" className="btn btn-primary" onClick={() => finish(state.answers)}>
              この回答で結果を見る
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={next}
              disabled={current === undefined}
              aria-disabled={current === undefined}
            >
              {isLast ? "結果を見る" : "次へ"}
            </button>
          )}
          <div className="btn-row">
            <button type="button" className="btn btn-secondary" onClick={back}>
              {state.index === 0 ? "トップへ戻る" : "前の質問へ戻る"}
            </button>
            {state.reviewing && !isLast && current !== undefined && (
              <button type="button" className="btn btn-ghost" onClick={next}>
                次の質問を見る
              </button>
            )}
          </div>
        </div>
        <p className="muted small center" style={{ marginTop: 24 }}>
          回答はこの端末に一時保存されます。ページを閉じても続きから再開できます。
        </p>
      </div>
    );
  }

  // ───── トップ（診断前）
  return (
    <div>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <div className="hero">
        <Sprout size={72} />
        <h1 className="hero-title" ref={headingRef} tabIndex={-1}>
          {settings.app_title}
        </h1>
        <p className="hero-catch">{settings.catch_copy}</p>
        <p className="muted">{settings.sub_copy}</p>
      </div>

      <ul className="worries">
        <li>{"「何か始めたいけれど、\n何から始めたらいいの？」"}</li>
        <li>{"「自分の商品はあるけれど、\nなかなか売上が安定しない……」"}</li>
        <li>{"「もっと自分の可能性を広げてみたい！」"}</li>
      </ul>

      <div className="center">
        <p style={{ fontFamily: "var(--font-serif)", fontSize: "1.15rem" }}>そんなあなたへ。</p>
        <p>
          15の質問から、
          <br />
          あなたのビジネスの現在地と、
          <br />
          これから取り組むことが見えてきます。
        </p>
      </div>

      <div className="badges" aria-label="診断の概要">
        <span className="badge">料金：無料</span>
        <span className="badge">所要時間：目安3分</span>
        <span className="badge">お名前の入力なし</span>
      </div>

      <div className="stack">
        {hasSaved ? (
          <>
            <button type="button" className="btn btn-primary" onClick={resume}>
              前回の続きから再開する
            </button>
            <button type="button" className="btn btn-secondary" onClick={start}>
              最初から診断する
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-primary" onClick={start} disabled={!hydrated}>
            無料で診断する
          </button>
        )}
      </div>

      <div className="card" style={{ marginTop: 28 }}>
        <h2 className="section-title" style={{ fontSize: "1.05rem" }}>
          ご利用の前に
        </h2>
        <ul className="small" style={{ paddingLeft: "1.2em", margin: 0 }}>
          <li>この診断は、ご自身の回答を整理するためのものです。科学的に検証された能力検査や、売上・収入の予測ではありません。</li>
          <li>
            回答と診断結果は、お名前などの個人情報とは結びつけずに匿名で記録し、診断内容・講座のご案内の改善や事業改善のための統計に利用します。
          </li>
          <li>公式LINEへの登録をしなくても、診断結果はすべてご覧いただけます。</li>
          <li>
            詳しくは<a href="/privacy">プライバシーポリシー</a>をご確認ください。
          </li>
        </ul>
      </div>
    </div>
  );
}

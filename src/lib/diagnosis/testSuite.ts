// 診断テスト：5つの成長ステージに対応したサンプル回答で、採点・判定・おすすめ講座を自動チェックする。
// 画面上でのみ計算し、データベースには一切記録しない（本番の診断人数・集客データに含まれない）。
import type { Answers, DiagnosisConfig, DiagnosisResult } from "./types";
import { DEFAULT_SCORE_FLOOR } from "./types";
import { diagnose, publishedQuestions } from "./engine";
import { validateConfig } from "./validateConfig";
import type { PublicCourse } from "../types";

export type Level = "ok" | "warn" | "error";
export interface Check {
  level: Level;
  message: string;
}

export interface Sample {
  id: string;
  expectedStage: number;
  title: string;
  persona: string;
  /** 質問ID → 選択肢の値（初期設定の Q1〜Q15 に対応） */
  answers: Answers;
}

const rest = (vals: number[]): Answers => Object.fromEntries(vals.map((v, i) => [`q${i + 4}`, v]));

export const SAMPLES: Sample[] = [
  {
    id: "s1",
    expectedStage: 1,
    title: "STAGE 1 のサンプル",
    persona: "これから始めたい・商品なし・売上なし",
    answers: { q1: 0, q2: 0, q3: 0, ...rest([2, 1, 1, 0, 0, 0, 0, 1, 2, 1, 0, 0]) },
  },
  {
    id: "s2",
    expectedStage: 2,
    title: "STAGE 2 のサンプル",
    persona: "販売中・主力商品1万〜10万円未満・月3万円未満",
    answers: { q1: 2, q2: 1, q3: 2, ...rest([3, 2, 2, 1, 2, 1, 1, 1, 2, 2, 1, 0]) },
  },
  {
    id: "s3",
    expectedStage: 3,
    title: "STAGE 3 のサンプル",
    persona: "継続販売・主力商品10万〜30万円・月3万〜15万円",
    answers: { q1: 3, q2: 2, q3: 3, ...rest([3, 3, 3, 3, 3, 2, 1, 2, 3, 3, 2, 1]) },
  },
  {
    id: "s4",
    expectedStage: 4,
    title: "STAGE 4 のサンプル",
    persona: "継続販売・主力商品10万〜30万円・月15万〜80万円",
    answers: { q1: 3, q2: 3, q3: 3, ...rest([4, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 1]) },
  },
  {
    id: "s5",
    expectedStage: 5,
    title: "STAGE 5 のサンプル",
    persona: "事業拡大中・主力商品30万円以上・月80万円以上・数字と仕組みを把握",
    answers: { q1: 4, q2: 4, q3: 4, ...rest([4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 3, 3]) },
  },
];

export interface CaseResult {
  sample: Sample;
  answers: Answers;
  result: DiagnosisResult | null;
  stageName: string;
  recommended: string[];
  related: string[];
  checks: Check[];
}

export interface SuiteResult {
  configChecks: Check[];
  cases: CaseResult[];
  extraChecks: Check[];
  summary: { ok: number; warn: number; error: number };
}

export interface SuiteContext {
  courses: PublicCourse[];
  publishedInstructors: number;
}

/** サンプル回答を、その診断設定で回答可能な値に合わせる（足りない質問・無い選択肢を補完して警告） */
export function fitAnswers(config: DiagnosisConfig, base: Answers): { answers: Answers; checks: Check[] } {
  const checks: Check[] = [];
  const answers: Answers = {};
  for (const q of publishedQuestions(config)) {
    const v = base[q.id];
    if (v !== undefined && q.options.some((o) => o.value === v)) answers[q.id] = v;
    else {
      const fallback = q.options[0]?.value ?? 0;
      answers[q.id] = fallback;
      checks.push({
        level: "warn",
        message:
          v === undefined
            ? `${q.id.toUpperCase()} はサンプルに回答が無いため、最初の選択肢（${q.options[0]?.label ?? "-"}）で補完しました`
            : `${q.id.toUpperCase()} の値 ${v} の選択肢が無いため、最初の選択肢で補完しました`,
      });
    }
  }
  return { answers, checks };
}

/** 採点式を判定ロジックとは別に計算し直して照合する */
function independentScore(config: DiagnosisConfig, answers: Answers, questionIds: string[]): number {
  let sum = 0;
  let max = 0;
  for (const id of questionIds) {
    const q = config.questions.find((x) => x.id === id && x.published);
    if (!q) continue;
    const scores = q.options.map((o) => o.score);
    max += Math.max(0, ...scores);
    sum += q.options.find((o) => o.value === answers[id])?.score ?? 0;
  }
  const basis = max > 0 ? Math.min(100, Math.max(0, Math.round((sum / max) * 100))) : 0;
  const f = config.scoreFloor;
  const floor = typeof f === "number" && Number.isInteger(f) && f >= 0 && f <= 50 ? f : DEFAULT_SCORE_FLOOR;
  return Math.round(floor + ((100 - floor) * basis) / 100);
}

export function runCase(config: DiagnosisConfig, sample: Sample, ctx: SuiteContext, answersOverride?: Answers): CaseResult {
  const fitted = fitAnswers(config, answersOverride ?? sample.answers);
  const checks: Check[] = [...fitted.checks];
  let result: DiagnosisResult | null = null;
  try {
    result = diagnose(config, fitted.answers);
  } catch (e) {
    checks.push({ level: "error", message: `判定中にエラーが発生しました：${(e as Error).message}` });
    return { sample, answers: fitted.answers, result: null, stageName: "", recommended: [], related: [], checks };
  }

  // 採点
  const scoreErrors: string[] = [];
  for (const a of config.abilities) {
    const got = result.abilities.find((x) => x.key === a.key);
    const expected = independentScore(config, fitted.answers, a.questionIds);
    if (!got) scoreErrors.push(`${a.name} の点数がありません`);
    else if (!Number.isInteger(got.score) || got.score < 0 || got.score > 100) scoreErrors.push(`${a.name} が0〜100の整数ではありません（${got.score}）`);
    else if (got.score !== expected) scoreErrors.push(`${a.name}：判定 ${got.score}点 ／ 検算 ${expected}点`);
    if (got && !got.comment) scoreErrors.push(`${a.name}（${got.score}点）に対応する点数コメントがありません`);
  }
  if (scoreErrors.length) scoreErrors.forEach((m) => checks.push({ level: "error", message: `採点：${m}` }));
  else checks.push({ level: "ok", message: `採点：6つの能力点が検算と一致（${result.abilities.map((a) => a.score).join("・")}点）` });

  // 判定
  const stage = config.stages.find((s) => s.stage === result!.stage);
  if (!stage) checks.push({ level: "error", message: `判定：STAGE ${result.stage} の結果内容（名称・メッセージ等）が設定されていません` });
  if (result.stage === sample.expectedStage)
    checks.push({ level: "ok", message: `判定：想定どおり STAGE ${result.stage}（適用ルール：${result.matchedRuleId ?? "既定のステージ"}）` });
  else
    checks.push({
      level: "error",
      message: `判定：想定は STAGE ${sample.expectedStage} ですが STAGE ${result.stage} になりました。判定基準を変更した場合は、意図どおりか確認してください`,
    });

  // 強み・育てたい力
  const sk = new Set(result.strengths.map((s) => s.key));
  if (result.strengths.some((s) => (s.basis ?? s.score) < config.strengthMinScore))
    checks.push({ level: "error", message: "強み：最低点未満の能力が強みとして表示されています" });
  else if (result.growthAreas.some((g) => sk.has(g.key)))
    checks.push({ level: "error", message: "強み：同じ能力が「強み」と「育てたい力」の両方に表示されています" });
  else checks.push({ level: "ok", message: `強み ${result.strengths.length}件・育てたい力 ${result.growthAreas.length}件（条件どおり）` });

  if (result.inconsistencies.length)
    checks.push({ level: "warn", message: `矛盾チェックに該当：${result.inconsistencies.map((i) => i.message).join(" ／ ")}` });

  // おすすめ講座
  const recommended = ctx.courses.filter((c) => c.recommend_stages.includes(result!.stage));
  const related = ctx.courses.filter((c) => c.related_stages.includes(result!.stage) && !recommended.includes(c));
  if (recommended.length === 0)
    checks.push({ level: "error", message: `おすすめ講座：STAGE ${result.stage} に表示する公開中の講座がありません（「講座」画面で対象ステージを設定してください）` });
  else checks.push({ level: "ok", message: `おすすめ講座：${recommended.map((c) => c.name).join("、")}` });
  for (const c of recommended) {
    if (!c.has_detail && !c.links_to_instructors && !c.has_apply && !c.has_line && !c.video_embed && !c.has_video_link)
      checks.push({ level: "warn", message: `「${c.name}」：詳細・申込み・LINEなどのボタンが1つもありません（URLが未登録）` });
  }
  const needsInstructors = stage?.showInstructors || recommended.some((c) => c.links_to_instructors);
  if (needsInstructors) {
    if (ctx.publishedInstructors === 0)
      checks.push({ level: "warn", message: "インストラクター一覧へ案内しますが、公開中のインストラクターがいません（一覧が「準備中」と表示されます）" });
    else checks.push({ level: "ok", message: `インストラクター一覧への導線あり（公開中 ${ctx.publishedInstructors}名）` });
  }

  return {
    sample,
    answers: fitted.answers,
    result,
    stageName: stage?.name ?? "",
    recommended: recommended.map((c) => c.name),
    related: related.map((c) => c.name),
    checks,
  };
}

export function runSuite(config: DiagnosisConfig, ctx: SuiteContext): SuiteResult {
  const configChecks: Check[] = [];
  const v = validateConfig(config);
  if (v.ok) configChecks.push({ level: "ok", message: "診断設定の形式チェック：問題なし" });
  else v.errors.forEach((e) => configChecks.push({ level: "error", message: `診断設定：${e}` }));

  const cases = SAMPLES.map((s) => runCase(config, s, ctx));

  // すべてのステージに到達できるか（サンプルで網羅）
  const extraChecks: Check[] = [];
  const reached = new Set(cases.map((c) => c.result?.stage).filter((x): x is number => x !== undefined));
  const missing = config.stages.map((s) => s.stage).filter((s) => !reached.has(s));
  if (missing.length) extraChecks.push({ level: "warn", message: `サンプルで到達しなかったステージ：${missing.map((m) => `STAGE ${m}`).join("、")}` });
  else extraChecks.push({ level: "ok", message: "5つのサンプルで、すべてのステージの結果を確認できました" });

  // 判定ルールがどのステージにも到達しない「死にルール」の簡易チェック
  for (const r of config.rules) {
    if (r.groups.length === 0 || r.groups.every((g) => g.conditions.length === 0))
      extraChecks.push({ level: "warn", message: `ルール「${r.id}」は条件が空のため常に該当します（以降のルールは使われません）` });
  }

  // 未回答・不正値は受け付けない
  try {
    const empty = diagnose(config, {});
    if (empty.stage) extraChecks.push({ level: "ok", message: "回答が空の場合もエラーにならず処理できる（実際の画面では未回答のまま進めません）" });
  } catch (e) {
    extraChecks.push({ level: "error", message: `回答が空の場合にエラー：${(e as Error).message}` });
  }

  const all = [...configChecks, ...cases.flatMap((c) => c.checks), ...extraChecks];
  const summary = {
    ok: all.filter((c) => c.level === "ok").length,
    warn: all.filter((c) => c.level === "warn").length,
    error: all.filter((c) => c.level === "error").length,
  };
  return { configChecks, cases, extraChecks, summary };
}

/** プレビューURL用：回答を「q1=0,q2=..」ではなく値の並びで受け渡す */
export function encodeAnswers(config: DiagnosisConfig, answers: Answers): string {
  return publishedQuestions(config)
    .map((q) => `${q.id}:${answers[q.id] ?? ""}`)
    .join(",");
}

export function decodeAnswers(s: string | null | undefined): Answers {
  const out: Answers = {};
  if (!s) return out;
  for (const part of s.split(",").slice(0, 60)) {
    const [k, v] = part.split(":");
    if (k && /^[a-z][a-z0-9_]{0,31}$/.test(k) && /^\d{1,2}$/.test(v ?? "")) out[k] = Number(v);
  }
  return out;
}

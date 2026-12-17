import type {
  AbilityKey,
  AbilityScore,
  Answers,
  CompareOp,
  Condition,
  DiagnosisConfig,
  DiagnosisResult,
  Evidence,
  HighlightedAbility,
  Question,
} from "./types";
import { DEFAULT_SCORE_FLOOR } from "./types";

// 判定ロジックは任意コードを実行しない。条件はすべて宣言的なデータ（比較演算子の列挙）で表現する。

export function publishedQuestions(config: DiagnosisConfig): Question[] {
  return config.questions.filter((q) => q.published);
}

function optionOf(q: Question, value: number | undefined) {
  if (value === undefined) return undefined;
  return q.options.find((o) => o.value === value);
}

/** すべての公開質問に有効な選択肢で回答済みか */
export function isComplete(config: DiagnosisConfig, answers: Answers): boolean {
  return publishedQuestions(config).every((q) => optionOf(q, answers[q.id]) !== undefined);
}

/** 未知の質問ID・存在しない選択肢を取り除いた回答を返す */
export function sanitizeAnswers(config: DiagnosisConfig, raw: unknown): Answers {
  const out: Answers = {};
  if (!raw || typeof raw !== "object") return out;
  for (const q of publishedQuestions(config)) {
    const v = (raw as Record<string, unknown>)[q.id];
    if (typeof v === "number" && Number.isInteger(v) && optionOf(q, v)) out[q.id] = v;
  }
  return out;
}

export function commentFor(config: DiagnosisConfig, score: number): string {
  const band = config.scoreBands.find((b) => score >= b.min && score <= b.max);
  return band ? band.comment : "";
}

export function computeAbilityScores(config: DiagnosisConfig, answers: Answers): AbilityScore[] {
  const qMap = new Map(config.questions.map((q) => [q.id, q]));
  return config.abilities.map((a) => {
    let sum = 0;
    let max = 0;
    for (const qid of a.questionIds) {
      const q = qMap.get(qid);
      if (!q || !q.published) continue;
      max += Math.max(0, ...q.options.map((o) => o.score));
      sum += optionOf(q, answers[qid])?.score ?? 0;
    }
    // 例: (Q4 + Q5) ÷ 8 × 100 を整数に丸める
    const raw = max > 0 ? Math.round((sum / max) * 100) : 0;
    const basis = Math.min(100, Math.max(0, raw));
    return {
      key: a.key,
      name: a.name,
      description: a.description,
      score: displayScore(config, basis),
      basis,
      comment: commentFor(config, basis),
    };
  });
}

export function scoreFloorOf(config: DiagnosisConfig): number {
  const f = config.scoreFloor;
  return typeof f === "number" && Number.isInteger(f) && f >= 0 && f <= 50 ? f : DEFAULT_SCORE_FLOOR;
}

/** 達成度（0〜100）を表示点（最低点〜100）に変換する。全問「まだできていない」でも0点にならないようにする */
export function displayScore(config: DiagnosisConfig, basis: number): number {
  const floor = scoreFloorOf(config);
  return Math.round(floor + ((100 - floor) * basis) / 100);
}

const basisOf = (a: AbilityScore) => a.basis ?? a.score;

function compare(op: CompareOp, actual: number, value?: number, values?: number[]): boolean {
  switch (op) {
    case "eq":
      return value !== undefined && actual === value;
    case "neq":
      return value !== undefined && actual !== value;
    case "in":
      return Array.isArray(values) && values.includes(actual);
    case "not_in":
      return Array.isArray(values) && !values.includes(actual);
    case "gte":
      return value !== undefined && actual >= value;
    case "lte":
      return value !== undefined && actual <= value;
    case "gt":
      return value !== undefined && actual > value;
    case "lt":
      return value !== undefined && actual < value;
    default:
      return false;
  }
}

export function evaluateCondition(
  c: Condition,
  answers: Answers,
  scores: Record<AbilityKey, number>,
): boolean {
  if (c.type === "answer") {
    const a = answers[c.questionId];
    if (a === undefined) return false; // 未回答は条件を満たさない
    return compare(c.op, a, c.value, c.values);
  }
  const s = scores[c.ability];
  if (s === undefined) return false;
  return compare(c.op, s, c.value, c.values);
}

function scoreMap(abilities: AbilityScore[]): Record<AbilityKey, number> {
  return Object.fromEntries(abilities.map((a) => [a.key, basisOf(a)])) as Record<AbilityKey, number>;
}

function evidenceFor(config: DiagnosisConfig, answers: Answers, qids: string[]): Evidence[] {
  const out: Evidence[] = [];
  for (const qid of qids) {
    const q = config.questions.find((x) => x.id === qid);
    if (!q) continue;
    const opt = optionOf(q, answers[qid]);
    if (!opt) continue;
    out.push({ questionId: qid, questionText: q.text, answerLabel: opt.label });
  }
  return out;
}

export function determineStage(
  config: DiagnosisConfig,
  answers: Answers,
  abilities: AbilityScore[],
): { stage: number; ruleId: string | null; description: string; evidenceQuestionIds: string[] } {
  const scores = scoreMap(abilities);
  for (const rule of config.rules) {
    const matched = rule.groups.every((g) => {
      if (g.conditions.length === 0) return true;
      return g.mode === "all"
        ? g.conditions.every((c) => evaluateCondition(c, answers, scores))
        : g.conditions.some((c) => evaluateCondition(c, answers, scores));
    });
    if (matched) {
      // 実際に満たされた「回答条件」だけを根拠として示す
      const qids: string[] = [];
      for (const g of rule.groups)
        for (const c of g.conditions)
          if (c.type === "answer" && evaluateCondition(c, answers, scores) && !qids.includes(c.questionId))
            qids.push(c.questionId);
      return { stage: rule.stage, ruleId: rule.id, description: rule.description, evidenceQuestionIds: qids };
    }
  }
  return {
    stage: config.fallbackStage,
    ruleId: null,
    description: "これまでのステージ条件に該当しなかったため、この段階と判定しました。",
    evidenceQuestionIds: ["q1", "q2", "q3"].filter((id) => answers[id] !== undefined),
  };
}

/**
 * 強み：点数が strengthMinScore 以上のものだけ（回答に裏付けのない褒め言葉を作らない）。
 * 優先して育てたい力：点数が growthMaxScore 以下のもの。強みと重複させない。
 * 同点の場合は設定上の能力の並び順（固定順序）で判定する。
 */
export function pickHighlights(config: DiagnosisConfig, answers: Answers, abilities: AbilityScore[]) {
  const order = new Map(config.abilities.map((a, i) => [a.key, i]));
  const def = new Map(config.abilities.map((a) => [a.key, a]));
  const withEvidence = (a: AbilityScore): HighlightedAbility => ({
    ...a,
    evidence: evidenceFor(config, answers, def.get(a.key)?.questionIds ?? []),
  });
  const strengths = [...abilities]
    .filter((a) => basisOf(a) >= config.strengthMinScore)
    .sort((a, b) => basisOf(b) - basisOf(a) || order.get(a.key)! - order.get(b.key)!)
    .slice(0, config.strengthCount)
    .map(withEvidence);
  const strengthKeys = new Set(strengths.map((s) => s.key));
  const growthAreas = [...abilities]
    .filter((a) => basisOf(a) <= config.growthMaxScore && !strengthKeys.has(a.key))
    .sort((a, b) => basisOf(a) - basisOf(b) || order.get(a.key)! - order.get(b.key)!)
    .slice(0, config.growthCount)
    .map(withEvidence);
  return { strengths, growthAreas };
}

export function findInconsistencies(config: DiagnosisConfig, answers: Answers, abilities: AbilityScore[]) {
  const scores = scoreMap(abilities);
  return config.consistencyChecks
    .filter((c) => c.conditions.length > 0 && c.conditions.every((x) => evaluateCondition(x, answers, scores)))
    .map((c) => ({ id: c.id, message: c.message, questionIds: c.questionIds }));
}

export function diagnose(config: DiagnosisConfig, answers: Answers): DiagnosisResult {
  const clean = sanitizeAnswers(config, answers);
  const abilities = computeAbilityScores(config, clean);
  const stage = determineStage(config, clean, abilities);
  const { strengths, growthAreas } = pickHighlights(config, clean, abilities);
  return {
    stage: stage.stage,
    matchedRuleId: stage.ruleId,
    matchedRuleDescription: stage.description,
    ruleEvidence: evidenceFor(config, clean, stage.evidenceQuestionIds),
    abilities,
    strengths,
    growthAreas,
    inconsistencies: findInconsistencies(config, clean, abilities),
  };
}

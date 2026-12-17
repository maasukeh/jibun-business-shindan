// 診断設定（バージョンごとに丸ごと保存されるスナップショット）の型定義。
// 過去の診断結果は、その時点のバージョン設定で計算・保存され、後から再計算されない。

export type AbilityKey =
  | "self_understanding"
  | "product_design"
  | "marketing"
  | "sales"
  | "persistence"
  | "management";

export interface QuestionOption {
  /** 回答として保存される値（0〜4など）。同じ質問内で一意 */
  value: number;
  label: string;
  /** 能力点の計算に使う配点 */
  score: number;
}

export interface Question {
  /** 安定したID（"q1"〜）。判定ルールはこのIDで参照する */
  id: string;
  text: string;
  /** 補足説明（任意） */
  help?: string;
  options: QuestionOption[];
  /** false の場合は診断に表示しない（ルールで参照している質問は非公開にできない） */
  published: boolean;
}

export interface AbilityDef {
  key: AbilityKey;
  name: string;
  description: string;
  /** この能力の点数に使う質問ID */
  questionIds: string[];
}

export type CompareOp = "eq" | "neq" | "in" | "not_in" | "gte" | "lte" | "gt" | "lt";

export type Condition =
  | { type: "answer"; questionId: string; op: CompareOp; value?: number; values?: number[] }
  | { type: "ability"; ability: AbilityKey; op: CompareOp; value?: number; values?: number[] };

export interface ConditionGroup {
  /** all: すべて満たす / any: いずれかを満たす */
  mode: "all" | "any";
  conditions: Condition[];
}

export interface StageRule {
  id: string;
  stage: number;
  /** 管理画面・結果画面の「おすすめする理由」に使う説明 */
  description: string;
  /** 判定条件（グループ同士は AND。空配列は「常に該当」） */
  groups: ConditionGroup[];
}

export interface StageContent {
  stage: number;
  name: string;
  message: string;
  actions: string[];
  goal: string;
  /** 目標などに添える注意書き */
  note?: string;
  /** 結果画面で初級編インストラクター一覧へ案内するか */
  showInstructors: boolean;
  /** 募集人数など補足表示（任意） */
  extra?: string;
}

export interface ScoreBand {
  min: number;
  max: number;
  comment: string;
}

export interface ConsistencyCheck {
  id: string;
  message: string;
  /** すべて満たすと「回答の見直し」を案内 */
  conditions: Condition[];
  /** 見直し先として案内する質問ID */
  questionIds: string[];
}

export interface DiagnosisConfig {
  questions: Question[];
  abilities: AbilityDef[];
  /** 上から順番に評価し、最初に該当したルールのステージになる */
  rules: StageRule[];
  /** どのルールにも該当しない場合のステージ */
  fallbackStage: number;
  stages: StageContent[];
  scoreBands: ScoreBand[];
  consistencyChecks: ConsistencyCheck[];
  /** 強みとして表示する最低点（これ未満は「強み」として表示しない） */
  strengthMinScore: number;
  /** 優先して育てたい力として表示する上限点（これ以上は表示しない） */
  growthMaxScore: number;
  strengthCount: number;
  growthCount: number;
  /**
   * 表示する点数の最低点（0〜50）。未設定の場合は DEFAULT_SCORE_FLOOR。
   * 表示点 = 最低点 + (100 − 最低点) × 達成度 ÷ 100。
   * 判定ルール・点数コメント・強み／育てたい力の条件は、最低点を加える前の「達成度（0〜100）」で判定する。
   */
  scoreFloor?: number;
}

export const DEFAULT_SCORE_FLOOR = 20;

export type Answers = Record<string, number>;

export interface AbilityScore {
  key: AbilityKey;
  name: string;
  description: string;
  /** 結果画面に表示する点数（最低点〜100） */
  score: number;
  /** 判定に使う達成度（0〜100）。古い保存結果には無い */
  basis?: number;
  comment: string;
}

export interface Evidence {
  questionId: string;
  questionText: string;
  answerLabel: string;
}

export interface HighlightedAbility extends AbilityScore {
  evidence: Evidence[];
}

export interface DiagnosisResult {
  stage: number;
  matchedRuleId: string | null;
  matchedRuleDescription: string;
  /** ルール判定に実際に使われた回答（おすすめ理由の根拠） */
  ruleEvidence: Evidence[];
  abilities: AbilityScore[];
  strengths: HighlightedAbility[];
  growthAreas: HighlightedAbility[];
  inconsistencies: { id: string; message: string; questionIds: string[] }[];
}

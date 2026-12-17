import type { AbilityKey, CompareOp, Condition, DiagnosisConfig } from "./types";

// 管理画面から保存される診断設定を厳密に検証する。
// 不正な構造・未知の演算子・存在しない質問の参照などは保存させない（任意コードは一切受け付けない）。

const OPS: CompareOp[] = ["eq", "neq", "in", "not_in", "gte", "lte", "gt", "lt"];
const ABILITY_KEYS: AbilityKey[] = [
  "self_understanding",
  "product_design",
  "marketing",
  "sales",
  "persistence",
  "management",
];
const ID_RE = /^[a-z][a-z0-9_]{0,31}$/;

const isStr = (v: unknown, max: number, min = 1): v is string =>
  typeof v === "string" && v.trim().length >= min && v.length <= max;
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function validateConfig(input: unknown): { ok: true; config: DiagnosisConfig } | { ok: false; errors: string[] } {
  const e: string[] = [];
  if (!input || typeof input !== "object") return { ok: false, errors: ["設定がオブジェクトではありません"] };
  const c = input as Record<string, unknown>;

  // 質問
  const questions = Array.isArray(c.questions) ? c.questions : [];
  if (questions.length === 0 || questions.length > 50) e.push("質問は1〜50問で設定してください");
  const qIds = new Set<string>();
  const qOptionValues = new Map<string, Set<number>>();
  const publishedIds = new Set<string>();
  questions.forEach((q: any, i: number) => {
    const at = `質問${i + 1}`;
    if (!q || typeof q !== "object") return e.push(`${at}: 形式が不正です`);
    if (!isStr(q.id, 32) || !ID_RE.test(q.id)) e.push(`${at}: IDは半角英小文字・数字・_ で指定してください`);
    else if (qIds.has(q.id)) e.push(`${at}: ID「${q.id}」が重複しています`);
    else qIds.add(q.id);
    if (!isStr(q.text, 300)) e.push(`${at}: 質問文は1〜300文字で入力してください`);
    if (q.help !== undefined && q.help !== "" && !isStr(q.help, 500)) e.push(`${at}: 補足は500文字以内です`);
    if (typeof q.published !== "boolean") e.push(`${at}: 公開設定が不正です`);
    if (q.published) publishedIds.add(q.id);
    const opts = Array.isArray(q.options) ? q.options : [];
    if (opts.length < 2 || opts.length > 10) e.push(`${at}: 選択肢は2〜10個にしてください`);
    const vals = new Set<number>();
    opts.forEach((o: any, j: number) => {
      if (!o || !isInt(o.value) || o.value < 0 || o.value > 99) e.push(`${at} 選択肢${j + 1}: 値は0〜99の整数です`);
      else if (vals.has(o.value)) e.push(`${at} 選択肢${j + 1}: 値が重複しています`);
      else vals.add(o.value);
      if (!o || !isStr(o.label, 100)) e.push(`${at} 選択肢${j + 1}: 表示文は1〜100文字です`);
      if (!o || !isNum(o.score) || o.score < 0 || o.score > 100) e.push(`${at} 選択肢${j + 1}: 配点は0〜100です`);
    });
    if (isStr(q.id, 32)) qOptionValues.set(q.id, vals);
  });
  if (publishedIds.size === 0) e.push("公開中の質問が1問以上必要です");

  // 能力
  const abilities = Array.isArray(c.abilities) ? c.abilities : [];
  const seenAb = new Set<string>();
  abilities.forEach((a: any, i: number) => {
    const at = `能力${i + 1}`;
    if (!a || !ABILITY_KEYS.includes(a.key)) return e.push(`${at}: 能力キーが不正です`);
    if (seenAb.has(a.key)) e.push(`${at}: 能力が重複しています`);
    seenAb.add(a.key);
    if (!isStr(a.name, 30)) e.push(`${at}: 名称は1〜30文字です`);
    if (!isStr(a.description, 200)) e.push(`${at}: 説明は1〜200文字です`);
    const ids = Array.isArray(a.questionIds) ? a.questionIds : [];
    if (ids.length === 0) e.push(`${at}: 対象の質問を1つ以上選んでください`);
    ids.forEach((id: unknown) => {
      if (typeof id !== "string" || !publishedIds.has(id)) e.push(`${at}: 公開中の質問「${String(id)}」が見つかりません`);
    });
  });
  if (seenAb.size !== ABILITY_KEYS.length) e.push("6つの能力すべてを設定してください");

  const checkCond = (cond: any, at: string) => {
    if (!cond || typeof cond !== "object") return e.push(`${at}: 条件が不正です`);
    if (!OPS.includes(cond.op)) e.push(`${at}: 比較方法が不正です`);
    const needsList = cond.op === "in" || cond.op === "not_in";
    if (needsList) {
      if (!Array.isArray(cond.values) || cond.values.length === 0 || !cond.values.every(isNum))
        e.push(`${at}: 値のリストを1つ以上指定してください`);
    } else if (!isNum(cond.value)) e.push(`${at}: 比較する値を指定してください`);
    if (cond.type === "answer") {
      if (!publishedIds.has(cond.questionId)) e.push(`${at}: 公開中の質問「${String(cond.questionId)}」を参照してください`);
      else {
        const vals = qOptionValues.get(cond.questionId)!;
        const used: unknown[] = needsList ? cond.values ?? [] : [cond.value];
        if (cond.op === "eq" || cond.op === "neq" || needsList)
          used.forEach((v) => {
            if (isNum(v) && !vals.has(v)) e.push(`${at}: 質問「${cond.questionId}」に値 ${v} の選択肢がありません`);
          });
      }
    } else if (cond.type === "ability") {
      if (!ABILITY_KEYS.includes(cond.ability)) e.push(`${at}: 能力キーが不正です`);
    } else e.push(`${at}: 条件の種類が不正です`);
  };

  // 判定ルール
  const rules = Array.isArray(c.rules) ? c.rules : [];
  if (rules.length > 30) e.push("判定ルールは30件までです");
  const stageNums = new Set<number>(
    (Array.isArray(c.stages) ? c.stages : []).map((s: any) => s?.stage).filter(isInt),
  );
  const ruleIds = new Set<string>();
  rules.forEach((r: any, i: number) => {
    const at = `ルール${i + 1}`;
    if (!r || !isStr(r.id, 32) || !ID_RE.test(r.id)) e.push(`${at}: IDが不正です`);
    else if (ruleIds.has(r.id)) e.push(`${at}: IDが重複しています`);
    else ruleIds.add(r.id);
    if (!r || !isInt(r.stage) || !stageNums.has(r.stage)) e.push(`${at}: 存在するステージを指定してください`);
    if (!r || !isStr(r.description, 300)) e.push(`${at}: 説明は1〜300文字です`);
    const groups = Array.isArray(r?.groups) ? r.groups : null;
    if (!groups) return e.push(`${at}: 条件グループが不正です`);
    groups.forEach((g: any, gi: number) => {
      if (!g || (g.mode !== "all" && g.mode !== "any")) e.push(`${at} グループ${gi + 1}: 方式が不正です`);
      const conds = Array.isArray(g?.conditions) ? g.conditions : [];
      if (conds.length > 20) e.push(`${at} グループ${gi + 1}: 条件は20件までです`);
      conds.forEach((cd: Condition, ci: number) => checkCond(cd, `${at} 条件${gi + 1}-${ci + 1}`));
    });
  });
  if (!isInt(c.fallbackStage) || !stageNums.has(c.fallbackStage as number))
    e.push("どのルールにも該当しない場合のステージを指定してください");

  // ステージ内容
  const stages = Array.isArray(c.stages) ? c.stages : [];
  if (stages.length === 0 || stages.length > 10) e.push("ステージは1〜10件です");
  const seenStage = new Set<number>();
  stages.forEach((s: any, i: number) => {
    const at = `ステージ設定${i + 1}`;
    if (!s || !isInt(s.stage) || s.stage < 1 || s.stage > 10) return e.push(`${at}: 番号は1〜10です`);
    if (seenStage.has(s.stage)) e.push(`${at}: ステージ番号が重複しています`);
    seenStage.add(s.stage);
    if (!isStr(s.name, 40)) e.push(`${at}: 名称は1〜40文字です`);
    if (!isStr(s.message, 600)) e.push(`${at}: メッセージは1〜600文字です`);
    if (!Array.isArray(s.actions) || s.actions.length === 0 || s.actions.length > 5 || !s.actions.every((x: unknown) => isStr(x, 100)))
      e.push(`${at}: 行動は1〜5件（各100文字以内）です`);
    if (!isStr(s.goal, 300)) e.push(`${at}: 目標は1〜300文字です`);
    if (s.note !== undefined && s.note !== "" && !isStr(s.note, 400)) e.push(`${at}: 注意書きは400文字以内です`);
    if (s.extra !== undefined && s.extra !== "" && !isStr(s.extra, 100)) e.push(`${at}: 補足は100文字以内です`);
    if (typeof s.showInstructors !== "boolean") e.push(`${at}: インストラクター案内の設定が不正です`);
  });

  // 点数コメント（0〜100を隙間なく覆う）
  const bands = Array.isArray(c.scoreBands) ? [...c.scoreBands] : [];
  bands.sort((a: any, b: any) => (a?.min ?? 0) - (b?.min ?? 0));
  let next = 0;
  bands.forEach((b: any, i: number) => {
    if (!b || !isInt(b.min) || !isInt(b.max) || b.min > b.max) return e.push(`点数コメント${i + 1}: 範囲が不正です`);
    if (b.min !== next) e.push(`点数コメント: ${next}点から始まる範囲が必要です`);
    next = b.max + 1;
    if (!isStr(b.comment, 100)) e.push(`点数コメント${i + 1}: コメントは1〜100文字です`);
  });
  if (next !== 101) e.push("点数コメントは0〜100点をすべて覆うように設定してください");

  // 矛盾チェック
  const checks = Array.isArray(c.consistencyChecks) ? c.consistencyChecks : [];
  checks.forEach((k: any, i: number) => {
    const at = `矛盾チェック${i + 1}`;
    if (!k || !isStr(k.id, 32) || !ID_RE.test(k.id)) e.push(`${at}: IDが不正です`);
    if (!k || !isStr(k.message, 200)) e.push(`${at}: メッセージは1〜200文字です`);
    const conds = Array.isArray(k?.conditions) ? k.conditions : [];
    if (conds.length === 0) e.push(`${at}: 条件を1つ以上設定してください`);
    conds.forEach((cd: Condition, ci: number) => checkCond(cd, `${at} 条件${ci + 1}`));
    if (!Array.isArray(k?.questionIds) || !k.questionIds.every((id: unknown) => typeof id === "string" && publishedIds.has(id)))
      e.push(`${at}: 見直し先の質問が不正です`);
  });

  for (const [k, lo, hi] of [
    ["strengthMinScore", 0, 100],
    ["growthMaxScore", 0, 100],
    ["strengthCount", 0, 6],
    ["growthCount", 0, 6],
  ] as const) {
    const v = c[k];
    if (!isInt(v) || v < lo || v > hi) e.push(`${k} は ${lo}〜${hi} の整数です`);
  }

  if (c.scoreFloor !== undefined && (!isInt(c.scoreFloor) || c.scoreFloor < 0 || c.scoreFloor > 50))
    e.push("最低点は 0〜50 の整数です");

  if (e.length) return { ok: false, errors: e };
  // 既知のキーだけを残して返す（余計なプロパティを保存しない）
  const cfg = input as DiagnosisConfig;
  const clean: DiagnosisConfig = {
    questions: cfg.questions.map((q) => ({
      id: q.id,
      text: q.text.trim(),
      ...(q.help ? { help: q.help.trim() } : {}),
      published: q.published,
      options: q.options.map((o) => ({ value: o.value, label: o.label.trim(), score: o.score })),
    })),
    abilities: cfg.abilities.map((a) => ({
      key: a.key,
      name: a.name.trim(),
      description: a.description.trim(),
      questionIds: [...a.questionIds],
    })),
    rules: cfg.rules.map((r) => ({
      id: r.id,
      stage: r.stage,
      description: r.description.trim(),
      groups: r.groups.map((g) => ({ mode: g.mode, conditions: g.conditions.map(cleanCond) })),
    })),
    fallbackStage: cfg.fallbackStage,
    stages: cfg.stages
      .map((s) => ({
        stage: s.stage,
        name: s.name.trim(),
        message: s.message.trim(),
        actions: s.actions.map((a) => a.trim()),
        goal: s.goal.trim(),
        ...(s.note ? { note: s.note.trim() } : {}),
        ...(s.extra ? { extra: s.extra.trim() } : {}),
        showInstructors: s.showInstructors,
      }))
      .sort((a, b) => a.stage - b.stage),
    scoreBands: [...cfg.scoreBands]
      .sort((a, b) => a.min - b.min)
      .map((b) => ({ min: b.min, max: b.max, comment: b.comment.trim() })),
    consistencyChecks: cfg.consistencyChecks.map((k) => ({
      id: k.id,
      message: k.message.trim(),
      conditions: k.conditions.map(cleanCond),
      questionIds: [...k.questionIds],
    })),
    strengthMinScore: cfg.strengthMinScore,
    growthMaxScore: cfg.growthMaxScore,
    strengthCount: cfg.strengthCount,
    growthCount: cfg.growthCount,
    ...(cfg.scoreFloor !== undefined ? { scoreFloor: cfg.scoreFloor } : {}),
  };
  return { ok: true, config: clean };
}

function cleanCond(c: Condition): Condition {
  const base = c.op === "in" || c.op === "not_in" ? { values: [...(c.values ?? [])] } : { value: c.value };
  return c.type === "answer"
    ? { type: "answer", questionId: c.questionId, op: c.op, ...base }
    : { type: "ability", ability: c.ability, op: c.op, ...base };
}

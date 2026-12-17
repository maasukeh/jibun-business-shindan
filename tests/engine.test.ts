import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_CONFIG as C } from "../src/lib/diagnosis/defaultConfig";
import { diagnose, computeAbilityScores, isComplete, sanitizeAnswers } from "../src/lib/diagnosis/engine";
import { validateConfig } from "../src/lib/diagnosis/validateConfig";
import type { Answers } from "../src/lib/diagnosis/types";

const all = (q1: number, q2: number, q3: number, rest: number | number[] = 2): Answers => {
  const a: Answers = { q1, q2, q3 };
  for (let i = 4; i <= 15; i++) a[`q${i}`] = Array.isArray(rest) ? rest[i - 4] : rest;
  return a;
};
const score = (a: Answers, key: string) => computeAbilityScores(C, a).find((x) => x.key === key)!.basis!;

test("15問すべて回答で完了判定、14問では未完了", () => {
  const a = all(2, 2, 2);
  assert.equal(isComplete(C, a), true);
  const b = { ...a };
  delete b.q15;
  assert.equal(isComplete(C, b), false);
});

test("不正な回答値・未知の質問は取り除く", () => {
  const s = sanitizeAnswers(C, { q1: 9, q2: 1.5, q3: "2", q4: 3, qx: 1 });
  assert.deepEqual(s, { q4: 3 });
});

test("6能力の点数式（合計÷8×100、整数丸め）とペア", () => {
  const rest = [1, 2, 3, 4, 0, 1, 2, 3, 4, 4, 1, 0]; // q4..q15
  const a = all(2, 2, 2, rest);
  assert.equal(score(a, "self_understanding"), Math.round(((1 + 2) / 8) * 100)); // 38 (37.5)
  assert.equal(score(a, "product_design"), Math.round(((3 + 4) / 8) * 100)); // 88 (87.5)
  assert.equal(score(a, "marketing"), Math.round(((1 + 2) / 8) * 100)); // q9,q10
  assert.equal(score(a, "sales"), Math.round(((0 + 3) / 8) * 100)); // q8,q11
  assert.equal(score(a, "persistence"), Math.round(((4 + 4) / 8) * 100)); // q12,q13
  assert.equal(score(a, "management"), Math.round(((1 + 0) / 8) * 100)); // q14,q15 = 13 (12.5)
  assert.equal(score(all(0, 0, 0, 0), "sales"), 0);
  assert.equal(score(all(0, 0, 0, 4), "sales"), 100);
});

test("点数帯コメントの境界", () => {
  const map: Record<number, string> = {};
  // 1点刻み → 0,13,25,38,50,63,75,88,100
  for (let s = 0; s <= 8; s++) {
    const r = all(2, 2, 2, [Math.min(s, 4), Math.max(0, s - 4), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const ab = computeAbilityScores(C, r)[0];
    map[ab.basis!] = ab.comment;
  }
  assert.equal(map[0], "これから育てていける力です。");
  assert.equal(map[13], "これから育てていける力です。");
  assert.equal(map[25], "少しずつ成長している力です。");
  assert.equal(map[38], "少しずつ成長している力です。");
  assert.equal(map[50], "すでに身についてきている力です。");
  assert.equal(map[63], "すでに身についてきている力です。");
  assert.equal(map[75], "あなたの強みとして活かしていける力です。");
  assert.equal(map[100], "あなたの強みとして活かしていける力です。");
});

test("STAGE 1: Q1が0/1、またはQ3が0", () => {
  assert.equal(diagnose(C, all(0, 4, 4, 4)).stage, 1);
  assert.equal(diagnose(C, all(1, 4, 4, 4)).stage, 1);
  assert.equal(diagnose(C, all(4, 4, 0, 4)).stage, 1);
});

test("STAGE 2: STAGE1以外でQ3が1/2", () => {
  assert.equal(diagnose(C, all(2, 4, 1, 4)).stage, 2);
  assert.equal(diagnose(C, all(4, 4, 2, 4)).stage, 2);
});

test("STAGE 3: Q3が3/4で、Q2が0〜2", () => {
  for (const q2 of [0, 1, 2]) assert.equal(diagnose(C, all(2, q2, 3, 4)).stage, 3);
  assert.equal(diagnose(C, all(4, 2, 4, 4)).stage, 3);
});

test("STAGE 5: Q2=4, Q3=4, 経営・仕組み化力50点以上（境界）", () => {
  // q14+q15 = 4 → 50点 → STAGE 5
  const r = [2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2];
  assert.equal(score(all(4, 4, 4, r), "management"), 50);
  assert.equal(diagnose(C, all(4, 4, 4, r)).stage, 5);
  // q14+q15 = 3 → 38点 → STAGE 4
  const r2 = [...r];
  r2[11] = 1;
  assert.equal(score(all(4, 4, 4, r2), "management"), 38);
  assert.equal(diagnose(C, all(4, 4, 4, r2)).stage, 4);
});

test("STAGE 4: 上記に該当しない（Q2=3、またはQ3=3でQ2=4など）", () => {
  assert.equal(diagnose(C, all(3, 3, 3, 4)).stage, 4);
  assert.equal(diagnose(C, all(3, 3, 4, 4)).stage, 4);
  assert.equal(diagnose(C, all(3, 4, 3, 4)).stage, 4);
  assert.equal(diagnose(C, all(2, 4, 4, 0)).stage, 4); // 経営0点
});

test("全組み合わせ（Q1〜Q3 × 経営力）でステージが仕様の手順と一致する", () => {
  for (let q1 = 0; q1 <= 4; q1++)
    for (let q2 = 0; q2 <= 4; q2++)
      for (let q3 = 0; q3 <= 4; q3++)
        for (let m = 0; m <= 8; m++) {
          const rest = [2, 2, 2, 2, 2, 2, 2, 2, 2, 2, Math.min(m, 4), Math.max(0, m - 4)];
          const a = all(q1, q2, q3, rest);
          const mg = Math.round((m / 8) * 100);
          let expected: number;
          if (q1 <= 1 || q3 === 0) expected = 1;
          else if (q3 === 1 || q3 === 2) expected = 2;
          else if (q2 <= 2) expected = 3;
          else if (q2 === 4 && q3 === 4 && mg >= 50) expected = 5;
          else expected = 4;
          assert.equal(diagnose(C, a).stage, expected, `q1=${q1} q2=${q2} q3=${q3} m=${m}`);
        }
});

test("強み：50点未満は強みとして表示しない／同点は固定順序", () => {
  const zero = diagnose(C, all(2, 2, 2, 0));
  assert.equal(zero.strengths.length, 0);
  assert.deepEqual(zero.growthAreas.map((g) => g.key), ["self_understanding", "product_design"]);

  const full = diagnose(C, all(2, 2, 2, 4));
  assert.deepEqual(full.strengths.map((s) => s.key), ["self_understanding", "product_design", "marketing"]);
  assert.equal(full.growthAreas.length, 0); // 全項目100点 → 育てたい力は表示しない

  // 強みと育てたい力は重複しない
  const mixed = diagnose(C, all(2, 2, 2, [4, 4, 3, 3, 2, 2, 1, 1, 0, 0, 2, 2]));
  const sk = new Set(mixed.strengths.map((s) => s.key));
  assert.ok(mixed.growthAreas.every((g) => !sk.has(g.key)));
  assert.ok(mixed.strengths.every((s) => s.basis! >= 50));
  assert.ok(mixed.strengths.length <= 3 && mixed.growthAreas.length <= 2);
  // 強みには根拠となる実際の回答が付く
  assert.ok(mixed.strengths[0].evidence.length === 2);
});

test("矛盾回答の検出", () => {
  const r = diagnose(C, all(0, 3, 0));
  const ids = r.inconsistencies.map((x) => x.id).sort();
  assert.deepEqual(ids, ["no_product_but_sales", "start_but_sales"]);
  assert.equal(diagnose(C, all(3, 0, 3)).inconsistencies[0].id, "continuous_but_no_sales");
  assert.equal(diagnose(C, all(2, 2, 2)).inconsistencies.length, 0);
});

test("おすすめ理由の根拠は実際の回答のみ", () => {
  const r = diagnose(C, all(1, 0, 0));
  assert.equal(r.matchedRuleId, "stage1");
  assert.deepEqual(r.ruleEvidence.map((e) => e.answerLabel), ["準備中・まだ販売していない", "まだ商品がない"]);
});

test("初期設定は検証を通過する／不正な設定は拒否される", () => {
  const ok = validateConfig(structuredClone(C));
  assert.equal(ok.ok, true);
  const bad = structuredClone(C) as any;
  bad.rules[0].groups[0].conditions[0].op = "eval";
  bad.rules[1].groups[0].conditions[0].questionId = "q99";
  bad.scoreBands.pop();
  const r = validateConfig(bad);
  assert.equal(r.ok, false);
  if (!r.ok) assert.ok(r.errors.length >= 3, r.errors.join("\n"));
  const extra = structuredClone(C) as any;
  extra.__proto_evil = "x";
  extra.questions[0].onClick = "alert(1)";
  const r2 = validateConfig(extra);
  assert.ok(r2.ok && !("onClick" in r2.config.questions[0]) && !("__proto_evil" in r2.config));
});

test("表示点：最低点20点（全問「まだできていない」でも20点、満点は100点、判定は達成度のまま）", () => {
  const show = (a: Answers, key: string) => computeAbilityScores(C, a).find((x) => x.key === key)!.score;
  assert.equal(show(all(0, 0, 0, 0), "sales"), 20);
  assert.equal(show(all(0, 0, 0, 4), "sales"), 100);
  assert.ok(computeAbilityScores(C, all(0, 0, 0, 0)).every((x) => x.score === 20 && x.basis === 0));
  // 達成度50 → 表示60
  assert.equal(Math.round(20 + 0.8 * 50), 60);
  const r = diagnose({ ...C, scoreFloor: 0 }, all(0, 0, 0, 0));
  assert.ok(r.abilities.every((x) => x.score === 0));
  // 最低点を変えてもステージ判定は変わらない
  for (const v of [0, 1, 2, 3, 4]) {
    const a = all(v, v, v, v);
    assert.equal(diagnose({ ...C, scoreFloor: 0 }, a).stage, diagnose(C, a).stage);
  }
});

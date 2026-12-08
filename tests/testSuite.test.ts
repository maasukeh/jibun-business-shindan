import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_CONFIG } from "../src/lib/diagnosis/defaultConfig";
import { SAMPLES, runSuite, decodeAnswers, encodeAnswers } from "../src/lib/diagnosis/testSuite";
import type { PublicCourse } from "../src/lib/types";

const course = (name: string, rec: number[], extra: Partial<PublicCourse> = {}): PublicCourse => ({
  id: name, name, description: null, point_a: null, point_b: null, fee_text: null, owner_name: null,
  recommend_stages: rec, related_stages: [], video_embed: null, has_video_link: false, has_detail: true,
  has_line: false, has_apply: false, links_to_instructors: false, ...extra,
});
const courses = [course("初級編", [1], { has_detail: false, links_to_instructors: true }), course("10万", [2]), course("中級", [3]), course("30万", [4]), course("経営者", [5])];

test("5つのサンプルが初期設定でそれぞれ想定ステージになり、エラーなし", () => {
  const r = runSuite(structuredClone(DEFAULT_CONFIG), { courses, publishedInstructors: 2 });
  assert.deepEqual(r.cases.map((c) => c.result?.stage), [1, 2, 3, 4, 5]);
  assert.equal(r.summary.error, 0, JSON.stringify(r, null, 1).slice(0, 2000));
  assert.equal(r.summary.warn, 0);
  assert.ok(SAMPLES.every((s) => Object.keys(s.answers).length === 15));
});

test("判定基準を変えると想定との違いを異常として表示", () => {
  const cfg = structuredClone(DEFAULT_CONFIG);
  const r5 = cfg.rules.find((r) => r.id === "stage5")!;
  (r5.groups[0].conditions[2] as { value: number }).value = 100; // 経営力100点以上に変更
  const r = runSuite(cfg, { courses, publishedInstructors: 2 });
  assert.equal(r.cases[4].result?.stage, 4);
  assert.ok(r.cases[4].checks.some((c) => c.level === "error" && c.message.includes("想定は STAGE 5")));
});

test("おすすめ講座・インストラクター未登録を検出", () => {
  const r = runSuite(structuredClone(DEFAULT_CONFIG), { courses: courses.slice(1), publishedInstructors: 0 });
  assert.ok(r.cases[0].checks.some((c) => c.level === "error" && c.message.includes("公開中の講座がありません")));
  assert.ok(r.cases[0].checks.some((c) => c.level === "warn" && c.message.includes("公開中のインストラクターがいません")));
});

test("質問が追加・変更されてもテストは止まらず補完して警告", () => {
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.questions.push({ id: "q16", text: "新しい質問", published: true, options: [{ value: 0, label: "いいえ", score: 0 }, { value: 1, label: "はい", score: 1 }] });
  cfg.questions[3].options = cfg.questions[3].options.slice(0, 2); // q4 の値2以上を削除
  const r = runSuite(cfg, { courses, publishedInstructors: 1 });
  assert.equal(r.cases.length, 5);
  assert.ok(r.cases[0].checks.some((c) => c.level === "warn" && c.message.includes("Q16")));
  assert.ok(r.cases[0].checks.some((c) => c.level === "warn" && c.message.includes("Q4")));
});

test("設定エラーを一覧に表示", () => {
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.scoreBands.pop();
  const r = runSuite(cfg, { courses, publishedInstructors: 1 });
  assert.ok(r.configChecks.some((c) => c.level === "error"));
});

test("プレビュー用の回答の受け渡し", () => {
  const s = encodeAnswers(DEFAULT_CONFIG, SAMPLES[2].answers);
  assert.deepEqual(decodeAnswers(s), SAMPLES[2].answers);
  assert.deepEqual(decodeAnswers("q1:1,<script>:2,q2:999"), { q1: 1 });
});

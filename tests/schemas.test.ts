import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeCourse, sanitizeInstructor, sanitizeMetric, sanitizeSettings } from "../src/lib/admin/schemas";

test("講座：必須・URL検証・不要項目は保存しない", () => {
  const bad = sanitizeCourse({ name: "", detail_url: "javascript:alert(1)" });
  assert.equal(bad.ok, false);
  const ok = sanitizeCourse({ name: "商人の学校", detail_url: "https://example.jp/a", recommend_stages: [3, "4"], evil: 1, is_published: true });
  assert.ok(ok.ok);
  if (ok.ok) {
    assert.deepEqual(ok.data.recommend_stages, [3, 4]);
    assert.ok(!("evil" in ok.data));
    assert.equal(ok.data.apply_url, null); // 未入力は空欄
  }
});

test("講師：区分と受講料", () => {
  const r = sanitizeInstructor({ name: "A", tier: "new", fee_total: "66,000", online: true, is_published: true });
  assert.ok(r.ok && r.data.fee_total === 66000 && r.data.tier === "new");
  assert.equal(sanitizeInstructor({ name: "A", tier: "x" }).ok, false);
  assert.equal(sanitizeInstructor({ name: "A", tier: "new", fee_total: -1 }).ok, false);
});

test("基本設定：計測IDの形式", () => {
  const base = { app_title: "a", catch_copy: "b", sub_copy: "c", retention_days: 365 };
  assert.ok(sanitizeSettings({ ...base, ga4_id: "G-ABC123" }).ok);
  assert.equal(sanitizeSettings({ ...base, ga4_id: "G-1');alert(1)//" }).ok, false);
  assert.equal(sanitizeSettings({ ...base, retention_days: 5 }).ok, false);
});

test("実績入力：月の形式", () => {
  const r = sanitizeMetric({ month: "2027-01", line_friends: "12" });
  assert.ok(r.ok && r.data.month === "2027-01-01" && r.data.line_friends === 12 && r.data.contracts === null);
  assert.equal(sanitizeMetric({ month: "2027-13" }).ok, false);
});

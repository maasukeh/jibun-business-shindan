import { test } from "node:test";
import assert from "node:assert/strict";
import { formatEventTime, isoToJstLocal, jstLocalToIso, sanitizeApplication, sanitizeApplicationUpdate, sanitizeTrialEvent } from "../src/lib/trials";

test("日本時間の変換と表示", () => {
  const iso = jstLocalToIso("2027-01-16T10:00")!;
  assert.equal(iso, "2027-01-16T01:00:00.000Z");
  assert.equal(isoToJstLocal(iso), "2027-01-16T10:00");
  assert.equal(formatEventTime(iso, jstLocalToIso("2027-01-16T11:30")), "2027年1月16日（土）10:00〜11:30");
  assert.equal(jstLocalToIso("2027/01/16"), null);
});

test("日程の検証", () => {
  assert.ok(sanitizeTrialEvent({ starts_at: "2027-01-16T10:00", capacity: "5", is_published: true }).ok);
  const r = sanitizeTrialEvent({ starts_at: "2027-01-16T10:00", ends_at: "2027-01-16T09:00", capacity: 0 });
  assert.ok(!r.ok && r.errors.length === 2);
});

test("申込フォームの検証（同意必須・全角数字の電話番号・ボット対策）", () => {
  const base = { name: "山田花子", email: "hanako@example.jp", phone: "０９０－１２３４－５６７８", consent_privacy: true };
  const ok = sanitizeApplication(base);
  assert.ok(ok.ok && ok.data.phone === "090-1234-5678" && ok.data.share_result === false);
  assert.equal(sanitizeApplication({ ...base, consent_privacy: false }).ok, false);
  assert.equal(sanitizeApplication({ ...base, email: "x@" }).ok, false);
  assert.equal(sanitizeApplication({ ...base, website: "http://spam" }).ok, false);
  assert.equal(sanitizeApplication({ ...base, age_group: "100代" }).ok, false);
});

test("参加結果の検証", () => {
  assert.ok(sanitizeApplicationUpdate({ status: "attended", outcome: "enrolled", follow_up_on: "2027-02-01" }).ok);
  assert.equal(sanitizeApplicationUpdate({ status: "hacked", outcome: "enrolled" }).ok, false);
});

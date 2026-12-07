import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeUrl, cleanText, toEmbedUrl, pickUtm, classifySource, isUuid, formatYen } from "../src/lib/validation";
import { csvCell, toCsv, jst } from "../src/lib/csv";

test("URLは https のみ許可", () => {
  assert.equal(normalizeUrl("https://lin.ee/abc"), "https://lin.ee/abc");
  assert.equal(normalizeUrl(""), null);
  assert.equal(normalizeUrl("javascript:alert(1)"), "invalid");
  assert.equal(normalizeUrl("http://example.com"), "invalid");
  assert.equal(normalizeUrl("https://localhost/x"), "invalid");
  assert.equal(normalizeUrl(123), "invalid");
});

test("テキスト整形", () => {
  assert.equal(cleanText("  abc\u0000 ", 10), "abc");
  assert.equal(cleanText("x".repeat(11), 10), "invalid");
  assert.equal(cleanText("", 10), null);
});

test("動画URL→埋め込み", () => {
  assert.equal(toEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
  assert.equal(toEmbedUrl("https://youtu.be/dQw4w9WgXcQ"), "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
  assert.equal(toEmbedUrl("https://vimeo.com/12345"), "https://player.vimeo.com/video/12345");
  assert.equal(toEmbedUrl("https://example.com/v.mp4"), null);
});

test("UTMと流入元", () => {
  const u = pickUtm(new URLSearchParams("utm_source=Instagram<script>&utm_campaign=ad1&x=1"));
  assert.deepEqual(u, { utm_source: "Instagramscript", utm_campaign: "ad1" });
  assert.equal(classifySource({}, null), "direct");
  assert.equal(classifySource({}, "l.instagram.com"), "instagram");
  assert.equal(classifySource({ utm_source: "LINE" }, "google.com"), "line");
});

test("CSV：エスケープとインジェクション対策", () => {
  assert.equal(csvCell("=SUM(A1)"), "'=SUM(A1)");
  assert.equal(csvCell("-5"), "-5");
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
  assert.ok(toCsv(["a"], [[1]]).startsWith("﻿a\r\n1"));
  assert.equal(jst("2026-12-07T15:00:00Z"), "2026-12-08 00:00:00");
});

test("その他", () => {
  assert.ok(isUuid("3f1e2d4c-1234-4abc-8def-1234567890ab"));
  assert.ok(!isUuid("not-a-uuid"));
  assert.equal(formatYen(66000), "66,000円");
});

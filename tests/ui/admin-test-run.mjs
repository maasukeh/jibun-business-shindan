// 「診断テスト」画面のブラウザテスト
import { chromium } from "/opt/npm-tools/node_modules/playwright/index.mjs";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const server = createServer((req, res) => {
  const p = new URL(req.url, "http://x").pathname;
  const f = p.endsWith(".js") || p.endsWith(".css") ? p.split("/").pop() : "index.html";
  try { res.writeHead(200, { "Content-Type": types[f.slice(f.lastIndexOf("."))] || "text/plain" }); res.end(readFileSync(`tests/ui/dist/${f}`)); }
  catch { res.writeHead(404); res.end(); }
}).listen(4570);
const b = await chromium.launch();
const page = await b.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const log = (s) => console.log("✔", s);
await page.goto("http://localhost:4570/?page=admin-test");
await page.getByRole("button", { name: /テストを実行/ }).click();
await page.getByText("もう一度テストを実行").waitFor({ timeout: 120000 });
const rows = await page.locator("table.tbl tbody tr").allInnerTexts();
assert.equal(rows.length, 5);
rows.forEach((r, i) => assert.ok(r.includes(`STAGE ${i + 1}`)));
log("5つのサンプルの判定結果が一覧に表示（STAGE 1〜5）");
const summary = await page.locator("section.card[aria-live] .toolbar").first().innerText();
console.log("  集計:", summary.replace(/\n/g, " "));
assert.match(summary, /異常 0件/);
assert.match(summary, /注意 5件/); // テスト用の講座はURL未登録のため「ボタンが無い」注意が5件出るのが正しい
log("採点・判定・スマホ表示は異常なし、講座URL未登録を「注意」として検出");
await page.evaluate(() => document.querySelectorAll("details.box").forEach((d) => (d.open = true)));
const details = await page.locator("details.box").nth(1).innerText();
assert.ok(details.includes("画面幅 390px に収まっている"));
assert.ok(details.includes("金額は表示されていない"));
log("スマホ（390×844）表示の自動チェック結果を表示");
// プレビュー
await page.getByRole("button", { name: "STAGE 5" }).click();
const frame = page.frameLocator("#preview iframe");
await frame.getByRole("heading", { name: "経営者成長ステージ" }).waitFor();
await frame.getByRole("link", { name: "公式LINEに登録する" }).click();
await frame.getByText("プレビューのため、このボタンは動作しません").waitFor();
log("STAGE 5 の結果をプレビュー表示、ボタンは記録・移動しない");
await page.screenshot({ path: "tests/ui/14-admin-test.png", fullPage: true });
await page.getByRole("button", { name: "PC表示" }).click();
await page.getByRole("button", { name: "STAGE 1" }).click();
await page.frameLocator("#preview iframe").getByRole("heading", { name: "可能性発見ステージ" }).waitFor();
log("PC表示・STAGE 1 プレビューに切り替え");
// 異常の検出：講座説明に金額が入っている場合
const p2 = await b.newPage({ viewport: { width: 1280, height: 900 } });
await p2.goto("http://localhost:4570/?page=admin-test&money=1");
await p2.getByRole("button", { name: /テストを実行/ }).click();
await p2.getByText("もう一度テストを実行").waitFor({ timeout: 120000 });
const sum2 = await p2.locator("section.card[aria-live] .toolbar").first().innerText();
assert.match(sum2, /異常 1件/);
await p2.evaluate(() => document.querySelectorAll("details.box").forEach((d) => (d.open = true)));
assert.ok((await p2.locator("details.box").nth(1).innerText()).includes("金額が表示されています：66,000円"));
log("異常の検出：結果画面に金額が出ている場合は「異常」として内容を表示");
assert.deepEqual(errors, []);
log("コンソールエラーなし");
await b.close(); server.close();
console.log("ADMIN TEST PAGE PASSED");

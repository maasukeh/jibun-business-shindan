// 管理画面のクライアント部品のブラウザテスト（診断設定エディタ・講座管理）
import { chromium } from "/opt/npm-tools/node_modules/playwright/index.mjs";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const server = createServer((req, res) => {
  const p = new URL(req.url, "http://x").pathname;
  const f = p === "/" ? "index.html" : p.slice(1);
  try { res.writeHead(200, { "Content-Type": types[f.slice(f.lastIndexOf("."))] || "text/plain" }); res.end(readFileSync(`tests/ui/dist/${f}`)); }
  catch { res.writeHead(404); res.end(); }
}).listen(4568);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("dialog", (d) => d.accept());
const log = (s) => console.log("✔", s);

// ── 診断設定エディタ
await page.goto("http://localhost:4568/?page=admin-diagnosis");
await page.getByText("1. 質問と選択肢・配点（15問）").waitFor();
// ルールテスト：初期値（全部0）→ STAGE 1
await page.getByText("判定ルールのテスト").click();
await page.getByText("判定結果：STAGE 1 可能性発見ステージ").waitFor();
for (const [q, v] of [["q1", "3"], ["q2", "4"], ["q3", "4"], ["q14", "2"], ["q15", "2"]]) await page.locator(`#t-${q}`).selectOption(v);
await page.getByText("判定結果：STAGE 5 経営者成長ステージ").waitFor();
await page.locator("#t-q15").selectOption("1");
await page.getByText("判定結果：STAGE 4 価値拡大ステージ").waitFor();
log("判定ルールのテスト：回答を変えると判定がその場で変わる（STAGE1→5→4）");

// ルール編集：STAGE5 ルールの経営力条件を 50→30 に変えると STAGE 5 になる
await page.getByText("3. 成長ステージの判定ルール").click();
const ruleCards = page.locator("details.box:has-text('3. 成長ステージの判定ルール') .card");
assert.equal(await ruleCards.count(), 4);
const r4 = ruleCards.nth(3);
const valueInput = r4.getByLabel("値", { exact: true }).last();
await valueInput.fill("30");
await valueInput.blur();
await page.getByText("判定結果：STAGE 5 経営者成長ステージ").waitFor();
log("判定条件の値を変更すると、テスト結果に即時反映（経営力 50→30 で STAGE 5）");

// 不正な条件（存在しない値）を入れて保存 → クライアント側検証エラー
const r1 = ruleCards.nth(0);
const listInput = r1.getByLabel("値（カンマ区切り）").first();
await listInput.fill("0,9");
await listInput.blur();
await page.getByRole("button", { name: "下書き保存" }).click();
await page.getByText("値 9 の選択肢がありません").waitFor();
log("存在しない選択肢を参照するルールは保存前に検証エラー");
await listInput.fill("0,1");
await listInput.blur();

// 保存 → API 呼び出し
await page.getByRole("button", { name: "下書き保存" }).click();
await page.getByText("下書きを保存しました").waitFor();
const calls = await page.evaluate(() => JSON.parse(sessionStorage.getItem("__calls")));
const put = calls.find((c) => c.path === "/api/admin/diagnosis");
assert.equal(put.body.config.rules[3].groups[0].conditions[2].value, 30);
log("下書き保存で検証済みの設定をAPIへ送信");

// 質問の追加（非公開で追加）
await page.getByRole("button", { name: "質問を追加（非公開で追加されます）" }).click();
await page.getByText("1. 質問と選択肢・配点（16問）").waitFor();
log("質問を追加できる（非公開で追加され、公開中の診断には影響しない）");
await page.screenshot({ path: "tests/ui/08-admin-diagnosis.png" });

// ── 講座管理
await page.goto("http://localhost:4568/?page=admin-courses");
await page.getByRole("button", { name: "講座を追加" }).click();
await page.locator("#f-name").first().fill("テスト講座");
await page.locator("#f-detail_url").first().fill("https://example.jp/c");
await page.getByRole("button", { name: "追加する" }).click();
await page.waitForFunction(() => (window.__refreshed || 0) > 0);
const calls2 = await page.evaluate(() => JSON.parse(sessionStorage.getItem("__calls")));
const post = calls2.filter((c) => c.path === "/api/admin/courses").pop();
assert.equal(post.body.name, "テスト講座");
log("講座の追加フォームからAPIへ送信");
await page.getByText("ビジネスマインド中級編").click();
await page.screenshot({ path: "tests/ui/09-admin-courses.png", fullPage: true });

assert.deepEqual(errors, []);
log("コンソールエラーなし");
await browser.close();
server.close();
console.log("ADMIN UI TESTS PASSED");

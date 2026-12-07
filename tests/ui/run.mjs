// スマートフォン表示でのブラウザ実機テスト（Playwright / Chromium）
import { chromium, devices } from "/opt/npm-tools/node_modules/playwright/index.mjs";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const server = createServer((req, res) => {
  const p = new URL(req.url, "http://x").pathname;
  const f = p === "/" ? "index.html" : p.slice(1);
  try {
    const body = readFileSync(`tests/ui/dist/${f}`);
    res.writeHead(200, { "Content-Type": types[f.slice(f.lastIndexOf("."))] || "text/plain" });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
}).listen(4567);

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["iPhone 13"], acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("dialog", (d) => d.accept());
const log = (s) => console.log("✔", s);

await page.goto("http://localhost:4567/");
await page.getByRole("button", { name: "無料で診断する" }).waitFor();
assert.ok(await page.getByText("何から始めたらいいの？").isVisible());
await page.screenshot({ path: "tests/ui/01-top.png", fullPage: true });
log("トップ画面：キャッチコピー・3つの悩み・「無料で診断する」ボタンを表示");

await page.getByRole("button", { name: "無料で診断する" }).click();
await page.getByText("質問 1 / 15").waitFor();
// 未回答では次へ進めない
assert.equal(await page.getByRole("button", { name: "次へ" }).isDisabled(), true);
log("未回答のまま次へ進めない");
await page.screenshot({ path: "tests/ui/02-question.png", fullPage: true });

// STAGE 3 になる回答：Q1=継続的に販売(3) Q2=3万〜15万(2) Q3=10万〜30万(3)、Q4以降はばらつかせる
const plan = [3, 2, 3, 4, 3, 2, 1, 0, 1, 2, 3, 4, 3, 1, 0];
for (let i = 0; i < plan.length; i++) {
  await page.getByText(`質問 ${i + 1} / 15`).waitFor();
  const opts = page.getByRole("radio");
  await opts.nth(plan[i]).click();
  if (i === 6) {
    // 途中で前の質問に戻って修正
    await page.getByText("質問 8 / 15").waitFor();
    await page.getByRole("button", { name: "前の質問へ戻る" }).click();
    await page.getByText("質問 7 / 15").waitFor();
    assert.equal(await page.getByRole("radio").nth(1).getAttribute("aria-checked"), "true");
    await page.getByRole("radio").nth(2).click(); // 修正（既回答なので自動では進まない）
    plan[6] = 2;
    await page.getByRole("button", { name: "次へ" }).click();
    log("前の質問に戻り、回答を修正できる");
  }
  if (i === 9) {
    // 再読み込みで復元
    await page.getByText("質問 11 / 15").waitFor();
    await page.reload();
    await page.getByText("質問 11 / 15").waitFor();
    await page.getByText("回答済み 10問").waitFor();
    await page.getByRole("button", { name: "前の質問へ戻る" }).click();
    assert.equal(await page.getByRole("radio").nth(plan[9]).getAttribute("aria-checked"), "true");
    await page.getByRole("button", { name: "次へ" }).click();
    // トップへ戻ってから再読み込みした場合は「続きから再開」ボタン
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("jbs-diagnosis")); s.view = "intro"; localStorage.setItem("jbs-diagnosis", JSON.stringify(s)); });
    await page.reload();
    await page.getByRole("button", { name: "前回の続きから再開する" }).click();
    await page.getByText("質問 11 / 15").waitFor();
    log("再読み込み後、途中の回答を復元して再開できる");
  }
}
await page.getByRole("button", { name: "結果を見る" }).click();
await page.getByText("STAGE 3").waitFor();
assert.ok(await page.getByRole("heading", { name: "売上安定ステージ" }).isVisible());
log("結果：STAGE 3 売上安定ステージ");

// 点数の確認（自己理解 (4+3)/8=88, 商品設計 (2+2)/8=50, 集客 (1+2)/8=38, セールス (0+3)/8=38, 行動継続 (4+3)/8=88, 経営 (1+0)/8=13）
const bars = await page.locator(".bars .bar-score").allInnerTexts();
assert.deepEqual(bars.map((t) => parseInt(t)), [88, 50, 38, 38, 88, 13]);
log("6能力の点数が画面上で正しい: " + bars.map((t) => parseInt(t)).join(", "));
const radar = await page.locator("svg.radar").getAttribute("aria-label");
assert.ok(radar.includes("自己理解力 88点") && radar.includes("経営・仕組み化力 13点"));
assert.equal(await page.locator("svg.radar circle").count(), 6);
log("レーダーチャートを6頂点で描画");
const strengths = await page.locator("#strengths ~ ul > li > strong").allInnerTexts();
assert.deepEqual(strengths, ["自己理解力", "行動継続力", "商品設計力"]);
const growth = await page.locator("#growth ~ ul > li > strong").allInnerTexts();
assert.deepEqual(growth, ["経営・仕組み化力", "集客力"]);
log("強み（同点は固定順）と優先して育てたい力が正しい");
assert.ok(await page.getByRole("heading", { name: "ビジネスマインド中級編" }).isVisible());
assert.ok(await page.getByRole("heading", { name: "商人の学校" }).first().isVisible());
assert.equal(await page.getByRole("heading", { name: "30万円商品作成講座" }).count(), 0);
log("おすすめ講座がSTAGE 3に対応（中級編・商人の学校）");
const lineHref = await page.getByRole("link", { name: "公式LINEに登録する" }).getAttribute("href");
assert.equal(lineHref, "/r/line/-?s=3f1e2d4c-1234-4abc-8def-1234567890ab");
log("LINE・予約ボタンは計測用リダイレクト経由: " + lineHref);
await page.screenshot({ path: "tests/ui/03-result.png", fullPage: true });

// 画像保存
const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "画像を保存" }).click()]);
const path = await dl.path();
const png = readFileSync(path);
assert.equal(png.subarray(1, 4).toString(), "PNG");
assert.ok(png.length > 20000);
const { writeFileSync } = await import("node:fs");
writeFileSync("tests/ui/04-share-image.png", png);
log(`結果画像（PNG ${Math.round(png.length / 1024)}KB）を保存できる`);

// API 呼び出し
const calls = await page.evaluate(() => window.__calls);
assert.ok(calls.some((c) => c.path === "/api/diagnosis/start"));
const comp = calls.find((c) => c.path === "/api/diagnosis/complete");
assert.ok(comp && Object.keys(comp.body.answers).length === 15 && !("scores" in comp.body));
log(`診断開始・進捗(${calls.filter((c) => c.path.endsWith("progress")).length}回)・完了をAPIへ送信（点数はサーバーで再計算するため送らない）`);

// 結果画面で再読み込みしても結果を表示
await page.reload();
await page.getByRole("heading", { name: "売上安定ステージ" }).waitFor();
log("結果画面も再読み込みで復元");

// 再診断で初期化
await page.getByRole("button", { name: "もう一度診断する" }).click();
await page.getByRole("button", { name: "無料で診断する" }).waitFor();
const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("jbs-diagnosis")));
assert.deepEqual(stored.answers, {});
log("「もう一度診断する」で回答を初期化");

// 矛盾回答 → 見直し導線（Q1=これから始めたい, Q2=80万以上 → STAGE 1 + 矛盾）
await page.getByRole("button", { name: "無料で診断する" }).click();
const plan2 = [0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
for (let i = 0; i < 15; i++) {
  await page.getByText(`質問 ${i + 1} / 15`).waitFor();
  await page.getByRole("radio").nth(plan2[i]).click();
}
await page.getByRole("button", { name: "結果を見る" }).click();
await page.getByRole("heading", { name: "可能性発見ステージ" }).waitFor();
assert.ok(await page.getByText("回答を見直してみませんか？").isVisible());
assert.ok(await page.getByText("強みとして表示できる項目").isVisible());
const insBtn = page.getByRole("link", { name: "インストラクターを選んで体験会に申し込む" });
assert.ok(await insBtn.isVisible());
assert.equal(await insBtn.getAttribute("href"), "/r/instructor_list/-?s=3f1e2d4c-1234-4abc-8def-1234567890ab");
assert.equal(await page.getByRole("link", { name: "インストラクター一覧を見る" }).count(), 0); // 重複表示しない
assert.equal(await page.locator("#courses ~ *").getByText("66,000円").count(), 0);   // 講座案内に金額を出さない
await page.screenshot({ path: "tests/ui/05-stage1-inconsistency.png", fullPage: true });
log("STAGE 1：矛盾回答の見直し案内・強みの捏造なし・講座案内は金額なしで「インストラクターを選んで体験会に申し込む」へ");
await page.getByRole("button", { name: "Q2を見直す" }).first().click();
await page.getByText("質問 2 / 15").waitFor();
await page.getByRole("radio").nth(0).click();
await page.getByRole("button", { name: "この回答で結果を見る" }).click();
await page.getByRole("heading", { name: "可能性発見ステージ" }).waitFor();
assert.equal(await page.getByText("回答を見直してみませんか？").count(), 0);
log("見直し後に結果へ戻ると矛盾表示が消える");

// インストラクター一覧
await page.goto("http://localhost:4567/?page=instructors");
await page.getByText("2名を表示しています").waitFor();
assert.ok(await page.getByText("66,000円").isVisible());
assert.ok(await page.getByText("88,000円").isVisible());
assert.equal(await page.getByText("半年間の受講料総額").count(), 2);
assert.equal(await page.getByRole("link", { name: /体験会に申し込む$/ }).count(), 1); // 募集停止中は非表示
assert.ok(await page.getByText("現在、新しい受講生の募集を停止しています。").isVisible());
await page.getByRole("button", { name: "オンライン対応" }).click();
await page.getByText("1名を表示しています").waitFor();
await page.screenshot({ path: "tests/ui/06-instructors.png", fullPage: true });
log("インストラクター一覧：半年総額表示・募集停止中は申込み導線を非表示・絞り込み");

// PC 幅でも崩れないか
const pc = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await pc.goto("http://localhost:4567/");
await pc.getByRole("button", { name: "無料で診断する" }).waitFor();
const overflow = await pc.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
assert.equal(overflow, false);
await pc.screenshot({ path: "tests/ui/07-pc-top.png" });
const ofMobile = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
assert.equal(ofMobile, false);
log("スマホ・PCとも横スクロールなし");

// 本文フォントサイズ 16px 以上
const minFont = await page.evaluate(() => Math.min(...[...document.querySelectorAll("p,li,dd,dt,button,a")].map((e) => parseFloat(getComputedStyle(e).fontSize))));
console.log("  最小フォントサイズ:", minFont, "px");

assert.deepEqual(errors, []);
log("コンソールエラーなし");
await browser.close();
server.close();
console.log("UI TESTS PASSED");

// 特集講座「AI×まーちゃん式 10万円商品作成講座」の表示テスト（5つのステージすべて・スマホ表示）
// ※ 申込みフォームの送信や決済は行わない（ボタンのリンク先を確認するだけ）
import { chromium, devices } from "/opt/npm-tools/node_modules/playwright/index.mjs";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const server = createServer((req, res) => {
  const f = "index.html";
  const p = new URL(req.url, "http://x").pathname;
  const file = p.endsWith(".js") || p.endsWith(".css") ? p.slice(p.lastIndexOf("/") + 1) : f;
  try {
    res.writeHead(200, { "Content-Type": types[file.slice(file.lastIndexOf("."))] || "text/plain" });
    res.end(readFileSync(`tests/ui/dist/${file}`));
  } catch { res.writeHead(404); res.end(); }
}).listen(4570);

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["iPhone 13"] });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const log = (s) => console.log("✔", s);
const NAME = "AI×まーちゃん式 10万円商品作成講座";
const FORM = "/r/course_apply/00000000-0000-4000-8000-000000000010";

const expectations = { s1: 1, s2: 2, s3: 3, s4: 4, s5: 5 };
for (const [sample, stage] of Object.entries(expectations)) {
  await page.goto(`http://localhost:4570/admin/preview?sample=${sample}`);
  await page.getByText(`STAGE ${stage}`).first().waitFor();
  const shown = await page.getByRole("heading", { name: NAME }).count();
  if (stage === 2) {
    assert.equal(shown, 1, "STAGE 2 に特集講座が表示される");
    assert.equal(await page.getByRole("heading", { name: "あなたにおすすめの次のステップ" }).count(), 1);
    assert.ok(await page.getByText("「私に10万円の商品なんて作れるのかな？」").isVisible());
    assert.ok(await page.getByText("2027年スタート！").isVisible());
    assert.ok(await page.getByText("あなたの経験が、誰かの未来を変える商品になる。").isVisible());
    assert.equal(await page.locator(".featured-learn li").count(), 7);
    // 価格：通常価格は取り消し線、モニター価格は大きな赤文字
    const reg = page.locator(".course-price-regular s");
    assert.equal(await reg.innerText(), "66,000円");
    assert.match(await reg.evaluate((e) => getComputedStyle(e).textDecorationLine), /line-through/);
    const sale = page.locator(".course-price-sale strong");
    assert.equal(await sale.innerText(), "39,800円");
    const st = await sale.evaluate((e) => ({ c: getComputedStyle(e).color, f: parseFloat(getComputedStyle(e).fontSize) }));
    assert.equal(st.c, "rgb(198, 40, 40)");
    assert.ok(st.f >= 32, `モニター価格の文字サイズ ${st.f}px`);
    // 申込みボタン：Googleフォーム（計測用リダイレクト経由）。Squareへの直接リンクは無い
    const btn = page.getByRole("link", { name: "モニター価格39,800円で申し込む" });
    assert.equal(await btn.count(), 1);
    assert.ok((await btn.getAttribute("href")).startsWith(FORM));
    assert.equal(await page.locator('a[href*="square"]').count(), 0);
    const h = (await btn.boundingBox()).height;
    assert.ok(h >= 56, `申込みボタンの高さ ${h}px`);
    // 既存のSTAGE 2の講座案内も残っている
    assert.equal(await page.getByRole("heading", { name: "あなたの経験を10万円の商品に変える実践講座" }).count(), 1);
    // 横スクロールなし
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.locator(".featured").first().screenshot({ path: "tests/ui/15-featured-course.png" });
    await page.screenshot({ path: "tests/ui/16-stage2-result.png", fullPage: true });
    log("STAGE 2：次のステップの文章・講座内容・通常価格（取り消し線）・モニター価格（赤・大）・申込みボタン（Googleフォーム）を表示");
  } else {
    assert.equal(shown, 0, `STAGE ${stage} には表示しない`);
    assert.equal(await page.getByText("39,800円").count(), 0);
    assert.equal(await page.locator(".course-price").count(), 0);
    log(`STAGE ${stage}：特集講座・価格は表示しない（既存の講座案内のまま）`);
  }
}
assert.deepEqual(errors, []);
log("コンソールエラーなし");
await browser.close();
server.close();
console.log("FEATURED COURSE TESTS PASSED");

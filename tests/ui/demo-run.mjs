// お試し版（＝体験会機能の画面部品）の通し操作テスト
import { chromium, devices } from "/opt/npm-tools/node_modules/playwright/index.mjs";
import assert from "node:assert/strict";
const b = await chromium.launch();
const ctx = await b.newContext(devices["iPhone 13"]);
const p = await ctx.newPage();
const errs = [];
p.on("pageerror", (e) => errs.push(e.message));
p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
const log = (s) => console.log("✔", s);
await p.goto("file:///home/claude/demo.html");

// 診断（STAGE 1）
await p.getByRole("button", { name: "無料で診断する" }).click();
for (let i = 0; i < 15; i++) { await p.getByText(`質問 ${i + 1} / 15`).waitFor(); await p.getByRole("radio").nth(i < 3 ? 0 : 2).click(); }
await p.getByRole("button", { name: "結果を見る" }).click();
await p.getByRole("heading", { name: "可能性発見ステージ" }).waitFor();
await p.getByRole("link", { name: "インストラクターを選んで体験会に申し込む" }).click();
await p.getByText("体験会の日程").first().waitFor();
assert.ok(await p.getByText("残り5席").first().isVisible());
await p.screenshot({ path: "tests/ui/10-instructors-events.png", fullPage: true });
log("診断結果 → インストラクター一覧（各講師の体験会日程と残席を表示）");

await p.getByRole("link", { name: "サンプル講師Bさんの体験会に申し込む" }).click();
await p.getByRole("heading", { name: "サンプル講師B" }).waitFor();
await p.getByRole("link", { name: /この日程で申し込む（残り3席）/ }).click();
await p.getByRole("heading", { name: "体験会のお申し込み" }).waitFor();
log("プロフィール → 日程を選んで申込フォームへ");

// 同意なしでは送れない
await p.fill("#name", "山田花子");
await p.fill("#email", "hanako@example.jp");
await p.fill("#phone", "090-1234-5678");
await p.getByRole("button", { name: "この内容で申し込む" }).click();
await p.getByText("個人情報の取り扱いへの同意が必要です").waitFor();
log("同意なしでは申し込めない");
await p.selectOption("#age_group", "50代");
await p.fill("#area", "東京都");
await p.fill("#line_id", "hanako_line");
await p.fill("#message", "子育ての経験を仕事にしたい");
assert.ok(await p.getByText("診断結果をサンプル講師Bさんと共有する（任意）").isVisible());
await p.getByText("診断結果をサンプル講師Bさんと共有する（任意）").click();
await p.locator("input[name=consent_privacy]").check();
await p.screenshot({ path: "tests/ui/11-apply-form.png", fullPage: true });
await p.getByRole("button", { name: "この内容で申し込む" }).click();
await p.getByText("お申し込みを受け付けました").waitFor();
log("申込完了（診断結果の共有は本人が選んだ場合のみ）");

// 管理画面
await p.getByRole("button", { name: "管理画面（体験会）を見る" }).click();
await p.getByText("山田花子").waitFor();
assert.ok(await p.getByText("診断共有").isVisible());
assert.ok(await p.getByText("申込 1/3人").isVisible());
log("管理画面の申込者一覧に表示（講師・日程・連絡先・診断共有）");
await p.screenshot({ path: "/tmp/adm.png", fullPage: true }); await p.getByRole("link", { name: "詳細・結果入力" }).click();
await p.getByText("STAGE 1 可能性発見ステージ").waitFor();
await p.selectOption("#f-status", "attended");
await p.selectOption("#f-outcome", "enrolled");
await p.fill("#f-enrolled_course", "初級編");
await p.fill("#f-client_profile", "元看護師。子育て経験を活かして、同じ悩みを持つ方の役に立ちたい。");
await p.fill("#f-result_note", "初級編に申込。開講日を来週連絡する。");
await p.getByRole("button", { name: "記録を保存する" }).click();
await p.getByText("保存しました。").waitFor();
await p.screenshot({ path: "tests/ui/12-admin-application.png", fullPage: true });
await p.getByRole("link", { name: "← 申込者一覧へ" }).click();
await p.getByRole("cell", { name: "受講決定" }).waitFor();
assert.ok(await p.getByRole("cell", { name: "参加済み" }).isVisible());
log("参加状況・どんな方か・結果を入力して保存 → 一覧に反映");

// 日程の追加
await p.getByRole("button", { name: "体験会の日程を追加" }).click();
await p.selectOption("#f-instructor_id", "11111111-1111-4111-8111-111111111111");
await p.fill("#f-starts_at", "2099-03-01T10:00");
await p.getByRole("button", { name: "追加する" }).click();
await p.getByText(/2099年3月1日/).waitFor();
log("管理画面から講師ごとの体験会日程を追加");
await p.screenshot({ path: "tests/ui/13-admin-trials.png", fullPage: true });

assert.deepEqual(errs, []);
log("コンソールエラーなし");
await b.close();
console.log("DEMO FLOW PASSED");

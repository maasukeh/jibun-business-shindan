// 管理者認証・管理APIの結合テスト（本物のPostgreSQL + Supabase互換モック）
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { authUsers, expireToken, installFetch, lit, setupEnv, sql } from "./mock";
import { DEFAULT_CONFIG } from "../../src/lib/diagnosis/defaultConfig";

setupEnv();
installFetch();
const jar = () => (globalThis as any).__cookieJar as Map<string, { value: string; opts: any }>;

const ORIGIN = "https://shindan.example.jp";
const req = (method: string, path: string, body?: unknown, opts: { origin?: string; ip?: string } = {}) =>
  new Request(`${ORIGIN}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      host: "shindan.example.jp",
      ...(opts.origin !== "" ? { origin: opts.origin ?? ORIGIN } : {}),
      "x-forwarded-for": opts.ip ?? "192.0.2.50",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

let R: Record<string, any> = {};
before(async () => {
  sql("delete from admin_users; delete from rate_limits");
  authUsers.set("owner@example.jp", { id: sql("select gen_random_uuid()"), password: "correct horse battery" });
  authUsers.set("editor@example.jp", { id: sql("select gen_random_uuid()"), password: "editor password 1" });
  authUsers.set("stranger@example.jp", { id: sql("select gen_random_uuid()"), password: "stranger pass 12" });
  sql("insert into admin_users (email, role) values ('owner@example.jp', 'owner'), ('editor@example.jp', 'editor')");
  R = {
    login: await import("../../src/app/api/admin/login/route"),
    logout: await import("../../src/app/api/admin/logout/route"),
    courses: await import("../../src/app/api/admin/courses/route"),
    course: await import("../../src/app/api/admin/courses/[id]/route"),
    instructors: await import("../../src/app/api/admin/instructors/route"),
    settings: await import("../../src/app/api/admin/settings/route"),
    diagnosis: await import("../../src/app/api/admin/diagnosis/route"),
    publish: await import("../../src/app/api/admin/diagnosis/publish/route"),
    exportCsv: await import("../../src/app/api/admin/export/route"),
    admins: await import("../../src/app/api/admin/admins/route"),
    admin: await import("../../src/app/api/admin/admins/[id]/route"),
    metrics: await import("../../src/app/api/admin/metrics/route"),
    purge: await import("../../src/app/api/admin/sessions/purge/route"),
    del: await import("../../src/app/api/admin/sessions/delete/route"),
    refresh: await import("../../src/app/api/admin/refresh/route"),
  };
});

async function login(email: string, password: string, ip?: string) {
  jar().clear();
  if (!ip) sql("delete from rate_limits"); // 回数制限そのもののテスト以外では制限をリセット
  return R.login.POST(req("POST", "/api/admin/login", { email, password }, { ip }));
}

test("管理者以外はログインできない／管理APIにアクセスできない", async () => {
  jar().clear();
  const anon = await R.courses.POST(req("POST", "/api/admin/courses", { name: "x" }));
  assert.equal(anon.status, 401);
  assert.equal((await login("owner@example.jp", "wrong")).status, 401);
  // Auth には存在するが admin_users に登録されていない人
  assert.equal((await login("stranger@example.jp", "stranger pass 12")).status, 401);
  assert.equal(jar().size, 0);
  assert.equal((await R.courses.POST(req("POST", "/api/admin/courses", { name: "x" }))).status, 401);
});

test("管理者ログイン：httpOnly Cookie が発行され、管理APIが使える", async () => {
  const r = await login("owner@example.jp", "correct horse battery");
  assert.equal(r.status, 200);
  const at = jar().get("jbs_at")!;
  assert.ok(at.value);
  assert.equal(at.opts.httpOnly, true);
  assert.equal(at.opts.sameSite, "lax");
  assert.ok(sql("select user_id from admin_users where email = 'owner@example.jp'"));
});

test("別サイトからの書き込み（CSRF）は拒否", async () => {
  await login("owner@example.jp", "correct horse battery");
  const r = await R.courses.POST(req("POST", "/api/admin/courses", { name: "CSRF" }, { origin: "https://evil.example" }));
  assert.equal(r.status, 403);
  const r2 = await R.courses.POST(req("POST", "/api/admin/courses", { name: "CSRF" }, { origin: "" }));
  assert.equal(r2.status, 403);
  assert.equal(sql("select count(*) from courses where name = 'CSRF'"), "0");
});

test("講座の追加・編集・削除と入力検証", async () => {
  await login("editor@example.jp", "editor password 1");
  const bad = await R.courses.POST(req("POST", "/api/admin/courses", { name: "テスト講座", detail_url: "javascript:alert(1)" }));
  assert.equal(bad.status, 400);
  const ok = await R.courses.POST(
    req("POST", "/api/admin/courses", { name: "テスト講座", detail_url: "https://example.jp/c", recommend_stages: [2], is_published: true, sort_order: "5" }),
  );
  assert.equal(ok.status, 200);
  const id = (await ok.json()).course.id;
  const ed = await R.course.PATCH(req("PATCH", `/api/admin/courses/${id}`, { name: "テスト講座（改）", fee_text: "", recommend_stages: [2, 3] }), {
    params: Promise.resolve({ id }),
  });
  assert.equal(ed.status, 200);
  assert.equal(sql(`select name || '|' || coalesce(fee_text,'NULL') || '|' || recommend_stages::text from courses where id = ${lit(id)}`), "テスト講座（改）|NULL|{2,3}");
  await R.course.DELETE(req("DELETE", `/api/admin/courses/${id}`), { params: Promise.resolve({ id }) });
  assert.equal(sql(`select count(*) from courses where id = ${lit(id)}`), "0");
});

test("インストラクターの登録（半年間の受講料総額）", async () => {
  await login("editor@example.jp", "editor password 1");
  const r = await R.instructors.POST(req("POST", "/api/admin/instructors", { name: "管理APIテスト講師", tier: "senior", fee_total: "88,000", online: true, is_published: false }));
  assert.equal(r.status, 200);
  assert.equal(sql("select fee_total from instructors where name = '管理APIテスト講師'"), "88000");
  sql("delete from instructors where name = '管理APIテスト講師'");
});

test("基本設定の更新（計測IDの不正値は拒否）", async () => {
  await login("editor@example.jp", "editor password 1");
  const base = { app_title: "自分ビジネス成長ステージ診断", catch_copy: "a", sub_copy: "b", retention_days: 365, is_public: true };
  assert.equal((await R.settings.PUT(req("PUT", "/api/admin/settings", { ...base, ga4_id: "G-1');alert(1)//" }))).status, 400);
  assert.equal((await R.settings.PUT(req("PUT", "/api/admin/settings", { ...base, line_url: "https://lin.ee/abc" }))).status, 200);
  assert.equal(sql("select line_url || '|' || retention_days from app_settings"), "https://lin.ee/abc|365");
});

test("診断設定：下書き保存→公開で新バージョン、過去の結果は変わらない", async () => {
  await login("owner@example.jp", "correct horse battery");
  const oldId = sql("select id from diagnosis_versions where status = 'published'");
  sql(
    `insert into diagnosis_sessions (token_hash, version_id, completed, stage, ability_scores) values ('h', ${oldId}, true, 3, '{"management":13}')`,
  );
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.questions[0].text = "（改訂）現在の自分ビジネスの状況を教えてください。";
  cfg.rules[2].groups[0].conditions[0] = { type: "answer", questionId: "q2", op: "in", values: [0, 1] };
  // 不正な設定（存在しない質問を参照）は保存できない
  const broken = structuredClone(cfg);
  broken.rules[0].groups[0].conditions[0] = { type: "answer", questionId: "q99", op: "eq", value: 0 };
  const b = await R.diagnosis.PUT(req("PUT", "/api/admin/diagnosis", { config: broken }));
  assert.equal(b.status, 400);
  assert.ok((await b.json()).errors.some((e: string) => e.includes("q99")));

  assert.equal((await R.diagnosis.PUT(req("PUT", "/api/admin/diagnosis", { config: cfg, note: "テスト改訂" }))).status, 200);
  assert.equal(sql("select count(*) from diagnosis_versions where status = 'draft'"), "1");
  // 下書きの段階では公開中の設定は変わらない
  assert.equal(sql(`select config->'questions'->0->>'text' from diagnosis_versions where id = ${oldId}`), "現在の自分ビジネスの状況を教えてください。");
  assert.equal((await R.publish.POST(req("POST", "/api/admin/diagnosis/publish"))).status, 200);
  assert.equal(sql("select config->'questions'->0->>'text' from diagnosis_versions where status = 'published'"), "（改訂）現在の自分ビジネスの状況を教えてください。");
  assert.equal(sql(`select status from diagnosis_versions where id = ${oldId}`), "archived");
  assert.equal(sql(`select stage || '|' || version_id from diagnosis_sessions where token_hash = 'h'`), `3|${oldId}`);
});

test("CSV出力：BOM付き・日本語見出し・回答列", async () => {
  await login("editor@example.jp", "editor password 1");
  const r = await R.exportCsv.GET(req("GET", "/api/admin/export"));
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type")!, /text\/csv/);
  const buf = Buffer.from(await r.arrayBuffer());
  assert.deepEqual([...buf.subarray(0, 3)], [0xef, 0xbb, 0xbf]); // BOM（Excelで文字化けしない）
  const text = buf.subarray(3).toString("utf8");
  assert.ok(text.startsWith("診断セッションID,診断開始日時"));
  assert.ok(text.includes("経営・仕組み化力"));
  assert.ok(text.split("\r\n").length >= 3);
  // 期間フィルター（未来の日付）では0件
  const r2 = await R.exportCsv.GET(req("GET", "/api/admin/export?from=2099-01-01"));
  assert.equal(Buffer.from(await r2.arrayBuffer()).subarray(3).toString("utf8").trim().split("\r\n").length, 1);
});

test("実績入力（月単位で上書き）", async () => {
  await login("editor@example.jp", "editor password 1");
  assert.equal((await R.metrics.PUT(req("PUT", "/api/admin/metrics", { month: "2027-02", line_friends: "40", contracts: "" }))).status, 200);
  assert.equal((await R.metrics.PUT(req("PUT", "/api/admin/metrics", { month: "2027-02", line_friends: "42" }))).status, 200);
  assert.equal(sql("select line_friends || '|' || coalesce(contracts::text,'NULL') || '|' || updated_by from manual_metrics where month = '2027-02-01'"), "42|NULL|editor@example.jp");
});

test("診断データの削除と保存期間による削除", async () => {
  await login("editor@example.jp", "editor password 1");
  const vid = sql("select id from diagnosis_versions where status = 'published'");
  const id = sql(`insert into diagnosis_sessions (token_hash, version_id) values ('del', ${vid}) returning id`);
  assert.equal((await R.del.POST(req("POST", "/api/admin/sessions/delete", { ids: [id] }))).status, 200);
  assert.equal(sql(`select count(*) from diagnosis_sessions where id = ${lit(id)}`), "0");
  assert.equal((await R.del.POST(req("POST", "/api/admin/sessions/delete", { ids: ["1; drop table x"] }))).status, 400);
  const oldId = sql(`insert into diagnosis_sessions (token_hash, version_id, created_at) values ('old', ${vid}, now() - interval '400 days') returning id`);
  const p = await R.purge.POST(req("POST", "/api/admin/sessions/purge"));
  assert.ok((await p.json()).deleted >= 1);
  assert.equal(sql(`select count(*) from diagnosis_sessions where id = ${lit(oldId)}`), "0");
});

test("管理者の追加はオーナーのみ／無効化された管理者は使えない", async () => {
  await login("editor@example.jp", "editor password 1");
  assert.equal((await R.admins.POST(req("POST", "/api/admin/admins", { email: "new@example.jp", password: "new admin password", role: "editor" }))).status, 403);
  await login("owner@example.jp", "correct horse battery");
  const r = await R.admins.POST(req("POST", "/api/admin/admins", { email: "new@example.jp", password: "new admin password", role: "editor" }));
  assert.equal(r.status, 200);
  assert.equal((await login("new@example.jp", "new admin password")).status, 200);
  // オーナーが無効化 → 次のリクエストから使えない
  await login("owner@example.jp", "correct horse battery");
  const newId = sql("select id from admin_users where email = 'new@example.jp'");
  assert.equal((await R.admin.PATCH(req("PATCH", `/api/admin/admins/${newId}`, { is_active: false }), { params: Promise.resolve({ id: newId }) })).status, 200);
  assert.equal((await login("new@example.jp", "new admin password")).status, 401);
  // 自分自身は無効化できない
  await login("owner@example.jp", "correct horse battery");
  const ownerId = sql("select id from admin_users where email = 'owner@example.jp'");
  assert.equal((await R.admin.PATCH(req("PATCH", `/api/admin/admins/${ownerId}`, { is_active: false }), { params: Promise.resolve({ id: ownerId }) })).status, 400);
});

test("アクセストークン期限切れ時はリフレッシュトークンで自動更新", async () => {
  await login("editor@example.jp", "editor password 1");
  expireToken(jar().get("jbs_at")!.value);
  const r = await R.metrics.PUT(req("PUT", "/api/admin/metrics", { month: "2027-03", line_friends: "1" }));
  assert.equal(r.status, 200);
  // 画面遷移用のリフレッシュ：外部URLへのリダイレクトは許可しない
  expireToken(jar().get("jbs_at")!.value);
  const rr = await R.refresh.GET(new Request(`${ORIGIN}/api/admin/refresh?next=//evil.example/x`));
  assert.equal(new URL(rr.headers.get("location")!).href, `${ORIGIN}/admin`);
});

test("ログイン試行の回数制限", async () => {
  sql("delete from rate_limits");
  let last = 0;
  for (let i = 0; i < 11; i++) last = (await login("owner@example.jp", "wrong", "192.0.2.99")).status;
  assert.equal(last, 429);
  // 正しいパスワードでも、同じメールアドレスへの試行は一定時間ブロックされる
  assert.equal((await login("owner@example.jp", "correct horse battery", "192.0.2.100")).status, 429);
  sql("delete from rate_limits");
});

test("ログアウトで Cookie を削除", async () => {
  await login("owner@example.jp", "correct horse battery");
  await R.logout.POST(req("POST", "/api/admin/logout"));
  assert.equal(jar().has("jbs_at"), false);
  assert.equal((await R.courses.POST(req("POST", "/api/admin/courses", { name: "x" }))).status, 401);
});

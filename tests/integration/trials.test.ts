// 体験会：公開申込・講師ログインの権限分離・結果入力・CSV の結合テスト
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { authUsers, installFetch, lit, setupEnv, sql } from "./mock";

setupEnv();
installFetch();
const jar = () => (globalThis as any).__cookieJar as Map<string, { value: string }>;
const ORIGIN = "https://shindan.example.jp";
const req = (method: string, path: string, body?: unknown, ip = "192.0.2.10") =>
  new Request(`${ORIGIN}${path}`, {
    method,
    headers: { "Content-Type": "application/json", host: "shindan.example.jp", origin: ORIGIN, "x-forwarded-for": ip },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

let R: Record<string, any> = {};
let insA: string, insB: string, evA: string, evB: string;

before(async () => {
  sql("delete from rate_limits; delete from admin_users");
  insA = sql("insert into instructors (name, tier, fee_total, is_published) values ('講師A', 'new', 66000, true) returning id");
  insB = sql("insert into instructors (name, tier, fee_total, is_published) values ('講師B', 'senior', 88000, true) returning id");
  evA = sql(`insert into trial_events (instructor_id, starts_at, capacity) values (${lit(insA)}, now() + interval '10 days', 2) returning id`);
  evB = sql(`insert into trial_events (instructor_id, starts_at, capacity) values (${lit(insB)}, now() + interval '12 days', 5) returning id`);
  authUsers.set("owner2@example.jp", { id: sql("select gen_random_uuid()"), password: "owner password 12" });
  sql("insert into admin_users (email, role) values ('owner2@example.jp', 'owner')");
  R = {
    apply: await import("../../src/app/api/trials/apply/route"),
    login: await import("../../src/app/api/admin/login/route"),
    events: await import("../../src/app/api/admin/trial-events/route"),
    event: await import("../../src/app/api/admin/trial-events/[id]/route"),
    app: await import("../../src/app/api/admin/trial-applications/[id]/route"),
    exp: await import("../../src/app/api/admin/trial-applications/export/route"),
    me: await import("../../src/app/api/admin/my-profile/route"),
    admins: await import("../../src/app/api/admin/admins/route"),
    courses: await import("../../src/app/api/admin/courses/route"),
    diagExport: await import("../../src/app/api/admin/export/route"),
  };
});

async function login(email: string, password: string) {
  jar().clear();
  sql("delete from rate_limits");
  const r = await R.login.POST(req("POST", "/api/admin/login", { email, password }));
  return { status: r.status, body: await r.json() };
}
const form = (eventId: string, extra: object = {}) => ({
  eventId, name: "山田花子", email: "hanako-it@example.jp", phone: "090-1234-5678", age_group: "50代", area: "東京都",
  line_id: "hanako_line", facebook_name: "", message: "自分の経験を仕事にしたい", consent_privacy: true, ...extra,
});

test("公開フォームから申込：同意必須・診断結果は本人トークン＋同意がある場合のみ添付", async () => {
  sql("delete from rate_limits");
  assert.equal((await R.apply.POST(req("POST", "/api/trials/apply", form(evA, { consent_privacy: false })))).status, 400);
  // 本人の診断セッション（完了済み）
  const vid = sql("select id from diagnosis_versions where status = 'published'");
  const token = "tok-hanako-0123456789";
  const sid = sql(`insert into diagnosis_sessions (token_hash, version_id, completed, stage, ability_scores) values (${lit(createHash("sha256").update(token).digest("hex"))}, ${vid}, true, 3, '{"self_understanding":88,"product_design":50,"marketing":38,"sales":38,"persistence":88,"management":13}') returning id`);
  const ok = await R.apply.POST(req("POST", "/api/trials/apply", form(evA, { share_result: true, diagnosis: { sessionId: sid, token } })));
  assert.equal(ok.status, 200);
  const row = JSON.parse(sql(`select row_to_json(a) from (select shared_result, consent_share_result, diagnosis_session_id, instructor_id from trial_applications where email = 'hanako-it@example.jp') a`));
  assert.equal(row.consent_share_result, true);
  assert.equal(row.shared_result.stage, 3);
  assert.equal(row.shared_result.stage_name, "売上安定ステージ");
  assert.equal(row.shared_result.scores[0].name, "自己理解力");
  assert.equal(row.instructor_id, insA);
  // 他人のトークンでは診断結果を添付できない
  const r2 = await R.apply.POST(req("POST", "/api/trials/apply", form(evA, { email: "other@example.jp", share_result: true, diagnosis: { sessionId: sid, token: "wrong" } })));
  assert.equal(r2.status, 200);
  assert.equal(sql("select coalesce(shared_result::text, 'NULL') from trial_applications where email = 'other@example.jp'"), "NULL");
  // 定員2名 → 満席
  const full = await R.apply.POST(req("POST", "/api/trials/apply", form(evA, { email: "third@example.jp" })));
  assert.equal(full.status, 409);
  assert.match((await full.json()).error, /満席/);
  // ボット（隠し入力欄に値）
  assert.equal((await R.apply.POST(req("POST", "/api/trials/apply", form(evB, { website: "spam" })))).status, 400);
  sql("delete from rate_limits"); // 同一IPからは10分間に5回まで（次のテストで確認）
  assert.equal((await R.apply.POST(req("POST", "/api/trials/apply", form(evB, { email: "b1@example.jp" })))).status, 200);
});

test("申込の送信回数制限", async () => {
  sql("delete from rate_limits");
  let last = 0;
  for (let i = 0; i < 6; i++) last = (await R.apply.POST(req("POST", "/api/trials/apply", form(evB, { email: `r${i}@example.jp` }), "198.51.100.77"))).status;
  assert.equal(last, 429);
});

test("オーナーがインストラクター用ログインを発行", async () => {
  await login("owner2@example.jp", "owner password 12");
  const bad = await R.admins.POST(req("POST", "/api/admin/admins", { email: "a@example.jp", role: "instructor", password: "instructor pass 1" }));
  assert.equal(bad.status, 400); // インストラクター未選択
  const r = await R.admins.POST(req("POST", "/api/admin/admins", { email: "a@example.jp", role: "instructor", instructor_id: insA, password: "instructor pass 1" }));
  assert.equal(r.status, 200);
  const l = await login("a@example.jp", "instructor pass 1");
  assert.equal(l.status, 200);
  assert.equal(l.body.home, "/admin/trials");
});

test("インストラクターは自分の日程・申込者だけ操作でき、運営用の機能は使えない", async () => {
  await login("a@example.jp", "instructor pass 1");
  // 他の講師の instructor_id を指定しても、自分の日程として登録される
  const c = await R.events.POST(req("POST", "/api/admin/trial-events", { instructor_id: insB, starts_at: "2099-01-16T10:00", capacity: 4, is_published: true }));
  assert.equal(c.status, 200);
  assert.equal((await c.json()).event.instructor_id, insA);
  // 他の講師の日程・申込は見つからない扱い
  assert.equal((await R.event.PATCH(req("PATCH", `/api/admin/trial-events/${evB}`, { starts_at: "2099-01-01T10:00", capacity: 1 }), ctx(evB))).status, 404);
  const appB = sql(`select id from trial_applications where event_id = ${lit(evB)} limit 1`);
  assert.equal((await R.app.PATCH(req("PATCH", `/api/admin/trial-applications/${appB}`, { status: "attended", outcome: "enrolled" }), ctx(appB))).status, 404);
  // 自分の申込者の結果を入力
  const appA = sql("select id from trial_applications where email = 'hanako-it@example.jp'");
  const u = await R.app.PATCH(
    req("PATCH", `/api/admin/trial-applications/${appA}`, {
      status: "attended", outcome: "enrolled", enrolled_course: "初級編", follow_up_on: "2099-02-01",
      client_profile: "元看護師。子育て経験を活かしたい。", result_note: "初級編に申込。次回は開講日の連絡。",
    }),
    ctx(appA),
  );
  assert.equal(u.status, 200);
  assert.equal(sql(`select status || '|' || outcome || '|' || updated_by from trial_applications where id = ${lit(appA)}`), "attended|enrolled|a@example.jp");
  // 運営専用の操作は 403
  assert.equal((await R.app.DELETE(req("DELETE", `/api/admin/trial-applications/${appA}`), ctx(appA))).status, 403);
  assert.equal((await R.courses.POST(req("POST", "/api/admin/courses", { name: "x" }))).status, 403);
  assert.equal((await R.diagExport.GET(req("GET", "/api/admin/export"))).status, 403);
  // CSV は自分の申込者のみ
  const csv = Buffer.from(await (await R.exp.GET(req("GET", "/api/admin/trial-applications/export"))).arrayBuffer()).subarray(3).toString("utf8");
  assert.ok(csv.includes("hanako-it@example.jp"));
  assert.ok(!csv.includes("b1@example.jp"));
  assert.ok(csv.includes("元看護師"));
  // プロフィールは自分の分だけ、受講料などは変更できない
  const me = await R.me.PATCH(req("PATCH", "/api/admin/my-profile", { bio: "よろしくお願いします", fee_total: 1, tier: "senior", online: true }));
  assert.equal(me.status, 200);
  assert.equal(sql(`select bio || '|' || fee_total || '|' || tier || '|' || online from instructors where id = ${lit(insA)}`), "よろしくお願いします|66000|new|true");
  assert.equal(sql(`select coalesce(bio, 'NULL') from instructors where id = ${lit(insB)}`), "NULL");
});

test("運営スタッフは全員分を一元管理。申込がある日程は削除できない", async () => {
  await login("owner2@example.jp", "owner password 12");
  const csv = Buffer.from(await (await R.exp.GET(req("GET", "/api/admin/trial-applications/export"))).arrayBuffer()).subarray(3).toString("utf8");
  assert.ok(csv.includes("hanako-it@example.jp") && csv.includes("b1@example.jp"));
  assert.ok(csv.startsWith("申込日時,インストラクター"));
  const onlyB = Buffer.from(await (await R.exp.GET(req("GET", `/api/admin/trial-applications/export?instructor=${insB}`))).arrayBuffer()).subarray(3).toString("utf8");
  assert.ok(!onlyB.includes("hanako-it@example.jp") && onlyB.includes("b1@example.jp"));
  const del = await R.event.DELETE(req("DELETE", `/api/admin/trial-events/${evA}`), ctx(evA));
  assert.equal(del.status, 409);
  const appB = sql("select id from trial_applications where email = 'b1@example.jp'");
  assert.equal((await R.app.DELETE(req("DELETE", `/api/admin/trial-applications/${appB}`), ctx(appB))).status, 200);
});

test("無効化したインストラクターはログインできない", async () => {
  sql("update admin_users set is_active = false where email = 'a@example.jp'");
  assert.equal((await login("a@example.jp", "instructor pass 1")).status, 401);
});

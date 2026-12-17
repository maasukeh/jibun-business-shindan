// APIルートの結合テスト：本物のPostgreSQL（マイグレーション・関数・シード適用済み）に対して、
// PostgREST の最小限の代替（このファイル内の fetch 差し替え）を経由して Next.js のルートハンドラーを実行する。
// 実行: tests/db/run.sh の後に  tsx --test tests/integration/api.test.ts
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

process.env.SUPABASE_URL = "https://fake-project.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-test-key";
process.env.SUPABASE_ANON_KEY = "anon-test-key";
process.env.APP_SECRET = "x".repeat(40);

const PG = ["-h", process.env.PGHOST || "/tmp", "-p", process.env.PGPORT || "5544", "-U", "postgres", "-d", "shindan_test", "-tAq", "-v", "ON_ERROR_STOP=1"];
function sql(q: string, asService = true): string {
  const full = asService ? `set role service_role; ${q}` : q;
  return execFileSync("psql", [...PG, "-c", full], { encoding: "utf8" }).trim().split("\n").pop()!;
}
const lit = (v: unknown) =>
  v === null || v === undefined ? "NULL" : `'${(typeof v === "object" ? JSON.stringify(v) : String(v)).replace(/'/g, "''")}'`;

// ── PostgREST 互換の最小実装（このテストで使う機能のみ）
const restCalls: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input));
  const headers = new Headers(init?.headers);
  assert.equal(headers.get("apikey"), "service-test-key", "service key must be sent");
  const path = url.pathname.replace(/^\/rest\/v1\//, "");
  restCalls.push(`${init?.method ?? "GET"} ${path}`);
  if (path.startsWith("rpc/")) {
    const fn = path.slice(4);
    const args = JSON.parse(String(init?.body || "{}"));
    const list = Object.entries(args).map(([k, v]) => `${k} => ${lit(v)}`).join(", ");
    const out = sql(`select coalesce(to_json(${fn}(${list})), 'null'::json)`);
    return new Response(out, { status: 200, headers: { "Content-Type": "application/json" } });
  }
  // SELECT（eq / is / limit / order のみ対応）
  const table = path;
  let cols = "*";
  const where: string[] = [];
  let limit = "";
  let order = "";
  url.searchParams.forEach((v, k) => {
    if (k === "select") cols = v.split(",").map((c) => `"${c}"`).join(",").replace('"*"', "*");
    else if (k === "limit") limit = `limit ${Number(v)}`;
    else if (k === "order") order = `order by ${v.split(",").map((o) => o.replace(/\.(asc|desc)$/, " $1")).join(",")}`;
    else if (v.startsWith("eq.")) where.push(`"${k}" = ${lit(v.slice(3))}`);
    else if (v.startsWith("is.")) where.push(`"${k}" is ${v.slice(3)}`);
    else throw new Error(`unsupported filter ${k}=${v}`);
  });
  const q = `select coalesce(json_agg(t), '[]') from (select ${cols} from ${table} ${where.length ? "where " + where.join(" and ") : ""} ${order} ${limit}) t`;
  return new Response(sql(q), { status: 200, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;

const H = (ip = "203.0.113.1") => ({
  "Content-Type": "application/json",
  host: "shindan.example.jp",
  origin: "https://shindan.example.jp",
  "x-forwarded-for": ip,
  "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile",
});
const post = (body: unknown, ip?: string) =>
  new Request("https://shindan.example.jp/api", { method: "POST", headers: H(ip), body: JSON.stringify(body) });

let start: (r: Request) => Promise<Response>;
let progress: (r: Request) => Promise<Response>;
let complete: (r: Request) => Promise<Response>;
let redirect: (r: Request, ctx: { params: Promise<{ kind: string; id: string }> }) => Promise<Response>;
let versionId: number;

before(async () => {
  start = (await import("../../src/app/api/diagnosis/start/route")).POST;
  progress = (await import("../../src/app/api/diagnosis/progress/route")).POST;
  complete = (await import("../../src/app/api/diagnosis/complete/route")).POST;
  redirect = (await import("../../src/app/r/[kind]/[id]/route")).GET;
  versionId = Number(sql("select id from diagnosis_versions where status='published'"));
  sql("delete from rate_limits");
});

const answers = (q1: number, q2: number, q3: number, rest: number) => {
  const a: Record<string, number> = { q1, q2, q3 };
  for (let i = 4; i <= 15; i++) a[`q${i}`] = rest;
  return a;
};

test("診断の開始→進捗→完了がDBに保存され、点数とステージはサーバー側で再計算される", async () => {
  const r = await start(post({ versionId, utm: { utm_source: "instagram", utm_campaign: "ad-2027" }, referrer: "https://l.instagram.com/" }));
  assert.equal(r.status, 200);
  const { sessionId, token } = await r.json();
  assert.match(sessionId, /^[0-9a-f-]{36}$/);
  assert.ok(token.length >= 40);
  // DB にはトークンそのものではなくハッシュだけが保存される
  assert.equal(sql(`select count(*) from diagnosis_sessions where token_hash = ${lit(token)}`), "0");
  assert.equal(sql(`select source || '|' || utm_campaign || '|' || device from diagnosis_sessions where id = ${lit(sessionId)}`), "instagram|ad-2027|mobile");

  const p = await progress(post({ sessionId, token, reached: 7 }));
  assert.deepEqual(await p.json(), { ok: true });
  const bad = await progress(post({ sessionId, token: "wrong-token", reached: 15 }));
  assert.deepEqual(await bad.json(), { ok: false });
  assert.equal(sql(`select reached_question from diagnosis_sessions where id = ${lit(sessionId)}`), "7");

  // 未回答があると完了できない
  const partial = answers(4, 4, 4, 2);
  delete (partial as Record<string, number>).q15;
  assert.equal((await complete(post({ sessionId, token, answers: partial }))).status, 400);

  // クライアントが stage や scores を送っても無視され、サーバーで再計算される
  const c = await complete(post({ sessionId, token, answers: answers(4, 4, 4, 2), stage: 1, scores: { management: 0 } }));
  assert.equal(c.status, 200);
  assert.deepEqual(await c.json(), { ok: true, stage: 5 });
  const row = JSON.parse(sql(`select row_to_json(s) from (select completed, stage, matched_rule_id, ability_scores, reached_question from diagnosis_sessions where id = ${lit(sessionId)}) s`));
  assert.equal(row.completed, true);
  assert.equal(row.stage, 5);
  assert.equal(row.matched_rule_id, "stage5");
  assert.equal(row.ability_scores.management, 60); // 達成度50 → 表示60（最低点20）
  assert.equal(row.reached_question, 15);
  assert.equal(sql(`select count(*) from diagnosis_answers where session_id = ${lit(sessionId)}`), "15");
  assert.equal(sql(`select label from diagnosis_answers where session_id = ${lit(sessionId)} and question_id = 'q2'`), "80万円以上");

  // 他人のトークンでは完了（改ざん）できない
  const forged = await complete(post({ sessionId, token: "x".repeat(43), answers: answers(0, 0, 0, 0) }));
  assert.equal(forged.status, 404);
  assert.equal(sql(`select stage from diagnosis_sessions where id = ${lit(sessionId)}`), "5");
});

test("古い診断バージョンからの開始は再読み込みを促す", async () => {
  const r = await start(post({ versionId: versionId + 999 }));
  assert.equal(r.status, 409);
  assert.equal((await r.json()).reload, true);
});

test("不正な入力は拒否される", async () => {
  assert.equal((await start(new Request("https://x/api", { method: "POST", headers: H(), body: "not json" }))).status, 400);
  assert.equal((await progress(post({ sessionId: "abc", token: "t", reached: 1 }))).status, 400);
  assert.equal((await progress(post({ sessionId: "3f1e2d4c-1234-4abc-8def-1234567890ab", token: "t", reached: 999 }))).status, 400);
});

test("計測付きリダイレクト：URL未登録ならトップへ、登録済みなら遷移してクリックを記録", async () => {
  const sid = sql("select id from diagnosis_sessions order by created_at desc limit 1");
  const call = (kind: string, id: string, q = "") =>
    redirect(new Request(`https://shindan.example.jp/r/${kind}/${id}${q}`, { headers: H() }), { params: Promise.resolve({ kind, id }) });

  sql("update app_settings set line_url = null where id = 1");
  let r = await call("line", "-", `?s=${sid}`);
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("location"), "https://shindan.example.jp/");

  sql("update app_settings set line_url = 'https://lin.ee/example' where id = 1");
  const before = Number(sql("select count(*) from tracking_events where target_type = 'line'"));
  r = await call("line", "-", `?s=${sid}`);
  assert.equal(r.headers.get("location"), "https://lin.ee/example");
  assert.equal(Number(sql("select count(*) from tracking_events where target_type = 'line'")), before + 1);
  assert.equal(sql(`select count(*) from tracking_events where target_type = 'line' and session_id = ${lit(sid)}`), "1");

  // 未知の種類・不正なID・未登録URLの講座はトップへ
  assert.equal((await call("evil", "-")).headers.get("location"), "https://shindan.example.jp/");
  assert.equal((await call("course_detail", "not-a-uuid")).headers.get("location"), "https://shindan.example.jp/");
  const cid = sql("select id from courses order by sort_order limit 1");
  assert.equal((await call("course_detail", cid)).headers.get("location"), "https://shindan.example.jp/");
  sql(`update courses set detail_url = 'https://example.jp/course' where id = ${lit(cid)}`);
  assert.equal((await call("course_detail", cid)).headers.get("location"), "https://example.jp/course");

  // 募集停止中のインストラクターの体験会リンクは無効
  const iid = sql("insert into instructors (name, tier, fee_total, is_published, trial_url, recruiting) values ('結合テスト用', 'senior', 88000, true, 'https://example.jp/trial', 'closed') returning id");
  assert.equal((await call("instructor_trial", iid)).headers.get("location"), "https://shindan.example.jp/");
  sql(`update instructors set recruiting = 'open' where id = ${lit(iid)}`);
  assert.equal((await call("instructor_trial", iid)).headers.get("location"), "https://example.jp/trial");
  assert.equal(sql(`select count(*) from tracking_events where target_type = 'instructor_trial' and target_id = ${lit(iid)}`), "1");

  // ホームページ・SNSは募集停止中でも案内し、計測する
  assert.equal((await call("instructor_web", iid)).headers.get("location"), "https://shindan.example.jp/");
  sql(`update instructors set recruiting = 'closed', website_url = 'https://example.jp/home', sns_url = 'https://www.instagram.com/example' where id = ${lit(iid)}`);
  assert.equal((await call("instructor_web", iid)).headers.get("location"), "https://example.jp/home");
  assert.equal((await call("instructor_sns", iid)).headers.get("location"), "https://www.instagram.com/example");
  assert.equal(sql(`select count(*) from tracking_events where target_type in ('instructor_web', 'instructor_sns') and target_id = ${lit(iid)}`), "2");
  sql(`update instructors set is_published = false where id = ${lit(iid)}`);
  assert.equal((await call("instructor_web", iid)).headers.get("location"), "https://shindan.example.jp/");
  sql(`delete from instructors where id = ${lit(iid)}`);
  sql(`update courses set detail_url = null where id = ${lit(cid)}`);
  sql("update app_settings set line_url = null where id = 1");
});

test("特集講座（10万円商品作成講座）の申込みボタンはGoogleフォームへ遷移し、Squareへ直接は遷移しない", async () => {
  const sid = sql("select id from diagnosis_sessions order by created_at desc limit 1");
  const cid = sql("select id from courses where name = 'AI×まーちゃん式 10万円商品作成講座'");
  const r = await redirect(new Request(`https://shindan.example.jp/r/course_apply/${cid}?s=${sid}`, { headers: H() }), {
    params: Promise.resolve({ kind: "course_apply", id: cid }),
  });
  assert.equal(r.status, 302);
  const loc = r.headers.get("location")!;
  assert.equal(loc, "https://docs.google.com/forms/d/e/1FAIpQLSd6I7nAINl0NB1VeipsYN7U8RCZxB61rSy5v8zsfoLtttPDUg/viewform?usp=publish-editor");
  assert.ok(!loc.includes("square"));
  assert.equal(sql(`select count(*) from tracking_events where target_type = 'course_apply' and target_id = ${lit(cid)}`), "1");
});

test("送信回数制限：同一IPからの短時間の大量開始は 429", async () => {
  sql("delete from rate_limits");
  let last = 0;
  for (let i = 0; i < 31; i++) last = (await start(post({ versionId }, "198.51.100.9"))).status;
  assert.equal(last, 429);
  // 別のIPは影響を受けない
  assert.equal((await start(post({ versionId }, "198.51.100.10"))).status, 200);
});

// 結合テスト用：Supabase（PostgREST・Auth）の最小限の代替。
// データ操作はすべて本物の PostgreSQL（service_role ロール）で実行する。
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

export function setupEnv() {
  process.env.SUPABASE_URL = "https://fake-project.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-test-key";
  process.env.SUPABASE_ANON_KEY = "anon-test-key";
  process.env.APP_SECRET = "x".repeat(40);
}

const PG = ["-h", process.env.PGHOST || "/tmp", "-p", process.env.PGPORT || "5544", "-U", "postgres", "-d", "shindan_test", "-tAq", "-v", "ON_ERROR_STOP=1"];
export function sql(q: string): string {
  return execFileSync("psql", [...PG, "-c", `set role service_role; ${q}`], { encoding: "utf8" }).trim();
}
export const lit = (v: unknown) =>
  v === null || v === undefined ? "NULL" : `'${(typeof v === "object" ? JSON.stringify(v) : String(v)).replace(/'/g, "''")}'`;

function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

const q = (c: string) => (c === "*" ? "t.*" : `t."${c}"`);
const EMBED: Record<string, (cols: string) => string> = {
  diagnosis_versions: (cols) =>
    `(select row_to_json(x) from (select ${cols} from diagnosis_versions v where v.id = t.version_id) x) as diagnosis_versions`,
  instructors: (cols) =>
    `(select row_to_json(x) from (select ${cols} from instructors i where i.id = t.instructor_id) x) as instructors`,
  trial_events: (cols) =>
    `(select row_to_json(x) from (select ${cols} from trial_events e where e.id = t.event_id) x) as trial_events`,
  diagnosis_answers: (cols) =>
    `(select coalesce(json_agg(x), '[]') from (select ${cols} from diagnosis_answers a where a.session_id = t.id) x) as diagnosis_answers`,
};

function selectList(sel: string): string {
  return splitTop(sel)
    .map((item) => {
      const m = item.match(/^(\w+)\((.*)\)$/);
      if (m) return EMBED[m[1]](m[2]);
      return q(item);
    })
    .join(", ");
}

function whereOf(params: URLSearchParams): string[] {
  const where: string[] = [];
  params.forEach((v, k) => {
    if (["select", "order", "limit", "on_conflict"].includes(k)) return;
    const [op, ...rest] = v.split(".");
    const val = rest.join(".");
    const col = `t."${k}"`;
    const ops: Record<string, string> = { eq: "=", neq: "<>", gte: ">=", lte: "<=", gt: ">", lt: "<" };
    if (ops[op]) where.push(`${col} ${ops[op]} ${lit(val)}`);
    else if (op === "is") where.push(`${col} is ${val}`);
    else if (op === "in") where.push(`${col} in (${val.slice(1, -1).split(",").map(lit).join(",")})`);
    else throw new Error(`unsupported filter ${k}=${v}`);
  });
  return where;
}

// Supabase Auth の利用者（テストで追加）
export const authUsers = new Map<string, { id: string; password: string }>();
const tokens = new Map<string, string>(); // token -> email
let n = 0;
function issue(email: string) {
  const at = `at-${++n}`;
  const rt = `rt-${n}`;
  tokens.set(at, email);
  tokens.set(rt, email);
  return { access_token: at, refresh_token: rt, expires_in: 3600, user: { id: authUsers.get(email)!.id, email } };
}
export function expireToken(at: string) {
  tokens.delete(at);
}

const jsonRes = (v: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(typeof v === "string" ? v : JSON.stringify(v), { status, headers: { "Content-Type": "application/json", ...headers } });

export function installFetch() {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const h = new Headers(init?.headers);
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : null;

    if (url.pathname.startsWith("/auth/v1/")) {
      const p = url.pathname.slice(9);
      if (p === "token" && url.searchParams.get("grant_type") === "password") {
        assert.equal(h.get("apikey"), "anon-test-key");
        const u = authUsers.get(body.email);
        return u && u.password === body.password ? jsonRes(issue(body.email)) : jsonRes({ error: "invalid_grant" }, 400);
      }
      if (p === "token" && url.searchParams.get("grant_type") === "refresh_token") {
        const email = tokens.get(body.refresh_token);
        return email ? jsonRes(issue(email)) : jsonRes({ error: "invalid_grant" }, 400);
      }
      if (p === "user") {
        const email = tokens.get((h.get("authorization") || "").replace("Bearer ", ""));
        return email ? jsonRes({ id: authUsers.get(email)!.id, email }) : jsonRes({ msg: "invalid JWT" }, 401);
      }
      if (p === "logout") return new Response(null, { status: 204 });
      if (p === "admin/users" && method === "POST") {
        assert.equal(h.get("apikey"), "service-test-key");
        if (authUsers.has(body.email)) return jsonRes({ error_code: "email_exists" }, 422);
        const id = sql("select gen_random_uuid()");
        authUsers.set(body.email, { id, password: body.password });
        return jsonRes({ id, email: body.email });
      }
      throw new Error(`unmocked auth ${method} ${p}`);
    }

    assert.equal(h.get("apikey"), "service-test-key", "service key must be sent to PostgREST");
    const path = url.pathname.replace(/^\/rest\/v1\//, "");
    if (path.startsWith("rpc/")) {
      const list = Object.entries(body || {}).map(([k, v]) => `${k} => ${lit(v)}`).join(", ");
      return jsonRes(sql(`select coalesce(to_json(${path.slice(4)}(${list})), 'null'::json)`));
    }
    const table = path;
    const where = whereOf(url.searchParams);
    const W = where.length ? `where ${where.join(" and ")}` : "";
    if (method === "GET") {
      const sel = selectList(url.searchParams.get("select") || "*");
      const order = url.searchParams.get("order");
      const ord = order ? `order by ${order.split(",").map((o) => o.replace(/^(\w+)\.(asc|desc)$/, 't."$1" $2')).join(",")}` : "";
      let lim = url.searchParams.get("limit") ? `limit ${Number(url.searchParams.get("limit"))}` : "";
      const range = h.get("range");
      const extra: Record<string, string> = {};
      if (range) {
        const [a, b] = range.split("-").map(Number);
        lim = `limit ${b - a + 1} offset ${a}`;
        const total = sql(`select count(*) from ${table} t ${W}`);
        extra["content-range"] = `${a}-${b}/${total}`;
      }
      return jsonRes(sql(`select coalesce(json_agg(r), '[]') from (select ${sel} from ${table} t ${W} ${ord} ${lim}) r`), 200, extra);
    }
    const rows = Array.isArray(body) ? body : body ? [body] : [];
    const cols = rows.length ? Object.keys(rows[0]) : [];
    const colList = cols.map((c) => `"${c}"`).join(", ");
    if (method === "POST") {
      const onConflict = url.searchParams.get("on_conflict");
      const upsert = onConflict
        ? `on conflict ("${onConflict}") do update set ${cols.map((c) => `"${c}" = excluded."${c}"`).join(", ")}`
        : "";
      return jsonRes(
        sql(`with ins as (insert into ${table} (${colList}) select ${colList} from json_populate_recordset(null::${table}, ${lit(rows)}) ${upsert} returning *) select coalesce(json_agg(ins), '[]') from ins`),
        201,
      );
    }
    if (method === "PATCH") {
      const set = cols.map((c) => `"${c}" = r."${c}"`).join(", ");
      return jsonRes(
        sql(`with up as (update ${table} t set ${set} from json_populate_record(null::${table}, ${lit(rows[0])}) r ${W} returning t.*) select coalesce(json_agg(up), '[]') from up`),
      );
    }
    if (method === "DELETE") {
      sql(`delete from ${table} t ${W}`);
      return new Response(null, { status: 204 });
    }
    throw new Error(`unmocked ${method} ${path}`);
  }) as typeof fetch;
}

import { requireAdminApi } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { serverError } from "@/lib/server/http";
import { filterToQuery, readFilter } from "@/lib/server/sessionQuery";
import { jst, toCsv } from "@/lib/csv";

const ABILITIES: [string, string][] = [
  ["self_understanding", "自己理解力"],
  ["product_design", "商品設計力"],
  ["marketing", "集客力"],
  ["sales", "セールス力"],
  ["persistence", "行動継続力"],
  ["management", "経営・仕組み化力"],
];

interface Row {
  id: string;
  created_at: string;
  completed_at: string | null;
  source: string;
  referrer_host: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_term: string | null;
  utm_content: string | null;
  device: string | null;
  reached_question: number;
  completed: boolean;
  stage: number | null;
  ability_scores: Record<string, number> | null;
  diagnosis_versions: { version_no: number } | null;
  diagnosis_answers: { question_id: string; value: number; label: string }[];
}

// 診断データのCSV出力（個人情報は保存していないため含まれない）
export async function GET(req: Request) {
  const admin = await requireAdminApi(req);
  if (admin instanceof Response) return admin;
  const filter = filterToQuery(readFilter(new URL(req.url).searchParams));
  try {
    const rows: Row[] = [];
    const select = "select=*,diagnosis_versions(version_no),diagnosis_answers(question_id,value,label)";
    for (let offset = 0; offset < 100_000; offset += 1000) {
      const { rows: chunk } = await db.selectWithCount<Row>(
        "diagnosis_sessions",
        `${select}${filter ? `&${filter}` : ""}&order=created_at.desc`,
        offset,
        offset + 999,
      );
      rows.push(...chunk);
      if (chunk.length < 1000) break;
    }
    const qids = [...new Set(rows.flatMap((r) => r.diagnosis_answers.map((a) => a.question_id)))].sort(
      (a, b) => Number(a.replace(/\D/g, "")) - Number(b.replace(/\D/g, "")) || a.localeCompare(b),
    );
    const header = [
      "診断セッションID", "診断開始日時", "診断完了日時", "診断バージョン", "流入元", "参照元ドメイン",
      "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "端末", "到達した質問番号", "診断完了",
      "成長ステージ", ...ABILITIES.map(([, n]) => n),
      ...qids.flatMap((q) => [`${q}（値）`, `${q}（回答）`]),
    ];
    const body = rows.map((r) => {
      const ans = new Map(r.diagnosis_answers.map((a) => [a.question_id, a]));
      return [
        r.id, jst(r.created_at), jst(r.completed_at), r.diagnosis_versions?.version_no ?? "", r.source, r.referrer_host,
        r.utm_source, r.utm_medium, r.utm_campaign, r.utm_term, r.utm_content, r.device, r.reached_question,
        r.completed ? "完了" : "未完了", r.stage ?? "",
        ...ABILITIES.map(([k]) => r.ability_scores?.[k] ?? ""),
        ...qids.flatMap((q) => [ans.get(q)?.value ?? "", ans.get(q)?.label ?? ""]),
      ];
    });
    const stamp = jst(new Date().toISOString()).slice(0, 10).replace(/-/g, "");
    return new Response(toCsv(header, body), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="shindan-data-${stamp}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("[export]", e);
    return serverError();
  }
}

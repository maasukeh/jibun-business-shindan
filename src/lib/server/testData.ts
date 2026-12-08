import "server-only";
import { db } from "./db";
import type { DiagnosisConfig } from "../diagnosis/types";

/** テスト対象の診断設定（公開中、または下書き。下書きが無ければ公開中） */
export async function loadTestConfig(which: string | undefined): Promise<{ config: DiagnosisConfig; label: string; version: "published" | "draft" } | null> {
  const rows = await db.select<{ status: string; version_no: number; config: DiagnosisConfig }>(
    "diagnosis_versions",
    "select=status,version_no,config&status=in.(published,draft)",
  );
  const pub = rows.find((r) => r.status === "published");
  const draft = rows.find((r) => r.status === "draft");
  if (which === "draft" && draft) return { config: draft.config, label: `下書き（v${draft.version_no}）`, version: "draft" };
  if (!pub) return null;
  return { config: pub.config, label: `公開中（v${pub.version_no}）`, version: "published" };
}

export async function countPublishedInstructors(): Promise<number> {
  const rows = await db.select("instructors", "select=id&is_published=eq.true&recruiting=eq.open");
  return rows.length;
}

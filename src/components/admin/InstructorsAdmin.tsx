"use client";

import { TIER_DEFAULT_FEE, TIER_LABEL } from "@/lib/types";
import type { FieldSpec } from "./RecordForm";
import { RecordManager } from "./RecordManager";

const FIELDS: FieldSpec[] = [
  { name: "name", label: "インストラクター名", type: "text", required: true, maxLength: 60 },
  { name: "tier", label: "区分", type: "select", options: [["new", TIER_LABEL.new], ["senior", TIER_LABEL.senior]] },
  { name: "fee_total", label: "半年間の受講料総額（円）", type: "number", hint: "管理用の記録です（新米 66,000円／先輩 88,000円が自動入力されます）。公開画面には表示されません。" },
  { name: "photo_url", label: "プロフィール写真", type: "image", wide: true },
  { name: "bio", label: "自己紹介", type: "textarea", maxLength: 2000 },
  { name: "specialties", label: "得意分野", type: "text", maxLength: 300 },
  { name: "area", label: "活動地域", type: "text", maxLength: 200 },
  { name: "online", label: "オンライン対応あり", type: "checkbox" },
  { name: "schedule", label: "講座日程", type: "textarea", maxLength: 1000 },
  { name: "line_url", label: "公式LINE URL", type: "url" },
  { name: "website_url", label: "ホームページ・ブログ URL", type: "url", hint: "https:// から始まるURL。プロフィールに「ホームページを見る」ボタンが出ます。" },
  { name: "sns_url", label: "SNS URL（Instagram・Facebookなど）", type: "url", hint: "https:// から始まるURL。プロフィールに「SNSを見る」ボタンが出ます。" },
  { name: "trial_url", label: "体験会申込みURL", type: "url" },
  { name: "recruiting", label: "募集状況", type: "select", options: [["open", "募集中"], ["closed", "募集停止中"]] },
  { name: "hide_links_when_closed", label: "募集停止中はLINE・体験会のボタンを表示しない", type: "checkbox" },
  { name: "sort_order", label: "表示順（基本設定で「固定順」の場合に使用）", type: "number" },
  { name: "is_published", label: "公開する", type: "checkbox" },
];

export function InstructorsAdmin({ items, clicks }: { items: Record<string, unknown>[]; clicks: Record<string, { line: number; trial: number }> }) {
  return (
    <RecordManager
      items={items}
      fields={FIELDS}
      endpoint="/api/admin/instructors"
      noun="インストラクター"
      tierFee={TIER_DEFAULT_FEE}
      newDefaults={{ tier: "new", fee_total: 66000, online: false, recruiting: "open", hide_links_when_closed: true, sort_order: 100, is_published: false }}
      itemTitle={(i) => String(i.name)}
      itemSummary={(i) => {
        const c = clicks[String(i.id)] ?? { line: 0, trial: 0 };
        return `${TIER_LABEL[i.tier as "new" | "senior"]}／${i.is_published ? "公開" : "非公開"}／${i.recruiting === "closed" ? "募集停止中" : "募集中"}／紹介クリック：LINE ${c.line}・体験会 ${c.trial}（累計）`;
      }}
    />
  );
}

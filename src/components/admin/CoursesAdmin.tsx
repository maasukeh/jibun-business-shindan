"use client";

import type { FieldSpec } from "./RecordForm";
import { RecordManager } from "./RecordManager";

const FIELDS: FieldSpec[] = [
  { name: "name", label: "講座名", type: "text", required: true, maxLength: 100, wide: true },
  { name: "description", label: "説明", type: "textarea", maxLength: 2000 },
  { name: "point_a", label: "A地点（受講前の状態）", type: "textarea", maxLength: 500 },
  { name: "point_b", label: "B地点（受講後に目指す状態）", type: "textarea", maxLength: 500 },
  { name: "fee_text", label: "受講料", type: "text", maxLength: 300, hint: "管理用のメモです。公開画面（診断結果など）には表示されません。", wide: true },
  { name: "owner_name", label: "担当者", type: "text", maxLength: 100 },
  { name: "sort_order", label: "表示順（小さいほど上）", type: "number" },
  { name: "recommend_stages", label: "おすすめ講座として表示するステージ", type: "stages" },
  { name: "related_stages", label: "関連講座として表示するステージ", type: "stages" },
  { name: "video_url", label: "紹介動画URL", type: "url", hint: "YouTube・Vimeo は結果画面に埋め込み表示、それ以外はボタンで表示します。" },
  { name: "detail_url", label: "講座詳細URL", type: "url", hint: "空欄なら「講座を詳しく見る」ボタンは表示しません。" },
  { name: "line_url", label: "公式LINE URL", type: "url" },
  { name: "apply_url", label: "申込みURL", type: "url" },
  { name: "links_to_instructors", label: "「インストラクターを選んで体験会に申し込む」ボタンを表示（インストラクター一覧へ移動）", type: "checkbox", wide: true },
  { name: "is_published", label: "公開する", type: "checkbox" },
  { name: "next_step_text", label: "【特集】次のステップの文章", type: "textarea", maxLength: 2000, hint: "ここに文章を入れると、おすすめするステージの結果画面で「次のステップ」として画像・価格・申込みボタン付きで大きく案内します。空欄なら通常の講座カードです。" },
  { name: "next_step_title", label: "【特集】見出し", type: "text", maxLength: 100, hint: "空欄なら「あなたにおすすめの次のステップ」" },
  { name: "image_url", label: "【特集】案内画像（サムネイル）", type: "image" },
  { name: "start_label", label: "【特集】開始時期（例：2027年スタート！）", type: "text", maxLength: 100 },
  { name: "catch_copy", label: "【特集】キャッチコピー", type: "text", maxLength: 200, wide: true },
  { name: "learnings", label: "【特集】講座で学べること（1行に1つ）", type: "textarea", maxLength: 2000 },
  { name: "regular_price_text", label: "【特集】通常価格（例：66,000円）", type: "text", maxLength: 50, hint: "取り消し線つきで表示します。特別価格が空欄なら表示しません。" },
  { name: "sale_price_label", label: "【特集】特別価格の名前（例：今回のモニター価格）", type: "text", maxLength: 50 },
  { name: "sale_price_text", label: "【特集】特別価格（例：39,800円）", type: "text", maxLength: 50, hint: "入力した講座だけ、結果画面に価格を大きな赤文字で表示します。" },
  { name: "apply_label", label: "【特集】申込みボタンの文字", type: "text", maxLength: 60, hint: "ボタンの移動先は上の「申込みURL」です。" },
];

export function CoursesAdmin({ items }: { items: Record<string, unknown>[] }) {
  return (
    <RecordManager
      items={items}
      fields={FIELDS}
      endpoint="/api/admin/courses"
      noun="講座"
      newDefaults={{ links_to_instructors: false, is_published: false, sort_order: 100, recommend_stages: [], related_stages: [] }}
      itemTitle={(i) => (i.next_step_text ? "【特集】" : "") + String(i.name)}
      itemSummary={(i) =>
        `${i.is_published ? "公開" : "非公開"}／おすすめ：${(i.recommend_stages as number[]).map((s) => `S${s}`).join("・") || "なし"}／関連：${
          (i.related_stages as number[]).map((s) => `S${s}`).join("・") || "なし"
        }／リンク：${["detail_url", "line_url", "apply_url", "video_url"].filter((k) => i[k]).length}件`
      }
    />
  );
}

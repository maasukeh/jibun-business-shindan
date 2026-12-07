"use client";

import { adminFetch } from "./api";
import { RecordForm, type FieldSpec } from "./RecordForm";

const FIELDS: FieldSpec[] = [
  { name: "app_title", label: "アプリタイトル", type: "text", required: true, maxLength: 60 },
  { name: "is_public", label: "診断を一般公開する（外すと「準備中」表示）", type: "checkbox" },
  { name: "catch_copy", label: "キャッチコピー", type: "text", required: true, maxLength: 100, wide: true },
  { name: "sub_copy", label: "サブコピー", type: "text", required: true, maxLength: 200, wide: true },
  { name: "operator_name", label: "運営者名", type: "text", maxLength: 60 },
  { name: "operator_title", label: "運営者の肩書き", type: "text", maxLength: 120 },
  { name: "operator_photo_url", label: "運営者写真", type: "image", wide: true },
  { name: "operator_profile", label: "運営者プロフィール", type: "textarea", maxLength: 2000 },
  { name: "line_url", label: "公式LINE URL", type: "url", hint: "空欄なら結果画面のLINEボタンは表示しません。" },
  { name: "booking_url", label: "体験会・個別相談の予約URL", type: "url", hint: "空欄なら予約ボタンは表示しません。" },
  { name: "contact_url", label: "問い合わせURL", type: "url" },
  { name: "instructor_order_mode", label: "インストラクター一覧の表示順", type: "select", options: [["random", "アクセスごとにランダム（公平性のため推奨）"], ["manual", "表示順の数字どおり"]] },
  { name: "ga4_id", label: "Google アナリティクス4 測定ID（任意）", type: "text", maxLength: 30, hint: "例：G-XXXXXXXXXX。登録するとサイト全体で計測タグを読み込みます。プライバシーポリシーへの記載が必要です。" },
  { name: "meta_pixel_id", label: "Meta（Facebook/Instagram）ピクセルID（任意）", type: "text", maxLength: 30, hint: "数字のみ。広告出稿時の計測用。プライバシーポリシーへの記載が必要です。" },
  { name: "retention_days", label: "診断データの保存期間（日）", type: "number", hint: "30〜3650日。「診断データ」画面の「保存期間を過ぎたデータを削除」で、この日数より古いデータを削除します。" },
  { name: "privacy_policy", label: "プライバシーポリシー", type: "textarea", maxLength: 20000 },
  { name: "terms", label: "利用規約（ご利用にあたって）", type: "textarea", maxLength: 20000 },
];

export function SettingsAdmin({ initial }: { initial: Record<string, unknown> }) {
  return (
    <RecordForm
      fields={FIELDS}
      initial={initial}
      onSubmit={async (v) => {
        const r = await adminFetch("/api/admin/settings", "PUT", v);
        return r.ok ? null : r.errors;
      }}
    />
  );
}

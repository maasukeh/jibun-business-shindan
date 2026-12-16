"use client";

import { adminFetch } from "./api";
import { RecordForm, type FieldSpec } from "./RecordForm";

const FIELDS: FieldSpec[] = [
  { name: "photo_url", label: "プロフィール写真", type: "image", wide: true },
  { name: "bio", label: "自己紹介", type: "textarea", maxLength: 2000 },
  { name: "specialties", label: "得意分野", type: "text", maxLength: 300 },
  { name: "area", label: "活動地域", type: "text", maxLength: 200 },
  { name: "online", label: "オンライン対応あり", type: "checkbox" },
  { name: "schedule", label: "講座日程（初級編の開講予定など）", type: "textarea", maxLength: 1000 },
  { name: "line_url", label: "公式LINE URL", type: "url" },
  { name: "website_url", label: "ホームページ・ブログ URL", type: "url", hint: "https:// から始まるURL。プロフィールに「ホームページを見る」ボタンが出ます。" },
  { name: "sns_url", label: "SNS URL（Instagram・Facebookなど）", type: "url", hint: "https:// から始まるURL。プロフィールに「SNSを見る」ボタンが出ます。" },
];

export function MyProfileAdmin({ initial }: { initial: Record<string, unknown> }) {
  return (
    <RecordForm
      fields={FIELDS}
      initial={initial}
      onSubmit={async (v) => {
        const r = await adminFetch("/api/admin/my-profile", "PATCH", v);
        return r.ok ? null : r.errors;
      }}
    />
  );
}

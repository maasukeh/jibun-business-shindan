// 公開画面・管理画面で共有するデータ型

export interface AppSettings {
  app_title: string;
  catch_copy: string;
  sub_copy: string;
  operator_name: string | null;
  operator_title: string | null;
  operator_profile: string | null;
  operator_photo_url: string | null;
  line_url: string | null;
  booking_url: string | null;
  contact_url: string | null;
  privacy_policy: string | null;
  terms: string | null;
  is_public: boolean;
  ga4_id: string | null;
  meta_pixel_id: string | null;
  retention_days: number;
  instructor_order_mode: "random" | "manual";
}

export interface Course {
  id: string;
  name: string;
  description: string | null;
  point_a: string | null;
  point_b: string | null;
  fee_text: string | null;
  owner_name: string | null;
  recommend_stages: number[];
  related_stages: number[];
  video_url: string | null;
  detail_url: string | null;
  line_url: string | null;
  apply_url: string | null;
  links_to_instructors: boolean;
  is_published: boolean;
  sort_order: number;
}

export interface Instructor {
  id: string;
  name: string;
  photo_url: string | null;
  bio: string | null;
  tier: "new" | "senior";
  fee_total: number | null;
  specialties: string | null;
  area: string | null;
  online: boolean;
  schedule: string | null;
  line_url: string | null;
  trial_url: string | null;
  website_url: string | null;
  sns_url: string | null;
  recruiting: "open" | "closed";
  hide_links_when_closed: boolean;
  sort_order: number;
  is_published: boolean;
}

/** 公開画面に渡す講座（URLそのものは渡さず、有無だけを渡す。リンクは計測用の /r/ 経由） */
export interface PublicCourse {
  id: string;
  name: string;
  description: string | null;
  point_a: string | null;
  point_b: string | null;
  fee_text: string | null;
  owner_name: string | null;
  recommend_stages: number[];
  related_stages: number[];
  video_embed: string | null;
  has_video_link: boolean;
  has_detail: boolean;
  has_line: boolean;
  has_apply: boolean;
  /** ボタンをインストラクター一覧（体験会申込み）へつなぐ */
  links_to_instructors: boolean;
}

export interface PublicSettings {
  app_title: string;
  catch_copy: string;
  sub_copy: string;
  operator_name: string | null;
  operator_title: string | null;
  operator_profile: string | null;
  operator_photo_url: string | null;
  has_line: boolean;
  has_booking: boolean;
  has_contact: boolean;
}

export const TIER_LABEL: Record<Instructor["tier"], string> = { new: "新米インストラクター", senior: "先輩インストラクター" };
export const TIER_DEFAULT_FEE: Record<Instructor["tier"], number> = { new: 66000, senior: 88000 };

export const CLICK_TARGETS = [
  "line",
  "booking",
  "contact",
  "course_detail",
  "course_line",
  "course_apply",
  "course_video",
  "instructor_list",
  "instructor_line",
  "instructor_trial",
  "instructor_web",
  "instructor_sns",
] as const;
export type ClickTarget = (typeof CLICK_TARGETS)[number];

export const CLICK_LABEL: Record<ClickTarget, string> = {
  line: "公式LINE",
  booking: "体験会・個別相談予約",
  contact: "お問い合わせ",
  course_detail: "講座詳細",
  course_line: "講座の公式LINE",
  course_apply: "講座申込み",
  course_video: "講座紹介動画",
  instructor_list: "インストラクター一覧",
  instructor_line: "インストラクターLINE",
  instructor_trial: "インストラクター体験会",
  instructor_web: "インストラクターのホームページ",
  instructor_sns: "インストラクターのSNS",
};

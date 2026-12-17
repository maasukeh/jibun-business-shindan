import "server-only";
import { cache } from "react";
import { db, enc } from "./db";
import { isDbConfigured } from "./env";
import { DEFAULT_CONFIG } from "../diagnosis/defaultConfig";
import type { DiagnosisConfig } from "../diagnosis/types";
import type { AppSettings, Course, Instructor, PublicCourse, PublicSettings } from "../types";
import { isUuid, toEmbedUrl } from "../validation";
import type { PublicTrialEvent, TrialEvent } from "../trials";

export const DEFAULT_SETTINGS: AppSettings = {
  app_title: "自分ビジネス成長ステージ診断",
  catch_copy: "今のあなたに必要な、次の一歩を見つけよう。",
  sub_copy: "15の質問から、自分ビジネスの現在地と、これから伸ばしていく力がわかります。",
  operator_name: null,
  operator_title: null,
  operator_profile: null,
  operator_photo_url: null,
  line_url: null,
  booking_url: null,
  contact_url: null,
  privacy_policy: null,
  terms: null,
  is_public: true,
  ga4_id: null,
  meta_pixel_id: null,
  retention_days: 730,
  instructor_order_mode: "random",
};

export const getSettings = cache(async (): Promise<AppSettings> => {
  if (!isDbConfigured()) return DEFAULT_SETTINGS;
  try {
    const rows = await db.select<AppSettings>("app_settings", "select=*&id=eq.1");
    return rows[0] ? { ...DEFAULT_SETTINGS, ...rows[0] } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
});

export function toPublicSettings(s: AppSettings): PublicSettings {
  return {
    app_title: s.app_title,
    catch_copy: s.catch_copy,
    sub_copy: s.sub_copy,
    operator_name: s.operator_name,
    operator_title: s.operator_title,
    operator_profile: s.operator_profile,
    operator_photo_url: s.operator_photo_url,
    has_line: Boolean(s.line_url),
    has_booking: Boolean(s.booking_url),
    has_contact: Boolean(s.contact_url),
  };
}

export interface ActiveVersion {
  id: number;
  version_no: number;
  config: DiagnosisConfig;
  /** DB未接続時は true（初期設定で動作し、結果は保存されない） */
  offline: boolean;
}

export const getActiveVersion = cache(async (): Promise<ActiveVersion> => {
  if (isDbConfigured()) {
    try {
      const rows = await db.select<{ id: number; version_no: number; config: DiagnosisConfig }>(
        "diagnosis_versions",
        "select=id,version_no,config&status=eq.published&limit=1",
      );
      if (rows[0]) return { ...rows[0], offline: false };
    } catch {
      /* フォールバック */
    }
  }
  return { id: 0, version_no: 0, config: DEFAULT_CONFIG, offline: true };
});

export async function getVersionConfig(id: number): Promise<DiagnosisConfig | null> {
  const rows = await db.select<{ config: DiagnosisConfig }>("diagnosis_versions", `select=config&id=eq.${enc(id)}`);
  return rows[0]?.config ?? null;
}

export const getPublicCourses = cache(async (): Promise<PublicCourse[]> => {
  if (!isDbConfigured()) return [];
  try {
    const rows = await db.select<Course>("courses", "select=*&is_published=eq.true&order=sort_order.asc,name.asc");
    return rows.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      point_a: c.point_a,
      point_b: c.point_b,
      fee_text: c.fee_text,
      owner_name: c.owner_name,
      recommend_stages: c.recommend_stages ?? [],
      related_stages: c.related_stages ?? [],
      video_embed: toEmbedUrl(c.video_url),
      has_video_link: Boolean(c.video_url) && !toEmbedUrl(c.video_url),
      has_detail: Boolean(c.detail_url),
      has_line: Boolean(c.line_url),
      has_apply: Boolean(c.apply_url),
      links_to_instructors: Boolean(c.links_to_instructors),
      featured: Boolean(c.next_step_text?.trim()),
      image_url: c.image_url ?? null,
      next_step_title: c.next_step_title ?? null,
      next_step_text: c.next_step_text ?? null,
      catch_copy: c.catch_copy ?? null,
      start_label: c.start_label ?? null,
      learnings: (c.learnings ?? "")
        .split("\n")
        .map((l) => l.replace(/^[・\-\s]+/, "").trim())
        .filter(Boolean),
      regular_price_text: c.sale_price_text ? c.regular_price_text ?? null : null,
      sale_price_label: c.sale_price_text ? c.sale_price_label ?? null : null,
      sale_price_text: c.sale_price_text ?? null,
      apply_label: c.apply_label ?? null,
    }));
  } catch {
    return [];
  }
});

export interface PublicInstructor {
  id: string;
  name: string;
  photo_url: string | null;
  bio: string | null;
  tier: Instructor["tier"];
  fee_total: number | null;
  specialties: string | null;
  area: string | null;
  online: boolean;
  schedule: string | null;
  recruiting: Instructor["recruiting"];
  show_line: boolean;
  /** 外部の体験会申込みページ（このアプリ内の日程が無い場合に使用） */
  show_trial: boolean;
  /** ホームページ・ブログ／SNS（募集状況に関係なく表示） */
  show_web: boolean;
  show_sns: boolean;
  /** このアプリで受付中の体験会日程（近い順） */
  events: PublicTrialEvent[];
}

function toPublicInstructor(i: Instructor, events: PublicTrialEvent[]): PublicInstructor {
  const linksVisible = !(i.recruiting === "closed" && i.hide_links_when_closed);
  return {
    id: i.id,
    name: i.name,
    photo_url: i.photo_url,
    bio: i.bio,
    tier: i.tier,
    fee_total: i.fee_total,
    specialties: i.specialties,
    area: i.area,
    online: i.online,
    schedule: i.schedule,
    recruiting: i.recruiting,
    show_line: linksVisible && Boolean(i.line_url),
    show_trial: linksVisible && Boolean(i.trial_url),
    show_web: Boolean(i.website_url),
    show_sns: Boolean(i.sns_url),
    events: i.recruiting === "open" ? events.filter((e) => e.instructor_id === i.id) : [],
  };
}

/** 受付中・公開中・これから開催の体験会（残席つき） */
export async function getUpcomingEvents(instructorIds: string[]): Promise<PublicTrialEvent[]> {
  const ids = instructorIds.filter(isUuid);
  if (!isDbConfigured() || ids.length === 0) return [];
  try {
    const events = await db.select<TrialEvent>(
      "trial_events",
      `select=*&instructor_id=in.(${ids.join(",")})&is_published=eq.true&status=eq.open&starts_at=gt.${enc(new Date().toISOString())}&order=starts_at.asc&limit=200`,
    );
    if (events.length === 0) return [];
    const seats = await db.select<{ event_id: string; seats_left: number }>(
      "trial_event_seats",
      `select=event_id,seats_left&event_id=in.(${events.map((e) => e.id).join(",")})`,
    );
    const left = new Map(seats.map((x) => [x.event_id, x.seats_left]));
    return events.map((e) => ({
      id: e.id,
      instructor_id: e.instructor_id,
      title: e.title,
      starts_at: e.starts_at,
      ends_at: e.ends_at,
      format: e.format,
      venue: e.venue,
      fee_text: e.fee_text,
      note: e.note,
      seats_left: Math.max(0, left.get(e.id) ?? e.capacity),
    }));
  } catch {
    return [];
  }
}

export async function getPublicInstructors(): Promise<PublicInstructor[]> {
  if (!isDbConfigured()) return [];
  try {
    const rows = await db.select<Instructor>("instructors", "select=*&is_published=eq.true&order=sort_order.asc,name.asc");
    const events = await getUpcomingEvents(rows.map((r) => r.id));
    return rows.map((i) => toPublicInstructor(i, events));
  } catch {
    return [];
  }
}

export async function getPublicInstructor(id: string): Promise<PublicInstructor | null> {
  if (!isDbConfigured() || !isUuid(id)) return null;
  try {
    const rows = await db.select<Instructor>("instructors", `select=*&id=eq.${enc(id)}&is_published=eq.true`);
    if (!rows[0]) return null;
    return toPublicInstructor(rows[0], await getUpcomingEvents([id]));
  } catch {
    return null;
  }
}

-- 自分ビジネス成長ステージ診断：データベース定義（Supabase / PostgreSQL 15+）
-- 方針：
--   * すべてのテーブルで RLS を有効化し、anon / authenticated ロールには一切のポリシーを付与しない。
--     → ブラウザに公開される anon キーではデータを読み書きできない。
--   * 読み書きはサーバー（Next.js の API ルート）が service_role キーで行い、
--     管理者確認・入力検証・送信回数制限はサーバー側で実施する。

create extension if not exists pgcrypto;

-- ───────────────── 基本設定（1行のみ）
create table if not exists app_settings (
  id smallint primary key default 1 check (id = 1),
  app_title text not null default '自分ビジネス成長ステージ診断',
  catch_copy text not null default '今のあなたに必要な、次の一歩を見つけよう。',
  sub_copy text not null default '15の質問から、自分ビジネスの現在地と、これから伸ばしていく力がわかります。',
  operator_name text,
  operator_title text,
  operator_profile text,
  operator_photo_url text,
  line_url text,
  booking_url text,
  contact_url text,
  privacy_policy text,
  terms text,
  is_public boolean not null default true,
  ga4_id text,
  meta_pixel_id text,
  retention_days integer not null default 730 check (retention_days between 30 and 3650),
  instructor_order_mode text not null default 'random' check (instructor_order_mode in ('random', 'manual')),
  updated_at timestamptz not null default now()
);

-- ───────────────── 管理者
create table if not exists admin_users (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique,                    -- Supabase Auth のユーザーID（初回ログイン時に自動で紐づけ）
  email text not null unique check (email = lower(email)),
  display_name text,
  role text not null default 'editor' check (role in ('owner', 'editor')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);

-- ───────────────── 診断バージョン（質問・選択肢・配点・判定ルール・ステージ内容のスナップショット）
create table if not exists diagnosis_versions (
  id bigint generated always as identity primary key,
  version_no integer not null unique,
  status text not null check (status in ('draft', 'published', 'archived')),
  config jsonb not null,
  note text,
  created_at timestamptz not null default now(),
  created_by text,
  published_at timestamptz
);
create unique index if not exists one_published_version on diagnosis_versions ((status)) where status = 'published';
create unique index if not exists one_draft_version on diagnosis_versions ((status)) where status = 'draft';

-- 公開済み・アーカイブ済みのバージョン設定は変更不可（過去の診断結果の根拠を守る）
create or replace function protect_version_config() returns trigger language plpgsql as $$
begin
  if old.status <> 'draft' and new.config is distinct from old.config then
    raise exception 'published or archived diagnosis versions are immutable';
  end if;
  if old.status = 'archived' and new.status <> 'archived' then
    raise exception 'archived versions cannot be re-activated; create a new version instead';
  end if;
  return new;
end $$;
drop trigger if exists trg_protect_version_config on diagnosis_versions;
create trigger trg_protect_version_config before update on diagnosis_versions
  for each row execute function protect_version_config();

-- ───────────────── 診断セッション（匿名）
create table if not exists diagnosis_sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null,               -- 本人の端末だけが知るトークンのハッシュ（他人による改ざん防止）
  version_id bigint not null references diagnosis_versions(id),
  created_at timestamptz not null default now(),
  source text not null default 'direct',
  referrer_host text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_term text,
  utm_content text,
  device text check (device in ('mobile', 'tablet', 'desktop')),
  reached_question integer not null default 0 check (reached_question between 0 and 100),
  completed boolean not null default false,
  completed_at timestamptz,
  stage integer,
  matched_rule_id text,
  ability_scores jsonb,
  answers jsonb
);
create index if not exists idx_sessions_created on diagnosis_sessions (created_at desc);
create index if not exists idx_sessions_stage on diagnosis_sessions (stage) where completed;
create index if not exists idx_sessions_source on diagnosis_sessions (source);

create table if not exists diagnosis_answers (
  session_id uuid not null references diagnosis_sessions(id) on delete cascade,
  question_id text not null,
  question_text text not null,
  value integer not null,
  label text not null,
  score numeric not null,
  primary key (session_id, question_id)
);

-- ───────────────── 講座
create table if not exists courses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  point_a text,                           -- 受講前の状態（A地点）
  point_b text,                           -- 受講後に目指す状態（B地点）
  fee_text text,                          -- 受講料の表示文（未確定なら空欄＝非表示）
  owner_name text,                        -- 担当者
  recommend_stages integer[] not null default '{}',
  related_stages integer[] not null default '{}',
  video_url text,
  detail_url text,
  line_url text,
  apply_url text,
  links_to_instructors boolean not null default false, -- 講座カードのボタンをインストラクター一覧（体験会申込み）へつなぐ
  is_published boolean not null default true,
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ───────────────── 初級編インストラクター
create table if not exists instructors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  photo_url text,
  bio text,
  tier text not null check (tier in ('new', 'senior')),   -- new=新米 / senior=先輩
  fee_total integer check (fee_total is null or fee_total between 0 and 10000000), -- 半年間の受講料総額（円）
  specialties text,
  area text,
  online boolean not null default false,
  schedule text,
  line_url text,
  trial_url text,
  recruiting text not null default 'open' check (recruiting in ('open', 'closed')),
  hide_links_when_closed boolean not null default true,
  sort_order integer not null default 100,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ───────────────── 計測イベント（匿名）
create table if not exists tracking_events (
  id bigint generated always as identity primary key,
  session_id uuid references diagnosis_sessions(id) on delete cascade,
  event_type text not null check (event_type in ('start', 'complete', 'click')),
  target_type text check (target_type in (
    'line', 'booking', 'contact', 'course_detail', 'course_line', 'course_apply', 'course_video',
    'instructor_list', 'instructor_line', 'instructor_trial'
  )),
  target_id uuid,
  source text,
  created_at timestamptz not null default now()
);
create index if not exists idx_events_created on tracking_events (created_at desc);
create index if not exists idx_events_target on tracking_events (target_type, target_id);

-- ───────────────── 管理者が入力する実績（クリック数からは推測しない値）
create table if not exists manual_metrics (
  month date primary key check (extract(day from month) = 1),
  line_friends integer check (line_friends >= 0),
  trial_bookings integer check (trial_bookings >= 0),
  consultations integer check (consultations >= 0),
  contracts integer check (contracts >= 0),
  revenue bigint check (revenue >= 0),
  note text,
  updated_at timestamptz not null default now(),
  updated_by text
);

-- ───────────────── 送信回数制限
create table if not exists rate_limits (
  key text not null,
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (key, window_start)
);

-- ───────────────── アクセス制御
do $$
declare t text;
begin
  foreach t in array array[
    'app_settings','admin_users','diagnosis_versions','diagnosis_sessions','diagnosis_answers',
    'courses','instructors','tracking_events','manual_metrics','rate_limits'
  ] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on table %I from anon, authenticated', t);
  end loop;
end $$;
-- ポリシーは意図的に作成しない（anon / authenticated は全件拒否）。service_role は RLS をバイパスする。
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

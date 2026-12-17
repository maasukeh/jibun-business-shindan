-- Supabase の SQL Editor にこのファイルの内容をすべて貼り付けて「Run」してください（初回のみ）

-- ===== supabase/migrations/0001_schema.sql =====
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

-- ===== supabase/migrations/0002_functions.sql =====
-- サーバー（service_role）からのみ呼び出す関数群

-- 送信回数制限：許可なら true
create or replace function hit_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean language plpgsql as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  c integer;
begin
  insert into rate_limits (key, window_start, count) values (p_key, w, 1)
  on conflict (key, window_start) do update set count = rate_limits.count + 1
  returning count into c;
  -- 古い記録を時々掃除
  if random() < 0.01 then
    delete from rate_limits where window_start < now() - interval '1 day';
  end if;
  return c <= p_limit;
end $$;

-- 診断開始
create or replace function create_diagnosis_session(
  p_token_hash text, p_version_id bigint, p_source text, p_referrer_host text, p_utm jsonb, p_device text
) returns uuid language plpgsql as $$
declare sid uuid;
begin
  insert into diagnosis_sessions (token_hash, version_id, source, referrer_host,
    utm_source, utm_medium, utm_campaign, utm_term, utm_content, device)
  values (p_token_hash, p_version_id, coalesce(nullif(p_source, ''), 'direct'), p_referrer_host,
    p_utm->>'utm_source', p_utm->>'utm_medium', p_utm->>'utm_campaign', p_utm->>'utm_term', p_utm->>'utm_content',
    case when p_device in ('mobile','tablet','desktop') then p_device end)
  returning id into sid;
  insert into tracking_events (session_id, event_type, source)
  values (sid, 'start', coalesce(nullif(p_source, ''), 'direct'));
  return sid;
end $$;

-- 到達した質問番号の更新（本人トークン必須）
create or replace function record_diagnosis_progress(p_session_id uuid, p_token_hash text, p_reached integer)
returns boolean language plpgsql as $$
begin
  update diagnosis_sessions
     set reached_question = greatest(reached_question, least(greatest(p_reached, 0), 100))
   where id = p_session_id and token_hash = p_token_hash;
  return found;
end $$;

-- 診断完了：点数・ステージはサーバー側で再計算した値のみ受け付ける
create or replace function complete_diagnosis_session(
  p_session_id uuid, p_token_hash text, p_answers jsonb, p_answer_rows jsonb,
  p_scores jsonb, p_stage integer, p_rule_id text, p_reached integer
) returns boolean language plpgsql as $$
declare was_completed boolean; src text;
begin
  select completed, source into was_completed, src from diagnosis_sessions
   where id = p_session_id and token_hash = p_token_hash for update;
  if not found then return false; end if;

  update diagnosis_sessions set
    completed = true,
    completed_at = now(),
    answers = p_answers,
    ability_scores = p_scores,
    stage = p_stage,
    matched_rule_id = p_rule_id,
    reached_question = greatest(reached_question, p_reached)
  where id = p_session_id;

  delete from diagnosis_answers where session_id = p_session_id;
  insert into diagnosis_answers (session_id, question_id, question_text, value, label, score)
  select p_session_id, r->>'question_id', r->>'question_text', (r->>'value')::int, r->>'label', (r->>'score')::numeric
    from jsonb_array_elements(p_answer_rows) r;

  if not was_completed then
    insert into tracking_events (session_id, event_type, source) values (p_session_id, 'complete', src);
  end if;
  return true;
end $$;

-- リンククリックの記録（セッションは任意。存在しないIDは無視）
create or replace function record_click(p_session_id uuid, p_target_type text, p_target_id uuid)
returns void language plpgsql as $$
declare sid uuid; src text;
begin
  if p_session_id is not null then
    select id, source into sid, src from diagnosis_sessions where id = p_session_id;
  end if;
  insert into tracking_events (session_id, event_type, target_type, target_id, source)
  values (sid, 'click', p_target_type, p_target_id, src);
end $$;

-- 公開：下書きを公開版にし、旧公開版をアーカイブ
create or replace function publish_diagnosis_version(p_version_id bigint)
returns void language plpgsql as $$
begin
  if not exists (select 1 from diagnosis_versions where id = p_version_id and status = 'draft') then
    raise exception 'version % is not a draft', p_version_id;
  end if;
  update diagnosis_versions set status = 'archived' where status = 'published';
  update diagnosis_versions set status = 'published', published_at = now() where id = p_version_id;
end $$;

-- 保存期間を過ぎた診断データの削除（件数を返す）
create or replace function purge_old_sessions(p_days integer)
returns integer language plpgsql as $$
declare n integer;
begin
  if p_days < 30 then raise exception 'retention must be >= 30 days'; end if;
  delete from tracking_events where created_at < now() - make_interval(days => p_days);
  delete from diagnosis_sessions where created_at < now() - make_interval(days => p_days);
  get diagnostics n = row_count;
  return n;
end $$;

-- 管理ダッシュボード集計（期間：p_from 以上 p_to 未満）
create or replace function admin_dashboard(p_from timestamptz, p_to timestamptz)
returns jsonb language sql stable as $$
with s as (
  select * from diagnosis_sessions where created_at >= p_from and created_at < p_to
),
e as (
  select * from tracking_events where created_at >= p_from and created_at < p_to and event_type = 'click'
),
totals as (
  select count(*) as starts, count(*) filter (where completed) as completes from s
)
select jsonb_build_object(
  'starts', (select starts from totals),
  'completes', (select completes from totals),
  'completion_rate', (select case when starts = 0 then 0 else round(completes::numeric * 100 / starts, 1) end from totals),
  'stages', coalesce((
    select jsonb_agg(jsonb_build_object('stage', stage, 'count', c) order by stage)
    from (select stage, count(*) c from s where completed group by stage) x), '[]'::jsonb),
  'ability_avg', coalesce((
    select jsonb_object_agg(k, avg_score)
    from (select key k, round(avg((value)::numeric), 1) avg_score
          from s, jsonb_each_text(s.ability_scores) where s.completed group by key) x), '{}'::jsonb),
  'clicks', coalesce((
    select jsonb_object_agg(target_type, c) from (select target_type, count(*) c from e group by target_type) x), '{}'::jsonb),
  'sources', coalesce((
    select jsonb_agg(jsonb_build_object('source', source, 'starts', st, 'completes', co) order by st desc)
    from (select source, count(*) st, count(*) filter (where completed) co from s group by source) x), '[]'::jsonb),
  'reached', coalesce((
    select jsonb_agg(jsonb_build_object('question', reached_question, 'count', c) order by reached_question)
    from (select reached_question, count(*) c from s where not completed group by reached_question) x), '[]'::jsonb),
  'daily', coalesce((
    select jsonb_agg(jsonb_build_object('day', d, 'starts', st, 'completes', co) order by d)
    from (select (created_at at time zone 'Asia/Tokyo')::date d, count(*) st, count(*) filter (where completed) co
          from s group by 1) x), '[]'::jsonb),
  'monthly', coalesce((
    select jsonb_agg(jsonb_build_object('month', m, 'starts', st, 'completes', co) order by m)
    from (select to_char(created_at at time zone 'Asia/Tokyo', 'YYYY-MM') m, count(*) st, count(*) filter (where completed) co
          from s group by 1) x), '[]'::jsonb),
  'instructors', coalesce((
    select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'tier', i.tier,
        'line', coalesce(x.line, 0), 'trial', coalesce(x.trial, 0)) order by i.sort_order, i.name)
    from instructors i left join (
      select target_id,
             count(*) filter (where target_type = 'instructor_line') line,
             count(*) filter (where target_type = 'instructor_trial') trial
      from e where target_type in ('instructor_line', 'instructor_trial') group by target_id) x on x.target_id = i.id), '[]'::jsonb),
  'courses', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name,
        'detail', coalesce(x.detail, 0), 'line', coalesce(x.line, 0), 'apply', coalesce(x.apply, 0), 'video', coalesce(x.video, 0))
        order by c.sort_order, c.name)
    from courses c left join (
      select target_id,
             count(*) filter (where target_type = 'course_detail') detail,
             count(*) filter (where target_type = 'course_line') line,
             count(*) filter (where target_type = 'course_apply') apply,
             count(*) filter (where target_type = 'course_video') video
      from e where target_type like 'course_%' group by target_id) x on x.target_id = c.id), '[]'::jsonb)
);
$$;

-- 関数の実行権限は service_role のみ
do $$
declare f text;
begin
  foreach f in array array[
    'hit_rate_limit(text,integer,integer)',
    'create_diagnosis_session(text,bigint,text,text,jsonb,text)',
    'record_diagnosis_progress(uuid,text,integer)',
    'complete_diagnosis_session(uuid,text,jsonb,jsonb,jsonb,integer,text,integer)',
    'record_click(uuid,text,uuid)',
    'publish_diagnosis_version(bigint)',
    'purge_old_sessions(integer)',
    'admin_dashboard(timestamptz,timestamptz)',
    'protect_version_config()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- ===== supabase/migrations/0003_storage.sql =====
-- 写真アップロード用の公開バケット（Supabase Storage）。
-- 書き込みは service_role（管理者APIのみ）。閲覧は公開URLで可能。
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('public-images', 'public-images', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- ===== supabase/migrations/0004_trials.sql =====
-- 体験会管理：インストラクターごとの日程、申込（顧客情報）、参加結果、インストラクター用ログイン

-- ───────────────── 管理画面アカウントに「インストラクター」権限を追加
alter table admin_users drop constraint if exists admin_users_role_check;
alter table admin_users add constraint admin_users_role_check check (role in ('owner', 'editor', 'instructor'));
alter table admin_users add column if not exists instructor_id uuid references instructors(id) on delete set null;
alter table admin_users drop constraint if exists admin_users_instructor_role;
alter table admin_users add constraint admin_users_instructor_role
  check ((role = 'instructor' and instructor_id is not null) or (role <> 'instructor' and instructor_id is null));

-- ───────────────── 体験会の日程
create table if not exists trial_events (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references instructors(id) on delete cascade,
  title text not null default '体験会',
  starts_at timestamptz not null,
  ends_at timestamptz,
  format text not null default 'online' check (format in ('online', 'offline', 'both')),
  venue text,                              -- 会場名・住所の目安・「Zoom」など（URLは申込者に個別連絡）
  capacity integer not null default 5 check (capacity between 1 and 500),
  fee_text text,                           -- 体験会の参加費（未確定・無料の場合は記入方針を管理者が決める）
  note text,
  status text not null default 'open' check (status in ('open', 'closed', 'cancelled')),
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by text,
  check (ends_at is null or ends_at > starts_at)
);
create index if not exists idx_trial_events_instructor on trial_events (instructor_id, starts_at);

-- ───────────────── 体験会への申込（個人情報を含む：本人の同意を得て取得）
create table if not exists trial_applications (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references trial_events(id) on delete restrict,
  instructor_id uuid not null references instructors(id) on delete restrict,
  created_at timestamptz not null default now(),
  -- 申込者が入力
  name text not null,
  email text not null,
  phone text not null,
  age_group text,
  area text,
  line_id text,
  facebook_name text,
  message text,
  consent_privacy boolean not null check (consent_privacy),
  consent_share_result boolean not null default false,
  -- 本人が共有に同意した場合のみ：診断結果のスナップショット（ステージと6能力の点数）
  diagnosis_session_id uuid references diagnosis_sessions(id) on delete set null,
  shared_result jsonb,
  -- インストラクター・管理者が入力
  status text not null default 'applied'
    check (status in ('applied', 'confirmed', 'attended', 'no_show', 'cancelled')),
  outcome text not null default 'undecided'
    check (outcome in ('undecided', 'considering', 'enrolled', 'declined')),
  enrolled_course text,
  client_profile text,                     -- どんな方か（参加後の印象・背景など）
  result_note text,                        -- 結果どうなったか・次の対応
  follow_up_on date,
  updated_at timestamptz not null default now(),
  updated_by text,
  check ((not consent_share_result and shared_result is null) or consent_share_result)
);
create index if not exists idx_trial_apps_instructor on trial_applications (instructor_id, created_at desc);
create index if not exists idx_trial_apps_event on trial_applications (event_id);

-- ───────────────── アクセス制御（これまでと同様、サーバーのみ）
alter table trial_events enable row level security;
alter table trial_applications enable row level security;
revoke all on table trial_events, trial_applications from anon, authenticated;
grant all on table trial_events, trial_applications to service_role;

-- ───────────────── 体験会への申込（定員・受付状態を確認してから登録）
create or replace function apply_trial(
  p_event_id uuid, p_name text, p_email text, p_phone text, p_age_group text, p_area text,
  p_line_id text, p_facebook_name text, p_message text,
  p_share_result boolean, p_diagnosis_session_id uuid, p_shared_result jsonb
) returns jsonb language plpgsql as $$
declare ev trial_events; ins instructors; used integer; aid uuid;
begin
  select * into ev from trial_events where id = p_event_id for update;
  if not found or not ev.is_published then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  select * into ins from instructors where id = ev.instructor_id;
  if not ins.is_published or ins.recruiting <> 'open' then return jsonb_build_object('ok', false, 'reason', 'not_recruiting'); end if;
  if ev.status <> 'open' then return jsonb_build_object('ok', false, 'reason', 'closed'); end if;
  if ev.starts_at <= now() then return jsonb_build_object('ok', false, 'reason', 'past'); end if;
  select count(*) into used from trial_applications where event_id = ev.id and status <> 'cancelled';
  if used >= ev.capacity then return jsonb_build_object('ok', false, 'reason', 'full'); end if;
  -- 同じ日程への同じメールアドレスの重複申込を防ぐ
  if exists (select 1 from trial_applications where event_id = ev.id and lower(email) = lower(p_email) and status <> 'cancelled') then
    return jsonb_build_object('ok', false, 'reason', 'duplicate');
  end if;
  insert into trial_applications (event_id, instructor_id, name, email, phone, age_group, area, line_id, facebook_name,
    message, consent_privacy, consent_share_result, diagnosis_session_id, shared_result)
  values (ev.id, ev.instructor_id, p_name, p_email, p_phone, p_age_group, p_area, p_line_id, p_facebook_name,
    p_message, true, coalesce(p_share_result, false),
    case when p_share_result then p_diagnosis_session_id end,
    case when p_share_result then p_shared_result end)
  returning id into aid;
  return jsonb_build_object('ok', true, 'id', aid);
end $$;

-- 公開用：日程ごとの残席
create or replace view trial_event_seats with (security_invoker = true) as
  select e.id as event_id,
         e.capacity - count(a.id) filter (where a.status <> 'cancelled') as seats_left
    from trial_events e left join trial_applications a on a.event_id = e.id
   group by e.id, e.capacity;
revoke all on trial_event_seats from anon, authenticated;
grant select on trial_event_seats to service_role;

-- 体験会の集計（p_instructor が null なら全員）
create or replace function trial_summary(p_from timestamptz, p_to timestamptz, p_instructor uuid default null)
returns jsonb language sql stable as $$
  with a as (
    select a.* from trial_applications a
     where a.created_at >= p_from and a.created_at < p_to
       and (p_instructor is null or a.instructor_id = p_instructor)
  )
  select jsonb_build_object(
    'applications', (select count(*) from a),
    'attended', (select count(*) from a where status = 'attended'),
    'no_show', (select count(*) from a where status = 'no_show'),
    'cancelled', (select count(*) from a where status = 'cancelled'),
    'enrolled', (select count(*) from a where outcome = 'enrolled'),
    'by_instructor', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name,
        'applications', coalesce(x.apps, 0), 'attended', coalesce(x.att, 0), 'enrolled', coalesce(x.enr, 0)) order by i.sort_order, i.name)
      from instructors i left join (
        select instructor_id, count(*) apps, count(*) filter (where status = 'attended') att,
               count(*) filter (where outcome = 'enrolled') enr
          from a group by instructor_id) x on x.instructor_id = i.id
      where p_instructor is null or i.id = p_instructor), '[]'::jsonb)
  );
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'apply_trial(uuid,text,text,text,text,text,text,text,text,boolean,uuid,jsonb)',
    'trial_summary(timestamptz,timestamptz,uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- ===== supabase/seed.sql =====
-- 自動生成ファイル（scripts/generate-seed.ts）。手で編集しないでください。
-- 初期設定・診断バージョン1・初期講座データ。未確定のURL・受講料・講師情報は空欄です。

insert into app_settings (id, operator_name, operator_title, privacy_policy, terms)
values (1, '平野雅之', '株式会社日商平野 代表取締役／ゼロイチ起業サポーター', '株式会社日商平野（以下「当社」）は、「自分ビジネス成長ステージ診断」（以下「本診断」）における利用者情報を、以下のとおり取り扱います。

1. 取得する情報
（1）診断について
診断では、お名前・メールアドレス・電話番号などの個人を特定する情報は取得しません。取得するのは、診断の回答内容、診断結果（能力別の点数・成長ステージ）、診断の開始・完了日時、到達した質問番号、流入元（参照元サイトのドメイン、URLに含まれる広告計測用パラメータ）、端末の種類（スマートフォン／タブレット／パソコン）、診断結果画面のリンクのクリック記録です。これらは端末ごとに発行される匿名のIDで管理します。
（2）体験会のお申し込みについて
体験会にお申し込みいただく場合に限り、ご本人の同意のうえで、お名前、メールアドレス、電話番号、年代、お住まいの地域、LINE ID・Facebookのお名前（任意）、ご相談内容を取得します。ご本人が共有に同意した場合のみ、診断結果（成長ステージと6つの能力の点数）を添付します。また、体験会への参加状況やその後のご案内の記録を保存します。

2. 利用目的
・診断結果の表示
・診断内容や講座のご案内の改善、商品開発、事業改善のための統計的な分析
・体験会のご連絡・運営、およびその後の講座のご案内

3. 端末への保存
回答途中の内容は、再読み込みしても続きから再開できるよう、お使いのブラウザ内（ローカルストレージ）に保存します。「もう一度診断する」を押すと消去されます。

4. 第三者提供・共同利用
法令に基づく場合を除き、取得した情報を本人の同意なく第三者に提供しません。体験会のお申し込み情報は、当社と、お申し込み先の担当インストラクターが、上記の利用目的の範囲で利用します。

ご本人からの開示・訂正・削除のご依頼には、お問い合わせ窓口で対応します。

5. 外部サービス
データの保存にはクラウドサービス（Supabase）を利用します。広告効果の計測ツールを導入する場合は、本ページでその名称と送信される情報をお知らせします。

6. 保存期間
診断データは、当社が定める保存期間の経過後に削除します。

7. お問い合わせ
本ポリシーに関するお問い合わせは、本サイトのお問い合わせ窓口までご連絡ください。

制定日：（公開日を記入してください）', '1. 本診断は、ご自身の回答を整理するためのものであり、科学的に検証された能力検査や、売上・収入の予測ではありません。
2. 診断結果や表示される目標は取り組みの目安であり、売上・年収などの成果を保証するものではありません。
3. 本診断の利用は無料です。講座へのお申し込みは任意です。
4. 本診断の内容は予告なく変更・終了する場合があります。
5. 本診断の利用により生じた損害について、当社に故意または重過失がある場合を除き、当社は責任を負いません。')
on conflict (id) do nothing;

insert into diagnosis_versions (version_no, status, config, note, created_by, published_at)
select 1, 'published', '{"questions":[{"id":"q1","text":"現在の自分ビジネスの状況を教えてください。","published":true,"options":[{"value":0,"label":"これから始めたい","score":0},{"value":1,"label":"準備中・まだ販売していない","score":1},{"value":2,"label":"すでに販売している","score":2},{"value":3,"label":"継続的に販売している","score":3},{"value":4,"label":"事業の拡大に取り組んでいる","score":4}]},{"id":"q2","text":"現在の平均月間売上を教えてください。","published":true,"options":[{"value":0,"label":"まだ売上がない","score":0},{"value":1,"label":"3万円未満","score":1},{"value":2,"label":"3万円以上15万円未満","score":2},{"value":3,"label":"15万円以上80万円未満","score":3},{"value":4,"label":"80万円以上","score":4}]},{"id":"q3","text":"現在販売している主力商品の価格は？","published":true,"options":[{"value":0,"label":"まだ商品がない","score":0},{"value":1,"label":"1万円未満","score":1},{"value":2,"label":"1万円以上10万円未満","score":2},{"value":3,"label":"10万円以上30万円未満","score":3},{"value":4,"label":"30万円以上","score":4}]},{"id":"q4","text":"これまでの経験や強みを理解していますか？","published":true,"options":[{"value":0,"label":"まだできていない","score":0},{"value":1,"label":"少し取り組んでいる","score":1},{"value":2,"label":"ある程度できている","score":2},{"value":3,"label":"だいたいできている","score":3},{"value":4,"label":"安定して実践できている","score":4}]},{"id":"q5","text":"自分が誰のお役に立てるのか明確ですか？","published":true,"options":[{"value":0,"label":"まだできていない","score":0},{"value":1,"label":"少し取り組んでいる","score":1},{"value":2,"label":"ある程度できている","score":2},{"value":3,"label":"だいたいできている","score":3},{"value":4,"label":"安定して実践できている","score":4}]},{"id":"q6","text":"お客様の悩みと理想の未来を説明できますか？","published":true,"options":[{"value":0,"label":"まだできていない","score":0},{"value":1,"label":"少し取り組んでいる","score":1},{"value":2,"label":"ある程度できている","score":2},{"value":3,"label":"だいたいできている","score":3},{"value":4,"label":"安定して実践できている","score":4}]},{"id":"q7","text":"お客様が変化できる商品を設計できますか？","published":true,"options":[{"value":0,"label":"まだできていない","score":0},{"value":1,"label":"少し取り組んでいる","score":1},{"value":2,"label":"ある程度できている","score":2},{"value":3,"label":"だいたいできている","score":3},{"value":4,"label":"安定して実践できている","score":4}]},{"id":"q8","text":"商品価格に納得して案内できますか？","published":true,"options":[{"value":0,"label":"まだできていない","score":0},{"value":1,"label":"少し取り組んでいる","score":1},{"value":2,"label":"ある程度できている","score":2},{"value":3,"label":"だいたいできている","score":3},{"value":4,"label":"安定して実践できている","score":4}]},{"id":"q9","text":"新しいお客様と出会う方法を持っていますか？","published":true,"options":[{"value":0,"label":"まだできていない","score":0},{"value":1,"label":"少し取り組んでいる","score":1},{"value":2,"label":"ある程度できている","score":2},{"value":3,"label":"だいたいできている","score":3},{"value":4,"label":"安定して実践できている","score":4}]},{"id":"q10","text":"毎月継続して新規のお客様と出会えていますか？","published":true,"options":[{"value":0,"label":"まだできていない","score":0},{"value":1,"label":"少し取り組んでいる","score":1},{"value":2,"label":"ある程度できている","score":2},{"value":3,"label":"だいたいできている","score":3},{"value":4,"label":"安定して実践できている","score":4}]},{"id":"q11","text":"売り込むことへの不安があっても商品を案内できますか？","published":true,"options":[{"value":0,"label":"まだできていない","score":0},{"value":1,"label":"少し取り組んでいる","score":1},{"value":2,"label":"ある程度できている","score":2},{"value":3,"label":"だいたいできている","score":3},{"value":4,"label":"安定して実践できている","score":4}]},{"id":"q12","text":"結果が出なくても行動を続けられますか？","published":true,"options":[{"value":0,"label":"まだできていない","score":0},{"value":1,"label":"少し取り組んでいる","score":1},{"value":2,"label":"ある程度できている","score":2},{"value":3,"label":"だいたいできている","score":3},{"value":4,"label":"安定して実践できている","score":4}]},{"id":"q13","text":"行動を振り返り、改善できますか？","published":true,"options":[{"value":0,"label":"まだできていない","score":0},{"value":1,"label":"少し取り組んでいる","score":1},{"value":2,"label":"ある程度できている","score":2},{"value":3,"label":"だいたいできている","score":3},{"value":4,"label":"安定して実践できている","score":4}]},{"id":"q14","text":"売上・利益・必要な販売人数を把握していますか？","published":true,"options":[{"value":0,"label":"まだできていない","score":0},{"value":1,"label":"少し取り組んでいる","score":1},{"value":2,"label":"ある程度できている","score":2},{"value":3,"label":"だいたいできている","score":3},{"value":4,"label":"安定して実践できている","score":4}]},{"id":"q15","text":"AI・動画・予約・決済などを使った販売の仕組みがありますか？","published":true,"options":[{"value":0,"label":"まだできていない","score":0},{"value":1,"label":"少し取り組んでいる","score":1},{"value":2,"label":"ある程度できている","score":2},{"value":3,"label":"だいたいできている","score":3},{"value":4,"label":"安定して実践できている","score":4}]}],"abilities":[{"key":"self_understanding","name":"自己理解力","description":"自分の経験や強みを知り、誰のお役に立てるかを言葉にする力","questionIds":["q4","q5"]},{"key":"product_design","name":"商品設計力","description":"お客様の悩みと理想の未来をつなぐ商品をつくる力","questionIds":["q6","q7"]},{"key":"marketing","name":"集客力","description":"新しいお客様と継続して出会う力","questionIds":["q9","q10"]},{"key":"sales","name":"セールス力","description":"価格に納得し、不安があっても商品を案内できる力","questionIds":["q8","q11"]},{"key":"persistence","name":"行動継続力","description":"行動を続け、振り返って改善していく力","questionIds":["q12","q13"]},{"key":"management","name":"経営・仕組み化力","description":"数字を把握し、販売の仕組みを整える力","questionIds":["q14","q15"]}],"rules":[{"id":"stage1","stage":1,"description":"これから始める段階、または販売する商品がまだない段階と回答されています。","groups":[{"mode":"any","conditions":[{"type":"answer","questionId":"q1","op":"in","values":[0,1]},{"type":"answer","questionId":"q3","op":"eq","value":0}]}]},{"id":"stage2","stage":2,"description":"販売している主力商品の価格が10万円未満と回答されています。","groups":[{"mode":"all","conditions":[{"type":"answer","questionId":"q3","op":"in","values":[1,2]}]}]},{"id":"stage3","stage":3,"description":"10万円以上の商品をお持ちで、平均月間売上が15万円未満と回答されています。","groups":[{"mode":"all","conditions":[{"type":"answer","questionId":"q2","op":"in","values":[0,1,2]}]}]},{"id":"stage5","stage":5,"description":"平均月間売上80万円以上、主力商品30万円以上で、経営・仕組み化力が50点以上と回答されています。","groups":[{"mode":"all","conditions":[{"type":"answer","questionId":"q2","op":"eq","value":4},{"type":"answer","questionId":"q3","op":"eq","value":4},{"type":"ability","ability":"management","op":"gte","value":50}]}]}],"fallbackStage":4,"stages":[{"stage":1,"name":"可能性発見ステージ","message":"あなたの過去は、誰かの未来になります。\n今は、自分の経験や強みを知り、誰かのお役に立つことから始める段階です。","actions":["好きなこと、得意なことを書き出す","過去の経験から誰かに伝えられることを探す","小さな一歩を踏み出す"],"goal":"毎月3万円の売上を安定して作ることを目指します。","note":"目標は取り組みの目安であり、売上の達成を保証するものではありません。","showInstructors":true},{"stage":2,"name":"商品づくりステージ","message":"あなたの経験は、まだまだ価値に変えられます。\n新しい資格を取得する前に、今ある経験を商品にしてみましょう。","actions":["誰のどんな悩みを解決できるか整理する","お客様のA地点とB地点を明確にする","販売価格10万円の商品を設計する"],"goal":"販売価格10万円の自分の商品と、商品説明資料を完成させます。","note":"「10万円」はあなたが作る商品の販売価格です。講座の受講料ではありません。","showInstructors":false},{"stage":3,"name":"売上安定ステージ","message":"あなたにはすでに商品や経験があります。\nこれからは、お客様との出会いを増やし、継続的に売上を作る仕組みを育てましょう。","actions":["毎月の販売目標を決める","新規顧客との出会いを習慣化する","体験会から商品販売への流れを整理する"],"goal":"安定した売上を作るための行動を実践します。ビジネスマインド中級編では、毎月15万円の安定売上を目指します。","note":"目標は取り組みの目安であり、売上の達成を保証するものではありません。","showInstructors":false},{"stage":4,"name":"価値拡大ステージ","message":"今まで積み重ねてきた経験を活かし、お客様にさらに大きな変化を提供する段階です。","actions":["お客様に提供できる変化を再定義する","長期的なサポート商品を設計する","集客と販売の一部を仕組み化する"],"goal":"販売価格30万円の商品と販売導線を完成させます。","note":"「30万円」はあなたが作る商品の販売価格です。講座の受講料ではありません。","showInstructors":false},{"stage":5,"name":"経営者成長ステージ","message":"自分一人の力で売上を作る段階から、人や仕組みを活用する経営者への成長を考える段階です。","actions":["売上だけでなく利益と稼働時間を把握する","集客、販売、運営の一部を仕組み化する","事業の成長計画を作る"],"goal":"年収1,000万円を目指せる事業基盤を作ります。","note":"年収（個人の収入）と年間売上は異なります。収入の達成を保証するものではありません。個別相談で現在の事業や適性を確認したうえでご案内します。","extra":"募集人数：5名限定","showInstructors":false}],"scoreBands":[{"min":0,"max":24,"comment":"これから育てていける力です。"},{"min":25,"max":49,"comment":"少しずつ成長している力です。"},{"min":50,"max":74,"comment":"すでに身についてきている力です。"},{"min":75,"max":100,"comment":"あなたの強みとして活かしていける力です。"}],"consistencyChecks":[{"id":"start_but_sales","message":"「これから始めたい」と回答されていますが、月間売上が「ある」と回答されています。","conditions":[{"type":"answer","questionId":"q1","op":"eq","value":0},{"type":"answer","questionId":"q2","op":"gte","value":1}],"questionIds":["q1","q2"]},{"id":"no_product_but_sales","message":"主力商品が「まだない」と回答されていますが、月間売上が「ある」と回答されています。","conditions":[{"type":"answer","questionId":"q3","op":"eq","value":0},{"type":"answer","questionId":"q2","op":"gte","value":1}],"questionIds":["q2","q3"]},{"id":"selling_but_no_product","message":"「販売している」と回答されていますが、主力商品が「まだない」と回答されています。","conditions":[{"type":"answer","questionId":"q1","op":"gte","value":2},{"type":"answer","questionId":"q3","op":"eq","value":0}],"questionIds":["q1","q3"]},{"id":"continuous_but_no_sales","message":"「継続的に販売している」以上と回答されていますが、月間売上が「まだない」と回答されています。","conditions":[{"type":"answer","questionId":"q1","op":"gte","value":3},{"type":"answer","questionId":"q2","op":"eq","value":0}],"questionIds":["q1","q2"]}],"strengthMinScore":50,"growthMaxScore":74,"strengthCount":3,"growthCount":2}'::jsonb, '初期設定（仕様書どおり）', 'seed', now()
where not exists (select 1 from diagnosis_versions);

insert into courses (name, description, fee_text, owner_name, recommend_stages, related_stages, sort_order, links_to_instructors)
select * from (values
  ('やさしい自分ビジネスの教習所 初級編', '自分の好きなこと・経験・強みを仕事にするための第一歩を学ぶ講座です。2027年からは初級編インストラクターが担当します。インストラクターのプロフィールを比べて、ご自身で選ぶことができます。', null, '初級編インストラクター', '{1}'::int[], '{}'::int[], 10, true),
  ('あなたの経験を10万円の商品に変える実践講座', '受講生ご自身が、販売価格10万円の商品を完成させる講座です（10万円商品作成講座）。※「10万円」は完成させる商品の販売価格であり、講座の受講料ではありません。', null, '平野雅之', '{2}'::int[], '{}'::int[], 20, false),
  ('ビジネスマインド中級編', '毎月15万円の安定売上を目指し、安定した売上を作るための行動を実践する講座です。', null, '平野雅之', '{3}'::int[], '{}'::int[], 30, false),
  ('商人の学校', null, null, '平野雅之', '{3}'::int[], '{4}'::int[], 40, false),
  ('30万円商品作成講座', '受講生ご自身が、販売価格30万円の商品と販売導線を完成させる講座です。※「30万円」は完成させる商品の販売価格であり、講座の受講料ではありません。', null, '平野雅之', '{4}'::int[], '{}'::int[], 50, false),
  ('インストラクター養成', null, null, '平野雅之', '{}'::int[], '{4}'::int[], 60, false),
  ('年収1,000万円を目指す経営者育成プロジェクト', '年収1,000万円を目指せる事業基盤づくりに取り組む、5名限定の経営者育成プロジェクトです。収入の達成を保証するものではありません。個別相談で現在の事業や適性を確認したうえでご案内します。', null, '平野雅之', '{5}'::int[], '{}'::int[], 70, false)
) as v(name, description, fee_text, owner_name, recommend_stages, related_stages, sort_order, links_to_instructors)
where not exists (select 1 from courses);

-- ───────────────── 0005_instructor_links.sql
-- インストラクターのホームページ・SNS URL を追加（何度実行しても安全）
alter table instructors add column if not exists website_url text;
alter table instructors add column if not exists sns_url text;

-- クリック計測の種類に「ホームページ」「SNS」を追加
alter table tracking_events drop constraint if exists tracking_events_target_type_check;
alter table tracking_events add constraint tracking_events_target_type_check check (target_type in (
  'line', 'booking', 'contact', 'course_detail', 'course_line', 'course_apply', 'course_video',
  'instructor_list', 'instructor_line', 'instructor_trial', 'instructor_web', 'instructor_sns'
));

-- ───────────────── 0006_featured_course.sql
-- 特集講座（結果画面で「あなたにおすすめの次のステップ」として大きく案内）の項目を追加し、
-- 「AI×まーちゃん式 10万円商品作成講座」を STAGE 2（商品づくりステージ）のおすすめとして登録する。
-- 何度実行しても安全（同じ名前の講座がすでにあれば追加しない）。既存の講座は変更しない。
alter table courses add column if not exists image_url text;
alter table courses add column if not exists next_step_title text;
alter table courses add column if not exists next_step_text text;
alter table courses add column if not exists catch_copy text;
alter table courses add column if not exists start_label text;
alter table courses add column if not exists learnings text;
alter table courses add column if not exists regular_price_text text;
alter table courses add column if not exists sale_price_label text;
alter table courses add column if not exists sale_price_text text;
alter table courses add column if not exists apply_label text;

insert into courses (
  name, description, fee_text, owner_name, recommend_stages, related_stages, apply_url,
  links_to_instructors, is_published, sort_order,
  next_step_title, next_step_text, catch_copy, start_label, learnings,
  regular_price_text, sale_price_label, sale_price_text, apply_label
)
select
  'AI×まーちゃん式 10万円商品作成講座',
  '知識を学ぶだけではなく、実践ワークを通じて自分の商品を具体化する講座です。' || chr(10) ||
  'やさしい自分ビジネスの教習所・中級編へ進む前の、商品づくりのステップとしてご案内しています。',
  '通常価格 66,000円／モニター価格 39,800円',
  '平野雅之',
  '{2}'::int[], '{}'::int[],
  'https://docs.google.com/forms/d/e/1FAIpQLSd6I7nAINl0NB1VeipsYN7U8RCZxB61rSy5v8zsfoLtttPDUg/viewform?usp=publish-editor',
  false, true, 0,
  'あなたにおすすめの次のステップ',
  'あなたはすでに、自分の商品を提供するための土台ができています。' || chr(10) || chr(10) ||
  '次のステップは、あなたの経験・知識・想いを、より深くお客様の役に立てる商品へと育てることです。' || chr(10) || chr(10) ||
  '「私に10万円の商品なんて作れるのかな？」' || chr(10) || chr(10) ||
  'そう思っていても大丈夫です。' || chr(10) || chr(10) ||
  'AIとまーちゃん式の商品づくりを組み合わせて、あなたらしい商品を一緒に考えていきましょう。',
  'あなたの経験が、誰かの未来を変える商品になる。',
  '2027年スタート！',
  '自分の経験や強みの棚卸し' || chr(10) ||
  '10万円の商品を作るための考え方' || chr(10) ||
  'お客様のA地点とB地点の設定' || chr(10) ||
  'AIを活用した商品コンセプトの作成' || chr(10) ||
  '商品づくりに役立つプロンプトの考え方' || chr(10) ||
  '自分の商品に自信を持つためのマインド' || chr(10) ||
  '10万円商品のカリキュラム設計',
  '66,000円',
  '今回のモニター価格',
  '39,800円',
  'モニター価格39,800円で申し込む'
where not exists (select 1 from courses where name = 'AI×まーちゃん式 10万円商品作成講座');

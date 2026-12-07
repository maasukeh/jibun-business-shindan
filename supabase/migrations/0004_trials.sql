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

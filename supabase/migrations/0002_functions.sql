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

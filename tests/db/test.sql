-- ローカルPostgreSQLで Supabase と同等のロール構成を再現し、スキーマ・アクセス制御・集計関数を検証する
\set ON_ERROR_STOP on
\set QUIET on

-- 1) 権限：anon / authenticated（ブラウザの公開キー相当）は何も読めない・書けない
set role anon;
do $$
declare t text; ok boolean;
begin
  foreach t in array array['app_settings','admin_users','diagnosis_versions','diagnosis_sessions','diagnosis_answers','courses','instructors','tracking_events','manual_metrics','rate_limits'] loop
    begin
      execute format('select count(*) from %I', t);
      raise exception 'FAIL: anon can read %', t;
    exception when insufficient_privilege then null;
    end;
  end loop;
  begin
    perform admin_dashboard(now() - interval '1 day', now());
    raise exception 'FAIL: anon can run admin_dashboard';
  exception when insufficient_privilege then null;
  end;
  begin
    perform create_diagnosis_session('x', 1, 'direct', null, '{}'::jsonb, 'mobile');
    raise exception 'FAIL: anon can create sessions directly';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS: anon has no access to tables or functions';
end $$;
reset role;

set role authenticated;
do $$
begin
  begin
    perform 1 from diagnosis_sessions limit 1;
    raise exception 'FAIL: authenticated can read sessions';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into admin_users(email) values ('evil@example.com');
    raise exception 'FAIL: authenticated can insert admin';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS: authenticated (non-server) has no access';
end $$;
reset role;

-- 2) service_role（サーバー）での一連の流れ
set role service_role;
do $$
declare sid uuid; sid2 uuid; ok boolean; d jsonb; vid bigint; c int; iid uuid; cid uuid;
begin
  select id into vid from diagnosis_versions where status = 'published';
  if vid is null then raise exception 'FAIL: seed version missing'; end if;
  select count(*) into c from courses; if c <> 8 then raise exception 'FAIL: courses seed %', c; end if; -- 初期7講座＋特集講座（0006）
  select count(*) into c from courses where name = 'AI×まーちゃん式 10万円商品作成講座' and recommend_stages = '{2}' and sale_price_text = '39,800円' and apply_url like 'https://docs.google.com/forms/%'; if c <> 1 then raise exception 'FAIL: featured course'; end if;
  if exists (select 1 from courses where name <> 'AI×まーちゃん式 10万円商品作成講座' and (detail_url is not null or apply_url is not null or line_url is not null)) then
    raise exception 'FAIL: seed must not contain URLs';
  end if;

  sid := create_diagnosis_session('hash1', vid, 'instagram', 'l.instagram.com', '{"utm_source":"instagram","utm_campaign":"ad1"}', 'mobile');
  sid2 := create_diagnosis_session('hash2', vid, '', null, '{}', 'desktop');
  -- 進捗：他人のトークンでは更新できない
  ok := record_diagnosis_progress(sid, 'wrong', 9);
  if ok then raise exception 'FAIL: progress with wrong token'; end if;
  ok := record_diagnosis_progress(sid, 'hash1', 9);
  ok := record_diagnosis_progress(sid, 'hash1', 3); -- 戻っても最大値を保持
  if (select reached_question from diagnosis_sessions where id = sid) <> 9 then raise exception 'FAIL: reached'; end if;
  ok := record_diagnosis_progress(sid2, 'hash2', 4);

  -- 完了：他人のトークンでは完了できない
  ok := complete_diagnosis_session(sid, 'wrong', '{}', '[]', '{}', 1, 'stage1', 15);
  if ok then raise exception 'FAIL: complete with wrong token'; end if;
  ok := complete_diagnosis_session(sid, 'hash1', '{"q1":1}',
    '[{"question_id":"q1","question_text":"現在の…","value":1,"label":"準備中","score":1}]',
    '{"self_understanding":50,"product_design":25,"marketing":0,"sales":100,"persistence":75,"management":13}', 1, 'stage1', 15);
  if not ok then raise exception 'FAIL: complete'; end if;
  -- 再完了（回答見直し）でも complete イベントは1回だけ
  ok := complete_diagnosis_session(sid, 'hash1', '{"q1":2}',
    '[{"question_id":"q1","question_text":"現在の…","value":2,"label":"販売","score":2}]',
    '{"self_understanding":50,"product_design":25,"marketing":0,"sales":100,"persistence":75,"management":13}', 2, 'stage2', 15);
  if (select count(*) from tracking_events where session_id = sid and event_type = 'complete') <> 1 then raise exception 'FAIL: dup complete'; end if;
  if (select count(*) from diagnosis_answers where session_id = sid) <> 1 then raise exception 'FAIL: answers'; end if;
  if (select stage from diagnosis_sessions where id = sid) <> 2 then raise exception 'FAIL: stage update'; end if;

  -- クリック
  insert into instructors (name, tier, fee_total, is_published) values ('テスト講師', 'new', 66000, true) returning id into iid;
  select id into cid from courses order by sort_order limit 1;
  perform record_click(sid, 'line', null);
  perform record_click(sid, 'instructor_line', iid);
  perform record_click(sid, 'instructor_trial', iid);
  perform record_click(null, 'course_detail', cid);
  perform record_click('00000000-0000-4000-8000-000000000000', 'booking', null); -- 存在しないセッションは null 扱い

  d := admin_dashboard(now() - interval '1 day', now() + interval '1 minute');
  if (d->>'starts')::int <> 2 or (d->>'completes')::int <> 1 or (d->>'completion_rate')::numeric <> 50.0 then
    raise exception 'FAIL: dashboard totals %', d;
  end if;
  if (d->'clicks'->>'line')::int <> 1 or (d->'clicks'->>'booking')::int <> 1 then raise exception 'FAIL: clicks %', d->'clicks'; end if;
  if (d->'stages'->0->>'stage')::int <> 2 then raise exception 'FAIL: stages %', d->'stages'; end if;
  if (d->'ability_avg'->>'sales')::numeric <> 100 then raise exception 'FAIL: ability avg %', d->'ability_avg'; end if;
  if not exists (select 1 from jsonb_array_elements(d->'instructors') x where (x->>'line')::int = 1 and (x->>'trial')::int = 1) then
    raise exception 'FAIL: instructor clicks %', d->'instructors';
  end if;
  if not exists (select 1 from jsonb_array_elements(d->'courses') x where (x->>'detail')::int = 1) then raise exception 'FAIL: course clicks'; end if;
  if not exists (select 1 from jsonb_array_elements(d->'sources') x where x->>'source' = 'instagram') then raise exception 'FAIL: sources'; end if;
  if (d->'reached'->0->>'question')::int <> 4 then raise exception 'FAIL: reached %', d->'reached'; end if;
  raise notice 'PASS: session flow, token protection, clicks, dashboard aggregation';

  -- 送信回数制限
  for c in 1..5 loop ok := hit_rate_limit('t', 5, 60); end loop;
  if not ok then raise exception 'FAIL: limit within'; end if;
  ok := hit_rate_limit('t', 5, 60);
  if ok then raise exception 'FAIL: limit exceeded not blocked'; end if;
  raise notice 'PASS: rate limit';

  -- バージョン：公開版は変更不可、下書きの公開で旧版はアーカイブ
  begin
    update diagnosis_versions set config = '{}' where id = vid;
    raise exception 'FAIL: published config mutable';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  insert into diagnosis_versions (version_no, status, config) select 2, 'draft', config from diagnosis_versions where id = vid returning id into c;
  begin
    insert into diagnosis_versions (version_no, status, config) values (3, 'draft', '{}');
    raise exception 'FAIL: two drafts allowed';
  exception when unique_violation then null;
  end;
  update diagnosis_versions set config = jsonb_set(config, '{strengthCount}', '2') where id = c; -- 下書きは編集可
  perform publish_diagnosis_version(c);
  if (select status from diagnosis_versions where id = vid) <> 'archived' then raise exception 'FAIL: archive'; end if;
  if (select status from diagnosis_versions where id = c) <> 'published' then raise exception 'FAIL: publish'; end if;
  -- 旧バージョンで完了した診断結果はそのまま
  if (select version_id from diagnosis_sessions where id = sid) <> vid then raise exception 'FAIL: session version changed'; end if;
  raise notice 'PASS: version immutability and publishing';

  -- 保存期間による削除
  update diagnosis_sessions set created_at = now() - interval '400 days' where id = sid2;
  c := purge_old_sessions(365);
  if c <> 1 or exists (select 1 from diagnosis_sessions where id = sid2) then raise exception 'FAIL: purge'; end if;
  begin
    perform purge_old_sessions(5);
    raise exception 'FAIL: purge too short allowed';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  raise notice 'PASS: retention purge';

  -- 実績入力（月初のみ）
  insert into manual_metrics (month, line_friends) values ('2027-01-01', 10);
  begin
    insert into manual_metrics (month) values ('2027-01-15');
    raise exception 'FAIL: non-first-day month';
  exception when check_violation then null;
  end;
  raise notice 'PASS: manual metrics';
end $$;
reset role;
\echo ALL DB TESTS PASSED

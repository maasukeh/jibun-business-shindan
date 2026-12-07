-- 体験会機能の検証
\set ON_ERROR_STOP on
\set QUIET on
set role anon;
do $$ begin
  begin perform 1 from trial_applications; raise exception 'FAIL: anon reads applications';
  exception when insufficient_privilege then null; end;
  begin perform apply_trial(gen_random_uuid(),'a','b','c',null,null,null,null,null,false,null,null); raise exception 'FAIL: anon apply';
  exception when insufficient_privilege then null; end;
  raise notice 'PASS: anon cannot access trial data';
end $$;
reset role;
set role service_role;
do $$
declare iid uuid; iid2 uuid; ev uuid; past uuid; r jsonb; aid uuid; s jsonb;
begin
  insert into instructors (name, tier, fee_total, is_published) values ('体験会テスト講師', 'new', 66000, true) returning id into iid;
  insert into instructors (name, tier, fee_total, is_published, recruiting) values ('募集停止講師', 'senior', 88000, true, 'closed') returning id into iid2;
  insert into trial_events (instructor_id, starts_at, capacity) values (iid, now() + interval '7 days', 2) returning id into ev;
  insert into trial_events (instructor_id, starts_at) values (iid, now() - interval '1 day') returning id into past;

  r := apply_trial(ev, '山田花子', 'hanako@example.jp', '090-0000-0000', '50代', '東京都', null, null, '相談したい', false, null, null);
  if not (r->>'ok')::boolean then raise exception 'FAIL: apply %', r; end if;
  aid := (r->>'id')::uuid;
  r := apply_trial(ev, '山田花子', 'HANAKO@example.jp', '090', null, null, null, null, null, false, null, null);
  if r->>'reason' <> 'duplicate' then raise exception 'FAIL: duplicate %', r; end if;
  r := apply_trial(ev, '佐藤', 'sato@example.jp', '090', null, null, null, null, null, false, null, '{"stage":1}');
  if not (r->>'ok')::boolean then raise exception 'FAIL: 2nd'; end if;
  -- 同意なしで送られた診断結果は保存しない
  if (select shared_result from trial_applications where id = (r->>'id')::uuid) is not null then raise exception 'FAIL: shared without consent'; end if;
  r := apply_trial(ev, '鈴木', 'suzuki@example.jp', '090', null, null, null, null, null, false, null, null);
  if r->>'reason' <> 'full' then raise exception 'FAIL: capacity %', r; end if;
  if (select seats_left from trial_event_seats where event_id = ev) <> 0 then raise exception 'FAIL: seats'; end if;
  update trial_applications set status = 'cancelled' where id = aid;   -- キャンセルで1席空く
  r := apply_trial(ev, '鈴木', 'suzuki@example.jp', '090', null, null, null, null, null, true, null, '{"stage":3}');
  if not (r->>'ok')::boolean then raise exception 'FAIL: after cancel %', r; end if;
  if (select shared_result->>'stage' from trial_applications where id = (r->>'id')::uuid) <> '3' then raise exception 'FAIL: shared result'; end if;
  r := apply_trial(past, 'a', 'a@example.jp', '1', null, null, null, null, null, false, null, null);
  if r->>'reason' <> 'past' then raise exception 'FAIL: past %', r; end if;
  insert into trial_events (instructor_id, starts_at) values (iid2, now() + interval '3 days') returning id into ev;
  r := apply_trial(ev, 'a', 'a@example.jp', '1', null, null, null, null, null, false, null, null);
  if r->>'reason' <> 'not_recruiting' then raise exception 'FAIL: recruiting %', r; end if;
  raise notice 'PASS: capacity, duplicate, cancel, past, recruiting, consent-only sharing';

  update trial_applications set status = 'attended', outcome = 'enrolled' where name = '佐藤';
  s := trial_summary(now() - interval '1 day', now() + interval '1 day', null);
  if (s->>'applications')::int <> 3 or (s->>'attended')::int <> 1 or (s->>'enrolled')::int <> 1 then raise exception 'FAIL: summary %', s; end if;
  s := trial_summary(now() - interval '1 day', now() + interval '1 day', iid2);
  if (s->>'applications')::int <> 0 then raise exception 'FAIL: scoped summary %', s; end if;
  -- 申込がある日程は削除できない（顧客記録を守る）
  begin
    delete from trial_events where instructor_id = iid and capacity = 2;
    raise exception 'FAIL: event with applications deleted';
  exception when foreign_key_violation then null; end;
  -- 講師アカウントの整合性
  begin
    insert into admin_users (email, role) values ('ins@example.jp', 'instructor');
    raise exception 'FAIL: instructor without instructor_id';
  exception when check_violation then null; end;
  insert into admin_users (email, role, instructor_id) values ('ins@example.jp', 'instructor', iid);
  raise notice 'PASS: summary, record protection, instructor accounts';
end $$;
reset role;
\echo ALL TRIAL DB TESTS PASSED

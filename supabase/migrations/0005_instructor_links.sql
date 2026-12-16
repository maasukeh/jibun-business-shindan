-- インストラクターのホームページ・SNS URL を追加（何度実行しても安全）
alter table instructors add column if not exists website_url text;
alter table instructors add column if not exists sns_url text;

-- クリック計測の種類に「ホームページ」「SNS」を追加
alter table tracking_events drop constraint if exists tracking_events_target_type_check;
alter table tracking_events add constraint tracking_events_target_type_check check (target_type in (
  'line', 'booking', 'contact', 'course_detail', 'course_line', 'course_apply', 'course_video',
  'instructor_list', 'instructor_line', 'instructor_trial', 'instructor_web', 'instructor_sns'
));

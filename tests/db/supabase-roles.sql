-- Supabase の標準ロールをローカルで再現（テスト専用）
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;
-- Supabase と同様に、既定で anon/authenticated にもテーブル権限が付与される状態を再現（RLSで防げることを確認するため）
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

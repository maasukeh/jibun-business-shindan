-- 写真アップロード用の公開バケット（Supabase Storage）。
-- 書き込みは service_role（管理者APIのみ）。閲覧は公開URLで可能。
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('public-images', 'public-images', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

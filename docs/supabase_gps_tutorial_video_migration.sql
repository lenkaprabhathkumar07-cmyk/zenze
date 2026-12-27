-- ZENZE GPS Location Tutorial Video - Supabase Storage & RLS Migration (Non-Destructive)
-- Run this in your Supabase SQL Editor when enabling Supabase Storage for tutorial videos.

-- 1. Create dedicated bucket for GPS tutorial videos (public read for storefront playback, admin-only write/delete)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'tutorial-videos',
  'tutorial-videos',
  true,
  52428800,
  array['video/mp4', 'video/webm', 'video/quicktime']
)
on conflict (id) do update
set
  public = excluded.public,
  allowed_mime_types = excluded.allowed_mime_types;

-- 2. Restrict writes/updates/deletes in tutorial-videos bucket strictly to authorized admins
drop policy if exists "tutorial_videos_public_read" on storage.objects;
create policy "tutorial_videos_public_read"
on storage.objects
for select
using (bucket_id = 'tutorial-videos');

drop policy if exists "tutorial_videos_admin_insert" on storage.objects;
create policy "tutorial_videos_admin_insert"
on storage.objects
for insert
with check (
  bucket_id = 'tutorial-videos'
  and public.is_admin()
);

drop policy if exists "tutorial_videos_admin_update" on storage.objects;
create policy "tutorial_videos_admin_update"
on storage.objects
for update
using (
  bucket_id = 'tutorial-videos'
  and public.is_admin()
)
with check (
  bucket_id = 'tutorial-videos'
  and public.is_admin()
);

drop policy if exists "tutorial_videos_admin_delete" on storage.objects;
create policy "tutorial_videos_admin_delete"
on storage.objects
for delete
using (
  bucket_id = 'tutorial-videos'
  and public.is_admin()
);

-- 3. Confirm app_settings metadata table has RLS enabled (metadata stored under key = 'gps_tutorial_video')
alter table public.app_settings enable row level security;

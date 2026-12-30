-- ZENZE Landing Advertisements Migration (Supabase)
-- Safe, minimal, idempotent:
-- - Creates public.landing_advertisements ONLY if it does not already exist.
-- - Reuses the existing product-media Storage bucket (does NOT create duplicates).
-- - Does NOT touch products, orders, customers, profiles, or any other settings.
-- - RLS:
--     * Customers / public: SELECT active advertisements ONLY (is_active = true).
--     * Admins (public.is_admin()): full SELECT, INSERT, UPDATE, DELETE access.

create table if not exists public.landing_advertisements (
  id bigserial primary key,
  image_url text not null check (length(trim(image_url)) > 0),
  title text not null default '',
  is_active boolean not null default false,
  display_order integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_landing_ads_active_order
  on public.landing_advertisements (is_active, display_order asc, id asc);

-- Reuse existing updated_at trigger function if present
do $$
begin
  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'handle_updated_at'
  ) then
    drop trigger if exists trg_landing_advertisements_updated_at on public.landing_advertisements;
    create trigger trg_landing_advertisements_updated_at
      before update on public.landing_advertisements
      for each row execute function public.handle_updated_at();
  end if;
end $$;

alter table public.landing_advertisements enable row level security;

-- Customers / public visitors can read ONLY active advertisements
drop policy if exists landing_ads_public_read_active on public.landing_advertisements;
create policy landing_ads_public_read_active
  on public.landing_advertisements
  for select
  using (is_active = true);

-- Only authenticated admins can read drafts and create/update/reorder/delete advertisements
drop policy if exists landing_ads_admin_all on public.landing_advertisements;
create policy landing_ads_admin_all
  on public.landing_advertisements
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- Ensure existing 'product-media' bucket supports public read and admin insert/update/delete
-- (Does NOT create a duplicate bucket or overwrite existing files.)
drop policy if exists storage_product_media_public_read on storage.objects;
create policy storage_product_media_public_read
  on storage.objects
  for select
  using (bucket_id = 'product-media');

drop policy if exists storage_product_media_admin_write on storage.objects;
create policy storage_product_media_admin_write
  on storage.objects
  for all
  using (bucket_id = 'product-media' and public.is_admin())
  with check (bucket_id = 'product-media' and public.is_admin());

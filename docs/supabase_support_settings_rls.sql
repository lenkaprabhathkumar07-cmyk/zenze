-- ZENZE Customer Care Settings Public Read Policy
-- Safe, minimal, idempotent RLS update:
-- Allows public/customer read-only (SELECT) access ONLY to the single row
-- where key = 'support_settings'. All other app_settings keys and all
-- INSERT / UPDATE / DELETE operations remain restricted to admins.

alter table public.app_settings enable row level security;

drop policy if exists app_settings_public_read_support on public.app_settings;
create policy app_settings_public_read_support
  on public.app_settings
  for select
  using (key = 'support_settings');

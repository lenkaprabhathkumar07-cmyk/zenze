-- =============================================================================
-- ZENZE — Customer Management & Login Analytics Migration for Supabase
-- =============================================================================
-- Safe, idempotent, non-destructive migration.
-- Reuses existing public.profiles, public.customers, public.addresses,
-- and public.orders. Does NOT create duplicate customer tables or delete data.
--
-- Security model:
--   * Never store plaintext passwords, password hashes, or auth tokens here.
--   * Only authorized Admins (public.is_admin()) can view customer login events
--     and full customer records.
--   * Customers can only view their own profile/address/order rows.
-- =============================================================================

-- 1. Optional tracked login counter on existing public.profiles
--    NULL means login count was not yet tracked historically (never fabricated).
alter table public.profiles
  add column if not exists total_login_count integer;

-- 2. Secure customer login activity log (tracks future login events only)
create table if not exists public.customer_login_events (
  id bigserial primary key,
  user_id uuid references public.profiles(id) on delete set null,
  external_user_id text not null default '',
  customer_name text not null default '',
  customer_email text not null default '',
  login_method text not null default 'email_password'
    check (login_method in ('email_password', 'phone_password', 'registration', 'supabase_auth', 'otp', 'other')),
  status text not null default 'success'
    check (status in ('success', 'failed')),
  failure_reason text not null default '',
  session_ref text not null default '',
  session_status text not null default 'unknown'
    check (session_status in ('active', 'revoked', 'expired', 'unknown')),
  ip_hash text not null default '',
  user_agent text not null default '',
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_cust_login_events_created
  on public.customer_login_events (created_at desc);

create index if not exists idx_cust_login_events_user
  on public.customer_login_events (user_id, created_at desc);

create index if not exists idx_cust_login_events_email_status
  on public.customer_login_events (lower(customer_email), status, created_at desc);

create index if not exists idx_cust_login_events_session_ref
  on public.customer_login_events (session_ref)
  where session_ref <> '';

-- 3. Strict Row Level Security (admin-only reads; server service-role writes)
alter table public.customer_login_events enable row level security;

drop policy if exists "cust_login_events_admin_read" on public.customer_login_events;
create policy "cust_login_events_admin_read" on public.customer_login_events
  for select using (public.is_admin());

drop policy if exists "cust_login_events_admin_insert" on public.customer_login_events;
create policy "cust_login_events_admin_insert" on public.customer_login_events
  for insert with check (public.is_admin());

-- Prevent clients from directly updating or deleting audit records
drop policy if exists "cust_login_events_no_client_update" on public.customer_login_events;
drop policy if exists "cust_login_events_no_client_delete" on public.customer_login_events;

-- Ensure existing customer profile policies strictly prevent cross-customer reads
-- and role self-escalation.
alter table public.profiles enable row level security;
alter table public.customers enable row level security;
alter table public.addresses enable row level security;

drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin" on public.profiles
  for select using (id = auth.uid() or public.is_admin());

drop policy if exists "profiles_update_own_safe" on public.profiles;
create policy "profiles_update_own_safe" on public.profiles
  for update using (id = auth.uid() or public.is_admin())
  with check (
    public.is_admin()
    or (id = auth.uid() and role = 'customer')
  );

drop policy if exists "customers_select_own_or_admin" on public.customers;
create policy "customers_select_own_or_admin" on public.customers
  for select using (user_id = auth.uid() or public.is_admin());

drop policy if exists "addresses_own_or_admin" on public.addresses;
create policy "addresses_own_or_admin" on public.addresses
  for all using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

-- 4. Atomic helper function to record a login event from trusted server/triggers
--    (never accepts plaintext passwords or tokens)
create or replace function public.record_customer_login_event(
  p_user_id uuid default null,
  p_external_user_id text default '',
  p_customer_name text default '',
  p_customer_email text default '',
  p_login_method text default 'email_password',
  p_status text default 'success',
  p_failure_reason text default '',
  p_session_ref text default '',
  p_ip_hash text default '',
  p_user_agent text default ''
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id bigint;
  v_method text;
  v_status text;
begin
  v_method := case
    when p_login_method in ('email_password', 'phone_password', 'registration', 'supabase_auth', 'otp', 'other')
      then p_login_method
    else 'other'
  end;
  v_status := case when p_status = 'failed' then 'failed' else 'success' end;

  insert into public.customer_login_events (
    user_id, external_user_id, customer_name, customer_email,
    login_method, status, failure_reason, session_ref,
    session_status, ip_hash, user_agent
  ) values (
    p_user_id,
    left(coalesce(p_external_user_id, ''), 80),
    left(coalesce(p_customer_name, ''), 120),
    left(lower(coalesce(p_customer_email, '')), 160),
    v_method,
    v_status,
    left(coalesce(p_failure_reason, ''), 120),
    left(coalesce(p_session_ref, ''), 64),
    case when v_status = 'success' and coalesce(p_session_ref, '') <> '' then 'active' else 'unknown' end,
    left(coalesce(p_ip_hash, ''), 64),
    left(coalesce(p_user_agent, ''), 180)
  )
  returning id into v_id;

  if v_status = 'success' and p_user_id is not null and v_method <> 'registration' then
    update public.profiles
      set last_login_at = timezone('utc', now()),
          total_login_count = coalesce(total_login_count, 0) + 1
      where id = p_user_id;
  end if;

  return v_id;
end;
$$;

revoke all on function public.record_customer_login_event(uuid, text, text, text, text, text, text, text, text, text) from public;
revoke all on function public.record_customer_login_event(uuid, text, text, text, text, text, text, text, text, text) from anon;
revoke all on function public.record_customer_login_event(uuid, text, text, text, text, text, text, text, text, text) from authenticated;

-- 5. Per-account consecutive failed login tracker & grouped admin security alerts
--    (never stores plaintext passwords, password hashes, or reset tokens)
create table if not exists public.customer_login_attempt_state (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  consecutive_failures integer not null default 0,
  last_failed_at timestamptz,
  first_failed_in_streak_at timestamptz,
  active_alert_id bigint,
  attempts_json jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.customer_login_attempt_state enable row level security;
drop policy if exists "login_attempt_state_admin_only" on public.customer_login_attempt_state;
create policy "login_attempt_state_admin_only" on public.customer_login_attempt_state
  for all using (public.is_admin())
  with check (public.is_admin());

create table if not exists public.customer_security_alerts (
  id bigserial primary key,
  user_id uuid references public.profiles(id) on delete set null,
  customer_name text not null default '',
  customer_email text not null default '',
  customer_phone text not null default '',
  consecutive_failures integer not null default 3,
  first_attempt_at timestamptz not null,
  last_attempt_at timestamptz not null,
  ip_address text not null default '',
  ip_hash text not null default '',
  device_summary text not null default '',
  browser_name text not null default '',
  os_name text not null default '',
  device_type text not null default '',
  user_agent text not null default '',
  attempts_json jsonb not null default '[]'::jsonb,
  status text not null default 'new'
    check (status in ('new', 'reviewed', 'resolved')),
  admin_note text not null default '',
  reviewed_by_admin_id uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  resolved_by_admin_id uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_cust_sec_alerts_status
  on public.customer_security_alerts (status, last_attempt_at desc);
create index if not exists idx_cust_sec_alerts_user
  on public.customer_security_alerts (user_id, created_at desc);
create index if not exists idx_cust_sec_alerts_created
  on public.customer_security_alerts (created_at desc);

alter table public.customer_security_alerts enable row level security;

drop policy if exists "cust_sec_alerts_admin_read" on public.customer_security_alerts;
create policy "cust_sec_alerts_admin_read" on public.customer_security_alerts
  for select using (public.is_admin());

drop policy if exists "cust_sec_alerts_admin_update" on public.customer_security_alerts;
create policy "cust_sec_alerts_admin_update" on public.customer_security_alerts
  for update using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "cust_sec_alerts_admin_insert" on public.customer_security_alerts;
create policy "cust_sec_alerts_admin_insert" on public.customer_security_alerts
  for insert with check (public.is_admin());

notify pgrst, 'reload schema';

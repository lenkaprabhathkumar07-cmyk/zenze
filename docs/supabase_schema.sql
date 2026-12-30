-- =============================================================================
-- ZENZE — Supabase PostgreSQL Schema, Row Level Security (RLS) & Storage Setup
-- =============================================================================
-- Status: READY TO APPLY (NOT connected or executed yet).
-- Run this SQL inside your Supabase Dashboard -> SQL Editor when connecting a
-- real Supabase project.
--
-- Security model:
--   * Never expose SUPABASE_SERVICE_ROLE_KEY in frontend code or VITE_* vars.
--   * Customers can ONLY read/write their own rows (auth.uid() = user_id).
--   * Authorized Admin users (public.is_admin()) can read/manage all records.
--   * Guest support enquiries / pre-requests allow validated INSERT only.
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. Helper Functions (updated_at trigger + Admin role check)
-- -----------------------------------------------------------------------------
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Profiles & Customer Extended Profile
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  name text not null default '',
  phone text not null default '',
  role text not null default 'customer' check (role in ('customer', 'admin', 'staff', 'driver')),
  is_active boolean not null default true,
  email_verified boolean not null default false,
  preferred_fashion_section text not null default '',
  preferred_language text not null default 'en',
  last_login_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and is_active = true
  );
$$;

create table if not exists public.customers (
  id bigserial primary key,
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  full_name text not null default '',
  phone text not null default '',
  whatsapp_number text not null default '',
  default_city text not null default 'Hyderabad',
  notes text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_customers_updated_at on public.customers;
create trigger trg_customers_updated_at
  before update on public.customers
  for each row execute function public.handle_updated_at();

-- Auto-create profile + customer row on Supabase Auth signup (role locked to 'customer')
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, name, phone, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'name', ''),
    coalesce(new.raw_user_meta_data->>'phone', ''),
    'customer'
  )
  on conflict (id) do nothing;

  insert into public.customers (user_id, full_name, phone, whatsapp_number)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', ''),
    coalesce(new.raw_user_meta_data->>'phone', ''),
    coalesce(new.raw_user_meta_data->>'phone', '')
  )
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- -----------------------------------------------------------------------------
-- 3. Delivery Addresses & PIN Codes
-- -----------------------------------------------------------------------------
create table if not exists public.addresses (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  label text not null default 'Home',
  full_name text not null,
  phone text not null,
  line1 text not null,
  line2 text not null default '',
  city text not null default 'Hyderabad',
  state text not null default 'Telangana',
  postal_code text not null,
  country text not null default 'India',
  distance_km numeric(8,2) not null default 12,
  is_default boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);
create index if not exists idx_addresses_user on public.addresses(user_id);

drop trigger if exists trg_addresses_updated_at on public.addresses;
create trigger trg_addresses_updated_at
  before update on public.addresses
  for each row execute function public.handle_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Persistent Cart & Wishlist (no duplicates)
-- -----------------------------------------------------------------------------
create table if not exists public.cart_items (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id bigint not null,
  variant_id bigint not null,
  size_code text not null default 'M',
  quantity integer not null default 1 check (quantity >= 1 and quantity <= 99),
  fabric_selected text not null default '',
  urgent_stitching boolean not null default false,
  premium_packaging boolean not null default false,
  customization_notes text not null default '',
  task_session_key text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, product_id, variant_id, size_code, urgent_stitching, premium_packaging, task_session_key)
);
create index if not exists idx_cart_items_user on public.cart_items(user_id, updated_at desc);

drop trigger if exists trg_cart_items_updated_at on public.cart_items;
create trigger trg_cart_items_updated_at
  before update on public.cart_items
  for each row execute function public.handle_updated_at();

create table if not exists public.wishlist (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id bigint not null,
  created_at timestamptz not null default timezone('utc', now()),
  unique (user_id, product_id)
);
create index if not exists idx_wishlist_user on public.wishlist(user_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 5. Orders, Items, Payments & Status History
-- -----------------------------------------------------------------------------
create table if not exists public.orders (
  id bigserial primary key,
  order_number text not null unique check (order_number ~ '^[0-9]{7}$'),
  user_id uuid not null references public.profiles(id) on delete restrict,
  customer_name text not null,
  customer_email text not null default '',
  customer_phone text not null default '',
  delivery_address_json jsonb not null default '{}'::jsonb,
  delivery_ip_address text not null default '',
  customer_ip_address text not null default '',
  subtotal numeric(12,2) not null default 0,
  discount_amount numeric(12,2) not null default 0,
  delivery_charge numeric(12,2) not null default 0,
  packaging_charge numeric(12,2) not null default 0,
  total_amount numeric(12,2) not null default 0,
  amount_paid numeric(12,2) not null default 0,
  remaining_balance numeric(12,2) not null default 0,
  payment_method text not null default 'COD',
  payment_status text not null default 'pending' check (payment_status in ('pending', 'advance_paid', 'paid', 'partially_refunded', 'refunded', 'failed')),
  order_status text not null default 'Order Received',
  delivery_mode text not null default 'standard' check (delivery_mode in ('standard', 'express')),
  delivered_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);
create index if not exists idx_orders_user on public.orders(user_id, created_at desc);
create index if not exists idx_orders_number on public.orders(order_number);

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.handle_updated_at();

create table if not exists public.order_items (
  id bigserial primary key,
  order_id bigint not null references public.orders(id) on delete cascade,
  product_id bigint,
  variant_id bigint,
  product_name text not null,
  product_type text not null check (product_type in ('ready_to_ship', 'custom_stitching')),
  color_name text not null default '',
  color_hex text not null default '',
  color_image_url text not null default '',
  size_code text not null default '',
  fabric_selected text not null default '',
  quantity integer not null default 1 check (quantity >= 1),
  unit_price numeric(12,2) not null default 0,
  line_total numeric(12,2) not null default 0,
  created_at timestamptz not null default timezone('utc', now())
);
create index if not exists idx_order_items_order on public.order_items(order_id);

create table if not exists public.payments (
  id bigserial primary key,
  order_id bigint not null references public.orders(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete restrict,
  gateway text not null default 'demo_verified',
  gateway_order_id text not null default '',
  gateway_payment_id text not null default '',
  method text not null default 'cod',
  payment_stage text not null default 'full',
  amount numeric(12,2) not null default 0,
  currency text not null default 'INR',
  status text not null default 'created' check (status in ('created', 'verified', 'failed')),
  verified_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

-- -----------------------------------------------------------------------------
-- 6. Measurements, Customizations, Bespoke Designs, Tailor Bookings & Pre-Requests
-- -----------------------------------------------------------------------------
create table if not exists public.measurements (
  id bigserial primary key,
  order_id bigint not null references public.orders(id) on delete cascade,
  order_item_id bigint not null references public.order_items(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  size_mode text not null default 'custom' check (size_mode in ('standard', 'custom')),
  standard_size text not null default '',
  chest text not null default '',
  waist text not null default '',
  hips text not null default '',
  shoulder text not null default '',
  sleeve_length text not null default '',
  dress_length text not null default '',
  neck_depth text not null default '',
  armhole text not null default '',
  other_measurements text not null default '',
  custom_notes text not null default '',
  status text not null default 'pending' check (status in ('pending', 'submitted', 'reviewed', 'approved')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);
create index if not exists idx_measurements_user on public.measurements(user_id, created_at desc);

create table if not exists public.customization_requests (
  id bigserial primary key,
  order_id bigint not null references public.orders(id) on delete cascade,
  order_item_id bigint not null references public.order_items(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  neck_change text not null default '',
  sleeve_change text not null default '',
  length_change text not null default '',
  fabric_preference text not null default '',
  special_instructions text not null default '',
  extra_charge numeric(12,2) not null default 0,
  status text not null default 'requested',
  admin_notes text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.custom_design_requests (
  id bigserial primary key,
  request_number text not null unique,
  user_id uuid not null references public.profiles(id) on delete cascade,
  customer_name text not null,
  customer_email text not null default '',
  customer_phone text not null default '',
  dress_type text not null,
  fabric_preference text not null default '',
  color_preference text not null default '',
  description text not null default '',
  reference_images_json jsonb not null default '[]'::jsonb,
  measurements_json jsonb not null default '{}'::jsonb,
  special_instructions text not null default '',
  quoted_price numeric(12,2),
  status text not null default 'Pending Review',
  admin_notes text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.tailor_design_bookings (
  id bigserial primary key,
  booking_number text not null unique,
  tailor_design_id bigint,
  design_title_snapshot text not null default '',
  tailor_name_snapshot text not null default '',
  user_id uuid not null references public.profiles(id) on delete cascade,
  customer_name text not null,
  customer_email text not null default '',
  customer_phone text not null default '',
  selected_size text not null default '',
  color_preference text not null default '',
  fabric_preference text not null default '',
  measurements_json jsonb not null default '{}'::jsonb,
  delivery_address_json jsonb not null default '{}'::jsonb,
  special_instructions text not null default '',
  required_date text not null default '',
  total_price numeric(12,2) not null default 0,
  agreed_price numeric(12,2),
  status text not null default 'New Request',
  admin_notes text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.pre_request_submissions (
  id bigserial primary key,
  request_code text not null unique,
  user_id uuid references public.profiles(id) on delete set null,
  gender text not null check (gender in ('girls', 'boys')),
  request_type text not null check (request_type in ('catalog', 'custom_upload')),
  customer_name text not null,
  customer_phone text not null,
  dress_name text not null,
  message text not null default '',
  reference_images_json jsonb not null default '[]'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'sourcing', 'available', 'not_available')),
  admin_notes text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- -----------------------------------------------------------------------------
-- 7. Reviews, Returns & Return Evidence
-- -----------------------------------------------------------------------------
create table if not exists public.product_reviews (
  id bigserial primary key,
  product_id bigint not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  order_id bigint not null references public.orders(id) on delete cascade,
  order_item_id bigint not null unique references public.order_items(id) on delete cascade,
  rating integer not null check (rating >= 1 and rating <= 5),
  title text not null default '',
  comment text not null default '',
  photo_urls_json jsonb not null default '[]'::jsonb,
  verified_purchase boolean not null default true,
  moderation_status text not null default 'approved' check (moderation_status in ('approved', 'pending', 'rejected', 'hidden')),
  admin_note text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);
create index if not exists idx_product_reviews_product on public.product_reviews(product_id, moderation_status);

create table if not exists public.return_requests (
  id bigserial primary key,
  return_number text not null unique,
  order_id bigint not null references public.orders(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  request_type text not null default 'return' check (request_type in ('return', 'exchange')),
  reason_code text not null,
  reason_label text not null,
  customer_explanation text not null default '',
  customer_comment text not null default '',
  delivered_at_snapshot timestamptz not null,
  return_deadline_at timestamptz not null,
  status text not null default 'Return Requested',
  admin_notes text not null default '',
  rejection_reason text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);
create index if not exists idx_return_requests_user on public.return_requests(user_id, created_at desc);

create table if not exists public.return_images (
  id bigserial primary key,
  return_request_id bigint not null references public.return_requests(id) on delete cascade,
  image_url text not null,
  caption text not null default '',
  uploaded_by_user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default timezone('utc', now())
);

-- -----------------------------------------------------------------------------
-- 8. Support Tickets / Enquiries & Uploaded Media Attachments Metadata
-- -----------------------------------------------------------------------------
create table if not exists public.customer_support_tickets (
  id bigserial primary key,
  ticket_number text not null unique,
  user_id uuid references public.profiles(id) on delete set null,
  customer_name text not null,
  customer_email text not null default '',
  customer_phone text not null default '',
  order_id bigint references public.orders(id) on delete set null,
  order_number text not null default '',
  category text not null default 'query' check (category in ('query', 'complaint', 'cancellation', 'return_help', 'refund_escalation')),
  subject text not null,
  message text not null,
  status text not null default 'Open' check (status in ('Open', 'In Progress', 'Resolved', 'Escalated to Admin', 'Closed')),
  staff_reply text not null default '',
  escalated_to_admin boolean not null default false,
  resolved_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);
create index if not exists idx_support_tickets_user on public.customer_support_tickets(user_id, created_at desc);

create table if not exists public.media_attachments (
  id bigserial primary key,
  user_id uuid references public.profiles(id) on delete set null,
  uploader_role text not null default 'customer',
  category text not null default 'general',
  entity_type text not null default '',
  entity_id text not null default '',
  storage_provider text not null default 'supabase',
  storage_bucket text not null default 'customer-attachments',
  storage_path text not null default '',
  url text not null,
  original_name text not null default '',
  mime_type text not null default '',
  media_type text not null default 'image' check (media_type in ('image', 'video', 'document', 'other')),
  file_size bigint not null default 0 check (file_size >= 0 and file_size <= 1073741824),
  created_at timestamptz not null default timezone('utc', now())
);
create index if not exists idx_media_attachments_user on public.media_attachments(user_id, created_at desc);

-- =============================================================================
-- 9. Enable Row Level Security (RLS) on ALL Customer Tables
-- =============================================================================
alter table public.profiles enable row level security;
alter table public.customers enable row level security;
alter table public.addresses enable row level security;
alter table public.cart_items enable row level security;
alter table public.wishlist enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.measurements enable row level security;
alter table public.customization_requests enable row level security;
alter table public.custom_design_requests enable row level security;
alter table public.tailor_design_bookings enable row level security;
alter table public.pre_request_submissions enable row level security;
alter table public.product_reviews enable row level security;
alter table public.return_requests enable row level security;
alter table public.return_images enable row level security;
alter table public.customer_support_tickets enable row level security;
alter table public.media_attachments enable row level security;

-- Profiles: own read/update (cannot escalate own role) + admin full access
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

-- Customers extended profile
drop policy if exists "customers_select_own_or_admin" on public.customers;
create policy "customers_select_own_or_admin" on public.customers
  for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "customers_update_admin_only" on public.customers;
create policy "customers_update_admin_only" on public.customers
  for all using (public.is_admin()) with check (public.is_admin());

-- Addresses: strictly own + admin
drop policy if exists "addresses_own_or_admin" on public.addresses;
create policy "addresses_own_or_admin" on public.addresses
  for all using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

-- Cart & Wishlist: strictly own + admin
drop policy if exists "cart_own_or_admin" on public.cart_items;
create policy "cart_own_or_admin" on public.cart_items
  for all using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

drop policy if exists "wishlist_own_or_admin" on public.wishlist;
create policy "wishlist_own_or_admin" on public.wishlist
  for all using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

-- Orders / Items / Payments: customer reads own; admin full management; server/RPC inserts
drop policy if exists "orders_select_own_or_admin" on public.orders;
create policy "orders_select_own_or_admin" on public.orders
  for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "orders_insert_own" on public.orders;
create policy "orders_insert_own" on public.orders
  for insert with check (user_id = auth.uid() or public.is_admin());
drop policy if exists "orders_update_admin_only" on public.orders;
create policy "orders_update_admin_only" on public.orders
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "order_items_select_own_or_admin" on public.order_items;
create policy "order_items_select_own_or_admin" on public.order_items
  for select using (
    public.is_admin()
    or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())
  );

drop policy if exists "payments_select_own_or_admin" on public.payments;
create policy "payments_select_own_or_admin" on public.payments
  for select using (user_id = auth.uid() or public.is_admin());

-- Measurements, Customizations, Bespoke Designs, Tailor Bookings
drop policy if exists "measurements_own_or_admin" on public.measurements;
create policy "measurements_own_or_admin" on public.measurements
  for all using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

drop policy if exists "customizations_own_or_admin" on public.customization_requests;
create policy "customizations_own_or_admin" on public.customization_requests
  for all using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

drop policy if exists "custom_designs_own_or_admin" on public.custom_design_requests;
create policy "custom_designs_own_or_admin" on public.custom_design_requests
  for all using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

drop policy if exists "tailor_bookings_own_or_admin" on public.tailor_design_bookings;
create policy "tailor_bookings_own_or_admin" on public.tailor_design_bookings
  for all using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

-- Pre-requests (allow guest insert with user_id = null; reads restricted to owner/admin)
drop policy if exists "pre_requests_insert_any" on public.pre_request_submissions;
create policy "pre_requests_insert_any" on public.pre_request_submissions
  for insert with check (user_id is null or user_id = auth.uid() or public.is_admin());
drop policy if exists "pre_requests_select_own_or_admin" on public.pre_request_submissions;
create policy "pre_requests_select_own_or_admin" on public.pre_request_submissions
  for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "pre_requests_admin_update" on public.pre_request_submissions;
create policy "pre_requests_admin_update" on public.pre_request_submissions
  for update using (public.is_admin()) with check (public.is_admin());

-- Reviews: public read of approved reviews; owners read/insert own (enforce delivered-order check in trigger/RPC!)
drop policy if exists "reviews_select_approved_or_own" on public.product_reviews;
create policy "reviews_select_approved_or_own" on public.product_reviews
  for select using (moderation_status = 'approved' or user_id = auth.uid() or public.is_admin());
drop policy if exists "reviews_insert_delivered_only" on public.product_reviews;
create policy "reviews_insert_delivered_only" on public.product_reviews
  for insert with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.orders o
      where o.id = order_id and o.user_id = auth.uid() and o.delivered_at is not null
    )
  );
drop policy if exists "reviews_admin_update" on public.product_reviews;
create policy "reviews_admin_update" on public.product_reviews
  for update using (public.is_admin()) with check (public.is_admin());

-- Returns & Return Images (strictly owner + admin; 3-day window enforced server-side)
drop policy if exists "returns_select_own_or_admin" on public.return_requests;
create policy "returns_select_own_or_admin" on public.return_requests
  for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "returns_insert_own" on public.return_requests;
create policy "returns_insert_own" on public.return_requests
  for insert with check (user_id = auth.uid() or public.is_admin());
drop policy if exists "returns_admin_update" on public.return_requests;
create policy "returns_admin_update" on public.return_requests
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "return_images_own_or_admin" on public.return_images;
create policy "return_images_own_or_admin" on public.return_images
  for all using (
    public.is_admin()
    or exists (select 1 from public.return_requests r where r.id = return_request_id and r.user_id = auth.uid())
  )
  with check (
    uploaded_by_user_id = auth.uid() or public.is_admin()
  );

-- Support Tickets / Enquiries (guests can insert with user_id null; reads restricted to owner/admin)
drop policy if exists "support_insert_any" on public.customer_support_tickets;
create policy "support_insert_any" on public.customer_support_tickets
  for insert with check (user_id is null or user_id = auth.uid() or public.is_admin());
drop policy if exists "support_select_own_or_admin" on public.customer_support_tickets;
create policy "support_select_own_or_admin" on public.customer_support_tickets
  for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "support_admin_update" on public.customer_support_tickets;
create policy "support_admin_update" on public.customer_support_tickets
  for update using (public.is_admin()) with check (public.is_admin());

-- Uploaded Media Attachments metadata
drop policy if exists "attachments_select_own_or_admin" on public.media_attachments;
create policy "attachments_select_own_or_admin" on public.media_attachments
  for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "attachments_insert_own_or_admin" on public.media_attachments;
create policy "attachments_insert_own_or_admin" on public.media_attachments
  for insert with check (user_id = auth.uid() or user_id is null or public.is_admin());
drop policy if exists "attachments_admin_manage" on public.media_attachments;
create policy "attachments_admin_manage" on public.media_attachments
  for all using (public.is_admin()) with check (public.is_admin());

-- =============================================================================
-- 10. Supabase Storage Buckets (up to 1 GB per file with TUS resumable upload)
-- Note: Supabase Free plan enforces a 50 MB global upload limit. Raise the
-- project's Global File Size Limit to >= 1 GB in Dashboard > Storage > Settings
-- (Pro plan or higher) for 1 GB uploads to succeed.
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit)
values
  ('product-media', 'product-media', true, 1073741824),
  ('tutorial-videos', 'tutorial-videos', false, 1073741824),
  ('return-evidence', 'return-evidence', false, 1073741824),
  ('review-photos', 'review-photos', true, 1073741824),
  ('customer-attachments', 'customer-attachments', false, 1073741824)
on conflict (id) do update set file_size_limit = excluded.file_size_limit;

-- Storage RLS policies (folder prefix convention: <auth.uid()>/<filename>)
drop policy if exists "storage_product_media_public_read" on storage.objects;
create policy "storage_product_media_public_read" on storage.objects
  for select using (bucket_id = 'product-media');
drop policy if exists "storage_product_media_admin_write" on storage.objects;
create policy "storage_product_media_admin_write" on storage.objects
  for all using (bucket_id = 'product-media' and public.is_admin())
  with check (bucket_id = 'product-media' and public.is_admin());

drop policy if exists "storage_tutorial_admin_write" on storage.objects;
create policy "storage_tutorial_admin_write" on storage.objects
  for all using (bucket_id = 'tutorial-videos' and public.is_admin())
  with check (bucket_id = 'tutorial-videos' and public.is_admin());

drop policy if exists "storage_return_evidence_owner_or_admin" on storage.objects;
create policy "storage_return_evidence_owner_or_admin" on storage.objects
  for all using (
    bucket_id = 'return-evidence'
    and (public.is_admin() or (storage.foldername(name))[1] = auth.uid()::text)
  )
  with check (
    bucket_id = 'return-evidence'
    and (public.is_admin() or (storage.foldername(name))[1] = auth.uid()::text)
  );

drop policy if exists "storage_customer_attachments_owner_or_admin" on storage.objects;
create policy "storage_customer_attachments_owner_or_admin" on storage.objects
  for all using (
    bucket_id = 'customer-attachments'
    and (public.is_admin() or (storage.foldername(name))[1] = auth.uid()::text)
  )
  with check (
    bucket_id = 'customer-attachments'
    and (public.is_admin() or (storage.foldername(name))[1] = auth.uid()::text)
  );

drop policy if exists "storage_review_photos_public_read" on storage.objects;
create policy "storage_review_photos_public_read" on storage.objects
  for select using (bucket_id = 'review-photos');
drop policy if exists "storage_review_photos_owner_upload" on storage.objects;
create policy "storage_review_photos_owner_upload" on storage.objects
  for insert with check (
    bucket_id = 'review-photos'
    and (auth.uid() is not null and (storage.foldername(name))[1] = auth.uid()::text)
  );

-- -----------------------------------------------------------------------------
-- 10. ZENZE UNLOCK Cart Challenge (5-Level / 7-Min / Daily 5-Attempt Limit)
-- -----------------------------------------------------------------------------
alter table if exists public.products
  add column if not exists unlock_discount_under_2m numeric(12,2) not null default 0,
  add column if not exists unlock_discount_2_to_5m numeric(12,2) not null default 0,
  add column if not exists unlock_discount_5_to_6m numeric(12,2) not null default 0,
  add column if not exists unlock_discount_6_to_7m numeric(12,2) not null default 0,
  add column if not exists unlock_discount_after_7m numeric(12,2) not null default 0;

create table if not exists public.zenze_cart_unlock_runs (
  id bigserial primary key,
  run_token text not null unique,
  user_id uuid references public.profiles(id) on delete set null,
  session_key text not null,
  day_key text not null,
  primary_product_id bigint not null,
  primary_product_slug text not null,
  eligible_product_ids_json jsonb not null default '[]'::jsonb,
  cart_snapshot_json jsonb not null default '[]'::jsonb,
  mystery_session_key text not null unique,
  status text not null default 'active' check (status in ('active', 'paused', 'completed', 'expired', 'abandoned', 'failed')),
  is_paused boolean not null default false,
  paused_remaining_sec integer,
  paused_at timestamptz,
  current_level integer not null default 1,
  current_slot_index integer not null default 1,
  completed_levels_json jsonb not null default '[]'::jsonb,
  saved_state_json jsonb not null default '{}'::jsonb,
  duration_limit_sec integer not null default 420,
  started_at timestamptz not null default timezone('utc', now()),
  expires_at timestamptz not null,
  completed_at timestamptz,
  completion_duration_sec integer,
  discount_tier text not null default '',
  reward_multiplier numeric(5,2) not null default 0,
  rewards_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);
create index if not exists idx_zcur_user_day on public.zenze_cart_unlock_runs(user_id, day_key);

create table if not exists public.zenze_cart_unlock_rewards (
  id bigserial primary key,
  run_id bigint not null references public.zenze_cart_unlock_runs(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  session_key text not null,
  product_id bigint not null,
  variant_id bigint,
  size_code text not null default '',
  color_name text not null default '',
  normal_price numeric(12,2) not null,
  admin_special_price numeric(12,2) not null,
  unlocked_price numeric(12,2) not null,
  discount_per_unit numeric(12,2) not null default 0,
  discount_amount numeric(12,2) not null,
  quantity_allocated integer not null default 1,
  quantity_redeemed integer not null default 0,
  reward_multiplier numeric(5,2) not null,
  discount_tier text not null,
  reward_source text not null default 'completion' check (reward_source in ('completion', 'after_7m')),
  status text not null default 'active' check (status in ('active', 'expired', 'redeemed')),
  expires_at timestamptz,
  unlocked_at timestamptz not null default timezone('utc', now()),
  redeemed_order_id bigint,
  unique(run_id, product_id)
);
create index if not exists idx_zcuw_user_product on public.zenze_cart_unlock_rewards(user_id, product_id, status);

alter table public.zenze_cart_unlock_runs enable row level security;
alter table public.zenze_cart_unlock_rewards enable row level security;

drop policy if exists "cart_unlock_runs_owner_or_admin" on public.zenze_cart_unlock_runs;
create policy "cart_unlock_runs_owner_or_admin" on public.zenze_cart_unlock_runs
  for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "cart_unlock_rewards_owner_or_admin" on public.zenze_cart_unlock_rewards;
create policy "cart_unlock_rewards_owner_or_admin" on public.zenze_cart_unlock_rewards
  for select using (user_id = auth.uid() or public.is_admin());



-- =========================================================================
-- SURVIVAL SPRINT (Hardcore 3D, 50 Levels) — Tables & RLS Policies
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.survival_sprint_levels (
  level_number INTEGER PRIMARY KEY CHECK (level_number BETWEEN 1 AND 50),
  title TEXT NOT NULL,
  difficulty TEXT NOT NULL DEFAULT 'Hard',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  time_limit_sec INTEGER NOT NULL DEFAULT 420 CHECK (time_limit_sec BETWEEN 60 AND 1800),
  reward_points INTEGER NOT NULL DEFAULT 100 CHECK (reward_points >= 0),
  obstacle_speed_mult NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  theme_key TEXT NOT NULL DEFAULT 'obsidian_vault',
  door_code_seed TEXT NOT NULL DEFAULT '4821',
  subtitle TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  route_signature TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.survival_sprint_attempts (
  id BIGSERIAL PRIMARY KEY,
  session_id TEXT NOT NULL UNIQUE,
  run_token TEXT,
  user_id BIGINT,
  session_key TEXT NOT NULL,
  cart_id TEXT,
  level_number INTEGER NOT NULL REFERENCES public.survival_sprint_levels(level_number),
  status TEXT NOT NULL DEFAULT 'started' CHECK (status IN ('started', 'completed', 'failed')),
  fail_reason TEXT,
  stage_reached INTEGER NOT NULL DEFAULT 1 CHECK (stage_reached BETWEEN 1 AND 5),
  collectibles_found INTEGER NOT NULL DEFAULT 0 CHECK (collectibles_found BETWEEN 0 AND 5),
  puzzle_solved BOOLEAN NOT NULL DEFAULT FALSE,
  door_code TEXT NOT NULL,
  completion_nonce TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ,
  completion_duration_sec INTEGER,
  reward_points_earned INTEGER NOT NULL DEFAULT 0,
  day_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.survival_sprint_levels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.survival_sprint_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ss_levels_public_read ON public.survival_sprint_levels;
CREATE POLICY ss_levels_public_read ON public.survival_sprint_levels
  FOR SELECT USING (is_active = TRUE);

DROP POLICY IF EXISTS ss_levels_admin_all ON public.survival_sprint_levels;
CREATE POLICY ss_levels_admin_all ON public.survival_sprint_levels
  FOR ALL USING ((auth.jwt() ->> 'role') = 'admin');

DROP POLICY IF EXISTS ss_attempts_owner_read ON public.survival_sprint_attempts;
CREATE POLICY ss_attempts_owner_read ON public.survival_sprint_attempts
  FOR SELECT USING (auth.uid()::text = user_id::text OR (auth.jwt() ->> 'role') = 'admin');

-- =========================================================================
-- APP SETTINGS (Admin Configuration Mirror) & DINO RUNNER GAME CHANCES
-- =========================================================================
create table if not exists public.app_settings (
  key text primary key,
  value_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default timezone('utc', now()),
  updated_by uuid references public.profiles(id) on delete set null
);

drop trigger if exists trg_app_settings_updated_at on public.app_settings;
create trigger trg_app_settings_updated_at
  before update on public.app_settings
  for each row execute function public.handle_updated_at();

alter table public.app_settings enable row level security;

drop policy if exists app_settings_admin_all on public.app_settings;
create policy app_settings_admin_all on public.app_settings
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists app_settings_public_read_support on public.app_settings;
create policy app_settings_public_read_support on public.app_settings
  for select using (key = 'support_settings');

create table if not exists public.zenze_dino_game_chances (
  id bigserial primary key,
  user_id uuid references public.profiles(id) on delete set null,
  session_key text not null,
  product_id bigint,
  source_action text not null,
  action_key text not null unique,
  status text not null default 'available' check (status in ('available', 'reserved', 'consumed')),
  run_id bigint,
  created_at timestamptz not null default timezone('utc', now()),
  consumed_at timestamptz
);

create index if not exists idx_dino_game_chances_owner
  on public.zenze_dino_game_chances(user_id, session_key, status);

alter table public.zenze_dino_game_chances enable row level security;

drop policy if exists dino_chances_owner_read on public.zenze_dino_game_chances;
create policy dino_chances_owner_read on public.zenze_dino_game_chances
  for select using (user_id = auth.uid() or public.is_admin());

-- =========================================================================
-- CUSTOMER LOGIN ANALYTICS (Tracks future login events only; no secrets)
-- =========================================================================
alter table public.profiles
  add column if not exists total_login_count integer;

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

alter table public.customer_login_events enable row level security;

drop policy if exists "cust_login_events_admin_read" on public.customer_login_events;
create policy "cust_login_events_admin_read" on public.customer_login_events
  for select using (public.is_admin());

-- =========================================================================
-- EXACT GPS DELIVERY LOCATION (Separate from IP address; immutable on orders)
-- =========================================================================
alter table public.addresses
  add column if not exists delivery_latitude double precision,
  add column if not exists delivery_longitude double precision,
  add column if not exists delivery_location_accuracy_m double precision,
  add column if not exists delivery_location_captured_at timestamptz;

alter table public.orders
  add column if not exists delivery_latitude double precision,
  add column if not exists delivery_longitude double precision,
  add column if not exists delivery_location_accuracy_m double precision,
  add column if not exists delivery_location_captured_at timestamptz;

create index if not exists idx_orders_delivery_coords
  on public.orders (delivery_latitude, delivery_longitude)
  where delivery_latitude is not null and delivery_longitude is not null;

-- =========================================================================
-- LANDING PAGE ADVERTISEMENTS (Reuses existing 'product-media' bucket)
-- =========================================================================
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

drop trigger if exists trg_landing_advertisements_updated_at on public.landing_advertisements;
create trigger trg_landing_advertisements_updated_at
  before update on public.landing_advertisements
  for each row execute function public.handle_updated_at();

alter table public.landing_advertisements enable row level security;

drop policy if exists landing_ads_public_read_active on public.landing_advertisements;
create policy landing_ads_public_read_active on public.landing_advertisements
  for select using (is_active = true);

drop policy if exists landing_ads_admin_all on public.landing_advertisements;
create policy landing_ads_admin_all on public.landing_advertisements
  for all using (public.is_admin()) with check (public.is_admin());



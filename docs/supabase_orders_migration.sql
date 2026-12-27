-- =============================================================================
-- ZENZE — Safe, Idempotent Orders Migration for Supabase
-- =============================================================================
-- Purpose:
--   1. Allow backend-synced ZENZE orders (SQLite integer user IDs + guest direct
--      COD orders) to be stored safely in existing public.orders / public.payments
--      without failing UUID / NOT NULL foreign-key checks on auth.users.
--   2. Add missing order metadata columns and idempotency unique indexes so
--      retries/refreshes never create duplicate orders or order items.
--   3. Preserve ALL existing rows and RLS policies (no tables dropped or recreated).
--
-- Run in: Supabase Dashboard -> SQL Editor -> New query -> Run
-- =============================================================================

-- 1. Allow nullable auth UUID user_id on orders & payments for backend-auth / guest orders
alter table public.orders
  alter column user_id drop not null;

alter table public.payments
  alter column user_id drop not null;

-- 2. Add missing columns to public.orders (safe if already present)
alter table public.orders
  add column if not exists external_user_id text,
  add column if not exists source_order_id bigint,
  add column if not exists idempotency_key text,
  add column if not exists product_type_summary text not null default 'ready_to_ship',
  add column if not exists tax_total numeric(12,2) not null default 0,
  add column if not exists coupon_code text not null default '',
  add column if not exists coupon_discount numeric(12,2) not null default 0,
  add column if not exists order_confirmed_at timestamptz,
  add column if not exists four_day_guarantee_eligible boolean not null default false,
  add column if not exists promised_delivery_deadline timestamptz;

-- 3. Add missing columns to public.order_items (safe if already present)
alter table public.order_items
  add column if not exists external_item_id text,
  add column if not exists customization_notes text not null default '',
  add column if not exists tailor_name text not null default '',
  add column if not exists normal_unit_price numeric(12,2),
  add column if not exists special_unit_price numeric(12,2);

-- 4. Prevent duplicate orders & duplicate order items on retries/refreshes
create unique index if not exists idx_orders_idempotency_key_unique
  on public.orders (idempotency_key)
  where idempotency_key is not null and idempotency_key <> '';

create unique index if not exists idx_orders_source_order_id_unique
  on public.orders (source_order_id)
  where source_order_id is not null;

create unique index if not exists idx_order_items_order_external_unique
  on public.order_items (order_id, external_item_id)
  where external_item_id is not null and external_item_id <> '';

-- 5. Keep payments idempotent per order + gateway reference
create unique index if not exists idx_payments_order_gateway_ref_unique
  on public.payments (order_id, gateway_order_id)
  where gateway_order_id is not null and gateway_order_id <> '';

-- 6. Reload PostgREST schema cache so new columns are immediately visible
notify pgrst, 'reload schema';

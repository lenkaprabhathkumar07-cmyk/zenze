-- ZENZE Exact GPS Delivery Location System Migration (Non-Destructive / Additive)
-- Stores exact customer GPS coordinates separately from IP addresses and
-- snapshots delivery coordinates on orders so later address changes never
-- overwrite previous orders.

-- 1. Saved customer delivery addresses
alter table public.addresses
  add column if not exists delivery_latitude double precision,
  add column if not exists delivery_longitude double precision,
  add column if not exists delivery_location_accuracy_m double precision,
  add column if not exists delivery_location_captured_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'addresses_delivery_lat_range'
  ) then
    alter table public.addresses
      add constraint addresses_delivery_lat_range
      check (delivery_latitude is null or (delivery_latitude >= -90 and delivery_latitude <= 90));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'addresses_delivery_lng_range'
  ) then
    alter table public.addresses
      add constraint addresses_delivery_lng_range
      check (delivery_longitude is null or (delivery_longitude >= -180 and delivery_longitude <= 180));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'addresses_delivery_coords_pair'
  ) then
    alter table public.addresses
      add constraint addresses_delivery_coords_pair
      check (
        (delivery_latitude is null and delivery_longitude is null)
        or (
          delivery_latitude is not null
          and delivery_longitude is not null
          and not (delivery_latitude = 0 and delivery_longitude = 0)
        )
      );
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'addresses_delivery_accuracy_nonneg'
  ) then
    alter table public.addresses
      add constraint addresses_delivery_accuracy_nonneg
      check (delivery_location_accuracy_m is null or delivery_location_accuracy_m >= 0);
  end if;
end $$;

-- 2. Immutable per-order GPS delivery snapshot (kept strictly separate from delivery_ip_address)
alter table public.orders
  add column if not exists delivery_latitude double precision,
  add column if not exists delivery_longitude double precision,
  add column if not exists delivery_location_accuracy_m double precision,
  add column if not exists delivery_location_captured_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'orders_delivery_lat_range'
  ) then
    alter table public.orders
      add constraint orders_delivery_lat_range
      check (delivery_latitude is null or (delivery_latitude >= -90 and delivery_latitude <= 90));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'orders_delivery_lng_range'
  ) then
    alter table public.orders
      add constraint orders_delivery_lng_range
      check (delivery_longitude is null or (delivery_longitude >= -180 and delivery_longitude <= 180));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'orders_delivery_coords_pair'
  ) then
    alter table public.orders
      add constraint orders_delivery_coords_pair
      check (
        (delivery_latitude is null and delivery_longitude is null)
        or (
          delivery_latitude is not null
          and delivery_longitude is not null
          and not (delivery_latitude = 0 and delivery_longitude = 0)
        )
      );
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'orders_delivery_accuracy_nonneg'
  ) then
    alter table public.orders
      add constraint orders_delivery_accuracy_nonneg
      check (delivery_location_accuracy_m is null or delivery_location_accuracy_m >= 0);
  end if;
end $$;

create index if not exists idx_orders_delivery_coords
  on public.orders (delivery_latitude, delivery_longitude)
  where delivery_latitude is not null and delivery_longitude is not null;

-- 3. Privacy / RLS verification:
-- Only the owning customer (user_id = auth.uid()) or authorized admins (public.is_admin())
-- may read/manage delivery coordinates on public.addresses and public.orders.
alter table public.addresses enable row level security;
alter table public.orders enable row level security;

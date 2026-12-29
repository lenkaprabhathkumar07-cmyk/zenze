-- =============================================================================
-- ZENZE CATALOG, TAILOR DESIGNS, PRE-REQUESTS & SERVICEABLE PIN CODES MIGRATION
-- Safe, idempotent migration for the existing Supabase PostgreSQL database.
--
-- IMPORTANT:
--   * Preserves ALL existing tables, customer records, orders, and storage data.
--   * Inserts NO demo or seed data.
--   * Never drops existing tables.
--   * Uses existing public.handle_updated_at() and public.is_admin() helpers
--     from docs/supabase_schema.sql (created idempotently if missing).
--   * Apply via Supabase Dashboard -> SQL Editor (run once).
-- =============================================================================

create extension if not exists "pgcrypto";

-- Ensure required helper functions exist (no-op replacement matches schema.sql)
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and is_active = true
  );
$$;

-- -----------------------------------------------------------------------------
-- 1. categories
-- -----------------------------------------------------------------------------
create table if not exists public.categories (
  id bigserial primary key,
  name text not null check (length(trim(name)) >= 2),
  slug text not null unique check (length(trim(slug)) >= 1),
  description text not null default '',
  parent_section text not null default 'Womens'
    check (parent_section in ('Womens', 'Mens', 'Kids', 'Traditional', 'Special')),
  image_url text not null default '',
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_categories_active_order
  on public.categories (is_active, parent_section, display_order, id);

drop trigger if exists trg_categories_updated_at on public.categories;
create trigger trg_categories_updated_at
  before update on public.categories
  for each row execute function public.handle_updated_at();

alter table public.categories enable row level security;

drop policy if exists "categories_public_read" on public.categories;
create policy "categories_public_read" on public.categories
  for select
  using (is_active = true or public.is_admin());

drop policy if exists "categories_admin_all" on public.categories;
create policy "categories_admin_all" on public.categories
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- 2. products
-- -----------------------------------------------------------------------------
create table if not exists public.products (
  id bigserial primary key,
  slug text not null unique check (length(trim(slug)) >= 1),
  product_code text not null default '',
  name text not null check (length(trim(name)) >= 2),
  product_type text not null default 'ready_to_ship'
    check (product_type in ('ready_to_ship', 'custom_stitching')),
  category_id bigint not null references public.categories(id) on delete restrict,
  parent_section text not null default 'Womens'
    check (parent_section in ('Womens', 'Mens', 'Kids', 'Traditional', 'Special')),
  department_gender text not null default 'Girls'
    check (department_gender in ('Mens', 'Girls', 'Kids')),
  collection_name text not null default 'ZENZE',
  brand text not null default '',
  dress_model text not null default '',
  description text not null default '',
  fabric_name text not null default '',
  fabric_composition text not null default '',
  fabric_quality text not null default '',
  dress_material text not null default '',
  dress_length text not null default '',
  neck_design text not null default '',
  sleeve_type text not null default '',
  sleeve_length text not null default '',
  fit_type text not null default '',
  pattern text not null default '',
  shoulder_details text not null default '',
  waist_details text not null default '',
  lining_details text not null default '',
  embroidery_details text not null default '',
  washing_instructions text not null default 'Dry clean only',
  country_of_origin text not null default 'India',
  preparation_or_stitching_time text not null default '3-5 business days',
  return_policy text not null default 'Customers can request a return within 3 days from the date of delivery.',
  advance_percentage numeric(5,2) not null default 100 check (advance_percentage >= 0 and advance_percentage <= 100),
  base_price numeric(12,2) not null default 0 check (base_price >= 0),
  delivery_charge numeric(12,2) not null default 0 check (delivery_charge >= 0),
  price_display_mode text not null default 'selling_price'
    check (price_display_mode in ('selling_price', 'bill_breakdown')),
  tasks_enabled boolean not null default false,
  task_completion_price numeric(12,2) check (task_completion_price is null or task_completion_price >= 0),
  is_published boolean not null default true,
  is_trending boolean not null default false,
  is_new_arrival boolean not null default true,
  is_best_seller boolean not null default false,
  four_day_guarantee_enabled boolean not null default true,
  approval_status text not null default 'approved'
    check (approval_status in ('draft', 'pending_approval', 'approved', 'rejected')),
  approval_notes text not null default '',
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_products_category
  on public.products (category_id);
create index if not exists idx_products_published_section
  on public.products (is_published, approval_status, parent_section, created_at desc);
create index if not exists idx_products_type
  on public.products (product_type, is_published);

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.handle_updated_at();

alter table public.products enable row level security;

drop policy if exists "products_public_read" on public.products;
create policy "products_public_read" on public.products
  for select
  using (
    (is_published = true and approval_status = 'approved')
    or public.is_admin()
  );

drop policy if exists "products_admin_all" on public.products;
create policy "products_admin_all" on public.products
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- 3. product_variants
-- -----------------------------------------------------------------------------
create table if not exists public.product_variants (
  id bigserial primary key,
  product_id bigint not null references public.products(id) on delete cascade,
  color_name text not null check (length(trim(color_name)) >= 1),
  color_hex text not null default '#141413',
  price_adjustment numeric(12,2) not null default 0,
  is_enabled boolean not null default true,
  is_out_of_stock boolean not null default false,
  sort_order integer not null default 0,
  images_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_product_variants_product
  on public.product_variants (product_id, sort_order, id);

drop trigger if exists trg_product_variants_updated_at on public.product_variants;
create trigger trg_product_variants_updated_at
  before update on public.product_variants
  for each row execute function public.handle_updated_at();

alter table public.product_variants enable row level security;

drop policy if exists "product_variants_public_read" on public.product_variants;
create policy "product_variants_public_read" on public.product_variants
  for select
  using (
    (
      is_enabled = true
      and exists (
        select 1
        from public.products p
        where p.id = product_variants.product_id
          and p.is_published = true
          and p.approval_status = 'approved'
      )
    )
    or public.is_admin()
  );

drop policy if exists "product_variants_admin_all" on public.product_variants;
create policy "product_variants_admin_all" on public.product_variants
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- 4. product_images
-- -----------------------------------------------------------------------------
create table if not exists public.product_images (
  id bigserial primary key,
  product_id bigint not null references public.products(id) on delete cascade,
  variant_id bigint references public.product_variants(id) on delete cascade,
  image_url text not null check (length(trim(image_url)) >= 1),
  media_type text not null default 'image' check (media_type in ('image', 'video')),
  alt_text text not null default '',
  sort_order integer not null default 0,
  is_primary boolean not null default false,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_product_images_product
  on public.product_images (product_id, sort_order, id);
create index if not exists idx_product_images_variant
  on public.product_images (variant_id, sort_order, id)
  where variant_id is not null;

alter table public.product_images enable row level security;

drop policy if exists "product_images_public_read" on public.product_images;
create policy "product_images_public_read" on public.product_images
  for select
  using (
    exists (
      select 1
      from public.products p
      where p.id = product_images.product_id
        and p.is_published = true
        and p.approval_status = 'approved'
    )
    or public.is_admin()
  );

drop policy if exists "product_images_admin_all" on public.product_images;
create policy "product_images_admin_all" on public.product_images
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- 5. inventory
-- -----------------------------------------------------------------------------
create table if not exists public.inventory (
  id bigserial primary key,
  product_id bigint not null references public.products(id) on delete cascade,
  variant_id bigint not null references public.product_variants(id) on delete cascade,
  size_code text not null check (length(trim(size_code)) >= 1),
  stock_qty integer not null default 0 check (stock_qty >= 0),
  is_enabled boolean not null default true,
  sku text not null default '',
  updated_at timestamptz not null default timezone('utc', now()),
  unique (variant_id, size_code)
);

create index if not exists idx_inventory_product
  on public.inventory (product_id);
create index if not exists idx_inventory_variant
  on public.inventory (variant_id, size_code);

drop trigger if exists trg_inventory_updated_at on public.inventory;
create trigger trg_inventory_updated_at
  before update on public.inventory
  for each row execute function public.handle_updated_at();

alter table public.inventory enable row level security;

drop policy if exists "inventory_public_read" on public.inventory;
create policy "inventory_public_read" on public.inventory
  for select
  using (
    (
      is_enabled = true
      and exists (
        select 1
        from public.products p
        where p.id = inventory.product_id
          and p.is_published = true
          and p.approval_status = 'approved'
      )
    )
    or public.is_admin()
  );

drop policy if exists "inventory_admin_all" on public.inventory;
create policy "inventory_admin_all" on public.inventory
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- 6. tailor_designs (Girls Custom Stitching Catalog)
-- -----------------------------------------------------------------------------
create table if not exists public.tailor_designs (
  id bigserial primary key,
  design_code text not null unique check (length(trim(design_code)) >= 2),
  title text not null check (length(trim(title)) >= 2),
  tailor_staff_id bigint,
  tailor_name text not null default 'ZENZE Atelier',
  description text not null default '',
  fabric_type text not null default '',
  fabric_info text not null default '',
  fabric_availability text not null default 'In Stock',
  stitching_details text not null default '',
  department text not null default 'Womens' check (department in ('Womens', 'Mens')),
  dress_type text not null default '',
  category_name text not null default '',
  fabric_price numeric(12,2) not null default 0 check (fabric_price >= 0),
  starting_price numeric(12,2) not null default 0 check (starting_price >= 0),
  stitching_charges numeric(12,2) not null default 0 check (stitching_charges >= 0),
  total_price numeric(12,2) not null default 0 check (total_price >= 0),
  estimated_delivery_days integer not null default 10 check (estimated_delivery_days > 0),
  customization_available boolean not null default true,
  other_details text not null default '',
  images_json jsonb not null default '[]'::jsonb,
  details_json jsonb not null default '{}'::jsonb,
  approval_status text not null default 'pending'
    check (approval_status in ('pending', 'approved', 'rejected')),
  approval_notes text not null default '',
  is_active boolean not null default true,
  tasks_enabled boolean not null default false,
  task_completion_price numeric(12,2) check (task_completion_price is null or task_completion_price >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_tailor_designs_public
  on public.tailor_designs (is_active, approval_status, department, created_at desc);

drop trigger if exists trg_tailor_designs_updated_at on public.tailor_designs;
create trigger trg_tailor_designs_updated_at
  before update on public.tailor_designs
  for each row execute function public.handle_updated_at();

alter table public.tailor_designs enable row level security;

drop policy if exists "tailor_designs_public_read" on public.tailor_designs;
create policy "tailor_designs_public_read" on public.tailor_designs
  for select
  using (
    (is_active = true and approval_status = 'approved')
    or public.is_admin()
  );

drop policy if exists "tailor_designs_admin_all" on public.tailor_designs;
create policy "tailor_designs_admin_all" on public.tailor_designs
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- 7. pre_request_dresses (Get My Dress reference catalog + customer requests)
-- -----------------------------------------------------------------------------
create table if not exists public.pre_request_dresses (
  id bigserial primary key,
  request_code text unique,
  record_type text not null default 'catalog'
    check (record_type in ('catalog', 'request')),
  gender text not null default 'girls'
    check (gender in ('girls', 'boys')),
  category_id bigint references public.categories(id) on delete set null,
  category_name text not null default '',
  user_id uuid references public.profiles(id) on delete set null,
  dress_name text not null check (length(trim(dress_name)) >= 2),
  description text not null default '',
  image_url text not null default '',
  reference_images_json jsonb not null default '[]'::jsonb,
  customer_name text not null default '',
  customer_phone text not null default '',
  customer_message text not null default '',
  status text not null default 'pending'
    check (status in ('pending', 'sourcing', 'reviewing', 'available', 'not_available', 'published')),
  admin_notes text not null default '',
  sourced_price numeric(12,2) check (sourced_price is null or sourced_price >= 0),
  sourced_details text not null default '',
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_pre_request_dresses_catalog
  on public.pre_request_dresses (record_type, gender, is_active, display_order, id);
create index if not exists idx_pre_request_dresses_user
  on public.pre_request_dresses (user_id, created_at desc)
  where user_id is not null;

drop trigger if exists trg_pre_request_dresses_updated_at on public.pre_request_dresses;
create trigger trg_pre_request_dresses_updated_at
  before update on public.pre_request_dresses
  for each row execute function public.handle_updated_at();

alter table public.pre_request_dresses enable row level security;

drop policy if exists "pre_request_dresses_read" on public.pre_request_dresses;
create policy "pre_request_dresses_read" on public.pre_request_dresses
  for select
  using (
    (record_type = 'catalog' and is_active = true)
    or (record_type = 'request' and user_id is not null and user_id = auth.uid())
    or public.is_admin()
  );

drop policy if exists "pre_request_dresses_customer_insert" on public.pre_request_dresses;
create policy "pre_request_dresses_customer_insert" on public.pre_request_dresses
  for insert
  with check (
    record_type = 'request'
    and (user_id is null or user_id = auth.uid())
    and length(trim(dress_name)) >= 2
  );

drop policy if exists "pre_request_dresses_admin_all" on public.pre_request_dresses;
create policy "pre_request_dresses_admin_all" on public.pre_request_dresses
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- 8. serviceable_pin_codes
-- -----------------------------------------------------------------------------
create table if not exists public.serviceable_pin_codes (
  id bigserial primary key,
  pincode text not null unique check (pincode ~ '^[0-9]{6}$'),
  area_name text not null default '',
  city text not null default 'Hyderabad',
  state text not null default 'Telangana',
  is_enabled boolean not null default true,
  notes text not null default '',
  updated_by text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_serviceable_pin_codes_enabled
  on public.serviceable_pin_codes (is_enabled, pincode);

drop trigger if exists trg_serviceable_pin_codes_updated_at on public.serviceable_pin_codes;
create trigger trg_serviceable_pin_codes_updated_at
  before update on public.serviceable_pin_codes
  for each row execute function public.handle_updated_at();

alter table public.serviceable_pin_codes enable row level security;

drop policy if exists "serviceable_pin_codes_public_read" on public.serviceable_pin_codes;
create policy "serviceable_pin_codes_public_read" on public.serviceable_pin_codes
  for select
  using (is_enabled = true or public.is_admin());

drop policy if exists "serviceable_pin_codes_admin_all" on public.serviceable_pin_codes;
create policy "serviceable_pin_codes_admin_all" on public.serviceable_pin_codes
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- Optional Storage bucket setup for catalog media (product photos/videos)
-- Uncomment and run once in Supabase SQL Editor if you want direct browser uploads.
-- -----------------------------------------------------------------------------
-- insert into storage.buckets (id, name, public)
-- values ('product-media', 'product-media', true)
-- on conflict (id) do nothing;
--
-- drop policy if exists "product_media_public_read" on storage.objects;
-- create policy "product_media_public_read" on storage.objects
--   for select using (bucket_id = 'product-media');
--
-- drop policy if exists "product_media_admin_write" on storage.objects;
-- create policy "product_media_admin_write" on storage.objects
--   for insert with check (bucket_id = 'product-media' and public.is_admin());
--
-- drop policy if exists "product_media_admin_update" on storage.objects;
-- create policy "product_media_admin_update" on storage.objects
--   for update using (bucket_id = 'product-media' and public.is_admin())
--   with check (bucket_id = 'product-media' and public.is_admin());
--
-- drop policy if exists "product_media_admin_delete" on storage.objects;
-- create policy "product_media_admin_delete" on storage.objects
--   for delete using (bucket_id = 'product-media' and public.is_admin());

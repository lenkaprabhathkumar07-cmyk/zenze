# ZENZE Frontend → Supabase Integration Handoff Guide

This frontend is organized and ready to connect to a real **Supabase** backend tomorrow without redesigning the UI or touching existing pages.

> **Important:** Supabase is **NOT** connected yet. No project URLs, anon keys, or secret keys have been invented. The app continues running safely against the current API (`VITE_DATA_PROVIDER=api` by default).

---

## 1. Environment Variables to Configure Tomorrow

Copy `.env.example` to `.env` and populate **public** values only for the frontend:

```env
VITE_DATA_PROVIDER=supabase
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-public-anon-key>
VITE_SUPABASE_STORAGE_BUCKET_PRODUCTS=product-media
VITE_SUPABASE_STORAGE_BUCKET_TUTORIALS=tutorial-videos
VITE_SUPABASE_STORAGE_BUCKET_RETURNS=return-evidence
VITE_SUPABASE_STORAGE_BUCKET_REVIEWS=review-photos
```

**Security Rules:**
- **Never** put `SUPABASE_SERVICE_ROLE_KEY`, database passwords, or private API keys into any `VITE_*` variable or frontend file.
- Keep admin actions, 7-digit Order Number generation, 3-calendar-day return window enforcement, post-delivery review gating, Hyderabad PIN verification, and payment/order validation **server-side** (Supabase RLS + Postgres triggers/RPCs or Edge Functions).
- Never trust frontend-only admin role flags.

---

## 2. Clean Frontend Architecture

- `src/config/supabaseConfig.ts` — Safe reader for public `VITE_SUPABASE_*` env vars (ignores placeholder/secret-like values; defaults to `'api'`).
- `src/services/` — Modular API/data service layer (swap REST calls for Supabase adapters here without rewriting UI components):
  - `authService.ts` — Customer & Admin auth, MFA, session, password change
  - `productService.ts` — Boys Ready-Made, Girls Ready-Made, Stitching Designs, Admin CRUD
  - `mediaService.ts` — Product/review/return/custom-design uploads + Admin IP Address Tutorial Video
  - `orderService.ts` — Cart checkout, direct ready-made orders, 7-digit Order Number history, Admin order IP updates
  - `cartService.ts` — Persistent backend shopping cart (`cart_items`) + guest-to-user login merge (never `localStorage`)
  - `customerService.ts` — Support enquiry submission, Admin customer directory/dossier, internal notes, and `media_attachments` metadata
  - `wishlistService.ts` — Wishlist fetch & toggle
  - `reviewService.ts` — Reviews & ratings (post-delivery gated)
  - `returnService.ts` — Return requests (3 calendar-day window after actual delivery)
  - `addressService.ts` — Customer profile, preferences, delivery addresses, support tickets, Hyderabad-only serviceable PIN codes
  - `adminService.ts` — Grouped admin operations façade
  - `types.ts` — Shared service DTOs & `ZENZE_BUSINESS_RULES`
- `docs/supabase_schema.sql` — Ready-to-run PostgreSQL schema, `updated_at` triggers, strict Row Level Security (RLS) policies (`is_admin()` + owner-only customer policies), and 500 MB Storage bucket policies.
- `src/hooks/` — Reusable React hooks (`useServiceablePinCodes`, `useIpTutorialVideo`).
- `src/shared/` — Shared pure validators (`checkoutValidation.ts`, `ipAddress.ts`, `deliveryGuarantee.ts`, `types.ts`).

> **Still needed to go live on Supabase:** Create the Supabase project, run `docs/supabase_schema.sql`, configure Auth + Storage plan limits for 500 MB resumable (TUS) uploads, add `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` / `VITE_DATA_PROVIDER=supabase` (and server-only `SUPABASE_SERVICE_ROLE_KEY`), install `@supabase/supabase-js`, and replace REST calls inside `src/services/*` when `getActiveDataProvider() === 'supabase'`.

---

## 3. Supabase Schema, Storage & RLS Checklist

### Tables
- `profiles` (linked to `auth.users.id`, role enum: `customer | admin | staff | driver`)
- `categories`, `products`, `product_variants`, `inventory`, `product_images`
- `customer_addresses` (fixed `city = 'Hyderabad'`, `state = 'Telangana'`)
- `serviceable_pincodes` (public read active rows; admin-only write)
- `orders` (unique 7-digit `order_number`, mandatory `delivery_ip_address`, `delivered_at`)
- `order_items`, `order_status_history`
- `wishlists` (`UNIQUE(user_id, product_id)`)
- `product_reviews` (insert/update allowed only when linked order item is delivered to `auth.uid()`)
- `return_requests` (allowed only within 3 calendar days after `orders.delivered_at` in `Asia/Kolkata`)
- `app_settings` (for `ip_tutorial_video`: `title`, `storage_path`, `mime_type`, `file_size`, `is_published`, `updated_at`, `updated_by`)
- `support_tickets`

### Storage Buckets
- `product-media` — public read, admin write
- `tutorial-videos` — **private** write (admin only); serve only `is_published = true` videos to customers (via signed URL or public policy tied to published state)
- `return-evidence` — private (owner + admin only)
- `review-photos` — public read approved, owner upload

---

## 4. Mandatory ZENZE Business Rules to Preserve

- **Demo Products Seed (for Supabase)**: Exactly **6** demo products — **2 Boys Ready-Made**, **2 Girls Ready-Made**, and **2 Stitching Designs**.
  - *Note:* Existing local SQLite data was **not** deleted during frontend preparation (currently contains 102 `is_demo=1` + 10 real ready-made + 3 custom stitching products).
- **Return Period**: **3 calendar days** after actual delivery (`Asia/Kolkata`).
- **Reviews**: Allowed **only after order delivery**.
- **Order Number**: Unique **7-digit** numeric Order Number generated server-side.
- **Delivery Area**: **Hyderabad, Telangana only** with admin-managed serviceable PIN codes.
- **IP Address**: **Mandatory** valid IPv4/IPv6 input in delivery form (never auto-generated).
- **IP Tutorial Video**: Admin-uploaded video shown immediately below the mandatory IP Address input.
- **Excluded Features**: **No Referral** feature and **No AI Virtual Try-On** feature.

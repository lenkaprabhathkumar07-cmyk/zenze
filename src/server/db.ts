import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { seedDemo6ProductsIfNeeded } from './demoProductsSeed.ts';
import { initPreRequestSchema } from './preRequest.ts';
import { normalizePhoneNumber } from './smsOtp.ts';
import { MYSTERY_GAMES_CATALOG } from '../shared/mysteryGames.ts';
import {
  MYSTERY_MISSION_DEFAULT_CATEGORY,
  MYSTERY_MISSION_DEFAULT_COVER,
  MYSTERY_MISSION_DEFAULT_DESCRIPTION,
  MYSTERY_MISSION_LEVELS,
  MYSTERY_MISSION_SLUG,
  MYSTERY_MISSION_TITLE,
} from '../shared/mysteryMission.ts';

const IS_VERCEL = Boolean(process.env.VERCEL);
const DATA_DIR = process.env.ZENZE_DATA_DIR
  ? path.resolve(process.env.ZENZE_DATA_DIR)
  : IS_VERCEL
    ? path.join(os.tmpdir(), 'zenze-data')
    : path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = process.env.ZENZE_UPLOADS_DIR
  ? path.resolve(process.env.ZENZE_UPLOADS_DIR)
  : IS_VERCEL
    ? path.join(os.tmpdir(), 'zenze-uploads')
    : path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export const DB_PATH = path.join(DATA_DIR, 'zenkart.db');
export const UPLOAD_ROOT = UPLOADS_DIR;

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA busy_timeout = 10000;');
db.exec('PRAGMA foreign_keys = ON;');
try {
  const modeRow = db.prepare('PRAGMA journal_mode;').get() as { journal_mode?: string } | undefined;
  if (String(modeRow?.journal_mode || '').toLowerCase() !== 'wal') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
} catch (walErr) {
  console.warn('[ZENZE DB] Skipped WAL mode switch during concurrent access:', walErr);
}

/**
 * Generates a unique, exactly 7-digit numeric order number (1000000–9999999).
 * Must be called inside a transaction (or backed by the orders.order_number UNIQUE constraint).
 */
export function generateUnique7DigitOrderNumber(): string {
  const existsStmt = db.prepare(`SELECT 1 FROM orders WHERE order_number = ? LIMIT 1`);
  for (let attempt = 0; attempt < 200; attempt++) {
    const candidate = String(crypto.randomInt(1000000, 10000000));
    if (!existsStmt.get(candidate)) {
      return candidate;
    }
  }
  throw new Error('Unable to generate a unique 7-digit order number. Please try again.');
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('customer', 'admin', 'staff', 'driver')) DEFAULT 'customer',
      is_active INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      whatsapp_number TEXT NOT NULL DEFAULT '',
      default_city TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      parent_section TEXT NOT NULL CHECK (parent_section IN ('Womens', 'Mens', 'Kids', 'Traditional', 'Special')) DEFAULT 'Womens',
      image_url TEXT NOT NULL DEFAULT '',
      display_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      product_type TEXT NOT NULL CHECK (product_type IN ('ready_to_ship', 'custom_stitching')),
      category_id INTEGER NOT NULL REFERENCES categories(id),
      collection_name TEXT NOT NULL DEFAULT 'ZENZE',
      description TEXT NOT NULL DEFAULT '',
      is_published INTEGER NOT NULL DEFAULT 1,
      is_trending INTEGER NOT NULL DEFAULT 0,
      is_new_arrival INTEGER NOT NULL DEFAULT 0,
      fabric_name TEXT NOT NULL DEFAULT '',
      brand TEXT NOT NULL DEFAULT '',
      fabric_composition TEXT NOT NULL DEFAULT '',
      fabric_quality TEXT NOT NULL DEFAULT '',
      dress_material TEXT NOT NULL DEFAULT '',
      dress_length TEXT NOT NULL DEFAULT '',
      neck_design TEXT NOT NULL DEFAULT '',
      sleeve_type TEXT NOT NULL DEFAULT '',
      sleeve_length TEXT NOT NULL DEFAULT '',
      fit_type TEXT NOT NULL DEFAULT '',
      pattern TEXT NOT NULL DEFAULT '',
      shoulder_details TEXT NOT NULL DEFAULT '',
      waist_details TEXT NOT NULL DEFAULT '',
      lining_details TEXT NOT NULL DEFAULT '',
      embroidery_details TEXT NOT NULL DEFAULT '',
      customization_options_json TEXT NOT NULL DEFAULT '[]',
      washing_instructions TEXT NOT NULL DEFAULT 'Dry clean only',
      country_of_origin TEXT NOT NULL DEFAULT 'India',
      preparation_or_stitching_time TEXT NOT NULL DEFAULT '3-5 business days',
      return_policy TEXT NOT NULL DEFAULT 'Customers can request a return within 3 days from the date of delivery. Return requests submitted after 3 days will not be accepted.',
      advance_percentage INTEGER NOT NULL DEFAULT 30 CHECK (advance_percentage >= 20 AND advance_percentage <= 40),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS product_pricing (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL UNIQUE REFERENCES products(id) ON DELETE CASCADE,
      dress_cost REAL NOT NULL DEFAULT 0,
      fabric_cost REAL NOT NULL DEFAULT 0,
      stitching_cost REAL NOT NULL DEFAULT 0,
      design_cost REAL NOT NULL DEFAULT 0,
      embroidery_cost REAL NOT NULL DEFAULT 0,
      customization_cost REAL NOT NULL DEFAULT 0,
      additional_material_cost REAL NOT NULL DEFAULT 0,
      selling_price REAL NOT NULL DEFAULT 0,
      discount_type TEXT NOT NULL CHECK (discount_type IN ('none', 'flat', 'percent')) DEFAULT 'none',
      discount_value REAL NOT NULL DEFAULT 0,
      tax_type TEXT NOT NULL CHECK (tax_type IN ('global', 'flat', 'percent')) DEFAULT 'global',
      tax_value REAL NOT NULL DEFAULT 0,
      override_packaging_charge REAL,
      override_delivery_charge REAL,
      override_convenience_charge REAL,
      override_urgent_stitching_charge REAL,
      return_pickup_charge REAL NOT NULL DEFAULT 0,
      refund_amount_override REAL,
      return_deduction_disclosed INTEGER NOT NULL DEFAULT 0,
      return_deduction_policy TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS product_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      image_url TEXT NOT NULL,
      alt_text TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_primary INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS product_variants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      color_name TEXT NOT NULL,
      color_hex TEXT NOT NULL DEFAULT '#141413',
      price_adjustment REAL NOT NULL DEFAULT 0,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      is_out_of_stock INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS variant_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      variant_id INTEGER NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
      image_url TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_primary INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS sizes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      chest_in TEXT NOT NULL,
      waist_in TEXT NOT NULL,
      hip_in TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS inventory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      variant_id INTEGER NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
      size_code TEXT NOT NULL,
      stock_qty INTEGER NOT NULL DEFAULT 0,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      sku TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(variant_id, size_code)
    );

    CREATE TABLE IF NOT EXISTS pricing_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rule_name TEXT NOT NULL,
      rule_type TEXT NOT NULL CHECK (rule_type IN ('packaging', 'premium_packaging', 'convenience', 'customization', 'alteration', 'urgent_stitching', 'discount', 'tax', 'custom')),
      charge_name TEXT NOT NULL,
      calc_mode TEXT NOT NULL CHECK (calc_mode IN ('flat', 'percent')) DEFAULT 'flat',
      amount REAL NOT NULL DEFAULT 0,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      applies_to TEXT NOT NULL CHECK (applies_to IN ('all', 'ready_to_ship', 'custom_stitching')) DEFAULT 'all',
      product_id INTEGER REFERENCES products(id) ON DELETE CASCADE,
      category_id INTEGER REFERENCES categories(id) ON DELETE CASCADE,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS product_charges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      charge_name TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      charge_scope TEXT NOT NULL CHECK (charge_scope IN ('customer_visible', 'internal_cost')) DEFAULT 'customer_visible'
    );

    CREATE TABLE IF NOT EXISTS delivery_settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER UNIQUE REFERENCES categories(id) ON DELETE CASCADE,
      base_charge REAL NOT NULL DEFAULT 0,
      distance_rate_per_km REAL NOT NULL DEFAULT 0,
      distance_enabled INTEGER NOT NULL DEFAULT 0,
      express_charge REAL NOT NULL DEFAULT 0,
      special_handling_charge REAL NOT NULL DEFAULT 0,
      free_delivery_threshold REAL NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS addresses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label TEXT NOT NULL DEFAULT 'Home',
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      line1 TEXT NOT NULL,
      line2 TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL,
      state TEXT NOT NULL,
      postal_code TEXT NOT NULL,
      country TEXT NOT NULL DEFAULT 'India',
      distance_km REAL NOT NULL DEFAULT 12,
      is_default INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      delivery_address_json TEXT NOT NULL,
      product_type_summary TEXT NOT NULL CHECK (product_type_summary IN ('ready_to_ship', 'custom_stitching', 'mixed')),
      subtotal REAL NOT NULL,
      charges_breakdown_json TEXT NOT NULL,
      discount_total REAL NOT NULL DEFAULT 0,
      tax_total REAL NOT NULL DEFAULT 0,
      delivery_charge REAL NOT NULL DEFAULT 0,
      packaging_charge REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL,
      advance_percentage INTEGER NOT NULL DEFAULT 100,
      amount_paid REAL NOT NULL DEFAULT 0,
      remaining_balance REAL NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL DEFAULT 'COD',
      payment_status TEXT NOT NULL CHECK (payment_status IN ('pending', 'advance_paid', 'paid', 'partially_refunded', 'refunded', 'failed')) DEFAULT 'pending',
      order_status TEXT NOT NULL DEFAULT 'Order Received',
      delivery_mode TEXT NOT NULL CHECK (delivery_mode IN ('standard', 'express')) DEFAULT 'standard',
      whatsapp_dispatch_status TEXT NOT NULL DEFAULT 'not_applicable',
      delivered_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id INTEGER REFERENCES products(id),
      variant_id INTEGER REFERENCES product_variants(id),
      tailor_design_id INTEGER REFERENCES tailor_designs(id) ON DELETE SET NULL,
      tailor_request_id INTEGER REFERENCES tailor_design_bookings(id) ON DELETE SET NULL,
      tailor_name TEXT NOT NULL DEFAULT '',
      product_name TEXT NOT NULL,
      product_type TEXT NOT NULL CHECK (product_type IN ('ready_to_ship', 'custom_stitching')),
      color_name TEXT NOT NULL,
      color_hex TEXT NOT NULL DEFAULT '',
      color_image_url TEXT NOT NULL,
      size_code TEXT NOT NULL,
      fabric_selected TEXT NOT NULL DEFAULT '',
      quantity INTEGER NOT NULL DEFAULT 1,
      unit_price REAL NOT NULL,
      advance_percentage INTEGER NOT NULL DEFAULT 100,
      advance_amount REAL NOT NULL,
      remaining_amount REAL NOT NULL DEFAULT 0,
      price_snapshot_json TEXT NOT NULL,
      customization_notes TEXT NOT NULL DEFAULT '',
      pricing_mode TEXT NOT NULL DEFAULT 'normal',
      normal_unit_price REAL,
      special_unit_price REAL
    );

    CREATE TABLE IF NOT EXISTS measurements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      order_item_id INTEGER NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      size_mode TEXT NOT NULL CHECK (size_mode IN ('standard', 'custom')) DEFAULT 'custom',
      standard_size TEXT NOT NULL DEFAULT '',
      chest TEXT NOT NULL DEFAULT '',
      waist TEXT NOT NULL DEFAULT '',
      hips TEXT NOT NULL DEFAULT '',
      shoulder TEXT NOT NULL DEFAULT '',
      sleeve_length TEXT NOT NULL DEFAULT '',
      dress_length TEXT NOT NULL DEFAULT '',
      neck_depth TEXT NOT NULL DEFAULT '',
      armhole TEXT NOT NULL DEFAULT '',
      other_measurements TEXT NOT NULL DEFAULT '',
      custom_notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('pending', 'submitted', 'reviewed', 'approved')) DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customization_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      order_item_id INTEGER NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      neck_change TEXT NOT NULL DEFAULT '',
      sleeve_change TEXT NOT NULL DEFAULT '',
      length_change TEXT NOT NULL DEFAULT '',
      fabric_preference TEXT NOT NULL DEFAULT '',
      special_instructions TEXT NOT NULL DEFAULT '',
      extra_charge REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK (status IN ('requested', 'under_review', 'approved', 'in_stitching', 'completed')) DEFAULT 'requested',
      admin_notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      gateway TEXT NOT NULL CHECK (gateway IN ('razorpay', 'demo_verified')),
      gateway_order_id TEXT NOT NULL,
      gateway_payment_id TEXT NOT NULL DEFAULT '',
      gateway_signature TEXT NOT NULL DEFAULT '',
      method TEXT NOT NULL CHECK (method IN ('upi', 'card', 'netbanking', 'wallet', 'cod')) DEFAULT 'upi',
      payment_stage TEXT NOT NULL CHECK (payment_stage IN ('full', 'advance', 'remaining_balance')) DEFAULT 'full',
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      status TEXT NOT NULL CHECK (status IN ('created', 'verified', 'failed')) DEFAULT 'created',
      verified_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS refunds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      payment_id INTEGER REFERENCES payments(id),
      amount REAL NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('requested', 'processing', 'completed', 'rejected')) DEFAULT 'requested',
      gateway_refund_id TEXT NOT NULL DEFAULT '',
      processed_by_admin TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'system')) DEFAULT 'whatsapp',
      recipient_phone TEXT NOT NULL,
      template_name TEXT NOT NULL DEFAULT 'zenkart_measurement_request',
      message_body TEXT NOT NULL,
      measurement_link TEXT NOT NULL DEFAULT '',
      api_status TEXT NOT NULL CHECK (api_status IN ('pending', 'sent', 'failed', 'not_configured')) DEFAULT 'pending',
      provider_message_id TEXT NOT NULL DEFAULT '',
      error_detail TEXT NOT NULL DEFAULT '',
      sent_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS wishlist (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS email_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
      order_number TEXT NOT NULL DEFAULT '',
      event_type TEXT NOT NULL CHECK (event_type IN ('new_order', 'payment_update', 'order_cancellation')),
      recipient_email TEXT NOT NULL DEFAULT '',
      from_email TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL,
      payload_summary_json TEXT NOT NULL DEFAULT '{}',
      delivery_status TEXT NOT NULL CHECK (delivery_status IN ('pending', 'sent', 'failed', 'not_configured', 'blocked')) DEFAULT 'pending',
      provider_message_id TEXT NOT NULL DEFAULT '',
      http_status INTEGER,
      error_detail TEXT NOT NULL DEFAULT '',
      sent_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS offers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      offer_category TEXT NOT NULL DEFAULT 'General',
      offer_type TEXT NOT NULL CHECK (offer_type IN (
        'under_299', 'under_599', 'under_999',
        'percentage_discount', 'flat_discount',
        'best_deals', 'trending_now', 'new_arrivals',
        'traditional_wear', 'deal_of_the_day', 'grand_sale',
        'festival', 'first_order', 'custom_banner'
      )),
      discount_type TEXT NOT NULL CHECK (discount_type IN ('none', 'percent', 'flat')) DEFAULT 'none',
      discount_value REAL NOT NULL DEFAULT 0,
      min_order_value REAL NOT NULL DEFAULT 0,
      max_discount REAL NOT NULL DEFAULT 0,
      start_date TEXT NOT NULL DEFAULT (datetime('now')),
      end_date TEXT NOT NULL DEFAULT (datetime('now', '+30 days')),
      banner_image TEXT NOT NULL DEFAULT '',
      display_priority INTEGER NOT NULL DEFAULT 10,
      target_section TEXT NOT NULL CHECK (target_section IN (
        'deal_of_the_day', 'under_299', 'under_599', 'under_999',
        'trending_now', 'grand_sale', 'festival', 'first_order',
        'mens_fashion', 'womens_fashion', 'kids_fashion',
        'traditional_wear', 'custom_stitching',
        'new_arrivals', 'best_deals', 'banner_only'
      )),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS offer_products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      offer_id INTEGER NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      promo_price REAL,
      discount_percent REAL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(offer_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS homepage_banners (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      button_text TEXT NOT NULL DEFAULT '',
      offer_text TEXT NOT NULL DEFAULT '',
      discount_type TEXT NOT NULL CHECK (discount_type IN ('none', 'percent', 'flat')) DEFAULT 'none',
      discount_value REAL NOT NULL DEFAULT 0,
      banner_image TEXT NOT NULL DEFAULT '',
      destination_type TEXT NOT NULL CHECK (destination_type IN ('category', 'product', 'offer', 'section', 'url')) DEFAULT 'section',
      destination_value TEXT NOT NULL DEFAULT '',
      placement TEXT NOT NULL CHECK (placement IN ('hero_slider', 'top_promo', 'grand_sale', 'mid_strip', 'deal_banner', 'account_carousel')) DEFAULT 'grand_sale',
      display_order INTEGER NOT NULL DEFAULT 1,
      start_date TEXT NOT NULL DEFAULT (datetime('now')),
      end_date TEXT NOT NULL DEFAULT (datetime('now', '+30 days')),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS coupons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      offer_category TEXT NOT NULL CHECK (offer_category IN ('coupon', 'first_order', 'festival', 'grand_sale', 'general')) DEFAULT 'coupon',
      discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'flat')) DEFAULT 'percent',
      discount_value REAL NOT NULL DEFAULT 10,
      min_order_value REAL NOT NULL DEFAULT 0,
      max_discount REAL NOT NULL DEFAULT 0,
      first_order_only INTEGER NOT NULL DEFAULT 0,
      usage_limit INTEGER NOT NULL DEFAULT 0,
      used_count INTEGER NOT NULL DEFAULT 0,
      applicable_product_ids_json TEXT NOT NULL DEFAULT '[]',
      start_date TEXT NOT NULL DEFAULT (datetime('now')),
      end_date TEXT NOT NULL DEFAULT (datetime('now', '+30 days')),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS return_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_number TEXT NOT NULL UNIQUE,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      request_type TEXT NOT NULL CHECK (request_type IN ('return', 'exchange')),
      reason_code TEXT NOT NULL,
      reason_label TEXT NOT NULL,
      customer_explanation TEXT NOT NULL,
      is_statutory_exception INTEGER NOT NULL DEFAULT 0,
      is_custom_stitching INTEGER NOT NULL DEFAULT 0,
      delivered_at_snapshot TEXT NOT NULL,
      return_deadline_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN (
        'Return Requested',
        'Admin Review',
        'Return Approved',
        'Pickup Assigned',
        'Pickup Scheduled',
        'Driver On The Way',
        'Return In Transit',
        'Dress Collected',
        'Received',
        'Received at Inspection Location',
        'Verified',
        'Quality Inspection',
        'Refund Processing',
        'Refunded',
        'Refund Completed',
        'Return Rejected',
        'Request Submitted',
        'Under Review',
        'Approved',
        'Rejected',
        'Product Picked Up',
        'Product Received',
        'Quality Check',
        'Exchange Processing',
        'Exchange Shipped',
        'Exchange Delivered'
      )) DEFAULT 'Return Requested',
      customer_comment TEXT NOT NULL DEFAULT '',
      admin_notes TEXT NOT NULL DEFAULT '',
      rejection_reason TEXT NOT NULL DEFAULT '',
      inspection_status TEXT NOT NULL CHECK (inspection_status IN ('pending', 'passed', 'failed')) DEFAULT 'pending',
      inspection_notes TEXT NOT NULL DEFAULT '',
      item_condition TEXT NOT NULL DEFAULT '',
      condition_notes TEXT NOT NULL DEFAULT '',
      condition_recorded_at TEXT,
      created_by_role TEXT NOT NULL DEFAULT 'customer',
      created_by_email TEXT NOT NULL DEFAULT '',
      approved_at TEXT,
      in_transit_at TEXT,
      received_at TEXT,
      verified_at TEXT,
      refunded_at TEXT,
      rejected_at TEXT,
      refund_approved INTEGER NOT NULL DEFAULT 0,
      pickup_deadline_at TEXT,
      pickup_confirmed_at TEXT,
      refund_deadline_at TEXT,
      assigned_staff_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      assigned_staff_code TEXT NOT NULL DEFAULT '',
      assigned_staff_name TEXT NOT NULL DEFAULT '',
      refund_rejection_reason TEXT NOT NULL DEFAULT '',
      escalated_to_admin INTEGER NOT NULL DEFAULT 0,
      escalation_note TEXT NOT NULL DEFAULT '',
      escalated_by TEXT NOT NULL DEFAULT '',
      escalated_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS return_request_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_request_id INTEGER NOT NULL REFERENCES return_requests(id) ON DELETE CASCADE,
      order_item_id INTEGER NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      variant_id INTEGER NOT NULL REFERENCES product_variants(id),
      product_name TEXT NOT NULL,
      product_type TEXT NOT NULL CHECK (product_type IN ('ready_to_ship', 'custom_stitching')),
      color_name TEXT NOT NULL,
      color_image_url TEXT NOT NULL,
      size_code TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      purchase_unit_price REAL NOT NULL,
      purchase_line_total REAL NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS return_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_request_id INTEGER NOT NULL REFERENCES return_requests(id) ON DELETE CASCADE,
      image_url TEXT NOT NULL,
      caption TEXT NOT NULL DEFAULT '',
      uploaded_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS return_status_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_request_id INTEGER NOT NULL REFERENCES return_requests(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      internal_only INTEGER NOT NULL DEFAULT 0,
      actor_role TEXT NOT NULL CHECK (actor_role IN ('customer', 'admin', 'driver', 'system')) DEFAULT 'system',
      actor_email TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS refund_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_request_id INTEGER NOT NULL UNIQUE REFERENCES return_requests(id) ON DELETE CASCADE,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      payment_id INTEGER REFERENCES payments(id),
      refund_id INTEGER REFERENCES refunds(id),
      amount REAL NOT NULL,
      refund_mode TEXT NOT NULL CHECK (refund_mode IN ('original_payment_method', 'manual_confirmation', 'razorpay_manual', 'bank_transfer', 'upi_refund')) DEFAULT 'original_payment_method',
      status TEXT NOT NULL CHECK (status IN ('pending', 'processing', 'completed', 'rejected')) DEFAULT 'pending',
      transaction_reference TEXT NOT NULL DEFAULT '',
      initiated_at TEXT,
      completed_at TEXT,
      processed_by_admin TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS refund_calculations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_request_id INTEGER NOT NULL UNIQUE REFERENCES return_requests(id) ON DELETE CASCADE,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      order_item_id INTEGER NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      customer_paid_amount REAL NOT NULL DEFAULT 0,
      product_selling_price REAL NOT NULL DEFAULT 0,
      return_pickup_charge REAL NOT NULL DEFAULT 0,
      other_disclosed_deductions REAL NOT NULL DEFAULT 0,
      applicable_deductions REAL NOT NULL DEFAULT 0,
      deduction_disclosed INTEGER NOT NULL DEFAULT 0,
      deduction_reason TEXT NOT NULL DEFAULT '',
      final_refund_amount REAL NOT NULL DEFAULT 0,
      calculation_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS exchange_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_request_id INTEGER NOT NULL UNIQUE REFERENCES return_requests(id) ON DELETE CASCADE,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      original_order_item_id INTEGER NOT NULL REFERENCES order_items(id),
      replacement_product_id INTEGER NOT NULL REFERENCES products(id),
      replacement_variant_id INTEGER NOT NULL REFERENCES product_variants(id),
      replacement_color_name TEXT NOT NULL,
      replacement_size_code TEXT NOT NULL,
      stock_verified INTEGER NOT NULL DEFAULT 0,
      stock_qty_snapshot INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK (status IN ('requested', 'stock_verified', 'approved', 'rejected', 'processing', 'shipped', 'delivered')) DEFAULT 'requested',
      courier_name TEXT NOT NULL DEFAULT '',
      tracking_number TEXT NOT NULL DEFAULT '',
      shipped_at TEXT,
      delivered_at TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS return_pickups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_request_id INTEGER NOT NULL UNIQUE REFERENCES return_requests(id) ON DELETE CASCADE,
      pickup_date TEXT NOT NULL DEFAULT '',
      pickup_slot TEXT NOT NULL DEFAULT '',
      courier_partner TEXT NOT NULL DEFAULT '',
      tracking_number TEXT NOT NULL DEFAULT '',
      pickup_status TEXT NOT NULL CHECK (pickup_status IN (
        'not_scheduled', 'assigned', 'accepted', 'scheduled', 'on_the_way',
        'collected', 'picked_up', 'in_transit', 'received', 'failed'
      )) DEFAULT 'not_scheduled',
      assigned_staff_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      assigned_staff_code TEXT NOT NULL DEFAULT '',
      assigned_staff_name TEXT NOT NULL DEFAULT '',
      assigned_at TEXT,
      accepted_at TEXT,
      driver_on_the_way_at TEXT,
      scheduled_at TEXT,
      picked_up_at TEXT,
      received_at TEXT,
      pickup_confirmed_at TEXT,
      pickup_confirmed_by TEXT NOT NULL DEFAULT '',
      confirmation_photo_url TEXT NOT NULL DEFAULT '',
      collected_date TEXT NOT NULL DEFAULT '',
      collected_time TEXT NOT NULL DEFAULT '',
      pickup_incentive_amount REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      updated_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_return_requests_order ON return_requests(order_id);
    CREATE INDEX IF NOT EXISTS idx_return_requests_user ON return_requests(user_id);
    CREATE INDEX IF NOT EXISTS idx_return_items_order_item ON return_request_items(order_item_id);

    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      supplier_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      contact_person TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS staff (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      staff_code TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      joining_date TEXT NOT NULL DEFAULT (date('now')),
      job_role TEXT NOT NULL CHECK (job_role IN (
        'product_manager',
        'stitching_manager',
        'payment_manager',
        'parcel_manager',
        'customer_support_manager',
        'delivery_person',
        'tailor',
        'packer',
        'manager',
        'support',
        'other'
      )) DEFAULT 'delivery_person',
      payment_type TEXT NOT NULL CHECK (payment_type IN ('per_parcel', 'fixed_monthly')) DEFAULT 'per_parcel',
      per_parcel_amount REAL NOT NULL DEFAULT 0,
      monthly_salary REAL NOT NULL DEFAULT 0,
      return_pickup_incentive REAL NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      custom_permissions_json TEXT NOT NULL DEFAULT 'null',
      last_login_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS role_permissions (
      role_key TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      permissions_json TEXT NOT NULL DEFAULT '[]',
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS staff_activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      staff_id INTEGER REFERENCES staff(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      staff_code TEXT NOT NULL DEFAULT '',
      role_key TEXT NOT NULL DEFAULT '',
      event_type TEXT NOT NULL DEFAULT 'action',
      summary TEXT NOT NULL,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stitching_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      order_item_id INTEGER REFERENCES order_items(id) ON DELETE CASCADE,
      assigned_tailor_staff_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      assigned_tailor_name TEXT NOT NULL DEFAULT '',
      stitching_charges REAL NOT NULL DEFAULT 0,
      stitching_status TEXT NOT NULL CHECK (stitching_status IN (
        'Pending', 'Assigned to Tailor', 'Measurements Verified', 'In Stitching', 'Completed', 'Problem Reported'
      )) DEFAULT 'Pending',
      problem_report TEXT NOT NULL DEFAULT '',
      problem_reported_at TEXT,
      notes TEXT NOT NULL DEFAULT '',
      updated_by TEXT NOT NULL DEFAULT '',
      completed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(order_id, order_item_id)
    );

    CREATE TABLE IF NOT EXISTS customer_support_tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_number TEXT NOT NULL UNIQUE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL DEFAULT '',
      customer_phone TEXT NOT NULL DEFAULT '',
      order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
      order_number TEXT NOT NULL DEFAULT '',
      return_request_id INTEGER REFERENCES return_requests(id) ON DELETE SET NULL,
      category TEXT NOT NULL CHECK (category IN ('query', 'complaint', 'cancellation', 'return_help', 'refund_escalation')) DEFAULT 'query',
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Open', 'In Progress', 'Resolved', 'Escalated to Admin', 'Closed')) DEFAULT 'Open',
      staff_reply TEXT NOT NULL DEFAULT '',
      escalated_to_admin INTEGER NOT NULL DEFAULT 0,
      escalation_reason TEXT NOT NULL DEFAULT '',
      handled_by_staff_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      handled_by_name TEXT NOT NULL DEFAULT '',
      resolved_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS parcels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      parcel_code TEXT NOT NULL UNIQUE,
      order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL DEFAULT '',
      delivery_address_json TEXT NOT NULL DEFAULT '{}',
      items_summary TEXT NOT NULL DEFAULT '',
      product_names TEXT NOT NULL DEFAULT '',
      total_quantity INTEGER NOT NULL DEFAULT 1,
      order_amount REAL NOT NULL DEFAULT 0,
      parcel_status TEXT NOT NULL CHECK (parcel_status IN (
        'Order Confirmed',
        'Preparing',
        'Packed',
        'Dispatched',
        'Out for Delivery',
        'Delivered',
        'Delivery Failed',
        'Return Requested',
        'Returned'
      )) DEFAULT 'Order Confirmed',
      assigned_staff_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      assigned_staff_code TEXT NOT NULL DEFAULT '',
      assigned_at TEXT,
      dispatched_at TEXT,
      delivered_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS delivery_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      parcel_id INTEGER NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      staff_id INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
      staff_code TEXT NOT NULL,
      assigned_by TEXT NOT NULL DEFAULT '',
      assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
      unassigned_at TEXT,
      is_current INTEGER NOT NULL DEFAULT 1,
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS parcel_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      parcel_id INTEGER NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      staff_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      staff_code TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      actor_email TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS salary_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      staff_id INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
      month INTEGER NOT NULL CHECK (month >= 1 AND month <= 12),
      year INTEGER NOT NULL CHECK (year >= 2000 AND year <= 2100),
      payment_type TEXT NOT NULL CHECK (payment_type IN ('per_parcel', 'fixed_monthly')) DEFAULT 'per_parcel',
      rate_amount REAL NOT NULL DEFAULT 0,
      delivered_parcels_count INTEGER NOT NULL DEFAULT 0,
      return_pickups_count INTEGER NOT NULL DEFAULT 0,
      return_pickup_earnings REAL NOT NULL DEFAULT 0,
      base_earnings REAL NOT NULL DEFAULT 0,
      total_bonuses REAL NOT NULL DEFAULT 0,
      total_deductions REAL NOT NULL DEFAULT 0,
      final_salary REAL NOT NULL DEFAULT 0,
      total_paid REAL NOT NULL DEFAULT 0,
      remaining_salary REAL NOT NULL DEFAULT 0,
      payment_status TEXT NOT NULL CHECK (payment_status IN ('Pending', 'Partially Paid', 'Paid')) DEFAULT 'Pending',
      generated_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(staff_id, month, year)
    );

    CREATE TABLE IF NOT EXISTS salary_parcel_allocations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      parcel_id INTEGER NOT NULL UNIQUE REFERENCES parcels(id) ON DELETE CASCADE,
      salary_record_id INTEGER NOT NULL REFERENCES salary_records(id) ON DELETE CASCADE,
      staff_id INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
      month INTEGER NOT NULL,
      year INTEGER NOT NULL,
      amount_credited REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS salary_return_pickup_allocations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_pickup_id INTEGER NOT NULL UNIQUE REFERENCES return_pickups(id) ON DELETE CASCADE,
      return_request_id INTEGER NOT NULL UNIQUE REFERENCES return_requests(id) ON DELETE CASCADE,
      salary_record_id INTEGER NOT NULL REFERENCES salary_records(id) ON DELETE CASCADE,
      staff_id INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
      month INTEGER NOT NULL,
      year INTEGER NOT NULL,
      amount_credited REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS salary_adjustments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      salary_record_id INTEGER NOT NULL REFERENCES salary_records(id) ON DELETE CASCADE,
      staff_id INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
      adjustment_type TEXT NOT NULL CHECK (adjustment_type IN ('bonus', 'deduction')),
      amount REAL NOT NULL CHECK (amount >= 0),
      reason TEXT NOT NULL,
      created_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS salary_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      salary_record_id INTEGER NOT NULL REFERENCES salary_records(id) ON DELETE CASCADE,
      staff_id INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
      amount REAL NOT NULL CHECK (amount > 0),
      payment_date TEXT NOT NULL DEFAULT (date('now')),
      payment_method TEXT NOT NULL CHECK (payment_method IN ('UPI', 'Bank Transfer', 'Cash')) DEFAULT 'UPI',
      transaction_reference TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      recorded_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS business_expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      expense_code TEXT NOT NULL UNIQUE,
      expense_category TEXT NOT NULL CHECK (expense_category IN ('supplier', 'tailor', 'packaging', 'delivery', 'other')),
      vendor_name TEXT NOT NULL,
      vendor_contact TEXT NOT NULL DEFAULT '',
      reference_order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
      reference_product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      amount REAL NOT NULL DEFAULT 0,
      payment_status TEXT NOT NULL CHECK (payment_status IN ('pending', 'paid')) DEFAULT 'pending',
      paid_amount REAL NOT NULL DEFAULT 0,
      due_date TEXT NOT NULL DEFAULT '',
      paid_at TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS business_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      action TEXT NOT NULL,
      summary TEXT NOT NULL,
      before_json TEXT NOT NULL DEFAULT '{}',
      after_json TEXT NOT NULL DEFAULT '{}',
      actor_email TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_parcels_staff_status ON parcels(assigned_staff_id, parcel_status);
    CREATE INDEX IF NOT EXISTS idx_parcels_order ON parcels(order_id);
    CREATE INDEX IF NOT EXISTS idx_salary_records_period ON salary_records(year, month);
    CREATE INDEX IF NOT EXISTS idx_business_expenses_cat ON business_expenses(expense_category, payment_status);
    CREATE INDEX IF NOT EXISTS idx_business_audit_entity ON business_audit_logs(entity_type, entity_id);
    CREATE INDEX IF NOT EXISTS idx_staff_activity_staff ON staff_activity_logs(staff_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_stitching_tasks_order ON stitching_tasks(order_id);
    CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON customer_support_tickets(status, created_at);

    CREATE TABLE IF NOT EXISTS fashion_sections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      department TEXT NOT NULL CHECK (department IN ('Mens', 'Womens_Instant')),
      section_key TEXT NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      filter_type TEXT NOT NULL CHECK (filter_type IN ('flag', 'tag', 'price_tier', 'product_type', 'recommended')) DEFAULT 'tag',
      filter_value TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      display_order INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(department, section_key)
    );

    CREATE TABLE IF NOT EXISTS custom_design_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_number TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL DEFAULT '',
      customer_phone TEXT NOT NULL DEFAULT '',
      dress_type TEXT NOT NULL,
      fabric_preference TEXT NOT NULL DEFAULT '',
      color_preference TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      reference_images_json TEXT NOT NULL DEFAULT '[]',
      measurements_json TEXT NOT NULL DEFAULT '{}',
      special_instructions TEXT NOT NULL DEFAULT '',
      estimated_base_price REAL NOT NULL DEFAULT 0,
      quoted_price REAL,
      estimated_delivery_days INTEGER NOT NULL DEFAULT 12,
      status TEXT NOT NULL CHECK (status IN ('Pending Review', 'Quoted', 'Approved', 'Rejected', 'In Stitching', 'Completed')) DEFAULT 'Pending Review',
      admin_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tailor_designs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      design_code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      tailor_staff_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      tailor_name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      fabric_type TEXT NOT NULL DEFAULT '',
      fabric_info TEXT NOT NULL DEFAULT '',
      fabric_availability TEXT NOT NULL DEFAULT 'In Stock',
      stitching_details TEXT NOT NULL DEFAULT '',
      department TEXT NOT NULL CHECK (department IN ('Womens', 'Mens')) DEFAULT 'Womens',
      dress_type TEXT NOT NULL DEFAULT '',
      category_name TEXT NOT NULL DEFAULT '',
      fabric_price REAL NOT NULL DEFAULT 0,
      starting_price REAL NOT NULL DEFAULT 0,
      stitching_charges REAL NOT NULL DEFAULT 0,
      total_price REAL NOT NULL DEFAULT 0,
      estimated_delivery_days INTEGER NOT NULL DEFAULT 10,
      customization_available INTEGER NOT NULL DEFAULT 1,
      other_details TEXT NOT NULL DEFAULT '',
      images_json TEXT NOT NULL DEFAULT '[]',
      approval_status TEXT NOT NULL CHECK (approval_status IN ('pending', 'approved', 'rejected')) DEFAULT 'pending',
      approval_notes TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tailor_design_bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_number TEXT NOT NULL UNIQUE,
      tailor_design_id INTEGER NOT NULL REFERENCES tailor_designs(id) ON DELETE CASCADE,
      tailor_staff_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      tailor_name_snapshot TEXT NOT NULL DEFAULT '',
      design_title_snapshot TEXT NOT NULL DEFAULT '',
      design_image_snapshot TEXT NOT NULL DEFAULT '',
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      customer_name TEXT NOT NULL,
      customer_age INTEGER,
      customer_email TEXT NOT NULL DEFAULT '',
      customer_phone TEXT NOT NULL DEFAULT '',
      selected_size TEXT NOT NULL DEFAULT '',
      color_preference TEXT NOT NULL DEFAULT '',
      fabric_preference TEXT NOT NULL DEFAULT '',
      measurements_json TEXT NOT NULL DEFAULT '{}',
      special_instructions TEXT NOT NULL DEFAULT '',
      delivery_address_json TEXT NOT NULL DEFAULT '{}',
      required_date TEXT NOT NULL DEFAULT '',
      fabric_price_snapshot REAL NOT NULL DEFAULT 0,
      stitching_price_snapshot REAL NOT NULL DEFAULT 0,
      quoted_price_snapshot REAL NOT NULL DEFAULT 0,
      total_price REAL NOT NULL DEFAULT 0,
      agreed_price REAL,
      estimated_delivery_days INTEGER NOT NULL DEFAULT 10,
      status TEXT NOT NULL CHECK (status IN (
        'New Request',
        'Contact Pending',
        'Contacted',
        'Discussion in Progress',
        'Confirmed',
        'Rejected',
        'Order Confirmed',
        'Order Rejected',
        'Cancelled'
      )) DEFAULT 'New Request',
      admin_notes TEXT NOT NULL DEFAULT '',
      internal_notes TEXT NOT NULL DEFAULT '',
      client_request_key TEXT NOT NULL DEFAULT '',
      confirmed_at TEXT,
      converted_order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
      converted_order_number TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_custom_design_user ON custom_design_requests(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_tailor_designs_status ON tailor_designs(approval_status, is_active);
    CREATE INDEX IF NOT EXISTS idx_tailor_bookings_user ON tailor_design_bookings(user_id, created_at);
  `);

  runSchemaMigrations();
  seedInitialData();
}

function runSchemaMigrations(): void {
  // 1. Migrate categories table if missing Kids parent_section or image_url
  const catSchema = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'categories'`)
    .get() as { sql?: string } | undefined;
  if (catSchema?.sql && (!catSchema.sql.includes("'Kids'") || !catSchema.sql.includes('image_url'))) {
    const hasImgCol = catSchema.sql.includes('image_url');
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec(`
        BEGIN;
        CREATE TABLE categories_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          slug TEXT NOT NULL UNIQUE,
          description TEXT NOT NULL DEFAULT '',
          parent_section TEXT NOT NULL CHECK (parent_section IN ('Womens', 'Mens', 'Kids', 'Traditional', 'Special')) DEFAULT 'Womens',
          image_url TEXT NOT NULL DEFAULT '',
          display_order INTEGER NOT NULL DEFAULT 0,
          is_active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO categories_migrated (id, name, slug, description, parent_section, image_url, display_order, is_active, created_at)
        SELECT id, name, slug, description, parent_section, ${hasImgCol ? 'image_url' : "''"}, display_order, is_active, created_at
        FROM categories;
        DROP TABLE categories;
        ALTER TABLE categories_migrated RENAME TO categories;
        COMMIT;
      `);
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // 2. Migrate offers table if missing extended offer_type / target_section values
  const offerSchema = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'offers'`)
    .get() as { sql?: string } | undefined;
  if (offerSchema?.sql && (!offerSchema.sql.includes('deal_of_the_day') || !offerSchema.sql.includes('kids_fashion'))) {
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec(`
        BEGIN;
        CREATE TABLE offers_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL,
          subtitle TEXT NOT NULL DEFAULT '',
          offer_category TEXT NOT NULL DEFAULT 'General',
          offer_type TEXT NOT NULL CHECK (offer_type IN (
            'under_299', 'under_599', 'under_999',
            'percentage_discount', 'flat_discount',
            'best_deals', 'trending_now', 'new_arrivals',
            'traditional_wear', 'deal_of_the_day', 'grand_sale',
            'festival', 'first_order', 'custom_banner'
          )),
          discount_type TEXT NOT NULL CHECK (discount_type IN ('none', 'percent', 'flat')) DEFAULT 'none',
          discount_value REAL NOT NULL DEFAULT 0,
          min_order_value REAL NOT NULL DEFAULT 0,
          max_discount REAL NOT NULL DEFAULT 0,
          start_date TEXT NOT NULL DEFAULT (datetime('now')),
          end_date TEXT NOT NULL DEFAULT (datetime('now', '+30 days')),
          banner_image TEXT NOT NULL DEFAULT '',
          display_priority INTEGER NOT NULL DEFAULT 10,
          target_section TEXT NOT NULL CHECK (target_section IN (
            'deal_of_the_day', 'under_299', 'under_599', 'under_999',
            'trending_now', 'grand_sale', 'festival', 'first_order',
            'mens_fashion', 'womens_fashion', 'kids_fashion',
            'traditional_wear', 'custom_stitching',
            'new_arrivals', 'best_deals', 'banner_only'
          )),
          is_active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO offers_migrated (
          id, title, subtitle, offer_category, offer_type, discount_type, discount_value,
          min_order_value, max_discount, start_date, end_date, banner_image, display_priority,
          target_section, is_active, created_at, updated_at
        )
        SELECT
          id, title, subtitle, offer_category, offer_type, discount_type, discount_value,
          min_order_value, max_discount, start_date, end_date, banner_image, display_priority,
          target_section, is_active, created_at, updated_at
        FROM offers;
        DROP TABLE offers;
        ALTER TABLE offers_migrated RENAME TO offers;
        COMMIT;
      `);
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // 3. Ensure orders table has coupon_code, coupon_discount, and delivered_at columns
  const orderCols = db.prepare(`PRAGMA table_info(orders)`).all() as Array<{ name: string }>;
  const colNames = new Set(orderCols.map((c) => c.name));
  if (!colNames.has('coupon_code')) {
    db.exec(`ALTER TABLE orders ADD COLUMN coupon_code TEXT NOT NULL DEFAULT '';`);
  }
  if (!colNames.has('coupon_discount')) {
    db.exec(`ALTER TABLE orders ADD COLUMN coupon_discount REAL NOT NULL DEFAULT 0;`);
  }
  if (!colNames.has('delivered_at')) {
    db.exec(`ALTER TABLE orders ADD COLUMN delivered_at TEXT;`);
  }
  if (!colNames.has('idempotency_key')) {
    db.exec(`ALTER TABLE orders ADD COLUMN idempotency_key TEXT NOT NULL DEFAULT '';`);
  }
  if (!colNames.has('stock_reserved')) {
    db.exec(`ALTER TABLE orders ADD COLUMN stock_reserved INTEGER NOT NULL DEFAULT 0;`);
  }
  if (!colNames.has('stock_restored')) {
    db.exec(`ALTER TABLE orders ADD COLUMN stock_restored INTEGER NOT NULL DEFAULT 0;`);
  }
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency_key
      ON orders(idempotency_key)
      WHERE idempotency_key != '';
  `);
  // Safe backfill for any previously delivered orders missing delivered_at
  db.exec(`
    UPDATE orders
    SET delivered_at = COALESCE(delivered_at, updated_at, created_at)
    WHERE order_status = 'Delivered' AND (delivered_at IS NULL OR delivered_at = '');
  `);
  // Safe backfill: existing ready-to-ship orders placed before migration already deducted stock
  db.exec(`
    UPDATE orders
    SET stock_reserved = 1
    WHERE stock_reserved = 0
      AND product_type_summary IN ('ready_to_ship', 'mixed');
  `);

  // 3b. Automatic Inventory Movement Logs & Hard Non-Negative Stock Guards
  db.exec(`
    CREATE TABLE IF NOT EXISTS inventory_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      variant_id INTEGER NOT NULL,
      size_code TEXT NOT NULL,
      order_id INTEGER,
      order_number TEXT NOT NULL DEFAULT '',
      event_type TEXT NOT NULL CHECK (event_type IN (
        'initial',
        'order_reserved',
        'order_cancelled_restore',
        'order_reinstated_reserve',
        'restock_added',
        'exchange_deducted',
        'admin_set'
      )),
      delta_qty INTEGER NOT NULL,
      previous_qty INTEGER NOT NULL,
      new_qty INTEGER NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      actor_email TEXT NOT NULL DEFAULT 'system',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_inventory_logs_created ON inventory_logs(created_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_inventory_logs_variant ON inventory_logs(variant_id, size_code);
    CREATE INDEX IF NOT EXISTS idx_inventory_logs_order ON inventory_logs(order_id);

    CREATE TRIGGER IF NOT EXISTS prevent_negative_inventory_insert
    BEFORE INSERT ON inventory
    FOR EACH ROW
    WHEN NEW.stock_qty < 0
    BEGIN
      SELECT RAISE(ABORT, 'Inventory stock cannot be negative');
    END;

    CREATE TRIGGER IF NOT EXISTS prevent_negative_inventory_update
    BEFORE UPDATE OF stock_qty ON inventory
    FOR EACH ROW
    WHEN NEW.stock_qty < 0
    BEGIN
      SELECT RAISE(ABORT, 'Inventory stock cannot be negative');
    END;
  `);

  // 4. Migrate homepage_banners if missing 'account_carousel' / 'hero_slider' placement or description/button_text columns
  const bannerSchema = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'homepage_banners'`)
    .get() as { sql?: string } | undefined;
  const bannerCols = db.prepare(`PRAGMA table_info(homepage_banners)`).all() as Array<{ name: string }>;
  const bannerColNames = new Set(bannerCols.map((c) => c.name));
  if (
    bannerSchema?.sql &&
    (!bannerSchema.sql.includes('account_carousel') ||
      !bannerSchema.sql.includes('hero_slider') ||
      !bannerColNames.has('description') ||
      !bannerColNames.has('button_text'))
  ) {
    const descExpr = bannerColNames.has('description') ? 'description' : "''";
    const btnExpr = bannerColNames.has('button_text') ? 'button_text' : "''";
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec(`
        BEGIN;
        CREATE TABLE homepage_banners_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL,
          subtitle TEXT NOT NULL DEFAULT '',
          description TEXT NOT NULL DEFAULT '',
          button_text TEXT NOT NULL DEFAULT '',
          offer_text TEXT NOT NULL DEFAULT '',
          discount_type TEXT NOT NULL CHECK (discount_type IN ('none', 'percent', 'flat')) DEFAULT 'none',
          discount_value REAL NOT NULL DEFAULT 0,
          banner_image TEXT NOT NULL DEFAULT '',
          destination_type TEXT NOT NULL CHECK (destination_type IN ('category', 'product', 'offer', 'section', 'url')) DEFAULT 'section',
          destination_value TEXT NOT NULL DEFAULT '',
          placement TEXT NOT NULL CHECK (placement IN ('hero_slider', 'top_promo', 'grand_sale', 'mid_strip', 'deal_banner', 'account_carousel')) DEFAULT 'grand_sale',
          display_order INTEGER NOT NULL DEFAULT 1,
          start_date TEXT NOT NULL DEFAULT (datetime('now')),
          end_date TEXT NOT NULL DEFAULT (datetime('now', '+30 days')),
          is_active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO homepage_banners_migrated (
          id, title, subtitle, description, button_text, offer_text, discount_type, discount_value,
          banner_image, destination_type, destination_value, placement,
          display_order, start_date, end_date, is_active, created_at, updated_at
        )
        SELECT
          id, title, subtitle, ${descExpr}, ${btnExpr}, offer_text, discount_type, discount_value,
          banner_image, destination_type, destination_value, placement,
          display_order, start_date, end_date, is_active, created_at, updated_at
        FROM homepage_banners;
        DROP TABLE homepage_banners;
        ALTER TABLE homepage_banners_migrated RENAME TO homepage_banners;
        COMMIT;
      `);
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // 5. Ensure customers table has preferences columns
  const custCols = db.prepare(`PRAGMA table_info(customers)`).all() as Array<{ name: string }>;
  const custColNames = new Set(custCols.map((c) => c.name));
  if (!custColNames.has('preferred_language')) {
    db.exec(`ALTER TABLE customers ADD COLUMN preferred_language TEXT NOT NULL DEFAULT 'en';`);
  }
  if (!custColNames.has('preferred_payment_method')) {
    db.exec(`ALTER TABLE customers ADD COLUMN preferred_payment_method TEXT NOT NULL DEFAULT 'cod';`);
  }
  if (!custColNames.has('notify_order_updates')) {
    db.exec(`ALTER TABLE customers ADD COLUMN notify_order_updates INTEGER NOT NULL DEFAULT 1;`);
  }
  if (!custColNames.has('notify_promotions')) {
    db.exec(`ALTER TABLE customers ADD COLUMN notify_promotions INTEGER NOT NULL DEFAULT 1;`);
  }

  // 6. Add product_code & supplier columns to products + costing/GST columns to product_pricing
  const prodCols = db.prepare(`PRAGMA table_info(products)`).all() as Array<{ name: string }>;
  const prodColNames = new Set(prodCols.map((c) => c.name));
  if (!prodColNames.has('product_code')) {
    db.exec(`ALTER TABLE products ADD COLUMN product_code TEXT NOT NULL DEFAULT '';`);
  }
  if (!prodColNames.has('supplier_id')) {
    db.exec(`ALTER TABLE products ADD COLUMN supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL;`);
  }
  if (!prodColNames.has('supplier_name')) {
    db.exec(`ALTER TABLE products ADD COLUMN supplier_name TEXT NOT NULL DEFAULT '';`);
  }
  if (!prodColNames.has('supplier_contact')) {
    db.exec(`ALTER TABLE products ADD COLUMN supplier_contact TEXT NOT NULL DEFAULT '';`);
  }

  const allProdCodes = db
    .prepare(`SELECT id, product_code, created_at FROM products ORDER BY id ASC`)
    .all() as Array<{ id: number; product_code: string | null; created_at: string }>;
  if (allProdCodes.length > 0) {
    const usedCodes = new Set<string>();
    const updCode = db.prepare(`UPDATE products SET product_code = ? WHERE id = ?`);
    for (const row of allProdCodes) {
      const existing = String(row.product_code || '').trim();
      if (existing && !usedCodes.has(existing)) {
        usedCodes.add(existing);
        continue;
      }
      const yr = String(row.created_at || '').slice(0, 4) || String(new Date().getFullYear());
      let candidate = `ZKP-${yr}-${String(row.id).padStart(4, '0')}`;
      let suffix = 1;
      while (usedCodes.has(candidate)) {
        candidate = `ZKP-${yr}-${String(row.id).padStart(4, '0')}-${suffix++}`;
      }
      usedCodes.add(candidate);
      updCode.run(candidate, row.id);
    }
  }
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_products_product_code ON products(product_code);`);

  const pricingCols = db.prepare(`PRAGMA table_info(product_pricing)`).all() as Array<{ name: string }>;
  const pricingColNames = new Set(pricingCols.map((c) => c.name));
  if (!pricingColNames.has('packaging_expense')) {
    db.exec(`ALTER TABLE product_pricing ADD COLUMN packaging_expense REAL NOT NULL DEFAULT 0;`);
  }
  if (!pricingColNames.has('delivery_expense')) {
    db.exec(`ALTER TABLE product_pricing ADD COLUMN delivery_expense REAL NOT NULL DEFAULT 0;`);
  }
  if (!pricingColNames.has('other_expenses')) {
    db.exec(`ALTER TABLE product_pricing ADD COLUMN other_expenses REAL NOT NULL DEFAULT 0;`);
  }
  if (!pricingColNames.has('company_commission')) {
    db.exec(`ALTER TABLE product_pricing ADD COLUMN company_commission REAL NOT NULL DEFAULT 0;`);
  }
  if (!pricingColNames.has('gst_rate')) {
    db.exec(`ALTER TABLE product_pricing ADD COLUMN gst_rate REAL NOT NULL DEFAULT 0;`);
  }
  if (!pricingColNames.has('gst_mode')) {
    db.exec(`ALTER TABLE product_pricing ADD COLUMN gst_mode TEXT CHECK (gst_mode IN ('exclusive', 'inclusive')) NOT NULL DEFAULT 'exclusive';`);
  }
  if (!pricingColNames.has('gst_amount')) {
    db.exec(`ALTER TABLE product_pricing ADD COLUMN gst_amount REAL NOT NULL DEFAULT 0;`);
  }

  // Backfill parcels for existing orders that do not yet have a parcel record
  const ordersWithoutParcel = db
    .prepare(
      `SELECT o.* FROM orders o LEFT JOIN parcels p ON p.order_id = o.id WHERE p.id IS NULL ORDER BY o.id ASC`
    )
    .all() as Array<Record<string, unknown>>;
  if (ordersWithoutParcel.length > 0) {
    const insertParcel = db.prepare(
      `INSERT INTO parcels (
        parcel_code, order_id, customer_name, customer_phone, delivery_address_json,
        items_summary, product_names, total_quantity, order_amount, parcel_status,
        delivered_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertParcelHistory = db.prepare(
      `INSERT INTO parcel_history (parcel_id, status, note, actor_email, created_at) VALUES (?, ?, ?, 'system', ?)`
    );
    for (const o of ordersWithoutParcel) {
      const orderId = Number(o.id);
      const oItems = db
        .prepare(`SELECT product_name, quantity FROM order_items WHERE order_id = ?`)
        .all(orderId) as Array<{ product_name: string; quantity: number }>;
      const productNames = oItems.map((i) => i.product_name).join(', ') || 'ZENZE Garment';
      const totalQty = oItems.reduce((sum, i) => sum + Math.max(1, Number(i.quantity || 1)), 0) || 1;
      const itemsSummary = oItems.map((i) => `${i.product_name} × ${i.quantity}`).join(' | ') || 'Garment order';
      const rawStatus = String(o.order_status || 'Order Confirmed');
      const mappedStatus =
        rawStatus === 'Delivered'
          ? 'Delivered'
          : rawStatus === 'Dispatched' || rawStatus === 'Shipped'
            ? 'Dispatched'
            : rawStatus === 'Out for Delivery'
              ? 'Out for Delivery'
              : rawStatus === 'Packed'
                ? 'Packed'
                : rawStatus === 'Preparing' || rawStatus === 'Stitching'
                  ? 'Preparing'
                  : 'Order Confirmed';
      const pCode = `ZKPCL-${String(orderId).padStart(5, '0')}`;
      const pRes = insertParcel.run(
        pCode,
        orderId,
        String(o.customer_name || ''),
        String(o.customer_phone || ''),
        String(o.delivery_address_json || '{}'),
        itemsSummary,
        productNames,
        totalQty,
        Number(o.total_amount || 0),
        mappedStatus,
        mappedStatus === 'Delivered' ? (o.delivered_at ? String(o.delivered_at) : String(o.updated_at || o.created_at)) : null,
        String(o.created_at),
        String(o.updated_at || o.created_at)
      );
      insertParcelHistory.run(
        Number(pRes.lastInsertRowid),
        mappedStatus,
        'Parcel record initialized from existing order.',
        String(o.created_at)
      );
    }
  }

  // 7. Return & Refund Pricing columns on product_pricing
  const pricingCols2 = db.prepare(`PRAGMA table_info(product_pricing)`).all() as Array<{ name: string }>;
  const pricingColNames2 = new Set(pricingCols2.map((c) => c.name));
  if (!pricingColNames2.has('return_pickup_charge')) {
    db.exec(`ALTER TABLE product_pricing ADD COLUMN return_pickup_charge REAL NOT NULL DEFAULT 0;`);
  }
  if (!pricingColNames2.has('refund_amount_override')) {
    db.exec(`ALTER TABLE product_pricing ADD COLUMN refund_amount_override REAL;`);
  }
  if (!pricingColNames2.has('return_deduction_disclosed')) {
    db.exec(`ALTER TABLE product_pricing ADD COLUMN return_deduction_disclosed INTEGER NOT NULL DEFAULT 0;`);
  }
  if (!pricingColNames2.has('return_deduction_policy')) {
    db.exec(`ALTER TABLE product_pricing ADD COLUMN return_deduction_policy TEXT NOT NULL DEFAULT '';`);
  }

  // 8. Return pickup incentive on staff & separate tracking columns on salary_records
  const staffCols = db.prepare(`PRAGMA table_info(staff)`).all() as Array<{ name: string }>;
  const staffColNames = new Set(staffCols.map((c) => c.name));
  if (!staffColNames.has('return_pickup_incentive')) {
    db.exec(`ALTER TABLE staff ADD COLUMN return_pickup_incentive REAL NOT NULL DEFAULT 50;`);
  }

  const salaryCols = db.prepare(`PRAGMA table_info(salary_records)`).all() as Array<{ name: string }>;
  const salaryColNames = new Set(salaryCols.map((c) => c.name));
  if (!salaryColNames.has('return_pickups_count')) {
    db.exec(`ALTER TABLE salary_records ADD COLUMN return_pickups_count INTEGER NOT NULL DEFAULT 0;`);
  }
  if (!salaryColNames.has('return_pickup_earnings')) {
    db.exec(`ALTER TABLE salary_records ADD COLUMN return_pickup_earnings REAL NOT NULL DEFAULT 0;`);
  }

  // 8b. Migrate payments table CHECK constraint to include 'cod' (Cash on Delivery)
  const paySchema = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'payments'`)
    .get() as { sql?: string } | undefined;
  if (paySchema?.sql && !paySchema.sql.includes("'cod'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec(`
        BEGIN;
        CREATE TABLE payments_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id),
          gateway TEXT NOT NULL CHECK (gateway IN ('razorpay', 'demo_verified')),
          gateway_order_id TEXT NOT NULL,
          gateway_payment_id TEXT NOT NULL DEFAULT '',
          gateway_signature TEXT NOT NULL DEFAULT '',
          method TEXT NOT NULL CHECK (method IN ('upi', 'card', 'netbanking', 'wallet', 'cod')) DEFAULT 'upi',
          payment_stage TEXT NOT NULL CHECK (payment_stage IN ('full', 'advance', 'remaining_balance')) DEFAULT 'full',
          amount REAL NOT NULL,
          currency TEXT NOT NULL DEFAULT 'INR',
          status TEXT NOT NULL CHECK (status IN ('created', 'verified', 'failed')) DEFAULT 'created',
          verified_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO payments_migrated (
          id, order_id, user_id, gateway, gateway_order_id, gateway_payment_id,
          gateway_signature, method, payment_stage, amount, currency, status, verified_at, created_at
        )
        SELECT
          id, order_id, user_id, gateway, gateway_order_id, gateway_payment_id,
          gateway_signature, method, payment_stage, amount, currency, status, verified_at, created_at
        FROM payments;
        DROP TABLE payments;
        ALTER TABLE payments_migrated RENAME TO payments;
        COMMIT;
      `);
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // ignore
      }
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // 9. Migrate return_requests if lacking 12-status CHECK or new deadline/driver columns
  const rrSchema = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'return_requests'`)
    .get() as { sql?: string } | undefined;
  const rrCols = db.prepare(`PRAGMA table_info(return_requests)`).all() as Array<{ name: string }>;
  const rrColNames = new Set(rrCols.map((c) => c.name));
  if (
    rrSchema?.sql &&
    (!rrSchema.sql.includes("'Return Requested'") ||
      !rrSchema.sql.includes("'Dress Collected'") ||
      !rrColNames.has('pickup_deadline_at') ||
      !rrColNames.has('refund_deadline_at') ||
      !rrColNames.has('assigned_staff_id'))
  ) {
    const colOrDefault = (name: string, def: string) => (rrColNames.has(name) ? name : def);
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec(`
        BEGIN;
        CREATE TABLE return_requests_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          return_number TEXT NOT NULL UNIQUE,
          order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          request_type TEXT NOT NULL CHECK (request_type IN ('return', 'exchange')),
          reason_code TEXT NOT NULL,
          reason_label TEXT NOT NULL,
          customer_explanation TEXT NOT NULL,
          is_statutory_exception INTEGER NOT NULL DEFAULT 0,
          is_custom_stitching INTEGER NOT NULL DEFAULT 0,
          delivered_at_snapshot TEXT NOT NULL,
          return_deadline_at TEXT NOT NULL,
          status TEXT NOT NULL CHECK (status IN (
            'Return Requested', 'Admin Review', 'Return Approved', 'Pickup Assigned',
            'Pickup Scheduled', 'Driver On The Way', 'Dress Collected',
            'Received at Inspection Location', 'Quality Inspection', 'Refund Processing',
            'Refund Completed', 'Return Rejected',
            'Request Submitted', 'Under Review', 'Approved', 'Rejected',
            'Product Picked Up', 'Product Received', 'Quality Check',
            'Exchange Processing', 'Exchange Shipped', 'Exchange Delivered'
          )) DEFAULT 'Return Requested',
          customer_comment TEXT NOT NULL DEFAULT '',
          admin_notes TEXT NOT NULL DEFAULT '',
          rejection_reason TEXT NOT NULL DEFAULT '',
          inspection_status TEXT NOT NULL CHECK (inspection_status IN ('pending', 'passed', 'failed')) DEFAULT 'pending',
          inspection_notes TEXT NOT NULL DEFAULT '',
          refund_approved INTEGER NOT NULL DEFAULT 0,
          pickup_deadline_at TEXT,
          pickup_confirmed_at TEXT,
          refund_deadline_at TEXT,
          assigned_staff_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
          assigned_staff_code TEXT NOT NULL DEFAULT '',
          assigned_staff_name TEXT NOT NULL DEFAULT '',
          refund_rejection_reason TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO return_requests_migrated (
          id, return_number, order_id, user_id, request_type, reason_code, reason_label,
          customer_explanation, is_statutory_exception, is_custom_stitching,
          delivered_at_snapshot, return_deadline_at, status, customer_comment, admin_notes,
          rejection_reason, inspection_status, inspection_notes, refund_approved,
          pickup_deadline_at, pickup_confirmed_at, refund_deadline_at,
          assigned_staff_id, assigned_staff_code, assigned_staff_name, refund_rejection_reason,
          created_at, updated_at
        )
        SELECT
          id, return_number, order_id, user_id, request_type, reason_code, reason_label,
          customer_explanation, is_statutory_exception, is_custom_stitching,
          delivered_at_snapshot, return_deadline_at, status, customer_comment, admin_notes,
          rejection_reason, inspection_status, inspection_notes, refund_approved,
          ${colOrDefault('pickup_deadline_at', 'NULL')},
          ${colOrDefault('pickup_confirmed_at', 'NULL')},
          ${colOrDefault('refund_deadline_at', 'NULL')},
          ${colOrDefault('assigned_staff_id', 'NULL')},
          ${colOrDefault('assigned_staff_code', "''")},
          ${colOrDefault('assigned_staff_name', "''")},
          ${colOrDefault('refund_rejection_reason', "''")},
          created_at, updated_at
        FROM return_requests;
        DROP TABLE return_requests;
        ALTER TABLE return_requests_migrated RENAME TO return_requests;
        CREATE INDEX IF NOT EXISTS idx_return_requests_order ON return_requests(order_id);
        CREATE INDEX IF NOT EXISTS idx_return_requests_user ON return_requests(user_id);
        COMMIT;
      `);
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // 10. Migrate return_status_history if missing 'driver' actor_role
  const rshSchema = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'return_status_history'`)
    .get() as { sql?: string } | undefined;
  if (rshSchema?.sql && !rshSchema.sql.includes("'driver'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec(`
        BEGIN;
        CREATE TABLE return_status_history_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          return_request_id INTEGER NOT NULL REFERENCES return_requests(id) ON DELETE CASCADE,
          status TEXT NOT NULL,
          note TEXT NOT NULL DEFAULT '',
          internal_only INTEGER NOT NULL DEFAULT 0,
          actor_role TEXT NOT NULL CHECK (actor_role IN ('customer', 'admin', 'driver', 'system')) DEFAULT 'system',
          actor_email TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO return_status_history_migrated (id, return_request_id, status, note, internal_only, actor_role, actor_email, created_at)
        SELECT id, return_request_id, status, note, internal_only, actor_role, actor_email, created_at FROM return_status_history;
        DROP TABLE return_status_history;
        ALTER TABLE return_status_history_migrated RENAME TO return_status_history;
        COMMIT;
      `);
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // 11. Migrate refund_records if missing 'original_payment_method'
  const refRecSchema = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'refund_records'`)
    .get() as { sql?: string } | undefined;
  if (refRecSchema?.sql && !refRecSchema.sql.includes("'original_payment_method'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec(`
        BEGIN;
        CREATE TABLE refund_records_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          return_request_id INTEGER NOT NULL UNIQUE REFERENCES return_requests(id) ON DELETE CASCADE,
          order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          payment_id INTEGER REFERENCES payments(id),
          refund_id INTEGER REFERENCES refunds(id),
          amount REAL NOT NULL,
          refund_mode TEXT NOT NULL CHECK (refund_mode IN ('original_payment_method', 'manual_confirmation', 'razorpay_manual', 'bank_transfer', 'upi_refund')) DEFAULT 'original_payment_method',
          status TEXT NOT NULL CHECK (status IN ('pending', 'processing', 'completed', 'rejected')) DEFAULT 'pending',
          transaction_reference TEXT NOT NULL DEFAULT '',
          initiated_at TEXT,
          completed_at TEXT,
          processed_by_admin TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO refund_records_migrated (
          id, return_request_id, order_id, payment_id, refund_id, amount, refund_mode, status,
          transaction_reference, initiated_at, completed_at, processed_by_admin, notes, created_at, updated_at
        )
        SELECT
          id, return_request_id, order_id, payment_id, refund_id, amount, refund_mode, status,
          transaction_reference, initiated_at, completed_at, processed_by_admin, notes, created_at, updated_at
        FROM refund_records;
        DROP TABLE refund_records;
        ALTER TABLE refund_records_migrated RENAME TO refund_records;
        COMMIT;
      `);
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // 12. Migrate return_pickups if missing driver confirmation columns or expanded pickup_status
  const rpSchema = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'return_pickups'`)
    .get() as { sql?: string } | undefined;
  const rpCols = db.prepare(`PRAGMA table_info(return_pickups)`).all() as Array<{ name: string }>;
  const rpColNames = new Set(rpCols.map((c) => c.name));
  if (
    rpSchema?.sql &&
    (!rpSchema.sql.includes("'collected'") || !rpColNames.has('confirmation_photo_url') || !rpColNames.has('assigned_staff_id'))
  ) {
    const colOrDefault = (name: string, def: string) => (rpColNames.has(name) ? name : def);
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec(`
        BEGIN;
        CREATE TABLE return_pickups_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          return_request_id INTEGER NOT NULL UNIQUE REFERENCES return_requests(id) ON DELETE CASCADE,
          pickup_date TEXT NOT NULL DEFAULT '',
          pickup_slot TEXT NOT NULL DEFAULT '',
          courier_partner TEXT NOT NULL DEFAULT '',
          tracking_number TEXT NOT NULL DEFAULT '',
          pickup_status TEXT NOT NULL CHECK (pickup_status IN (
            'not_scheduled', 'assigned', 'accepted', 'scheduled', 'on_the_way',
            'collected', 'picked_up', 'in_transit', 'received', 'failed'
          )) DEFAULT 'not_scheduled',
          assigned_staff_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
          assigned_staff_code TEXT NOT NULL DEFAULT '',
          assigned_staff_name TEXT NOT NULL DEFAULT '',
          assigned_at TEXT,
          accepted_at TEXT,
          driver_on_the_way_at TEXT,
          scheduled_at TEXT,
          picked_up_at TEXT,
          received_at TEXT,
          pickup_confirmed_at TEXT,
          pickup_confirmed_by TEXT NOT NULL DEFAULT '',
          confirmation_photo_url TEXT NOT NULL DEFAULT '',
          collected_date TEXT NOT NULL DEFAULT '',
          collected_time TEXT NOT NULL DEFAULT '',
          pickup_incentive_amount REAL NOT NULL DEFAULT 0,
          notes TEXT NOT NULL DEFAULT '',
          updated_by TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO return_pickups_migrated (
          id, return_request_id, pickup_date, pickup_slot, courier_partner, tracking_number, pickup_status,
          assigned_staff_id, assigned_staff_code, assigned_staff_name, assigned_at, accepted_at, driver_on_the_way_at,
          scheduled_at, picked_up_at, received_at, pickup_confirmed_at, pickup_confirmed_by,
          confirmation_photo_url, collected_date, collected_time, pickup_incentive_amount,
          notes, updated_by, created_at, updated_at
        )
        SELECT
          id, return_request_id, pickup_date, pickup_slot, courier_partner, tracking_number, pickup_status,
          ${colOrDefault('assigned_staff_id', 'NULL')},
          ${colOrDefault('assigned_staff_code', "''")},
          ${colOrDefault('assigned_staff_name', "''")},
          ${colOrDefault('assigned_at', 'NULL')},
          ${colOrDefault('accepted_at', 'NULL')},
          ${colOrDefault('driver_on_the_way_at', 'NULL')},
          scheduled_at, picked_up_at, received_at,
          ${colOrDefault('pickup_confirmed_at', 'NULL')},
          ${colOrDefault('pickup_confirmed_by', "''")},
          ${colOrDefault('confirmation_photo_url', "''")},
          ${colOrDefault('collected_date', "''")},
          ${colOrDefault('collected_time', "''")},
          ${colOrDefault('pickup_incentive_amount', '0')},
          notes, updated_by, created_at, updated_at
        FROM return_pickups;
        DROP TABLE return_pickups;
        ALTER TABLE return_pickups_migrated RENAME TO return_pickups;
        COMMIT;
      `);
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }
  // 13. Migrate users table to allow 'staff' and 'driver' roles + is_active / last_login_at
  const userSchema = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'`)
    .get() as { sql?: string } | undefined;
  const userCols = db.prepare(`PRAGMA table_info(users)`).all() as Array<{ name: string }>;
  const userColNames = new Set(userCols.map((c) => c.name));
  if (
    userSchema?.sql &&
    (!userSchema.sql.includes("'staff'") || !userSchema.sql.includes("'driver'") || !userColNames.has('is_active'))
  ) {
    const activeExpr = userColNames.has('is_active') ? 'is_active' : '1';
    const lastLoginExpr = userColNames.has('last_login_at') ? 'last_login_at' : 'NULL';
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec(`
        BEGIN;
        CREATE TABLE users_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          email TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          phone TEXT NOT NULL DEFAULT '',
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('customer', 'admin', 'staff', 'driver')) DEFAULT 'customer',
          is_active INTEGER NOT NULL DEFAULT 1,
          last_login_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO users_migrated (id, email, name, phone, password_hash, role, is_active, last_login_at, created_at, updated_at)
        SELECT id, email, name, phone, password_hash, role, ${activeExpr}, ${lastLoginExpr}, created_at, updated_at FROM users;
        DROP TABLE users;
        ALTER TABLE users_migrated RENAME TO users;
        COMMIT;
      `);
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // 14. Migrate staff table to support 5 configurable staff job_roles + email / custom_permissions_json / last_login_at
  const staffSchema = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'staff'`)
    .get() as { sql?: string } | undefined;
  const staffCols2 = db.prepare(`PRAGMA table_info(staff)`).all() as Array<{ name: string }>;
  const staffColNames2 = new Set(staffCols2.map((c) => c.name));
  if (
    staffSchema?.sql &&
    (!staffSchema.sql.includes("'product_manager'") ||
      !staffColNames2.has('email') ||
      !staffColNames2.has('custom_permissions_json'))
  ) {
    const colOrDef = (n: string, d: string) => (staffColNames2.has(n) ? n : d);
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec(`
        BEGIN;
        CREATE TABLE staff_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          staff_code TEXT NOT NULL UNIQUE,
          full_name TEXT NOT NULL,
          email TEXT NOT NULL DEFAULT '',
          phone TEXT NOT NULL DEFAULT '',
          address TEXT NOT NULL DEFAULT '',
          joining_date TEXT NOT NULL DEFAULT (date('now')),
          job_role TEXT NOT NULL CHECK (job_role IN (
            'product_manager', 'stitching_manager', 'payment_manager', 'parcel_manager', 'customer_support_manager',
            'delivery_person', 'tailor', 'packer', 'manager', 'support', 'other'
          )) DEFAULT 'delivery_person',
          payment_type TEXT NOT NULL CHECK (payment_type IN ('per_parcel', 'fixed_monthly')) DEFAULT 'per_parcel',
          per_parcel_amount REAL NOT NULL DEFAULT 0,
          monthly_salary REAL NOT NULL DEFAULT 0,
          return_pickup_incentive REAL NOT NULL DEFAULT 0,
          is_active INTEGER NOT NULL DEFAULT 1,
          user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          custom_permissions_json TEXT NOT NULL DEFAULT 'null',
          last_login_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO staff_migrated (
          id, staff_code, full_name, email, phone, address, joining_date, job_role,
          payment_type, per_parcel_amount, monthly_salary, return_pickup_incentive, is_active,
          user_id, custom_permissions_json, last_login_at, created_at, updated_at
        )
        SELECT
          id, staff_code, full_name, ${colOrDef('email', "''")}, phone, address, joining_date, job_role,
          payment_type, per_parcel_amount, monthly_salary, ${colOrDef('return_pickup_incentive', '0')}, is_active,
          user_id, ${colOrDef('custom_permissions_json', "'null'")}, ${colOrDef('last_login_at', 'NULL')}, created_at, updated_at
        FROM staff;
        DROP TABLE staff;
        ALTER TABLE staff_migrated RENAME TO staff;
        COMMIT;
      `);
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // 15. Product approval workflow columns
  const prodCols2 = db.prepare(`PRAGMA table_info(products)`).all() as Array<{ name: string }>;
  const prodColNames2 = new Set(prodCols2.map((c) => c.name));
  if (!prodColNames2.has('approval_status')) {
    db.exec(`ALTER TABLE products ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'approved';`);
  }
  if (!prodColNames2.has('submitted_by_staff_id')) {
    db.exec(`ALTER TABLE products ADD COLUMN submitted_by_staff_id INTEGER REFERENCES staff(id) ON DELETE SET NULL;`);
  }
  if (!prodColNames2.has('submitted_at')) {
    db.exec(`ALTER TABLE products ADD COLUMN submitted_at TEXT;`);
  }
  if (!prodColNames2.has('approval_notes')) {
    db.exec(`ALTER TABLE products ADD COLUMN approval_notes TEXT NOT NULL DEFAULT '';`);
  }
  if (!prodColNames2.has('approved_by')) {
    db.exec(`ALTER TABLE products ADD COLUMN approved_by TEXT NOT NULL DEFAULT '';`);
  }
  if (!prodColNames2.has('approved_at')) {
    db.exec(`ALTER TABLE products ADD COLUMN approved_at TEXT;`);
  }

  // 16. Return escalation columns for Customer Support Manager -> Main Admin + condition & workflow timestamps + status CHECK expansion
  const rrSchemaPolicy = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'return_requests'`)
    .get() as { sql?: string } | undefined;
  const rrCols2 = db.prepare(`PRAGMA table_info(return_requests)`).all() as Array<{ name: string }>;
  const rrColNames2 = new Set(rrCols2.map((c) => c.name));
  if (
    rrSchemaPolicy?.sql &&
    (!rrSchemaPolicy.sql.includes("'Return In Transit'") ||
      !rrSchemaPolicy.sql.includes("'Verified'") ||
      !rrSchemaPolicy.sql.includes("'Refunded'") ||
      !rrSchemaPolicy.sql.includes("'Received'"))
  ) {
    const colOrDefault2 = (name: string, def: string) => (rrColNames2.has(name) ? name : def);
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec(`
        BEGIN;
        CREATE TABLE return_requests_policy_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          return_number TEXT NOT NULL UNIQUE,
          order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          request_type TEXT NOT NULL CHECK (request_type IN ('return', 'exchange')),
          reason_code TEXT NOT NULL,
          reason_label TEXT NOT NULL,
          customer_explanation TEXT NOT NULL,
          is_statutory_exception INTEGER NOT NULL DEFAULT 0,
          is_custom_stitching INTEGER NOT NULL DEFAULT 0,
          delivered_at_snapshot TEXT NOT NULL,
          return_deadline_at TEXT NOT NULL,
          status TEXT NOT NULL CHECK (status IN (
            'Return Requested', 'Admin Review', 'Return Approved', 'Pickup Assigned',
            'Pickup Scheduled', 'Driver On The Way', 'Return In Transit', 'Dress Collected',
            'Received', 'Received at Inspection Location', 'Verified', 'Quality Inspection',
            'Refund Processing', 'Refunded', 'Refund Completed', 'Return Rejected',
            'Request Submitted', 'Under Review', 'Approved', 'Rejected',
            'Product Picked Up', 'Product Received', 'Quality Check',
            'Exchange Processing', 'Exchange Shipped', 'Exchange Delivered'
          )) DEFAULT 'Return Requested',
          customer_comment TEXT NOT NULL DEFAULT '',
          admin_notes TEXT NOT NULL DEFAULT '',
          rejection_reason TEXT NOT NULL DEFAULT '',
          inspection_status TEXT NOT NULL CHECK (inspection_status IN ('pending', 'passed', 'failed')) DEFAULT 'pending',
          inspection_notes TEXT NOT NULL DEFAULT '',
          item_condition TEXT NOT NULL DEFAULT '',
          condition_notes TEXT NOT NULL DEFAULT '',
          condition_recorded_at TEXT,
          created_by_role TEXT NOT NULL DEFAULT 'customer',
          created_by_email TEXT NOT NULL DEFAULT '',
          approved_at TEXT,
          in_transit_at TEXT,
          received_at TEXT,
          verified_at TEXT,
          refunded_at TEXT,
          rejected_at TEXT,
          refund_approved INTEGER NOT NULL DEFAULT 0,
          pickup_deadline_at TEXT,
          pickup_confirmed_at TEXT,
          refund_deadline_at TEXT,
          assigned_staff_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
          assigned_staff_code TEXT NOT NULL DEFAULT '',
          assigned_staff_name TEXT NOT NULL DEFAULT '',
          refund_rejection_reason TEXT NOT NULL DEFAULT '',
          escalated_to_admin INTEGER NOT NULL DEFAULT 0,
          escalation_note TEXT NOT NULL DEFAULT '',
          escalated_by TEXT NOT NULL DEFAULT '',
          escalated_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO return_requests_policy_migrated (
          id, return_number, order_id, user_id, request_type, reason_code, reason_label,
          customer_explanation, is_statutory_exception, is_custom_stitching,
          delivered_at_snapshot, return_deadline_at, status, customer_comment, admin_notes,
          rejection_reason, inspection_status, inspection_notes,
          item_condition, condition_notes, condition_recorded_at,
          created_by_role, created_by_email,
          approved_at, in_transit_at, received_at, verified_at, refunded_at, rejected_at,
          refund_approved, pickup_deadline_at, pickup_confirmed_at, refund_deadline_at,
          assigned_staff_id, assigned_staff_code, assigned_staff_name, refund_rejection_reason,
          escalated_to_admin, escalation_note, escalated_by, escalated_at,
          created_at, updated_at
        )
        SELECT
          id, return_number, order_id, user_id, request_type, reason_code, reason_label,
          customer_explanation, is_statutory_exception, is_custom_stitching,
          delivered_at_snapshot, return_deadline_at, status, customer_comment, admin_notes,
          rejection_reason, inspection_status, inspection_notes,
          ${colOrDefault2('item_condition', "''")},
          ${colOrDefault2('condition_notes', "''")},
          ${colOrDefault2('condition_recorded_at', 'NULL')},
          ${colOrDefault2('created_by_role', "'customer'")},
          ${colOrDefault2('created_by_email', "''")},
          ${colOrDefault2('approved_at', 'NULL')},
          ${colOrDefault2('in_transit_at', 'NULL')},
          ${colOrDefault2('received_at', 'NULL')},
          ${colOrDefault2('verified_at', 'NULL')},
          ${colOrDefault2('refunded_at', 'NULL')},
          ${colOrDefault2('rejected_at', 'NULL')},
          refund_approved,
          ${colOrDefault2('pickup_deadline_at', 'NULL')},
          ${colOrDefault2('pickup_confirmed_at', 'NULL')},
          ${colOrDefault2('refund_deadline_at', 'NULL')},
          ${colOrDefault2('assigned_staff_id', 'NULL')},
          ${colOrDefault2('assigned_staff_code', "''")},
          ${colOrDefault2('assigned_staff_name', "''")},
          ${colOrDefault2('refund_rejection_reason', "''")},
          ${colOrDefault2('escalated_to_admin', '0')},
          ${colOrDefault2('escalation_note', "''")},
          ${colOrDefault2('escalated_by', "''")},
          ${colOrDefault2('escalated_at', 'NULL')},
          created_at, updated_at
        FROM return_requests;
        DROP TABLE return_requests;
        ALTER TABLE return_requests_policy_migrated RENAME TO return_requests;
        CREATE INDEX IF NOT EXISTS idx_return_requests_order ON return_requests(order_id);
        CREATE INDEX IF NOT EXISTS idx_return_requests_user ON return_requests(user_id);
        COMMIT;
      `);
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }
  const rrCols3 = db.prepare(`PRAGMA table_info(return_requests)`).all() as Array<{ name: string }>;
  const rrColNames3 = new Set(rrCols3.map((c) => c.name));
  const missingRrCols: Array<[string, string]> = [
    ['escalated_to_admin', 'INTEGER NOT NULL DEFAULT 0'],
    ['escalation_note', "TEXT NOT NULL DEFAULT ''"],
    ['escalated_by', "TEXT NOT NULL DEFAULT ''"],
    ['escalated_at', 'TEXT'],
    ['item_condition', "TEXT NOT NULL DEFAULT ''"],
    ['condition_notes', "TEXT NOT NULL DEFAULT ''"],
    ['condition_recorded_at', 'TEXT'],
    ['created_by_role', "TEXT NOT NULL DEFAULT 'customer'"],
    ['created_by_email', "TEXT NOT NULL DEFAULT ''"],
    ['approved_at', 'TEXT'],
    ['in_transit_at', 'TEXT'],
    ['received_at', 'TEXT'],
    ['verified_at', 'TEXT'],
    ['refunded_at', 'TEXT'],
    ['rejected_at', 'TEXT'],
    ['has_original_packaging', 'INTEGER NOT NULL DEFAULT 0'],
    ['allow_re_request', 'INTEGER NOT NULL DEFAULT 0'],
  ];
  for (const [colName, colDef] of missingRrCols) {
    if (!rrColNames3.has(colName)) {
      db.exec(`ALTER TABLE return_requests ADD COLUMN ${colName} ${colDef};`);
    }
  }

  // 17. Customer preferred fashion department column
  const userCols2 = db.prepare(`PRAGMA table_info(users)`).all() as Array<{ name: string }>;
  const userColNames2 = new Set(userCols2.map((c) => c.name));
  if (!userColNames2.has('preferred_fashion_section')) {
    db.exec(`ALTER TABLE users ADD COLUMN preferred_fashion_section TEXT NOT NULL DEFAULT '';`);
  }

  // 18. Product best seller, style tags & estimated stitching days
  const prodCols3 = db.prepare(`PRAGMA table_info(products)`).all() as Array<{ name: string }>;
  const prodColNames3 = new Set(prodCols3.map((c) => c.name));
  if (!prodColNames3.has('is_best_seller')) {
    db.exec(`ALTER TABLE products ADD COLUMN is_best_seller INTEGER NOT NULL DEFAULT 0;`);
  }
  if (!prodColNames3.has('style_tags_json')) {
    db.exec(`ALTER TABLE products ADD COLUMN style_tags_json TEXT NOT NULL DEFAULT '[]';`);
  }
  if (!prodColNames3.has('estimated_stitching_days')) {
    db.exec(`ALTER TABLE products ADD COLUMN estimated_stitching_days INTEGER NOT NULL DEFAULT 7;`);
  }

  // 19. Expand homepage_banners placement CHECK constraint to include mens/womens hero & promo placements
  const bannerSchema3 = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'homepage_banners'`)
    .get() as { sql?: string } | undefined;
  if (bannerSchema3?.sql && !bannerSchema3.sql.includes("'mens_hero'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec(`
        BEGIN;
        CREATE TABLE homepage_banners_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL,
          subtitle TEXT NOT NULL DEFAULT '',
          description TEXT NOT NULL DEFAULT '',
          button_text TEXT NOT NULL DEFAULT '',
          offer_text TEXT NOT NULL DEFAULT '',
          discount_type TEXT NOT NULL CHECK (discount_type IN ('none', 'percent', 'flat')) DEFAULT 'none',
          discount_value REAL NOT NULL DEFAULT 0,
          banner_image TEXT NOT NULL DEFAULT '',
          destination_type TEXT NOT NULL CHECK (destination_type IN ('category', 'product', 'offer', 'section', 'url')) DEFAULT 'section',
          destination_value TEXT NOT NULL DEFAULT '',
          placement TEXT NOT NULL CHECK (placement IN (
            'hero_slider', 'top_promo', 'grand_sale', 'mid_strip', 'deal_banner', 'account_carousel',
            'mens_hero', 'womens_hero', 'mens_promo', 'womens_promo'
          )) DEFAULT 'grand_sale',
          display_order INTEGER NOT NULL DEFAULT 1,
          start_date TEXT NOT NULL DEFAULT (datetime('now')),
          end_date TEXT NOT NULL DEFAULT (datetime('now', '+30 days')),
          is_active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO homepage_banners_migrated (
          id, title, subtitle, description, button_text, offer_text, discount_type, discount_value,
          banner_image, destination_type, destination_value, placement, display_order, start_date, end_date,
          is_active, created_at, updated_at
        )
        SELECT
          id, title, subtitle, description, button_text, offer_text, discount_type, discount_value,
          banner_image, destination_type, destination_value, placement, display_order, start_date, end_date,
          is_active, created_at, updated_at
        FROM homepage_banners;
        DROP TABLE homepage_banners;
        ALTER TABLE homepage_banners_migrated RENAME TO homepage_banners;
        COMMIT;
      `);
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // 20. Safe idempotent rebrand migration: ZENKART -> ZENZE for existing database copy
  const rebrandDone = db
    .prepare(`SELECT key FROM admin_settings WHERE key = 'brand_rebrand_zenze_done'`)
    .get();
  if (!rebrandDone) {
    const replaceBrand = (val: unknown): string =>
      String(val ?? '')
        .replace(/zenkart\.fashion/gi, 'zenze.fashion')
        .replace(/ZENKART/g, 'ZENZE')
        .replace(/Zenkart/g, 'Zenze')
        .replace(/zenkart/g, 'zenze');

    const wsRow = db
      .prepare(`SELECT value_json FROM admin_settings WHERE key = 'website_settings'`)
      .get() as { value_json: string } | undefined;
    if (wsRow) {
      try {
        const parsed = JSON.parse(wsRow.value_json) as Record<string, unknown>;
        for (const field of ['brandName', 'tagline', 'announcementText', 'heroTitle', 'heroSubtitle', 'supportEmail', 'remainingBalancePolicy']) {
          if (typeof parsed[field] === 'string') {
            parsed[field] = replaceBrand(parsed[field]);
          }
        }
        db.prepare(`UPDATE admin_settings SET value_json = ?, updated_at = datetime('now') WHERE key = 'website_settings'`).run(
          JSON.stringify(parsed)
        );
      } catch {
        /* ignore malformed settings JSON */
      }
    }

    const fashionRow = db
      .prepare(`SELECT value_json FROM admin_settings WHERE key = 'fashion_experience_config'`)
      .get() as { value_json: string } | undefined;
    if (fashionRow) {
      try {
        const parsed = JSON.parse(fashionRow.value_json) as Record<string, unknown>;
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string' && !k.toLowerCase().includes('image')) {
            parsed[k] = replaceBrand(v);
          }
        }
        db.prepare(`UPDATE admin_settings SET value_json = ?, updated_at = datetime('now') WHERE key = 'fashion_experience_config'`).run(
          JSON.stringify(parsed)
        );
      } catch {
        /* ignore */
      }
    }

    db.prepare(
      `UPDATE homepage_banners
       SET title = REPLACE(REPLACE(title, 'ZENKART', 'ZENZE'), 'Zenkart', 'Zenze'),
           subtitle = REPLACE(REPLACE(subtitle, 'ZENKART', 'ZENZE'), 'Zenkart', 'Zenze'),
           description = REPLACE(REPLACE(description, 'ZENKART', 'ZENZE'), 'Zenkart', 'Zenze'),
           offer_text = REPLACE(REPLACE(offer_text, 'ZENKART', 'ZENZE'), 'Zenkart', 'Zenze'),
           updated_at = datetime('now')
       WHERE title LIKE '%ZENKART%' OR subtitle LIKE '%ZENKART%' OR description LIKE '%ZENKART%' OR offer_text LIKE '%ZENKART%'`
    ).run();

    db.prepare(
      `UPDATE fashion_sections
       SET title = REPLACE(title, 'ZENKART', 'ZENZE'),
           subtitle = REPLACE(subtitle, 'ZENKART', 'ZENZE'),
           updated_at = datetime('now')
       WHERE title LIKE '%ZENKART%' OR subtitle LIKE '%ZENKART%'`
    ).run();

    db.prepare(
      `UPDATE offers
       SET title = REPLACE(title, 'ZENKART', 'ZENZE'),
           subtitle = REPLACE(subtitle, 'ZENKART', 'ZENZE'),
           updated_at = datetime('now')
       WHERE title LIKE '%ZENKART%' OR subtitle LIKE '%ZENKART%'`
    ).run();

    db.prepare(
      `UPDATE products
       SET collection_name = REPLACE(collection_name, 'ZENKART', 'ZENZE'),
           updated_at = datetime('now')
       WHERE collection_name LIKE '%ZENKART%'`
    ).run();

    db.prepare(
      `UPDATE notifications
       SET message_body = REPLACE(message_body, 'ZENKART', 'ZENZE')
       WHERE message_body LIKE '%ZENKART%'`
    ).run();

    db.prepare(`INSERT OR REPLACE INTO admin_settings (key, value_json) VALUES ('brand_rebrand_zenze_done', ?)`).run(
      JSON.stringify({ migratedAt: new Date().toISOString() })
    );
  }

  // 20b. Safe idempotent brand tagline migration -> "STYLE WITHOUT LIMITS."
  const taglineMigratedDone = db
    .prepare(`SELECT key FROM admin_settings WHERE key = 'brand_tagline_style_without_limits_done'`)
    .get();
  if (!taglineMigratedDone) {
    const newTagline = 'STYLE WITHOUT LIMITS.';
    for (const settingKey of ['website_settings', 'brand_identity'] as const) {
      const row = db
        .prepare(`SELECT value_json FROM admin_settings WHERE key = ?`)
        .get(settingKey) as { value_json: string } | undefined;
      if (row) {
        try {
          const parsed = JSON.parse(row.value_json) as Record<string, unknown>;
          parsed.tagline = newTagline;
          db.prepare(`UPDATE admin_settings SET value_json = ?, updated_at = datetime('now') WHERE key = ?`).run(
            JSON.stringify(parsed),
            settingKey
          );
        } catch {
          /* ignore malformed settings JSON */
        }
      }
    }
    db.prepare(`INSERT OR REPLACE INTO admin_settings (key, value_json) VALUES ('brand_tagline_style_without_limits_done', ?)`).run(
      JSON.stringify({ tagline: newTagline, migratedAt: new Date().toISOString() })
    );
  }

  // 21. AI Admin Assistant, Studio Views, Smart Tasks & Games, Task Pricing Mode
  const prodCols4 = db.prepare(`PRAGMA table_info(products)`).all() as Array<{ name: string }>;
  const prodColNames4 = new Set(prodCols4.map((c) => c.name));
  if (!prodColNames4.has('dress_type')) {
    db.exec(`ALTER TABLE products ADD COLUMN dress_type TEXT NOT NULL DEFAULT '';`);
  }
  if (!prodColNames4.has('seo_title')) {
    db.exec(`ALTER TABLE products ADD COLUMN seo_title TEXT NOT NULL DEFAULT '';`);
  }
  if (!prodColNames4.has('search_keywords')) {
    db.exec(`ALTER TABLE products ADD COLUMN search_keywords TEXT NOT NULL DEFAULT '';`);
  }
  if (!prodColNames4.has('product_tags_json')) {
    db.exec(`ALTER TABLE products ADD COLUMN product_tags_json TEXT NOT NULL DEFAULT '[]';`);
  }
  if (!prodColNames4.has('product_highlights_json')) {
    db.exec(`ALTER TABLE products ADD COLUMN product_highlights_json TEXT NOT NULL DEFAULT '[]';`);
  }
  if (!prodColNames4.has('product_caption')) {
    db.exec(`ALTER TABLE products ADD COLUMN product_caption TEXT NOT NULL DEFAULT '';`);
  }
  if (!prodColNames4.has('generated_views_json')) {
    db.exec(`ALTER TABLE products ADD COLUMN generated_views_json TEXT NOT NULL DEFAULT '[]';`);
  }
  if (!prodColNames4.has('task_completion_price')) {
    db.exec(`ALTER TABLE products ADD COLUMN task_completion_price REAL;`);
  }

  const orderCols2 = db.prepare(`PRAGMA table_info(orders)`).all() as Array<{ name: string }>;
  const orderColNames2 = new Set(orderCols2.map((c) => c.name));
  if (!orderColNames2.has('order_pricing_type')) {
    db.exec(`ALTER TABLE orders ADD COLUMN order_pricing_type TEXT NOT NULL DEFAULT 'normal';`);
  }
  if (!orderColNames2.has('task_session_key')) {
    db.exec(`ALTER TABLE orders ADD COLUMN task_session_key TEXT NOT NULL DEFAULT '';`);
  }

  const orderItemCols2 = db.prepare(`PRAGMA table_info(order_items)`).all() as Array<{ name: string }>;
  const orderItemColNames2 = new Set(orderItemCols2.map((c) => c.name));
  if (!orderItemColNames2.has('pricing_mode')) {
    db.exec(`ALTER TABLE order_items ADD COLUMN pricing_mode TEXT NOT NULL DEFAULT 'normal';`);
  }
  if (!orderItemColNames2.has('normal_unit_price')) {
    db.exec(`ALTER TABLE order_items ADD COLUMN normal_unit_price REAL;`);
  }
  if (!orderItemColNames2.has('special_unit_price')) {
    db.exec(`ALTER TABLE order_items ADD COLUMN special_unit_price REAL;`);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_admin_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_email TEXT NOT NULL DEFAULT '',
      draft_json TEXT NOT NULL DEFAULT '{}',
      pending_action_json TEXT NOT NULL DEFAULT 'null',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_admin_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL REFERENCES ai_admin_sessions(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
      content TEXT NOT NULL DEFAULT '',
      image_urls_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tasks_and_games (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('task', 'game')) DEFAULT 'game',
      task_type TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      instructions TEXT NOT NULL DEFAULT '',
      verification_mode TEXT NOT NULL CHECK (verification_mode IN ('deterministic', 'ai_vision', 'admin_review')) DEFAULT 'deterministic',
      config_json TEXT NOT NULL DEFAULT '{}',
      is_active INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS product_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      task_id INTEGER NOT NULL REFERENCES tasks_and_games(id) ON DELETE CASCADE,
      is_required INTEGER NOT NULL DEFAULT 1,
      display_order INTEGER NOT NULL DEFAULT 0,
      UNIQUE(product_id, task_id)
    );

    CREATE TABLE IF NOT EXISTS customer_task_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_key TEXT NOT NULL,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      assigned_task_ids_json TEXT NOT NULL DEFAULT '[]',
      unlocked_special_price INTEGER NOT NULL DEFAULT 0,
      unlocked_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(session_key, product_id)
    );

    CREATE TABLE IF NOT EXISTS customer_task_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_key TEXT NOT NULL,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      task_id INTEGER NOT NULL REFERENCES tasks_and_games(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      status TEXT NOT NULL CHECK (status IN (
        'Not Started', 'In Progress', 'Submitted', 'AI Verification', 'Admin Review', 'Approved', 'Rejected'
      )) DEFAULT 'Not Started',
      submitted_answer TEXT NOT NULL DEFAULT '',
      proof_image_url TEXT NOT NULL DEFAULT '',
      ai_verdict_json TEXT NOT NULL DEFAULT '{}',
      ai_confidence REAL,
      ai_verification_notes TEXT NOT NULL DEFAULT '',
      admin_review_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(session_key, product_id, task_id)
    );

    CREATE TABLE IF NOT EXISTS session_challenge_instances (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      instance_id TEXT NOT NULL UNIQUE,
      session_key TEXT NOT NULL,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      task_id INTEGER NOT NULL REFERENCES tasks_and_games(id) ON DELETE CASCADE,
      core_type TEXT NOT NULL,
      difficulty TEXT NOT NULL DEFAULT 'medium',
      public_config_json TEXT NOT NULL DEFAULT '{}',
      solution_json TEXT NOT NULL DEFAULT '{}',
      runtime_state_json TEXT NOT NULL DEFAULT '{}',
      attempts_used INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      time_limit_sec INTEGER NOT NULL DEFAULT 180,
      min_completion_sec INTEGER NOT NULL DEFAULT 15,
      completion_duration_sec INTEGER,
      started_at TEXT,
      completed_at TEXT,
      ai_generated INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(session_key, product_id, task_id)
    );

    CREATE INDEX IF NOT EXISTS idx_ai_messages_session ON ai_admin_messages(session_id);
    CREATE INDEX IF NOT EXISTS idx_product_tasks_prod ON product_tasks(product_id);
    CREATE INDEX IF NOT EXISTS idx_cust_task_sess_lookup ON customer_task_sessions(session_key, product_id);
    CREATE INDEX IF NOT EXISTS idx_cust_task_sub_status ON customer_task_submissions(status, product_id);
    CREATE INDEX IF NOT EXISTS idx_sci_session_lookup ON session_challenge_instances(session_key, product_id, task_id);
  `);

  const sciCols = db.prepare(`PRAGMA table_info(session_challenge_instances)`).all() as Array<{ name: string }>;
  const sciColNames = new Set(sciCols.map((c) => c.name));
  if (!sciColNames.has('min_completion_sec')) {
    db.exec(`ALTER TABLE session_challenge_instances ADD COLUMN min_completion_sec INTEGER NOT NULL DEFAULT 15;`);
  }
  if (!sciColNames.has('completion_duration_sec')) {
    db.exec(`ALTER TABLE session_challenge_instances ADD COLUMN completion_duration_sec INTEGER;`);
  }

  // 22. Stitch My Dress Marketplace: Tailor Designs columns, 7-stage Request Statuses & Nullable order_items product_id
  const tdCols = db.prepare(`PRAGMA table_info(tailor_designs)`).all() as Array<{ name: string }>;
  const tdColNames = new Set(tdCols.map((c) => c.name));
  if (!tdColNames.has('fabric_type')) {
    db.exec(`ALTER TABLE tailor_designs ADD COLUMN fabric_type TEXT NOT NULL DEFAULT '';`);
  }
  if (!tdColNames.has('fabric_availability')) {
    db.exec(`ALTER TABLE tailor_designs ADD COLUMN fabric_availability TEXT NOT NULL DEFAULT 'In Stock';`);
  }
  if (!tdColNames.has('stitching_details')) {
    db.exec(`ALTER TABLE tailor_designs ADD COLUMN stitching_details TEXT NOT NULL DEFAULT '';`);
  }
  if (!tdColNames.has('category_name')) {
    db.exec(`ALTER TABLE tailor_designs ADD COLUMN category_name TEXT NOT NULL DEFAULT '';`);
  }
  if (!tdColNames.has('fabric_price')) {
    db.exec(`ALTER TABLE tailor_designs ADD COLUMN fabric_price REAL NOT NULL DEFAULT 0;`);
    db.exec(`UPDATE tailor_designs SET fabric_price = COALESCE(starting_price, 0);`);
  }
  if (!tdColNames.has('total_price')) {
    db.exec(`ALTER TABLE tailor_designs ADD COLUMN total_price REAL NOT NULL DEFAULT 0;`);
    db.exec(`UPDATE tailor_designs SET total_price = COALESCE(fabric_price, starting_price, 0) + COALESCE(stitching_charges, 0);`);
  }
  if (!tdColNames.has('other_details')) {
    db.exec(`ALTER TABLE tailor_designs ADD COLUMN other_details TEXT NOT NULL DEFAULT '';`);
  }

  const tdbSchema = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'tailor_design_bookings'`)
    .get() as { sql?: string } | undefined;
  const tdbCols = db.prepare(`PRAGMA table_info(tailor_design_bookings)`).all() as Array<{ name: string }>;
  const tdbColNames = new Set(tdbCols.map((c) => c.name));
  if (
    tdbSchema?.sql &&
    (!tdbSchema.sql.includes("'Order Confirmed'") ||
      !tdbSchema.sql.includes("'Confirmed'") ||
      !tdbSchema.sql.includes("'Rejected'") ||
      !tdbColNames.has('converted_order_id') ||
      !tdbColNames.has('customer_age') ||
      !tdbColNames.has('selected_size') ||
      !tdbColNames.has('design_image_snapshot') ||
      !tdbColNames.has('client_request_key'))
  ) {
    const colOrDef = (name: string, def: string) => (tdbColNames.has(name) ? name : def);
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec(`
        BEGIN;
        CREATE TABLE tailor_design_bookings_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          booking_number TEXT NOT NULL UNIQUE,
          tailor_design_id INTEGER NOT NULL REFERENCES tailor_designs(id) ON DELETE CASCADE,
          tailor_staff_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
          tailor_name_snapshot TEXT NOT NULL DEFAULT '',
          design_title_snapshot TEXT NOT NULL DEFAULT '',
          design_image_snapshot TEXT NOT NULL DEFAULT '',
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          customer_name TEXT NOT NULL,
          customer_age INTEGER,
          customer_email TEXT NOT NULL DEFAULT '',
          customer_phone TEXT NOT NULL DEFAULT '',
          selected_size TEXT NOT NULL DEFAULT '',
          color_preference TEXT NOT NULL DEFAULT '',
          fabric_preference TEXT NOT NULL DEFAULT '',
          measurements_json TEXT NOT NULL DEFAULT '{}',
          special_instructions TEXT NOT NULL DEFAULT '',
          delivery_address_json TEXT NOT NULL DEFAULT '{}',
          required_date TEXT NOT NULL DEFAULT '',
          fabric_price_snapshot REAL NOT NULL DEFAULT 0,
          stitching_price_snapshot REAL NOT NULL DEFAULT 0,
          quoted_price_snapshot REAL NOT NULL DEFAULT 0,
          total_price REAL NOT NULL DEFAULT 0,
          agreed_price REAL,
          tasks_enabled_snapshot INTEGER NOT NULL DEFAULT 0,
          pricing_mode TEXT NOT NULL DEFAULT 'normal',
          special_price_snapshot REAL,
          task_session_key TEXT NOT NULL DEFAULT '',
          estimated_delivery_days INTEGER NOT NULL DEFAULT 10,
          status TEXT NOT NULL CHECK (status IN (
            'New Request',
            'Contact Pending',
            'Contacted',
            'Discussion in Progress',
            'Confirmed',
            'Rejected',
            'Order Confirmed',
            'Order Rejected',
            'Cancelled'
          )) DEFAULT 'New Request',
          admin_notes TEXT NOT NULL DEFAULT '',
          internal_notes TEXT NOT NULL DEFAULT '',
          client_request_key TEXT NOT NULL DEFAULT '',
          confirmed_at TEXT,
          converted_order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
          converted_order_number TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO tailor_design_bookings_migrated (
          id, booking_number, tailor_design_id, tailor_staff_id, tailor_name_snapshot, design_title_snapshot,
          design_image_snapshot, user_id, customer_name, customer_age, customer_email, customer_phone,
          selected_size, color_preference, fabric_preference,
          measurements_json, special_instructions, delivery_address_json, required_date,
          fabric_price_snapshot, stitching_price_snapshot, quoted_price_snapshot, total_price, agreed_price,
          tasks_enabled_snapshot, pricing_mode, special_price_snapshot, task_session_key,
          estimated_delivery_days, status, admin_notes, internal_notes, client_request_key, confirmed_at,
          converted_order_id, converted_order_number, created_at, updated_at
        )
        SELECT
          id,
          booking_number,
          tailor_design_id,
          ${colOrDef('tailor_staff_id', 'NULL')},
          ${colOrDef('tailor_name_snapshot', "''")},
          ${colOrDef('design_title_snapshot', "''")},
          ${colOrDef('design_image_snapshot', "''")},
          user_id,
          customer_name,
          ${colOrDef('customer_age', 'NULL')},
          customer_email,
          customer_phone,
          ${colOrDef('selected_size', "''")},
          color_preference,
          ${colOrDef('fabric_preference', "''")},
          measurements_json,
          special_instructions,
          ${colOrDef('delivery_address_json', "'{}'")},
          ${colOrDef('required_date', "''")},
          ${colOrDef('fabric_price_snapshot', '0')},
          ${colOrDef('stitching_price_snapshot', '0')},
          ${colOrDef('quoted_price_snapshot', 'COALESCE(total_price, 0)')},
          total_price,
          ${colOrDef('agreed_price', 'NULL')},
          ${colOrDef('tasks_enabled_snapshot', '0')},
          ${colOrDef('pricing_mode', "'normal'")},
          ${colOrDef('special_price_snapshot', 'NULL')},
          ${colOrDef('task_session_key', "''")},
          estimated_delivery_days,
          CASE status
            WHEN 'Requested' THEN 'New Request'
            WHEN 'In Stitching' THEN 'Order Confirmed'
            WHEN 'Completed' THEN 'Order Confirmed'
            WHEN 'Deal Confirmed' THEN 'Confirmed'
            WHEN 'Deal Rejected' THEN 'Rejected'
            WHEN 'New Request' THEN 'New Request'
            WHEN 'Contact Pending' THEN 'Contact Pending'
            WHEN 'Contacted' THEN 'Contacted'
            WHEN 'Discussion in Progress' THEN 'Discussion in Progress'
            WHEN 'Confirmed' THEN 'Confirmed'
            WHEN 'Rejected' THEN 'Rejected'
            WHEN 'Order Confirmed' THEN 'Order Confirmed'
            WHEN 'Order Rejected' THEN 'Order Rejected'
            WHEN 'Cancelled' THEN 'Cancelled'
            ELSE 'New Request'
          END,
          admin_notes,
          ${colOrDef('internal_notes', 'admin_notes')},
          ${colOrDef('client_request_key', "''")},
          ${colOrDef('confirmed_at', 'NULL')},
          ${colOrDef('converted_order_id', 'NULL')},
          ${colOrDef('converted_order_number', "''")},
          created_at,
          updated_at
        FROM tailor_design_bookings;
        DROP TABLE tailor_design_bookings;
        ALTER TABLE tailor_design_bookings_migrated RENAME TO tailor_design_bookings;
        CREATE INDEX IF NOT EXISTS idx_tailor_bookings_user ON tailor_design_bookings(user_id, created_at);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_tailor_bookings_client_req ON tailor_design_bookings(user_id, client_request_key) WHERE client_request_key != '';
        COMMIT;
      `);
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }
  db.exec(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_tailor_bookings_client_req ON tailor_design_bookings(user_id, client_request_key) WHERE client_request_key != '';`
  );

  const orderItemsInfo = db.prepare(`PRAGMA table_info(order_items)`).all() as Array<{
    name: string;
    notnull: number;
  }>;
  const prodIdCol = orderItemsInfo.find((c) => c.name === 'product_id');
  const orderItemColSet = new Set(orderItemsInfo.map((c) => c.name));
  if ((prodIdCol && prodIdCol.notnull === 1) || !orderItemColSet.has('tailor_design_id')) {
    const colOrDef = (name: string, def: string) => (orderItemColSet.has(name) ? name : def);
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec(`
        BEGIN;
        CREATE TABLE order_items_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          product_id INTEGER REFERENCES products(id),
          variant_id INTEGER REFERENCES product_variants(id),
          tailor_design_id INTEGER REFERENCES tailor_designs(id) ON DELETE SET NULL,
          tailor_request_id INTEGER REFERENCES tailor_design_bookings(id) ON DELETE SET NULL,
          tailor_name TEXT NOT NULL DEFAULT '',
          product_name TEXT NOT NULL,
          product_type TEXT NOT NULL CHECK (product_type IN ('ready_to_ship', 'custom_stitching')),
          color_name TEXT NOT NULL,
          color_hex TEXT NOT NULL DEFAULT '',
          color_image_url TEXT NOT NULL,
          size_code TEXT NOT NULL,
          fabric_selected TEXT NOT NULL DEFAULT '',
          quantity INTEGER NOT NULL DEFAULT 1,
          unit_price REAL NOT NULL,
          advance_percentage INTEGER NOT NULL DEFAULT 100,
          advance_amount REAL NOT NULL,
          remaining_amount REAL NOT NULL DEFAULT 0,
          price_snapshot_json TEXT NOT NULL,
          customization_notes TEXT NOT NULL DEFAULT '',
          pricing_mode TEXT NOT NULL DEFAULT 'normal',
          normal_unit_price REAL,
          special_unit_price REAL
        );
        INSERT INTO order_items_migrated (
          id, order_id, product_id, variant_id, tailor_design_id, tailor_request_id, tailor_name,
          product_name, product_type, color_name, color_hex, color_image_url, size_code, fabric_selected,
          quantity, unit_price, advance_percentage, advance_amount, remaining_amount,
          price_snapshot_json, customization_notes, pricing_mode, normal_unit_price, special_unit_price
        )
        SELECT
          id, order_id, product_id, variant_id,
          ${colOrDef('tailor_design_id', 'NULL')},
          ${colOrDef('tailor_request_id', 'NULL')},
          ${colOrDef('tailor_name', "''")},
          product_name, product_type, color_name, ${colOrDef('color_hex', "''")}, color_image_url, size_code, fabric_selected,
          quantity, unit_price, advance_percentage, advance_amount, remaining_amount,
          price_snapshot_json, customization_notes,
          ${colOrDef('pricing_mode', "'normal'")},
          ${colOrDef('normal_unit_price', 'NULL')},
          ${colOrDef('special_unit_price', 'NULL')}
        FROM order_items;
        DROP TABLE order_items;
        ALTER TABLE order_items_migrated RENAME TO order_items;
        COMMIT;
      `);
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // 23. Per-Product & Per-Tailor-Design Admin Tasks & Games Toggle + Snapshot Columns
  // Safe default: existing products and tailor designs default to 0 (NO – Disabled) so Tasks & Games are never silently enabled.
  const prodCols23 = db.prepare(`PRAGMA table_info(products)`).all() as Array<{ name: string }>;
  const prodColSet23 = new Set(prodCols23.map((c) => c.name));
  if (!prodColSet23.has('tasks_enabled')) {
    db.exec(`ALTER TABLE products ADD COLUMN tasks_enabled INTEGER NOT NULL DEFAULT 0;`);
  }

  const orderItemsCols23 = db.prepare(`PRAGMA table_info(order_items)`).all() as Array<{ name: string }>;
  const orderItemsColSet23 = new Set(orderItemsCols23.map((c) => c.name));
  if (!orderItemsColSet23.has('tasks_enabled_snapshot')) {
    db.exec(`ALTER TABLE order_items ADD COLUMN tasks_enabled_snapshot INTEGER NOT NULL DEFAULT 0;`);
  }

  const tdCols23 = db.prepare(`PRAGMA table_info(tailor_designs)`).all() as Array<{ name: string }>;
  const tdColSet23 = new Set(tdCols23.map((c) => c.name));
  if (!tdColSet23.has('tasks_enabled')) {
    db.exec(`ALTER TABLE tailor_designs ADD COLUMN tasks_enabled INTEGER NOT NULL DEFAULT 0;`);
  }
  if (!tdColSet23.has('task_completion_price')) {
    db.exec(`ALTER TABLE tailor_designs ADD COLUMN task_completion_price REAL;`);
  }

  const tdbCols23 = db.prepare(`PRAGMA table_info(tailor_design_bookings)`).all() as Array<{ name: string }>;
  const tdbColSet23 = new Set(tdbCols23.map((c) => c.name));
  if (!tdbColSet23.has('tasks_enabled_snapshot')) {
    db.exec(`ALTER TABLE tailor_design_bookings ADD COLUMN tasks_enabled_snapshot INTEGER NOT NULL DEFAULT 0;`);
  }
  if (!tdbColSet23.has('pricing_mode')) {
    db.exec(`ALTER TABLE tailor_design_bookings ADD COLUMN pricing_mode TEXT NOT NULL DEFAULT 'normal';`);
  }
  if (!tdbColSet23.has('special_price_snapshot')) {
    db.exec(`ALTER TABLE tailor_design_bookings ADD COLUMN special_price_snapshot REAL;`);
  }
  if (!tdbColSet23.has('task_session_key')) {
    db.exec(`ALTER TABLE tailor_design_bookings ADD COLUMN task_session_key TEXT NOT NULL DEFAULT '';`);
  }

  // Design-wise Dress Details & Tailor Instructions (all empty defaults — never invent admin details)
  const designDetailCols: Array<[string, string]> = [
    ['available_colors_json', `TEXT NOT NULL DEFAULT '[]'`],
    ['custom_colors_accepted', `INTEGER NOT NULL DEFAULT 0`],
    ['double_stitching_locations', `TEXT NOT NULL DEFAULT ''`],
    ['stitching_type', `TEXT NOT NULL DEFAULT ''`],
    ['special_stitching_instructions', `TEXT NOT NULL DEFAULT ''`],
    ['extra_care_areas', `TEXT NOT NULL DEFAULT ''`],
    ['fabric_quality_description', `TEXT NOT NULL DEFAULT ''`],
    ['dupatta_availability', `TEXT NOT NULL DEFAULT ''`],
    ['lining_availability', `TEXT NOT NULL DEFAULT ''`],
    ['sleeves_details', `TEXT NOT NULL DEFAULT ''`],
    ['neck_design_details', `TEXT NOT NULL DEFAULT ''`],
    ['dress_specific_info', `TEXT NOT NULL DEFAULT ''`],
    ['tailor_notes', `TEXT NOT NULL DEFAULT ''`],
    ['design_limitations', `TEXT NOT NULL DEFAULT ''`],
  ];
  for (const [col, def] of designDetailCols) {
    if (!tdColSet23.has(col)) {
      db.exec(`ALTER TABLE tailor_designs ADD COLUMN ${col} ${def};`);
    }
  }

  const bookingDetailCols: Array<[string, string]> = [
    ['color_reference_images_json', `TEXT NOT NULL DEFAULT '[]'`],
    ['custom_color_requested', `INTEGER NOT NULL DEFAULT 0`],
    ['custom_color_description', `TEXT NOT NULL DEFAULT ''`],
    ['design_tailor_notes_snapshot', `TEXT NOT NULL DEFAULT ''`],
    ['design_stitching_notes_snapshot', `TEXT NOT NULL DEFAULT ''`],
  ];
  for (const [col, def] of bookingDetailCols) {
    if (!tdbColSet23.has(col)) {
      db.exec(`ALTER TABLE tailor_design_bookings ADD COLUMN ${col} ${def};`);
    }
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS tailor_design_task_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_key TEXT NOT NULL,
      tailor_design_id INTEGER NOT NULL REFERENCES tailor_designs(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      assigned_task_ids_json TEXT NOT NULL DEFAULT '[]',
      unlocked_special_price INTEGER NOT NULL DEFAULT 0,
      unlocked_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(session_key, tailor_design_id)
    );

    CREATE TABLE IF NOT EXISTS tailor_design_task_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_key TEXT NOT NULL,
      tailor_design_id INTEGER NOT NULL REFERENCES tailor_designs(id) ON DELETE CASCADE,
      task_id INTEGER NOT NULL REFERENCES tasks_and_games(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      status TEXT NOT NULL CHECK (status IN ('Not Started', 'In Progress', 'Submitted', 'AI Verification', 'Admin Review', 'Approved', 'Rejected')) DEFAULT 'Not Started',
      submitted_answer TEXT NOT NULL DEFAULT '',
      proof_image_url TEXT NOT NULL DEFAULT '',
      ai_verdict_json TEXT NOT NULL DEFAULT '{}',
      ai_confidence REAL,
      ai_verification_notes TEXT NOT NULL DEFAULT '',
      admin_review_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(session_key, tailor_design_id, task_id)
    );

    CREATE TABLE IF NOT EXISTS tailor_design_challenge_instances (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      instance_id TEXT NOT NULL UNIQUE,
      session_key TEXT NOT NULL,
      tailor_design_id INTEGER NOT NULL REFERENCES tailor_designs(id) ON DELETE CASCADE,
      task_id INTEGER NOT NULL REFERENCES tasks_and_games(id) ON DELETE CASCADE,
      core_type TEXT NOT NULL,
      difficulty TEXT NOT NULL DEFAULT 'medium',
      public_config_json TEXT NOT NULL DEFAULT '{}',
      solution_json TEXT NOT NULL DEFAULT '{}',
      runtime_state_json TEXT NOT NULL DEFAULT '{}',
      attempts_used INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      time_limit_sec INTEGER NOT NULL DEFAULT 0,
      min_completion_sec INTEGER NOT NULL DEFAULT 12,
      completion_duration_sec INTEGER,
      started_at TEXT,
      completed_at TEXT,
      ai_generated INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(session_key, tailor_design_id, task_id)
    );

    CREATE INDEX IF NOT EXISTS idx_td_task_sess_lookup ON tailor_design_task_sessions(session_key, tailor_design_id);
    CREATE INDEX IF NOT EXISTS idx_td_task_sub_status ON tailor_design_task_submissions(status, tailor_design_id);
    CREATE INDEX IF NOT EXISTS idx_td_sci_lookup ON tailor_design_challenge_instances(session_key, tailor_design_id, task_id);

    -- 24. Order Status History, Product Reviews & Product Views
    CREATE TABLE IF NOT EXISTS order_status_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      updated_by TEXT NOT NULL DEFAULT 'system',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_order_status_history_order ON order_status_history(order_id, id);

    CREATE TABLE IF NOT EXISTS product_reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      order_item_id INTEGER NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
      rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
      title TEXT NOT NULL DEFAULT '',
      comment TEXT NOT NULL DEFAULT '',
      photo_urls_json TEXT NOT NULL DEFAULT '[]',
      verified_purchase INTEGER NOT NULL DEFAULT 1,
      moderation_status TEXT NOT NULL CHECK (moderation_status IN ('approved', 'pending', 'rejected', 'hidden')) DEFAULT 'approved',
      admin_note TEXT NOT NULL DEFAULT '',
      moderated_by TEXT NOT NULL DEFAULT '',
      moderated_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(order_item_id)
    );
    CREATE INDEX IF NOT EXISTS idx_product_reviews_product ON product_reviews(product_id, moderation_status, created_at);
    CREATE INDEX IF NOT EXISTS idx_product_reviews_user ON product_reviews(user_id);

    CREATE TABLE IF NOT EXISTS product_views (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      visitor_key TEXT NOT NULL DEFAULT '',
      viewed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_product_views_user ON product_views(user_id, viewed_at);
    CREATE INDEX IF NOT EXISTS idx_product_views_visitor ON product_views(visitor_key, viewed_at);
    CREATE INDEX IF NOT EXISTS idx_product_views_product ON product_views(product_id, viewed_at);
  `);

  // Ensure wishlist unique index exists even on older databases
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_wishlist_user_product ON wishlist(user_id, product_id);`);

  // Persistent customer shopping cart & media attachment metadata tables (Supabase-ready schema parity)
  db.exec(`
    CREATE TABLE IF NOT EXISTS cart_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      variant_id INTEGER NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
      size_code TEXT NOT NULL DEFAULT 'M',
      quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
      fabric_selected TEXT NOT NULL DEFAULT '',
      urgent_stitching INTEGER NOT NULL DEFAULT 0,
      premium_packaging INTEGER NOT NULL DEFAULT 0,
      customization_notes TEXT NOT NULL DEFAULT '',
      task_session_key TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, product_id, variant_id, size_code, urgent_stitching, premium_packaging, task_session_key)
    );
    CREATE INDEX IF NOT EXISTS idx_cart_items_user ON cart_items(user_id, updated_at);

    CREATE TABLE IF NOT EXISTS media_attachments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      uploader_role TEXT NOT NULL DEFAULT 'customer',
      category TEXT NOT NULL DEFAULT 'general',
      entity_type TEXT NOT NULL DEFAULT '',
      entity_id TEXT NOT NULL DEFAULT '',
      storage_provider TEXT NOT NULL DEFAULT 'local',
      storage_bucket TEXT NOT NULL DEFAULT 'product-media',
      storage_path TEXT NOT NULL DEFAULT '',
      url TEXT NOT NULL,
      original_name TEXT NOT NULL DEFAULT '',
      mime_type TEXT NOT NULL DEFAULT '',
      media_type TEXT NOT NULL CHECK (media_type IN ('image', 'video', 'document', 'other')) DEFAULT 'image',
      file_size INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_media_attachments_user ON media_attachments(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_media_attachments_category ON media_attachments(category, created_at);
    CREATE INDEX IF NOT EXISTS idx_media_attachments_url ON media_attachments(url);
  `);

  // 25. Product Colour Variant Out-of-Stock flag & Order Item Colour Hex Snapshot
  const pvCols25 = db.prepare(`PRAGMA table_info(product_variants)`).all() as Array<{ name: string }>;
  const pvColSet25 = new Set(pvCols25.map((c) => c.name));
  if (!pvColSet25.has('is_out_of_stock')) {
    db.exec(`ALTER TABLE product_variants ADD COLUMN is_out_of_stock INTEGER NOT NULL DEFAULT 0;`);
  }

  const oiCols25 = db.prepare(`PRAGMA table_info(order_items)`).all() as Array<{ name: string }>;
  const oiColSet25 = new Set(oiCols25.map((c) => c.name));
  if (!oiColSet25.has('color_hex')) {
    db.exec(`ALTER TABLE order_items ADD COLUMN color_hex TEXT NOT NULL DEFAULT '';`);
  }
  if (!oiColSet25.has('dress_cost_unit')) {
    db.exec(`ALTER TABLE order_items ADD COLUMN dress_cost_unit REAL;`);
  }
  if (!oiColSet25.has('delivery_charge_unit')) {
    db.exec(`ALTER TABLE order_items ADD COLUMN delivery_charge_unit REAL;`);
  }
  db.exec(`
    UPDATE order_items
    SET color_hex = COALESCE(
      (SELECT pv.color_hex FROM product_variants pv WHERE pv.id = order_items.variant_id),
      ''
    )
    WHERE color_hex = '' AND variant_id IS NOT NULL;
  `);

  // 26. Simplified 3-field Admin pricing columns (Customer Dress Price, Delivery Charges, Company Profit)
  const pricingCols26 = db.prepare(`PRAGMA table_info(product_pricing)`).all() as Array<{ name: string }>;
  const pricingColSet26 = new Set(pricingCols26.map((c) => c.name));
  if (!pricingColSet26.has('customer_dress_price')) {
    db.exec(`ALTER TABLE product_pricing ADD COLUMN customer_dress_price REAL;`);
  }
  if (!pricingColSet26.has('delivery_charges')) {
    db.exec(`ALTER TABLE product_pricing ADD COLUMN delivery_charges REAL;`);
  }
  if (!pricingColSet26.has('delivery_charge')) {
    db.exec(`ALTER TABLE product_pricing ADD COLUMN delivery_charge REAL;`);
  }
  if (!pricingColSet26.has('company_profit')) {
    db.exec(`ALTER TABLE product_pricing ADD COLUMN company_profit REAL;`);
  }

  // Backfill order_status_history for any existing orders missing history entries
  db.exec(`
    INSERT INTO order_status_history (order_id, status, note, updated_by, created_at)
    SELECT o.id, o.order_status, 'Initial order record', 'system', o.created_at
    FROM orders o
    WHERE NOT EXISTS (SELECT 1 FROM order_status_history h WHERE h.order_id = o.id);
  `);

  // Support Center configuration seeds (Admin controlled, zero hardcoded phone)
  db.prepare(`INSERT OR IGNORE INTO admin_settings (key, value_json) VALUES (?, ?)`).run(
    'support_center_settings',
    JSON.stringify({
      supportEnabled: false,
      supportPhone: '',
      supportHours: 'Monday – Saturday · 10:00 AM to 7:00 PM IST',
      supportNote: 'Speak directly with our ZENZE support team for order help, custom sizing, or returns.',
      updatedAt: new Date().toISOString(),
      updatedBy: 'system',
    })
  );

  // Clean up any legacy seeded demo phone placeholder in website_settings if it was never changed by Admin
  const wsRow = db.prepare(`SELECT value_json FROM admin_settings WHERE key = 'website_settings'`).get() as
    | { value_json: string }
    | undefined;
  if (wsRow) {
    try {
      const ws = JSON.parse(wsRow.value_json) as Record<string, unknown>;
      if (ws.supportPhone === '+91 98201 44500') {
        ws.supportPhone = '';
        db.prepare(`UPDATE admin_settings SET value_json = ? WHERE key = 'website_settings'`).run(JSON.stringify(ws));
      }
    } catch {
      // ignore
    }
  }

  // Upgrade legacy ₹60 default return policy seed to ₹50 voluntary handling deduction (statutory refunds always ₹0)
  const rpRow = db.prepare(`SELECT value_json FROM admin_settings WHERE key = 'zenze_return_policy_config'`).get() as
    | { value_json: string }
    | undefined;
  if (rpRow) {
    try {
      const rp = JSON.parse(rpRow.value_json) as Record<string, unknown>;
      if (
        Number(rp.normalOrderDeductionAmount) === 60 &&
        String(rp.normalOrderPolicyText || '').includes('₹60')
      ) {
        rp.normalOrderDeductionAmount = 50;
        rp.normalOrderPolicyText =
          'A ₹50 handling deduction may apply only to eligible voluntary returns, where legally permitted. No such deduction will apply where a full refund is legally required.';
        rp.exemptStatutoryDefects = true;
        db.prepare(`UPDATE admin_settings SET value_json = ?, updated_at = datetime('now') WHERE key = 'zenze_return_policy_config'`).run(
          JSON.stringify(rp)
        );
      }
    } catch {
      // ignore
    }
  }

  // 27. Customer Phone Normalization & Backend SMS OTP Verification Challenges
  const userCols27 = db.prepare(`PRAGMA table_info(users)`).all() as Array<{ name: string }>;
  const userColSet27 = new Set(userCols27.map((c) => c.name));
  if (!userColSet27.has('phone_normalized')) {
    db.exec(`ALTER TABLE users ADD COLUMN phone_normalized TEXT NOT NULL DEFAULT '';`);
  }
  db.exec(`CREATE INDEX IF NOT EXISTS idx_users_phone_normalized ON users(role, phone_normalized);`);

  const unnormalizedUsers = db
    .prepare(`SELECT id, phone FROM users WHERE phone != '' AND (phone_normalized IS NULL OR phone_normalized = '')`)
    .all() as Array<{ id: number; phone: string }>;
  const updatePhoneNormStmt = db.prepare(`UPDATE users SET phone_normalized = ? WHERE id = ?`);
  for (const u of unnormalizedUsers) {
    const norm = normalizePhoneNumber(u.phone);
    if (norm.valid) {
      updatePhoneNormStmt.run(norm.e164, u.id);
    }
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS customer_otp_challenges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      purpose TEXT NOT NULL CHECK (purpose IN ('register', 'forgot_password')),
      phone_e164 TEXT NOT NULL,
      email TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      provider TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      is_verified INTEGER NOT NULL DEFAULT 0,
      verified_token_hash TEXT NOT NULL DEFAULT '',
      consumed_at TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_customer_otp_lookup
      ON customer_otp_challenges(purpose, phone_e164, email, created_at);
  `);

  // 28. Verified Customer Flag & Email OTP Challenges (5-minute expiry)
  const userCols28 = db.prepare(`PRAGMA table_info(users)`).all() as Array<{ name: string }>;
  const userColSet28 = new Set(userCols28.map((c) => c.name));
  if (!userColSet28.has('email_verified')) {
    db.exec(`ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 1;`);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS customer_email_otp_challenges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      purpose TEXT NOT NULL CHECK (purpose IN ('register', 'forgot_password')),
      email TEXT NOT NULL,
      full_name TEXT NOT NULL DEFAULT '',
      phone_e164 TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL DEFAULT '',
      otp_hash TEXT NOT NULL,
      provider TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      is_verified INTEGER NOT NULL DEFAULT 0,
      verified_token_hash TEXT NOT NULL DEFAULT '',
      consumed_at TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_customer_email_otp_lookup
      ON customer_email_otp_challenges(purpose, email, created_at);
  `);

  // 29. Explicit payment_method column on orders (COD-only default)
  const orderCols29 = db.prepare(`PRAGMA table_info(orders)`).all() as Array<{ name: string }>;
  const orderColSet29 = new Set(orderCols29.map((c) => c.name));
  if (!orderColSet29.has('payment_method')) {
    db.exec(`ALTER TABLE orders ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'COD';`);
  }
  if (!orderColSet29.has('customer_ip_address')) {
    db.exec(`ALTER TABLE orders ADD COLUMN customer_ip_address TEXT NOT NULL DEFAULT '';`);
  }
  if (!orderColSet29.has('pickup_location_coordinates')) {
    db.exec(`ALTER TABLE orders ADD COLUMN pickup_location_coordinates TEXT NOT NULL DEFAULT '';`);
  }
  if (!orderColSet29.has('delivery_ip_address')) {
    db.exec(`ALTER TABLE orders ADD COLUMN delivery_ip_address TEXT NOT NULL DEFAULT '';`);
  }

  // 29b. Admin-configurable Hyderabad serviceable PIN codes (empty by default — no unverified PINs hardcoded)
  db.exec(`
    CREATE TABLE IF NOT EXISTS serviceable_pincodes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pincode TEXT NOT NULL UNIQUE,
      area_name TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT 'Hyderabad',
      state TEXT NOT NULL DEFAULT 'Telangana',
      is_enabled INTEGER NOT NULL DEFAULT 1,
      notes TEXT NOT NULL DEFAULT '',
      updated_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_serviceable_pincodes_enabled
      ON serviceable_pincodes(is_enabled, pincode);
  `);

  // 30. 4-Day Delivery Guarantee columns on products & orders + delivery_delayed email event
  const prodCols30 = db.prepare(`PRAGMA table_info(products)`).all() as Array<{ name: string }>;
  const prodColSet30 = new Set(prodCols30.map((c) => c.name));
  if (!prodColSet30.has('four_day_guarantee_enabled')) {
    db.exec(`ALTER TABLE products ADD COLUMN four_day_guarantee_enabled INTEGER NOT NULL DEFAULT 1;`);
  }

  const orderCols30 = db.prepare(`PRAGMA table_info(orders)`).all() as Array<{ name: string }>;
  const orderColSet30 = new Set(orderCols30.map((c) => c.name));
  if (!orderColSet30.has('order_confirmed_at')) {
    db.exec(`ALTER TABLE orders ADD COLUMN order_confirmed_at TEXT;`);
  }
  if (!orderColSet30.has('four_day_guarantee_eligible')) {
    db.exec(`ALTER TABLE orders ADD COLUMN four_day_guarantee_eligible INTEGER NOT NULL DEFAULT 1;`);
  }
  if (!orderColSet30.has('promised_delivery_deadline')) {
    db.exec(`ALTER TABLE orders ADD COLUMN promised_delivery_deadline TEXT;`);
  }
  if (!orderColSet30.has('original_delivery_charge')) {
    db.exec(`ALTER TABLE orders ADD COLUMN original_delivery_charge REAL NOT NULL DEFAULT 0;`);
  }
  if (!orderColSet30.has('delivery_delay_status')) {
    db.exec(`ALTER TABLE orders ADD COLUMN delivery_delay_status TEXT NOT NULL DEFAULT 'on_time';`);
  }
  if (!orderColSet30.has('is_delivery_delayed')) {
    db.exec(`ALTER TABLE orders ADD COLUMN is_delivery_delayed INTEGER NOT NULL DEFAULT 0;`);
  }
  if (!orderColSet30.has('delivery_delayed_at')) {
    db.exec(`ALTER TABLE orders ADD COLUMN delivery_delayed_at TEXT;`);
  }
  if (!orderColSet30.has('free_delivery_benefit_applied')) {
    db.exec(`ALTER TABLE orders ADD COLUMN free_delivery_benefit_applied INTEGER NOT NULL DEFAULT 0;`);
  }
  if (!orderColSet30.has('delivery_refund_eligible_amount')) {
    db.exec(`ALTER TABLE orders ADD COLUMN delivery_refund_eligible_amount REAL NOT NULL DEFAULT 0;`);
  }
  if (!orderColSet30.has('delivery_refund_status')) {
    db.exec(`ALTER TABLE orders ADD COLUMN delivery_refund_status TEXT NOT NULL DEFAULT 'none';`);
  }
  if (!orderColSet30.has('delay_admin_notified_at')) {
    db.exec(`ALTER TABLE orders ADD COLUMN delay_admin_notified_at TEXT;`);
  }

  // Safe one-time backfill for any existing orders missing confirmation/deadline/original delivery charge
  const ordersToBackfill = db
    .prepare(
      `SELECT id, created_at, order_confirmed_at, promised_delivery_deadline, delivery_charge, original_delivery_charge, free_delivery_benefit_applied
       FROM orders
       WHERE order_confirmed_at IS NULL OR order_confirmed_at = ''
          OR promised_delivery_deadline IS NULL OR promised_delivery_deadline = ''
          OR (original_delivery_charge = 0 AND delivery_charge > 0 AND free_delivery_benefit_applied = 0)`
    )
    .all() as Array<{
    id: number;
    created_at: string;
    order_confirmed_at: string | null;
    promised_delivery_deadline: string | null;
    delivery_charge: number;
    original_delivery_charge: number;
    free_delivery_benefit_applied: number;
  }>;

  if (ordersToBackfill.length > 0) {
    const updateBackfill = db.prepare(
      `UPDATE orders
       SET order_confirmed_at = ?,
           promised_delivery_deadline = ?,
           original_delivery_charge = ?
       WHERE id = ?`
    );
    for (const row of ordersToBackfill) {
      const confirmedRaw = row.order_confirmed_at && row.order_confirmed_at.trim()
        ? row.order_confirmed_at
        : row.created_at;
      const confirmedMs = Date.parse(
        confirmedRaw.includes('T') ? confirmedRaw : `${confirmedRaw.replace(' ', 'T')}Z`
      );
      const confirmedIso = Number.isFinite(confirmedMs)
        ? new Date(confirmedMs).toISOString()
        : new Date().toISOString();
      const deadlineDate = new Date(confirmedIso);
      deadlineDate.setUTCDate(deadlineDate.getUTCDate() + 4);
      const deadlineIso =
        row.promised_delivery_deadline && row.promised_delivery_deadline.trim()
          ? row.promised_delivery_deadline
          : deadlineDate.toISOString();
      const origDelivery =
        Number(row.original_delivery_charge || 0) > 0
          ? Number(row.original_delivery_charge)
          : Number(row.free_delivery_benefit_applied) === 1
            ? 0
            : Number(row.delivery_charge || 0);
      updateBackfill.run(confirmedIso, deadlineIso, origDelivery, row.id);
    }
  }

  // Allow 'delivery_delayed' event_type in email_notifications
  const emailNotifSchema = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'email_notifications'`)
    .get() as { sql?: string } | undefined;
  if (emailNotifSchema?.sql && !emailNotifSchema.sql.includes("'delivery_delayed'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec(`
        BEGIN;
        CREATE TABLE email_notifications_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
          order_number TEXT NOT NULL DEFAULT '',
          event_type TEXT NOT NULL CHECK (event_type IN ('new_order', 'payment_update', 'order_cancellation', 'delivery_delayed')),
          recipient_email TEXT NOT NULL DEFAULT '',
          from_email TEXT NOT NULL DEFAULT '',
          subject TEXT NOT NULL,
          payload_summary_json TEXT NOT NULL DEFAULT '{}',
          delivery_status TEXT NOT NULL CHECK (delivery_status IN ('pending', 'sent', 'failed', 'not_configured', 'blocked')) DEFAULT 'pending',
          provider_message_id TEXT NOT NULL DEFAULT '',
          http_status INTEGER,
          error_detail TEXT NOT NULL DEFAULT '',
          sent_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO email_notifications_migrated (
          id, order_id, order_number, event_type, recipient_email, from_email,
          subject, payload_summary_json, delivery_status, provider_message_id,
          http_status, error_detail, sent_at, created_at
        )
        SELECT
          id, order_id, order_number, event_type, recipient_email, from_email,
          subject, payload_summary_json, delivery_status, provider_message_id,
          http_status, error_detail, sent_at, created_at
        FROM email_notifications;
        DROP TABLE email_notifications;
        ALTER TABLE email_notifications_migrated RENAME TO email_notifications;
        COMMIT;
      `);
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // ignore rollback failure
      }
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // Advanced Security: Server-side revocable sessions, Admin TOTP MFA, and persistent security events
  db.exec(`
    CREATE TABLE IF NOT EXISTS user_sessions (
      jti TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      role TEXT NOT NULL,
      ip_hash TEXT NOT NULL DEFAULT '',
      user_agent TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      revoked_reason TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_user_sessions_user_role ON user_sessions(user_id, role, revoked_at);
    CREATE INDEX IF NOT EXISTS idx_user_sessions_expires ON user_sessions(expires_at);

    CREATE TABLE IF NOT EXISTS admin_mfa (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      secret_encrypted TEXT NOT NULL,
      recovery_codes_json TEXT NOT NULL DEFAULT '[]',
      enabled INTEGER NOT NULL DEFAULT 0,
      last_used_step INTEGER,
      enrolled_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_security_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL,
      severity TEXT NOT NULL CHECK (severity IN ('info', 'warn', 'critical')) DEFAULT 'info',
      actor_user_id INTEGER,
      actor_email TEXT NOT NULL DEFAULT '',
      ip_hash TEXT NOT NULL DEFAULT '',
      user_agent TEXT NOT NULL DEFAULT '',
      path TEXT NOT NULL DEFAULT '',
      detail TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_admin_sec_events_created ON admin_security_events(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_admin_sec_events_type ON admin_security_events(event_type, created_at DESC);

    CREATE TABLE IF NOT EXISTS customer_login_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL DEFAULT '',
      customer_email TEXT NOT NULL DEFAULT '',
      login_method TEXT NOT NULL CHECK (login_method IN ('email_password', 'phone_password', 'registration', 'supabase_auth', 'otp', 'other')) DEFAULT 'email_password',
      status TEXT NOT NULL CHECK (status IN ('success', 'failed')) DEFAULT 'success',
      failure_reason TEXT NOT NULL DEFAULT '',
      session_ref TEXT NOT NULL DEFAULT '',
      ip_hash TEXT NOT NULL DEFAULT '',
      user_agent TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_cust_login_events_created ON customer_login_events(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_cust_login_events_user ON customer_login_events(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_cust_login_events_status ON customer_login_events(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS customer_password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      requested_by_admin_id INTEGER,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_cust_pw_resets_user ON customer_password_resets(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS customer_login_attempt_state (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      consecutive_failures INTEGER NOT NULL DEFAULT 0,
      last_failed_at TEXT,
      first_failed_in_streak_at TEXT,
      active_alert_id INTEGER,
      attempts_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customer_security_alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL DEFAULT '',
      customer_email TEXT NOT NULL DEFAULT '',
      customer_phone TEXT NOT NULL DEFAULT '',
      consecutive_failures INTEGER NOT NULL DEFAULT 3,
      first_attempt_at TEXT NOT NULL,
      last_attempt_at TEXT NOT NULL,
      ip_address TEXT NOT NULL DEFAULT '',
      ip_hash TEXT NOT NULL DEFAULT '',
      device_summary TEXT NOT NULL DEFAULT '',
      browser_name TEXT NOT NULL DEFAULT '',
      os_name TEXT NOT NULL DEFAULT '',
      device_type TEXT NOT NULL DEFAULT '',
      user_agent TEXT NOT NULL DEFAULT '',
      attempts_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL CHECK (status IN ('new', 'reviewed', 'resolved')) DEFAULT 'new',
      admin_note TEXT NOT NULL DEFAULT '',
      reviewed_by_admin_id INTEGER,
      reviewed_at TEXT,
      resolved_by_admin_id INTEGER,
      resolved_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_cust_sec_alerts_status ON customer_security_alerts(status, last_attempt_at DESC);
    CREATE INDEX IF NOT EXISTS idx_cust_sec_alerts_user ON customer_security_alerts(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_cust_sec_alerts_created ON customer_security_alerts(created_at DESC);
  `);

  // Exact GPS delivery coordinates (nullable; strictly separate from IP addresses)
  const addressColsGps = db.prepare(`PRAGMA table_info(addresses)`).all() as Array<{ name: string }>;
  const addressColSetGps = new Set(addressColsGps.map((c) => c.name));
  if (!addressColSetGps.has('delivery_latitude')) {
    db.exec(`ALTER TABLE addresses ADD COLUMN delivery_latitude REAL;`);
  }
  if (!addressColSetGps.has('delivery_longitude')) {
    db.exec(`ALTER TABLE addresses ADD COLUMN delivery_longitude REAL;`);
  }
  if (!addressColSetGps.has('delivery_location_accuracy_m')) {
    db.exec(`ALTER TABLE addresses ADD COLUMN delivery_location_accuracy_m REAL;`);
  }
  if (!addressColSetGps.has('delivery_location_captured_at')) {
    db.exec(`ALTER TABLE addresses ADD COLUMN delivery_location_captured_at TEXT;`);
  }

  const orderColsGps = db.prepare(`PRAGMA table_info(orders)`).all() as Array<{ name: string }>;
  const orderColSetGps = new Set(orderColsGps.map((c) => c.name));
  if (!orderColSetGps.has('delivery_latitude')) {
    db.exec(`ALTER TABLE orders ADD COLUMN delivery_latitude REAL;`);
  }
  if (!orderColSetGps.has('delivery_longitude')) {
    db.exec(`ALTER TABLE orders ADD COLUMN delivery_longitude REAL;`);
  }
  if (!orderColSetGps.has('delivery_location_accuracy_m')) {
    db.exec(`ALTER TABLE orders ADD COLUMN delivery_location_accuracy_m REAL;`);
  }
  if (!orderColSetGps.has('delivery_location_captured_at')) {
    db.exec(`ALTER TABLE orders ADD COLUMN delivery_location_captured_at TEXT;`);
  }

  // Harden local filesystem permissions for database and private directories
  try {
    fs.chmodSync(DATA_DIR, 0o700);
  } catch {
    // ignore on filesystems that disallow chmod
  }
  for (const suffix of ['', '-wal', '-shm']) {
    const filePath = `${DB_PATH}${suffix}`;
    if (fs.existsSync(filePath)) {
      try {
        fs.chmodSync(filePath, 0o600);
      } catch {
        // ignore on filesystems that disallow chmod
      }
    }
  }
}

function seedInitialData(): void {
  // Seed configurable permissions for the 5 core staff roles (idempotent; preserves admin edits)
  const insertRolePerm = db.prepare(
    `INSERT OR IGNORE INTO role_permissions (role_key, display_name, description, permissions_json, is_active)
     VALUES (?, ?, ?, ?, 1)`
  );
  const defaultRoles: Array<[string, string, string, string[]]> = [
    [
      'product_manager',
      'Product Manager',
      'Upload and edit dresses, manage fabric/design specs, colours, sizes, supplier details, costing, and submit for admin approval.',
      [
        'products.create',
        'products.edit',
        'products.submit_approval',
        'suppliers.manage',
        'categories.view',
      ],
    ],
    [
      'stitching_manager',
      'Stitching Manager',
      'Manage custom-stitching orders, assign tailors, review measurements, update stitching charges, track progress, and report issues.',
      [
        'stitching.view',
        'stitching.assign_tailor',
        'stitching.view_measurements',
        'stitching.update_charges',
        'stitching.update_progress',
        'stitching.report_problem',
      ],
    ],
    [
      'payment_manager',
      'Payment Manager',
      'Review customer Cash on Delivery (COD) records, manage supplier & tailor payouts, view refunds, and prepare payment reports.',
      [
        'payments.view',
        'payments.supplier_records',
        'payments.tailor_records',
        'payments.view_refunds',
        'payments.reports',
        'payments.record_transactions',
      ],
    ],
    [
      'parcel_manager',
      'Parcel Manager',
      'Manage packed orders, create parcels, assign delivery persons, track dispatches, and coordinate reverse return pickups.',
      [
        'parcels.view',
        'parcels.create',
        'parcels.assign_driver',
        'parcels.dispatch',
        'parcels.update_status',
        'parcels.return_pickups',
      ],
    ],
    [
      'customer_support_manager',
      'Customer Support Manager',
      'Handle customer queries and complaints, process cancellation requests, review returns, and escalate refund issues to Main Admin.',
      [
        'support.view_queries',
        'support.respond_queries',
        'support.cancellations',
        'support.review_returns',
        'support.escalate_refunds',
      ],
    ],
    [
      'tailor',
      'Master Tailor',
      'Registered tailor who creates, edits, and manages their own Stitch My Dress designs pending Admin approval.',
      ['tailor.manage_own_designs'],
    ],
  ];
  for (const [roleKey, displayName, description, perms] of defaultRoles) {
    insertRolePerm.run(roleKey, displayName, description, JSON.stringify(perms));
  }

  const existingSettings = db
    .prepare(`SELECT key FROM admin_settings WHERE key = 'website_settings'`)
    .get();
  if (!existingSettings) {
    db.prepare(`INSERT INTO admin_settings (key, value_json) VALUES (?, ?)`).run(
      'website_settings',
      JSON.stringify({
        brandName: 'ZENZE',
        tagline: 'STYLE WITHOUT LIMITS.',
        announcementText: 'Complimentary standard delivery on orders above ₹4,999 · Custom-Stitched pieces ship in 10–14 days',
        showAnnouncement: true,
        heroTitle: 'Modern Silhouettes, Tailored to Your Measure',
        heroSubtitle: 'Discover Ready-to-Ship couture or commission a Custom-Stitched piece.',
        supportEmail: 'concierge@zenze.fashion',
        supportPhone: '',
        atelierCity: 'Mumbai · Bengaluru · New Delhi',
        defaultAdvancePercentage: 30,
        remainingBalancePolicy: 'Remaining balance is due upon Quality Check approval prior to dispatch.',
      })
    );
  }

  db.prepare(`INSERT OR IGNORE INTO admin_settings (key, value_json) VALUES (?, ?)`).run(
    'brand_identity',
    JSON.stringify({
      brandName: 'ZENZE',
      tagline: 'STYLE WITHOUT LIMITS.',
      subTagline: 'Crafted Couture & Modern Ready-to-Wear',
      logoVersion: 'zenze-v1-monochrome',
      primaryLogoLight: '/brand/zenze-primary-black.svg',
      primaryLogoDark: '/brand/zenze-primary-white.svg',
      secondaryLogoLight: '/brand/zenze-secondary-black.svg',
      secondaryLogoDark: '/brand/zenze-secondary-white.svg',
      simplifiedLogoLight: '/brand/zenze-simplified-black.svg',
      simplifiedLogoDark: '/brand/zenze-simplified-white.svg',
      submarkLogoLight: '/brand/zenze-submark-black.svg',
      submarkLogoDark: '/brand/zenze-submark-white.svg',
      faviconUrl: '/brand/favicon.svg',
      supportEmail: 'concierge@zenze.fashion',
      footerHeritageLine: 'ZENZE · Modern Black & White Couture',
    })
  );

  const insertSize = db.prepare(
    `INSERT OR IGNORE INTO sizes (code, label, chest_in, waist_in, hip_in, sort_order) VALUES (?, ?, ?, ?, ?, ?)`
  );
  const sizes: Array<[string, string, string, string, string, number]> = [
    ['XS', 'Extra Small', '32"', '26"', '35"', 1],
    ['S', 'Small', '34"', '28"', '37"', 2],
    ['M', 'Medium', '36"', '30"', '39"', 3],
    ['L', 'Large', '38"', '32"', '41"', 4],
    ['XL', 'Extra Large', '40"', '34"', '43"', 5],
    ['XXL', 'Double XL', '42"', '36"', '45"', 6],
    ['26', 'Waist 26', '32"', '26"', '34"', 7],
    ['28', 'Waist 28', '34"', '28"', '36"', 8],
    ['30', 'Waist 30', '36"', '30"', '38"', 9],
    ['32', 'Waist 32', '38"', '32"', '40"', 10],
    ['34', 'Waist 34', '40"', '34"', '42"', 11],
    ['36', 'Waist 36', '42"', '36"', '44"', 12],
    ['38', 'Waist 38', '44"', '38"', '46"', 13],
    ['40', 'Waist 40', '46"', '40"', '48"', 14],
    ['Custom', 'Custom Tailored', 'Bespoke', 'Bespoke', 'Bespoke', 15],
  ];
  for (const s of sizes) insertSize.run(...s);

  const deliveryCount = db.prepare(`SELECT COUNT(*) AS cnt FROM delivery_settings`).get() as { cnt: number };
  if (deliveryCount.cnt === 0) {
    db.prepare(
      `INSERT INTO delivery_settings (category_id, base_charge, distance_rate_per_km, distance_enabled, express_charge, special_handling_charge, free_delivery_threshold, is_active) VALUES (NULL, 0, 0, 0, 0, 0, 0, 0)`
    ).run();
  }

  const rulesCount = db.prepare(`SELECT COUNT(*) AS cnt FROM pricing_rules`).get() as { cnt: number };
  if (rulesCount.cnt === 0) {
    const insertRule = db.prepare(
      `INSERT INTO pricing_rules (rule_name, rule_type, charge_name, calc_mode, amount, is_enabled, applies_to) VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    insertRule.run('Standard Packaging', 'packaging', 'Garment Box & Tissue Packaging', 'flat', 0, 0, 'all');
    insertRule.run('Luxury Keepsake Box', 'premium_packaging', 'Premium Keepsake Packaging', 'flat', 0, 0, 'all');
    insertRule.run('Platform Convenience Fee', 'convenience', 'Convenience & Order Care', 'flat', 0, 0, 'all');
    insertRule.run('Standard Tailoring Customization', 'customization', 'Pattern & Fit Customization', 'flat', 0, 0, 'custom_stitching');
    insertRule.run('Urgent 5-Day Stitching', 'urgent_stitching', 'Priority Stitching', 'flat', 0, 0, 'custom_stitching');
    insertRule.run('GST Apparel Tax', 'tax', 'GST (Apparel)', 'percent', 0, 0, 'all');
  }

  const catCount = db.prepare(`SELECT COUNT(*) AS cnt FROM categories`).get() as { cnt: number };
  if (catCount.cnt === 0) {
    const insertCat = db.prepare(
      `INSERT INTO categories (name, slug, description, parent_section, image_url, display_order, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)`
    );
    insertCat.run(
      'Anarkali & Festive Gowns',
      'anarkali-festive',
      'Hand-finished silk Anarkalis and contemporary evening gowns.',
      'Womens',
      '/src/assets/images/dress_crimson_anarkali_1796290088819.jpg',
      1
    );
    insertCat.run(
      'Bridal & Couture Lehengas',
      'bridal-lehengas',
      'Custom-stitched heirloom lehengas with bespoke embroidery.',
      'Traditional',
      '/src/assets/images/dress_emerald_lehenga_1796290088714.jpg',
      2
    );
    insertCat.run(
      'Tailored Evening Wear',
      'tailored-evening',
      'Structured architectural wrap dresses and pleated midi silhouettes.',
      'Womens',
      '/src/assets/images/dress_obsidian_midi_1796290088558.jpg',
      3
    );
    insertCat.run(
      'Mens Bandhgala & Sherwanis',
      'mens-bandhgala',
      'Sharp raw silk bandhgalas and ceremonial menswear.',
      'Mens',
      '/src/assets/images/dress_ivory_bandhgala_1796290088754.jpg',
      4
    );
    insertCat.run(
      'Draped Saree Gowns',
      'draped-saree-gowns',
      'Effortless pre-draped couture saree silhouettes.',
      'Special',
      '/src/assets/images/dress_cobalt_draped_gown_1796290089178.jpg',
      5
    );
    insertCat.run(
      'Kids Festive & Ethnic',
      'kids-fashion',
      'Bespoke kurta sets and celebration silhouettes crafted for kids.',
      'Kids',
      '/src/assets/images/category_kids_fashion_1796461402176.jpg',
      6
    );
  } else {
    // Ensure existing categories have showcase images and Kids category exists
    const defaultCatImages: Record<string, string> = {
      'anarkali-festive': '/src/assets/images/dress_crimson_anarkali_1796290088819.jpg',
      'bridal-lehengas': '/src/assets/images/dress_emerald_lehenga_1796290088714.jpg',
      'tailored-evening': '/src/assets/images/dress_obsidian_midi_1796290088558.jpg',
      'mens-bandhgala': '/src/assets/images/dress_ivory_bandhgala_1796290088754.jpg',
      'draped-saree-gowns': '/src/assets/images/dress_cobalt_draped_gown_1796290089178.jpg',
      'kids-fashion': '/src/assets/images/category_kids_fashion_1796461402176.jpg',
    };
    const updateImg = db.prepare(`UPDATE categories SET image_url = ? WHERE slug = ? AND (image_url IS NULL OR image_url = '')`);
    for (const [slug, url] of Object.entries(defaultCatImages)) {
      updateImg.run(url, slug);
    }
    const kidsExists = db.prepare(`SELECT id FROM categories WHERE slug = 'kids-fashion'`).get();
    if (!kidsExists) {
      db.prepare(
        `INSERT INTO categories (name, slug, description, parent_section, image_url, display_order, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)`
      ).run(
        'Kids Festive & Ethnic',
        'kids-fashion',
        'Bespoke kurta sets and celebration silhouettes crafted for kids.',
        'Kids',
        '/src/assets/images/category_kids_fashion_1796461402176.jpg',
        6
      );
    }
  }

  // Ensure all 10 dedicated Girls product categories exist idempotently (zero dummy products added)
  const requiredGirlsCategories: Array<{
    name: string;
    slug: string;
    description: string;
    imageUrl: string;
    displayOrder: number;
  }> = [
    {
      name: 'Kurtis',
      slug: 'kurtis',
      description: 'Effortless embroidered, straight-cut, and everyday designer kurtis for girls.',
      imageUrl: '/demo-products/demo-womens-prod-01.jpg',
      displayOrder: 21,
    },
    {
      name: 'Kurta Sets',
      slug: 'kurta-sets',
      description: 'Coordinated two-piece and three-piece kurta sets with palazzos and dupattas.',
      imageUrl: '/demo-products/demo-womens-prod-04.jpg',
      displayOrder: 22,
    },
    {
      name: 'Co-ord Sets',
      slug: 'co-ord-sets',
      description: 'Tailored two-piece co-ord sets crafted in satin, linen, and cotton blends.',
      imageUrl: '/demo-products/demo-womens-prod-11.jpg',
      displayOrder: 23,
    },
    {
      name: 'Western Dresses',
      slug: 'western-dresses',
      description: 'Contemporary mini, midi, wrap, and structured western dresses for girls.',
      imageUrl: '/demo-products/demo-womens-prod-20.jpg',
      displayOrder: 24,
    },
    {
      name: 'Party Wear',
      slug: 'party-wear',
      description: 'Evening statement silhouettes, cocktail dresses, and celebration wear.',
      imageUrl: '/demo-products/demo-womens-prod-24.jpg',
      displayOrder: 25,
    },
    {
      name: 'Tops & Bottom Wear',
      slug: 'tops-bottom-wear',
      description: 'Tailored blouses, shirts, wide-leg trousers, and everyday bottom wear.',
      imageUrl: '/demo-products/demo-womens-prod-15.jpg',
      displayOrder: 26,
    },
    {
      name: 'Maxi Dresses',
      slug: 'maxi-dresses',
      description: 'Flowing floor-length maxi dresses for effortless daytime and evening styling.',
      imageUrl: '/src/assets/images/dress_obsidian_midi_1796290088558.jpg',
      displayOrder: 27,
    },
    {
      name: 'Lehengas',
      slug: 'lehengas',
      description: 'Festive and celebration lehengas tailored with heirloom detailing.',
      imageUrl: '/src/assets/images/dress_emerald_lehenga_1796290088714.jpg',
      displayOrder: 28,
    },
    {
      name: 'Sarees',
      slug: 'sarees',
      description: 'Graceful handwoven, silk, and pre-draped saree silhouettes for girls.',
      imageUrl: '/src/assets/images/dress_cobalt_draped_gown_1796290089178.jpg',
      displayOrder: 29,
    },
    {
      name: 'Jumpsuits',
      slug: 'jumpsuits',
      description: 'Sharp tailored and relaxed silhouette jumpsuits for modern occasions.',
      imageUrl: '/demo-products/demo-womens-prod-32.jpg',
      displayOrder: 30,
    },
    {
      name: 'Stitching Dresses',
      slug: 'stitching-dresses',
      description: 'Custom-stitched dresses crafted from Admin-approved atelier designs — submit a stitching order request and our team will call within 12 hours.',
      imageUrl: '/src/assets/images/stitch_service_couture_1796642622465.jpg',
      displayOrder: 31,
    },
  ];

  const findGirlsCategory = db.prepare(
    `SELECT id FROM categories
     WHERE LOWER(slug) = LOWER(?)
        OR (LOWER(TRIM(name)) = LOWER(?) AND parent_section IN ('Womens', 'Traditional', 'Special'))
     LIMIT 1`
  );
  const insertGirlsCategory = db.prepare(
    `INSERT INTO categories (name, slug, description, parent_section, image_url, display_order, is_active)
     VALUES (?, ?, ?, 'Womens', ?, ?, 1)`
  );
  for (const cat of requiredGirlsCategories) {
    const existingCat = findGirlsCategory.get(cat.slug, cat.name) as { id: number } | undefined;
    if (!existingCat) {
      insertGirlsCategory.run(cat.name, cat.slug, cat.description, cat.imageUrl, cat.displayOrder);
    }
  }

  // Demo catalog seeding (exact 6 items: 2 Boys, 2 Girls, 2 Stitching Designs) runs in seedDemo6ProductsIfNeeded() below.

  // One-time initialization of editable My Account promotional carousel banners
  const accountBannersInitialized = db
    .prepare(`SELECT key FROM admin_settings WHERE key = 'account_carousel_initialized'`)
    .get();
  if (!accountBannersInitialized) {
    const existingAccountCount = db
      .prepare(`SELECT COUNT(*) AS cnt FROM homepage_banners WHERE placement = 'account_carousel'`)
      .get() as { cnt: number };
    if (existingAccountCount.cnt === 0) {
      const nowIso = new Date().toISOString();
      const endIso = new Date(Date.now() + 180 * 86400 * 1000).toISOString();
      const insertBanner = db.prepare(`
        INSERT INTO homepage_banners (
          title, subtitle, offer_text, discount_type, discount_value,
          banner_image, destination_type, destination_value, placement,
          display_order, start_date, end_date, is_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'account_carousel', ?, ?, ?, 1)
      `);
      insertBanner.run(
        'Special Customer Offers',
        'Browse curated Under ₹999 picks, Grand Sale markdowns & member coupon benefits.',
        'Shop Offers',
        'none',
        0,
        '/src/assets/images/dress_emerald_lehenga_1796290088714.jpg',
        'section',
        'best_deals',
        1,
        nowIso,
        endIso
      );
    }
    db.prepare(`INSERT INTO admin_settings (key, value_json) VALUES ('account_carousel_initialized', ?)`)
      .run(JSON.stringify({ initializedAt: new Date().toISOString() }));
  }

  // Fashion Experience configuration seed (admin-editable Boy/Girl + Women's Dual Experience + Custom Stitching Rates)
  const existingFashionConfig = db
    .prepare(`SELECT key FROM admin_settings WHERE key = 'fashion_experience_config'`)
    .get();
  if (!existingFashionConfig) {
    db.prepare(`INSERT INTO admin_settings (key, value_json) VALUES (?, ?)`).run(
      'fashion_experience_config',
      JSON.stringify({
        welcomeHeading: 'CHOOSE YOUR STYLE',
        welcomeSubheading: 'Select your curated fashion experience.',
        boyLabel: "Men's Fashion",
        boyTitle: 'BOY',
        boySubtitle: "Explore men's collections.",
        boyCta: 'EXPLORE MEN',
        boyImage: '/src/assets/images/style_boy_mens_editorial_1796642620556.jpg',
        girlLabel: "Women's Fashion",
        girlTitle: 'GIRL',
        girlSubtitle: "Explore women's collections.",
        girlCta: 'EXPLORE WOMEN',
        girlImage: '/src/assets/images/style_girl_womens_editorial_1796642619911.jpg',
        mensHeroTitle: "Men's Editorial & Tailored Wardrobe",
        mensHeroSubtitle: 'Architectural blazers, handloom silk bandhgalas, crisp shirts, and relaxed essentials.',
        mensHeroImage: '/src/assets/images/hero_mens_editorial_1796642621215.jpg',
        womensHeroTitle: "Women's Curated Couture & Bespoke Studio",
        womensHeroSubtitle: 'Choose instant ready-to-wear silhouettes or collaborate with our master tailors.',
        womensHeroImage: '/src/assets/images/style_girl_womens_editorial_1796642619911.jpg',
        instantTitle: 'Instant Order',
        instantSubtitle: 'Discover your perfect outfit and order it instantly.',
        instantCta: 'Shop Ready-Made Dresses',
        instantImage: '/src/assets/images/womens_instant_order_1796642621650.jpg',
        stitchTitle: 'Stitch My Dress',
        stitchSubtitle: 'Your Design. Your Measurements. Our Creation.',
        stitchCta: 'Enter Bespoke Studio',
        stitchImage: '/src/assets/images/womens_stitch_atelier_1796642623268.jpg',
        stitchCoutureBannerImage: '/src/assets/images/stitch_service_couture_1796642622465.jpg',
        customStitchingBasePrice: 1450,
        customStitchingEstimatedDays: 10,
        customDressTypeRates: {
          'Anarkali Suit / Gown': 1850,
          'Bridal / Festive Lehenga': 3400,
          'Evening Couture Gown': 2400,
          'Kurti & Trouser Set': 1250,
          'Designer Saree Blouse': 950,
          'Western Midi / Wrap Dress': 1600,
          'Co-ord Set': 1400,
        },
      })
    );
  }

  // Seed default Men's (15 sections) & Women's Instant Order (14 sections) if empty
  const fashionSectionCount = db.prepare(`SELECT COUNT(*) AS cnt FROM fashion_sections`).get() as { cnt: number };
  if (fashionSectionCount.cnt === 0) {
    const insSec = db.prepare(
      `INSERT OR IGNORE INTO fashion_sections (department, section_key, title, subtitle, filter_type, filter_value, is_active, display_order)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
    );
    const mensSections: Array<[string, string, string, string, string]> = [
      ['trending_now', 'Trending Now', 'Most coveted menswear silhouettes this season.', 'flag', 'isTrending'],
      ['new_arrivals', 'New Arrivals', 'Freshly tailormade pieces straight from the studio.', 'flag', 'isNewArrival'],
      ['best_sellers', 'Best Sellers', 'Signature client favourites ordered repeatedly.', 'flag', 'isBestSeller'],
      ['casual_wear', 'Casual Wear', 'Effortless everyday breathable tailoring.', 'tag', 'Casual Wear'],
      ['streetwear', 'Streetwear', 'Relaxed contemporary layers & boxy silhouettes.', 'tag', 'Streetwear'],
      ['formal_wear', 'Formal Wear', 'Boardroom suiting and crisp structured shirts.', 'tag', 'Formal Wear'],
      ['party_wear', 'Party Wear', 'Evening jackets and understated statement pieces.', 'tag', 'Party Wear'],
      ['traditional_wear', 'Traditional Wear', 'Handloom Bandhgalas, Sherwanis, and Silk Kurtas.', 'tag', 'Traditional Wear'],
      ['shirts', 'Shirts', 'Crisp poplin, linen, and textured weaves.', 'tag', 'Shirts'],
      ['t_shirts', 'T-Shirts', 'Heavyweight organic jersey essentials.', 'tag', 'T-Shirts'],
      ['trousers', 'Trousers', 'Pleated drape trousers and tailored chinos.', 'tag', 'Trousers'],
      ['jeans', 'Jeans', 'Selvedge denim crafted for modern proportions.', 'tag', 'Jeans'],
      ['custom_stitching', 'Custom Stitching', 'Made-to-measure Bandhgalas & bespoke menswear.', 'product_type', 'custom_stitching'],
      ['recommended', 'Recommended For You', 'Curated picks aligned with your wardrobe profile.', 'recommended', 'Mens'],
    ];
    mensSections.forEach(([key, title, sub, fType, fVal], idx) => {
      insSec.run('Mens', key, title, sub, fType, fVal, idx + 1);
    });

    const womensInstantSections: Array<[string, string, string, string, string]> = [
      ['trending_dresses', 'Trending Dresses', 'Editorial favourites worn right now.', 'flag', 'isTrending'],
      ['new_arrivals', 'New Arrivals', 'Just landed ready-to-ship silhouettes.', 'flag', 'isNewArrival'],
      ['best_sellers', 'Best Sellers', 'Most loved dresses by ZENZE patrons.', 'flag', 'isBestSeller'],
      ['casual_wear', 'Casual Wear', 'Light, breathable silhouettes for sunlit days.', 'tag', 'Casual Wear'],
      ['party_wear', 'Party Wear', 'Sculpted draped gowns and evening statements.', 'tag', 'Party Wear'],
      ['wedding_wear', 'Wedding Wear', 'Regal zari silks, lehengas & ceremonial weaves.', 'tag', 'Wedding Wear'],
      ['ethnic_wear', 'Ethnic Wear', 'Timeless Anarkalis and artisanal handloom craftsmanship.', 'tag', 'Ethnic Wear'],
      ['western_wear', 'Western Wear', 'Architectural wrap dresses & sharp tailoring.', 'tag', 'Western Wear'],
      ['kurtis', 'Kurtis', 'Everyday silk & cotton kurta silhouettes.', 'tag', 'Kurtis'],
      ['sarees', 'Sarees', 'Pre-draped saree gowns & heirloom weaves.', 'tag', 'Sarees'],
      ['coord_sets', 'Co-ord Sets', 'Matched tailored sets with effortless polish.', 'tag', 'Co-ord Sets'],
      ['tops', 'Tops', 'Elevated blouses and structured silk tops.', 'tag', 'Tops'],
      ['premium_collection', 'Premium Collection', 'Pure mulberry silk and couture handwork.', 'price_tier', 'premium'],
      ['budget_collection', 'Budget Collection', 'Accessible studio styles crafted with care.', 'price_tier', 'budget'],
    ];
    womensInstantSections.forEach(([key, title, sub, fType, fVal], idx) => {
      insSec.run('Womens_Instant', key, title, sub, fType, fVal, idx + 1);
    });
  }

  // One-time enrich of existing 5 seeded products with style tags so real products populate sections cleanly
  const tagsSeeded = db.prepare(`SELECT key FROM admin_settings WHERE key = 'product_style_tags_seeded'`).get();
  if (!tagsSeeded) {
    const tagUpdates: Array<[string, number, string[], number]> = [
      ['royal-zari-silk-anarkali', 1, ['Ethnic Wear', 'Wedding Wear', 'Party Wear', 'Kurtis', 'Traditional Wear'], 5],
      ['emerald-heirloom-bridal-lehenga', 1, ['Wedding Wear', 'Ethnic Wear', 'Traditional Wear'], 14],
      ['obsidian-pleated-wrap-midi', 1, ['Western Wear', 'Party Wear', 'Casual Wear', 'Formal Wear'], 4],
      ['ivory-raw-silk-bandhgala', 1, ['Traditional Wear', 'Party Wear', 'Formal Wear'], 12],
      ['cobalt-draped-silk-saree-gown', 1, ['Sarees', 'Party Wear', 'Wedding Wear', 'Ethnic Wear'], 9],
    ];
    const updStmt = db.prepare(
      `UPDATE products SET is_best_seller = ?, style_tags_json = ?, estimated_stitching_days = ? WHERE slug = ? AND (style_tags_json = '[]' OR style_tags_json IS NULL)`
    );
    for (const [slug, bestSeller, tags, days] of tagUpdates) {
      updStmt.run(bestSeller, JSON.stringify(tags), days, slug);
    }
    db.prepare(`INSERT INTO admin_settings (key, value_json) VALUES ('product_style_tags_seeded', ?)`)
      .run(JSON.stringify({ seededAt: new Date().toISOString() }));
  }

  // Return Policy Configuration (-₹60 non-defective normal-order adjustment)
  const existingReturnPolicyCfg = db
    .prepare(`SELECT key FROM admin_settings WHERE key = 'zenze_return_policy_config'`)
    .get();
  if (!existingReturnPolicyCfg) {
    db.prepare(`INSERT INTO admin_settings (key, value_json) VALUES (?, ?)`).run(
      'zenze_return_policy_config',
      JSON.stringify({
        normalOrderDeductionEnabled: true,
        normalOrderDeductionAmount: 60,
        normalOrderPolicyText:
          'A ₹60 return handling deduction applies to non-defective normal-price returns. Damaged, wrong, or defective items always receive a 100% full refund.',
        taskOrderDeductionEnabled: false,
        taskOrderDeductionAmount: 0,
        taskOrderPolicyText:
          'Special task-completion orders follow Admin return terms. Statutory defects always receive 100% full refund.',
        exemptStatutoryDefects: true,
        updatedAt: new Date().toISOString(),
      })
    );
  }

  // Starter Tasks & Games seed (idempotent — skipped when flagship GK suite seeds)
  const taskCountRow = db.prepare(`SELECT COUNT(*) AS cnt FROM tasks_and_games`).get() as { cnt: number };
  if (taskCountRow.cnt === 0) {
    // Flagship Medium General Knowledge suite will seed below; keep empty so no legacy fashion placeholders appear
  }

  const removeAtelierMigration = db
    .prepare(`SELECT key FROM admin_settings WHERE key = 'zenze_remove_atelier_v1_migrated'`)
    .get();
  if (!removeAtelierMigration) {
    const wsRow = db
      .prepare(`SELECT value_json FROM admin_settings WHERE key = 'website_settings'`)
      .get() as { value_json: string } | undefined;
    if (wsRow?.value_json) {
      try {
        const ws = JSON.parse(wsRow.value_json);
        if (typeof ws.heroSubtitle === 'string' && /atelier/i.test(ws.heroSubtitle)) {
          ws.heroSubtitle = ws.heroSubtitle
            .replace(/\s*crafted exclusively in our atelier\.?/gi, '.')
            .replace(/\s*\batelier\b\s*/gi, ' ')
            .replace(/\s+\./g, '.')
            .trim();
          db.prepare(`UPDATE admin_settings SET value_json = ? WHERE key = 'website_settings'`).run(
            JSON.stringify(ws)
          );
        }
      } catch {}
    }

    const biRow = db
      .prepare(`SELECT value_json FROM admin_settings WHERE key = 'brand_identity'`)
      .get() as { value_json: string } | undefined;
    if (biRow?.value_json) {
      try {
        const bi = JSON.parse(biRow.value_json);
        if (typeof bi.footerHeritageLine === 'string' && /atelier/i.test(bi.footerHeritageLine)) {
          bi.footerHeritageLine = bi.footerHeritageLine
            .replace(/\s*\batelier\b/gi, '')
            .replace(/\s{2,}/g, ' ')
            .trim();
          db.prepare(`UPDATE admin_settings SET value_json = ? WHERE key = 'brand_identity'`).run(
            JSON.stringify(bi)
          );
        }
      } catch {}
    }

    db.prepare(
      `UPDATE products SET fabric_quality = 'Grade A · 110 GSM' WHERE fabric_quality = 'Atelier Grade A · 110 GSM'`
    ).run();
    db.prepare(
      `UPDATE products SET collection_name = 'ZENZE Mens' WHERE collection_name = 'ZENZE Mens Atelier'`
    ).run();
    db.prepare(
      `UPDATE products SET collection_name = 'ZENZE' WHERE collection_name = 'ZENZE Atelier'`
    ).run();
    db.prepare(
      `UPDATE pricing_rules SET rule_name = 'Standard Packaging' WHERE rule_name = 'Standard Atelier Packaging'`
    ).run();
    db.prepare(
      `UPDATE pricing_rules SET charge_name = 'Priority Stitching' WHERE charge_name = 'Priority Atelier Stitching'`
    ).run();
    db.prepare(
      `UPDATE role_permissions SET description = 'Registered tailor who creates, edits, and manages their own Stitch My Dress designs pending Admin approval.' WHERE role_key = 'tailor' AND description LIKE '%atelier%'`
    ).run();

    db.prepare(`INSERT INTO admin_settings (key, value_json) VALUES ('zenze_remove_atelier_v1_migrated', ?)`).run(
      JSON.stringify({ migratedAt: new Date().toISOString() })
    );
  }

  // One-time migration to enforce ZENZE fixed catalog structure (₹150 wholesale / ₹50 pack / ₹50 deliv / ₹50 alloc, ₹499 normal / ₹350 task, ₹0 extra checkout fees, 0% default GST)
  const fixedPricingMigrated = db
    .prepare(`SELECT key FROM admin_settings WHERE key = 'zenze_fixed_pricing_v1_migrated'`)
    .get();
  if (!fixedPricingMigrated) {
    db.prepare(
      `UPDATE delivery_settings
       SET base_charge = 0, distance_rate_per_km = 0, distance_enabled = 0, express_charge = 0,
           special_handling_charge = 0, free_delivery_threshold = 0, is_active = 0, updated_at = datetime('now')`
    ).run();
    db.prepare(
      `UPDATE pricing_rules
       SET amount = 0, is_enabled = 0, updated_at = datetime('now')
       WHERE rule_type IN ('packaging', 'premium_packaging', 'convenience', 'customization', 'urgent_stitching', 'tax')`
    ).run();
    db.prepare(
      `UPDATE product_pricing
       SET dress_cost = 150,
           fabric_cost = 0,
           stitching_cost = 0,
           design_cost = 0,
           embroidery_cost = 0,
           customization_cost = 0,
           additional_material_cost = 0,
           packaging_expense = 50,
           delivery_expense = 50,
           other_expenses = 0,
           company_commission = 50,
           gst_rate = 0,
           gst_mode = 'exclusive',
           gst_amount = 0,
           selling_price = 499,
           discount_type = 'none',
           discount_value = 0,
           tax_type = 'global',
           tax_value = 0,
           override_packaging_charge = 0,
           override_delivery_charge = 0,
           override_convenience_charge = 0,
           override_urgent_stitching_charge = 0,
           updated_at = datetime('now')`
    ).run();
    db.prepare(`UPDATE products SET task_completion_price = 350, updated_at = datetime('now')`).run();

    const existingProductsForTasks = db.prepare(`SELECT id FROM products ORDER BY id ASC`).all() as Array<{ id: number }>;
    const starterTasksList = db
      .prepare(`SELECT id FROM tasks_and_games WHERE is_active = 1 ORDER BY id ASC LIMIT 3`)
      .all() as Array<{ id: number }>;
    const linkTask = db.prepare(
      `INSERT OR IGNORE INTO product_tasks (product_id, task_id, is_required, display_order) VALUES (?, ?, 1, ?)`
    );
    for (const ep of existingProductsForTasks) {
      const cnt = db
        .prepare(`SELECT COUNT(*) AS cnt FROM product_tasks WHERE product_id = ?`)
        .get(Number(ep.id)) as { cnt: number };
      if (cnt.cnt === 0) {
        starterTasksList.forEach((t, idx) => linkTask.run(Number(ep.id), t.id, idx));
      }
    }

    db.prepare(`INSERT OR IGNORE INTO admin_settings (key, value_json) VALUES (?, ?)`).run(
      'zenze_tax_config',
      JSON.stringify({
        isGstRegistered: false,
        enableTaxCalculation: false,
        gstin: '',
        defaultGstRate: 0,
        taxMode: 'inclusive',
      })
    );
    db.prepare(`INSERT INTO admin_settings (key, value_json) VALUES ('zenze_fixed_pricing_v1_migrated', ?)`).run(
      JSON.stringify({ migratedAt: new Date().toISOString() })
    );
  } else {
    db.prepare(`INSERT OR IGNORE INTO admin_settings (key, value_json) VALUES (?, ?)`).run(
      'zenze_tax_config',
      JSON.stringify({
        isGstRegistered: false,
        enableTaxCalculation: false,
        gstin: '',
        defaultGstRate: 0,
        taxMode: 'inclusive',
      })
    );
  }

  // Seed & Migrate all 9 Medium General Knowledge ZENZE STYLE CHALLENGE experiences (idempotent)
  const gkChallengeMigrated = db
    .prepare(`SELECT key FROM admin_settings WHERE key = 'zenze_gk_medium_v2_migrated'`)
    .get();
  if (!gkChallengeMigrated) {
    const insChallenge = db.prepare(
      `INSERT INTO tasks_and_games (
        title, kind, task_type, description, instructions, verification_mode, config_json, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
    );
    const updChallenge = db.prepare(
      `UPDATE tasks_and_games
       SET title = ?, kind = ?, description = ?, instructions = ?, verification_mode = ?, config_json = ?, is_active = 1, updated_at = datetime('now')
       WHERE id = ?`
    );

    const flagshipGkChallenges: Array<[string, 'game' | 'task', string, string, string, 'deterministic' | 'ai_vision' | 'admin_review', Record<string, unknown>]> = [
      [
        'Word Intelligence',
        'game',
        'word_intelligence',
        'Unscramble 4 medium general knowledge words across geography, space, science, monuments, and brands.',
        'Arrange the scrambled letters for all 4 general knowledge rounds to complete this challenge (~60–75s).',
        'deterministic',
        {
          difficulty: 'medium',
          estimatedTimeSec: 65,
          minCompletionSec: 14,
          timeLimitSec: 240,
          maxAttempts: 6,
        },
      ],
      [
        'Memory Intelligence',
        'game',
        'memory_intelligence',
        'Match all 10 pairs of world monuments, space, flags, wildlife, and cultural icons in a 4×5 matrix.',
        'Flip two cards at a time to pair all 10 general knowledge tiles within 30 moves (~60–75s).',
        'deterministic',
        {
          difficulty: 'medium',
          estimatedTimeSec: 70,
          minCompletionSec: 18,
          timeLimitSec: 240,
          maxMoves: 30,
          gridSize: 5,
          imagePool: [
            '/challenge-art/taj-mahal.svg',
            '/challenge-art/solar-system.svg',
            '/challenge-art/world-compass.svg',
            '/challenge-art/himalaya-peaks.svg',
            '/challenge-art/eiffel-paris.svg',
            '/challenge-art/wildlife-tiger.svg',
            '/challenge-art/science-atom.svg',
            '/challenge-art/olympic-torch.svg',
            '/challenge-art/world-flags.svg',
            '/challenge-art/culinary-spices.svg',
          ],
        },
      ],
      [
        'Picture Puzzle Reconstruction',
        'game',
        'image_reconstruction',
        'Restore a scrambled 4×4 landmark, space, or world heritage picture using sliding tile moves.',
        'Tap tiles adjacent to the open slot to assemble the 4×4 picture in sequence (~60–75s).',
        'deterministic',
        {
          difficulty: 'medium',
          estimatedTimeSec: 70,
          minCompletionSec: 15,
          timeLimitSec: 270,
          maxMoves: 140,
          gridSize: 4,
          imageUrl: '/challenge-art/taj-mahal.svg',
        },
      ],
      [
        'General Knowledge Quiz',
        'game',
        'fashion_intelligence',
        'Answer 5 fair medium-difficulty trivia questions covering countries, science, space, Indian states, sports, and culture.',
        'Think carefully and answer all 5 multi-topic general knowledge questions (~60–75s).',
        'deterministic',
        {
          difficulty: 'medium',
          estimatedTimeSec: 65,
          minCompletionSec: 15,
          timeLimitSec: 240,
          maxAttempts: 5,
          categoryLabel: 'Global General Knowledge',
        },
      ],
      [
        'Logical & Number Reasoning',
        'game',
        'number_intelligence',
        'Solve 3 progressive number and logical reasoning puzzles drawn from science, calendars, ratios, and sequences.',
        'Analyze each series or logic clue and solve all 3 rounds accurately (~60–75s).',
        'deterministic',
        {
          difficulty: 'medium',
          estimatedTimeSec: 65,
          minCompletionSec: 15,
          timeLimitSec: 240,
          maxAttempts: 5,
        },
      ],
      [
        'Colour Precision',
        'game',
        'colour_precision',
        'Identify exact flag, nature, space, and global brand palette shades across 6 progressive matching rounds.',
        'Compare luminosity and tone carefully to clear all 6 calibration rounds (~60–75s).',
        'deterministic',
        {
          difficulty: 'medium',
          estimatedTimeSec: 65,
          minCompletionSec: 12,
          timeLimitSec: 210,
          maxAttempts: 4,
          colourRounds: 6,
        },
      ],
      [
        'Social Share Challenge',
        'task',
        'social_share',
        'Share this curated ZENZE product page with your network and upload screenshot proof for verification.',
        'Use Share or Copy controls below, post your recommendation, and upload screenshot proof for AI / Admin approval.',
        'ai_vision',
        {
          difficulty: 'medium',
          estimatedTimeSec: 70,
          minCompletionSec: 8,
          timeLimitSec: 0,
          maxAttempts: 3,
          accountHandle: '@zenze.fashion',
          targetUrl: 'https://instagram.com/zenze.fashion',
          proofInstructions: 'Upload a clear screenshot showing the shared product link or @zenze.fashion mention.',
        },
      ],
      [
        'World Knowledge Match',
        'task',
        'style_opinion',
        'Complete 4 interactive visual matching rounds connecting monuments, flags, currencies, wildlife, food, and movies.',
        'Examine all 3 visual cards in each round and pick the accurate match across all 4 rounds (~60–75s).',
        'deterministic',
        {
          difficulty: 'medium',
          estimatedTimeSec: 65,
          minCompletionSec: 12,
          timeLimitSec: 240,
          maxAttempts: 5,
        },
      ],
    ];

    const createdIds: number[] = [];
    for (const row of flagshipGkChallenges) {
      const existingSame = db
        .prepare(`SELECT id FROM tasks_and_games WHERE task_type = ? ORDER BY id ASC LIMIT 1`)
        .get(row[2]) as { id: number } | undefined;
      if (existingSame) {
        updChallenge.run(
          row[0],
          row[1],
          row[3],
          row[4],
          row[5],
          JSON.stringify(row[6]),
          Number(existingSame.id)
        );
        createdIds.push(Number(existingSame.id));
      } else {
        const resIns = insChallenge.run(
          row[0],
          row[1],
          row[2],
          row[3],
          row[4],
          row[5],
          JSON.stringify(row[6])
        );
        createdIds.push(Number(resIns.lastInsertRowid));
      }
    }

    // Retire legacy starter / duplicate fashion tasks so Random 6-from-9 draws strictly from the 9 Medium GK challenges
    db.prepare(
      `UPDATE tasks_and_games SET is_active = 0, updated_at = datetime('now')
       WHERE id NOT IN (${createdIds.map(() => '?').join(',')})`
    ).run(...createdIds);

    // Clear stale non-approved challenge instances so existing visitors immediately receive the Medium GK rounds
    db.prepare(
      `DELETE FROM session_challenge_instances
       WHERE completed_at IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM customer_task_submissions cts
           WHERE cts.session_key = session_challenge_instances.session_key
             AND cts.product_id = session_challenge_instances.product_id
             AND cts.task_id = session_challenge_instances.task_id
             AND cts.status IN ('Approved', 'Admin Review')
         )`
    ).run();
    db.prepare(`UPDATE session_challenge_instances SET difficulty = 'medium' WHERE difficulty != 'medium'`).run();

    // Link all 9 Medium GK challenges cleanly to every product
    const allProducts = db.prepare(`SELECT id FROM products`).all() as Array<{ id: number }>;
    const linkStmt = db.prepare(
      `INSERT OR IGNORE INTO product_tasks (product_id, task_id, is_required, display_order) VALUES (?, ?, 1, ?)`
    );
    for (const prod of allProducts) {
      createdIds.forEach((tid, idx) => {
        linkStmt.run(Number(prod.id), tid, idx);
      });
    }

    db.prepare(`INSERT OR REPLACE INTO admin_settings (key, value_json) VALUES ('zenze_style_challenge_v1_seeded', ?)`).run(
      JSON.stringify({ seededAt: new Date().toISOString(), count: createdIds.length })
    );
    db.prepare(`INSERT OR REPLACE INTO admin_settings (key, value_json) VALUES ('zenze_gk_medium_v2_migrated', ?)`).run(
      JSON.stringify({ migratedAt: new Date().toISOString(), count: createdIds.length })
    );
  }

  // 25. Add is_demo marker column on products & tailor_designs and seed exact 6 demo items idempotently
  const prodCols25 = db.prepare(`PRAGMA table_info(products)`).all() as Array<{ name: string }>;
  const prodColSet25 = new Set(prodCols25.map((c) => c.name));
  if (!prodColSet25.has('is_demo')) {
    db.exec(`ALTER TABLE products ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0;`);
  }
  if (!prodColSet25.has('dress_model')) {
    db.exec(`ALTER TABLE products ADD COLUMN dress_model TEXT NOT NULL DEFAULT '';`);
  }
  if (!prodColSet25.has('price_display_mode')) {
    db.exec(`ALTER TABLE products ADD COLUMN price_display_mode TEXT NOT NULL DEFAULT 'bill_breakdown';`);
  }
  const tdCols25 = db.prepare(`PRAGMA table_info(tailor_designs)`).all() as Array<{ name: string }>;
  const tdColSet25 = new Set(tdCols25.map((c) => c.name));
  if (!tdColSet25.has('is_demo')) {
    db.exec(`ALTER TABLE tailor_designs ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0;`);
  }
  seedDemo6ProductsIfNeeded(db);

  // 26. Enable Tasks & Games by default on existing eligible products (Admin retains full ON/OFF toggle)
  const tasksDefaultMigrated = db
    .prepare(`SELECT key FROM admin_settings WHERE key = 'zenze_tasks_enabled_default_v1'`)
    .get();
  if (!tasksDefaultMigrated) {
    const eligibleRows = db
      .prepare(
        `SELECT p.id, p.tasks_enabled, p.task_completion_price, pp.selling_price, pp.discount_type, pp.discount_value
         FROM products p
         JOIN product_pricing pp ON pp.product_id = p.id`
      )
      .all() as Array<{
        id: number;
        tasks_enabled: number;
        task_completion_price: number | null;
        selling_price: number;
        discount_type: string;
        discount_value: number;
      }>;

    const enableProdStmt = db.prepare(
      `UPDATE products SET tasks_enabled = 1, task_completion_price = ?, updated_at = datetime('now') WHERE id = ?`
    );
    const activeChallengeIds = (
      db.prepare(`SELECT id FROM tasks_and_games WHERE is_active = 1 ORDER BY id ASC`).all() as Array<{ id: number }>
    ).map((r) => Number(r.id));
    const linkChallengeStmt = db.prepare(
      `INSERT OR IGNORE INTO product_tasks (product_id, task_id, is_required, display_order) VALUES (?, ?, 1, ?)`
    );

    db.exec('BEGIN;');
    try {
      for (const row of eligibleRows) {
        const selling = Number(row.selling_price) || 0;
        const disc =
          row.discount_type === 'flat'
            ? Number(row.discount_value) || 0
            : row.discount_type === 'percent'
              ? Math.round((selling * (Number(row.discount_value) || 0)) / 100)
              : 0;
        const netSelling = Math.max(0, selling - disc);

        let targetSpecial =
          row.task_completion_price !== null && Number(row.task_completion_price) > 0
            ? Math.round(Number(row.task_completion_price))
            : 350;

        if (netSelling > 350 && targetSpecial >= netSelling) {
          targetSpecial = 350;
        } else if (netSelling <= 350 && netSelling > 150) {
          targetSpecial = Math.max(100, Math.round(netSelling - 50));
        }

        if (netSelling > 150 && targetSpecial > 0 && targetSpecial < netSelling) {
          enableProdStmt.run(targetSpecial, Number(row.id));
          activeChallengeIds.forEach((tid, idx) => {
            linkChallengeStmt.run(Number(row.id), tid, idx);
          });
        }
      }

      db.prepare(`INSERT OR REPLACE INTO admin_settings (key, value_json) VALUES ('zenze_tasks_enabled_default_v1', ?)`).run(
        JSON.stringify({ migratedAt: new Date().toISOString(), productsProcessed: eligibleRows.length })
      );
      db.exec('COMMIT;');
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        /* ignore */
      }
      throw err;
    }
  }

  // 27. ZENZE Mystery Games System (50 Unique Mystery Games x 50 Playable Levels Each)
  db.exec(`
    CREATE TABLE IF NOT EXISTS mystery_games (
      id INTEGER PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      mechanic TEXT NOT NULL,
      variant_key TEXT NOT NULL,
      tagline TEXT NOT NULL DEFAULT '',
      rules_summary TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS mystery_game_level_overrides (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      game_id INTEGER NOT NULL REFERENCES mystery_games(id) ON DELETE CASCADE,
      level_number INTEGER NOT NULL CHECK (level_number >= 1 AND level_number <= 50),
      is_active INTEGER NOT NULL DEFAULT 1,
      custom_hints_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(game_id, level_number)
    );

    CREATE TABLE IF NOT EXISTS customer_mystery_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_key TEXT NOT NULL,
      target_type TEXT NOT NULL CHECK (target_type IN ('product', 'tailor_design')) DEFAULT 'product',
      target_id INTEGER NOT NULL,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      slots_json TEXT NOT NULL DEFAULT '[]',
      unlocked_special_price INTEGER NOT NULL DEFAULT 0,
      unlocked_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(session_key, target_type, target_id)
    );

    CREATE TABLE IF NOT EXISTS customer_mystery_level_states (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_key TEXT NOT NULL,
      target_type TEXT NOT NULL CHECK (target_type IN ('product', 'tailor_design')) DEFAULT 'product',
      target_id INTEGER NOT NULL,
      slot_index INTEGER NOT NULL CHECK (slot_index >= 1 AND slot_index <= 5),
      game_id INTEGER NOT NULL REFERENCES mystery_games(id) ON DELETE CASCADE,
      level_number INTEGER NOT NULL CHECK (level_number >= 1 AND level_number <= 50),
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      public_state_json TEXT NOT NULL DEFAULT '{}',
      solution_json TEXT NOT NULL DEFAULT '{}',
      runtime_state_json TEXT NOT NULL DEFAULT '{}',
      hints_used INTEGER NOT NULL DEFAULT 0,
      attempts_used INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 6,
      status TEXT NOT NULL CHECK (status IN ('Not Started', 'In Progress', 'Completed')) DEFAULT 'Not Started',
      completed_summary TEXT NOT NULL DEFAULT '',
      feedback_note TEXT NOT NULL DEFAULT '',
      started_at TEXT,
      completed_at TEXT,
      completion_duration_sec INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(session_key, target_type, target_id, slot_index)
    );

    CREATE INDEX IF NOT EXISTS idx_cma_lookup ON customer_mystery_assignments(session_key, target_type, target_id);
    CREATE INDEX IF NOT EXISTS idx_cma_user ON customer_mystery_assignments(user_id, target_type, target_id);
    CREATE INDEX IF NOT EXISTS idx_cmls_lookup ON customer_mystery_level_states(session_key, target_type, target_id, slot_index);
    CREATE INDEX IF NOT EXISTS idx_cmls_game ON customer_mystery_level_states(game_id, status);

    CREATE TABLE IF NOT EXISTS customer_mystery_journals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_key TEXT NOT NULL,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      game_id INTEGER NOT NULL REFERENCES mystery_games(id) ON DELETE CASCADE,
      level_number INTEGER NOT NULL DEFAULT 1,
      entry_type TEXT NOT NULL CHECK (entry_type IN ('auto_clue', 'code', 'door_lock', 'item_note', 'player_note')) DEFAULT 'player_note',
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_cmj_lookup ON customer_mystery_journals(session_key, game_id);
    CREATE INDEX IF NOT EXISTS idx_cmj_user ON customer_mystery_journals(user_id, game_id);

    CREATE TABLE IF NOT EXISTS zenze_cart_unlock_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_token TEXT NOT NULL UNIQUE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      session_key TEXT NOT NULL,
      day_key TEXT NOT NULL,
      primary_product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      primary_product_slug TEXT NOT NULL,
      eligible_product_ids_json TEXT NOT NULL DEFAULT '[]',
      mystery_session_key TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'expired', 'abandoned')) DEFAULT 'active',
      duration_limit_sec INTEGER NOT NULL DEFAULT 420,
      started_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      completed_at TEXT,
      completion_duration_sec INTEGER,
      discount_tier TEXT NOT NULL DEFAULT '',
      reward_multiplier REAL NOT NULL DEFAULT 0,
      rewards_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_zcur_user_day ON zenze_cart_unlock_runs(user_id, day_key);
    CREATE INDEX IF NOT EXISTS idx_zcur_session_day ON zenze_cart_unlock_runs(session_key, day_key);
    CREATE INDEX IF NOT EXISTS idx_zcur_mystery_key ON zenze_cart_unlock_runs(mystery_session_key);

    CREATE TABLE IF NOT EXISTS zenze_daily_game_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      session_key TEXT NOT NULL DEFAULT '',
      assignment_date TEXT NOT NULL,
      game_id INTEGER NOT NULL,
      game_title TEXT NOT NULL DEFAULT '',
      game_engine_key TEXT NOT NULL DEFAULT '',
      game_engine_ref TEXT NOT NULL DEFAULT '',
      attempts_used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_zdga_user_date
      ON zenze_daily_game_assignments(user_id, assignment_date)
      WHERE user_id IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_zdga_session_date
      ON zenze_daily_game_assignments(session_key, assignment_date)
      WHERE user_id IS NULL;
    CREATE INDEX IF NOT EXISTS idx_zdga_date
      ON zenze_daily_game_assignments(assignment_date);

    CREATE TABLE IF NOT EXISTS zenze_cart_unlock_rewards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id INTEGER NOT NULL REFERENCES zenze_cart_unlock_runs(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      session_key TEXT NOT NULL,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      normal_price REAL NOT NULL,
      admin_special_price REAL NOT NULL,
      unlocked_price REAL NOT NULL,
      discount_amount REAL NOT NULL,
      reward_multiplier REAL NOT NULL,
      discount_tier TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('active', 'expired', 'redeemed')) DEFAULT 'active',
      expires_at TEXT,
      unlocked_at TEXT NOT NULL DEFAULT (datetime('now')),
      redeemed_order_id INTEGER,
      UNIQUE(run_id, product_id)
    );

    CREATE INDEX IF NOT EXISTS idx_zcuw_user_product ON zenze_cart_unlock_rewards(user_id, product_id, status);
    CREATE INDEX IF NOT EXISTS idx_zcuw_session_product ON zenze_cart_unlock_rewards(session_key, product_id, status);

    CREATE TABLE IF NOT EXISTS landing_advertisements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      image_url TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 0,
      display_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_landing_ads_active_order ON landing_advertisements(is_active, display_order, id);
  `);

  const safeAddColumn = (table: string, colDef: string) => {
    try {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${colDef}`);
    } catch {
      // Column already exists
    }
  };
  safeAddColumn('products', 'unlock_discount_under_2m REAL NOT NULL DEFAULT 0');
  safeAddColumn('products', 'unlock_discount_2_to_5m REAL NOT NULL DEFAULT 0');
  safeAddColumn('products', 'unlock_discount_5_to_6m REAL NOT NULL DEFAULT 0');
  safeAddColumn('products', 'unlock_discount_6_to_7m REAL NOT NULL DEFAULT 0');
  safeAddColumn('products', 'unlock_discount_after_7m REAL NOT NULL DEFAULT 0');
  safeAddColumn('inventory', 'is_enabled INTEGER NOT NULL DEFAULT 1');
  safeAddColumn('zenze_cart_unlock_runs', "launch_state TEXT NOT NULL DEFAULT 'confirmed'");

  // Safe idempotent default discount backfill ONLY for ready-made dresses with all 5 bands unset (0) and no legacy special price
  try {
    db.prepare(
      `UPDATE products
       SET unlock_discount_under_2m = 150,
           unlock_discount_2_to_5m = 100,
           unlock_discount_5_to_6m = 70,
           unlock_discount_6_to_7m = 70,
           unlock_discount_after_7m = 0
       WHERE product_type = 'ready_to_ship'
         AND COALESCE(unlock_discount_under_2m, 0) = 0
         AND COALESCE(unlock_discount_2_to_5m, 0) = 0
         AND COALESCE(unlock_discount_5_to_6m, 0) = 0
         AND COALESCE(unlock_discount_6_to_7m, 0) = 0
         AND COALESCE(unlock_discount_after_7m, 0) = 0
         AND (task_completion_price IS NULL OR task_completion_price = 0)`
    ).run();
  } catch {
    // Ignore if products table is not ready yet
  }

  safeAddColumn('zenze_cart_unlock_runs', "cart_snapshot_json TEXT NOT NULL DEFAULT '[]'");
  safeAddColumn('zenze_cart_unlock_runs', 'is_paused INTEGER NOT NULL DEFAULT 0');
  safeAddColumn('zenze_cart_unlock_runs', 'paused_remaining_sec INTEGER');
  safeAddColumn('zenze_cart_unlock_runs', 'paused_at TEXT');
  safeAddColumn('zenze_cart_unlock_runs', 'current_level INTEGER NOT NULL DEFAULT 1');
  safeAddColumn('zenze_cart_unlock_runs', 'current_slot_index INTEGER NOT NULL DEFAULT 1');
  safeAddColumn('zenze_cart_unlock_runs', "completed_levels_json TEXT NOT NULL DEFAULT '[]'");
  safeAddColumn('zenze_cart_unlock_runs', "saved_state_json TEXT NOT NULL DEFAULT '{}'");
  safeAddColumn('zenze_cart_unlock_runs', 'death_count INTEGER NOT NULL DEFAULT 0');
  safeAddColumn('zenze_cart_unlock_runs', 'revive_count INTEGER NOT NULL DEFAULT 0');
  safeAddColumn('zenze_cart_unlock_runs', 'last_revived_at TEXT');
  safeAddColumn('zenze_cart_unlock_runs', 'enemies_defeated INTEGER NOT NULL DEFAULT 0');
  safeAddColumn('zenze_cart_unlock_rewards', 'quantity_allocated INTEGER NOT NULL DEFAULT 1');
  safeAddColumn('zenze_cart_unlock_rewards', 'quantity_redeemed INTEGER NOT NULL DEFAULT 0');
  safeAddColumn('zenze_cart_unlock_rewards', 'discount_per_unit REAL NOT NULL DEFAULT 0');
  safeAddColumn('zenze_cart_unlock_rewards', 'variant_id INTEGER');
  safeAddColumn('zenze_cart_unlock_rewards', "size_code TEXT NOT NULL DEFAULT ''");
  safeAddColumn('zenze_cart_unlock_rewards', "color_name TEXT NOT NULL DEFAULT ''");
  safeAddColumn('zenze_cart_unlock_rewards', "reward_source TEXT NOT NULL DEFAULT 'completion'");

  // 28. ZENZE Admin Game Library & Product Game Assignment
  db.exec(`
    CREATE TABLE IF NOT EXISTS zenze_game_library (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      cover_image_url TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT '3D Action Survival',
      engine_key TEXT NOT NULL DEFAULT 'mystery_shuffled',
      engine_ref TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('draft', 'published')) DEFAULT 'draft',
      is_system INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  safeAddColumn('products', 'assigned_game_id INTEGER REFERENCES zenze_game_library(id) ON DELETE SET NULL');
  safeAddColumn('products', "brand TEXT NOT NULL DEFAULT ''");
  safeAddColumn('zenze_game_library', 'is_archived INTEGER NOT NULL DEFAULT 0');
  safeAddColumn('zenze_cart_unlock_runs', "cart_id TEXT NOT NULL DEFAULT ''");
  safeAddColumn('zenze_cart_unlock_runs', 'selected_game_id INTEGER');
  safeAddColumn('zenze_cart_unlock_runs', "selected_game_title TEXT NOT NULL DEFAULT ''");
  safeAddColumn('zenze_cart_unlock_runs', "selected_game_engine_key TEXT NOT NULL DEFAULT 'dino_runner'");
  safeAddColumn('zenze_cart_unlock_runs', "selected_game_engine_ref TEXT NOT NULL DEFAULT ''");
  safeAddColumn('products', 'dino_reward_enabled INTEGER NOT NULL DEFAULT 1');
  safeAddColumn('products', 'dino_discount_700 REAL NOT NULL DEFAULT 70');
  safeAddColumn('products', 'dino_discount_1500 REAL NOT NULL DEFAULT 150');
  safeAddColumn('products', 'dino_discount_2500 REAL NOT NULL DEFAULT 250');
  safeAddColumn('products', 'dino_max_discount REAL');
  safeAddColumn('zenze_cart_unlock_runs', 'dino_score INTEGER NOT NULL DEFAULT 0');
  safeAddColumn('zenze_cart_unlock_runs', 'dino_milestone INTEGER NOT NULL DEFAULT 0');
  safeAddColumn('zenze_cart_unlock_runs', 'dino_elapsed_ms INTEGER NOT NULL DEFAULT 0');
  safeAddColumn('zenze_cart_unlock_runs', 'chance_id INTEGER');
  safeAddColumn('zenze_cart_unlock_runs', 'chance_consumed INTEGER NOT NULL DEFAULT 0');

  // 28b. Cart-Addition-Based Game Chances Ledger (replaces 7-attempt daily limit)
  db.exec(`
    CREATE TABLE IF NOT EXISTS zenze_dino_game_chances (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id TEXT NOT NULL UNIQUE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      session_key TEXT NOT NULL,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      reason TEXT NOT NULL CHECK (reason IN ('cart_add', 'qty_increase')),
      delta_qty INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL CHECK (status IN ('available', 'reserved', 'consumed', 'void')) DEFAULT 'available',
      run_id INTEGER UNIQUE REFERENCES zenze_cart_unlock_runs(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      consumed_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_zdgc_user_status ON zenze_dino_game_chances(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_zdgc_session_status ON zenze_dino_game_chances(session_key, status);
    CREATE INDEX IF NOT EXISTS idx_zdgc_run_id ON zenze_dino_game_chances(run_id);
  `);

  // 29. Consolidated Single Game Table: ZENZE MYSTERY MISSION (Exactly 5 Playable Levels)
  db.exec(`
    CREATE TABLE IF NOT EXISTS zenze_mystery_mission_levels (
      level_number INTEGER PRIMARY KEY CHECK (level_number >= 1 AND level_number <= 5),
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      difficulty_label TEXT NOT NULL,
      difficulty_tier TEXT NOT NULL,
      source_game_id INTEGER NOT NULL DEFAULT 1,
      source_engine_level INTEGER NOT NULL DEFAULT 1,
      story_intro TEXT NOT NULL DEFAULT '',
      story_outro TEXT NOT NULL DEFAULT '',
      inspired_by_json TEXT NOT NULL DEFAULT '[]',
      custom_hints_json TEXT NOT NULL DEFAULT '[]',
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const insertMissionLevel = db.prepare(`
    INSERT OR IGNORE INTO zenze_mystery_mission_levels (
      level_number, title, description, difficulty_label, difficulty_tier,
      source_game_id, source_engine_level, story_intro, story_outro, inspired_by_json, custom_hints_json, is_active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', 1)
  `);
  for (const lvl of MYSTERY_MISSION_LEVELS) {
    insertMissionLevel.run(
      lvl.levelNumber,
      lvl.defaultTitle,
      lvl.defaultDescription,
      lvl.difficultyLabel,
      lvl.difficultyTier,
      lvl.sourceGameId,
      lvl.sourceEngineLevel,
      lvl.storyIntro,
      lvl.storyOutro,
      JSON.stringify(lvl.inspiredByLocations)
    );
  }

  const upsertMysteryGame = db.prepare(`
    INSERT INTO mystery_games (id, slug, title, category, mechanic, variant_key, tagline, rules_summary, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
    ON CONFLICT(id) DO UPDATE SET
      slug = excluded.slug,
      title = excluded.title,
      category = excluded.category,
      mechanic = excluded.mechanic,
      variant_key = excluded.variant_key,
      tagline = excluded.tagline,
      rules_summary = excluded.rules_summary,
      updated_at = datetime('now')
  `);

  const mysteryCountRow = db.prepare(`SELECT COUNT(*) AS cnt FROM mystery_games`).get() as { cnt: number };
  const mystery3dMigrated = db
    .prepare(`SELECT key FROM admin_settings WHERE key = 'zenze_mystery_3d_v2_migrated'`)
    .get();

  if (Number(mysteryCountRow?.cnt || 0) < MYSTERY_GAMES_CATALOG.length || !mystery3dMigrated) {
    for (const g of MYSTERY_GAMES_CATALOG) {
      upsertMysteryGame.run(g.id, g.slug, g.title, g.category, g.mechanic, g.variantKey, g.tagline, g.rulesSummary);
    }
  }

  const mysteryMigrated = db
    .prepare(`SELECT key FROM admin_settings WHERE key = 'zenze_mystery_games_v1_migrated'`)
    .get();
  if (!mysteryMigrated) {
    // Retire all old 9-game tasks_and_games entries and remove uncompleted old challenge instances
    db.prepare(`UPDATE tasks_and_games SET is_active = 0, updated_at = datetime('now') WHERE is_active != 0`).run();
    db.prepare(`DELETE FROM session_challenge_instances WHERE completed_at IS NULL`).run();
    db.prepare(`DELETE FROM tailor_design_challenge_instances WHERE completed_at IS NULL`).run();
    db.prepare(`INSERT OR REPLACE INTO admin_settings (key, value_json) VALUES ('zenze_mystery_games_v1_migrated', ?)`).run(
      JSON.stringify({ migratedAt: new Date().toISOString(), mysteryGamesCount: MYSTERY_GAMES_CATALOG.length })
    );
  }

  // One-time safe consolidation: 50 Mystery Games -> ONE active ZENZE MYSTERY MISSION (5 levels)
  const missionConsolidated = db
    .prepare(`SELECT key FROM admin_settings WHERE key = 'zenze_mystery_mission_v1_migrated'`)
    .get();
  if (!missionConsolidated) {
    db.exec('BEGIN IMMEDIATE');
    try {
      // 1. Back up all 50 original mystery_games records safely
      db.exec(`CREATE TABLE IF NOT EXISTS mystery_games_backup_50 AS SELECT * FROM mystery_games`);

      // 2. Deactivate the 50 separate entries from the active pool (keep rows intact for historical FK integrity)
      db.prepare(`UPDATE mystery_games SET is_active = 0, updated_at = datetime('now')`).run();

      // 3. Create or migrate the single active game record in zenze_game_library
      const existingMission = db
        .prepare(`SELECT id FROM zenze_game_library WHERE slug = ?`)
        .get(MYSTERY_MISSION_SLUG) as { id: number } | undefined;
      const existingVault = db
        .prepare(`SELECT id FROM zenze_game_library WHERE slug = 'zenze-mystery-vault'`)
        .get() as { id: number } | undefined;

      let missionGameId: number;
      if (existingMission) {
        missionGameId = Number(existingMission.id);
        db.prepare(
          `UPDATE zenze_game_library
           SET title = ?, category = ?, engine_key = 'mystery_mission', status = 'published',
               is_system = 1, is_archived = 0, sort_order = 1, updated_at = datetime('now')
           WHERE id = ?`
        ).run(MYSTERY_MISSION_TITLE, MYSTERY_MISSION_DEFAULT_CATEGORY, missionGameId);
      } else if (existingVault) {
        // Migrate zenze-mystery-vault in-place so existing run history keeps its exact foreign reference
        missionGameId = Number(existingVault.id);
        db.prepare(
          `UPDATE zenze_game_library
           SET slug = ?, title = ?, cover_image_url = ?, description = ?,
               category = ?, engine_key = 'mystery_mission', engine_ref = '',
               status = 'published', is_system = 1, is_archived = 0, sort_order = 1,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          MYSTERY_MISSION_SLUG,
          MYSTERY_MISSION_TITLE,
          MYSTERY_MISSION_DEFAULT_COVER,
          MYSTERY_MISSION_DEFAULT_DESCRIPTION,
          MYSTERY_MISSION_DEFAULT_CATEGORY,
          missionGameId
        );
      } else {
        const info = db
          .prepare(
            `INSERT INTO zenze_game_library (
              slug, title, cover_image_url, description, category, engine_key, engine_ref,
              status, is_system, is_archived, sort_order
            ) VALUES (?, ?, ?, ?, ?, 'mystery_mission', '', 'published', 1, 0, 1)`
          )
          .run(
            MYSTERY_MISSION_SLUG,
            MYSTERY_MISSION_TITLE,
            MYSTERY_MISSION_DEFAULT_COVER,
            MYSTERY_MISSION_DEFAULT_DESCRIPTION,
            MYSTERY_MISSION_DEFAULT_CATEGORY
          );
        missionGameId = Number(info.lastInsertRowid);
      }

      // 4. Archive all other library entries so Admin Game Management displays ONLY ZENZE MYSTERY MISSION
      db.prepare(
        `UPDATE zenze_game_library
         SET is_archived = 1, status = 'draft', updated_at = datetime('now')
         WHERE id != ?`
      ).run(missionGameId);

      // 5. Preserve existing eligible product assignments by pointing them to ZENZE MYSTERY MISSION
      db.prepare(
        `UPDATE products
         SET assigned_game_id = ?, updated_at = datetime('now')
         WHERE (tasks_enabled = 1 AND assigned_game_id IS NULL)
            OR (assigned_game_id IS NOT NULL AND assigned_game_id != ?)`
      ).run(missionGameId, missionGameId);

      const backupCountRow = db
        .prepare(`SELECT COUNT(*) AS cnt FROM mystery_games_backup_50`)
        .get() as { cnt: number };

      db.prepare(
        `INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at)
         VALUES ('zenze_mystery_mission_v1_migrated', ?, datetime('now'))`
      ).run(
        JSON.stringify({
          migratedAt: new Date().toISOString(),
          missionGameId,
          backedUpLegacyGames: Number(backupCountRow?.cnt || 0),
          levelsCount: 5,
        })
      );
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        /* ignore */
      }
      throw err;
    }
  }

  // One-time safe integration: restore GRAND MERIDIAN: SOLO SURVIVOR inside Admin -> Game Management
  const gmIntegrated = db
    .prepare(`SELECT key FROM admin_settings WHERE key = 'grand_meridian_integrated_v1'`)
    .get();
  if (!gmIntegrated) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const existingGm = db
        .prepare(
          `SELECT id FROM zenze_game_library
           WHERE slug = 'grand-meridian-solo-survivor' OR engine_key = 'grand_meridian'
           ORDER BY id ASC LIMIT 1`
        )
        .get() as { id: number } | undefined;

      let gmGameId: number;
      if (existingGm) {
        gmGameId = Number(existingGm.id);
        db.prepare(
          `UPDATE zenze_game_library
           SET is_archived = 0,
               status = 'published',
               sort_order = 2,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(gmGameId);
      } else {
        const info = db
          .prepare(
            `INSERT INTO zenze_game_library (
              slug, title, cover_image_url, description, category, engine_key, engine_ref,
              status, is_system, is_archived, sort_order
            ) VALUES (?, ?, ?, ?, ?, 'grand_meridian', '', 'published', 1, 0, 2)`
          )
          .run(
            'grand-meridian-solo-survivor',
            'GRAND MERIDIAN: SOLO SURVIVOR',
            '/challenge-art/world-compass.svg',
            'Full 3D third-person hotel emergency survival mission with cinematic intro, cover-using hostiles, 500 HP, tactical ammo drops, and continuous 7-minute timer.',
            '3D Action Survival'
          );
        gmGameId = Number(info.lastInsertRowid);
      }

      db.prepare(
        `INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at)
         VALUES ('grand_meridian_integrated_v1', ?, datetime('now'))`
      ).run(
        JSON.stringify({
          migratedAt: new Date().toISOString(),
          grandMeridianGameId: gmGameId,
        })
      );
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        /* ignore */
      }
      throw err;
    }
  }

  // One-time safe integration: register SURVIVAL SPRINT (Hardcore 3D) inside Admin -> Game Management
  const ssIntegrated = db
    .prepare(`SELECT key FROM admin_settings WHERE key = 'survival_sprint_integrated_v1'`)
    .get();
  if (!ssIntegrated) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const existingSs = db
        .prepare(
          `SELECT id FROM zenze_game_library
           WHERE slug = 'survival-sprint' OR engine_key = 'survival_sprint'
           ORDER BY id ASC LIMIT 1`
        )
        .get() as { id: number } | undefined;

      let ssGameId: number;
      if (existingSs) {
        ssGameId = Number(existingSs.id);
        db.prepare(
          `UPDATE zenze_game_library
           SET is_archived = 0,
               status = 'published',
               sort_order = 3,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(ssGameId);
      } else {
        const info = db
          .prepare(
            `INSERT INTO zenze_game_library (
              slug, title, cover_image_url, description, category, engine_key, engine_ref,
              status, is_system, is_archived, sort_order
            ) VALUES (?, ?, ?, ?, ?, 'survival_sprint', '', 'published', 1, 0, 3)`
          )
          .run(
            'survival-sprint',
            'SURVIVAL SPRINT',
            '/challenge-art/world-labyrinth.svg',
            'Hardcore 3D third-person survival gauntlet across 50 progressively harder levels. One life, no pause, exact 7-minute timer, 5 stages, 5 hidden relics, and final door-code escape.',
            '3D Hardcore Survival'
          );
        ssGameId = Number(info.lastInsertRowid);
      }

      db.prepare(
        `INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at)
         VALUES ('survival_sprint_integrated_v1', ?, datetime('now'))`
      ).run(
        JSON.stringify({
          migratedAt: new Date().toISOString(),
          survivalSprintGameId: ssGameId,
          levelsCount: 50,
        })
      );
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        /* ignore */
      }
      throw err;
    }
  }

  // One-time safe migration: replace all previous games with ONE active game: ZENZE DINO RUNNER
  const dinoOnlyMigrated = db
    .prepare(`SELECT key FROM admin_settings WHERE key = 'zenze_dino_runner_only_v1'`)
    .get();
  if (!dinoOnlyMigrated) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const DINO_SLUG = 'zenze-dino-runner';
      const DINO_TITLE = 'ZENZE DINO RUNNER';
      const DINO_DESC =
        'Premium 3D endless-running dinosaur game with 5 dynamic difficulty tiers (Easy → Very Extreme Hard) and non-cumulative milestone rewards at scores 700, 1500, and 2500.';
      const DINO_CATEGORY = '3D Endless Runner';
      const DINO_COVER = '/challenge-art/world-compass.svg';

      const existingDino = db
        .prepare(
          `SELECT id FROM zenze_game_library
           WHERE slug = ? OR engine_key = 'dino_runner'
           ORDER BY id ASC LIMIT 1`
        )
        .get(DINO_SLUG) as { id: number } | undefined;

      let dinoGameId: number;
      if (existingDino) {
        dinoGameId = Number(existingDino.id);
        db.prepare(
          `UPDATE zenze_game_library
           SET slug = ?, title = ?, cover_image_url = ?, description = ?,
               category = ?, engine_key = 'dino_runner', engine_ref = '',
               status = 'published', is_system = 1, is_archived = 0, sort_order = 1,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(DINO_SLUG, DINO_TITLE, DINO_COVER, DINO_DESC, DINO_CATEGORY, dinoGameId);
      } else {
        const info = db
          .prepare(
            `INSERT INTO zenze_game_library (
              slug, title, cover_image_url, description, category, engine_key, engine_ref,
              status, is_system, is_archived, sort_order
            ) VALUES (?, ?, ?, ?, ?, 'dino_runner', '', 'published', 1, 0, 1)`
          )
          .run(DINO_SLUG, DINO_TITLE, DINO_COVER, DINO_DESC, DINO_CATEGORY);
        dinoGameId = Number(info.lastInsertRowid);
      }

      // Archive and unpublish all obsolete games so Admin & Customers see ONLY ZENZE DINO RUNNER
      db.prepare(
        `UPDATE zenze_game_library
         SET is_archived = 1, status = 'draft', updated_at = datetime('now')
         WHERE id != ?`
      ).run(dinoGameId);

      // Reassign eligible products referencing old games (or unassigned with tasks_enabled=1) to ZENZE DINO RUNNER
      db.prepare(
        `UPDATE products
         SET assigned_game_id = ?, updated_at = datetime('now')
         WHERE (tasks_enabled = 1 AND assigned_game_id IS NULL)
            OR (assigned_game_id IS NOT NULL AND assigned_game_id != ?)`
      ).run(dinoGameId, dinoGameId);

      // Keep dino_reward_enabled synchronized with existing tasks_enabled flag
      db.prepare(
        `UPDATE products
         SET dino_reward_enabled = CASE WHEN COALESCE(tasks_enabled, 0) = 1 THEN 1 ELSE 0 END,
             dino_discount_700 = CASE WHEN COALESCE(dino_discount_700, 0) <= 0 THEN 70 ELSE dino_discount_700 END,
             dino_discount_1500 = CASE WHEN COALESCE(dino_discount_1500, 0) <= 0 THEN 150 ELSE dino_discount_1500 END,
             dino_discount_2500 = CASE WHEN COALESCE(dino_discount_2500, 0) <= 0 THEN 250 ELSE dino_discount_2500 END,
             dino_max_discount = CASE WHEN dino_max_discount IS NULL THEN 250 ELSE dino_max_discount END`
      ).run();

      // Clear any stale daily game assignments pointing to archived old games
      db.prepare(
        `UPDATE zenze_daily_game_assignments
         SET game_id = ?
         WHERE game_id != ?`
      ).run(dinoGameId, dinoGameId);

      db.prepare(
        `INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at)
         VALUES ('zenze_dino_runner_only_v1', ?, datetime('now'))`
      ).run(
        JSON.stringify({
          migratedAt: new Date().toISOString(),
          dinoGameId,
          title: DINO_TITLE,
          engineKey: 'dino_runner',
        })
      );
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        /* ignore */
      }
      throw err;
    }
  }

  if (!mystery3dMigrated) {
    // Clean any uncompleted 2D mystery assignments so customers get connected 5-chapter 3D mystery worlds
    db.prepare(
      `DELETE FROM customer_mystery_level_states
       WHERE EXISTS (
         SELECT 1 FROM customer_mystery_assignments cma
         WHERE cma.session_key = customer_mystery_level_states.session_key
           AND cma.target_type = customer_mystery_level_states.target_type
           AND cma.target_id = customer_mystery_level_states.target_id
           AND cma.unlocked_special_price = 0
       )`
    ).run();
    db.prepare(`DELETE FROM customer_mystery_assignments WHERE unlocked_special_price = 0`).run();
    db.prepare(`INSERT OR REPLACE INTO admin_settings (key, value_json) VALUES ('zenze_mystery_3d_v2_migrated', ?)`).run(
      JSON.stringify({ migratedAt: new Date().toISOString(), engine: 'threejs-3d', mysteryGamesCount: MYSTERY_GAMES_CATALOG.length })
    );
  }

  const mystery50LocsMigrated = db
    .prepare(`SELECT key FROM admin_settings WHERE key = 'zenze_mystery_50_locations_v3_migrated'`)
    .get();
  if (!mystery50LocsMigrated) {
    for (const g of MYSTERY_GAMES_CATALOG) {
      upsertMysteryGame.run(g.id, g.slug, g.title, g.category, g.mechanic, g.variantKey, g.tagline, g.rulesSummary);
    }
    db.prepare(`INSERT OR REPLACE INTO admin_settings (key, value_json) VALUES ('zenze_mystery_50_locations_v3_migrated', ?)`).run(
      JSON.stringify({ migratedAt: new Date().toISOString(), locationsCount: MYSTERY_GAMES_CATALOG.length })
    );
  }

  initPreRequestSchema();

  // Production read/query performance indexes
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_products_type_pub_trend ON products(product_type, is_published, is_trending DESC);
    CREATE INDEX IF NOT EXISTS idx_products_category_pub ON products(category_id, is_published);
    CREATE INDEX IF NOT EXISTS idx_product_images_prod_sort ON product_images(product_id, is_primary DESC, sort_order ASC);
    CREATE INDEX IF NOT EXISTS idx_product_variants_prod_enabled ON product_variants(product_id, is_enabled, sort_order ASC);
    CREATE INDEX IF NOT EXISTS idx_variant_images_var_sort ON variant_images(variant_id, is_primary DESC, sort_order ASC);
    CREATE INDEX IF NOT EXISTS idx_orders_user_created ON orders(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders(order_status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
    CREATE INDEX IF NOT EXISTS idx_order_history_order_id ON order_status_history(order_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_product_reviews_prod_mod ON product_reviews(product_id, moderation_status);
  `);
}

function seedProducts(): void {
  const cats = db.prepare(`SELECT id, slug FROM categories`).all() as Array<{ id: number; slug: string }>;
  const catMap = new Map(cats.map((c) => [c.slug, c.id]));

  const imgCrimson = '/src/assets/images/dress_crimson_anarkali_1796290088819.jpg';
  const imgEmerald = '/src/assets/images/dress_emerald_lehenga_1796290088714.jpg';
  const imgObsidian = '/src/assets/images/dress_obsidian_midi_1796290088558.jpg';
  const imgIvory = '/src/assets/images/dress_ivory_bandhgala_1796290088754.jpg';
  const imgCobalt = '/src/assets/images/dress_cobalt_draped_gown_1796290089178.jpg';

  const insertProd = db.prepare(`
    INSERT INTO products (
      slug, product_code, name, product_type, category_id, collection_name, description,
      is_published, is_trending, is_new_arrival,
      fabric_name, fabric_composition, fabric_quality, dress_material,
      dress_length, neck_design, sleeve_type, sleeve_length, fit_type, pattern,
      shoulder_details, waist_details, lining_details, embroidery_details,
      customization_options_json, washing_instructions, country_of_origin,
      preparation_or_stitching_time, return_policy, advance_percentage
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'India', ?, ?, ?)
  `);

  const insertPricing = db.prepare(`
    INSERT INTO product_pricing (
      product_id, dress_cost, fabric_cost, stitching_cost, design_cost,
      embroidery_cost, customization_cost, additional_material_cost,
      packaging_expense, delivery_expense, other_expenses, company_commission,
      gst_rate, gst_mode, gst_amount,
      selling_price, discount_type, discount_value, tax_type, tax_value,
      override_packaging_charge, override_delivery_charge, override_convenience_charge, override_urgent_stitching_charge
    ) VALUES (?, 150, 0, 0, 0, 0, 0, 0, 50, 50, 0, 50, 0, 'exclusive', 0, 499, 'none', 0, 'global', 0, 0, 0, 0, 0)
  `);

  const insertProdImg = db.prepare(
    `INSERT INTO product_images (product_id, image_url, alt_text, sort_order, is_primary) VALUES (?, ?, ?, ?, ?)`
  );
  const insertVariant = db.prepare(
    `INSERT INTO product_variants (product_id, color_name, color_hex, price_adjustment, is_enabled, sort_order) VALUES (?, ?, ?, ?, 1, ?)`
  );
  const insertVarImg = db.prepare(
    `INSERT INTO variant_images (variant_id, image_url, sort_order, is_primary) VALUES (?, ?, ?, ?)`
  );
  const insertInv = db.prepare(
    `INSERT INTO inventory (product_id, variant_id, size_code, stock_qty, sku) VALUES (?, ?, ?, ?, ?)`
  );

  // 1. Ready-to-Ship: Zari Silk Anarkali Dress
  const p1 = Number(
    insertProd.run(
      'royal-zari-silk-anarkali',
      'ZKP-SEED-0001',
      'Zari Embroidered Pure Silk Anarkali',
      'ready_to_ship',
      catMap.get('anarkali-festive') || 1,
      'ZENZE Festive Edit',
      'Floor-grazing pure silk Anarkali with delicate antique zari borders along the round neckline, fitted bodice, and flared hem. Crafted for effortless movement and timeless evening elegance.',
      1,
      1,
      'Mulberry Chanderi Silk',
      '100% Pure Mulberry Silk',
      'Grade A · 110 GSM',
      'Pure Silk with Mulmul Lining',
      '56 inches (Floor Length)',
      'Sculpted Jewel Neckline',
      'Full Fitted Sleeves',
      '23 inches',
      'Flared Empire Silhouette',
      'Hand-guided Zari Border',
      'Structured Natural Shoulder',
      'High Empire Seam',
      'Breathable Soft Cotton Mulmul',
      'Antique metallic zari border embroidery on yoke, cuffs, and hemline.',
      '[]',
      'Professional dry clean only. Steam on low heat from reverse.',
      'Ships within 48 hours',
      'Customers can request a return within 3 days from the date of delivery. Return requests submitted after 3 days will not be accepted.',
      30
    ).lastInsertRowid
  );
  insertPricing.run(p1);
  insertProdImg.run(p1, imgCrimson, 'Crimson Zari Silk Anarkali', 0, 1);
  insertProdImg.run(p1, imgCobalt, 'Royal Cobalt Silk Variation', 1, 0);

  const p1v1 = Number(insertVariant.run(p1, 'Crimson Red', '#8C1D2F', 0, 0).lastInsertRowid);
  insertVarImg.run(p1v1, imgCrimson, 0, 1);
  for (const [sz, qty] of [['XS', 4], ['S', 8], ['M', 10], ['L', 7], ['XL', 5], ['XXL', 2]] as const) {
    insertInv.run(p1, p1v1, sz, qty, `ZK-ANR-CRM-${sz}`);
  }
  const p1v2 = Number(insertVariant.run(p1, 'Royal Cobalt', '#1E3A8A', 300, 1).lastInsertRowid);
  insertVarImg.run(p1v2, imgCobalt, 0, 1);
  for (const [sz, qty] of [['XS', 2], ['S', 5], ['M', 6], ['L', 4], ['XL', 3]] as const) {
    insertInv.run(p1, p1v2, sz, qty, `ZK-ANR-CBL-${sz}`);
  }

  // 2. Custom-Stitching: Emerald Heirloom Lehenga Set
  const p2 = Number(
    insertProd.run(
      'emerald-heirloom-bridal-lehenga',
      'ZKP-SEED-0002',
      'Emerald Heirloom Raw Silk Lehenga',
      'custom_stitching',
      catMap.get('bridal-lehengas') || 2,
      'ZENZE Bespoke Couture',
      'Made-to-order raw silk lehenga ensemble tailored to your exact waist, length, and blouse proportions. Features intricate tonal gold threadwork across sweeping kalis and a bordered silk dupatta.',
      1,
      1,
      'Matka Raw Silk',
      '100% Handloom Raw Silk',
      'Couture Heavyweight · 180 GSM',
      'Raw Silk with Satin & Can-Can Lining',
      'Custom 40–45 inches',
      'Sweetheart / V-Plunge Customizable',
      'Elbow Sleeves (Customizable)',
      '10.5 inches (Adjustable)',
      'Custom Tailored A-Line Kali',
      'Geometric & Botanical Threadwork',
      'Soft Fitted Blouse Shoulder',
      'Structured High-Waist Band with Drawstring & Side Zip',
      'Double Crepe + Optional Can-Can Layer',
      'Dense antique gold zardosi and resham thread embroidery across 16 kalis.',
      JSON.stringify(['Neckline depth & shape', 'Sleeve length (Sleeveless / Elbow / Full)', 'Blouse length & back tie style', 'Skirt flare & Can-Can volume']),
      'Dry clean only. Store folded in unbleached muslin garment bag.',
      '12–14 business days custom stitching',
      'Customers can request a return within 3 days from the date of delivery. Return requests submitted after 3 days will not be accepted.',
      30
    ).lastInsertRowid
  );
  insertPricing.run(p2);
  insertProdImg.run(p2, imgEmerald, 'Emerald Heirloom Raw Silk Lehenga', 0, 1);

  const p2v1 = Number(insertVariant.run(p2, 'Emerald Green', '#0F5132', 0, 0).lastInsertRowid);
  insertVarImg.run(p2v1, imgEmerald, 0, 1);
  for (const sz of ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Custom']) {
    insertInv.run(p2, p2v1, sz, 99, `ZK-LEH-EMR-${sz}`);
  }
  const p2v2 = Number(insertVariant.run(p2, 'Crimson Heritage', '#8C1D2F', 500, 1).lastInsertRowid);
  insertVarImg.run(p2v2, imgCrimson, 0, 1);
  for (const sz of ['XS', 'S', 'M', 'L', 'XL', 'Custom']) {
    insertInv.run(p2, p2v2, sz, 99, `ZK-LEH-CRM-${sz}`);
  }

  // 3. Ready-to-Ship: Obsidian Pleated Wrap Midi Dress
  const p3 = Number(
    insertProd.run(
      'obsidian-pleated-wrap-midi',
      'ZKP-SEED-0003',
      'Obsidian Architectural Wrap Midi Dress',
      'ready_to_ship',
      catMap.get('tailored-evening') || 3,
      'ZENZE Contemporary',
      'Precision-tailored black crepe midi dress combining sharp blazer lapels with an asymmetric sunray-pleated skirt panel. Designed for boardroom-to-evening versatility.',
      1,
      0,
      'Japanese Triacetate Crepe',
      '78% Triacetate, 22% Polyester',
      'Wrinkle-Resistant Drape · 210 GSM',
      'Tailored Suiting Crepe',
      '47 inches (Mid-Calf)',
      'Notched Tailored Lapel',
      'Full Slim Sleeves',
      '23.5 inches',
      'Structured Wrap Fit',
      'Solid Architectural Knife Pleats',
      'Lightly Padded Tailored Shoulder',
      'Asymmetric Cinched Wrap Waist',
      'Silky Bemberg Cupro Lining',
      'Minimalist metallic bar clasp at waist.',
      '[]',
      'Dry clean recommended or gentle cold hand wash.',
      'Ships within 24 hours',
      'Customers can request a return within 3 days from the date of delivery. Return requests submitted after 3 days will not be accepted.',
      25
    ).lastInsertRowid
  );
  insertPricing.run(p3);
  insertProdImg.run(p3, imgObsidian, 'Obsidian Wrap Midi Dress', 0, 1);

  const p3v1 = Number(insertVariant.run(p3, 'Obsidian Black', '#141413', 0, 0).lastInsertRowid);
  insertVarImg.run(p3v1, imgObsidian, 0, 1);
  for (const [sz, qty] of [['XS', 6], ['S', 12], ['M', 14], ['L', 9], ['XL', 4]] as const) {
    insertInv.run(p3, p3v1, sz, qty, `ZK-WRP-OBS-${sz}`);
  }
  const p3v2 = Number(insertVariant.run(p3, 'Royal Cobalt', '#1E3A8A', 200, 1).lastInsertRowid);
  insertVarImg.run(p3v2, imgCobalt, 0, 1);
  for (const [sz, qty] of [['S', 4], ['M', 6], ['L', 3]] as const) {
    insertInv.run(p3, p3v2, sz, qty, `ZK-WRP-CBL-${sz}`);
  }

  // 4. Custom-Stitching: Ivory Raw Silk Mens Bandhgala
  const p4 = Number(
    insertProd.run(
      'ivory-raw-silk-bandhgala',
      'ZKP-SEED-0004',
      'Ivory Raw Silk Tailored Bandhgala Set',
      'custom_stitching',
      catMap.get('mens-bandhgala') || 4,
      'ZENZE Mens',
      'Bespoke two-piece ivory raw silk Bandhgala jacket paired with crisp tapered trousers. Finished with tonal thread embroidery along the mandarin collar, placket, and cuffs.',
      1,
      1,
      'Tussar Raw Silk',
      '100% Pure Tussar Silk',
      'Structured Menswear Weave · 220 GSM',
      'Raw Silk with Viscose Jacquard Lining',
      'Custom Jacket & Trouser Length',
      'Structured Mandarin Bandhgala Collar',
      'Tailored Two-Piece Set-In Sleeve',
      'Custom 24–26 inches',
      'Bespoke Contoured Menswear Fit',
      'Subtle Tonal Resham Embroidery',
      'Hand-canvassed Savile-inspired Shoulder',
      'Tailored Tapered Waist',
      'Breathable Monogram Jacquard Viscose',
      'Tonal ivory silk thread motif along collar, chest border, and cuffs.',
      JSON.stringify(['Collar height (1.25" / 1.5")', 'Button finish (Ivory / Antique Brass)', 'Trouser pleat preference', 'Custom chest & shoulder slope']),
      'Dry clean only. Hang on wide wooden jacket hanger.',
      '10–12 business days bespoke tailoring',
      'Includes 1 complimentary local or courier fit refinement.',
      35
    ).lastInsertRowid
  );
  insertPricing.run(p4);
  insertProdImg.run(p4, imgIvory, 'Ivory Raw Silk Mens Bandhgala', 0, 1);

  const p4v1 = Number(insertVariant.run(p4, 'Warm Ivory', '#EAE4D7', 0, 0).lastInsertRowid);
  insertVarImg.run(p4v1, imgIvory, 0, 1);
  for (const sz of ['S', 'M', 'L', 'XL', 'XXL', 'Custom']) {
    insertInv.run(p4, p4v1, sz, 99, `ZK-BHG-IVR-${sz}`);
  }
  const p4v2 = Number(insertVariant.run(p4, 'Obsidian Black', '#141413', 400, 1).lastInsertRowid);
  insertVarImg.run(p4v2, imgObsidian, 0, 1);
  for (const sz of ['M', 'L', 'XL', 'Custom']) {
    insertInv.run(p4, p4v2, sz, 99, `ZK-BHG-OBS-${sz}`);
  }

  // 5. Custom-Stitching: Royal Cobalt Draped Saree Gown
  const p5 = Number(
    insertProd.run(
      'cobalt-draped-silk-saree-gown',
      'ZKP-SEED-0005',
      'Royal Cobalt Sculpted Draped Saree Gown',
      'custom_stitching',
      catMap.get('draped-saree-gowns') || 5,
      'ZENZE Signature Drape',
      'Pre-pleated couture saree-gown in luminous royal cobalt silk satin with metallic hand-beaded shoulder accents and a cascading floor-length pallu.',
      1,
      1,
      'Luminous Silk Satin',
      '100% Pure Crepe-Back Silk Satin',
      'Fluid Couture Drape · 140 GSM',
      'Silk Satin with Soft Stretch Lining',
      'Custom 56–62 inches (Heel-adjusted)',
      'Draped Asymmetric Boat Neck',
      'Sleeveless Sculpted Cap Shoulder',
      'Sleeveless / Custom Add-on Sleeve',
      'Contoured Bodice with Draped Skirt',
      'Precision Micro-Pleated Pallu',
      'Hand-beaded Botanical Shoulder Cap',
      'Gathered Ruched Cummerbund Waistband',
      'Soft Matte Crepe Lining',
      'Hand-embroidered silver & champagne cutdana shoulder motif.',
      JSON.stringify(['Heel height for exact floor sweep', 'Optional sheer cape or full sleeves', 'Pallu drape side (Left / Right)', 'Side slit height preference']),
      'Professional dry clean only.',
      '8–10 business days custom tailoring',
      'Complimentary hem adjustment prior to dispatch.',
      25
    ).lastInsertRowid
  );
  insertPricing.run(p5);
  insertProdImg.run(p5, imgCobalt, 'Royal Cobalt Draped Saree Gown', 0, 1);

  const p5v1 = Number(insertVariant.run(p5, 'Royal Cobalt', '#1E3A8A', 0, 0).lastInsertRowid);
  insertVarImg.run(p5v1, imgCobalt, 0, 1);
  for (const sz of ['XS', 'S', 'M', 'L', 'XL', 'Custom']) {
    insertInv.run(p5, p5v1, sz, 99, `ZK-DRP-CBL-${sz}`);
  }
  const p5v2 = Number(insertVariant.run(p5, 'Crimson Silk', '#8C1D2F', 0, 1).lastInsertRowid);
  insertVarImg.run(p5v2, imgCrimson, 0, 1);
  for (const sz of ['XS', 'S', 'M', 'L', 'Custom']) {
    insertInv.run(p5, p5v2, sz, 99, `ZK-DRP-CRM-${sz}`);
  }
  const p5v3 = Number(insertVariant.run(p5, 'Emerald Silk', '#0F5132', 200, 2).lastInsertRowid);
  insertVarImg.run(p5v3, imgEmerald, 0, 1);
  for (const sz of ['S', 'M', 'L', 'Custom']) {
    insertInv.run(p5, p5v3, sz, 99, `ZK-DRP-EMR-${sz}`);
  }
}

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import { db, UPLOAD_ROOT } from './db.ts';
import { optionalAuth, requireAdmin, requireAuth, type AuthenticatedRequest } from './auth.ts';
import { slugify } from './catalog.ts';
import { generateUniqueProductCode, logBusinessAudit } from './business.ts';
import { buildManualWhatsAppUrl, getWhatsAppConfigStatus } from './whatsapp.ts';
import {
  handleDirectBinaryUpload,
  handleLegacyBase64ImageUpload,
  recordMediaAttachmentSafe,
} from './mediaUploadEngine.ts';
import {
  PRE_REQUEST_STATUS_LABELS,
  type AdminPreRequest,
  type CustomerPreRequest,
  type PreRequestCatalogItem,
  type PreRequestCategory,
  type PreRequestGender,
  type PreRequestNotificationLog,
  type PreRequestProviderStatus,
  type PreRequestStatus,
} from '../shared/preRequest.ts';

const VALID_GENDERS = new Set<PreRequestGender>(['girls', 'boys']);
const VALID_STATUSES = new Set<PreRequestStatus>([
  'pending',
  'sourcing',
  'available',
  'not_available',
]);

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_UPLOAD_COUNT = 6;

const uploadRateBucket = new Map<string, { count: number; resetAt: number }>();

function checkUploadRateLimit(ip: string): boolean {
  const key = ip || 'unknown';
  const now = Date.now();
  const existing = uploadRateBucket.get(key);
  if (!existing || existing.resetAt <= now) {
    uploadRateBucket.set(key, { count: 1, resetAt: now + 10 * 60 * 1000 });
    return true;
  }
  if (existing.count >= 30) {
    return false;
  }
  existing.count += 1;
  return true;
}

function normalizeGender(raw: unknown): PreRequestGender | null {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'girls' || val === 'girl' || val === 'womens') return 'girls';
  if (val === 'boys' || val === 'boy' || val === 'mens') return 'boys';
  return null;
}

function normalizeStatus(raw: unknown): PreRequestStatus | null {
  const val = String(raw || '').trim().toLowerCase().replace(/\s+/g, '_');
  if (VALID_STATUSES.has(val as PreRequestStatus)) {
    return val as PreRequestStatus;
  }
  return null;
}

function normalizePhoneDigits(raw: string): string {
  return String(raw || '').replace(/[^\d]/g, '');
}

function isValidPhone(raw: string): boolean {
  const digits = normalizePhoneDigits(raw);
  return digits.length >= 10 && digits.length <= 15;
}

function normalizePhoneForMatch(raw: string): string {
  const digits = normalizePhoneDigits(raw);
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function isSafePreRequestImageUrl(url: string): boolean {
  const clean = String(url || '').trim();
  if (!clean) return false;
  if (clean.includes('..') || clean.includes('\\')) return false;
  if (clean.startsWith('/uploads/') || clean.startsWith('/pre-request/') || clean.startsWith('/src/assets/images/')) {
    return true;
  }
  try {
    const parsed = new URL(clean);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function matchesImageMagicBytes(buffer: Buffer, mime: string): boolean {
  if (buffer.length < 12) return false;
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mime === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mime === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function safeUnlinkUploadedFile(imageUrl: string): void {
  const clean = String(imageUrl || '').trim();
  if (!clean.startsWith('/uploads/') || clean.includes('..')) return;
  const countInCatalog = (
    db.prepare(`SELECT COUNT(*) AS c FROM pre_request_catalog WHERE image_url = ?`).get(clean) as {
      c: number;
    }
  ).c;
  const countInProducts = (
    db.prepare(`SELECT COUNT(*) AS c FROM product_images WHERE image_url = ?`).get(clean) as {
      c: number;
    }
  ).c;
  const countInRequests = (
    db
      .prepare(`SELECT COUNT(*) AS c FROM pre_request_submissions WHERE reference_images_json LIKE ?`)
      .get(`%${clean}%`) as { c: number }
  ).c;
  if (countInCatalog > 0 || countInProducts > 0 || countInRequests > 0) return;

  const fileName = path.basename(clean);
  const resolved = path.resolve(UPLOAD_ROOT, fileName);
  if (!resolved.startsWith(UPLOAD_ROOT + path.sep)) return;
  try {
    if (fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
  } catch {
    // non-fatal cleanup failure
  }
}

function getProviderStatus(): PreRequestProviderStatus {
  const wa = getWhatsAppConfigStatus();
  const smsConfigured = Boolean(
    (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER) ||
      (process.env.FAST2SMS_API_KEY || '').trim()
  );
  const summary = wa.isConfigured
    ? 'WhatsApp Business Cloud API is configured for automated customer updates.'
    : smsConfigured
      ? 'SMS API is configured, but automated Pre-Request updates use manual WhatsApp or Call contact.'
      : 'No WhatsApp or SMS API is configured on the server. Use manual WhatsApp or Call contact below; statuses also update live inside the customer account.';
  return {
    whatsappApiConfigured: wa.isConfigured,
    smsApiConfigured: smsConfigured,
    summary,
  };
}

function buildPreRequestMessage(reqRow: Record<string, unknown>, overrideNote?: string): string {
  const code = String(reqRow.request_code || '');
  const name = String(reqRow.customer_name || 'Customer');
  const dressName = String(reqRow.dress_name || 'your requested dress');
  const status = (normalizeStatus(reqRow.status) || 'pending') as PreRequestStatus;
  const label = PRE_REQUEST_STATUS_LABELS[status];
  const price = reqRow.sourced_price !== null && reqRow.sourced_price !== undefined ? Number(reqRow.sourced_price) : null;
  const details = String(reqRow.sourced_details || '').trim();
  const linkedSlug = String(reqRow.linked_product_slug || '').trim();

  const lines = [
    `Hello ${name}, update on your ZENZE Pre-Request ${code}:`,
    `Dress: ${dressName}`,
    `Status: ${label}`,
  ];
  if (status === 'available' && price !== null && Number.isFinite(price) && price > 0) {
    lines.push(`Price: Rs. ${Math.round(price).toLocaleString('en-IN')}`);
  }
  if (details) {
    lines.push(`Details: ${details}`);
  }
  if (linkedSlug) {
    lines.push(`View in Ready-Made on ZENZE: /product/${linkedSlug}`);
  }
  if (overrideNote && overrideNote.trim()) {
    lines.push(overrideNote.trim());
  }
  if (status === 'pending') {
    lines.push('Our sourcing team will respond within 24 hours.');
  }
  return lines.join('\n');
}

function parseReferenceImages(raw: unknown): string[] {
  if (!raw) return [];
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((u) => String(u || '').trim())
      .filter((u) => isSafePreRequestImageUrl(u))
      .slice(0, MAX_UPLOAD_COUNT);
  } catch {
    return [];
  }
}

function mapCategoryRow(row: Record<string, unknown>): PreRequestCategory {
  return {
    id: Number(row.id),
    gender: normalizeGender(row.gender) || 'girls',
    name: String(row.name || ''),
    slug: String(row.slug || ''),
    displayOrder: Number(row.display_order || 0),
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

function mapCatalogRow(row: Record<string, unknown>): PreRequestCatalogItem {
  return {
    id: Number(row.id),
    gender: normalizeGender(row.gender) || 'girls',
    categoryId: row.category_id === null || row.category_id === undefined ? null : Number(row.category_id),
    categoryName: String(row.category_name || 'General'),
    name: String(row.name || ''),
    imageUrl: String(row.image_url || ''),
    description: String(row.description || ''),
    isActive: Boolean(row.is_active),
    isSample: Boolean(row.is_sample),
    displayOrder: Number(row.display_order || 0),
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

function mapNotificationLog(row: Record<string, unknown>): PreRequestNotificationLog {
  return {
    id: Number(row.id),
    requestId: Number(row.request_id),
    channel: String(row.channel || 'in_account') as PreRequestNotificationLog['channel'],
    status: String(row.status || 'logged_manual') as PreRequestNotificationLog['status'],
    messageBody: String(row.message_body || ''),
    recipientPhone: String(row.recipient_phone || ''),
    errorDetail: String(row.error_detail || ''),
    createdBy: String(row.created_by || ''),
    createdAt: String(row.created_at || ''),
  };
}

function mapCustomerRequestRow(row: Record<string, unknown>): CustomerPreRequest {
  return {
    id: Number(row.id),
    requestCode: String(row.request_code || ''),
    gender: normalizeGender(row.gender) || 'girls',
    requestType: String(row.request_type) === 'custom_upload' ? 'custom_upload' : 'catalog',
    catalogItemId:
      row.catalog_item_id === null || row.catalog_item_id === undefined ? null : Number(row.catalog_item_id),
    dressName: String(row.dress_name || ''),
    message: String(row.message || ''),
    referenceImages: parseReferenceImages(row.reference_images_json),
    customerName: String(row.customer_name || ''),
    customerPhone: String(row.customer_phone || ''),
    status: normalizeStatus(row.status) || 'pending',
    sourcedPrice:
      row.sourced_price === null || row.sourced_price === undefined ? null : Number(row.sourced_price),
    sourcedDetails: String(row.sourced_details || ''),
    linkedProductId:
      row.linked_product_id === null || row.linked_product_id === undefined ? null : Number(row.linked_product_id),
    linkedProductSlug: String(row.linked_product_slug || ''),
    linkedProductName: String(row.linked_product_name || ''),
    responseDeadlineAt: String(row.response_deadline_at || ''),
    notificationStatus: String(row.notification_status || 'pending') as CustomerPreRequest['notificationStatus'],
    lastNotifiedAt: row.last_notified_at ? String(row.last_notified_at) : null,
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

function mapAdminRequestRow(row: Record<string, unknown>): AdminPreRequest {
  const base = mapCustomerRequestRow(row);
  const msg = buildPreRequestMessage(row);
  const logs = db
    .prepare(`SELECT * FROM pre_request_notification_logs WHERE request_id = ? ORDER BY id DESC`)
    .all(base.id) as Array<Record<string, unknown>>;
  const digits = normalizePhoneDigits(base.customerPhone);
  return {
    ...base,
    userId: row.user_id === null || row.user_id === undefined ? null : Number(row.user_id),
    adminNotes: String(row.admin_notes || ''),
    notificationChannel: String(row.notification_channel || ''),
    notificationDetail: String(row.notification_detail || ''),
    manualWhatsAppUrl: buildManualWhatsAppUrl(base.customerPhone, msg),
    manualCallUrl: digits ? `tel:${digits.length === 10 ? `+91${digits}` : `+${digits}`}` : '',
    notificationLogs: logs.map(mapNotificationLog),
  };
}

function generateRequestCode(gender: PreRequestGender): string {
  const prefix = gender === 'boys' ? 'PRB' : 'PRG';
  const year = new Date().getFullYear();
  const token = crypto.randomBytes(2).toString('hex').toUpperCase();
  const count = (db.prepare(`SELECT COUNT(*) AS c FROM pre_request_submissions`).get() as { c: number }).c + 1;
  return `${prefix}-${year}-${String(count).padStart(4, '0')}-${token}`;
}

export function initPreRequestSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pre_request_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gender TEXT NOT NULL CHECK (gender IN ('girls', 'boys')),
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      display_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (gender, slug)
    );

    CREATE TABLE IF NOT EXISTS pre_request_catalog (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gender TEXT NOT NULL CHECK (gender IN ('girls', 'boys')),
      category_id INTEGER REFERENCES pre_request_categories(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      image_url TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      is_sample INTEGER NOT NULL DEFAULT 0,
      display_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS pre_request_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_code TEXT NOT NULL UNIQUE,
      gender TEXT NOT NULL CHECK (gender IN ('girls', 'boys')),
      request_type TEXT NOT NULL CHECK (request_type IN ('catalog', 'custom_upload')),
      catalog_item_id INTEGER REFERENCES pre_request_catalog(id) ON DELETE SET NULL,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      customer_phone_match TEXT NOT NULL DEFAULT '',
      dress_name TEXT NOT NULL,
      message TEXT NOT NULL DEFAULT '',
      reference_images_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL CHECK (status IN ('pending', 'sourcing', 'available', 'not_available')) DEFAULT 'pending',
      admin_notes TEXT NOT NULL DEFAULT '',
      sourced_price REAL,
      sourced_details TEXT NOT NULL DEFAULT '',
      linked_product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      linked_product_slug TEXT NOT NULL DEFAULT '',
      linked_product_name TEXT NOT NULL DEFAULT '',
      response_deadline_at TEXT NOT NULL,
      notification_status TEXT NOT NULL CHECK (notification_status IN ('pending', 'sent', 'manual_required', 'failed')) DEFAULT 'pending',
      notification_channel TEXT NOT NULL DEFAULT '',
      notification_detail TEXT NOT NULL DEFAULT '',
      last_notified_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS pre_request_notification_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL REFERENCES pre_request_submissions(id) ON DELETE CASCADE,
      channel TEXT NOT NULL CHECK (channel IN ('whatsapp_api', 'sms_api', 'manual_whatsapp', 'manual_call', 'in_account')),
      status TEXT NOT NULL CHECK (status IN ('sent', 'not_configured', 'failed', 'logged_manual')),
      message_body TEXT NOT NULL DEFAULT '',
      recipient_phone TEXT NOT NULL DEFAULT '',
      error_detail TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_prereq_cat_gender ON pre_request_categories (gender, is_active, display_order);
    CREATE INDEX IF NOT EXISTS idx_prereq_catalog_gender ON pre_request_catalog (gender, is_active, display_order);
    CREATE INDEX IF NOT EXISTS idx_prereq_sub_gender ON pre_request_submissions (gender, status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_prereq_sub_user ON pre_request_submissions (user_id, created_at DESC);
  `);

  const seedFlagKey = 'zenze_prerequest_initial_seed_v1';
  const alreadySeeded = db.prepare(`SELECT key FROM admin_settings WHERE key = ?`).get(seedFlagKey);
  if (alreadySeeded) {
    return;
  }

  const insertCat = db.prepare(
    `INSERT OR IGNORE INTO pre_request_categories (gender, name, slug, display_order, is_active) VALUES (?, ?, ?, ?, 1)`
  );
  const getCatId = (gender: PreRequestGender, slug: string): number | null => {
    const row = db
      .prepare(`SELECT id FROM pre_request_categories WHERE gender = ? AND slug = ?`)
      .get(gender, slug) as { id: number } | undefined;
    return row ? Number(row.id) : null;
  };

  const girlsCats = [
    { name: 'Ethnic Wear', slug: 'ethnic-wear', order: 1 },
    { name: 'Western Wear', slug: 'western-wear', order: 2 },
    { name: 'Co-ord Sets', slug: 'co-ord-sets', order: 3 },
    { name: 'Party Wear', slug: 'party-wear', order: 4 },
    { name: 'Traditional', slug: 'traditional', order: 5 },
  ];
  for (const c of girlsCats) {
    insertCat.run('girls', c.name, c.slug, c.order);
  }

  const boysCats = [
    { name: 'Shirts', slug: 'shirts', order: 1 },
    { name: 'T-Shirts', slug: 't-shirts', order: 2 },
    { name: 'Hoodies', slug: 'hoodies', order: 3 },
    { name: 'Cargo Pants', slug: 'cargo-pants', order: 4 },
    { name: 'Jeans', slug: 'jeans', order: 5 },
    { name: 'Formal Wear', slug: 'formal-wear', order: 6 },
  ];
  for (const c of boysCats) {
    insertCat.run('boys', c.name, c.slug, c.order);
  }

  const insertItem = db.prepare(`
    INSERT INTO pre_request_catalog (gender, category_id, name, image_url, description, is_active, is_sample, display_order)
    VALUES (?, ?, ?, ?, ?, 1, 1, ?)
  `);

  const girlsSamples = [
    {
      name: 'Casual Kurti',
      categorySlug: 'ethnic-wear',
      imageUrl: '/pre-request/girls-casual-kurti.jpg',
      description: 'Breathable everyday printed kurti style for comfortable daily and college wear.',
      order: 1,
    },
    {
      name: 'Anarkali Dress',
      categorySlug: 'ethnic-wear',
      imageUrl: '/pre-request/girls-anarkali-dress.jpg',
      description: 'Flared festive Anarkali silhouette with classic detailing and rich drape.',
      order: 2,
    },
    {
      name: 'Western Mini Dress',
      categorySlug: 'western-wear',
      imageUrl: '/pre-request/girls-western-mini-dress.jpg',
      description: 'Structured satin mini dress with tailored sleeves for modern outings and dinners.',
      order: 3,
    },
    {
      name: 'Co-ord Set',
      categorySlug: 'co-ord-sets',
      imageUrl: '/pre-request/girls-coord-set.jpg',
      description: 'Matching contemporary two-piece set styled for effortless daytime and festive wear.',
      order: 4,
    },
    {
      name: 'Party Wear Gown',
      categorySlug: 'party-wear',
      imageUrl: '/pre-request/girls-party-wear-gown.jpg',
      description: 'Floor-length sculpted evening gown suitable for receptions, parties, and celebrations.',
      order: 5,
    },
    {
      name: 'Traditional Saree',
      categorySlug: 'traditional',
      imageUrl: '/pre-request/girls-traditional-saree.jpg',
      description: 'Classic zari-bordered silk saree with matching blouse for weddings and festivals.',
      order: 6,
    },
  ];
  for (const item of girlsSamples) {
    insertItem.run('girls', getCatId('girls', item.categorySlug), item.name, item.imageUrl, item.description, item.order);
  }

  const boysSamples = [
    {
      name: 'Casual Shirt',
      categorySlug: 'shirts',
      imageUrl: '/pre-request/boys-casual-shirt.jpg',
      description: 'Relaxed patterned cotton shirt ideal for weekend outings and everyday styling.',
      order: 1,
    },
    {
      name: 'Oversized T-Shirt',
      categorySlug: 't-shirts',
      imageUrl: '/pre-request/boys-oversized-tshirt.jpg',
      description: 'Heavyweight cotton drop-shoulder tee with clean relaxed streetwear proportions.',
      order: 2,
    },
    {
      name: 'Hoodie',
      categorySlug: 'hoodies',
      imageUrl: '/pre-request/boys-hoodie.jpg',
      description: 'Minimalist structured fleece pullover hoodie for cool weather and layering.',
      order: 3,
    },
    {
      name: 'Cargo Pants',
      categorySlug: 'cargo-pants',
      imageUrl: '/pre-request/boys-cargo-pants.jpg',
      description: 'Tailored cotton twill cargo trousers with crisp utility pockets and relaxed taper.',
      order: 4,
    },
    {
      name: 'Regular Fit Jeans',
      categorySlug: 'jeans',
      imageUrl: '/pre-request/boys-regular-fit-jeans.jpg',
      description: 'Durable classic straight-cut denim designed for comfortable everyday wear.',
      order: 5,
    },
    {
      name: 'Formal Shirt',
      categorySlug: 'formal-wear',
      imageUrl: '/pre-request/boys-formal-shirt.jpg',
      description: 'Crisp tailored oxford dress shirt with structured collar for office and formal events.',
      order: 6,
    },
  ];
  for (const item of boysSamples) {
    insertItem.run('boys', getCatId('boys', item.categorySlug), item.name, item.imageUrl, item.description, item.order);
  }

  db.prepare(`INSERT OR REPLACE INTO admin_settings (key, value_json) VALUES (?, ?)`).run(
    seedFlagKey,
    JSON.stringify({ seededAt: new Date().toISOString(), girls: girlsSamples.length, boys: boysSamples.length })
  );
}

function handleBase64Upload(req: Request, res: Response, prefix: string): void {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkUploadRateLimit(clientIp)) {
    res.status(429).json({ error: 'Too many photo uploads. Please wait a few minutes and try again.' });
    return;
  }

  const { dataUrl, fileName } = (req.body || {}) as { dataUrl?: string; fileName?: string };
  if (!dataUrl || typeof dataUrl !== 'string') {
    res.status(400).json({ error: 'Image data is required.' });
    return;
  }
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) {
    res.status(400).json({ error: 'Only JPEG, PNG, and WebP photos are allowed.' });
    return;
  }
  const mime = match[1].toLowerCase();
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    res.status(400).json({ error: 'Photo must be under 5 MB.' });
    return;
  }
  if (!matchesImageMagicBytes(buffer, mime)) {
    res.status(400).json({ error: 'The uploaded file is not a valid JPEG, PNG, or WebP image.' });
    return;
  }

  const safeLabel =
    String(fileName || 'photo')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 16) || 'photo';
  const targetName = `${prefix}-${safeLabel}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const resolved = path.resolve(UPLOAD_ROOT, targetName);
  if (!resolved.startsWith(UPLOAD_ROOT + path.sep)) {
    res.status(400).json({ error: 'Invalid upload destination.' });
    return;
  }
  fs.writeFileSync(resolved, buffer);
  const authReq = req as AuthenticatedRequest;
  recordMediaAttachmentSafe({
    userId: authReq.user?.id ?? null,
    uploaderRole: authReq.user?.role ?? 'guest',
    category: prefix === 'prereq-admin' ? 'pre_request_admin' : 'pre_request_reference',
    storageBucket: prefix === 'prereq-admin' ? 'product-media' : 'customer-attachments',
    storagePath: targetName,
    url: `/uploads/${targetName}`,
    originalName: String(fileName || 'photo'),
    mimeType: mime,
    mediaType: 'image',
    fileSize: buffer.length,
  });
  res.status(201).json({ url: `/uploads/${targetName}` });
}

export function registerPreRequestRoutes(app: Express): void {
  // Public catalog fetch strictly separated by gender
  app.get('/api/pre-request/catalog', (req: Request, res: Response) => {
    const gender = normalizeGender(req.query.gender);
    if (!gender || !VALID_GENDERS.has(gender)) {
      res.status(400).json({ error: 'Please specify gender as "girls" or "boys".' });
      return;
    }

    const categories = db
      .prepare(
        `SELECT * FROM pre_request_categories WHERE gender = ? AND is_active = 1 ORDER BY display_order ASC, id ASC`
      )
      .all(gender) as Array<Record<string, unknown>>;

    const items = db
      .prepare(
        `SELECT i.*, COALESCE(c.name, 'General') AS category_name
         FROM pre_request_catalog i
         LEFT JOIN pre_request_categories c ON c.id = i.category_id
         WHERE i.gender = ? AND i.is_active = 1
         ORDER BY i.display_order ASC, i.id ASC`
      )
      .all(gender) as Array<Record<string, unknown>>;

    res.json({
      gender,
      categories: categories.map(mapCategoryRow),
      items: items.map(mapCatalogRow),
    });
  });

  // Reference photo upload for customer "Upload My Own" flow (strictly validated)
  app.post('/api/pre-request/upload-photo', optionalAuth, (req: Request, res: Response) => {
    handleBase64Upload(req, res, 'prereq-cust');
  });

  // Submit a customer Pre-Request (either from catalog card OR Upload My Own)
  app.post('/api/pre-request/requests', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const b = (req.body || {}) as Record<string, unknown>;
      const gender = normalizeGender(b.gender);
      if (!gender) {
        res.status(400).json({ error: 'Please choose Girls or Boys.' });
        return;
      }

      const requestType = b.requestType === 'custom_upload' ? 'custom_upload' : 'catalog';
      const customerName = String(b.customerName || req.user?.name || '').trim();
      const customerPhone = String(b.customerPhone || '').trim();
      const message = String(b.message || '').trim().slice(0, 1000);

      if (!customerName || customerName.length < 2) {
        res.status(400).json({ error: 'Please enter your name.' });
        return;
      }
      if (!isValidPhone(customerPhone)) {
        res.status(400).json({ error: 'Please enter a valid phone number (10–15 digits).' });
        return;
      }

      let catalogItemId: number | null = null;
      let dressName = String(b.dressName || '').trim().slice(0, 120);
      let referenceImages: string[] = [];

      if (requestType === 'catalog') {
        const requestedId = Number(b.catalogItemId);
        if (!requestedId) {
          res.status(400).json({ error: 'Please select a valid dress design.' });
          return;
        }
        const catalogRow = db
          .prepare(`SELECT * FROM pre_request_catalog WHERE id = ? AND gender = ? AND is_active = 1`)
          .get(requestedId, gender) as Record<string, unknown> | undefined;
        if (!catalogRow) {
          res.status(404).json({ error: 'Selected design is not available in this section.' });
          return;
        }
        catalogItemId = Number(catalogRow.id);
        dressName = String(catalogRow.name);
        const imgUrl = String(catalogRow.image_url || '');
        if (imgUrl && isSafePreRequestImageUrl(imgUrl)) {
          referenceImages = [imgUrl];
        }
      } else {
        if (!dressName) {
          res.status(400).json({ error: 'Please enter the dress name.' });
          return;
        }
        const rawImgs = Array.isArray(b.referenceImages) ? b.referenceImages : [];
        referenceImages = rawImgs
          .map((u) => String(u || '').trim())
          .filter((u) => isSafePreRequestImageUrl(u))
          .slice(0, MAX_UPLOAD_COUNT);
        if (referenceImages.length === 0) {
          res.status(400).json({ error: 'Please upload at least one reference photo.' });
          return;
        }
      }

      const requestCode = generateRequestCode(gender);
      const deadlineIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const userId = req.user?.id ?? null;
      const phoneMatch = normalizePhoneForMatch(customerPhone);

      const result = db
        .prepare(`
          INSERT INTO pre_request_submissions (
            request_code, gender, request_type, catalog_item_id, user_id,
            customer_name, customer_phone, customer_phone_match,
            dress_name, message, reference_images_json,
            status, response_deadline_at, notification_status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, 'pending')
        `)
        .run(
          requestCode,
          gender,
          requestType,
          catalogItemId,
          userId,
          customerName,
          customerPhone,
          phoneMatch,
          dressName,
          message,
          JSON.stringify(referenceImages),
          deadlineIso
        );

      const newId = Number(result.lastInsertRowid);
      const created = db
        .prepare(`SELECT * FROM pre_request_submissions WHERE id = ?`)
        .get(newId) as Record<string, unknown>;

      res.status(201).json({
        request: mapCustomerRequestRow(created),
        isSignedIn: Boolean(userId),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to save request.' });
    }
  });

  // Customer views their own Pre-Requests (strictly scoped by authenticated account)
  app.get('/api/pre-request/my-requests', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.id;
    const customerRow = db
      .prepare(`SELECT phone FROM users WHERE id = ?`)
      .get(userId) as { phone?: string } | undefined;
    const userPhoneMatch = customerRow?.phone ? normalizePhoneForMatch(customerRow.phone) : '';

    const rows = (
      userPhoneMatch.length === 10
        ? db
            .prepare(
              `SELECT * FROM pre_request_submissions
               WHERE user_id = ? OR (user_id IS NULL AND customer_phone_match = ?)
               ORDER BY created_at DESC, id DESC`
            )
            .all(userId, userPhoneMatch)
        : db
            .prepare(
              `SELECT * FROM pre_request_submissions
               WHERE user_id = ?
               ORDER BY created_at DESC, id DESC`
            )
            .all(userId)
    ) as Array<Record<string, unknown>>;

    res.json({ requests: rows.map(mapCustomerRequestRow) });
  });

  // ===== ADMIN ENDPOINTS (Strictly Admin-only, strictly separated by Girls vs Boys) =====

  app.get('/api/admin/pre-request/overview', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const gender = normalizeGender(req.query.gender);
    if (!gender) {
      res.status(400).json({ error: 'Specify gender as "girls" or "boys".' });
      return;
    }

    const categories = db
      .prepare(`SELECT * FROM pre_request_categories WHERE gender = ? ORDER BY display_order ASC, id ASC`)
      .all(gender) as Array<Record<string, unknown>>;

    const catalogItems = db
      .prepare(
        `SELECT i.*, COALESCE(c.name, 'General') AS category_name
         FROM pre_request_catalog i
         LEFT JOIN pre_request_categories c ON c.id = i.category_id
         WHERE i.gender = ?
         ORDER BY i.display_order ASC, i.id ASC`
      )
      .all(gender) as Array<Record<string, unknown>>;

    const requests = db
      .prepare(`SELECT * FROM pre_request_submissions WHERE gender = ? ORDER BY created_at DESC, id DESC`)
      .all(gender) as Array<Record<string, unknown>>;

    const readyMadeCategories = db
      .prepare(
        `SELECT id, name, slug, parent_section
         FROM categories
         WHERE is_active = 1 AND LOWER(slug) != 'stitching-dresses'
         ORDER BY parent_section ASC, name ASC`
      )
      .all() as Array<{ id: number; name: string; slug: string; parent_section: string }>;

    res.json({
      gender,
      categories: categories.map(mapCategoryRow),
      catalogItems: catalogItems.map(mapCatalogRow),
      requests: requests.map(mapAdminRequestRow),
      providerStatus: getProviderStatus(),
      readyMadeCategories: readyMadeCategories.map((c) => ({
        id: Number(c.id),
        name: String(c.name),
        slug: String(c.slug),
        parentSection: String(c.parent_section),
      })),
    });
  });

  app.post('/api/admin/pre-request/upload-photo', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    if (contentType.includes('application/json')) {
      const saved = handleLegacyBase64ImageUpload(req, res, {
        prefix: 'prereq-admin',
        defaultFileName: 'prereq-admin',
        allowedKind: 'image_or_video',
      });
      if (saved) {
        recordMediaAttachmentSafe({
          userId: req.user!.id,
          uploaderRole: req.user!.role,
          category: 'pre_request_admin',
          storageBucket: 'product-media',
          storagePath: saved.storedFilename,
          url: saved.url,
          originalName: saved.originalName,
          mimeType: saved.mimeType,
          mediaType: saved.mediaType,
          fileSize: saved.fileSize,
        });
        res.status(201).json({
          url: saved.url,
          originalName: saved.originalName,
          mimeType: saved.mimeType,
          mediaType: saved.mediaType,
          fileSize: saved.fileSize,
        });
      }
      return;
    }
    const saved = await handleDirectBinaryUpload(req, res, {
      allowedKind: 'image_or_video',
      prefix: 'prereq-admin',
      defaultFileName: 'prereq-admin',
    });
    if (saved) {
      recordMediaAttachmentSafe({
        userId: req.user!.id,
        uploaderRole: req.user!.role,
        category: 'pre_request_admin',
        storageBucket: 'product-media',
        storagePath: saved.storedFilename,
        url: saved.url,
        originalName: saved.originalName,
        mimeType: saved.mimeType,
        mediaType: saved.mediaType,
        fileSize: saved.fileSize,
      });
      res.status(201).json({
        url: saved.url,
        originalName: saved.originalName,
        mimeType: saved.mimeType,
        mediaType: saved.mediaType,
        fileSize: saved.fileSize,
      });
    }
  });

  // Categories CRUD
  app.post('/api/admin/pre-request/categories', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const b = (req.body || {}) as Record<string, unknown>;
    const gender = normalizeGender(b.gender);
    const name = String(b.name || '').trim().slice(0, 80);
    if (!gender) {
      res.status(400).json({ error: 'Gender must be "girls" or "boys".' });
      return;
    }
    if (!name) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    const slug = slugify(name);
    if (!slug) {
      res.status(400).json({ error: 'Enter a valid category name.' });
      return;
    }
    const existing = db
      .prepare(`SELECT id FROM pre_request_categories WHERE gender = ? AND slug = ?`)
      .get(gender, slug);
    if (existing) {
      res.status(409).json({ error: 'That category already exists in this section.' });
      return;
    }
    const maxOrder = (
      db
        .prepare(`SELECT COALESCE(MAX(display_order), 0) AS m FROM pre_request_categories WHERE gender = ?`)
        .get(gender) as { m: number }
    ).m;
    const info = db
      .prepare(
        `INSERT INTO pre_request_categories (gender, name, slug, display_order, is_active) VALUES (?, ?, ?, ?, 1)`
      )
      .run(gender, name, slug, maxOrder + 1);
    const row = db
      .prepare(`SELECT * FROM pre_request_categories WHERE id = ?`)
      .get(Number(info.lastInsertRowid)) as Record<string, unknown>;
    res.status(201).json({ category: mapCategoryRow(row) });
  });

  app.put('/api/admin/pre-request/categories/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const existing = db
      .prepare(`SELECT * FROM pre_request_categories WHERE id = ?`)
      .get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    const b = (req.body || {}) as Record<string, unknown>;
    const name = b.name !== undefined ? String(b.name).trim().slice(0, 80) : String(existing.name);
    if (!name) {
      res.status(400).json({ error: 'Category name cannot be empty.' });
      return;
    }
    const slug = slugify(name) || String(existing.slug);
    const isActive = b.isActive !== undefined ? (b.isActive ? 1 : 0) : Number(existing.is_active);
    const displayOrder =
      b.displayOrder !== undefined ? Math.max(0, Math.round(Number(b.displayOrder) || 0)) : Number(existing.display_order);

    const conflict = db
      .prepare(`SELECT id FROM pre_request_categories WHERE gender = ? AND slug = ? AND id != ?`)
      .get(existing.gender as string, slug, id);
    if (conflict) {
      res.status(409).json({ error: 'Another category with that name already exists.' });
      return;
    }

    db.prepare(
      `UPDATE pre_request_categories SET name = ?, slug = ?, display_order = ?, is_active = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(name, slug, displayOrder, isActive, id);

    const updated = db.prepare(`SELECT * FROM pre_request_categories WHERE id = ?`).get(id) as Record<string, unknown>;
    res.json({ category: mapCategoryRow(updated) });
  });

  app.delete('/api/admin/pre-request/categories/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const existing = db.prepare(`SELECT * FROM pre_request_categories WHERE id = ?`).get(id);
    if (!existing) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    db.prepare(`DELETE FROM pre_request_categories WHERE id = ?`).run(id);
    res.json({ deleted: true });
  });

  // Catalog items CRUD
  app.post('/api/admin/pre-request/catalog', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const b = (req.body || {}) as Record<string, unknown>;
    const gender = normalizeGender(b.gender);
    const name = String(b.name || '').trim().slice(0, 120);
    const imageUrl = String(b.imageUrl || '').trim();
    const description = String(b.description || '').trim().slice(0, 600);
    if (!gender) {
      res.status(400).json({ error: 'Gender must be "girls" or "boys".' });
      return;
    }
    if (!name) {
      res.status(400).json({ error: 'Dress name is required.' });
      return;
    }
    if (!isSafePreRequestImageUrl(imageUrl)) {
      res.status(400).json({ error: 'Please upload a valid dress reference photo.' });
      return;
    }

    let categoryId: number | null = null;
    if (b.categoryId !== undefined && b.categoryId !== null && b.categoryId !== '') {
      const catRow = db
        .prepare(`SELECT id FROM pre_request_categories WHERE id = ? AND gender = ?`)
        .get(Number(b.categoryId), gender) as { id: number } | undefined;
      if (!catRow) {
        res.status(400).json({ error: 'Selected category does not belong to this section.' });
        return;
      }
      categoryId = Number(catRow.id);
    }

    const maxOrder = (
      db
        .prepare(`SELECT COALESCE(MAX(display_order), 0) AS m FROM pre_request_catalog WHERE gender = ?`)
        .get(gender) as { m: number }
    ).m;
    const isActive = b.isActive === false ? 0 : 1;

    const info = db
      .prepare(`
        INSERT INTO pre_request_catalog (gender, category_id, name, image_url, description, is_active, is_sample, display_order)
        VALUES (?, ?, ?, ?, ?, ?, 0, ?)
      `)
      .run(gender, categoryId, name, imageUrl, description, isActive, maxOrder + 1);

    const created = db
      .prepare(
        `SELECT i.*, COALESCE(c.name, 'General') AS category_name
         FROM pre_request_catalog i
         LEFT JOIN pre_request_categories c ON c.id = i.category_id
         WHERE i.id = ?`
      )
      .get(Number(info.lastInsertRowid)) as Record<string, unknown>;

    logBusinessAudit({
      entityType: 'pre_request_catalog',
      entityId: String(info.lastInsertRowid),
      action: 'create',
      summary: `Added ${gender} pre-request design: ${name}`,
      actorEmail: req.user!.email,
    });

    res.status(201).json({ item: mapCatalogRow(created) });
  });

  app.put('/api/admin/pre-request/catalog/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const existing = db
      .prepare(`SELECT * FROM pre_request_catalog WHERE id = ?`)
      .get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Design not found.' });
      return;
    }

    const b = (req.body || {}) as Record<string, unknown>;
    const gender = normalizeGender(existing.gender) || 'girls';
    const name = b.name !== undefined ? String(b.name).trim().slice(0, 120) : String(existing.name);
    if (!name) {
      res.status(400).json({ error: 'Dress name cannot be empty.' });
      return;
    }
    const imageUrl = b.imageUrl !== undefined ? String(b.imageUrl).trim() : String(existing.image_url);
    if (!isSafePreRequestImageUrl(imageUrl)) {
      res.status(400).json({ error: 'Please provide a valid reference photo.' });
      return;
    }
    const description =
      b.description !== undefined ? String(b.description).trim().slice(0, 600) : String(existing.description || '');
    const isActive = b.isActive !== undefined ? (b.isActive ? 1 : 0) : Number(existing.is_active);
    const displayOrder =
      b.displayOrder !== undefined ? Math.max(0, Math.round(Number(b.displayOrder) || 0)) : Number(existing.display_order);

    let categoryId: number | null =
      existing.category_id === null || existing.category_id === undefined ? null : Number(existing.category_id);
    if (b.categoryId !== undefined) {
      if (b.categoryId === null || b.categoryId === '') {
        categoryId = null;
      } else {
        const catRow = db
          .prepare(`SELECT id FROM pre_request_categories WHERE id = ? AND gender = ?`)
          .get(Number(b.categoryId), gender) as { id: number } | undefined;
        if (!catRow) {
          res.status(400).json({ error: 'Selected category does not belong to this section.' });
          return;
        }
        categoryId = Number(catRow.id);
      }
    }

    const oldImageUrl = String(existing.image_url || '');
    db.prepare(`
      UPDATE pre_request_catalog
      SET category_id = ?, name = ?, image_url = ?, description = ?, is_active = ?, display_order = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(categoryId, name, imageUrl, description, isActive, displayOrder, id);

    if (oldImageUrl && oldImageUrl !== imageUrl) {
      safeUnlinkUploadedFile(oldImageUrl);
    }

    const updated = db
      .prepare(
        `SELECT i.*, COALESCE(c.name, 'General') AS category_name
         FROM pre_request_catalog i
         LEFT JOIN pre_request_categories c ON c.id = i.category_id
         WHERE i.id = ?`
      )
      .get(id) as Record<string, unknown>;

    res.json({ item: mapCatalogRow(updated) });
  });

  app.delete('/api/admin/pre-request/catalog/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const existing = db
      .prepare(`SELECT * FROM pre_request_catalog WHERE id = ?`)
      .get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Design not found.' });
      return;
    }
    const oldImageUrl = String(existing.image_url || '');
    db.prepare(`DELETE FROM pre_request_catalog WHERE id = ?`).run(id);
    safeUnlinkUploadedFile(oldImageUrl);

    logBusinessAudit({
      entityType: 'pre_request_catalog',
      entityId: String(id),
      action: 'delete',
      summary: `Deleted ${String(existing.gender)} pre-request design: ${String(existing.name)}`,
      actorEmail: req.user!.email,
    });

    res.json({ deleted: true });
  });

  // Update customer request status, private admin notes, sourced price & details
  app.put('/api/admin/pre-request/requests/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const existing = db
      .prepare(`SELECT * FROM pre_request_submissions WHERE id = ?`)
      .get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Pre-request not found.' });
      return;
    }
    const b = (req.body || {}) as Record<string, unknown>;
    const nextStatus =
      b.status !== undefined ? normalizeStatus(b.status) : (normalizeStatus(existing.status) || 'pending');
    if (!nextStatus) {
      res.status(400).json({ error: 'Status must be Pending, Sourcing, Available, or Not Available.' });
      return;
    }

    const adminNotes =
      b.adminNotes !== undefined ? String(b.adminNotes || '').slice(0, 2000) : String(existing.admin_notes || '');
    const sourcedDetails =
      b.sourcedDetails !== undefined
        ? String(b.sourcedDetails || '').slice(0, 1200)
        : String(existing.sourced_details || '');
    let sourcedPrice: number | null =
      existing.sourced_price === null || existing.sourced_price === undefined ? null : Number(existing.sourced_price);
    if (b.sourcedPrice !== undefined) {
      if (b.sourcedPrice === null || b.sourcedPrice === '') {
        sourcedPrice = null;
      } else {
        const parsedPrice = Number(b.sourcedPrice);
        if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
          res.status(400).json({ error: 'Enter a valid non-negative price.' });
          return;
        }
        sourcedPrice = Math.round(parsedPrice);
      }
    }

    db.prepare(`
      UPDATE pre_request_submissions
      SET status = ?, admin_notes = ?, sourced_price = ?, sourced_details = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(nextStatus, adminNotes, sourcedPrice, sourcedDetails, id);

    const updated = db
      .prepare(`SELECT * FROM pre_request_submissions WHERE id = ?`)
      .get(id) as Record<string, unknown>;

    logBusinessAudit({
      entityType: 'pre_request_submission',
      entityId: String(id),
      action: 'update',
      summary: `Updated pre-request ${String(existing.request_code)} to ${PRE_REQUEST_STATUS_LABELS[nextStatus]}`,
      actorEmail: req.user!.email,
    });

    res.json({ request: mapAdminRequestRow(updated) });
  });

  // Publish found dress to Ready-Made section and link to the original Pre-Request (no order / no payment!)
  app.post(
    '/api/admin/pre-request/requests/:id/publish-ready-made',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const id = Number(req.params.id);
      const existing = db
        .prepare(`SELECT * FROM pre_request_submissions WHERE id = ?`)
        .get(id) as Record<string, unknown> | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Pre-request not found.' });
        return;
      }
      if (existing.linked_product_id) {
        const prod = db
          .prepare(`SELECT id, slug, name FROM products WHERE id = ?`)
          .get(Number(existing.linked_product_id)) as { id: number; slug: string; name: string } | undefined;
        if (prod) {
          res.status(409).json({
            error: `This request is already linked to Ready-Made product "${prod.name}".`,
          });
          return;
        }
      }

      const b = (req.body || {}) as Record<string, unknown>;
      const productName = String(b.productName || existing.dress_name || '').trim().slice(0, 120);
      const sellingPrice = Math.round(Number(b.price ?? existing.sourced_price ?? 0));
      const categoryId = Number(b.categoryId);
      const description = String(b.description || existing.sourced_details || '').trim();
      const colorName = String(b.colorName || 'As Pictured').trim().slice(0, 50) || 'As Pictured';
      const colorHex = /^#[0-9a-fA-F]{6}$/.test(String(b.colorHex || '')) ? String(b.colorHex) : '#8C1D2F';

      if (!productName) {
        res.status(400).json({ error: 'Product name is required.' });
        return;
      }
      if (!Number.isFinite(sellingPrice) || sellingPrice <= 0) {
        res.status(400).json({ error: 'Enter a valid selling price greater than ₹0.' });
        return;
      }
      const catRow = db
        .prepare(`SELECT id, slug FROM categories WHERE id = ? AND is_active = 1`)
        .get(categoryId) as { id: number; slug: string } | undefined;
      if (!catRow || String(catRow.slug).toLowerCase() === 'stitching-dresses') {
        res.status(400).json({ error: 'Select a valid Ready-Made category.' });
        return;
      }

      const reqImages = parseReferenceImages(existing.reference_images_json);
      const customImageUrl = b.imageUrl ? String(b.imageUrl).trim() : '';
      const imagesToUse =
        customImageUrl && isSafePreRequestImageUrl(customImageUrl)
          ? [customImageUrl, ...reqImages.filter((u) => u !== customImageUrl)]
          : reqImages;
      if (imagesToUse.length === 0) {
        res.status(400).json({ error: 'At least one valid photo is required to publish to Ready-Made.' });
        return;
      }

      const stockBySizeRaw = (b.stockBySize && typeof b.stockBySize === 'object' ? b.stockBySize : {}) as Record<
        string,
        unknown
      >;
      const sizesToCreate = ['S', 'M', 'L', 'XL'].map((sz) => ({
        size: sz,
        stock: Math.max(0, Math.min(999, Math.round(Number(stockBySizeRaw[sz] ?? 2) || 0))),
      }));

      const productSlug = `${slugify(productName)}-${crypto.randomBytes(2).toString('hex')}`;
      const productCode = generateUniqueProductCode();

      try {
        const insertProd = db
          .prepare(`
            INSERT INTO products (
              slug, product_code, name, product_type, category_id, collection_name, description,
              is_published, is_trending, is_new_arrival, approval_status, approved_by, approved_at,
              preparation_or_stitching_time, return_policy, advance_percentage
            ) VALUES (?, ?, ?, 'ready_to_ship', ?, 'ZENZE Pre-Request', ?, 1, 0, 1, 'approved', ?, ?, '2-4 business days', 'Customers can request a return within 3 days from the date of delivery. Return requests submitted after 3 days will not be accepted.', 30)
          `)
          .run(
            productSlug,
            productCode,
            productName,
            categoryId,
            description || `Sourced from ZENZE Pre-Request ${String(existing.request_code)}.`,
            req.user!.email,
            new Date().toISOString()
          );

        const productId = Number(insertProd.lastInsertRowid);

        db.prepare(`
          INSERT INTO product_pricing (
            product_id, selling_price, customer_dress_price, company_profit, delivery_charges, delivery_charge, discount_type, discount_value
          ) VALUES (?, ?, ?, 0, 0, 0, 'none', 0)
        `).run(productId, sellingPrice, sellingPrice);

        const insertProdImg = db.prepare(
          `INSERT INTO product_images (product_id, image_url, alt_text, sort_order, is_primary) VALUES (?, ?, ?, ?, ?)`
        );
        imagesToUse.slice(0, 6).forEach((url, idx) => {
          insertProdImg.run(productId, url, productName, idx, idx === 0 ? 1 : 0);
        });

        const insertVar = db
          .prepare(`INSERT INTO product_variants (product_id, color_name, color_hex, price_adjustment, is_enabled, sort_order) VALUES (?, ?, ?, 0, 1, 0)`)
          .run(productId, colorName, colorHex);
        const variantId = Number(insertVar.lastInsertRowid);

        db.prepare(`INSERT INTO variant_images (variant_id, image_url, sort_order, is_primary) VALUES (?, ?, 0, 1)`).run(
          variantId,
          imagesToUse[0]
        );

        const insertInv = db.prepare(
          `INSERT INTO inventory (product_id, variant_id, size_code, stock_qty, sku) VALUES (?, ?, ?, ?, ?)`
        );
        for (const s of sizesToCreate) {
          insertInv.run(productId, variantId, s.size, s.stock, `${productCode}-${s.size}`);
        }

        db.prepare(`
          UPDATE pre_request_submissions
          SET status = 'available',
              sourced_price = ?,
              sourced_details = ?,
              linked_product_id = ?,
              linked_product_slug = ?,
              linked_product_name = ?,
              updated_at = datetime('now')
          WHERE id = ?
        `).run(sellingPrice, description, productId, productSlug, productName, id);

        const updated = db
          .prepare(`SELECT * FROM pre_request_submissions WHERE id = ?`)
          .get(id) as Record<string, unknown>;

        logBusinessAudit({
          entityType: 'pre_request_submission',
          entityId: String(id),
          action: 'publish_ready_made',
          summary: `Published sourced dress "${productName}" (Rs. ${sellingPrice}) from ${String(existing.request_code)} to Ready-Made`,
          actorEmail: req.user!.email,
        });

        res.status(201).json({
          request: mapAdminRequestRow(updated),
          product: { id: productId, slug: productSlug, name: productName, price: sellingPrice },
        });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to publish Ready-Made product.' });
      }
    }
  );

  // Notify customer honestly (uses WhatsApp Cloud API ONLY if configured, otherwise returns manual contact link)
  app.post(
    '/api/admin/pre-request/requests/:id/notify',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const id = Number(req.params.id);
      const existing = db
        .prepare(`SELECT * FROM pre_request_submissions WHERE id = ?`)
        .get(id) as Record<string, unknown> | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Pre-request not found.' });
        return;
      }

      const b = (req.body || {}) as Record<string, unknown>;
      const customMessage = String(b.message || '').trim().slice(0, 1000);
      const messageBody = buildPreRequestMessage(existing, customMessage);
      const phone = String(existing.customer_phone || '');
      const digits = normalizePhoneDigits(phone);
      const recipient = digits.length === 10 ? `91${digits}` : digits;
      const manualWhatsAppUrl = buildManualWhatsAppUrl(phone, messageBody);
      const manualCallUrl = digits ? `tel:${digits.length === 10 ? `+91${digits}` : `+${digits}`}` : '';

      const waStatus = getWhatsAppConfigStatus();
      const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
      const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();

      let outcome: 'sent' | 'not_configured' | 'failed' = 'not_configured';
      let channel: PreRequestNotificationLog['channel'] = 'manual_whatsapp';
      let errorDetail = '';
      let sentAt: string | null = null;

      if (waStatus.isConfigured && phoneNumberId && accessToken && recipient) {
        channel = 'whatsapp_api';
        try {
          const resp = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              messaging_product: 'whatsapp',
              to: recipient,
              type: 'text',
              text: { body: messageBody },
            }),
          });
          const json = (await resp.json().catch(() => ({}))) as {
            messages?: Array<{ id?: string }>;
            error?: { message?: string };
          };
          if (resp.ok && json.messages?.[0]?.id) {
            outcome = 'sent';
            sentAt = new Date().toISOString();
          } else {
            outcome = 'failed';
            errorDetail = json.error?.message || `WhatsApp API returned HTTP ${resp.status}`;
          }
        } catch (err) {
          outcome = 'failed';
          errorDetail = err instanceof Error ? err.message : 'Network error calling WhatsApp API.';
        }
      } else {
        outcome = 'not_configured';
        errorDetail =
          'No WhatsApp Business API or SMS gateway is configured on this server. No automated message was sent. Use the manual WhatsApp or Call option below; the latest status is already visible in the customer account.';
      }

      db.prepare(`
        INSERT INTO pre_request_notification_logs (request_id, channel, status, message_body, recipient_phone, error_detail, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id, channel, outcome, messageBody, phone, errorDetail, req.user!.email);

      const nextNotificationStatus =
        outcome === 'sent' ? 'sent' : outcome === 'failed' ? 'failed' : 'manual_required';

      db.prepare(`
        UPDATE pre_request_submissions
        SET notification_status = ?,
            notification_channel = ?,
            notification_detail = ?,
            last_notified_at = COALESCE(?, last_notified_at),
            updated_at = datetime('now')
        WHERE id = ?
      `).run(nextNotificationStatus, channel, errorDetail || 'Sent via WhatsApp Business API', sentAt, id);

      const updated = db
        .prepare(`SELECT * FROM pre_request_submissions WHERE id = ?`)
        .get(id) as Record<string, unknown>;

      res.json({
        delivered: outcome === 'sent',
        outcome,
        message:
          outcome === 'sent'
            ? 'Customer update was sent via WhatsApp Business API.'
            : outcome === 'failed'
              ? `Automated send failed: ${errorDetail}`
              : 'Automated SMS/WhatsApp is not configured. Use the manual WhatsApp or Call button below — the message has NOT been sent automatically.',
        messageBody,
        manualWhatsAppUrl,
        manualCallUrl,
        request: mapAdminRequestRow(updated),
      });
    }
  );

  // Explicit log when admin manually clicks Call or WhatsApp
  app.post(
    '/api/admin/pre-request/requests/:id/log-manual-contact',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const id = Number(req.params.id);
      const existing = db
        .prepare(`SELECT * FROM pre_request_submissions WHERE id = ?`)
        .get(id) as Record<string, unknown> | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Pre-request not found.' });
        return;
      }
      const b = (req.body || {}) as Record<string, unknown>;
      const channel = b.channel === 'manual_call' ? 'manual_call' : 'manual_whatsapp';
      const note = String(b.message || '').trim().slice(0, 1000) || buildPreRequestMessage(existing);

      db.prepare(`
        INSERT INTO pre_request_notification_logs (request_id, channel, status, message_body, recipient_phone, error_detail, created_by)
        VALUES (?, ?, 'logged_manual', ?, ?, 'Admin opened manual contact link.', ?)
      `).run(id, channel, note, String(existing.customer_phone || ''), req.user!.email);

      db.prepare(`
        UPDATE pre_request_submissions
        SET notification_status = 'manual_required',
            notification_channel = ?,
            notification_detail = 'Admin opened manual contact link.',
            last_notified_at = datetime('now'),
            updated_at = datetime('now')
        WHERE id = ?
      `).run(channel, id);

      const updated = db
        .prepare(`SELECT * FROM pre_request_submissions WHERE id = ?`)
        .get(id) as Record<string, unknown>;
      res.json({ request: mapAdminRequestRow(updated) });
    }
  );
}

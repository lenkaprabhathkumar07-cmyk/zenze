import crypto from 'node:crypto';
import { db } from './db.ts';
import type {
  BusinessAuditLog,
  BusinessExpenseRecord,
  CompanyFinancialSummary,
  DeliveryAssignmentRecord,
  MonthlyStaffReport,
  ParcelHistoryEntry,
  ParcelRecord,
  ParcelStatus,
  PermissionKey,
  SalaryAdjustment,
  SalaryPaymentMethod,
  SalaryPaymentRecord,
  SalaryPaymentStatus,
  SalaryRecord,
  StaffJobRole,
  StaffMember,
  StaffPaymentType,
  SupplierRecord,
} from '../shared/types.ts';

export class StaffValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

function hashCredentialPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export const ALLOWED_PARCEL_STATUSES: ParcelStatus[] = [
  'Order Confirmed',
  'Preparing',
  'Packed',
  'Dispatched',
  'Out for Delivery',
  'Delivered',
  'Delivery Failed',
  'Return Requested',
  'Returned',
];

export const ALLOWED_JOB_ROLES: StaffJobRole[] = [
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
  'other',
];

export const ALLOWED_PAYMENT_METHODS: SalaryPaymentMethod[] = [
  'UPI',
  'Bank Transfer',
  'Cash',
];

// ==================== UNIQUE ID GENERATORS ====================

export function generateUniqueProductCode(year?: number): string {
  const yr = year || new Date().getFullYear();
  const row = db.prepare(`SELECT COALESCE(MAX(id), 0) AS maxId FROM products`).get() as { maxId: number };
  let seq = Number(row.maxId) + 1;
  while (seq < 999999) {
    const code = `ZKP-${yr}-${String(seq).padStart(4, '0')}`;
    const exists = db.prepare(`SELECT id FROM products WHERE product_code = ?`).get(code);
    if (!exists) return code;
    seq += 1;
  }
  return `ZKP-${yr}-${Date.now()}`;
}

export function generateUniqueSupplierCode(): string {
  const row = db.prepare(`SELECT COALESCE(MAX(id), 0) AS maxId FROM suppliers`).get() as { maxId: number };
  let seq = Number(row.maxId) + 1;
  while (seq < 999999) {
    const code = `ZKSUP-${String(seq).padStart(4, '0')}`;
    const exists = db.prepare(`SELECT id FROM suppliers WHERE supplier_code = ?`).get(code);
    if (!exists) return code;
    seq += 1;
  }
  return `ZKSUP-${Date.now()}`;
}

export function generateUniqueStaffCode(): string {
  const row = db.prepare(`SELECT COALESCE(MAX(id), 0) AS maxId FROM staff`).get() as { maxId: number };
  let seq = Number(row.maxId) + 1;
  while (seq < 999999) {
    const code = `ZKS-${String(seq).padStart(4, '0')}`;
    const exists = db.prepare(`SELECT id FROM staff WHERE staff_code = ?`).get(code);
    if (!exists) return code;
    seq += 1;
  }
  return `ZKS-${Date.now()}`;
}

export function generateUniqueParcelCode(orderId?: number): string {
  let seq =
    orderId && orderId > 0
      ? orderId
      : Number((db.prepare(`SELECT COALESCE(MAX(id), 0) AS maxId FROM parcels`).get() as { maxId: number }).maxId) + 1;
  while (seq < 9999999) {
    const code = `ZKPCL-${String(seq).padStart(5, '0')}`;
    const exists = db.prepare(`SELECT id FROM parcels WHERE parcel_code = ?`).get(code);
    if (!exists) return code;
    seq += 1;
  }
  return `ZKPCL-${Date.now()}`;
}

export function generateUniqueExpenseCode(): string {
  const row = db.prepare(`SELECT COALESCE(MAX(id), 0) AS maxId FROM business_expenses`).get() as { maxId: number };
  let seq = Number(row.maxId) + 1;
  while (seq < 9999999) {
    const code = `ZKEXP-${String(seq).padStart(5, '0')}`;
    const exists = db.prepare(`SELECT id FROM business_expenses WHERE expense_code = ?`).get(code);
    if (!exists) return code;
    seq += 1;
  }
  return `ZKEXP-${Date.now()}`;
}

// ==================== AUDIT LOGGING ====================

export function logBusinessAudit(params: {
  entityType: string;
  entityId: string | number;
  action: string;
  summary: string;
  before?: unknown;
  after?: unknown;
  actorEmail?: string;
}): void {
  db.prepare(
    `INSERT INTO business_audit_logs (entity_type, entity_id, action, summary, before_json, after_json, actor_email)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.entityType,
    String(params.entityId),
    params.action,
    params.summary,
    params.before !== undefined ? JSON.stringify(params.before) : '{}',
    params.after !== undefined ? JSON.stringify(params.after) : '{}',
    String(params.actorEmail || 'system')
  );
}

export function listBusinessAuditLogs(limit = 100): BusinessAuditLog[] {
  const safeLimit = Math.min(500, Math.max(1, Math.floor(limit)));
  const rows = db
    .prepare(`SELECT * FROM business_audit_logs ORDER BY id DESC LIMIT ?`)
    .all(safeLimit) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: Number(r.id),
    entityType: String(r.entity_type),
    entityId: String(r.entity_id),
    action: String(r.action),
    summary: String(r.summary),
    beforeJson: String(r.before_json || '{}'),
    afterJson: String(r.after_json || '{}'),
    actorEmail: String(r.actor_email || ''),
    createdAt: String(r.created_at),
  }));
}

// ==================== SUPPLIERS ====================

function mapSupplier(r: Record<string, unknown>): SupplierRecord {
  return {
    id: Number(r.id),
    supplierCode: String(r.supplier_code),
    name: String(r.name),
    contactPerson: String(r.contact_person || ''),
    phone: String(r.phone || ''),
    email: String(r.email || ''),
    address: String(r.address || ''),
    notes: String(r.notes || ''),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function listSuppliers(): SupplierRecord[] {
  const rows = db.prepare(`SELECT * FROM suppliers ORDER BY name ASC, id ASC`).all() as Array<Record<string, unknown>>;
  return rows.map(mapSupplier);
}

export function createSupplier(input: {
  name: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
  notes?: string;
}): SupplierRecord {
  const code = generateUniqueSupplierCode();
  const info = db
    .prepare(
      `INSERT INTO suppliers (supplier_code, name, contact_person, phone, email, address, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      code,
      input.name.trim(),
      String(input.contactPerson || '').trim(),
      String(input.phone || '').trim(),
      String(input.email || '').trim(),
      String(input.address || '').trim(),
      String(input.notes || '').trim()
    );
  const created = db.prepare(`SELECT * FROM suppliers WHERE id = ?`).get(Number(info.lastInsertRowid)) as Record<string, unknown>;
  return mapSupplier(created);
}

export function updateSupplier(
  id: number,
  input: Partial<{
    name: string;
    contactPerson: string;
    phone: string;
    email: string;
    address: string;
    notes: string;
  }>
): SupplierRecord | null {
  const existing = db.prepare(`SELECT * FROM suppliers WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  if (!existing) return null;
  db.prepare(
    `UPDATE suppliers SET
      name = ?, contact_person = ?, phone = ?, email = ?, address = ?, notes = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    input.name !== undefined ? input.name.trim() : String(existing.name),
    input.contactPerson !== undefined ? input.contactPerson.trim() : String(existing.contact_person),
    input.phone !== undefined ? input.phone.trim() : String(existing.phone),
    input.email !== undefined ? input.email.trim() : String(existing.email),
    input.address !== undefined ? input.address.trim() : String(existing.address),
    input.notes !== undefined ? input.notes.trim() : String(existing.notes),
    id
  );
  const updated = db.prepare(`SELECT * FROM suppliers WHERE id = ?`).get(id) as Record<string, unknown>;
  return mapSupplier(updated);
}

export function resolveOrCreateSupplierForProduct(opts: {
  supplierId?: number | null;
  supplierName?: string;
  supplierContact?: string;
}): { supplierId: number | null; supplierName: string; supplierContact: string } {
  const rawName = String(opts.supplierName || '').trim();
  const rawContact = String(opts.supplierContact || '').trim();
  if (opts.supplierId) {
    const row = db.prepare(`SELECT * FROM suppliers WHERE id = ?`).get(Number(opts.supplierId)) as Record<string, unknown> | undefined;
    if (row) {
      return {
        supplierId: Number(row.id),
        supplierName: rawName || String(row.name),
        supplierContact: rawContact || [row.phone, row.email].filter(Boolean).join(' · ') || String(row.contact_person || ''),
      };
    }
  }
  if (rawName) {
    const existingByName = db
      .prepare(`SELECT * FROM suppliers WHERE LOWER(name) = LOWER(?) LIMIT 1`)
      .get(rawName) as Record<string, unknown> | undefined;
    if (existingByName) {
      if (rawContact && !existingByName.phone) {
        db.prepare(`UPDATE suppliers SET phone = ?, updated_at = datetime('now') WHERE id = ?`).run(
          rawContact,
          Number(existingByName.id)
        );
      }
      return {
        supplierId: Number(existingByName.id),
        supplierName: String(existingByName.name),
        supplierContact: rawContact || String(existingByName.phone || existingByName.contact_person || ''),
      };
    }
    const created = createSupplier({ name: rawName, phone: rawContact, contactPerson: rawName });
    return {
      supplierId: created.id,
      supplierName: created.name,
      supplierContact: rawContact,
    };
  }
  return { supplierId: null, supplierName: '', supplierContact: '' };
}

// ==================== STAFF MANAGEMENT ====================

const STAFF_SELECT_SQL = `
  SELECT s.*,
         u.email AS user_email,
         u.is_active AS user_is_active,
         u.last_login_at AS user_last_login_at
  FROM staff s
  LEFT JOIN users u ON u.id = s.user_id
`;

function parseCustomPermissions(raw: unknown): PermissionKey[] | null {
  if (raw === null || raw === undefined) return null;
  const str = String(raw).trim();
  if (!str) return null;
  try {
    const parsed = JSON.parse(str);
    return Array.isArray(parsed) ? (parsed as PermissionKey[]) : null;
  } catch {
    return null;
  }
}

function mapStaff(r: Record<string, unknown>): StaffMember {
  return {
    id: Number(r.id),
    staffCode: String(r.staff_code),
    fullName: String(r.full_name),
    phone: String(r.phone || ''),
    email: String(r.user_email || r.email || ''),
    address: String(r.address || ''),
    joiningDate: String(r.joining_date || ''),
    jobRole: r.job_role as StaffJobRole,
    paymentType: r.payment_type as StaffPaymentType,
    perParcelAmount: Number(r.per_parcel_amount || 0),
    monthlySalary: Number(r.monthly_salary || 0),
    returnPickupIncentive: Number(r.return_pickup_incentive ?? 0),
    isActive: Boolean(r.is_active),
    userId: r.user_id === null || r.user_id === undefined ? null : Number(r.user_id),
    userIsActive: r.user_is_active === null || r.user_is_active === undefined ? true : Boolean(r.user_is_active),
    customPermissions: parseCustomPermissions(r.custom_permissions_json),
    lastLoginAt: r.user_last_login_at
      ? String(r.user_last_login_at)
      : r.last_login_at
        ? String(r.last_login_at)
        : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function listStaff(filters?: { query?: string; role?: string; activeOnly?: boolean }): StaffMember[] {
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (filters?.activeOnly) {
    conditions.push(`s.is_active = 1`);
  }
  if (filters?.role && ALLOWED_JOB_ROLES.includes(filters.role as StaffJobRole)) {
    conditions.push(`s.job_role = ?`);
    params.push(filters.role);
  }
  if (filters?.query && filters.query.trim()) {
    const q = `%${filters.query.trim().toLowerCase()}%`;
    conditions.push(
      `(LOWER(s.full_name) LIKE ? OR LOWER(s.staff_code) LIKE ? OR LOWER(s.phone) LIKE ? OR LOWER(COALESCE(u.email, s.email, '')) LIKE ?)`
    );
    params.push(q, q, q, q);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(`${STAFF_SELECT_SQL} ${whereClause} ORDER BY s.is_active DESC, s.id DESC`)
    .all(...params) as Array<Record<string, unknown>>;
  return rows.map(mapStaff);
}

export function getStaffById(id: number): StaffMember | null {
  const row = db.prepare(`${STAFF_SELECT_SQL} WHERE s.id = ?`).get(id) as Record<string, unknown> | undefined;
  return row ? mapStaff(row) : null;
}

export function getStaffByUserId(userId: number): StaffMember | null {
  const row = db
    .prepare(`${STAFF_SELECT_SQL} WHERE s.user_id = ? LIMIT 1`)
    .get(userId) as Record<string, unknown> | undefined;
  return row ? mapStaff(row) : null;
}

export function createStaff(
  input: {
    fullName: string;
    phone?: string;
    email?: string;
    password?: string;
    address?: string;
    joiningDate?: string;
    jobRole?: StaffJobRole;
    paymentType?: StaffPaymentType;
    perParcelAmount?: number;
    monthlySalary?: number;
    returnPickupIncentive?: number;
    isActive?: boolean;
    userId?: number | null;
    userEmail?: string;
    customPermissions?: PermissionKey[] | null;
  },
  actorEmail: string
): StaffMember {
  const staffCode = generateUniqueStaffCode();
  const jobRole: StaffJobRole = ALLOWED_JOB_ROLES.includes(input.jobRole as StaffJobRole)
    ? (input.jobRole as StaffJobRole)
    : 'delivery_person';
  const paymentType: StaffPaymentType = input.paymentType === 'fixed_monthly' ? 'fixed_monthly' : 'per_parcel';
  const perParcelAmount = Math.max(0, Number(input.perParcelAmount) || 0);
  const monthlySalary = Math.max(0, Number(input.monthlySalary) || 0);
  const returnPickupIncentive = Math.max(0, Number(input.returnPickupIncentive ?? 50) || 0);
  const joiningDate = String(input.joiningDate || '').trim() || new Date().toISOString().slice(0, 10);
  const cleanEmail = String(input.email || input.userEmail || '').trim().toLowerCase();
  const rawPassword = String(input.password || '');
  const isActive = input.isActive !== false;
  const userRoleForStaff = jobRole === 'delivery_person' ? 'driver' : 'staff';

  if (rawPassword) {
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new StaffValidationError('A valid email address is required when setting login credentials.', 400);
    }
    if (rawPassword.length < 6) {
      throw new StaffValidationError('Employee password must be at least 6 characters.', 400);
    }
  } else if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new StaffValidationError('Please enter a valid email address.', 400);
  }

  const customPermissionsJson = Array.isArray(input.customPermissions)
    ? JSON.stringify(input.customPermissions)
    : 'null';

  let resolvedUserId: number | null = input.userId ? Number(input.userId) : null;
  let createdStaffId = 0;

  db.exec('BEGIN IMMEDIATE;');
  try {
    if (cleanEmail && rawPassword) {
      const existingUser = db
        .prepare(`SELECT id FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1`)
        .get(cleanEmail) as { id: number } | undefined;
      if (existingUser) {
        throw new StaffValidationError('An account with this email address already exists.', 409);
      }
      const passwordHash = hashCredentialPassword(rawPassword);
      const uInfo = db
        .prepare(
          `INSERT INTO users (email, name, phone, password_hash, role, is_active)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(
          cleanEmail,
          input.fullName.trim(),
          String(input.phone || '').trim(),
          passwordHash,
          userRoleForStaff,
          isActive ? 1 : 0
        );
      resolvedUserId = Number(uInfo.lastInsertRowid);
    } else if (!resolvedUserId && cleanEmail) {
      const uRow = db
        .prepare(`SELECT id, role FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1`)
        .get(cleanEmail) as { id: number; role: string } | undefined;
      if (uRow) {
        if (uRow.role === 'customer' || uRow.role === 'admin') {
          throw new StaffValidationError(
            'This email belongs to a customer or admin account. Use a dedicated employee email with password.',
            409
          );
        }
        resolvedUserId = Number(uRow.id);
      }
    }

    const res = db
      .prepare(
        `INSERT INTO staff (
          staff_code, full_name, phone, email, address, joining_date, job_role,
          payment_type, per_parcel_amount, monthly_salary, return_pickup_incentive,
          is_active, user_id, custom_permissions_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        staffCode,
        input.fullName.trim(),
        String(input.phone || '').trim(),
        cleanEmail,
        String(input.address || '').trim(),
        joiningDate,
        jobRole,
        paymentType,
        perParcelAmount,
        monthlySalary,
        returnPickupIncentive,
        isActive ? 1 : 0,
        resolvedUserId,
        customPermissionsJson
      );
    createdStaffId = Number(res.lastInsertRowid);
    db.exec('COMMIT;');
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
    throw err;
  }

  const created = getStaffById(createdStaffId)!;
  logBusinessAudit({
    entityType: 'staff',
    entityId: created.staffCode,
    action: 'create',
    summary: `Added staff ${created.fullName} (${created.staffCode}) as ${created.jobRole}${resolvedUserId ? ' with portal login credentials' : ''}.`,
    after: created,
    actorEmail,
  });
  return created;
}

export function updateStaff(
  id: number,
  input: Partial<{
    fullName: string;
    phone: string;
    email: string;
    address: string;
    joiningDate: string;
    jobRole: StaffJobRole;
    paymentType: StaffPaymentType;
    perParcelAmount: number;
    monthlySalary: number;
    returnPickupIncentive: number;
    isActive: boolean;
    userId: number | null;
    userEmail: string;
    customPermissions: PermissionKey[] | null;
  }>,
  actorEmail: string
): StaffMember | null {
  const existing = getStaffById(id);
  if (!existing) return null;

  const jobRole: StaffJobRole =
    input.jobRole && ALLOWED_JOB_ROLES.includes(input.jobRole) ? input.jobRole : existing.jobRole;
  const paymentType: StaffPaymentType =
    input.paymentType === 'fixed_monthly' || input.paymentType === 'per_parcel'
      ? input.paymentType
      : existing.paymentType;
  const nextIsActive = input.isActive !== undefined ? Boolean(input.isActive) : existing.isActive;
  const nextFullName = input.fullName !== undefined ? input.fullName.trim() : existing.fullName;
  const nextPhone = input.phone !== undefined ? input.phone.trim() : existing.phone;

  const rawEmailInput = input.email !== undefined ? input.email : input.userEmail;
  const nextEmail =
    rawEmailInput !== undefined ? rawEmailInput.trim().toLowerCase() : existing.email;
  if (nextEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
    throw new StaffValidationError('Please provide a valid email address.', 400);
  }

  let resolvedUserId = input.userId !== undefined ? input.userId : existing.userId;
  const customPermsJson =
    input.customPermissions !== undefined
      ? Array.isArray(input.customPermissions)
        ? JSON.stringify(input.customPermissions)
        : 'null'
      : existing.customPermissions !== null && existing.customPermissions !== undefined
        ? JSON.stringify(existing.customPermissions)
        : 'null';

  db.exec('BEGIN IMMEDIATE;');
  try {
    if (resolvedUserId) {
      if (nextEmail && nextEmail !== existing.email.toLowerCase()) {
        const dup = db
          .prepare(`SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND id != ? LIMIT 1`)
          .get(nextEmail, resolvedUserId) as { id: number } | undefined;
        if (dup) {
          throw new StaffValidationError('Another user already uses this email address.', 409);
        }
      }
      const nextPortalRole = jobRole === 'delivery_person' ? 'driver' : 'staff';
      db.prepare(
        `UPDATE users
         SET name = ?,
             phone = ?,
             email = CASE WHEN ? != '' THEN ? ELSE email END,
             role = CASE WHEN role IN ('staff', 'driver') THEN ? ELSE role END,
             is_active = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(nextFullName, nextPhone, nextEmail, nextEmail, nextPortalRole, nextIsActive ? 1 : 0, resolvedUserId);
    } else if (rawEmailInput !== undefined && nextEmail) {
      const uRow = db
        .prepare(`SELECT id, role FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1`)
        .get(nextEmail) as { id: number; role: string } | undefined;
      if (uRow && (uRow.role === 'staff' || uRow.role === 'driver')) {
        resolvedUserId = Number(uRow.id);
        const nextPortalRole = jobRole === 'delivery_person' ? 'driver' : 'staff';
        db.prepare(
          `UPDATE users SET name = ?, phone = ?, role = ?, is_active = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(nextFullName, nextPhone, nextPortalRole, nextIsActive ? 1 : 0, resolvedUserId);
      }
    }

    db.prepare(
      `UPDATE staff SET
        full_name = ?, phone = ?, email = ?, address = ?, joining_date = ?, job_role = ?,
        payment_type = ?, per_parcel_amount = ?, monthly_salary = ?, return_pickup_incentive = ?,
        is_active = ?, user_id = ?, custom_permissions_json = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      nextFullName,
      nextPhone,
      nextEmail,
      input.address !== undefined ? input.address.trim() : existing.address,
      input.joiningDate !== undefined ? input.joiningDate.trim() : existing.joiningDate,
      jobRole,
      paymentType,
      input.perParcelAmount !== undefined ? Math.max(0, Number(input.perParcelAmount) || 0) : existing.perParcelAmount,
      input.monthlySalary !== undefined ? Math.max(0, Number(input.monthlySalary) || 0) : existing.monthlySalary,
      input.returnPickupIncentive !== undefined
        ? Math.max(0, Number(input.returnPickupIncentive) || 0)
        : existing.returnPickupIncentive,
      nextIsActive ? 1 : 0,
      resolvedUserId,
      customPermsJson,
      id
    );
    db.exec('COMMIT;');
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
    throw err;
  }

  const updated = getStaffById(id)!;
  logBusinessAudit({
    entityType: 'staff',
    entityId: updated.staffCode,
    action: 'update',
    summary: `Updated staff ${updated.fullName} (${updated.staffCode}) — role: ${updated.jobRole}, active: ${updated.isActive}.`,
    before: existing,
    after: updated,
    actorEmail,
  });
  return updated;
}

export function resetStaffPassword(
  staffId: number,
  params: { newPassword: string; email?: string },
  actorEmail: string
): { staff: StaffMember } | { error: string; statusCode: number } {
  const existing = getStaffById(staffId);
  if (!existing) {
    return { error: 'Staff member not found.', statusCode: 404 };
  }
  const newPassword = String(params.newPassword || '');
  if (newPassword.length < 6) {
    return { error: 'New password must be at least 6 characters.', statusCode: 400 };
  }

  const passwordHash = hashCredentialPassword(newPassword);
  const targetEmail = String(params.email || existing.email || '').trim().toLowerCase();
  const targetRole = existing.jobRole === 'delivery_person' ? 'driver' : 'staff';

  db.exec('BEGIN IMMEDIATE;');
  try {
    if (existing.userId) {
      if (targetEmail && targetEmail !== existing.email.toLowerCase()) {
        const dup = db
          .prepare(`SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND id != ? LIMIT 1`)
          .get(targetEmail, existing.userId) as { id: number } | undefined;
        if (dup) {
          throw new StaffValidationError('Another user already uses this email address.', 409);
        }
      }
      db.prepare(
        `UPDATE users
         SET password_hash = ?,
             email = CASE WHEN ? != '' THEN ? ELSE email END,
             role = CASE WHEN role IN ('staff', 'driver') THEN ? ELSE role END,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(passwordHash, targetEmail, targetEmail, targetRole, existing.userId);
      if (targetEmail) {
        db.prepare(`UPDATE staff SET email = ?, updated_at = datetime('now') WHERE id = ?`).run(targetEmail, staffId);
      }
    } else {
      if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
        throw new StaffValidationError(
          'A valid employee email is required to provision login credentials.',
          400
        );
      }
      const dup = db
        .prepare(`SELECT id FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1`)
        .get(targetEmail) as { id: number } | undefined;
      if (dup) {
        throw new StaffValidationError('An account with this email address already exists.', 409);
      }
      const uRes = db
        .prepare(
          `INSERT INTO users (email, name, phone, password_hash, role, is_active)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(
          targetEmail,
          existing.fullName,
          existing.phone,
          passwordHash,
          targetRole,
          existing.isActive ? 1 : 0
        );
      db.prepare(`UPDATE staff SET user_id = ?, email = ?, updated_at = datetime('now') WHERE id = ?`).run(
        Number(uRes.lastInsertRowid),
        targetEmail,
        staffId
      );
    }

    db.prepare(
      `INSERT INTO staff_activity_logs (staff_id, user_id, staff_code, role_key, event_type, summary, metadata_json)
       VALUES (?, ?, ?, ?, 'password_reset', ?, ?)`
    ).run(
      existing.id,
      existing.userId ?? null,
      existing.staffCode,
      existing.jobRole,
      `Password updated by Main Admin (${actorEmail}).`,
      JSON.stringify({ actorEmail })
    );

    db.exec('COMMIT;');
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
    if (err instanceof StaffValidationError) {
      return { error: err.message, statusCode: err.statusCode };
    }
    throw err;
  }

  const updated = getStaffById(staffId)!;
  logBusinessAudit({
    entityType: 'staff',
    entityId: updated.staffCode,
    action: 'password_reset',
    summary: `Reset portal password for ${updated.fullName} (${updated.staffCode}).`,
    actorEmail,
  });
  return { staff: updated };
}

// ==================== PARCEL MANAGEMENT & DELIVERY ASSIGNMENTS ====================

function mapParcelRow(r: Record<string, unknown>, includeHistory = false): ParcelRecord {
  let addr: Record<string, unknown> = {};
  try {
    addr = JSON.parse(String(r.delivery_address_json || '{}')) as Record<string, unknown>;
  } catch {
    addr = {};
  }
  const parcelId = Number(r.id);
  const record: ParcelRecord = {
    id: parcelId,
    parcelCode: String(r.parcel_code),
    orderId: Number(r.order_id),
    orderNumber: String(r.order_number || ''),
    orderStatus: String(r.order_status || ''),
    customerName: String(r.customer_name || ''),
    customerPhone: String(r.customer_phone || ''),
    deliveryAddress: addr,
    itemsSummary: String(r.items_summary || ''),
    productNames: String(r.product_names || ''),
    totalQuantity: Number(r.total_quantity || 1),
    orderAmount: Number(r.order_amount || 0),
    parcelStatus: r.parcel_status as ParcelStatus,
    assignedStaffId: r.assigned_staff_id === null || r.assigned_staff_id === undefined ? null : Number(r.assigned_staff_id),
    assignedStaffCode: String(r.assigned_staff_code || ''),
    assignedStaffName: String(r.staff_name || ''),
    assignedStaffPhone: String(r.staff_phone || ''),
    assignedAt: r.assigned_at ? String(r.assigned_at) : null,
    dispatchedAt: r.dispatched_at ? String(r.dispatched_at) : null,
    deliveredAt: r.delivered_at ? String(r.delivered_at) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };

  if (includeHistory) {
    const hRows = db
      .prepare(`SELECT * FROM parcel_history WHERE parcel_id = ? ORDER BY id DESC`)
      .all(parcelId) as Array<Record<string, unknown>>;
    record.history = hRows.map(
      (h): ParcelHistoryEntry => ({
        id: Number(h.id),
        parcelId: Number(h.parcel_id),
        status: String(h.status),
        staffId: h.staff_id === null || h.staff_id === undefined ? null : Number(h.staff_id),
        staffCode: String(h.staff_code || ''),
        note: String(h.note || ''),
        actorEmail: String(h.actor_email || ''),
        createdAt: String(h.created_at),
      })
    );

    const aRows = db
      .prepare(
        `SELECT da.*, s.full_name AS staff_name
         FROM delivery_assignments da
         LEFT JOIN staff s ON s.id = da.staff_id
         WHERE da.parcel_id = ?
         ORDER BY da.id DESC`
      )
      .all(parcelId) as Array<Record<string, unknown>>;
    record.assignments = aRows.map(
      (a): DeliveryAssignmentRecord => ({
        id: Number(a.id),
        parcelId: Number(a.parcel_id),
        orderId: Number(a.order_id),
        staffId: Number(a.staff_id),
        staffCode: String(a.staff_code),
        staffName: String(a.staff_name || ''),
        assignedBy: String(a.assigned_by || ''),
        assignedAt: String(a.assigned_at),
        unassignedAt: a.unassigned_at ? String(a.unassigned_at) : null,
        isCurrent: Boolean(a.is_current),
        notes: String(a.notes || ''),
      })
    );
  }

  return record;
}

export function createOrSyncParcelForOrder(
  orderId: number,
  actorEmail = 'system',
  statusOverride?: ParcelStatus
): ParcelRecord | null {
  const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as Record<string, unknown> | undefined;
  if (!order) return null;

  const items = db
    .prepare(`SELECT product_name, color_name, size_code, quantity FROM order_items WHERE order_id = ? ORDER BY id ASC`)
    .all(orderId) as Array<{ product_name: string; color_name: string; size_code: string; quantity: number }>;

  const productNames = items.map((i) => i.product_name).join(', ') || 'ZENZE Dress';
  const totalQty = items.reduce((s, i) => s + Math.max(1, Number(i.quantity) || 1), 0) || 1;
  const itemsSummary =
    items.map((i) => `${i.product_name} (${i.color_name}, ${i.size_code}) × ${i.quantity}`).join(' | ') || 'Order item';

  const existing = db.prepare(`SELECT * FROM parcels WHERE order_id = ?`).get(orderId) as
    | Record<string, unknown>
    | undefined;

  if (existing) {
    if (statusOverride && ALLOWED_PARCEL_STATUSES.includes(statusOverride) && existing.parcel_status !== statusOverride) {
      db.prepare(
        `UPDATE parcels SET
          customer_name = ?, customer_phone = ?, delivery_address_json = ?,
          items_summary = ?, product_names = ?, total_quantity = ?, order_amount = ?,
          parcel_status = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        String(order.customer_name),
        String(order.customer_phone),
        String(order.delivery_address_json),
        itemsSummary,
        productNames,
        totalQty,
        Number(order.total_amount),
        statusOverride,
        Number(existing.id)
      );
      db.prepare(
        `INSERT INTO parcel_history (parcel_id, status, staff_id, staff_code, note, actor_email)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        Number(existing.id),
        statusOverride,
        existing.assigned_staff_id ?? null,
        String(existing.assigned_staff_code || ''),
        `Parcel status synced to ${statusOverride}.`,
        actorEmail
      );
    } else {
      db.prepare(
        `UPDATE parcels SET
          customer_name = ?, customer_phone = ?, delivery_address_json = ?,
          items_summary = ?, product_names = ?, total_quantity = ?, order_amount = ?,
          updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        String(order.customer_name),
        String(order.customer_phone),
        String(order.delivery_address_json),
        itemsSummary,
        productNames,
        totalQty,
        Number(order.total_amount),
        Number(existing.id)
      );
    }
    return getParcelDetail(Number(existing.id));
  }

  const parcelCode = generateUniqueParcelCode(orderId);
  const initialStatus: ParcelStatus = statusOverride || 'Order Confirmed';
  const res = db
    .prepare(
      `INSERT INTO parcels (
        parcel_code, order_id, customer_name, customer_phone, delivery_address_json,
        items_summary, product_names, total_quantity, order_amount, parcel_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      parcelCode,
      orderId,
      String(order.customer_name),
      String(order.customer_phone),
      String(order.delivery_address_json),
      itemsSummary,
      productNames,
      totalQty,
      Number(order.total_amount),
      initialStatus
    );

  const parcelId = Number(res.lastInsertRowid);
  db.prepare(
    `INSERT INTO parcel_history (parcel_id, status, note, actor_email) VALUES (?, ?, ?, ?)`
  ).run(parcelId, initialStatus, `Parcel ${parcelCode} auto-generated for order ${String(order.order_number)}.`, actorEmail);

  return getParcelDetail(parcelId);
}

export function getParcelDetail(parcelId: number): ParcelRecord | null {
  const row = db
    .prepare(
      `SELECT p.*, o.order_number, o.order_status, s.full_name AS staff_name, s.phone AS staff_phone
       FROM parcels p
       JOIN orders o ON o.id = p.order_id
       LEFT JOIN staff s ON s.id = p.assigned_staff_id
       WHERE p.id = ?`
    )
    .get(parcelId) as Record<string, unknown> | undefined;
  return row ? mapParcelRow(row, true) : null;
}

export function listParcels(filters?: {
  status?: string;
  staffId?: number;
  unassignedOnly?: boolean;
  search?: string;
  includeHistory?: boolean;
}): ParcelRecord[] {
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (filters?.status && ALLOWED_PARCEL_STATUSES.includes(filters.status as ParcelStatus)) {
    conditions.push(`p.parcel_status = ?`);
    params.push(filters.status);
  }
  if (filters?.staffId) {
    conditions.push(`p.assigned_staff_id = ?`);
    params.push(filters.staffId);
  }
  if (filters?.unassignedOnly) {
    conditions.push(`p.assigned_staff_id IS NULL`);
  }
  if (filters?.search && filters.search.trim()) {
    const q = `%${filters.search.trim().toLowerCase()}%`;
    conditions.push(
      `(LOWER(p.parcel_code) LIKE ? OR LOWER(o.order_number) LIKE ? OR LOWER(p.customer_name) LIKE ? OR LOWER(p.customer_phone) LIKE ? OR LOWER(p.assigned_staff_code) LIKE ? OR LOWER(COALESCE(s.full_name, '')) LIKE ?)`
    );
    params.push(q, q, q, q, q, q);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT p.*, o.order_number, o.order_status, s.full_name AS staff_name, s.phone AS staff_phone
       FROM parcels p
       JOIN orders o ON o.id = p.order_id
       LEFT JOIN staff s ON s.id = p.assigned_staff_id
       ${whereClause}
       ORDER BY p.id DESC`
    )
    .all(...params) as Array<Record<string, unknown>>;

  return rows.map((r) => mapParcelRow(r, Boolean(filters?.includeHistory)));
}

export function listDeliveryAssignments(limit = 100): DeliveryAssignmentRecord[] {
  const rows = db
    .prepare(
      `SELECT da.*, p.parcel_code, o.order_number, s.full_name AS staff_name
       FROM delivery_assignments da
       JOIN parcels p ON p.id = da.parcel_id
       JOIN orders o ON o.id = da.order_id
       JOIN staff s ON s.id = da.staff_id
       ORDER BY da.id DESC
       LIMIT ?`
    )
    .all(Math.min(500, Math.max(1, limit))) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: Number(r.id),
    parcelId: Number(r.parcel_id),
    parcelCode: String(r.parcel_code),
    orderId: Number(r.order_id),
    orderNumber: String(r.order_number),
    staffId: Number(r.staff_id),
    staffCode: String(r.staff_code),
    staffName: String(r.staff_name || ''),
    assignedBy: String(r.assigned_by || ''),
    assignedAt: String(r.assigned_at),
    unassignedAt: r.unassigned_at ? String(r.unassigned_at) : null,
    isCurrent: Boolean(r.is_current),
    notes: String(r.notes || ''),
  }));
}

export function assignParcelToStaff(params: {
  parcelId: number;
  staffId?: number;
  staffCode?: string;
  notes?: string;
  actorEmail: string;
}): { parcel: ParcelRecord } | { error: string; statusCode: number } {
  const parcel = db.prepare(`SELECT * FROM parcels WHERE id = ?`).get(params.parcelId) as
    | Record<string, unknown>
    | undefined;
  if (!parcel) {
    return { error: 'Parcel not found.', statusCode: 404 };
  }

  let staffRow: Record<string, unknown> | undefined;
  if (params.staffId) {
    staffRow = db.prepare(`SELECT * FROM staff WHERE id = ?`).get(Number(params.staffId)) as
      | Record<string, unknown>
      | undefined;
  } else if (params.staffCode && params.staffCode.trim()) {
    staffRow = db
      .prepare(`SELECT * FROM staff WHERE UPPER(staff_code) = UPPER(?)`)
      .get(params.staffCode.trim()) as Record<string, unknown> | undefined;
  }

  if (!staffRow) {
    return { error: 'Delivery staff member not found.', statusCode: 404 };
  }
  if (!staffRow.is_active) {
    return { error: `Staff ${String(staffRow.full_name)} (${String(staffRow.staff_code)}) is inactive and cannot be assigned parcels.`, statusCode: 400 };
  }

  const staffId = Number(staffRow.id);
  const staffCode = String(staffRow.staff_code);
  const prevStaffId = parcel.assigned_staff_id ? Number(parcel.assigned_staff_id) : null;
  const note = String(params.notes || '').trim();

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(
      `UPDATE delivery_assignments SET is_current = 0, unassigned_at = datetime('now')
       WHERE parcel_id = ? AND is_current = 1`
    ).run(params.parcelId);

    db.prepare(
      `INSERT INTO delivery_assignments (parcel_id, order_id, staff_id, staff_code, assigned_by, is_current, notes)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
    ).run(params.parcelId, Number(parcel.order_id), staffId, staffCode, params.actorEmail, note);

    db.prepare(
      `UPDATE parcels SET
        assigned_staff_id = ?, assigned_staff_code = ?,
        assigned_at = COALESCE(assigned_at, datetime('now')),
        updated_at = datetime('now')
       WHERE id = ?`
    ).run(staffId, staffCode, params.parcelId);

    db.prepare(
      `INSERT INTO parcel_history (parcel_id, status, staff_id, staff_code, note, actor_email)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      params.parcelId,
      String(parcel.parcel_status),
      staffId,
      staffCode,
      note || `Assigned delivery staff ${String(staffRow.full_name)} (${staffCode}).`,
      params.actorEmail
    );

    if (prevStaffId && prevStaffId !== staffId) {
      db.prepare(`DELETE FROM salary_parcel_allocations WHERE parcel_id = ?`).run(params.parcelId);
    }

    logBusinessAudit({
      entityType: 'parcel',
      entityId: String(parcel.parcel_code),
      action: 'assign_staff',
      summary: `Assigned parcel ${String(parcel.parcel_code)} to ${String(staffRow.full_name)} (${staffCode}).`,
      before: { assignedStaffId: prevStaffId, assignedStaffCode: parcel.assigned_staff_code },
      after: { assignedStaffId: staffId, assignedStaffCode: staffCode },
      actorEmail: params.actorEmail,
    });

    db.exec('COMMIT;');
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
    throw err;
  }

  // If already Delivered, recalculate salary for current and previous staff
  if (String(parcel.parcel_status) === 'Delivered') {
    const dt = String(parcel.delivered_at || parcel.updated_at || new Date().toISOString());
    const d = new Date(dt.includes('T') ? dt : dt.replace(' ', 'T') + 'Z');
    const m = d.getUTCMonth() + 1;
    const y = d.getUTCFullYear();
    recalculateSalaryRecord(staffId, m, y, params.actorEmail);
    if (prevStaffId && prevStaffId !== staffId) {
      recalculateSalaryRecord(prevStaffId, m, y, params.actorEmail);
    }
  }

  return { parcel: getParcelDetail(params.parcelId)! };
}

export function updateParcelStatus(params: {
  parcelId: number;
  status: ParcelStatus;
  note?: string;
  deliveredAt?: string;
  actorEmail: string;
}): { parcel: ParcelRecord } | { error: string; statusCode: number } {
  if (!ALLOWED_PARCEL_STATUSES.includes(params.status)) {
    return {
      error: `Invalid parcel status. Allowed: ${ALLOWED_PARCEL_STATUSES.join(', ')}.`,
      statusCode: 400,
    };
  }

  const parcel = db
    .prepare(
      `SELECT p.*, o.order_status FROM parcels p JOIN orders o ON o.id = p.order_id WHERE p.id = ?`
    )
    .get(params.parcelId) as Record<string, unknown> | undefined;

  if (!parcel) {
    return { error: 'Parcel not found.', statusCode: 404 };
  }

  const prevStatus = String(parcel.parcel_status);
  const customDeliveredAt = String(params.deliveredAt || '').trim();
  const note = String(params.note || '').trim();

  db.exec('BEGIN IMMEDIATE;');
  try {
    if (params.status === 'Delivered') {
      db.prepare(
        `UPDATE parcels SET
          parcel_status = 'Delivered',
          dispatched_at = COALESCE(dispatched_at, datetime('now')),
          delivered_at = COALESCE(NULLIF(?, ''), delivered_at, datetime('now')),
          updated_at = datetime('now')
         WHERE id = ?`
      ).run(customDeliveredAt, params.parcelId);

      // Keep order delivered_at synchronized so 3-Day Return Window works automatically
      if (String(parcel.order_status).toLowerCase() !== 'cancelled') {
        db.prepare(
          `UPDATE orders SET
            order_status = 'Delivered',
            delivered_at = COALESCE(NULLIF(?, ''), delivered_at, datetime('now')),
            updated_at = datetime('now')
           WHERE id = ?`
        ).run(customDeliveredAt, Number(parcel.order_id));
      }
    } else if (params.status === 'Dispatched' || params.status === 'Out for Delivery') {
      db.prepare(
        `UPDATE parcels SET
          parcel_status = ?,
          dispatched_at = COALESCE(dispatched_at, datetime('now')),
          updated_at = datetime('now')
         WHERE id = ?`
      ).run(params.status, params.parcelId);

      if (prevStatus === 'Delivered') {
        db.prepare(`DELETE FROM salary_parcel_allocations WHERE parcel_id = ?`).run(params.parcelId);
      }

      if (String(parcel.order_status).toLowerCase() !== 'cancelled') {
        db.prepare(`UPDATE orders SET order_status = ?, updated_at = datetime('now') WHERE id = ?`).run(
          params.status,
          Number(parcel.order_id)
        );
      }
    } else {
      db.prepare(
        `UPDATE parcels SET
          parcel_status = ?,
          updated_at = datetime('now')
         WHERE id = ?`
      ).run(params.status, params.parcelId);

      // Remove from salary allocations if moved away from Delivered (e.g. Returned / Failed)
      if (prevStatus === 'Delivered') {
        db.prepare(`DELETE FROM salary_parcel_allocations WHERE parcel_id = ?`).run(params.parcelId);
      }

      if (String(parcel.order_status).toLowerCase() !== 'cancelled') {
        db.prepare(`UPDATE orders SET order_status = ?, updated_at = datetime('now') WHERE id = ?`).run(
          params.status,
          Number(parcel.order_id)
        );
      }
    }

    db.prepare(
      `INSERT INTO parcel_history (parcel_id, status, staff_id, staff_code, note, actor_email)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      params.parcelId,
      params.status,
      parcel.assigned_staff_id ?? null,
      String(parcel.assigned_staff_code || ''),
      note || `Status changed from ${prevStatus} to ${params.status}.`,
      params.actorEmail
    );

    logBusinessAudit({
      entityType: 'parcel',
      entityId: String(parcel.parcel_code),
      action: 'status_change',
      summary: `Parcel ${String(parcel.parcel_code)} moved from ${prevStatus} to ${params.status}.`,
      before: { parcelStatus: prevStatus },
      after: { parcelStatus: params.status },
      actorEmail: params.actorEmail,
    });

    db.exec('COMMIT;');
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
    throw err;
  }

  // Trigger salary recalculation if a staff member is assigned
  if (parcel.assigned_staff_id) {
    const updatedRow = db.prepare(`SELECT delivered_at, created_at FROM parcels WHERE id = ?`).get(params.parcelId) as {
      delivered_at: string | null;
      created_at: string;
    };
    const refDate = updatedRow.delivered_at || String(parcel.delivered_at || updatedRow.created_at);
    const parsed = new Date(refDate.includes('T') ? refDate : refDate.replace(' ', 'T') + 'Z');
    const m = Number.isFinite(parsed.getTime()) ? parsed.getUTCMonth() + 1 : new Date().getUTCMonth() + 1;
    const y = Number.isFinite(parsed.getTime()) ? parsed.getUTCFullYear() : new Date().getUTCFullYear();
    recalculateSalaryRecord(Number(parcel.assigned_staff_id), m, y, params.actorEmail);
  }

  return { parcel: getParcelDetail(params.parcelId)! };
}

// ==================== SALARY MANAGEMENT ====================

function monthPadded(month: number): string {
  return String(Math.min(12, Math.max(1, month))).padStart(2, '0');
}

function getMonthDateRange(month: number, year: number): { startDate: string; endDate: string } {
  const m = Math.min(12, Math.max(1, month));
  const lastDay = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return {
    startDate: `${year}-${monthPadded(m)}-01`,
    endDate: `${year}-${monthPadded(m)}-${String(lastDay).padStart(2, '0')}`,
  };
}

function getStaffParcelStats(staffId: number, startDate: string, endDate: string) {
  const startIso = `${startDate} 00:00:00`;
  const endIso = `${endDate} 23:59:59`;

  const rows = db
    .prepare(
      `SELECT p.*, o.order_number, o.order_status
       FROM parcels p
       JOIN orders o ON o.id = p.order_id
       WHERE p.assigned_staff_id = ?
         AND (
           (p.delivered_at IS NOT NULL AND p.delivered_at >= ? AND p.delivered_at <= ?)
           OR (p.assigned_at IS NOT NULL AND p.assigned_at >= ? AND p.assigned_at <= ?)
           OR (p.assigned_at IS NULL AND p.created_at >= ? AND p.created_at <= ?)
         )
       ORDER BY p.id DESC`
    )
    .all(staffId, startIso, endIso, startIso, endIso, startIso, endIso) as Array<Record<string, unknown>>;

  let delivered = 0;
  let pending = 0;
  let failed = 0;
  let returned = 0;

  for (const r of rows) {
    const orderCancelled = String(r.order_status || '').toLowerCase() === 'cancelled';
    const st = String(r.parcel_status);
    if (st === 'Delivered' && !orderCancelled) {
      const dAt = String(r.delivered_at || '');
      if (dAt >= startIso && dAt <= endIso) {
        delivered += 1;
      }
    } else if (st === 'Delivery Failed') {
      failed += 1;
    } else if (st === 'Return Requested' || st === 'Returned') {
      returned += 1;
    } else if (!orderCancelled) {
      pending += 1;
    }
  }

  return {
    rows,
    totalAssigned: rows.length,
    delivered,
    pending,
    failed,
    returned,
  };
}

export function recalculateSalaryRecord(
  staffId: number,
  month: number,
  year: number,
  actorEmail = 'system'
): SalaryRecord | null {
  const staff = getStaffById(staffId);
  if (!staff) return null;

  const { startDate, endDate } = getMonthDateRange(month, year);
  const startIso = `${startDate} 00:00:00`;
  const endIso = `${endDate} 23:59:59`;

  const rateAmount = staff.paymentType === 'per_parcel' ? staff.perParcelAmount : staff.monthlySalary;

  db.exec('BEGIN IMMEDIATE;');
  try {
    let sr = db
      .prepare(`SELECT * FROM salary_records WHERE staff_id = ? AND month = ? AND year = ?`)
      .get(staffId, month, year) as Record<string, unknown> | undefined;

    if (!sr) {
      const ins = db
        .prepare(
          `INSERT INTO salary_records (
            staff_id, month, year, payment_type, rate_amount,
            delivered_parcels_count, base_earnings, total_bonuses, total_deductions,
            final_salary, total_paid, remaining_salary, payment_status
          ) VALUES (?, ?, ?, ?, ?, 0, 0, 0, 0, 0, 0, 0, 'Pending')`
        )
        .run(staffId, month, year, staff.paymentType, rateAmount);
      sr = db.prepare(`SELECT * FROM salary_records WHERE id = ?`).get(Number(ins.lastInsertRowid)) as Record<string, unknown>;
    }

    const salaryRecordId = Number(sr.id);

    // Strictly count ONLY Delivered parcels not belonging to cancelled orders, in this date range
    const eligibleParcels = db
      .prepare(
        `SELECT p.id AS parcel_id
         FROM parcels p
         JOIN orders o ON o.id = p.order_id
         WHERE p.assigned_staff_id = ?
           AND p.parcel_status = 'Delivered'
           AND LOWER(o.order_status) != 'cancelled'
           AND p.delivered_at IS NOT NULL
           AND p.delivered_at >= ?
           AND p.delivered_at <= ?`
      )
      .all(staffId, startIso, endIso) as Array<{ parcel_id: number }>;

    const eligibleSet = new Set(eligibleParcels.map((e) => Number(e.parcel_id)));

    // Clean any allocations previously tied to this salary record that are no longer eligible
    const existingAlloc = db
      .prepare(`SELECT id, parcel_id FROM salary_parcel_allocations WHERE salary_record_id = ?`)
      .all(salaryRecordId) as Array<{ id: number; parcel_id: number }>;
    for (const a of existingAlloc) {
      if (!eligibleSet.has(Number(a.parcel_id))) {
        db.prepare(`DELETE FROM salary_parcel_allocations WHERE id = ?`).run(Number(a.id));
      }
    }

    // Insert non-duplicate allocations (UNIQUE parcel_id guarantees zero double counting)
    const perParcelCredit = staff.paymentType === 'per_parcel' ? staff.perParcelAmount : 0;
    const insAlloc = db.prepare(
      `INSERT OR IGNORE INTO salary_parcel_allocations (
        parcel_id, salary_record_id, staff_id, month, year, amount_credited
      ) VALUES (?, ?, ?, ?, ?, ?)`
    );
    for (const pid of eligibleSet) {
      insAlloc.run(pid, salaryRecordId, staffId, month, year, perParcelCredit);
    }

    const countedRow = db
      .prepare(`SELECT COUNT(*) AS cnt FROM salary_parcel_allocations WHERE salary_record_id = ?`)
      .get(salaryRecordId) as { cnt: number };
    const deliveredCount = Number(countedRow.cnt);

    const baseEarnings =
      staff.paymentType === 'per_parcel'
        ? Math.round(deliveredCount * staff.perParcelAmount * 100) / 100
        : Math.round(staff.monthlySalary * 100) / 100;

    // Strictly separate return pickup allocations — never increment delivered_parcels_count
    const eligibleReturnPickups = db
      .prepare(
        `SELECT rp.id AS return_pickup_id, rp.return_request_id, rp.pickup_incentive_amount
         FROM return_pickups rp
         JOIN return_requests rr ON rr.id = rp.return_request_id
         WHERE rp.assigned_staff_id = ?
           AND rp.pickup_confirmed_at IS NOT NULL
           AND rp.confirmation_photo_url != ''
           AND rr.status NOT IN ('Rejected', 'Return Rejected')
           AND rp.pickup_confirmed_at >= ?
           AND rp.pickup_confirmed_at <= ?`
      )
      .all(staffId, startIso, endIso) as Array<{
      return_pickup_id: number;
      return_request_id: number;
      pickup_incentive_amount: number;
    }>;

    const eligibleReturnSet = new Set(eligibleReturnPickups.map((p) => Number(p.return_pickup_id)));
    const existingReturnAlloc = db
      .prepare(`SELECT id, return_pickup_id FROM salary_return_pickup_allocations WHERE salary_record_id = ?`)
      .all(salaryRecordId) as Array<{ id: number; return_pickup_id: number }>;
    for (const a of existingReturnAlloc) {
      if (!eligibleReturnSet.has(Number(a.return_pickup_id))) {
        db.prepare(`DELETE FROM salary_return_pickup_allocations WHERE id = ?`).run(Number(a.id));
      }
    }

    const insReturnAlloc = db.prepare(
      `INSERT OR IGNORE INTO salary_return_pickup_allocations (
        return_pickup_id, return_request_id, salary_record_id, staff_id, month, year, amount_credited
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (const rp of eligibleReturnPickups) {
      const incentiveCredit =
        Number(rp.pickup_incentive_amount) > 0
          ? Number(rp.pickup_incentive_amount)
          : staff.returnPickupIncentive;
      insReturnAlloc.run(
        Number(rp.return_pickup_id),
        Number(rp.return_request_id),
        salaryRecordId,
        staffId,
        month,
        year,
        incentiveCredit
      );
    }

    const returnAgg = db
      .prepare(
        `SELECT COUNT(*) AS cnt, COALESCE(SUM(amount_credited), 0) AS total
         FROM salary_return_pickup_allocations WHERE salary_record_id = ?`
      )
      .get(salaryRecordId) as { cnt: number; total: number };
    const returnPickupsCount = Number(returnAgg.cnt || 0);
    const returnPickupEarnings = Math.round(Number(returnAgg.total || 0) * 100) / 100;

    const adjSum = db
      .prepare(
        `SELECT
          COALESCE(SUM(CASE WHEN adjustment_type = 'bonus' THEN amount ELSE 0 END), 0) AS bonuses,
          COALESCE(SUM(CASE WHEN adjustment_type = 'deduction' THEN amount ELSE 0 END), 0) AS deductions
         FROM salary_adjustments WHERE salary_record_id = ?`
      )
      .get(salaryRecordId) as { bonuses: number; deductions: number };

    const totalBonuses = Math.round(Number(adjSum.bonuses) * 100) / 100;
    const totalDeductions = Math.round(Number(adjSum.deductions) * 100) / 100;
    const finalSalary = Math.max(
      0,
      Math.round((baseEarnings + returnPickupEarnings + totalBonuses - totalDeductions) * 100) / 100
    );

    const paySum = db
      .prepare(`SELECT COALESCE(SUM(amount), 0) AS paid FROM salary_payments WHERE salary_record_id = ?`)
      .get(salaryRecordId) as { paid: number };
    const totalPaid = Math.round(Number(paySum.paid) * 100) / 100;
    const remainingSalary = Math.max(0, Math.round((finalSalary - totalPaid) * 100) / 100);

    // NEVER auto-mark Paid; only Paid once confirmed payments cover finalSalary
    let paymentStatus: SalaryPaymentStatus = 'Pending';
    if (totalPaid > 0 && remainingSalary <= 0) {
      paymentStatus = 'Paid';
    } else if (totalPaid > 0 && remainingSalary > 0) {
      paymentStatus = 'Partially Paid';
    }

    db.prepare(
      `UPDATE salary_records SET
        payment_type = ?, rate_amount = ?, delivered_parcels_count = ?,
        return_pickups_count = ?, return_pickup_earnings = ?,
        base_earnings = ?, total_bonuses = ?, total_deductions = ?,
        final_salary = ?, total_paid = ?, remaining_salary = ?,
        payment_status = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      staff.paymentType,
      rateAmount,
      deliveredCount,
      returnPickupsCount,
      returnPickupEarnings,
      baseEarnings,
      totalBonuses,
      totalDeductions,
      finalSalary,
      totalPaid,
      remainingSalary,
      paymentStatus,
      salaryRecordId
    );

    db.exec('COMMIT;');
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
    throw err;
  }

  return getSalaryRecordByStaffPeriod(staffId, month, year);
}

export function getSalaryRecordByStaffPeriod(staffId: number, month: number, year: number): SalaryRecord | null {
  const sr = db
    .prepare(
      `SELECT sr.*, s.staff_code, s.full_name, s.job_role, s.is_active
       FROM salary_records sr
       JOIN staff s ON s.id = sr.staff_id
       WHERE sr.staff_id = ? AND sr.month = ? AND sr.year = ?`
    )
    .get(staffId, month, year) as Record<string, unknown> | undefined;
  if (!sr) return null;
  return hydrateSalaryRecord(sr);
}

function hydrateSalaryRecord(sr: Record<string, unknown>): SalaryRecord {
  const id = Number(sr.id);
  const staffId = Number(sr.staff_id);
  const month = Number(sr.month);
  const year = Number(sr.year);
  const { startDate, endDate } = getMonthDateRange(month, year);
  const stats = getStaffParcelStats(staffId, startDate, endDate);

  const adjRows = db
    .prepare(`SELECT * FROM salary_adjustments WHERE salary_record_id = ? ORDER BY id DESC`)
    .all(id) as Array<Record<string, unknown>>;
  const adjustments: SalaryAdjustment[] = adjRows.map((a) => ({
    id: Number(a.id),
    salaryRecordId: Number(a.salary_record_id),
    staffId: Number(a.staff_id),
    adjustmentType: a.adjustment_type as 'bonus' | 'deduction',
    amount: Number(a.amount),
    reason: String(a.reason),
    createdBy: String(a.created_by || ''),
    createdAt: String(a.created_at),
  }));

  const payRows = db
    .prepare(`SELECT * FROM salary_payments WHERE salary_record_id = ? ORDER BY id DESC`)
    .all(id) as Array<Record<string, unknown>>;
  const payments: SalaryPaymentRecord[] = payRows.map((p) => ({
    id: Number(p.id),
    salaryRecordId: Number(p.salary_record_id),
    staffId: Number(p.staff_id),
    amount: Number(p.amount),
    paymentDate: String(p.payment_date),
    paymentMethod: p.payment_method as SalaryPaymentMethod,
    transactionReference: String(p.transaction_reference || ''),
    notes: String(p.notes || ''),
    recordedBy: String(p.recorded_by || ''),
    createdAt: String(p.created_at),
  }));

  return {
    id,
    staffId,
    staffCode: String(sr.staff_code || ''),
    staffName: String(sr.full_name || ''),
    jobRole: sr.job_role as StaffJobRole,
    isActive: Boolean(sr.is_active),
    month,
    year,
    paymentType: sr.payment_type as StaffPaymentType,
    rateAmount: Number(sr.rate_amount),
    deliveredParcelsCount: Number(sr.delivered_parcels_count),
    assignedParcelsCount: stats.totalAssigned,
    pendingParcelsCount: stats.pending,
    failedParcelsCount: stats.failed,
    returnedParcelsCount: stats.returned,
    returnPickupsCount: Number(sr.return_pickups_count || 0),
    returnPickupEarnings: Number(sr.return_pickup_earnings || 0),
    baseEarnings: Number(sr.base_earnings),
    totalBonuses: Number(sr.total_bonuses),
    totalDeductions: Number(sr.total_deductions),
    finalSalary: Number(sr.final_salary),
    totalPaid: Number(sr.total_paid),
    remainingSalary: Number(sr.remaining_salary),
    paymentStatus: sr.payment_status as SalaryPaymentStatus,
    generatedAt: String(sr.generated_at),
    updatedAt: String(sr.updated_at),
    adjustments,
    payments,
  };
}

export function recalculateAllStaffSalaries(month: number, year: number, actorEmail = 'system'): SalaryRecord[] {
  const allStaff = db.prepare(`SELECT id FROM staff WHERE is_active = 1`).all() as Array<{ id: number }>;
  for (const s of allStaff) {
    recalculateSalaryRecord(Number(s.id), month, year, actorEmail);
  }
  return listSalaryRecords(month, year);
}

export function listSalaryRecords(month: number, year: number, query?: string): SalaryRecord[] {
  const activeStaff = listStaff({ query, activeOnly: false });
  // Ensure every active staff member (or matching existing record) has a synchronized record
  for (const st of activeStaff) {
    const exists = db
      .prepare(`SELECT id FROM salary_records WHERE staff_id = ? AND month = ? AND year = ?`)
      .get(st.id, month, year);
    if (exists || st.isActive) {
      recalculateSalaryRecord(st.id, month, year);
    }
  }

  const q = query && query.trim() ? `%${query.trim().toLowerCase()}%` : null;
  const rows = q
    ? (db
        .prepare(
          `SELECT sr.*, s.staff_code, s.full_name, s.job_role, s.is_active
           FROM salary_records sr
           JOIN staff s ON s.id = sr.staff_id
           WHERE sr.month = ? AND sr.year = ?
             AND (LOWER(s.full_name) LIKE ? OR LOWER(s.staff_code) LIKE ?)
           ORDER BY sr.final_salary DESC, s.id ASC`
        )
        .all(month, year, q, q) as Array<Record<string, unknown>>)
    : (db
        .prepare(
          `SELECT sr.*, s.staff_code, s.full_name, s.job_role, s.is_active
           FROM salary_records sr
           JOIN staff s ON s.id = sr.staff_id
           WHERE sr.month = ? AND sr.year = ?
           ORDER BY sr.final_salary DESC, s.id ASC`
        )
        .all(month, year) as Array<Record<string, unknown>>);

  return rows.map(hydrateSalaryRecord);
}

export function addSalaryAdjustment(params: {
  salaryRecordId: number;
  adjustmentType: 'bonus' | 'deduction';
  amount: number;
  reason: string;
  actorEmail: string;
}): { salaryRecord: SalaryRecord } | { error: string; statusCode: number } {
  const sr = db.prepare(`SELECT * FROM salary_records WHERE id = ?`).get(params.salaryRecordId) as
    | Record<string, unknown>
    | undefined;
  if (!sr) {
    return { error: 'Salary record not found.', statusCode: 404 };
  }
  const amount = Number(params.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { error: 'Adjustment amount must be greater than zero.', statusCode: 400 };
  }
  const reason = String(params.reason || '').trim();
  if (params.adjustmentType === 'deduction' && reason.length < 3) {
    return {
      error: 'A mandatory admin-recorded reason (at least 3 characters) is required for any deduction.',
      statusCode: 400,
    };
  }
  const finalReason = reason || 'Performance bonus';

  db.prepare(
    `INSERT INTO salary_adjustments (salary_record_id, staff_id, adjustment_type, amount, reason, created_by)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(params.salaryRecordId, Number(sr.staff_id), params.adjustmentType, amount, finalReason, params.actorEmail);

  const updated = recalculateSalaryRecord(Number(sr.staff_id), Number(sr.month), Number(sr.year), params.actorEmail)!;

  logBusinessAudit({
    entityType: 'salary',
    entityId: `${updated.staffCode}-${updated.year}-${monthPadded(updated.month)}`,
    action: params.adjustmentType === 'bonus' ? 'add_bonus' : 'add_deduction',
    summary: `Recorded ${params.adjustmentType} of ₹${amount} for ${updated.staffName} (${updated.staffCode}): ${finalReason}`,
    after: { adjustmentType: params.adjustmentType, amount, reason: finalReason, finalSalary: updated.finalSalary },
    actorEmail: params.actorEmail,
  });

  return { salaryRecord: updated };
}

export function recordSalaryPayment(params: {
  salaryRecordId: number;
  amount: number;
  paymentDate?: string;
  paymentMethod?: SalaryPaymentMethod;
  transactionReference?: string;
  notes?: string;
  actorEmail: string;
}): { salaryRecord: SalaryRecord } | { error: string; statusCode: number } {
  const sr = db.prepare(`SELECT * FROM salary_records WHERE id = ?`).get(params.salaryRecordId) as
    | Record<string, unknown>
    | undefined;
  if (!sr) {
    return { error: 'Salary record not found.', statusCode: 404 };
  }
  const updatedBefore = recalculateSalaryRecord(Number(sr.staff_id), Number(sr.month), Number(sr.year), params.actorEmail)!;

  const amount = Math.round((Number(params.amount) || 0) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) {
    return { error: 'Payment amount must be greater than zero.', statusCode: 400 };
  }
  if (amount > updatedBefore.remainingSalary + 0.01) {
    return {
      error: `Payment amount (₹${amount}) exceeds remaining payable balance (₹${updatedBefore.remainingSalary}).`,
      statusCode: 400,
    };
  }
  const paymentMethod: SalaryPaymentMethod = ALLOWED_PAYMENT_METHODS.includes(
    params.paymentMethod as SalaryPaymentMethod
  )
    ? (params.paymentMethod as SalaryPaymentMethod)
    : 'UPI';
  const paymentDate = String(params.paymentDate || '').trim() || new Date().toISOString().slice(0, 10);
  const transactionReference = String(params.transactionReference || '').trim();
  const notes = String(params.notes || '').trim();

  db.prepare(
    `INSERT INTO salary_payments (
      salary_record_id, staff_id, amount, payment_date, payment_method, transaction_reference, notes, recorded_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.salaryRecordId,
    Number(sr.staff_id),
    amount,
    paymentDate,
    paymentMethod,
    transactionReference,
    notes,
    params.actorEmail
  );

  const updatedAfter = recalculateSalaryRecord(Number(sr.staff_id), Number(sr.month), Number(sr.year), params.actorEmail)!;

  logBusinessAudit({
    entityType: 'salary_payment',
    entityId: `${updatedAfter.staffCode}-${updatedAfter.year}-${monthPadded(updatedAfter.month)}`,
    action: 'record_payment',
    summary: `Paid ₹${amount} via ${paymentMethod} to ${updatedAfter.staffName} (${updatedAfter.staffCode}). Status: ${updatedAfter.paymentStatus}.`,
    before: { totalPaid: updatedBefore.totalPaid, remainingSalary: updatedBefore.remainingSalary, paymentStatus: updatedBefore.paymentStatus },
    after: { totalPaid: updatedAfter.totalPaid, remainingSalary: updatedAfter.remainingSalary, paymentStatus: updatedAfter.paymentStatus, transactionReference },
    actorEmail: params.actorEmail,
  });

  return { salaryRecord: updatedAfter };
}

export function getMonthlyEmployeeReports(filters: {
  staffId?: number;
  query?: string;
  month: number;
  year: number;
  startDate?: string;
  endDate?: string;
}): MonthlyStaffReport[] {
  const defaultRange = getMonthDateRange(filters.month, filters.year);
  const startDate = String(filters.startDate || '').trim() || defaultRange.startDate;
  const endDate = String(filters.endDate || '').trim() || defaultRange.endDate;

  let staffList: StaffMember[] = [];
  if (filters.staffId) {
    const one = getStaffById(filters.staffId);
    if (one) staffList = [one];
  } else {
    staffList = listStaff({ query: filters.query });
  }

  return staffList.map((st) => {
    const sr = recalculateSalaryRecord(st.id, filters.month, filters.year)!;
    const stats = getStaffParcelStats(st.id, startDate, endDate);

    const startIso = `${startDate} 00:00:00`;
    const endIso = `${endDate} 23:59:59`;
    const returnPickupRows = db
      .prepare(
        `SELECT rp.id, rp.return_request_id, rr.return_number, o.customer_name,
                rp.collected_date, rp.collected_time, rp.pickup_confirmed_at,
                rp.pickup_incentive_amount, rp.pickup_status
         FROM return_pickups rp
         JOIN return_requests rr ON rr.id = rp.return_request_id
         JOIN orders o ON o.id = rr.order_id
         WHERE rp.assigned_staff_id = ?
           AND rp.pickup_confirmed_at IS NOT NULL
           AND rp.pickup_confirmed_at >= ?
           AND rp.pickup_confirmed_at <= ?
         ORDER BY rp.pickup_confirmed_at DESC`
      )
      .all(st.id, startIso, endIso) as Array<Record<string, unknown>>;

    // When custom date range differs from full month, compute period-scoped base earnings accurately
    const isCustomRange = startDate !== defaultRange.startDate || endDate !== defaultRange.endDate;
    const baseEarnings =
      isCustomRange && st.paymentType === 'per_parcel'
        ? Math.round(stats.delivered * st.perParcelAmount * 100) / 100
        : sr.baseEarnings;
    const returnPickupsCount = isCustomRange ? returnPickupRows.length : sr.returnPickupsCount;
    const returnPickupEarnings = isCustomRange
      ? Math.round(
          returnPickupRows.reduce(
            (sum, r) =>
              sum +
              (Number(r.pickup_incentive_amount) > 0
                ? Number(r.pickup_incentive_amount)
                : st.returnPickupIncentive),
            0
          ) * 100
        ) / 100
      : sr.returnPickupEarnings;

    const finalPayableAmount = Math.max(
      0,
      Math.round((baseEarnings + returnPickupEarnings + sr.totalBonuses - sr.totalDeductions) * 100) / 100
    );
    const remainingSalary = Math.max(0, Math.round((finalPayableAmount - sr.totalPaid) * 100) / 100);

    return {
      staff: st,
      month: filters.month,
      year: filters.year,
      startDate,
      endDate,
      totalParcelsAssigned: stats.totalAssigned,
      deliveredParcels: stats.delivered,
      pendingParcels: stats.pending,
      failedDeliveries: stats.failed,
      returnedParcels: stats.returned,
      returnPickupsCount,
      returnPickupIncentiveRate: st.returnPickupIncentive,
      returnPickupEarnings,
      paymentType: st.paymentType,
      paymentPerParcel: st.perParcelAmount,
      fixedMonthlyRate: st.monthlySalary,
      baseEarnings,
      totalBonuses: sr.totalBonuses,
      totalDeductions: sr.totalDeductions,
      deductionDetails: sr.adjustments.filter((a) => a.adjustmentType === 'deduction'),
      bonusDetails: sr.adjustments.filter((a) => a.adjustmentType === 'bonus'),
      previouslyPaidAmount: sr.totalPaid,
      remainingSalary,
      finalPayableAmount,
      paymentStatus: sr.paymentStatus,
      payments: sr.payments,
      parcels: stats.rows.map((p) => ({
        parcelId: Number(p.id),
        parcelCode: String(p.parcel_code),
        orderNumber: String(p.order_number),
        customerName: String(p.customer_name),
        productNames: String(p.product_names),
        orderAmount: Number(p.order_amount),
        parcelStatus: p.parcel_status as ParcelStatus,
        assignedAt: p.assigned_at ? String(p.assigned_at) : null,
        dispatchedAt: p.dispatched_at ? String(p.dispatched_at) : null,
        deliveredAt: p.delivered_at ? String(p.delivered_at) : null,
      })),
      returnPickups: returnPickupRows.map((rp) => ({
        id: Number(rp.id),
        returnRequestId: Number(rp.return_request_id),
        returnNumber: String(rp.return_number),
        customerName: String(rp.customer_name || ''),
        collectedDate: String(rp.collected_date || ''),
        collectedTime: String(rp.collected_time || ''),
        pickupConfirmedAt: rp.pickup_confirmed_at ? String(rp.pickup_confirmed_at) : null,
        pickupIncentiveAmount:
          Number(rp.pickup_incentive_amount) > 0
            ? Number(rp.pickup_incentive_amount)
            : st.returnPickupIncentive,
        pickupStatus: String(rp.pickup_status || ''),
      })),
    };
  });
}

// ==================== COMPANY FINANCIAL DASHBOARD & EXPENSES ====================

function mapExpense(r: Record<string, unknown>): BusinessExpenseRecord {
  return {
    id: Number(r.id),
    expenseCode: String(r.expense_code),
    expenseCategory: r.expense_category as BusinessExpenseRecord['expenseCategory'],
    vendorName: String(r.vendor_name),
    vendorContact: String(r.vendor_contact || ''),
    referenceOrderId: r.reference_order_id ? Number(r.reference_order_id) : null,
    referenceProductId: r.reference_product_id ? Number(r.reference_product_id) : null,
    amount: Number(r.amount || 0),
    paymentStatus: r.payment_status as 'pending' | 'paid',
    paidAmount: Number(r.paid_amount || 0),
    dueDate: String(r.due_date || ''),
    paidAt: r.paid_at ? String(r.paid_at) : null,
    notes: String(r.notes || ''),
    createdBy: String(r.created_by || ''),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function createBusinessExpense(
  input: {
    expenseCategory: BusinessExpenseRecord['expenseCategory'];
    vendorName: string;
    vendorContact?: string;
    referenceOrderId?: number | null;
    referenceProductId?: number | null;
    amount: number;
    paymentStatus?: 'pending' | 'paid';
    paidAmount?: number;
    dueDate?: string;
    notes?: string;
  },
  actorEmail: string
): BusinessExpenseRecord {
  const allowedCats = ['supplier', 'tailor', 'packaging', 'delivery', 'other'];
  const cat = allowedCats.includes(input.expenseCategory) ? input.expenseCategory : 'other';
  const amount = Math.max(0, Number(input.amount) || 0);
  const paymentStatus = input.paymentStatus === 'paid' ? 'paid' : 'pending';
  const paidAmount = paymentStatus === 'paid' ? amount : Math.min(amount, Math.max(0, Number(input.paidAmount) || 0));
  const code = generateUniqueExpenseCode();

  const res = db
    .prepare(
      `INSERT INTO business_expenses (
        expense_code, expense_category, vendor_name, vendor_contact,
        reference_order_id, reference_product_id, amount, payment_status,
        paid_amount, due_date, paid_at, notes, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? = 'paid' THEN datetime('now') ELSE NULL END, ?, ?)`
    )
    .run(
      code,
      cat,
      input.vendorName.trim(),
      String(input.vendorContact || '').trim(),
      input.referenceOrderId ? Number(input.referenceOrderId) : null,
      input.referenceProductId ? Number(input.referenceProductId) : null,
      amount,
      paymentStatus,
      paidAmount,
      String(input.dueDate || '').trim(),
      paymentStatus,
      String(input.notes || '').trim(),
      actorEmail
    );

  const created = mapExpense(
    db.prepare(`SELECT * FROM business_expenses WHERE id = ?`).get(Number(res.lastInsertRowid)) as Record<string, unknown>
  );
  logBusinessAudit({
    entityType: 'expense',
    entityId: created.expenseCode,
    action: 'create',
    summary: `Logged ${created.expenseCategory} expense (${created.expenseCode}) for ${created.vendorName}: ₹${created.amount} (${created.paymentStatus}).`,
    after: created,
    actorEmail,
  });
  return created;
}

export function markBusinessExpensePaid(
  expenseId: number,
  input: { paidAmount?: number; notes?: string },
  actorEmail: string
): BusinessExpenseRecord | null {
  const row = db.prepare(`SELECT * FROM business_expenses WHERE id = ?`).get(expenseId) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;
  const amount = Number(row.amount || 0);
  const nextPaid =
    input.paidAmount !== undefined ? Math.min(amount, Math.max(0, Number(input.paidAmount))) : amount;
  const nextStatus = nextPaid >= amount ? 'paid' : 'pending';

  db.prepare(
    `UPDATE business_expenses SET
      paid_amount = ?,
      payment_status = ?,
      paid_at = CASE WHEN ? = 'paid' THEN COALESCE(paid_at, datetime('now')) ELSE paid_at END,
      notes = CASE WHEN ? != '' THEN trim(notes || ' ' || ?) ELSE notes END,
      updated_at = datetime('now')
     WHERE id = ?`
  ).run(nextPaid, nextStatus, nextStatus, String(input.notes || '').trim(), String(input.notes || '').trim(), expenseId);

  const updated = mapExpense(
    db.prepare(`SELECT * FROM business_expenses WHERE id = ?`).get(expenseId) as Record<string, unknown>
  );
  logBusinessAudit({
    entityType: 'expense',
    entityId: updated.expenseCode,
    action: 'settle',
    summary: `Settled ${updated.expenseCode} (${updated.vendorName}): paid ₹${updated.paidAmount} / ₹${updated.amount} (${updated.paymentStatus}).`,
    after: updated,
    actorEmail,
  });
  return updated;
}

export function getCompanyFinancialSummary(): CompanyFinancialSummary {
  const orderAgg = db
    .prepare(
      `SELECT
        COUNT(CASE WHEN LOWER(order_status) != 'cancelled' THEN 1 END) AS totalCustomerOrders,
        COUNT(CASE WHEN LOWER(order_status) = 'delivered' THEN 1 END) AS deliveredOrdersCount,
        COUNT(CASE WHEN LOWER(order_status) = 'cancelled' THEN 1 END) AS cancelledOrdersCount,
        COALESCE(SUM(CASE WHEN LOWER(order_status) != 'cancelled' THEN total_amount ELSE 0 END), 0) AS totalSales,
        COALESCE(SUM(CASE WHEN LOWER(order_status) != 'cancelled' THEN tax_total ELSE 0 END), 0) AS totalGstCollected
       FROM orders`
    )
    .get() as {
    totalCustomerOrders: number;
    deliveredOrdersCount: number;
    cancelledOrdersCount: number;
    totalSales: number;
    totalGstCollected: number;
  };

  // Unit COGS & fulfillment costs from sold non-cancelled order items (avoids double counting linked expenses)
  const cogsAgg = db
    .prepare(
      `SELECT
        COALESCE(SUM(oi.quantity * (COALESCE(pp.dress_cost, 0) + COALESCE(pp.fabric_cost, 0))), 0) AS dressPurchaseCost,
        COALESCE(SUM(oi.quantity * (COALESCE(pp.stitching_cost, 0) + COALESCE(pp.design_cost, 0) + COALESCE(pp.embroidery_cost, 0) + COALESCE(pp.customization_cost, 0))), 0) AS tailorCost,
        COALESCE(SUM(oi.quantity * COALESCE(pp.packaging_expense, 0)), 0) AS packagingExpense,
        COALESCE(SUM(oi.quantity * COALESCE(pp.delivery_expense, 0)), 0) AS deliveryExpense,
        COALESCE(SUM(oi.quantity * (COALESCE(pp.other_expenses, 0) + COALESCE(pp.additional_material_cost, 0))), 0) AS otherExpense
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       LEFT JOIN product_pricing pp ON pp.product_id = oi.product_id
       WHERE LOWER(o.order_status) != 'cancelled'`
    )
    .get() as {
    dressPurchaseCost: number;
    tailorCost: number;
    packagingExpense: number;
    deliveryExpense: number;
    otherExpense: number;
  };

  // Unlinked operational bills + pending supplier/tailor payables from business_expenses
  const expAgg = db
    .prepare(
      `SELECT
        COALESCE(SUM(CASE WHEN expense_category = 'supplier' AND reference_order_id IS NULL AND reference_product_id IS NULL THEN amount ELSE 0 END), 0) AS standaloneSupplier,
        COALESCE(SUM(CASE WHEN expense_category = 'tailor' AND reference_order_id IS NULL AND reference_product_id IS NULL THEN amount ELSE 0 END), 0) AS standaloneTailor,
        COALESCE(SUM(CASE WHEN expense_category = 'tailor' AND payment_status = 'paid' THEN paid_amount ELSE 0 END), 0) AS paidTailorBills,
        COALESCE(SUM(CASE WHEN expense_category = 'packaging' AND reference_order_id IS NULL AND reference_product_id IS NULL THEN amount ELSE 0 END), 0) AS standalonePackaging,
        COALESCE(SUM(CASE WHEN expense_category = 'delivery' AND reference_order_id IS NULL AND reference_product_id IS NULL THEN amount ELSE 0 END), 0) AS standaloneDelivery,
        COALESCE(SUM(CASE WHEN expense_category = 'other' AND reference_order_id IS NULL AND reference_product_id IS NULL THEN amount ELSE 0 END), 0) AS standaloneOther,
        COALESCE(SUM(CASE WHEN expense_category = 'supplier' AND payment_status = 'pending' THEN MAX(0, amount - paid_amount) ELSE 0 END), 0) AS pendingSupplierPayments,
        COALESCE(SUM(CASE WHEN expense_category = 'tailor' AND payment_status = 'pending' THEN MAX(0, amount - paid_amount) ELSE 0 END), 0) AS pendingTailorPayments
       FROM business_expenses`
    )
    .get() as {
    standaloneSupplier: number;
    standaloneTailor: number;
    paidTailorBills: number;
    standalonePackaging: number;
    standaloneDelivery: number;
    standaloneOther: number;
    pendingSupplierPayments: number;
    pendingTailorPayments: number;
  };

  const salaryAgg = db
    .prepare(
      `SELECT
        COALESCE(SUM(sr.final_salary), 0) AS totalEarned,
        COALESCE(SUM(sr.total_paid), 0) AS totalPaid,
        COALESCE(SUM(CASE WHEN s.job_role = 'delivery_person' THEN sr.remaining_salary ELSE 0 END), 0) AS pendingDeliverySalaries,
        COALESCE(SUM(sr.remaining_salary), 0) AS pendingAllSalaries
       FROM salary_records sr
       JOIN staff s ON s.id = sr.staff_id`
    )
    .get() as {
    totalEarned: number;
    totalPaid: number;
    pendingDeliverySalaries: number;
    pendingAllSalaries: number;
  };

  const recentExpenseRows = db
    .prepare(`SELECT * FROM business_expenses ORDER BY id DESC LIMIT 40`)
    .all() as Array<Record<string, unknown>>;

  const totalSales = Math.round(Number(orderAgg.totalSales) * 100) / 100;
  const totalGstCollected = Math.round(Number(orderAgg.totalGstCollected) * 100) / 100;
  const netSalesExclGst = Math.max(0, Math.round((totalSales - totalGstCollected) * 100) / 100);

  const totalDressPurchaseCosts = Math.round((Number(cogsAgg.dressPurchaseCost) + Number(expAgg.standaloneSupplier)) * 100) / 100;
  const totalTailorCostsEstimated = Math.round((Number(cogsAgg.tailorCost) + Number(expAgg.standaloneTailor)) * 100) / 100;
  const totalTailorPayments = Math.max(
    Math.round(Number(expAgg.paidTailorBills) * 100) / 100,
    Math.max(0, Math.round((totalTailorCostsEstimated - Number(expAgg.pendingTailorPayments)) * 100) / 100)
  );
  const totalPackagingExpenses = Math.round((Number(cogsAgg.packagingExpense) + Number(expAgg.standalonePackaging)) * 100) / 100;
  const totalDeliveryExpenses = Math.round((Number(cogsAgg.deliveryExpense) + Number(expAgg.standaloneDelivery)) * 100) / 100;
  const totalOtherBusinessExpenses = Math.round((Number(cogsAgg.otherExpense) + Number(expAgg.standaloneOther)) * 100) / 100;

  const totalStaffSalariesEarned = Math.round(Number(salaryAgg.totalEarned) * 100) / 100;
  const totalStaffSalariesPaid = Math.round(Number(salaryAgg.totalPaid) * 100) / 100;

  const totalOperatingCosts =
    totalDressPurchaseCosts +
    totalTailorCostsEstimated +
    totalPackagingExpenses +
    totalDeliveryExpenses +
    totalOtherBusinessExpenses +
    totalStaffSalariesEarned;

  // Company profit strictly excludes GST collected
  const actualCompanyProfit = Math.round((netSalesExclGst - totalOperatingCosts) * 100) / 100;

  return {
    totalCustomerOrders: Number(orderAgg.totalCustomerOrders),
    deliveredOrdersCount: Number(orderAgg.deliveredOrdersCount),
    cancelledOrdersCount: Number(orderAgg.cancelledOrdersCount),
    totalSales,
    netSalesExclGst,
    totalGstCollected,
    totalDressPurchaseCosts,
    totalTailorPayments,
    totalTailorCostsEstimated,
    totalDeliveryExpenses,
    totalPackagingExpenses,
    totalOtherBusinessExpenses,
    totalStaffSalariesEarned,
    totalStaffSalariesPaid,
    totalCompanyRevenue: netSalesExclGst,
    actualCompanyProfit,
    pendingSupplierPayments: Math.round(Number(expAgg.pendingSupplierPayments) * 100) / 100,
    pendingTailorPayments: Math.round(Number(expAgg.pendingTailorPayments) * 100) / 100,
    pendingDeliveryStaffSalaries: Math.round(Number(salaryAgg.pendingAllSalaries) * 100) / 100,
    recentExpenses: recentExpenseRows.map(mapExpense),
  };
}

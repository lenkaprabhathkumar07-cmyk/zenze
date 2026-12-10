import crypto from 'node:crypto';
import { db } from './db.ts';
import { listStaff, logBusinessAudit, updateParcelStatus } from './business.ts';
import type {
  EmployeeMonitoringSummary,
  PermissionKey,
  RolePermissionConfig,
  StaffActivityLog,
  StaffJobRole,
  StaffMember,
  StaffPortalRoleKey,
  StitchingTaskRecord,
  StitchingTaskStatus,
  SupportTicketCategory,
  SupportTicketRecord,
  SupportTicketStatus,
} from '../shared/types.ts';

export const STAFF_PORTAL_ROLE_KEYS: StaffPortalRoleKey[] = [
  'product_manager',
  'stitching_manager',
  'payment_manager',
  'parcel_manager',
  'customer_support_manager',
];

export const ALL_PERMISSION_KEYS: PermissionKey[] = [
  'products.create',
  'products.edit',
  'products.submit_approval',
  'products.publish',
  'suppliers.manage',
  'categories.view',
  'stitching.view',
  'stitching.assign_tailor',
  'stitching.view_measurements',
  'stitching.update_charges',
  'stitching.update_progress',
  'stitching.report_problem',
  'payments.view',
  'payments.supplier_records',
  'payments.tailor_records',
  'payments.view_refunds',
  'payments.reports',
  'payments.record_transactions',
  'payments.authorize_refund',
  'parcels.view',
  'parcels.create',
  'parcels.assign_driver',
  'parcels.dispatch',
  'parcels.update_status',
  'parcels.return_pickups',
  'support.view_queries',
  'support.respond_queries',
  'support.cancellations',
  'support.review_returns',
  'support.escalate_refunds',
  'tailor.manage_own_designs',
];

export const PERMISSION_METADATA: Record<
  PermissionKey,
  { label: string; group: string; sensitive?: boolean }
> = {
  'products.create': { label: 'Upload New Dresses', group: 'Product Manager' },
  'products.edit': { label: 'Edit Product, Fabric, Sizes, Cost & Pricing', group: 'Product Manager' },
  'products.submit_approval': { label: 'Submit Products for Admin Approval', group: 'Product Manager' },
  'products.publish': { label: 'Directly Publish / Unpublish Products', group: 'Product Manager', sensitive: true },
  'suppliers.manage': { label: 'Enter & Manage Supplier Details', group: 'Product Manager' },
  'categories.view': { label: 'View Categories', group: 'Product Manager' },

  'stitching.view': { label: 'View Stitching Orders & Customizations', group: 'Stitching Manager' },
  'stitching.assign_tailor': { label: 'Assign Orders to Tailors', group: 'Stitching Manager' },
  'stitching.view_measurements': { label: 'View Customer Measurements', group: 'Stitching Manager' },
  'stitching.update_charges': { label: 'Enter Stitching Charges', group: 'Stitching Manager' },
  'stitching.update_progress': { label: 'Update Progress & Mark Completed', group: 'Stitching Manager' },
  'stitching.report_problem': { label: 'Report Stitching Problems', group: 'Stitching Manager' },

  'payments.view': { label: 'View Customer Payments & Razorpay Refs', group: 'Payment Manager' },
  'payments.supplier_records': { label: 'Maintain Supplier Payment Records', group: 'Payment Manager' },
  'payments.tailor_records': { label: 'Maintain Tailor Payment Records', group: 'Payment Manager' },
  'payments.view_refunds': { label: 'View Refund Requests', group: 'Payment Manager' },
  'payments.reports': { label: 'Prepare Payment Reports', group: 'Payment Manager' },
  'payments.record_transactions': { label: 'Record Payment Transactions', group: 'Payment Manager' },
  'payments.authorize_refund': {
    label: 'Authorize Final Refunds & Financial Approvals',
    group: 'Payment Manager',
    sensitive: true,
  },

  'parcels.view': { label: 'View Packed Orders & Parcel Records', group: 'Parcel Manager' },
  'parcels.create': { label: 'Create / Sync Parcel Records', group: 'Parcel Manager' },
  'parcels.assign_driver': { label: 'Assign Delivery Persons', group: 'Parcel Manager' },
  'parcels.dispatch': { label: 'Manage Dispatch Details', group: 'Parcel Manager' },
  'parcels.update_status': { label: 'Track Delivery & Update Parcel Status', group: 'Parcel Manager' },
  'parcels.return_pickups': { label: 'Assign Return Pickups & View Collected Parcels', group: 'Parcel Manager' },

  'support.view_queries': { label: 'View Customer Queries & Complaints', group: 'Customer Support' },
  'support.respond_queries': { label: 'Respond to Customer Complaints', group: 'Customer Support' },
  'support.cancellations': { label: 'Handle Cancellation Requests', group: 'Customer Support' },
  'support.review_returns': { label: 'Review Return Requests & Communicate Status', group: 'Customer Support' },
  'support.escalate_refunds': { label: 'Escalate Refund Issues to Main Admin', group: 'Customer Support' },
  'tailor.manage_own_designs': { label: 'Post & Manage Own Stitch My Dress Designs', group: 'Tailor Studio' },
};

export function isStaffPortalRole(role: string): role is StaffPortalRoleKey {
  return STAFF_PORTAL_ROLE_KEYS.includes(role as StaffPortalRoleKey);
}

export function getRoleDisplayName(role: StaffJobRole | string): string {
  const map: Record<string, string> = {
    product_manager: 'Product Manager',
    stitching_manager: 'Stitching Manager',
    payment_manager: 'Payment Manager',
    parcel_manager: 'Parcel Manager',
    customer_support_manager: 'Customer Support Manager',
    delivery_person: 'Delivery Driver',
    tailor: 'Master Tailor',
    packer: 'Packer & Dispatch',
    manager: 'Store Manager',
    support: 'Support Associate',
    other: 'Other Staff',
  };
  return map[role] || role;
}

export function listRolePermissions(): RolePermissionConfig[] {
  const rows = db
    .prepare(`SELECT * FROM role_permissions ORDER BY role_key ASC`)
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => {
    let perms: PermissionKey[] = [];
    try {
      const parsed = JSON.parse(String(r.permissions_json || '[]')) as unknown[];
      perms = parsed.filter((p): p is PermissionKey => ALL_PERMISSION_KEYS.includes(p as PermissionKey));
    } catch {
      perms = [];
    }
    return {
      roleKey: r.role_key as StaffPortalRoleKey,
      displayName: String(r.display_name || getRoleDisplayName(String(r.role_key))),
      description: String(r.description || ''),
      permissions: perms,
      isActive: Boolean(r.is_active),
      updatedAt: String(r.updated_at || ''),
    };
  });
}

export function updateRolePermissions(
  roleKey: StaffPortalRoleKey,
  input: {
    displayName?: string;
    description?: string;
    permissions?: PermissionKey[];
    isActive?: boolean;
  },
  actorEmail: string
): RolePermissionConfig | null {
  const existing = db
    .prepare(`SELECT * FROM role_permissions WHERE role_key = ?`)
    .get(roleKey) as Record<string, unknown> | undefined;
  if (!existing) return null;

  const displayName =
    input.displayName !== undefined ? input.displayName.trim() : String(existing.display_name);
  const description =
    input.description !== undefined ? input.description.trim() : String(existing.description);
  const isActive = input.isActive !== undefined ? (input.isActive ? 1 : 0) : Number(existing.is_active);
  const nextPerms =
    input.permissions !== undefined
      ? input.permissions.filter((p): p is PermissionKey => ALL_PERMISSION_KEYS.includes(p))
      : (JSON.parse(String(existing.permissions_json || '[]')) as PermissionKey[]);

  db.prepare(
    `UPDATE role_permissions
     SET display_name = ?, description = ?, permissions_json = ?, is_active = ?, updated_at = datetime('now')
     WHERE role_key = ?`
  ).run(displayName || getRoleDisplayName(roleKey), description, JSON.stringify(nextPerms), isActive, roleKey);

  logBusinessAudit({
    entityType: 'role_permissions',
    entityId: roleKey,
    action: 'update',
    summary: `Updated role permissions for ${displayName} (${nextPerms.length} permissions, ${isActive ? 'active' : 'disabled'}).`,
    before: existing,
    after: { displayName, description, permissions: nextPerms, isActive: Boolean(isActive) },
    actorEmail,
  });

  return listRolePermissions().find((r) => r.roleKey === roleKey) || null;
}

export function resolveEffectivePermissionsForStaff(staffRow: {
  jobRole: StaffJobRole;
  customPermissions: PermissionKey[] | null;
}): PermissionKey[] {
  if (Array.isArray(staffRow.customPermissions)) {
    return staffRow.customPermissions.filter((p) => ALL_PERMISSION_KEYS.includes(p));
  }
  const roleCfg = db
    .prepare(`SELECT permissions_json, is_active FROM role_permissions WHERE role_key = ?`)
    .get(staffRow.jobRole) as { permissions_json: string; is_active: number } | undefined;
  if (!roleCfg || !roleCfg.is_active) return [];
  try {
    const parsed = JSON.parse(roleCfg.permissions_json || '[]') as unknown[];
    return parsed.filter((p): p is PermissionKey => ALL_PERMISSION_KEYS.includes(p as PermissionKey));
  } catch {
    return [];
  }
}

// ==================== STAFF ACTIVITY LOGGING ====================

export function logStaffActivity(params: {
  staffId?: number | null;
  userId?: number | null;
  staffCode?: string;
  roleKey?: string;
  eventType: string;
  summary: string;
  metadata?: unknown;
}): void {
  db.prepare(
    `INSERT INTO staff_activity_logs (staff_id, user_id, staff_code, role_key, event_type, summary, metadata_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.staffId ?? null,
    params.userId ?? null,
    String(params.staffCode || ''),
    String(params.roleKey || ''),
    String(params.eventType || 'action'),
    String(params.summary || ''),
    params.metadata !== undefined ? JSON.stringify(params.metadata) : '{}'
  );
}

export function listStaffActivityLogs(filters?: {
  staffId?: number;
  query?: string;
  limit?: number;
}): StaffActivityLog[] {
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (filters?.staffId) {
    conditions.push(`l.staff_id = ?`);
    params.push(filters.staffId);
  }
  if (filters?.query && filters.query.trim()) {
    const q = `%${filters.query.trim().toLowerCase()}%`;
    conditions.push(`(LOWER(l.staff_code) LIKE ? OR LOWER(l.summary) LIKE ? OR LOWER(COALESCE(s.full_name, '')) LIKE ?)`);
    params.push(q, q, q);
  }

  const limit = Math.min(300, Math.max(1, Number(filters?.limit) || 100));
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT l.*, s.full_name AS staff_name
       FROM staff_activity_logs l
       LEFT JOIN staff s ON s.id = l.staff_id
       ${where}
       ORDER BY l.id DESC
       LIMIT ?`
    )
    .all(...params, limit) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: Number(r.id),
    staffId: r.staff_id === null || r.staff_id === undefined ? null : Number(r.staff_id),
    userId: r.user_id === null || r.user_id === undefined ? null : Number(r.user_id),
    staffCode: String(r.staff_code || ''),
    staffName: r.staff_name ? String(r.staff_name) : undefined,
    roleKey: String(r.role_key || ''),
    eventType: String(r.event_type || ''),
    summary: String(r.summary || ''),
    metadataJson: String(r.metadata_json || '{}'),
    createdAt: String(r.created_at || ''),
  }));
}

// ==================== EMPLOYEE MONITORING & WORK REPORTS ====================

export function getEmployeeMonitoringSummaries(filters?: {
  query?: string;
  role?: string;
  month?: number;
  year?: number;
}): EmployeeMonitoringSummary[] {
  const now = new Date();
  const month = Math.min(12, Math.max(1, Number(filters?.month) || now.getUTCMonth() + 1));
  const year = Math.min(2100, Math.max(2000, Number(filters?.year) || now.getUTCFullYear()));
  const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;

  const staffList = listStaff({ query: filters?.query, role: filters?.role });
  return staffList.map((staff) => {
    const recentActivities = listStaffActivityLogs({ staffId: staff.id, limit: 15 });
    let tasksAssigned = 0;
    let tasksCompleted = 0;
    let pendingTasks = 0;
    let lastCompletionDate: string | null = null;
    let monthlyDeliveryParcels = 0;
    let monthlyReturnPickups = 0;

    const parcelStats = db
      .prepare(
        `SELECT
           COUNT(*) AS totalAssigned,
           SUM(CASE WHEN parcel_status = 'Delivered' THEN 1 ELSE 0 END) AS deliveredCount,
           SUM(CASE WHEN parcel_status NOT IN ('Delivered', 'Returned', 'Delivery Failed') THEN 1 ELSE 0 END) AS pendingCount,
           MAX(CASE WHEN parcel_status = 'Delivered' THEN delivered_at ELSE NULL END) AS lastDelAt
         FROM parcels
         WHERE assigned_staff_id = ?`
      )
      .get(staff.id) as Record<string, unknown>;

    const monthParcelRow = db
      .prepare(
        `SELECT COUNT(*) AS c FROM parcels
         WHERE assigned_staff_id = ? AND parcel_status = 'Delivered'
           AND COALESCE(delivered_at, updated_at) LIKE ?`
      )
      .get(staff.id, `${monthPrefix}%`) as { c: number };
    monthlyDeliveryParcels = Number(monthParcelRow?.c || 0);

    const monthPickupRow = db
      .prepare(
        `SELECT COUNT(*) AS c FROM return_pickups
         WHERE assigned_staff_id = ? AND pickup_confirmed_at IS NOT NULL
           AND pickup_confirmed_at LIKE ?`
      )
      .get(staff.id, `${monthPrefix}%`) as { c: number };
    monthlyReturnPickups = Number(monthPickupRow?.c || 0);

    if (staff.jobRole === 'delivery_person') {
      const rpStats = db
        .prepare(
          `SELECT
             COUNT(*) AS totalPickups,
             SUM(CASE WHEN pickup_confirmed_at IS NOT NULL THEN 1 ELSE 0 END) AS donePickups,
             SUM(CASE WHEN pickup_confirmed_at IS NULL THEN 1 ELSE 0 END) AS openPickups,
             MAX(pickup_confirmed_at) AS lastPickupAt
           FROM return_pickups
           WHERE assigned_staff_id = ?`
        )
        .get(staff.id) as Record<string, unknown>;

      tasksAssigned = Number(parcelStats.totalAssigned || 0) + Number(rpStats.totalPickups || 0);
      tasksCompleted = Number(parcelStats.deliveredCount || 0) + Number(rpStats.donePickups || 0);
      pendingTasks = Number(parcelStats.pendingCount || 0) + Number(rpStats.openPickups || 0);
      const d1 = parcelStats.lastDelAt ? String(parcelStats.lastDelAt) : '';
      const d2 = rpStats.lastPickupAt ? String(rpStats.lastPickupAt) : '';
      lastCompletionDate = d1 && d2 ? (d1 > d2 ? d1 : d2) : d1 || d2 || null;
    } else if (staff.jobRole === 'tailor') {
      const stStats = db
        .prepare(
          `SELECT
             COUNT(*) AS total,
             SUM(CASE WHEN stitching_status = 'Completed' THEN 1 ELSE 0 END) AS done,
             SUM(CASE WHEN stitching_status != 'Completed' THEN 1 ELSE 0 END) AS open,
             MAX(completed_at) AS lastDone
           FROM stitching_tasks
           WHERE assigned_tailor_staff_id = ?`
        )
        .get(staff.id) as Record<string, unknown>;
      tasksAssigned = Number(stStats.total || 0);
      tasksCompleted = Number(stStats.done || 0);
      pendingTasks = Number(stStats.open || 0);
      lastCompletionDate = stStats.lastDone ? String(stStats.lastDone) : null;
    } else if (staff.jobRole === 'product_manager') {
      const prStats = db
        .prepare(
          `SELECT
             COUNT(*) AS total,
             SUM(CASE WHEN approval_status = 'approved' THEN 1 ELSE 0 END) AS done,
             SUM(CASE WHEN approval_status IN ('draft', 'pending_approval') THEN 1 ELSE 0 END) AS open,
             MAX(COALESCE(approved_at, submitted_at, updated_at)) AS lastDone
           FROM products
           WHERE submitted_by_staff_id = ?`
        )
        .get(staff.id) as Record<string, unknown>;
      tasksAssigned = Number(prStats.total || 0);
      tasksCompleted = Number(prStats.done || 0);
      pendingTasks = Number(prStats.open || 0);
      lastCompletionDate = prStats.lastDone ? String(prStats.lastDone) : null;
    } else if (staff.jobRole === 'customer_support_manager') {
      const tkStats = db
        .prepare(
          `SELECT
             COUNT(*) AS total,
             SUM(CASE WHEN status IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) AS done,
             SUM(CASE WHEN status IN ('Open', 'In Progress', 'Escalated to Admin') THEN 1 ELSE 0 END) AS open,
             MAX(resolved_at) AS lastDone
           FROM customer_support_tickets
           WHERE handled_by_staff_id = ?`
        )
        .get(staff.id) as Record<string, unknown>;
      tasksAssigned = Number(tkStats.total || 0);
      tasksCompleted = Number(tkStats.done || 0);
      pendingTasks = Number(tkStats.open || 0);
      lastCompletionDate = tkStats.lastDone ? String(tkStats.lastDone) : null;
    } else {
      // Activity-based calculation for Stitching Manager, Payment Manager, Parcel Manager
      const actCompleted = db
        .prepare(
          `SELECT COUNT(*) AS done, MAX(created_at) AS lastAt
           FROM staff_activity_logs
           WHERE staff_id = ? AND event_type IN ('task_completed', 'action')`
        )
        .get(staff.id) as { done: number; lastAt: string | null };

      if (staff.jobRole === 'stitching_manager') {
        const allSt = db
          .prepare(
            `SELECT COUNT(*) AS total,
                    SUM(CASE WHEN stitching_status = 'Completed' THEN 1 ELSE 0 END) AS done,
                    SUM(CASE WHEN stitching_status != 'Completed' THEN 1 ELSE 0 END) AS open,
                    MAX(completed_at) AS lastDone
             FROM stitching_tasks`
          )
          .get() as Record<string, unknown>;
        tasksAssigned = Number(allSt.total || 0);
        tasksCompleted = Math.max(Number(actCompleted.done || 0), Number(allSt.done || 0));
        pendingTasks = Number(allSt.open || 0);
        lastCompletionDate = allSt.lastDone ? String(allSt.lastDone) : actCompleted.lastAt || null;
      } else if (staff.jobRole === 'parcel_manager') {
        const allP = db
          .prepare(
            `SELECT COUNT(*) AS total,
                    SUM(CASE WHEN parcel_status = 'Delivered' THEN 1 ELSE 0 END) AS done,
                    SUM(CASE WHEN parcel_status NOT IN ('Delivered', 'Returned', 'Delivery Failed') THEN 1 ELSE 0 END) AS open
             FROM parcels`
          )
          .get() as Record<string, unknown>;
        tasksAssigned = Number(allP.total || 0);
        tasksCompleted = Number(actCompleted.done || 0);
        pendingTasks = Number(allP.open || 0);
        lastCompletionDate = actCompleted.lastAt || null;
      } else {
        const openExp = db
          .prepare(`SELECT COUNT(*) AS c FROM business_expenses WHERE payment_status = 'pending'`)
          .get() as { c: number };
        tasksAssigned = Number(actCompleted.done || 0) + Number(openExp.c || 0);
        tasksCompleted = Number(actCompleted.done || 0);
        pendingTasks = Number(openExp.c || 0);
        lastCompletionDate = actCompleted.lastAt || null;
      }
    }

    return {
      staff,
      roleDisplayName: getRoleDisplayName(staff.jobRole),
      tasksAssigned,
      tasksCompleted,
      pendingTasks,
      lastCompletionDate,
      recentActivities,
      monthlyDeliveryParcels,
      monthlyReturnPickups,
    };
  });
}

// ==================== STITCHING MANAGER WORKFLOW ====================

export function syncStitchingTasksFromOrders(): void {
  const customItems = db
    .prepare(
      `SELECT oi.id AS order_item_id, oi.order_id, o.order_status
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE oi.product_type = 'custom_stitching'
         AND NOT EXISTS (
           SELECT 1 FROM stitching_tasks st
           WHERE st.order_id = oi.order_id AND st.order_item_id = oi.id
         )`
    )
    .all() as Array<{ order_item_id: number; order_id: number; order_status: string }>;

  const insertTask = db.prepare(
    `INSERT OR IGNORE INTO stitching_tasks (order_id, order_item_id, stitching_status, updated_by)
     VALUES (?, ?, ?, 'system')`
  );
  for (const row of customItems) {
    const initialStatus: StitchingTaskStatus =
      row.order_status === 'Stitching Completed' ||
      row.order_status === 'Quality Check' ||
      row.order_status === 'Packed' ||
      row.order_status === 'Shipped' ||
      row.order_status === 'Delivered'
        ? 'Completed'
        : row.order_status === 'Stitching Started'
          ? 'In Stitching'
          : row.order_status === 'Measurements Received'
            ? 'Measurements Verified'
            : 'Pending';
    insertTask.run(row.order_id, row.order_item_id, initialStatus);
  }
}

export function listStitchingTasks(filters?: {
  status?: string;
  tailorStaffId?: number;
  search?: string;
}): StitchingTaskRecord[] {
  syncStitchingTasksFromOrders();

  const conditions: string[] = [];
  const params: Array<string | number> = [];
  if (filters?.status && filters.status !== 'all') {
    conditions.push(`st.stitching_status = ?`);
    params.push(filters.status);
  }
  if (filters?.tailorStaffId) {
    conditions.push(`st.assigned_tailor_staff_id = ?`);
    params.push(filters.tailorStaffId);
  }
  if (filters?.search && filters.search.trim()) {
    const q = `%${filters.search.trim().toLowerCase()}%`;
    conditions.push(
      `(LOWER(o.order_number) LIKE ? OR LOWER(o.customer_name) LIKE ? OR LOWER(oi.product_name) LIKE ? OR LOWER(st.assigned_tailor_name) LIKE ?)`
    );
    params.push(q, q, q, q);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT st.*,
              o.order_number, o.customer_name, o.customer_phone, o.order_status,
              oi.product_name, oi.color_image_url, oi.color_name, oi.size_code, oi.quantity, oi.customization_notes,
              m.status AS measurement_status, m.measurements_json, m.notes AS measurement_notes,
              s.staff_code AS tailor_code
       FROM stitching_tasks st
       JOIN orders o ON o.id = st.order_id
       LEFT JOIN order_items oi ON oi.id = st.order_item_id
       LEFT JOIN measurements m ON m.order_id = st.order_id AND (m.order_item_id = st.order_item_id OR st.order_item_id IS NULL)
       LEFT JOIN staff s ON s.id = st.assigned_tailor_staff_id
       ${where}
       ORDER BY st.updated_at DESC, st.id DESC`
    )
    .all(...params) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: Number(r.id),
    orderId: Number(r.order_id),
    orderNumber: String(r.order_number || ''),
    orderItemId: r.order_item_id ? Number(r.order_item_id) : null,
    customerName: String(r.customer_name || ''),
    customerPhone: String(r.customer_phone || ''),
    productName: String(r.product_name || 'Custom Garment'),
    productImage: String(r.color_image_url || ''),
    colorName: String(r.color_name || ''),
    sizeCode: String(r.size_code || 'Custom'),
    quantity: Number(r.quantity || 1),
    orderStatus: String(r.order_status || ''),
    measurementStatus: String(r.measurement_status || 'pending'),
    measurementsJson: String(r.measurements_json || '{}'),
    measurementNotes: String(r.measurement_notes || ''),
    customizationNotes: String(r.customization_notes || ''),
    assignedTailorStaffId: r.assigned_tailor_staff_id ? Number(r.assigned_tailor_staff_id) : null,
    assignedTailorCode: String(r.tailor_code || ''),
    assignedTailorName: String(r.assigned_tailor_name || ''),
    stitchingCharges: Number(r.stitching_charges || 0),
    stitchingStatus: (String(r.stitching_status || 'Pending') as StitchingTaskStatus),
    problemReport: String(r.problem_report || ''),
    problemReportedAt: r.problem_reported_at ? String(r.problem_reported_at) : null,
    notes: String(r.notes || ''),
    updatedBy: String(r.updated_by || ''),
    completedAt: r.completed_at ? String(r.completed_at) : null,
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || ''),
  }));
}

export function updateStitchingTask(
  taskId: number,
  input: {
    assignedTailorStaffId?: number | null;
    stitchingCharges?: number;
    stitchingStatus?: StitchingTaskStatus;
    problemReport?: string;
    notes?: string;
  },
  actor: { email: string; staffId?: number | null; staffCode?: string; roleKey?: string }
): StitchingTaskRecord | { error: string; statusCode: number } {
  const existing = db.prepare(`SELECT * FROM stitching_tasks WHERE id = ?`).get(taskId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    return { error: 'Stitching task not found.', statusCode: 404 };
  }

  let tailorStaffId =
    input.assignedTailorStaffId !== undefined
      ? input.assignedTailorStaffId
      : existing.assigned_tailor_staff_id
        ? Number(existing.assigned_tailor_staff_id)
        : null;
  let tailorName = String(existing.assigned_tailor_name || '');

  if (input.assignedTailorStaffId !== undefined) {
    if (tailorStaffId) {
      const sRow = db
        .prepare(`SELECT id, full_name, is_active FROM staff WHERE id = ?`)
        .get(tailorStaffId) as { id: number; full_name: string; is_active: number } | undefined;
      if (!sRow) {
        return { error: 'Selected tailor staff record not found.', statusCode: 404 };
      }
      tailorName = sRow.full_name;
    } else {
      tailorName = '';
    }
  }

  const nextCharges =
    input.stitchingCharges !== undefined
      ? Math.max(0, Number(input.stitchingCharges) || 0)
      : Number(existing.stitching_charges || 0);

  const allowedStatuses: StitchingTaskStatus[] = [
    'Pending',
    'Assigned to Tailor',
    'Measurements Verified',
    'In Stitching',
    'Completed',
    'Problem Reported',
  ];
  let nextStatus = String(existing.stitching_status || 'Pending') as StitchingTaskStatus;
  if (input.stitchingStatus && allowedStatuses.includes(input.stitchingStatus)) {
    nextStatus = input.stitchingStatus;
  } else if (input.assignedTailorStaffId && nextStatus === 'Pending') {
    nextStatus = 'Assigned to Tailor';
  }

  const problemReport =
    input.problemReport !== undefined ? input.problemReport.trim() : String(existing.problem_report || '');
  const problemReportedAt =
    nextStatus === 'Problem Reported' || (input.problemReport && input.problemReport.trim())
      ? existing.problem_reported_at
        ? String(existing.problem_reported_at)
        : new Date().toISOString()
      : existing.problem_reported_at
        ? String(existing.problem_reported_at)
        : null;

  const completedAt =
    nextStatus === 'Completed'
      ? existing.completed_at
        ? String(existing.completed_at)
        : new Date().toISOString()
      : null;

  const notes = input.notes !== undefined ? input.notes.trim() : String(existing.notes || '');

  db.prepare(
    `UPDATE stitching_tasks
     SET assigned_tailor_staff_id = ?,
         assigned_tailor_name = ?,
         stitching_charges = ?,
         stitching_status = ?,
         problem_report = ?,
         problem_reported_at = ?,
         notes = ?,
         updated_by = ?,
         completed_at = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    tailorStaffId,
    tailorName,
    nextCharges,
    nextStatus,
    problemReport,
    problemReportedAt,
    notes,
    actor.email,
    completedAt,
    taskId
  );

  // Sync custom order status safely for non-dispatched orders
  const orderId = Number(existing.order_id);
  const ord = db.prepare(`SELECT order_status, order_number FROM orders WHERE id = ?`).get(orderId) as
    | { order_status: string; order_number: string }
    | undefined;
  if (ord && !['Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'].includes(ord.order_status)) {
    if (nextStatus === 'In Stitching') {
      db.prepare(`UPDATE orders SET order_status = 'Stitching Started', updated_at = datetime('now') WHERE id = ?`).run(
        orderId
      );
    } else if (nextStatus === 'Completed') {
      db.prepare(`UPDATE orders SET order_status = 'Stitching Completed', updated_at = datetime('now') WHERE id = ?`).run(
        orderId
      );
    }
  }

  // Record tailor expense if charges > 0 and tailor assigned and completed
  if (nextStatus === 'Completed' && nextCharges > 0 && tailorName) {
    const existingExp = db
      .prepare(
        `SELECT id FROM business_expenses
         WHERE expense_category = 'tailor' AND reference_order_id = ? AND vendor_name = ? LIMIT 1`
      )
      .get(orderId, tailorName);
    if (!existingExp) {
      db.prepare(
        `INSERT INTO business_expenses (
          expense_code, expense_category, vendor_name, reference_order_id, amount, payment_status, notes, created_by
        ) VALUES (?, 'tailor', ?, ?, ?, 'pending', ?, ?)`
      ).run(
        `ZKEXP-${Date.now()}-${taskId}`,
        tailorName,
        orderId,
        nextCharges,
        `Stitching charge recorded for Order ${ord?.order_number || orderId}`,
        actor.email
      );
    }
  }

  logBusinessAudit({
    entityType: 'stitching_task',
    entityId: String(taskId),
    action: nextStatus === 'Completed' ? 'completed' : 'update',
    summary: `Stitching task #${taskId} (${ord?.order_number || orderId}) updated to ${nextStatus}${tailorName ? ` (Tailor: ${tailorName})` : ''}.`,
    before: existing,
    after: { assignedTailorStaffId: tailorStaffId, tailorName, stitchingCharges: nextCharges, stitchingStatus: nextStatus },
    actorEmail: actor.email,
  });

  if (actor.staffId) {
    logStaffActivity({
      staffId: actor.staffId,
      staffCode: actor.staffCode,
      roleKey: actor.roleKey || 'stitching_manager',
      eventType: nextStatus === 'Completed' ? 'task_completed' : 'action',
      summary: `Updated stitching order ${ord?.order_number || orderId} to ${nextStatus}`,
      metadata: { taskId, tailorName, nextCharges },
    });
  }

  const updated = listStitchingTasks().find((t) => t.id === taskId);
  return updated || { error: 'Failed to load updated stitching task.', statusCode: 500 };
}

// ==================== CUSTOMER SUPPORT TICKETS ====================

function mapSupportTicket(r: Record<string, unknown>): SupportTicketRecord {
  return {
    id: Number(r.id),
    ticketNumber: String(r.ticket_number || ''),
    userId: r.user_id ? Number(r.user_id) : null,
    customerName: String(r.customer_name || ''),
    customerEmail: String(r.customer_email || ''),
    customerPhone: String(r.customer_phone || ''),
    orderId: r.order_id ? Number(r.order_id) : null,
    orderNumber: String(r.order_number || ''),
    returnRequestId: r.return_request_id ? Number(r.return_request_id) : null,
    category: (String(r.category || 'query') as SupportTicketCategory),
    subject: String(r.subject || ''),
    message: String(r.message || ''),
    status: (String(r.status || 'Open') as SupportTicketStatus),
    staffReply: String(r.staff_reply || ''),
    escalatedToAdmin: Boolean(r.escalated_to_admin),
    escalationReason: String(r.escalation_reason || ''),
    handledByStaffId: r.handled_by_staff_id ? Number(r.handled_by_staff_id) : null,
    handledByName: String(r.handled_by_name || ''),
    resolvedAt: r.resolved_at ? String(r.resolved_at) : null,
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || ''),
  };
}

export function listSupportTickets(filters?: {
  status?: string;
  category?: string;
  userId?: number;
  search?: string;
}): SupportTicketRecord[] {
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (filters?.userId) {
    conditions.push(`user_id = ?`);
    params.push(filters.userId);
  }
  if (filters?.status && filters.status !== 'all') {
    conditions.push(`status = ?`);
    params.push(filters.status);
  }
  if (filters?.category && filters.category !== 'all') {
    conditions.push(`category = ?`);
    params.push(filters.category);
  }
  if (filters?.search && filters.search.trim()) {
    const q = `%${filters.search.trim().toLowerCase()}%`;
    conditions.push(
      `(LOWER(ticket_number) LIKE ? OR LOWER(customer_name) LIKE ? OR LOWER(customer_email) LIKE ? OR LOWER(order_number) LIKE ? OR LOWER(subject) LIKE ?)`
    );
    params.push(q, q, q, q, q);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM customer_support_tickets ${where} ORDER BY id DESC`)
    .all(...params) as Array<Record<string, unknown>>;

  return rows.map(mapSupportTicket);
}

export function createSupportTicket(input: {
  userId?: number | null;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  orderId?: number | null;
  orderNumber?: string;
  returnRequestId?: number | null;
  category: SupportTicketCategory;
  subject: string;
  message: string;
}): SupportTicketRecord {
  const row = db
    .prepare(`SELECT COALESCE(MAX(id), 0) AS maxId FROM customer_support_tickets`)
    .get() as { maxId: number };
  const ticketNumber = `ZKTKT-${String(Number(row.maxId) + 1).padStart(5, '0')}-${crypto
    .randomBytes(1)
    .toString('hex')
    .toUpperCase()}`;

  const allowedCats: SupportTicketCategory[] = [
    'query',
    'complaint',
    'cancellation',
    'return_help',
    'refund_escalation',
  ];
  const category = allowedCats.includes(input.category) ? input.category : 'query';

  const info = db
    .prepare(
      `INSERT INTO customer_support_tickets (
        ticket_number, user_id, customer_name, customer_email, customer_phone,
        order_id, order_number, return_request_id, category, subject, message, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Open')`
    )
    .run(
      ticketNumber,
      input.userId ?? null,
      input.customerName.trim(),
      String(input.customerEmail || '').trim(),
      String(input.customerPhone || '').trim(),
      input.orderId ?? null,
      String(input.orderNumber || '').trim(),
      input.returnRequestId ?? null,
      category,
      input.subject.trim(),
      input.message.trim()
    );

  const created = db
    .prepare(`SELECT * FROM customer_support_tickets WHERE id = ?`)
    .get(Number(info.lastInsertRowid)) as Record<string, unknown>;
  return mapSupportTicket(created);
}

export function updateSupportTicket(
  ticketId: number,
  input: {
    status?: SupportTicketStatus;
    staffReply?: string;
    escalateToAdmin?: boolean;
    escalationReason?: string;
    approveCancellation?: boolean;
  },
  actor: { email: string; name: string; staffId?: number | null; staffCode?: string; roleKey?: string }
): SupportTicketRecord | { error: string; statusCode: number } {
  const existing = db
    .prepare(`SELECT * FROM customer_support_tickets WHERE id = ?`)
    .get(ticketId) as Record<string, unknown> | undefined;
  if (!existing) {
    return { error: 'Support ticket not found.', statusCode: 404 };
  }

  const allowedStatuses: SupportTicketStatus[] = [
    'Open',
    'In Progress',
    'Resolved',
    'Escalated to Admin',
    'Closed',
  ];
  let nextStatus = String(existing.status || 'Open') as SupportTicketStatus;
  if (input.status && allowedStatuses.includes(input.status)) {
    nextStatus = input.status;
  }

  const escalatedToAdmin = input.escalateToAdmin
    ? 1
    : Number(existing.escalated_to_admin || 0);
  if (input.escalateToAdmin) {
    nextStatus = 'Escalated to Admin';
  }

  const staffReply =
    input.staffReply !== undefined ? input.staffReply.trim() : String(existing.staff_reply || '');
  const escalationReason =
    input.escalationReason !== undefined
      ? input.escalationReason.trim()
      : String(existing.escalation_reason || '');

  const resolvedAt =
    nextStatus === 'Resolved' || nextStatus === 'Closed'
      ? existing.resolved_at
        ? String(existing.resolved_at)
        : new Date().toISOString()
      : null;

  // Handle order cancellation request if approved by support/admin on an undelivered order
  if (input.approveCancellation && existing.order_id) {
    const orderRow = db
      .prepare(`SELECT id, order_status, order_number FROM orders WHERE id = ?`)
      .get(Number(existing.order_id)) as
      | { id: number; order_status: string; order_number: string }
      | undefined;
    if (orderRow && !['Delivered', 'Cancelled'].includes(orderRow.order_status)) {
      db.prepare(`UPDATE orders SET order_status = 'Cancelled', updated_at = datetime('now') WHERE id = ?`).run(
        orderRow.id
      );
      const parcelRow = db
        .prepare(`SELECT id FROM parcels WHERE order_id = ?`)
        .get(orderRow.id) as { id: number } | undefined;
      if (parcelRow) {
        updateParcelStatus({
          parcelId: parcelRow.id,
          status: 'Returned',
          note: `Order cancelled via Support Ticket ${String(existing.ticket_number)}`,
          actorEmail: actor.email,
        });
      }
      nextStatus = 'Resolved';
    }
  }

  db.prepare(
    `UPDATE customer_support_tickets
     SET status = ?,
         staff_reply = ?,
         escalated_to_admin = ?,
         escalation_reason = ?,
         handled_by_staff_id = COALESCE(?, handled_by_staff_id),
         handled_by_name = ?,
         resolved_at = COALESCE(?, resolved_at),
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    nextStatus,
    staffReply,
    escalatedToAdmin,
    escalationReason,
    actor.staffId ?? null,
    actor.name,
    resolvedAt,
    ticketId
  );

  logBusinessAudit({
    entityType: 'support_ticket',
    entityId: String(existing.ticket_number),
    action: input.escalateToAdmin ? 'escalate' : 'update',
    summary: `Support ticket ${String(existing.ticket_number)} updated to ${nextStatus} by ${actor.name}.`,
    before: existing,
    after: { status: nextStatus, escalatedToAdmin: Boolean(escalatedToAdmin), staffReply },
    actorEmail: actor.email,
  });

  if (actor.staffId) {
    logStaffActivity({
      staffId: actor.staffId,
      staffCode: actor.staffCode,
      roleKey: actor.roleKey || 'customer_support_manager',
      eventType: nextStatus === 'Resolved' || nextStatus === 'Closed' ? 'task_completed' : 'action',
      summary: `Handled support ticket ${String(existing.ticket_number)} (${nextStatus})`,
      metadata: { ticketId, escalatedToAdmin: Boolean(escalatedToAdmin) },
    });
  }

  const updated = db
    .prepare(`SELECT * FROM customer_support_tickets WHERE id = ?`)
    .get(ticketId) as Record<string, unknown>;
  return mapSupportTicket(updated);
}

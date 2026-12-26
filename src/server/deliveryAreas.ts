import type { Express, Request, Response } from 'express';
import { db } from './db.ts';
import { requireAdmin, type AuthenticatedRequest } from './auth.ts';
import { logBusinessAudit } from './business.ts';
import {
  ALLOWED_DELIVERY_CITY,
  ALLOWED_DELIVERY_STATE,
  UNSUPPORTED_DELIVERY_AREA_MESSAGE,
  isAllowedHyderabadLocation,
  normalizeIndianPinCode,
} from '../shared/checkoutValidation.ts';

export interface ServiceablePinCodeRecord {
  id: number;
  pincode: string;
  areaName: string;
  city: typeof ALLOWED_DELIVERY_CITY;
  state: typeof ALLOWED_DELIVERY_STATE;
  isEnabled: boolean;
  notes: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

function mapRow(row: Record<string, unknown>): ServiceablePinCodeRecord {
  return {
    id: Number(row.id),
    pincode: String(row.pincode || ''),
    areaName: String(row.area_name || ''),
    city: ALLOWED_DELIVERY_CITY,
    state: ALLOWED_DELIVERY_STATE,
    isEnabled: Number(row.is_enabled) === 1,
    notes: String(row.notes || ''),
    updatedBy: String(row.updated_by || ''),
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

export function getEnabledServiceablePinCode(
  rawPin: unknown
): { pincode: string; areaName: string } | null {
  const pincode = normalizeIndianPinCode(rawPin);
  if (!pincode) return null;
  const row = db
    .prepare(
      `SELECT pincode, area_name
       FROM serviceable_pincodes
       WHERE pincode = ? AND is_enabled = 1
       LIMIT 1`
    )
    .get(pincode) as { pincode: string; area_name: string } | undefined;
  if (!row) return null;
  return { pincode: String(row.pincode), areaName: String(row.area_name || '') };
}

export function isPinCodeServiceable(rawPin: unknown): boolean {
  return getEnabledServiceablePinCode(rawPin) !== null;
}

export function validateHyderabadDeliveryArea(input: {
  city?: unknown;
  state?: unknown;
  postalCode?: unknown;
}):
  | {
      ok: true;
      city: typeof ALLOWED_DELIVERY_CITY;
      state: typeof ALLOWED_DELIVERY_STATE;
      postalCode: string;
      areaName: string;
    }
  | {
      ok: false;
      error: string;
    } {
  if (!isAllowedHyderabadLocation(input.city, input.state)) {
    return { ok: false, error: UNSUPPORTED_DELIVERY_AREA_MESSAGE };
  }
  const rawPin = String(input.postalCode ?? '').trim();
  if (!rawPin) {
    return {
      ok: true,
      city: ALLOWED_DELIVERY_CITY,
      state: ALLOWED_DELIVERY_STATE,
      postalCode: '',
      areaName: '',
    };
  }
  const pincode = normalizeIndianPinCode(rawPin);
  if (!pincode) {
    return { ok: false, error: UNSUPPORTED_DELIVERY_AREA_MESSAGE };
  }
  const match = getEnabledServiceablePinCode(pincode);
  if (!match) {
    return { ok: false, error: UNSUPPORTED_DELIVERY_AREA_MESSAGE };
  }
  return {
    ok: true,
    city: ALLOWED_DELIVERY_CITY,
    state: ALLOWED_DELIVERY_STATE,
    postalCode: match.pincode,
    areaName: match.areaName,
  };
}

function parseBulkEntries(body: Record<string, unknown>): {
  entries?: Array<{ pincode: string; areaName: string; notes: string; isEnabled: boolean }>;
  error?: string;
} {
  const seen = new Set<string>();
  const parsed: Array<{ pincode: string; areaName: string; notes: string; isEnabled: boolean }> = [];

  if (Array.isArray(body.entries)) {
    for (let i = 0; i < body.entries.length; i++) {
      const item = body.entries[i] as Record<string, unknown> | null;
      if (!item || typeof item !== 'object') {
        return { error: `Invalid entry at row ${i + 1}.` };
      }
      const pincode = normalizeIndianPinCode(item.pincode);
      if (!pincode) {
        return { error: `Invalid 6-digit PIN code at row ${i + 1}: "${String(item.pincode ?? '').trim()}".` };
      }
      if (seen.has(pincode)) {
        return { error: `Duplicate PIN code "${pincode}" found in the list.` };
      }
      seen.add(pincode);
      const areaName = String(item.areaName ?? '').trim().slice(0, 120);
      const notes = String(item.notes ?? '').trim().slice(0, 240);
      const isEnabled = item.isEnabled === undefined ? true : Boolean(item.isEnabled);
      parsed.push({ pincode, areaName, notes, isEnabled });
    }
    return { entries: parsed };
  }

  const rawText = String(body.rawText ?? '').trim();
  if (!rawText) {
    return { entries: [] };
  }

  const lines = rawText.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;

    // Support "500001", "500001, Area Name", "500001 - Area Name", "500001 Area Name"
    const match = line.match(/^(\d{6})(?:\s*[,:\t|-]\s*|\s+)?(.*)$/);
    if (!match) {
      return {
        error: `Line ${i + 1} could not be read: "${line.slice(0, 40)}". Use format: 6-digit PIN code, optional area name.`,
      };
    }
    const pincode = normalizeIndianPinCode(match[1]);
    if (!pincode) {
      return { error: `Line ${i + 1} has an invalid PIN code: "${match[1]}".` };
    }
    if (seen.has(pincode)) {
      return { error: `Duplicate PIN code "${pincode}" found on line ${i + 1}.` };
    }
    seen.add(pincode);
    const areaName = String(match[2] || '').trim().slice(0, 120);
    parsed.push({ pincode, areaName, notes: '', isEnabled: true });
  }

  return { entries: parsed };
}

export function registerDeliveryAreaRoutes(app: Express): void {
  // Public read-only list of active Hyderabad delivery PIN codes (no admin notes or metadata exposed)
  app.get('/api/delivery/service-areas', (_req: Request, res: Response) => {
    const rows = db
      .prepare(
        `SELECT pincode, area_name
         FROM serviceable_pincodes
         WHERE is_enabled = 1
         ORDER BY pincode ASC`
      )
      .all() as Array<{ pincode: string; area_name: string }>;

    res.json({
      state: ALLOWED_DELIVERY_STATE,
      city: ALLOWED_DELIVERY_CITY,
      unsupportedMessage: UNSUPPORTED_DELIVERY_AREA_MESSAGE,
      pincodes: rows.map((r) => ({
        pincode: String(r.pincode),
        areaName: String(r.area_name || ''),
      })),
    });
  });

  app.get('/api/delivery/service-areas/check/:pincode', (req: Request, res: Response) => {
    const normalized = normalizeIndianPinCode(req.params.pincode);
    const match = normalized ? getEnabledServiceablePinCode(normalized) : null;
    res.json({
      pincode: normalized || String(req.params.pincode || '').trim(),
      state: ALLOWED_DELIVERY_STATE,
      city: ALLOWED_DELIVERY_CITY,
      serviceable: Boolean(match),
      areaName: match?.areaName || '',
      message: match
        ? match.areaName
          ? `Delivery available in ${match.areaName}, Hyderabad.`
          : `Delivery available for PIN code ${match.pincode}, Hyderabad.`
        : UNSUPPORTED_DELIVERY_AREA_MESSAGE,
    });
  });

  // Admin-only full listing
  app.get('/api/admin/delivery/service-areas', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare(`SELECT * FROM serviceable_pincodes ORDER BY pincode ASC`)
      .all() as Array<Record<string, unknown>>;

    res.json({
      state: ALLOWED_DELIVERY_STATE,
      city: ALLOWED_DELIVERY_CITY,
      unsupportedMessage: UNSUPPORTED_DELIVERY_AREA_MESSAGE,
      areas: rows.map(mapRow),
    });
  });

  // Admin-only add single Hyderabad PIN code
  app.post('/api/admin/delivery/service-areas', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const pincode = normalizeIndianPinCode(body.pincode);
    if (!pincode) {
      res.status(400).json({ error: 'Please enter a valid 6-digit Hyderabad PIN code.' });
      return;
    }

    const existing = db
      .prepare(`SELECT id FROM serviceable_pincodes WHERE pincode = ?`)
      .get(pincode) as { id: number } | undefined;
    if (existing) {
      res.status(409).json({ error: `PIN code ${pincode} is already in the delivery service-area list.` });
      return;
    }

    const areaName = String(body.areaName ?? '').trim().slice(0, 120);
    const notes = String(body.notes ?? '').trim().slice(0, 240);
    const isEnabled = body.isEnabled === undefined ? 1 : body.isEnabled ? 1 : 0;

    const info = db
      .prepare(
        `INSERT INTO serviceable_pincodes (pincode, area_name, city, state, is_enabled, notes, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        pincode,
        areaName,
        ALLOWED_DELIVERY_CITY,
        ALLOWED_DELIVERY_STATE,
        isEnabled,
        notes,
        req.user!.email
      );

    const created = db
      .prepare(`SELECT * FROM serviceable_pincodes WHERE id = ?`)
      .get(Number(info.lastInsertRowid)) as Record<string, unknown>;

    logBusinessAudit({
      entityType: 'delivery_area',
      entityId: pincode,
      action: 'admin_service_area_added',
      summary: `Added Hyderabad serviceable PIN code ${pincode}${areaName ? ` (${areaName})` : ''}.`,
      after: mapRow(created),
      actorEmail: req.user!.email,
    });

    res.status(201).json({ area: mapRow(created) });
  });

  // Admin-only bulk edit / merge / replace
  app.put('/api/admin/delivery/service-areas/bulk', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const mode: 'merge' | 'replace' = body.mode === 'replace' ? 'replace' : 'merge';
    const parsed = parseBulkEntries(body);
    if (parsed.error || !parsed.entries) {
      res.status(400).json({ error: parsed.error || 'Invalid service-area list.' });
      return;
    }

    if (parsed.entries.length > 500) {
      res.status(400).json({ error: 'Maximum 500 PIN codes can be updated at once.' });
      return;
    }

    const actor = req.user!.email;
    const beforeCount = (
      db.prepare(`SELECT COUNT(*) AS c FROM serviceable_pincodes`).get() as { c: number }
    ).c;

    db.exec('BEGIN IMMEDIATE;');
    try {
      if (mode === 'replace') {
        db.prepare(`DELETE FROM serviceable_pincodes`).run();
      }
      const upsertStmt = db.prepare(
        `INSERT INTO serviceable_pincodes (pincode, area_name, city, state, is_enabled, notes, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(pincode) DO UPDATE SET
           area_name = CASE WHEN excluded.area_name != '' THEN excluded.area_name ELSE serviceable_pincodes.area_name END,
           notes = CASE WHEN excluded.notes != '' THEN excluded.notes ELSE serviceable_pincodes.notes END,
           is_enabled = excluded.is_enabled,
           city = excluded.city,
           state = excluded.state,
           updated_by = excluded.updated_by,
           updated_at = datetime('now')`
      );
      for (const entry of parsed.entries) {
        upsertStmt.run(
          entry.pincode,
          entry.areaName,
          ALLOWED_DELIVERY_CITY,
          ALLOWED_DELIVERY_STATE,
          entry.isEnabled ? 1 : 0,
          entry.notes,
          actor
        );
      }
      db.exec('COMMIT;');
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // ignore rollback failure
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to save service-area list.',
      });
      return;
    }

    const rows = db
      .prepare(`SELECT * FROM serviceable_pincodes ORDER BY pincode ASC`)
      .all() as Array<Record<string, unknown>>;

    logBusinessAudit({
      entityType: 'delivery_area',
      entityId: 'bulk',
      action: mode === 'replace' ? 'admin_service_areas_replaced' : 'admin_service_areas_merged',
      summary: `Bulk ${mode} updated Hyderabad serviceable PIN codes (${parsed.entries.length} submitted, ${rows.length} total).`,
      before: { totalCount: beforeCount },
      after: { totalCount: rows.length, submittedCount: parsed.entries.length, mode },
      actorEmail: actor,
    });

    res.json({
      updated: true,
      mode,
      areas: rows.map(mapRow),
    });
  });

  // Admin-only update single entry (enable/disable, edit area name/notes/PIN code)
  app.put('/api/admin/delivery/service-areas/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid delivery area ID.' });
      return;
    }
    const existing = db
      .prepare(`SELECT * FROM serviceable_pincodes WHERE id = ?`)
      .get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Serviceable PIN code entry not found.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const nextPin =
      body.pincode !== undefined ? normalizeIndianPinCode(body.pincode) : String(existing.pincode);
    if (!nextPin) {
      res.status(400).json({ error: 'Please enter a valid 6-digit Hyderabad PIN code.' });
      return;
    }
    if (nextPin !== String(existing.pincode)) {
      const conflict = db
        .prepare(`SELECT id FROM serviceable_pincodes WHERE pincode = ? AND id != ?`)
        .get(nextPin, id) as { id: number } | undefined;
      if (conflict) {
        res.status(409).json({ error: `PIN code ${nextPin} already exists.` });
        return;
      }
    }

    const nextAreaName =
      body.areaName !== undefined
        ? String(body.areaName ?? '').trim().slice(0, 120)
        : String(existing.area_name || '');
    const nextNotes =
      body.notes !== undefined
        ? String(body.notes ?? '').trim().slice(0, 240)
        : String(existing.notes || '');
    const nextEnabled =
      body.isEnabled !== undefined ? (body.isEnabled ? 1 : 0) : Number(existing.is_enabled);

    db.prepare(
      `UPDATE serviceable_pincodes
       SET pincode = ?,
           area_name = ?,
           city = ?,
           state = ?,
           is_enabled = ?,
           notes = ?,
           updated_by = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      nextPin,
      nextAreaName,
      ALLOWED_DELIVERY_CITY,
      ALLOWED_DELIVERY_STATE,
      nextEnabled,
      nextNotes,
      req.user!.email,
      id
    );

    const updated = db
      .prepare(`SELECT * FROM serviceable_pincodes WHERE id = ?`)
      .get(id) as Record<string, unknown>;

    logBusinessAudit({
      entityType: 'delivery_area',
      entityId: nextPin,
      action: 'admin_service_area_updated',
      summary: `Updated Hyderabad PIN code ${nextPin} (${nextEnabled ? 'enabled' : 'disabled'}).`,
      before: mapRow(existing),
      after: mapRow(updated),
      actorEmail: req.user!.email,
    });

    res.json({ area: mapRow(updated) });
  });

  // Admin-only delete entry
  app.delete('/api/admin/delivery/service-areas/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid delivery area ID.' });
      return;
    }
    const existing = db
      .prepare(`SELECT * FROM serviceable_pincodes WHERE id = ?`)
      .get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Serviceable PIN code entry not found.' });
      return;
    }

    db.prepare(`DELETE FROM serviceable_pincodes WHERE id = ?`).run(id);

    logBusinessAudit({
      entityType: 'delivery_area',
      entityId: String(existing.pincode),
      action: 'admin_service_area_deleted',
      summary: `Removed Hyderabad PIN code ${String(existing.pincode)} from delivery service areas.`,
      before: mapRow(existing),
      actorEmail: req.user!.email,
    });

    res.json({ deleted: true, id, pincode: String(existing.pincode) });
  });
}

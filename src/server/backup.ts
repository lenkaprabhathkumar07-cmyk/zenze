import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { db } from './db.ts';
import { logger } from './logger.ts';
import { incrementCounter, registerBackupStatusHook } from './monitoring.ts';

const DATA_DIR = process.env.ZENZE_DATA_DIR
  ? path.resolve(process.env.ZENZE_DATA_DIR)
  : process.env.VERCEL
    ? path.join(os.tmpdir(), 'zenze-data')
    : path.resolve(process.cwd(), 'data');
export const BACKUP_DIR = path.resolve(DATA_DIR, 'backups');
const MANIFEST_PATH = path.resolve(BACKUP_DIR, 'manifest.json');

const REQUIRED_TABLES = [
  'users',
  'customers',
  'categories',
  'products',
  'product_variants',
  'orders',
  'order_items',
  'return_requests',
  'admin_settings',
];

export interface BackupRecord {
  id: string;
  fileName: string;
  createdAt: string;
  sizeBytes: number;
  encrypted: boolean;
  sha256: string;
  integrityOk: boolean;
  tableCounts: Record<string, number>;
  lastVerifiedAt: string | null;
  lastVerifyOk: boolean | null;
  lastVerifyError: string | null;
}

interface BackupManifest {
  backups: BackupRecord[];
  lastFailureAt: string | null;
  lastFailureError: string | null;
}

let backupTimer: NodeJS.Timeout | null = null;
let backupInProgress = false;

function ensureBackupDir(): void {
  fs.mkdirSync(BACKUP_DIR, { recursive: true, mode: 0o700 });
}

function getEncryptionKeyBuffer(): Buffer | null {
  const raw = String(process.env.BACKUP_ENCRYPTION_KEY || '').trim();
  if (!raw) return null;
  if (/^[a-f0-9]{64}$/i.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  return crypto.scryptSync(raw, 'zenze-backup-salt-v1', 32);
}

function getRetentionCount(): number {
  const raw = Number(process.env.BACKUP_RETENTION_COUNT || 10);
  if (!Number.isFinite(raw)) return 10;
  return Math.max(2, Math.min(90, Math.round(raw)));
}

function getIntervalHours(): number {
  const raw = Number(process.env.BACKUP_INTERVAL_HOURS || 24);
  if (!Number.isFinite(raw)) return 24;
  return Math.max(1, Math.min(168, Math.round(raw)));
}

function readManifest(): BackupManifest {
  try {
    if (!fs.existsSync(MANIFEST_PATH)) {
      return { backups: [], lastFailureAt: null, lastFailureError: null };
    }
    const parsed = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')) as Partial<BackupManifest>;
    return {
      backups: Array.isArray(parsed.backups) ? parsed.backups : [],
      lastFailureAt: parsed.lastFailureAt || null,
      lastFailureError: parsed.lastFailureError || null,
    };
  } catch {
    return { backups: [], lastFailureAt: null, lastFailureError: null };
  }
}

function writeManifest(manifest: BackupManifest): void {
  ensureBackupDir();
  const tmpPath = `${MANIFEST_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, MANIFEST_PATH);
}

function safeBackupPath(fileName: string): string | null {
  if (!fileName || fileName.includes('..') || fileName.includes('/') || fileName.includes('\\')) return null;
  const resolved = path.resolve(BACKUP_DIR, fileName);
  if (!resolved.startsWith(BACKUP_DIR + path.sep)) return null;
  return resolved;
}

function inspectSqliteFile(filePath: string): { integrityOk: boolean; tableCounts: Record<string, number>; missingTables: string[] } {
  const probe = new DatabaseSync(filePath, { readOnly: true });
  try {
    const ic = probe.prepare('PRAGMA integrity_check;').get() as { integrity_check?: string } | undefined;
    const integrityOk = String(ic?.integrity_check || '').toLowerCase() === 'ok';
    const existingTables = new Set(
      (probe.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>).map(
        (r) => r.name
      )
    );
    const missingTables = REQUIRED_TABLES.filter((t) => !existingTables.has(t));
    const tableCounts: Record<string, number> = {};
    for (const t of REQUIRED_TABLES) {
      if (existingTables.has(t)) {
        tableCounts[t] = Number((probe.prepare(`SELECT COUNT(*) AS c FROM "${t}"`).get() as { c: number }).c);
      }
    }
    return { integrityOk, tableCounts, missingTables };
  } finally {
    probe.close();
  }
}

function encryptBuffer(plain: Buffer, key: Buffer): Buffer {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  // Format: MAGIC(4="ZBK1") + IV(12) + TAG(16) + CIPHERTEXT
  return Buffer.concat([Buffer.from('ZBK1', 'ascii'), iv, tag, encrypted]);
}

function decryptBuffer(payload: Buffer, key: Buffer): Buffer {
  if (payload.length < 32 || payload.subarray(0, 4).toString('ascii') !== 'ZBK1') {
    throw new Error('Invalid encrypted backup format.');
  }
  const iv = payload.subarray(4, 16);
  const tag = payload.subarray(16, 32);
  const ciphertext = payload.subarray(32);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function getBackupDirBytes(): number {
  let total = 0;
  try {
    ensureBackupDir();
    for (const f of fs.readdirSync(BACKUP_DIR)) {
      const p = safeBackupPath(f);
      if (!p) continue;
      const st = fs.statSync(p);
      if (st.isFile()) total += st.size;
    }
  } catch {
    // ignore
  }
  return total;
}

export function listBackups(): {
  backups: BackupRecord[];
  encryptionConfigured: boolean;
  retentionCount: number;
  intervalHours: number;
  lastFailureAt: string | null;
  lastFailureError: string | null;
  backupDirBytes: number;
} {
  const manifest = readManifest();
  const existing = manifest.backups.filter((b) => {
    const p = safeBackupPath(b.fileName);
    return Boolean(p && fs.existsSync(p));
  });
  return {
    backups: existing,
    encryptionConfigured: Boolean(getEncryptionKeyBuffer()),
    retentionCount: getRetentionCount(),
    intervalHours: getIntervalHours(),
    lastFailureAt: manifest.lastFailureAt,
    lastFailureError: manifest.lastFailureError,
    backupDirBytes: getBackupDirBytes(),
  };
}

export function runDatabaseBackup(trigger: 'manual' | 'scheduled' = 'manual'): BackupRecord {
  if (backupInProgress) {
    throw new Error('A backup is already running. Please wait for it to finish.');
  }
  backupInProgress = true;
  ensureBackupDir();

  const backupId = `bk_${new Date().toISOString().replace(/[:.]/g, '-')}_${crypto.randomBytes(3).toString('hex')}`;
  const tempSnapshotPath = path.join(os.tmpdir(), `${backupId}.sqlite`);

  try {
    // SQLite native hot backup (safe in WAL mode without locking readers/writers)
    const escapedPath = tempSnapshotPath.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escapedPath}';`);

    const check = inspectSqliteFile(tempSnapshotPath);
    if (!check.integrityOk || check.missingTables.length > 0) {
      throw new Error(
        `Backup integrity check failed (integrityOk=${check.integrityOk}, missing=${check.missingTables.join(',')}).`
      );
    }

    const plainBuf = fs.readFileSync(tempSnapshotPath);
    const encKey = getEncryptionKeyBuffer();
    const finalBuf = encKey ? encryptBuffer(plainBuf, encKey) : plainBuf;
    const encrypted = Boolean(encKey);
    const fileName = `${backupId}.${encrypted ? 'db.enc' : 'db'}`;
    const finalPath = safeBackupPath(fileName);
    if (!finalPath) {
      throw new Error('Could not resolve safe backup file path.');
    }

    const sha256 = crypto.createHash('sha256').update(finalBuf).digest('hex');
    fs.writeFileSync(finalPath, finalBuf, { mode: 0o600 });

    const record: BackupRecord = {
      id: backupId,
      fileName,
      createdAt: new Date().toISOString(),
      sizeBytes: finalBuf.length,
      encrypted,
      sha256,
      integrityOk: check.integrityOk,
      tableCounts: check.tableCounts,
      lastVerifiedAt: null,
      lastVerifyOk: null,
      lastVerifyError: null,
    };

    const manifest = readManifest();
    manifest.backups.unshift(record);
    manifest.lastFailureAt = null;
    manifest.lastFailureError = null;

    // Enforce retention policy only AFTER the new verified backup is written
    const keep = getRetentionCount();
    while (manifest.backups.length > keep) {
      const oldest = manifest.backups.pop();
      if (oldest) {
        const oldPath = safeBackupPath(oldest.fileName);
        if (oldPath && fs.existsSync(oldPath)) {
          try {
            fs.unlinkSync(oldPath);
          } catch {
            // ignore
          }
        }
      }
    }

    writeManifest(manifest);
    logger.info('backup_completed', `Database backup created (${trigger}, encrypted=${encrypted}).`, {
      meta: { backupId, sizeBytes: record.sizeBytes, encrypted, tables: Object.keys(record.tableCounts).length },
    });
    return record;
  } catch (err) {
    incrementCounter('backupFailures');
    const message = err instanceof Error ? err.message : 'Backup failed';
    const manifest = readManifest();
    manifest.lastFailureAt = new Date().toISOString();
    manifest.lastFailureError = message;
    writeManifest(manifest);
    logger.error('backup_failed', message, { meta: { trigger } });
    throw err;
  } finally {
    backupInProgress = false;
    try {
      if (fs.existsSync(tempSnapshotPath)) fs.unlinkSync(tempSnapshotPath);
    } catch {
      // ignore temp cleanup failure
    }
  }
}

export function verifyBackupRestoreTest(backupId: string): {
  backupId: string;
  ok: boolean;
  checksumMatch: boolean;
  integrityOk: boolean;
  missingTables: string[];
  tableCounts: Record<string, number>;
  error?: string;
} {
  const manifest = readManifest();
  const record = manifest.backups.find((b) => b.id === backupId);
  if (!record) {
    throw new Error('Backup record not found.');
  }
  const fullPath = safeBackupPath(record.fileName);
  if (!fullPath || !fs.existsSync(fullPath)) {
    throw new Error('Backup file is missing from storage.');
  }

  const tempRestorePath = path.join(os.tmpdir(), `verify_${record.id}_${crypto.randomBytes(3).toString('hex')}.sqlite`);
  try {
    const fileBuf = fs.readFileSync(fullPath);
    const actualSha = crypto.createHash('sha256').update(fileBuf).digest('hex');
    const checksumMatch = actualSha === record.sha256;
    if (!checksumMatch) {
      throw new Error('SHA-256 checksum mismatch — backup file may be corrupted or tampered with.');
    }

    let dbBytes: Buffer = fileBuf;
    if (record.encrypted) {
      const encKey = getEncryptionKeyBuffer();
      if (!encKey) {
        throw new Error('BACKUP_ENCRYPTION_KEY is required to decrypt and verify this backup.');
      }
      dbBytes = Buffer.from(decryptBuffer(fileBuf, encKey));
    }

    fs.writeFileSync(tempRestorePath, dbBytes, { mode: 0o600 });
    const inspected = inspectSqliteFile(tempRestorePath);
    const ok = checksumMatch && inspected.integrityOk && inspected.missingTables.length === 0;

    record.lastVerifiedAt = new Date().toISOString();
    record.lastVerifyOk = ok;
    record.lastVerifyError = ok
      ? null
      : `integrityOk=${inspected.integrityOk}, missingTables=${inspected.missingTables.join(',')}`;
    writeManifest(manifest);

    logger.security(ok ? 'INFO' : 'ERROR', 'backup_restore_verified', `Staging restore test for ${backupId}: ${ok ? 'PASS' : 'FAIL'}`, {
      meta: { backupId, checksumMatch, integrityOk: inspected.integrityOk },
    });

    return {
      backupId,
      ok,
      checksumMatch,
      integrityOk: inspected.integrityOk,
      missingTables: inspected.missingTables,
      tableCounts: inspected.tableCounts,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Restore verification failed.';
    record.lastVerifiedAt = new Date().toISOString();
    record.lastVerifyOk = false;
    record.lastVerifyError = message;
    writeManifest(manifest);
    logger.security('ERROR', 'backup_restore_failed', `Staging restore test failed for ${backupId}: ${message}`);
    return {
      backupId,
      ok: false,
      checksumMatch: false,
      integrityOk: false,
      missingTables: [],
      tableCounts: {},
      error: message,
    };
  } finally {
    try {
      if (fs.existsSync(tempRestorePath)) fs.unlinkSync(tempRestorePath);
    } catch {
      // ignore
    }
  }
}

export function startBackupScheduler(): void {
  ensureBackupDir();
  registerBackupStatusHook(() => {
    const info = listBackups();
    return {
      lastSuccessAt: info.backups[0]?.createdAt || null,
      lastFailureAt: info.lastFailureAt,
      lastFailureError: info.lastFailureError,
      backupDirBytes: info.backupDirBytes,
      count: info.backups.length,
    };
  });

  if (backupTimer) return;
  const intervalMs = getIntervalHours() * 60 * 60 * 1000;
  backupTimer = setInterval(() => {
    try {
      runDatabaseBackup('scheduled');
    } catch {
      // already logged and counted
    }
  }, intervalMs);
  backupTimer.unref();
}

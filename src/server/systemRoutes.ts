import type { Express, Response } from 'express';
import { requireAdmin, type AuthenticatedRequest } from './auth.ts';
import { listBackups, runDatabaseBackup, verifyBackupRestoreTest } from './backup.ts';
import { getEnvValidationReport } from './envConfig.ts';
import { logger, searchLogs, type LogChannel, type LogLevel } from './logger.ts';
import { getFullSystemHealth } from './monitoring.ts';

export function registerSystemAdminRoutes(app: Express): void {
  // Real-time system health & monitoring (admin-only, never leaks secrets)
  app.get('/api/admin/system/health', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(getFullSystemHealth());
  });

  // Environment configuration status (never returns any secret value or prefix)
  app.get('/api/admin/system/env-status', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(getEnvValidationReport());
  });

  // Centralized searchable logs (admin-only, separate app & security channels)
  app.get('/api/admin/system/logs', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const rawChannel = String(req.query.channel || 'all').toLowerCase();
    const channel: LogChannel | 'all' =
      rawChannel === 'app' || rawChannel === 'security' ? rawChannel : 'all';

    const rawLevel = String(req.query.level || 'all').toUpperCase();
    const level: LogLevel | 'all' =
      rawLevel === 'DEBUG' || rawLevel === 'INFO' || rawLevel === 'WARN' || rawLevel === 'ERROR'
        ? rawLevel
        : 'all';

    const logs = searchLogs({
      channel,
      level,
      event: String(req.query.event || ''),
      q: String(req.query.q || ''),
      from: String(req.query.from || ''),
      to: String(req.query.to || ''),
      limit: Number(req.query.limit || 120),
    });

    res.json({ logs, count: logs.length });
  });

  // Backup list & status (admin-only)
  app.get('/api/admin/system/backups', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(listBackups());
  });

  // Trigger native SQLite hot backup (admin-only)
  app.post('/api/admin/system/backups/run', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    try {
      const record = runDatabaseBackup('manual');
      logger.security('INFO', 'backup_manual_triggered', `Admin triggered manual backup ${record.id}`, {
        userId: req.user?.id,
        role: req.user?.role,
      });
      res.status(201).json({ backup: record, ...listBackups() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to create database backup.' });
    }
  });

  // Safe isolated staging restore verification test (admin-only; never overwrites live DB)
  app.post('/api/admin/system/backups/:id/verify', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const backupId = String(req.params.id || '').trim();
    if (!/^bk_[A-Za-z0-9_-]{8,64}$/.test(backupId)) {
      res.status(400).json({ error: 'Invalid backup identifier.' });
      return;
    }
    try {
      const verification = verifyBackupRestoreTest(backupId);
      res.status(verification.ok ? 200 : 422).json({ verification, ...listBackups() });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Unable to verify backup.' });
    }
  });
}

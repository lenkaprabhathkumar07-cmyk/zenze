import type { Express, Response } from 'express';
import {
  extractBearerJti,
  isDevAdminBypassAllowed,
  listActiveAdminSessions,
  requireAdmin,
  revokeAllAdminSessions,
  revokeSessionByJti,
  verifyPassword,
  type AuthenticatedRequest,
} from './auth.ts';
import { listBackups, runDatabaseBackup, verifyBackupRestoreTest } from './backup.ts';
import { db } from './db.ts';
import { getEnvValidationReport } from './envConfig.ts';
import { logger, searchLogs, type LogChannel, type LogLevel } from './logger.ts';
import {
  beginAdminMfaSetup,
  disableAdminMfa,
  enableAdminMfaWithCode,
  getAdminMfaStatus,
  verifyAdminMfaLoginCode,
} from './mfa.ts';
import { getFullSystemHealth } from './monitoring.ts';
import {
  getSecurityPostureSummary,
  listRecentSecurityEvents,
  recordSecurityEvent,
} from './securityEvents.ts';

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

  // ==================== ADMIN SECURITY, MFA & ACTIVE SESSION MANAGEMENT ====================

  app.get('/api/admin/security/overview', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const currentJti = extractBearerJti(req);
    const adminId = Number(req.user!.id);
    res.json({
      mfa: getAdminMfaStatus(adminId),
      canConfigureMfa: adminId > 0,
      devBypassActive: isDevAdminBypassAllowed(),
      nodeEnv: process.env.NODE_ENV || 'development',
      activeSessions: listActiveAdminSessions(currentJti),
      posture: getSecurityPostureSummary(),
      events: listRecentSecurityEvents(80),
    });
  });

  app.post('/api/admin/security/mfa/setup', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const adminId = Number(req.user!.id);
    if (adminId <= 0) {
      res.status(400).json({
        error: 'Sign in with a real administrator account (not dev preview session) to enroll MFA.',
      });
      return;
    }
    const setup = beginAdminMfaSetup(adminId, req.user!.email);
    recordSecurityEvent({
      eventType: 'admin_mfa_setup_started',
      severity: 'info',
      actorUserId: adminId,
      actorEmail: req.user!.email,
      ip: req.ip || req.socket.remoteAddress,
      userAgent: String(req.headers['user-agent'] || ''),
      path: req.path,
      detail: 'Administrator started TOTP authenticator setup.',
    });
    res.json(setup);
  });

  app.post('/api/admin/security/mfa/enable', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const adminId = Number(req.user!.id);
    if (adminId <= 0) {
      res.status(400).json({
        error: 'Sign in with a real administrator account to enable MFA.',
      });
      return;
    }
    const code = String((req.body as { code?: string })?.code || '').trim();
    const result = enableAdminMfaWithCode(adminId, code);
    if (!result.ok) {
      res.status(400).json({ error: result.error || 'Unable to verify MFA code.' });
      return;
    }
    recordSecurityEvent({
      eventType: 'admin_mfa_enabled',
      severity: 'info',
      actorUserId: adminId,
      actorEmail: req.user!.email,
      ip: req.ip || req.socket.remoteAddress,
      userAgent: String(req.headers['user-agent'] || ''),
      path: req.path,
      detail: 'Administrator enabled TOTP Multi-Factor Authentication.',
    });
    res.json({
      enabled: true,
      recoveryCodes: result.recoveryCodes || [],
      mfa: getAdminMfaStatus(adminId),
    });
  });

  app.post('/api/admin/security/mfa/disable', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const adminId = Number(req.user!.id);
    if (adminId <= 0) {
      res.status(400).json({ error: 'Invalid administrator account.' });
      return;
    }
    const body = (req.body || {}) as { currentPassword?: string; code?: string };
    const adminRow = db
      .prepare(`SELECT password_hash FROM users WHERE id = ? AND role = 'admin' LIMIT 1`)
      .get(adminId) as { password_hash: string } | undefined;
    if (!adminRow || !verifyPassword(String(body.currentPassword || ''), adminRow.password_hash)) {
      res.status(401).json({ error: 'Current administrator password is incorrect.' });
      return;
    }
    const verify = verifyAdminMfaLoginCode(adminId, String(body.code || ''));
    if (!verify.ok) {
      res.status(401).json({ error: 'Valid authenticator or recovery code is required to disable MFA.' });
      return;
    }
    disableAdminMfa(adminId);
    recordSecurityEvent({
      eventType: 'admin_mfa_disabled',
      severity: 'warn',
      actorUserId: adminId,
      actorEmail: req.user!.email,
      ip: req.ip || req.socket.remoteAddress,
      userAgent: String(req.headers['user-agent'] || ''),
      path: req.path,
      detail: 'Administrator disabled TOTP Multi-Factor Authentication.',
      sendAlert: true,
    });
    res.json({ enabled: false, mfa: getAdminMfaStatus(adminId) });
  });

  app.post('/api/admin/security/sessions/:jti/revoke', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const jti = String(req.params.jti || '').trim();
    if (!jti || !/^[A-Za-z0-9_-]{12,64}$/.test(jti)) {
      res.status(400).json({ error: 'Invalid session identifier.' });
      return;
    }
    const revoked = revokeSessionByJti(jti, `revoked_by_admin_${req.user!.id}`);
    if (!revoked) {
      res.status(404).json({ error: 'Active session not found.' });
      return;
    }
    recordSecurityEvent({
      eventType: 'admin_session_revoked',
      severity: 'info',
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      ip: req.ip || req.socket.remoteAddress,
      userAgent: String(req.headers['user-agent'] || ''),
      path: req.path,
      detail: 'Administrator revoked an active admin session.',
    });
    res.json({ revoked: true, activeSessions: listActiveAdminSessions(extractBearerJti(req)) });
  });

  app.post('/api/admin/security/sessions/revoke-all', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const includeCurrent = Boolean((req.body as { includeCurrent?: boolean })?.includeCurrent);
    const currentJti = extractBearerJti(req);
    const count = revokeAllAdminSessions(
      includeCurrent ? null : currentJti,
      includeCurrent ? 'admin_revoke_all_including_current' : 'admin_revoke_all_others'
    );
    recordSecurityEvent({
      eventType: 'admin_sessions_revoked_bulk',
      severity: 'warn',
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      ip: req.ip || req.socket.remoteAddress,
      userAgent: String(req.headers['user-agent'] || ''),
      path: req.path,
      detail: `Administrator revoked ${count} active admin session(s).`,
    });
    res.json({
      revokedCount: count,
      activeSessions: listActiveAdminSessions(includeCurrent ? null : currentJti),
    });
  });
}

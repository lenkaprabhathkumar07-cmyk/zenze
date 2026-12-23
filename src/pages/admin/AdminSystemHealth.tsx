import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  HardDrive,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  ScrollText,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';

interface SystemHealthResponse {
  status: 'healthy' | 'degraded' | 'down';
  startedAt: string;
  uptimeSeconds: number;
  checkedAt: string;
  runtime: {
    nodeVersion: string;
    platform: string;
    cpuCount: number;
    loadAvg: number[];
    memory: {
      rssBytes: number;
      heapUsedBytes: number;
      heapTotalBytes: number;
      heapUsedPct: number;
      hostTotalBytes: number;
      hostFreeBytes: number;
    };
  };
  database: {
    ok: boolean;
    latencyMs: number;
    dbSizeBytes: number;
    walSizeBytes: number;
    counts?: { products: number; orders: number; users: number; returns: number };
    error?: string;
  };
  storage: {
    uploadsBytes: number;
    logsBytes: number;
    backupsBytes: number;
    logRetentionDays: number;
  };
  traffic: {
    last5m: { requests: number; errors5xx: number; errors4xx: number; errorRatePct: number; avgMs: number; p95Ms: number };
    last60m: { requests: number; errors5xx: number; errors4xx: number; errorRatePct: number; avgMs: number; p95Ms: number };
    totals: {
      totalRequests: number;
      status2xx: number;
      status3xx: number;
      status4xx: number;
      status5xx: number;
      rateLimitViolations: number;
      authFailures: number;
      adminLoginFailures: number;
      orderCreationFailures: number;
      dbErrors: number;
      serverExceptions: number;
      backupFailures: number;
    };
  };
  backups: {
    lastSuccessAt: string | null;
    lastFailureAt: string | null;
    lastFailureError: string | null;
    backupDirBytes: number;
    count: number;
  };
  alertWebhookConfigured: boolean;
  alerts: Array<{
    id: string;
    severity: 'warn' | 'critical';
    title: string;
    detail: string;
    since: string;
  }>;
}

interface BackupRecord {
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

interface BackupsResponse {
  backups: BackupRecord[];
  encryptionConfigured: boolean;
  retentionCount: number;
  intervalHours: number;
  lastFailureAt: string | null;
  lastFailureError: string | null;
  backupDirBytes: number;
}

interface EnvStatusResponse {
  nodeEnv: string;
  isProduction: boolean;
  strictMode: boolean;
  gitignoreProtectsEnv: boolean;
  ok: boolean;
  missingRequired: string[];
  warnings: string[];
  variables: Array<{
    name: string;
    category: string;
    requiredInProd: boolean;
    isSecret: boolean;
    configured: boolean;
    warning?: string;
    note: string;
  }>;
}

interface LogEntry {
  timestamp: string;
  level: 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';
  channel: 'app' | 'security';
  event: string;
  message: string;
  requestId?: string;
  method?: string;
  path?: string;
  status?: number;
  durationMs?: number;
}

interface SecuritySessionRow {
  jti: string;
  userId: number;
  ipHash: string;
  userAgent: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

interface SecurityEventItem {
  id: number;
  eventType: string;
  severity: 'info' | 'warn' | 'critical';
  actorUserId: number | null;
  actorEmail: string;
  ipHash: string;
  userAgent: string;
  path: string;
  detail: string;
  createdAt: string;
}

interface SecurityOverviewResponse {
  mfa: {
    enabled: boolean;
    pendingSetup: boolean;
    enrolledAt: string | null;
    recoveryCodesRemaining: number;
  };
  canConfigureMfa: boolean;
  devBypassActive: boolean;
  nodeEnv: string;
  activeSessions: SecuritySessionRow[];
  posture: {
    failedAdmin24h: number;
    unauthorizedAttempts24h: number;
    suspiciousRequests24h: number;
    activeLockouts: number;
    orderSpike: { suspicious: boolean; ordersLastHour: number };
  };
  events: SecurityEventItem[];
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function AdminSystemHealth({ token }: { token: string | null }) {
  const [health, setHealth] = useState<SystemHealthResponse | null>(null);
  const [backups, setBackups] = useState<BackupsResponse | null>(null);
  const [envStatus, setEnvStatus] = useState<EnvStatusResponse | null>(null);
  const [security, setSecurity] = useState<SecurityOverviewResponse | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  // Admin MFA & session management state
  const [mfaSetupData, setMfaSetupData] = useState<{ secret: string; otpAuthUri: string } | null>(null);
  const [mfaVerifyCode, setMfaVerifyCode] = useState('');
  const [mfaRecoveryCodes, setMfaRecoveryCodes] = useState<string[] | null>(null);
  const [mfaDisableOpen, setMfaDisableOpen] = useState(false);
  const [mfaDisablePassword, setMfaDisablePassword] = useState('');
  const [mfaDisableCode, setMfaDisableCode] = useState('');
  const [securityBusy, setSecurityBusy] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);

  const [logChannel, setLogChannel] = useState<'all' | 'app' | 'security'>('all');
  const [logLevel, setLogLevel] = useState<'all' | 'ERROR' | 'WARN' | 'INFO' | 'DEBUG'>('all');
  const [logSearch, setLogSearch] = useState('');
  const [logsLoading, setLogsLoading] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [h, b, e, sec] = await Promise.all([
        apiRequest<SystemHealthResponse>('/api/admin/system/health', { token }),
        apiRequest<BackupsResponse>('/api/admin/system/backups', { token }),
        apiRequest<EnvStatusResponse>('/api/admin/system/env-status', { token }),
        apiRequest<SecurityOverviewResponse>('/api/admin/security/overview', { token }),
      ]);
      setHealth(h);
      setBackups(b);
      setEnvStatus(e);
      setSecurity(sec);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load system health metrics.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  const loadLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const params = new URLSearchParams({ channel: logChannel, level: logLevel, limit: '100' });
      if (logSearch.trim()) params.set('q', logSearch.trim());
      const res = await apiRequest<{ logs: LogEntry[] }>(`/api/admin/system/logs?${params.toString()}`, {
        token,
      });
      setLogs(Array.isArray(res.logs) ? res.logs : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch centralized logs.');
    } finally {
      setLogsLoading(false);
    }
  }, [token, logChannel, logLevel, logSearch]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadLogs();
    }, 150);
    return () => clearTimeout(t);
  }, [loadLogs]);

  const handleRunBackup = async () => {
    setBackupBusy(true);
    setActionMsg(null);
    setError(null);
    try {
      const res = await apiRequest<BackupsResponse & { backup: BackupRecord }>(
        '/api/admin/system/backups/run',
        { method: 'POST', token }
      );
      setBackups(res);
      setActionMsg(
        `Backup ${res.backup.id} created (${formatBytes(res.backup.sizeBytes)}, ${
          res.backup.encrypted ? 'AES-256-GCM encrypted' : 'local unencrypted'
        }).`
      );
      void loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup failed.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleVerifyBackup = async (backupId: string) => {
    setVerifyingId(backupId);
    setActionMsg(null);
    setError(null);
    try {
      const res = await apiRequest<
        BackupsResponse & { verification: { ok: boolean; integrityOk: boolean; checksumMatch: boolean; error?: string } }
      >(`/api/admin/system/backups/${encodeURIComponent(backupId)}/verify`, { method: 'POST', token });
      setBackups(res);
      setActionMsg(
        res.verification.ok
          ? `Safe restore test PASSED for ${backupId} (SHA-256 match + SQLite integrity OK).`
          : `Restore test FAILED for ${backupId}: ${res.verification.error || 'Check logs.'}`
      );
      void loadLogs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup verification failed.');
    } finally {
      setVerifyingId(null);
    }
  };

  const handleCopyText = async (value: string, target: 'secret' | 'codes') => {
    try {
      await navigator.clipboard.writeText(value);
      if (target === 'secret') {
        setCopiedSecret(true);
        window.setTimeout(() => setCopiedSecret(false), 1800);
      } else {
        setCopiedCodes(true);
        window.setTimeout(() => setCopiedCodes(false), 1800);
      }
    } catch {
      setError('Unable to copy to clipboard automatically. Please select and copy manually.');
    }
  };

  const handleStartMfaSetup = async () => {
    setSecurityBusy(true);
    setError(null);
    setActionMsg(null);
    setMfaRecoveryCodes(null);
    try {
      const res = await apiRequest<{ secret: string; otpAuthUri: string }>('/api/admin/security/mfa/setup', {
        method: 'POST',
        token,
      });
      setMfaSetupData(res);
      setMfaVerifyCode('');
      void loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start MFA setup.');
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleEnableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecurityBusy(true);
    setError(null);
    setActionMsg(null);
    try {
      const res = await apiRequest<{
        enabled: boolean;
        recoveryCodes: string[];
        mfa: SecurityOverviewResponse['mfa'];
      }>('/api/admin/security/mfa/enable', {
        method: 'POST',
        token,
        body: { code: mfaVerifyCode.trim() },
      });
      setMfaRecoveryCodes(res.recoveryCodes);
      setMfaSetupData(null);
      setMfaVerifyCode('');
      setActionMsg('Admin Multi-Factor Authentication is now enabled. Save your recovery codes securely.');
      void loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to enable MFA.');
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecurityBusy(true);
    setError(null);
    setActionMsg(null);
    try {
      await apiRequest('/api/admin/security/mfa/disable', {
        method: 'POST',
        token,
        body: { currentPassword: mfaDisablePassword, code: mfaDisableCode.trim() },
      });
      setMfaDisableOpen(false);
      setMfaDisablePassword('');
      setMfaDisableCode('');
      setMfaRecoveryCodes(null);
      setActionMsg('Admin Multi-Factor Authentication has been disabled.');
      void loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to disable MFA.');
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleRevokeSession = async (jti: string) => {
    setSecurityBusy(true);
    setError(null);
    setActionMsg(null);
    try {
      const res = await apiRequest<{ revoked: boolean; activeSessions: SecuritySessionRow[] }>(
        `/api/admin/security/sessions/${encodeURIComponent(jti)}/revoke`,
        { method: 'POST', token }
      );
      setSecurity((prev) => (prev ? { ...prev, activeSessions: res.activeSessions } : prev));
      setActionMsg('Selected administrator session revoked.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to revoke session.');
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleRevokeOtherSessions = async () => {
    setSecurityBusy(true);
    setError(null);
    setActionMsg(null);
    try {
      const res = await apiRequest<{ revokedCount: number; activeSessions: SecuritySessionRow[] }>(
        '/api/admin/security/sessions/revoke-all',
        { method: 'POST', token, body: { includeCurrent: false } }
      );
      setSecurity((prev) => (prev ? { ...prev, activeSessions: res.activeSessions } : prev));
      setActionMsg(`Revoked ${res.revokedCount} other active administrator session(s).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to revoke other sessions.');
    } finally {
      setSecurityBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            System Health & Infrastructure
          </h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Live backend metrics, security logs, rate-limit counters, encrypted backups, and environment checks.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            void loadAll();
            void loadLogs();
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] text-xs font-medium hover:border-[#8C1D2F] cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Live Data</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-xl border border-[#DC2626]/40 bg-[#FEF2F2] dark:bg-[#2A1418] text-xs text-[#991B1B] dark:text-[#FCA5A5]">
          {error}
        </div>
      )}
      {actionMsg && (
        <div role="status" className="p-3.5 rounded-xl border border-[#16A34A]/40 bg-[#F0FDF4] dark:bg-[#10261A] text-xs text-[#166534] dark:text-[#86EFAC]">
          {actionMsg}
        </div>
      )}

      {loading && !health ? (
        <div className="py-14 flex items-center justify-center gap-2 text-xs text-[#6B6862]">
          <Loader2 className="w-5 h-5 animate-spin text-[#8C1D2F]" />
          <span>Loading live monitoring metrics…</span>
        </div>
      ) : health ? (
        <>
          {/* Active Alerts */}
          {health.alerts.length > 0 && (
            <div className="space-y-2">
              {health.alerts.map((alert) => (
                <div
                  key={alert.id}
                  className={`p-3.5 rounded-xl border flex items-start gap-2.5 text-xs ${
                    alert.severity === 'critical'
                      ? 'border-[#DC2626]/50 bg-[#FEF2F2] dark:bg-[#2A1418] text-[#991B1B] dark:text-[#FCA5A5]'
                      : 'border-[#D97706]/45 bg-[#FFFBEB] dark:bg-[#2A2112] text-[#92400E] dark:text-[#FDE68A]'
                  }`}
                >
                  {alert.severity === 'critical' ? (
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold">{alert.title}</p>
                    <p className="opacity-90">{alert.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* KPI Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#6B6862] dark:text-[#A39F97]">
                <span>Server Status</span>
                <Activity className="w-4 h-4 text-[#8C1D2F]" />
              </div>
              <p className="text-xl font-semibold capitalize flex items-center gap-2">
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    health.status === 'healthy'
                      ? 'bg-[#16A34A]'
                      : health.status === 'degraded'
                        ? 'bg-[#D97706]'
                        : 'bg-[#DC2626]'
                  }`}
                />
                {health.status}
              </p>
              <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                Uptime {formatUptime(health.uptimeSeconds)} · {health.runtime.nodeVersion}
              </p>
            </div>

            <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#6B6862] dark:text-[#A39F97]">
                <span>Database (SQLite)</span>
                <Database className="w-4 h-4 text-[#8C1D2F]" />
              </div>
              <p className="text-xl font-semibold font-mono-tabular">
                {health.database.ok ? `${health.database.latencyMs} ms` : 'DOWN'}
              </p>
              <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                {formatBytes(health.database.dbSizeBytes)} DB · {health.database.counts?.products ?? 0} products ·{' '}
                {health.database.counts?.orders ?? 0} orders
              </p>
            </div>

            <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#6B6862] dark:text-[#A39F97]">
                <span>API (Last 5 min)</span>
                <ShieldCheck className="w-4 h-4 text-[#8C1D2F]" />
              </div>
              <p className="text-xl font-semibold font-mono-tabular">
                {health.traffic.last5m.p95Ms} ms <span className="text-xs font-normal text-[#6B6862]">p95</span>
              </p>
              <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                {health.traffic.last5m.requests} req · {health.traffic.last5m.errorRatePct}% 5xx ·{' '}
                {health.traffic.last5m.avgMs} ms avg
              </p>
            </div>

            <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#6B6862] dark:text-[#A39F97]">
                <span>Security Counters</span>
                <Lock className="w-4 h-4 text-[#8C1D2F]" />
              </div>
              <p className="text-xl font-semibold font-mono-tabular">
                {health.traffic.totals.rateLimitViolations}{' '}
                <span className="text-xs font-normal text-[#6B6862]">429s</span>
              </p>
              <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                {health.traffic.totals.authFailures} auth fails · {health.traffic.totals.orderCreationFailures} order
                errs
              </p>
            </div>
          </div>

          {/* Memory & Storage */}
          <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div className="space-y-0.5">
              <span className="text-[#6B6862] dark:text-[#A39F97] inline-flex items-center gap-1">
                <HardDrive className="w-3.5 h-3.5" /> RSS Memory
              </span>
              <p className="font-semibold font-mono-tabular">{formatBytes(health.runtime.memory.rssBytes)}</p>
              <p className="text-[10px] text-[#6B6862]">Heap {health.runtime.memory.heapUsedPct}%</p>
            </div>
            <div className="space-y-0.5">
              <span className="text-[#6B6862] dark:text-[#A39F97]">Uploads Storage</span>
              <p className="font-semibold font-mono-tabular">{formatBytes(health.storage.uploadsBytes)}</p>
            </div>
            <div className="space-y-0.5">
              <span className="text-[#6B6862] dark:text-[#A39F97]">Logs ({health.storage.logRetentionDays}d)</span>
              <p className="font-semibold font-mono-tabular">{formatBytes(health.storage.logsBytes)}</p>
            </div>
            <div className="space-y-0.5">
              <span className="text-[#6B6862] dark:text-[#A39F97]">Backups Storage</span>
              <p className="font-semibold font-mono-tabular">{formatBytes(health.storage.backupsBytes)}</p>
              <p className="text-[10px] text-[#6B6862]">{health.backups.count} snapshots</p>
            </div>
          </div>
        </>
      ) : null}

      {/* Security & Access Protection */}
      {security && (
        <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-lg font-semibold flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#8C1D2F]" />
                <span>Security & Access Protection</span>
              </h3>
              <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                Live admin MFA status, active session revocation, brute-force counters, and persistent security events.
              </p>
            </div>
            <span
              className={`text-[11px] font-semibold px-2.5 py-1 rounded-md ${
                security.mfa.enabled
                  ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#10261A] dark:text-[#86EFAC]'
                  : 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#3A2B11] dark:text-[#FDE68A]'
              }`}
            >
              {security.mfa.enabled ? 'Admin MFA Enabled' : 'Admin MFA Not Enabled'}
            </span>
          </div>

          {security.devBypassActive && (
            <div className="p-3 rounded-lg border border-[#D97706]/45 bg-[#FFFBEB] dark:bg-[#2A2112] text-xs text-[#92400E] dark:text-[#FDE68A] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Development preview admin bypass is active locally.</p>
                <p className="opacity-90">
                  This preview convenience is automatically disabled in production deployments (`NODE_ENV=production`). Sign in with a real administrator account to enroll MFA.
                </p>
              </div>
            </div>
          )}

          {/* 24h Security Posture KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
            <div className="p-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216]">
              <p className="text-[#6B6862] dark:text-[#A39F97]">Failed Admin (24h)</p>
              <p className="text-lg font-semibold font-mono-tabular">{security.posture.failedAdmin24h}</p>
            </div>
            <div className="p-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216]">
              <p className="text-[#6B6862] dark:text-[#A39F97]">Unauth / CSRF (24h)</p>
              <p className="text-lg font-semibold font-mono-tabular">{security.posture.unauthorizedAttempts24h}</p>
            </div>
            <div className="p-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216]">
              <p className="text-[#6B6862] dark:text-[#A39F97]">Suspicious Reqs (24h)</p>
              <p className="text-lg font-semibold font-mono-tabular">{security.posture.suspiciousRequests24h}</p>
            </div>
            <div className="p-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216]">
              <p className="text-[#6B6862] dark:text-[#A39F97]">Active Lockouts</p>
              <p className="text-lg font-semibold font-mono-tabular">{security.posture.activeLockouts}</p>
            </div>
            <div className="p-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] col-span-2 sm:col-span-1">
              <p className="text-[#6B6862] dark:text-[#A39F97]">Orders (Last 1h)</p>
              <p
                className={`text-lg font-semibold font-mono-tabular ${
                  security.posture.orderSpike.suspicious ? 'text-[#DC2626]' : ''
                }`}
              >
                {security.posture.orderSpike.ordersLastHour}
                {security.posture.orderSpike.suspicious ? ' !' : ''}
              </p>
            </div>
          </div>

          {/* Admin MFA Controls */}
          <div className="p-4 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-[#8C1D2F]" />
                <span className="font-semibold text-sm">Admin Multi-Factor Authentication (TOTP)</span>
              </div>
              {security.canConfigureMfa && !security.mfa.enabled && !mfaSetupData && (
                <button
                  type="button"
                  disabled={securityBusy}
                  onClick={() => void handleStartMfaSetup()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#8C1D2F] text-white font-semibold hover:bg-[#701625] cursor-pointer disabled:opacity-50"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Set Up Authenticator</span>
                </button>
              )}
              {security.canConfigureMfa && security.mfa.enabled && !mfaDisableOpen && (
                <button
                  type="button"
                  onClick={() => setMfaDisableOpen(true)}
                  className="px-3 py-1.5 rounded-lg border border-[#DC2626]/40 text-[#991B1B] dark:text-[#FCA5A5] font-medium hover:bg-[#FEE2E2]/50 dark:hover:bg-[#451A1A]/50 cursor-pointer"
                >
                  Disable MFA
                </button>
              )}
            </div>

            {!security.canConfigureMfa ? (
              <p className="text-[#6B6862] dark:text-[#A39F97]">
                You are viewing via a local preview bypass session. Create or sign in with your real owner admin account to enroll an authenticator app.
              </p>
            ) : security.mfa.enabled ? (
              <p className="text-[#57544F] dark:text-[#B5B0A8]">
                Enrolled {security.mfa.enrolledAt ? new Date(security.mfa.enrolledAt).toLocaleString() : '—'} ·{' '}
                <strong>{security.mfa.recoveryCodesRemaining}</strong> single-use recovery code(s) remaining.
              </p>
            ) : (
              <p className="text-[#6B6862] dark:text-[#A39F97]">
                Protect your administrator login with any standard TOTP authenticator app (Google Authenticator, 1Password, Authy, etc.).
              </p>
            )}

            {mfaSetupData && (
              <form onSubmit={handleEnableMfa} className="space-y-3 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
                <div className="space-y-1.5">
                  <p className="font-medium">1. Add this setup key to your authenticator app:</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="px-3 py-1.5 rounded bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] font-mono-tabular select-all break-all">
                      {mfaSetupData.secret}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopyText(mfaSetupData.secret, 'secret')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] cursor-pointer"
                    >
                      {copiedSecret ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedSecret ? 'Copied' : 'Copy Key'}</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-[#6B6862] break-all">
                    Manual URI: <span className="font-mono-tabular">{mfaSetupData.otpAuthUri}</span>
                  </p>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <div>
                    <label className="block font-medium mb-1">2. Enter 6-digit code to activate:</label>
                    <input
                      type="text"
                      required
                      maxLength={8}
                      value={mfaVerifyCode}
                      onChange={(e) => setMfaVerifyCode(e.target.value)}
                      placeholder="123456"
                      className="w-40 px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] font-mono-tabular"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={securityBusy}
                    className="px-4 py-2 rounded-lg bg-[#8C1D2F] text-white font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Enable MFA
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMfaSetupData(null);
                      setMfaVerifyCode('');
                    }}
                    className="px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {mfaRecoveryCodes && mfaRecoveryCodes.length > 0 && (
              <div className="p-3.5 rounded-lg border border-[#16A34A]/40 bg-[#F0FDF4] dark:bg-[#10261A] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-[#166534] dark:text-[#86EFAC]">
                    Save your single-use recovery codes now (shown once):
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(mfaRecoveryCodes.join('\n'), 'codes')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#16A34A]/40 bg-white dark:bg-[#16161A] text-[#166534] dark:text-[#86EFAC] cursor-pointer"
                  >
                    {copiedCodes ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCodes ? 'Copied' : 'Copy All'}</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono-tabular text-[11px] text-[#141413] dark:text-[#F5F3EE]">
                  {mfaRecoveryCodes.map((code) => (
                    <span key={code} className="px-2 py-1 rounded bg-white/80 dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C]">
                      {code}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {mfaDisableOpen && (
              <form onSubmit={handleDisableMfa} className="space-y-3 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
                <p className="font-medium text-[#991B1B] dark:text-[#FCA5A5]">
                  Confirm your current password and a valid authenticator or recovery code to disable MFA.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="password"
                    required
                    value={mfaDisablePassword}
                    onChange={(e) => setMfaDisablePassword(e.target.value)}
                    placeholder="Current admin password"
                    className="px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                  />
                  <input
                    type="text"
                    required
                    value={mfaDisableCode}
                    onChange={(e) => setMfaDisableCode(e.target.value)}
                    placeholder="6-digit code or recovery code"
                    className="px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] font-mono-tabular"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={securityBusy}
                    className="px-3.5 py-2 rounded-lg bg-[#DC2626] text-white font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Confirm Disable MFA
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMfaDisableOpen(false);
                      setMfaDisablePassword('');
                      setMfaDisableCode('');
                    }}
                    className="px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Active Admin Sessions */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-semibold text-sm flex items-center gap-2">
                <LogOut className="w-4 h-4 text-[#8C1D2F]" />
                <span>Active Admin Sessions ({security.activeSessions.length})</span>
              </h4>
              {security.activeSessions.some((s) => !s.isCurrent) && (
                <button
                  type="button"
                  disabled={securityBusy}
                  onClick={() => void handleRevokeOtherSessions()}
                  className="px-3 py-1.5 rounded-lg border border-[#DC2626]/40 text-[#991B1B] dark:text-[#FCA5A5] text-xs font-medium hover:bg-[#FEE2E2]/50 dark:hover:bg-[#451A1A]/50 cursor-pointer disabled:opacity-50"
                >
                  Revoke All Other Sessions
                </button>
              )}
            </div>
            {security.activeSessions.length === 0 ? (
              <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                No database-tracked admin login sessions active right now.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-xs">
                  <thead className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862] dark:text-[#A39F97]">
                    <tr>
                      <th className="py-2 pr-3">Session</th>
                      <th className="py-2 pr-3">Created</th>
                      <th className="py-2 pr-3">Expires</th>
                      <th className="py-2 pr-3">IP Hash / Client</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {security.activeSessions.map((sess) => (
                      <tr key={sess.jti} className="border-b border-[#E8E4DC]/60 dark:border-[#27272C]/60 last:border-none">
                        <td className="py-2 pr-3 font-mono-tabular">
                          {sess.jti.slice(0, 10)}…{' '}
                          {sess.isCurrent && (
                            <span className="ml-1 px-1.5 py-0.5 rounded bg-[#DCFCE7] text-[#166534] dark:bg-[#10261A] dark:text-[#86EFAC] text-[10px] font-semibold">
                              Current
                            </span>
                          )}
                        </td>
                        <td className="py-2 pr-3">{new Date(sess.createdAt).toLocaleString()}</td>
                        <td className="py-2 pr-3">{new Date(sess.expiresAt).toLocaleString()}</td>
                        <td className="py-2 pr-3 text-[#6B6862] truncate max-w-[200px]" title={sess.userAgent}>
                          {sess.ipHash.slice(0, 10)} · {sess.userAgent || 'Browser'}
                        </td>
                        <td className="py-2 text-right">
                          <button
                            type="button"
                            disabled={securityBusy || sess.isCurrent}
                            onClick={() => void handleRevokeSession(sess.jti)}
                            className="px-2.5 py-1 rounded border border-[#E8E4DC] dark:border-[#27272C] hover:border-[#DC2626] text-[11px] font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            {sess.isCurrent ? 'In Use' : 'Revoke'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Persistent Security Events Feed */}
          <div className="space-y-2">
            <h4 className="font-semibold text-sm flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#8C1D2F]" />
              <span>Recent Security Events ({security.events.length})</span>
            </h4>
            {security.events.length === 0 ? (
              <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                No security events recorded yet. Failed logins, lockouts, blocked probes, MFA changes, and session revocations appear here automatically.
              </p>
            ) : (
              <div className="max-h-72 overflow-auto rounded-lg border border-[#E8E4DC] dark:border-[#27272C] divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60 text-[11px] font-mono-tabular">
                {security.events.map((ev) => (
                  <div key={ev.id} className="p-2.5 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                    <span className="text-[#6B6862] shrink-0">
                      {new Date(ev.createdAt.replace(' ', 'T') + (ev.createdAt.includes('Z') ? '' : 'Z')).toLocaleString()}
                    </span>
                    <span
                      className={`shrink-0 px-1.5 py-0.5 rounded font-semibold uppercase w-fit ${
                        ev.severity === 'critical'
                          ? 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
                          : ev.severity === 'warn'
                            ? 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#3A2B11] dark:text-[#FDE68A]'
                            : 'bg-[#F3F1EC] text-[#57544F] dark:bg-[#23232A] dark:text-[#C5C1B9]'
                      }`}
                    >
                      {ev.severity}
                    </span>
                    <span className="font-semibold text-[#141413] dark:text-[#F5F3EE] shrink-0">{ev.eventType}</span>
                    <span className="text-[#57544F] dark:text-[#B5B0A8] truncate min-w-0 flex-1">{ev.detail}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Automated Backup & Disaster Recovery */}
      <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-semibold">Backups & Disaster Recovery</h3>
            <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
              Native SQLite hot snapshots (`VACUUM INTO`) stored privately outside `/uploads`. Retention:{' '}
              {backups?.retentionCount ?? 10} versions · Schedule: every {backups?.intervalHours ?? 24}h · Encryption:{' '}
              {backups?.encryptionConfigured ? 'AES-256-GCM active' : 'Unencrypted (set BACKUP_ENCRYPTION_KEY)'}.
            </p>
          </div>
          <button
            type="button"
            disabled={backupBusy}
            onClick={() => void handleRunBackup()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#8C1D2F] text-white text-xs font-semibold hover:bg-[#701625] disabled:opacity-50 cursor-pointer"
          >
            {backupBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Database className="w-3.5 h-3.5" />}
            <span>Run Backup Now</span>
          </button>
        </div>

        {backups && backups.backups.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862] dark:text-[#A39F97]">
                <tr>
                  <th className="py-2 pr-3">Snapshot ID</th>
                  <th className="py-2 pr-3">Created</th>
                  <th className="py-2 pr-3">Size</th>
                  <th className="py-2 pr-3">Protection</th>
                  <th className="py-2 pr-3">Restore Test</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {backups.backups.map((bk) => (
                  <tr key={bk.id} className="border-b border-[#E8E4DC]/60 dark:border-[#27272C]/60 last:border-none">
                    <td className="py-2.5 pr-3 font-mono-tabular font-medium">{bk.id}</td>
                    <td className="py-2.5 pr-3">{new Date(bk.createdAt).toLocaleString()}</td>
                    <td className="py-2.5 pr-3 font-mono-tabular">{formatBytes(bk.sizeBytes)}</td>
                    <td className="py-2.5 pr-3">{bk.encrypted ? 'AES-256-GCM' : 'Plain (private)'}</td>
                    <td className="py-2.5 pr-3">
                      {bk.lastVerifyOk === true ? (
                        <span className="inline-flex items-center gap-1 text-[#15803D] dark:text-[#86EFAC] font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                        </span>
                      ) : bk.lastVerifyOk === false ? (
                        <span className="text-[#DC2626] font-medium">Failed</span>
                      ) : (
                        <span className="text-[#6B6862]">Not tested</span>
                      )}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        disabled={verifyingId === bk.id}
                        onClick={() => void handleVerifyBackup(bk.id)}
                        className="px-2.5 py-1 rounded border border-[#E8E4DC] dark:border-[#27272C] hover:border-[#8C1D2F] text-[11px] font-medium cursor-pointer disabled:opacity-50"
                      >
                        {verifyingId === bk.id ? 'Testing…' : 'Test Restore'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            No backups created yet. Click <strong>Run Backup Now</strong> to create and verify the first snapshot.
          </p>
        )}
      </div>

      {/* Environment Configuration Status (secret values never shown) */}
      {envStatus && (
        <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-lg font-semibold">Environment Variable Status</h3>
              <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                Mode: <strong>{envStatus.nodeEnv}</strong> · `.env` git-ignored:{' '}
                <strong>{envStatus.gitignoreProtectsEnv ? 'Yes' : 'No'}</strong> · Secret values are never exposed.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {envStatus.variables.map((v) => (
              <div
                key={v.name}
                className="p-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] space-y-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tabular font-semibold truncate">{v.name}</span>
                  <span
                    className={`shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                      v.configured
                        ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#10261A] dark:text-[#86EFAC]'
                        : v.requiredInProd
                          ? 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
                          : 'bg-[#F3F1EC] text-[#6B6862] dark:bg-[#23232A] dark:text-[#A39F97]'
                    }`}
                  >
                    {v.configured ? 'Configured' : v.requiredInProd ? 'Required' : 'Optional'}
                  </span>
                </div>
                <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] leading-snug">{v.warning || v.note}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Centralized Log Viewer */}
      <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ScrollText className="w-4 h-4 text-[#8C1D2F]" />
            <h3 className="font-display text-lg font-semibold">Centralized Logs</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={logChannel}
              onChange={(e) => setLogChannel(e.target.value as 'all' | 'app' | 'security')}
              className="px-2.5 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216]"
            >
              <option value="all">All Channels</option>
              <option value="security">Security</option>
              <option value="app">Application</option>
            </select>
            <select
              value={logLevel}
              onChange={(e) => setLogLevel(e.target.value as 'all' | 'ERROR' | 'WARN' | 'INFO' | 'DEBUG')}
              className="px-2.5 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216]"
            >
              <option value="all">All Levels</option>
              <option value="ERROR">ERROR</option>
              <option value="WARN">WARN</option>
              <option value="INFO">INFO</option>
              <option value="DEBUG">DEBUG</option>
            </select>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#6B6862]" />
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Search event or path…"
                className="pl-8 pr-2.5 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] w-44 sm:w-56"
              />
            </div>
          </div>
        </div>

        {logsLoading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#6B6862]">
            <Loader2 className="w-4 h-4 animate-spin text-[#8C1D2F]" /> Loading logs…
          </div>
        ) : logs.length === 0 ? (
          <p className="text-xs text-[#6B6862] py-6 text-center">No matching log events recorded yet.</p>
        ) : (
          <div className="max-h-96 overflow-auto rounded-lg border border-[#E8E4DC] dark:border-[#27272C] divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60 text-[11px] font-mono-tabular">
            {logs.map((entry, idx) => (
              <div key={`${entry.timestamp}-${idx}`} className="p-2.5 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                <span className="text-[#6B6862] shrink-0">{new Date(entry.timestamp).toLocaleTimeString()}</span>
                <span
                  className={`shrink-0 px-1.5 py-0.5 rounded font-semibold w-fit ${
                    entry.level === 'ERROR'
                      ? 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
                      : entry.level === 'WARN'
                        ? 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#3A2B11] dark:text-[#FDE68A]'
                        : 'bg-[#F3F1EC] text-[#57544F] dark:bg-[#23232A] dark:text-[#C5C1B9]'
                  }`}
                >
                  {entry.channel.toUpperCase()}·{entry.level}
                </span>
                <span className="font-semibold text-[#141413] dark:text-[#F5F3EE] shrink-0">{entry.event}</span>
                <span className="text-[#57544F] dark:text-[#B5B0A8] truncate min-w-0 flex-1">{entry.message}</span>
                {typeof entry.durationMs === 'number' && (
                  <span className="text-[#6B6862] shrink-0">{entry.durationMs}ms</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

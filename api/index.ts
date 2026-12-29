import dotenv from 'dotenv';
import express from 'express';
import { consumePendingAdminCredentialReset } from '../src/server/auth.ts';
import { initDatabase } from '../src/server/db.ts';
import { logger, requestContextAndLoggingMiddleware } from '../src/server/logger.ts';
import { checkDatabaseHealth, incrementCounter, recordRequestSample } from '../src/server/monitoring.ts';
import { rateLimitMiddleware } from '../src/server/rateLimit.ts';
import { registerApiRoutes } from '../src/server/routes.ts';
import {
  corsAllowlistMiddleware,
  csrfProtectionMiddleware,
  securityHeadersMiddleware,
  suspiciousRequestMonitorMiddleware,
} from '../src/server/security.ts';
import { recordSecurityEvent } from '../src/server/securityEvents.ts';
import { MAX_UPLOAD_SIZE_ERROR } from '../src/shared/mediaUpload.ts';

dotenv.config({ quiet: true });

let initialized = false;
function ensureInitialized(): void {
  if (initialized) return;
  initDatabase();
  const resetResult = consumePendingAdminCredentialReset();
  if (resetResult.executed) {
    logger.security(
      'INFO',
      'admin_credentials_reset',
      'Previous admin login credentials were reset and invalidated. Ready for new credentials.',
      { meta: { revokedEnvAdmin: resetResult.revokedEnvAdmin, revokedSessions: resetResult.revokedSessions } }
    );
  }
  initialized = true;
}

ensureInitialized();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);

app.use(securityHeadersMiddleware);
app.use(corsAllowlistMiddleware);
app.use(
  suspiciousRequestMonitorMiddleware((info) => {
    recordSecurityEvent({
      eventType: 'suspicious_request_pattern',
      severity: 'warn',
      ip: info.ip,
      userAgent: info.userAgent,
      path: info.path,
      detail: `Suspicious request pattern detected on ${info.method} ${info.path}`,
    });
  })
);
app.use(csrfProtectionMiddleware);
app.use(requestContextAndLoggingMiddleware(recordRequestSample));

app.get('/api/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, status: 'healthy' });
});

app.get('/api/health/ready', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const dbCheck = checkDatabaseHealth();
  if (!dbCheck.ok) {
    res.status(503).json({ ready: false, status: 'unavailable' });
    return;
  }
  res.json({ ready: true, status: 'ready' });
});

app.use(rateLimitMiddleware);

registerApiRoutes(app);

app.use((err: Error & { status?: number; type?: string }, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (err?.type === 'entity.too.large') {
    logger.security('WARN', 'payload_too_large', `Rejected oversized request on ${req.method} ${req.path}`, {
      method: req.method,
      path: req.path,
      status: 413,
    });
    res.status(413).json({ error: MAX_UPLOAD_SIZE_ERROR });
    return;
  }
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Invalid JSON request body.' });
    return;
  }
  const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
  if (status >= 500) {
    incrementCounter('serverExceptions');
    logger.error('unhandled_route_error', err?.message || 'Unexpected server error', {
      method: req.method,
      path: req.path,
      status,
    });
  }
  res.status(status).json({ error: status >= 500 ? 'Internal server error.' : err.message });
});

export default app;

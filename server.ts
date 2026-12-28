import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { db, initDatabase } from './src/server/db.ts';
import { consumePendingAdminCredentialReset } from './src/server/auth.ts';
import { startBackupScheduler } from './src/server/backup.ts';
import { startDeliveryGuaranteeScheduler } from './src/server/deliveryGuaranteeService.ts';
import { validateEnvironmentOnStartup } from './src/server/envConfig.ts';
import { logger, requestContextAndLoggingMiddleware } from './src/server/logger.ts';
import { checkDatabaseHealth, incrementCounter, recordRequestSample } from './src/server/monitoring.ts';
import { rateLimitMiddleware } from './src/server/rateLimit.ts';
import { registerApiRoutes } from './src/server/routes.ts';
import {
  corsAllowlistMiddleware,
  csrfProtectionMiddleware,
  securityHeadersMiddleware,
  suspiciousRequestMonitorMiddleware,
} from './src/server/security.ts';
import { recordSecurityEvent } from './src/server/securityEvents.ts';
import { MAX_UPLOAD_SIZE_ERROR } from './src/shared/mediaUpload.ts';

dotenv.config({ quiet: true });

function parseCliFlag(flag: string): string | undefined {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === flag && args[i + 1]) return args[i + 1];
    if (arg.startsWith(`${flag}=`)) return arg.slice(flag.length + 1);
  }
  return undefined;
}

const cliPort = parseCliFlag('--port');
const envPort =
  process.env.PORT && process.env.PORT !== process.env.NGINX_PORT
    ? process.env.PORT
    : process.env.DEFAULT_APP_PORT;
const PORT = Number(cliPort || envPort) || 3000;
const HOST = parseCliFlag('--host') || '0.0.0.0';
const isProd = process.env.NODE_ENV === 'production';

async function startServer(): Promise<void> {
  validateEnvironmentOnStartup();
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
  startDeliveryGuaranteeScheduler();
  startBackupScheduler();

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

  // Public liveness check (no internal details exposed)
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, status: 'healthy' });
  });

  // Public readiness check for essential dependencies (DB ping only, no internals exposed)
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

  // Centralized Express error handler (payload limits, invalid JSON, unexpected errors)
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

  const server = http.createServer(app);
  // Allow large 1 GB media uploads on slower connections without timing out mid-stream
  server.requestTimeout = 60 * 60 * 1000;
  server.headersTimeout = 120 * 1000;
  server.keepAliveTimeout = 65 * 1000;
  let viteInstance: { close: () => Promise<void> } | null = null;

  if (!isProd) {
    const hmrEnabled = process.env.DISABLE_HMR !== 'true' && !process.env.CONTROL_PLANE_PORT;
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        ws: hmrEnabled ? { server } : false,
        watch: hmrEnabled
          ? { ignored: ['**/data/**', '**/uploads/**', '**/dist/**', '**/node_modules/**'] }
          : null,
      },
      appType: 'spa',
    });
    viteInstance = vite;

    app.use((req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
        next();
        return;
      }
      if (res.writableEnded || res.destroyed) return;
      vite.middlewares(req, res, next);
    });

    app.get('*', async (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const rawHtml = fs.readFileSync(indexPath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        if (res.headersSent || res.destroyed) return;
        res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch (err) {
        if (res.headersSent || res.destroyed) return;
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.on('clientError', (err: NodeJS.ErrnoException, socket) => {
    if (err?.code === 'ECONNRESET' || !socket.writable) {
      return;
    }
    try {
      socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
    } catch {
      // ignore socket write errors on closed connections
    }
  });

  server.listen(PORT, HOST, () => {
    logger.info('server_started', `ZENZE server listening on http://${HOST}:${PORT}`, {
      meta: { port: PORT, nodeEnv: process.env.NODE_ENV || 'development' },
    });
    console.log(`ZENZE server listening on http://${HOST}:${PORT}`);
  });

  server.on('error', (err) => {
    incrementCounter('serverExceptions');
    logger.error('server_listen_error', err.message);
    console.error('ZENZE HTTP server error:', err);
    process.exit(1);
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('server_shutdown', `Received ${signal}; shutting down ZENZE server cleanly.`);
    console.log(`Received ${signal}; shutting down ZENZE server cleanly.`);
    try {
      server.closeAllConnections?.();
    } catch {
      // ignore closeAllConnections errors
    }
    server.close(async () => {
      try {
        if (viteInstance) await viteInstance.close();
      } catch {
        // ignore close errors
      }
      try {
        db.close();
      } catch {
        // ignore db close errors
      }
      process.exit(0);
    });
    setTimeout(() => {
      try {
        db.close();
      } catch {
        // ignore db close errors
      }
      process.exit(0);
    }, 1500).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

const TRANSIENT_SOCKET_ERROR_CODES = new Set([
  'EPIPE',
  'ECONNRESET',
  'ECONNABORTED',
  'ECANCELED',
  'ERR_STREAM_WRITE_AFTER_END',
  'ERR_STREAM_PREMATURE_CLOSE',
  'ERR_SOCKET_CLOSED',
  'ETIMEDOUT',
]);

process.on('uncaughtException', (err: NodeJS.ErrnoException & { cause?: NodeJS.ErrnoException }) => {
  const code = err?.code || err?.cause?.code || '';
  if (TRANSIENT_SOCKET_ERROR_CODES.has(code)) {
    logger.warn('transient_socket_error', `Ignored transient socket error: ${code}`);
    return;
  }
  incrementCounter('serverExceptions');
  logger.error('uncaught_exception', err?.message || 'Uncaught exception');
  console.error('Uncaught exception in ZENZE server:', err);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  incrementCounter('serverExceptions');
  logger.error('unhandled_rejection', reason instanceof Error ? reason.message : String(reason));
  console.error('Unhandled promise rejection in ZENZE server:', reason);
});

startServer().catch((err) => {
  incrementCounter('serverExceptions');
  logger.error('server_start_failed', err instanceof Error ? err.message : String(err));
  console.error('Failed to start ZENZE server:', err);
  process.exit(1);
});

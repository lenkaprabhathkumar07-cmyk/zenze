import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { db, initDatabase } from './src/server/db.ts';
import { startDeliveryGuaranteeScheduler } from './src/server/deliveryGuaranteeService.ts';
import { registerApiRoutes } from './src/server/routes.ts';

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
  initDatabase();
  startDeliveryGuaranteeScheduler();

  const app = express();
  app.set('trust proxy', true);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  registerApiRoutes(app);

  const server = http.createServer(app);
  let viteInstance: { close: () => Promise<void> } | null = null;

  if (!isProd) {
    const hmrEnabled = process.env.DISABLE_HMR !== 'true';
    const vitePromise = import('vite').then(({ createServer: createViteServer }) =>
      createViteServer({
        server: {
          middlewareMode: true,
          allowedHosts: true,
          hmr: hmrEnabled ? { server } : false,
          ws: hmrEnabled ? undefined : false,
          watch: hmrEnabled
            ? { ignored: ['**/data/**', '**/uploads/**', '**/dist/**', '**/node_modules/**'] }
            : null,
        },
        appType: 'spa',
      })
    );

    vitePromise
      .then((vite) => {
        viteInstance = vite;
      })
      .catch((err) => {
        console.error('Failed to initialize Vite dev middleware:', err);
      });

    app.use(async (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
        next();
        return;
      }
      try {
        const vite = await vitePromise;
        if (res.writableEnded || res.destroyed) return;
        vite.middlewares(req, res, next);
      } catch (err) {
        if (res.headersSent || res.destroyed) return;
        next(err);
      }
    });

    app.get('*', async (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
        next();
        return;
      }
      try {
        const vite = await vitePromise;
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
    console.log(`ZENZE server listening on http://${HOST}:${PORT}`);
  });

  server.on('error', (err) => {
    console.error('ZENZE HTTP server error:', err);
    process.exit(1);
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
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
]);

process.on('uncaughtException', (err: NodeJS.ErrnoException) => {
  const code = err?.code || '';
  if (TRANSIENT_SOCKET_ERROR_CODES.has(code)) {
    console.warn('Ignored transient socket error in ZENZE server:', code);
    return;
  }
  console.error('Uncaught exception in ZENZE server:', err);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection in ZENZE server:', reason);
});

startServer().catch((err) => {
  console.error('Failed to start ZENZE server:', err);
  process.exit(1);
});

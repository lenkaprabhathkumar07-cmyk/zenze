import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';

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
  const app = express();
  app.set('trust proxy', true);

  let apiError: Error | null = null;
  let frontendError: Error | null = null;
  let viteServer: { close: () => Promise<void> } | null = null;

  app.get('/api/health', (_req, res) => {
    if (apiError || frontendError) {
      res.status(500).json({ ok: false, error: (apiError || frontendError)!.message });
      return;
    }
    res.json({ ok: true });
  });

  const server = http.createServer(app);
  const apiRouter = express.Router();
  const viteRouter = express.Router();

  const apiReadyPromise = (async () => {
    const [{ initDatabase }, { registerApiRoutes }] = await Promise.all([
      import('./src/server/db.ts'),
      import('./src/server/routes.ts'),
    ]);
    initDatabase();
    registerApiRoutes(apiRouter as unknown as express.Express);
  })().catch((err) => {
    apiError = err instanceof Error ? err : new Error(String(err));
    console.error('ZENZE API initialization failed:', apiError);
    throw apiError;
  });

  const frontendReadyPromise = (async () => {
    if (!isProd) {
      const hmrEnabled = process.env.DISABLE_HMR !== 'true';
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          allowedHosts: true,
          hmr: hmrEnabled,
          ws: hmrEnabled ? { server } : false,
          watch: hmrEnabled
            ? { ignored: ['**/data/**', '**/uploads/**', '**/.git/**', '**/node_modules/**'] }
            : null,
        },
        appType: 'spa',
      });
      viteServer = vite;

      viteRouter.use(vite.middlewares);

      viteRouter.get('*', async (req, res, next) => {
        try {
          const indexPath = path.resolve(process.cwd(), 'index.html');
          const rawHtml = fs.readFileSync(indexPath, 'utf8');
          const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
          res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
        } catch (err) {
          next(err);
        }
      });
    } else {
      const distDir = path.resolve(process.cwd(), 'dist');
      viteRouter.use(express.static(distDir));
      viteRouter.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  })().catch((err) => {
    frontendError = err instanceof Error ? err : new Error(String(err));
    console.error('ZENZE frontend initialization failed:', frontendError);
    throw frontendError;
  });

  app.use((req, res, next) => {
    if (!req.path.startsWith('/api/') && !req.path.startsWith('/uploads/')) {
      next();
      return;
    }
    apiReadyPromise.then(() => apiRouter(req, res, next), next);
  });

  app.use((req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
      next();
      return;
    }
    frontendReadyPromise.then(() => viteRouter(req, res, next), next);
  });

  server.on('error', (err) => {
    console.error('ZENZE HTTP server error:', err);
    process.exit(1);
  });

  const shutdown = () => {
    server.close(() => {
      if (viteServer) {
        viteServer.close().finally(() => process.exit(0));
      } else {
        process.exit(0);
      }
    });
    setTimeout(() => process.exit(0), 2000).unref();
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);

  server.listen(PORT, HOST, () => {
    console.log(`ZENZE server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ZENZE server:', err);
  process.exit(1);
});

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig, loadEnv} from 'vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

function stripWrappingQuotes(value: string): string {
  let trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function isSafePublicSupabaseKey(value: string): boolean {
  const lower = value.toLowerCase();
  if (lower.includes('service_role') || lower.startsWith('sb_secret_')) {
    return false;
  }
  if (value.startsWith('eyJ')) {
    const parts = value.split('.');
    if (parts.length === 3 && parts[1]) {
      try {
        const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
        const parsed = JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as {
          role?: unknown;
        };
        if (typeof parsed?.role === 'string' && parsed.role.trim().toLowerCase() === 'service_role') {
          return false;
        }
      } catch {
        // Ignore unparseable token here; client config validates strictly.
      }
    }
  }
  return true;
}

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, rootDir, ['VITE_', 'NEXT_PUBLIC_SUPABASE_']);
  const readPublic = (key: string) => stripWrappingQuotes(env[key] || process.env[key] || '');
  const safePublicKey = (key: string) => {
    const raw = readPublic(key);
    return isSafePublicSupabaseKey(raw) ? raw : '';
  };

  const viteSupabaseUrl = readPublic('VITE_SUPABASE_URL');
  const nextPublicSupabaseUrl = readPublic('NEXT_PUBLIC_SUPABASE_URL');
  const publicSupabaseUrl = viteSupabaseUrl || nextPublicSupabaseUrl;

  const viteAnonKey = safePublicKey('VITE_SUPABASE_ANON_KEY');
  const vitePublishableKey = safePublicKey('VITE_SUPABASE_PUBLISHABLE_KEY');
  const nextPublishableKey = safePublicKey('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
  const nextAnonKey = safePublicKey('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  const publicSupabaseKey = viteAnonKey || vitePublishableKey || nextPublishableKey || nextAnonKey;

  return {
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(publicSupabaseUrl),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(publicSupabaseKey),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(vitePublishableKey),
      'import.meta.env.NEXT_PUBLIC_SUPABASE_URL': JSON.stringify(nextPublicSupabaseUrl),
      'import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(nextPublishableKey),
      'import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY': JSON.stringify(nextAnonKey),
    },
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    server: {
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});

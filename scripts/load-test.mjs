#!/usr/bin/env node
/**
 * Safe read-only load testing script for ZENZE storefront.
 * NEVER submits fake orders, fake payments, or mutating requests.
 *
 * Usage:
 *   node scripts/load-test.mjs --base http://127.0.0.1:3000 --concurrency 50 --duration 5
 */

const args = process.argv.slice(2);
const readFlag = (name, fallback) => {
  const idx = args.indexOf(name);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
};

const baseUrl = String(readFlag('--base', 'http://127.0.0.1:3000')).replace(/\/+$/, '');
const concurrency = Math.max(1, Math.min(2000, Number(readFlag('--concurrency', 50))));
const durationSec = Math.max(2, Math.min(60, Number(readFlag('--duration', 5))));
const targetPath = String(readFlag('--path', '/api/health/ready'));

const endpoint = `${baseUrl}${targetPath.startsWith('/') ? targetPath : `/${targetPath}`}`;
const deadline = Date.now() + durationSec * 1000;

let completed = 0;
let errors = 0;
let status429 = 0;
const latencies = [];

async function worker() {
  while (Date.now() < deadline) {
    const t0 = performance.now();
    try {
      const res = await fetch(endpoint, { headers: { 'X-Requested-With': 'load-test' } });
      await res.arrayBuffer();
      const dt = performance.now() - t0;
      latencies.push(dt);
      completed++;
      if (res.status === 429) status429++;
      else if (res.status >= 400) errors++;
    } catch {
      errors++;
      completed++;
    }
  }
}

const started = performance.now();
await Promise.all(Array.from({ length: concurrency }, () => worker()));
const elapsedSec = (performance.now() - started) / 1000;

latencies.sort((a, b) => a - b);
const avg = latencies.length ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0;
const p95 = latencies.length ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))] : 0;
const successPct = completed > 0 ? ((completed - errors - status429) / completed) * 100 : 0;

console.log(
  JSON.stringify(
    {
      endpoint,
      concurrency,
      durationSec: Number(elapsedSec.toFixed(2)),
      totalRequests: completed,
      rps: Number((completed / elapsedSec).toFixed(1)),
      successPct: Number(successPct.toFixed(2)),
      avgMs: Number(avg.toFixed(2)),
      p95Ms: Number(p95.toFixed(2)),
      errors,
      rateLimited429: status429,
    },
    null,
    2
  )
);

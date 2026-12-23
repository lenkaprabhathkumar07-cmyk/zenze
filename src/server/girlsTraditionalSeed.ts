import type { DatabaseSync } from 'node:sqlite';

/**
 * Legacy girls traditional/stitching bulk seeder (formerly 10 ready-made + 10 stitching designs).
 * Consolidated into seedDemo6ProductsIfNeeded in src/server/demoProductsSeed.ts so fresh
 * databases initialize with exactly 6 demo items (2 Boys Ready-Made, 2 Girls Ready-Made,
 * 2 Stitching Designs). Existing database records are preserved untouched.
 */
export function seedGirlsTraditionalCatalog(_db: DatabaseSync): void {
  // Intentionally no-op.
}

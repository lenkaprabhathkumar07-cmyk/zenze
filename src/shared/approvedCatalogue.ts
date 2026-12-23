import type { Product, TailorDesignRecord } from './types';

/**
 * Approved 6-product storefront & admin catalogue definition:
 * - 2 Boys Ready-Made products
 * - 2 Girls Ready-Made products
 * - 2 Girls Stitching Designs
 *
 * Existing backend database records are never deleted by this filter;
 * newly created admin records (with IDs beyond the initial dataset) are preserved automatically.
 */
export const APPROVED_BOYS_READY_MADE_CODES = ['DM-MS01', 'DM-MS02'] as const;
export const APPROVED_GIRLS_READY_MADE_CODES = ['ZKP-SEED-0001', 'ZKP-SEED-0003'] as const;
export const APPROVED_STITCHING_DESIGN_CODES = ['TD-ZNZ-203', 'TD-ZNZ-204'] as const;

const APPROVED_READY_MADE_CODE_SET = new Set<string>([
  ...APPROVED_BOYS_READY_MADE_CODES,
  ...APPROVED_GIRLS_READY_MADE_CODES,
]);

const APPROVED_STITCHING_CODE_SET = new Set<string>(APPROVED_STITCHING_DESIGN_CODES);

/** Highest existing ID at the time of curation so newly uploaded Admin items always appear. */
const INITIAL_PRODUCT_ID_CEILING = 115;
const INITIAL_TAILOR_DESIGN_ID_CEILING = 10;

export function isApprovedReadyMadeProduct(product: Pick<Product, 'id' | 'productCode' | 'productType'>): boolean {
  if (product.productType !== 'ready_to_ship') return false;
  if (product.productCode && APPROVED_READY_MADE_CODE_SET.has(product.productCode)) return true;
  return product.id > INITIAL_PRODUCT_ID_CEILING;
}

export function filterApprovedReadyMadeProducts(products: Product[]): Product[] {
  const seen = new Set<string>();
  return products.filter((p) => {
    if (!isApprovedReadyMadeProduct(p)) return false;
    const key = p.productCode || String(p.id);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function isApprovedStitchingDesign(design: Pick<TailorDesignRecord, 'id' | 'designCode'>): boolean {
  if (design.designCode && APPROVED_STITCHING_CODE_SET.has(design.designCode)) return true;
  return design.id > INITIAL_TAILOR_DESIGN_ID_CEILING;
}

export function filterApprovedStitchingDesigns(designs: TailorDesignRecord[]): TailorDesignRecord[] {
  const seen = new Set<string>();
  return designs.filter((d) => {
    if (!isApprovedStitchingDesign(d)) return false;
    const key = d.designCode || String(d.id);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function isApprovedInventoryItem(item: { productId: number; productCode: string }): boolean {
  if (APPROVED_READY_MADE_CODE_SET.has(item.productCode)) return true;
  return item.productId > INITIAL_PRODUCT_ID_CEILING;
}

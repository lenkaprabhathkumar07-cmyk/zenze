import type { Product } from './types';

export const READY_TO_WEAR_MIN_PRICE = 0;
export const READY_TO_WEAR_MAX_PRICE = 5000;
export const READY_TO_WEAR_PRICE_STEP = 50;

export type ReadyToWearSortOption =
  | 'featured'
  | 'price_asc'
  | 'price_desc'
  | 'best_sellers';

export const READY_TO_WEAR_SORT_OPTIONS: ReadonlyArray<{
  value: ReadyToWearSortOption;
  label: string;
}> = [
  { value: 'featured', label: 'Featured' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
  { value: 'best_sellers', label: 'Best Sellers' },
];

export interface ReadyToWearFilterState {
  brands: string[];
  minPrice: number;
  maxPrice: number;
  sizes: string[];
  sort: ReadyToWearSortOption;
}

export const DEFAULT_READY_TO_WEAR_FILTERS: ReadyToWearFilterState = {
  brands: [],
  minPrice: READY_TO_WEAR_MIN_PRICE,
  maxPrice: READY_TO_WEAR_MAX_PRICE,
  sizes: [],
  sort: 'featured',
};

export function getActualSellingPrice(product: Product): number {
  const unitTotal = Number(product.priceBreakdown?.unitTotal ?? 0);
  return Number.isFinite(unitTotal) && unitTotal >= 0 ? unitTotal : 0;
}

export function extractAvailableBrands(products: Product[]): string[] {
  const seen = new Map<string, string>();
  for (const product of products) {
    const raw = (product.brand || '').trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (!seen.has(key)) {
      seen.set(key, raw);
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
}

export function hasProductSizeInStock(product: Product, sizeCode: string): boolean {
  const target = sizeCode.trim().toUpperCase();
  if (!target) return false;
  return product.variants.some(
    (variant) =>
      variant.isEnabled &&
      !variant.isOutOfStock &&
      variant.inventory.some(
        (inv) =>
          inv.isEnabled !== false &&
          inv.sizeCode.trim().toUpperCase() === target &&
          Math.max(0, Number(inv.stockQty) || 0) > 0
      )
  );
}

export function isPriceFilterActive(filters: ReadyToWearFilterState): boolean {
  return (
    filters.minPrice > READY_TO_WEAR_MIN_PRICE ||
    filters.maxPrice < READY_TO_WEAR_MAX_PRICE
  );
}

export function countActiveFilters(filters: ReadyToWearFilterState): number {
  let count = 0;
  count += filters.brands.length;
  count += filters.sizes.length;
  if (isPriceFilterActive(filters)) count += 1;
  if (filters.sort !== 'featured') count += 1;
  return count;
}

export function normalizeReadyToWearFilters(
  raw: Partial<ReadyToWearFilterState> | null | undefined
): ReadyToWearFilterState {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_READY_TO_WEAR_FILTERS, brands: [], sizes: [] };
  }
  const minRaw = Number(raw.minPrice);
  const maxRaw = Number(raw.maxPrice);
  const clampedMin = Number.isFinite(minRaw)
    ? Math.max(READY_TO_WEAR_MIN_PRICE, Math.min(READY_TO_WEAR_MAX_PRICE, minRaw))
    : READY_TO_WEAR_MIN_PRICE;
  const clampedMax = Number.isFinite(maxRaw)
    ? Math.max(READY_TO_WEAR_MIN_PRICE, Math.min(READY_TO_WEAR_MAX_PRICE, maxRaw))
    : READY_TO_WEAR_MAX_PRICE;
  const minPrice = Math.min(clampedMin, clampedMax);
  const maxPrice = Math.max(clampedMin, clampedMax);

  const validSorts = new Set<ReadyToWearSortOption>(
    READY_TO_WEAR_SORT_OPTIONS.map((o) => o.value)
  );
  const sort: ReadyToWearSortOption =
    raw.sort && validSorts.has(raw.sort) ? raw.sort : 'featured';

  return {
    brands: Array.isArray(raw.brands)
      ? Array.from(new Set(raw.brands.map((b) => String(b).trim()).filter(Boolean)))
      : [],
    minPrice,
    maxPrice,
    sizes: Array.isArray(raw.sizes)
      ? Array.from(
          new Set(raw.sizes.map((s) => String(s).trim().toUpperCase()).filter(Boolean))
        )
      : [],
    sort,
  };
}

export function getSortLabel(sort: ReadyToWearSortOption): string {
  return (
    READY_TO_WEAR_SORT_OPTIONS.find((opt) => opt.value === sort)?.label || 'Featured'
  );
}

export interface ReadyToWearFilterResult {
  products: Product[];
  hasVerifiedBestSellers: boolean;
}

export function filterAndSortReadyToWearProducts(
  products: Product[],
  rawFilters: ReadyToWearFilterState,
  search: string,
  options?: { matchColorAndFabricInSearch?: boolean }
): ReadyToWearFilterResult {
  const filters = normalizeReadyToWearFilters(rawFilters);
  const query = search.trim().toLowerCase();
  const brandSet = new Set(filters.brands.map((b) => b.trim().toLowerCase()).filter(Boolean));
  const selectedSizes = filters.sizes.map((s) => s.trim().toUpperCase()).filter(Boolean);

  let matched = products.filter((p) => {
    // 1. Search filter (never reset when filters change)
    if (query) {
      const nameMatch = p.name.toLowerCase().includes(query);
      const brandMatch = (p.brand || '').toLowerCase().includes(query);
      const extraMatch = options?.matchColorAndFabricInSearch
        ? (p.fabricName || '').toLowerCase().includes(query) ||
          p.variants.some((v) => v.colorName.toLowerCase().includes(query))
        : false;
      if (!nameMatch && !brandMatch && !extraMatch) return false;
    }

    // 2. Brand filter (OR within selected brands; unbranded dresses excluded when any brand selected)
    if (brandSet.size > 0) {
      const productBrand = (p.brand || '').trim().toLowerCase();
      if (!productBrand || !brandSet.has(productBrand)) return false;
    }

    // 3. Price filter using actual selling price
    const price = getActualSellingPrice(p);
    if (price < filters.minPrice || price > filters.maxPrice) return false;

    // 4. Size filter (OR within selected sizes; requires enabled size with stockQty > 0)
    if (selectedSizes.length > 0) {
      const hasAnySelectedSize = selectedSizes.some((sz) => hasProductSizeInStock(p, sz));
      if (!hasAnySelectedSize) return false;
    }

    return true;
  });

  const hasVerifiedBestSellers = matched.some((p) => (p.completedSalesCount ?? 0) > 0);

  if (filters.sort === 'price_asc') {
    matched = [...matched].sort((a, b) => getActualSellingPrice(a) - getActualSellingPrice(b));
  } else if (filters.sort === 'price_desc') {
    matched = [...matched].sort((a, b) => getActualSellingPrice(b) - getActualSellingPrice(a));
  } else if (filters.sort === 'best_sellers') {
    if (!hasVerifiedBestSellers) {
      matched = [];
    } else {
      matched = matched
        .filter((p) => (p.completedSalesCount ?? 0) > 0)
        .sort((a, b) => {
          const sb = b.completedSalesCount ?? 0;
          const sa = a.completedSalesCount ?? 0;
          if (sb !== sa) return sb - sa;
          return a.id - b.id;
        });
    }
  }
  // 'featured' preserves current default gallery order stably without randomizing.

  return {
    products: matched,
    hasVerifiedBestSellers,
  };
}

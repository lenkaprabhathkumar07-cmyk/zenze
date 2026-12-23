import { apiRequest } from '../lib/api';
import { filterApprovedReadyMadeProducts } from '../shared/approvedCatalogue';
import type { Category, Product, ProductQueryParams } from './types';

/**
 * Product & catalog service (Boys Ready-Made, Girls Ready-Made, Stitching Designs).
 *
 * Supabase swap point:
 * - Public reads map to published rows in `products`, `categories`, `product_variants`,
 *   `inventory`, and `product_images` protected by RLS.
 * - Admin mutations require server-verified admin authorization (never client-only checks).
 */
export const productService = {
  getCategories(): Promise<{ categories: Category[] }> {
    return apiRequest<{ categories: Category[] }>('/api/categories');
  },

  listProducts(params: ProductQueryParams = {}): Promise<{ products: Product[] }> {
    const query = new URLSearchParams();
    if (params.productType) query.set('productType', params.productType);
    if (params.parentSection) query.set('parentSection', params.parentSection);
    if (params.categorySlug) query.set('category', params.categorySlug);
    if (params.search) query.set('q', params.search);
    if (params.trendingOnly) query.set('trending', 'true');
    if (params.newArrivalsOnly) query.set('newArrivals', 'true');
    const qs = query.toString();
    return apiRequest<{ products: Product[] }>(`/api/products${qs ? `?${qs}` : ''}`).then((res) => ({
      products: filterApprovedReadyMadeProducts(res.products || []),
    }));
  },

  listBoysReadyMade(): Promise<{ products: Product[] }> {
    return this.listProducts({ productType: 'ready_to_ship', parentSection: 'Mens' });
  },

  listGirlsReadyMade(): Promise<{ products: Product[] }> {
    return this.listProducts({ productType: 'ready_to_ship', parentSection: 'Womens' });
  },

  listStitchingDesigns(): Promise<{ products: Product[] }> {
    return this.listProducts({ productType: 'custom_stitching' });
  },

  getProductBySlug(slug: string, token?: string | null): Promise<{ product: Product }> {
    return apiRequest<{ product: Product }>(`/api/products/${encodeURIComponent(slug)}`, {
      token,
    });
  },

  getProductStock(slug: string): Promise<{ variants: unknown[] }> {
    return apiRequest<{ variants: unknown[] }>(
      `/api/products/${encodeURIComponent(slug)}/stock`
    );
  },

  trackProductView(slug: string, token?: string | null): Promise<void> {
    return apiRequest<void>(`/api/products/${encodeURIComponent(slug)}/view`, {
      method: 'POST',
      token,
    });
  },

  // --- Admin Product Operations (server-verified admin auth required) ---
  adminListProducts(token: string): Promise<{ products: Product[] }> {
    return apiRequest<{ products: Product[] }>('/api/admin/products', { token });
  },

  adminCreateProduct(token: string, payload: Record<string, unknown>): Promise<{ product: Product }> {
    return apiRequest<{ product: Product }>('/api/admin/products', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  adminUpdateProduct(
    token: string,
    productId: number,
    payload: Record<string, unknown>
  ): Promise<{ product: Product }> {
    return apiRequest<{ product: Product }>(`/api/admin/products/${productId}`, {
      method: 'PUT',
      token,
      body: payload,
    });
  },

  adminDeleteProduct(
    token: string,
    productId: number
  ): Promise<{ deleted?: boolean; unpublished?: boolean; message?: string }> {
    return apiRequest<{ deleted?: boolean; unpublished?: boolean; message?: string }>(
      `/api/admin/products/${productId}`,
      { method: 'DELETE', token }
    );
  },
};

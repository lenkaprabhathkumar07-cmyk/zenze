export * from './types';
export { authService } from './authService';
export { productService } from './productService';
export { mediaService } from './mediaService';
export { orderService } from './orderService';
export { cartService } from './cartService';
export { customerService } from './customerService';
export { wishlistService } from './wishlistService';
export { reviewService } from './reviewService';
export { returnService } from './returnService';
export { addressService } from './addressService';
export { adminService } from './adminService';
export {
  getActiveDataProvider,
  getApiBaseUrl,
  getSupabaseConfigDiagnostic,
  getSupabaseConfigurationErrorMessage,
  getSupabasePublicConfig,
  isSupabaseConfigured,
  type DataProviderMode,
  type SupabaseConfigDiagnostic,
  type SupabasePublicConfig,
  type SupabasePublicKeyKind,
} from '../config/supabaseConfig';
export {
  checkSupabaseLiveConnection,
  getSupabaseClient,
  supabase,
  type SupabaseLiveConnectionStatus,
} from '../lib/supabase';

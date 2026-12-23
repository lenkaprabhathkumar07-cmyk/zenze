import { addressService } from './addressService';
import { authService } from './authService';
import { mediaService } from './mediaService';
import { orderService } from './orderService';
import { productService } from './productService';

/**
 * Grouped admin operations façade.
 *
 * SECURITY:
 * - Every admin call requires a valid server-verified admin session/JWT.
 * - Do NOT gate privileged data solely on frontend state.
 */
export const adminService = {
  // Auth
  getSetupStatus: authService.getAdminSetupStatus,
  getSession: authService.getAdminSession,
  login: authService.loginAdmin,
  claimInitialAdmin: authService.claimInitialAdmin,
  verifyMfa: authService.verifyAdminMfa,
  changePassword: authService.changeAdminPassword,
  logout: authService.logoutAdmin,

  // Products
  listProducts: productService.adminListProducts,
  createProduct: productService.adminCreateProduct,
  updateProduct: productService.adminUpdateProduct,
  deleteProduct: productService.adminDeleteProduct,

  // Orders
  listOrders: orderService.adminListOrders,
  updateOrderIpAddress: orderService.adminUpdateOrderIpAddress,

  // Hyderabad-only Delivery Areas
  listServiceablePinCodes: addressService.adminListServiceablePinCodes,
  upsertServiceablePinCode: addressService.adminUpsertServiceablePinCode,

  // IP Address Tutorial Video
  getIpTutorialVideo: mediaService.adminGetIpTutorialVideo,
  uploadIpTutorialVideo: mediaService.adminUploadIpTutorialVideo,
  updateIpTutorialVideoTitle: mediaService.adminUpdateIpTutorialVideoTitle,
  setIpTutorialVideoPublished: mediaService.adminSetIpTutorialVideoPublished,
  deleteIpTutorialVideo: mediaService.adminDeleteIpTutorialVideo,
};

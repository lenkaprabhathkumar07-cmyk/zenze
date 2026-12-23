export type PreRequestGender = 'girls' | 'boys';

export type PreRequestStatus = 'pending' | 'sourcing' | 'available' | 'not_available';

export type PreRequestType = 'catalog' | 'custom_upload';

export const PRE_REQUEST_STATUS_LABELS: Record<PreRequestStatus, string> = {
  pending: 'Pending',
  sourcing: 'Sourcing',
  available: 'Available',
  not_available: 'Not Available',
};

export interface PreRequestCategory {
  id: number;
  gender: PreRequestGender;
  name: string;
  slug: string;
  displayOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PreRequestCatalogItem {
  id: number;
  gender: PreRequestGender;
  categoryId: number | null;
  categoryName: string;
  name: string;
  imageUrl: string;
  description: string;
  isActive: boolean;
  isSample: boolean;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface PreRequestNotificationLog {
  id: number;
  requestId: number;
  channel: 'whatsapp_api' | 'sms_api' | 'manual_whatsapp' | 'manual_call' | 'in_account';
  status: 'sent' | 'not_configured' | 'failed' | 'logged_manual';
  messageBody: string;
  recipientPhone: string;
  errorDetail: string;
  createdBy: string;
  createdAt: string;
}

export interface CustomerPreRequest {
  id: number;
  requestCode: string;
  gender: PreRequestGender;
  requestType: PreRequestType;
  catalogItemId: number | null;
  dressName: string;
  message: string;
  referenceImages: string[];
  customerName: string;
  customerPhone: string;
  status: PreRequestStatus;
  sourcedPrice: number | null;
  sourcedDetails: string;
  linkedProductId: number | null;
  linkedProductSlug: string;
  linkedProductName: string;
  responseDeadlineAt: string;
  notificationStatus: 'pending' | 'sent' | 'manual_required' | 'failed';
  lastNotifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminPreRequest extends CustomerPreRequest {
  userId: number | null;
  adminNotes: string;
  notificationChannel: string;
  notificationDetail: string;
  manualWhatsAppUrl: string;
  manualCallUrl: string;
  notificationLogs: PreRequestNotificationLog[];
}

export interface PreRequestProviderStatus {
  whatsappApiConfigured: boolean;
  smsApiConfigured: boolean;
  summary: string;
}

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest, BACKEND_CONNECTED } from '../lib/api';
import { isSupabaseConfigured } from '../config/supabaseConfig';
import { getSupabaseClient } from '../lib/supabase';
import {
  getVerifiedCustomerSession,
  resolveUserProfileFromSession,
  signOutSupabase,
  updateCustomerFashionPreferenceInSupabase,
} from '../lib/supabaseAuth';
import {
  fetchCategoriesFromSupabase,
  fetchProductsFromSupabase,
  fetchPublicLandingAdvertisementsFromSupabase,
  fetchPublicSupportSettingsFromSupabase,
  fetchTailorDesignsFromSupabase,
} from '../lib/supabaseCatalog';
import {
  filterApprovedReadyMadeProducts,
  filterApprovedStitchingDesigns,
} from '../shared/approvedCatalogue';
import { DEFAULT_BRAND_IDENTITY } from '../lib/brand';
import { CART_UNLOCK_UPDATED_EVENT } from '../shared/cartUnlock';
import type {
  BrandIdentityConfig,
  Category,
  Coupon,
  CustomerPreferences,
  FashionDepartment,
  FashionExperienceConfig,
  FashionSectionConfig,
  HomepageBanner,
  HomepageOfferSection,
  LanguageCode,
  Offer,
  Product,
  PublicLandingAdvertisement,
  SupportCenterSettings,
  TailorDesignRecord,
  TaxRegistrationConfig,
  UserProfile,
  WebsiteSettings,
} from '../shared/types';

export interface CartItem {
  id?: number;
  key: string;
  product: Product;
  variantId: number;
  colorName: string;
  colorHex?: string;
  colorImage: string;
  sizeCode: string;
  quantity: number;
  fabricSelected: string;
  urgentStitching: boolean;
  premiumPackaging: boolean;
  customizationNotes: string;
  taskSessionKey?: string;
}

interface SizeGuideRow {
  code: string;
  label: string;
  chestIn: string;
  waistIn: string;
  hipIn: string;
}

export interface NavigateOptions {
  replace?: boolean;
}

export type PopInterceptor = () => boolean;

interface StoreContextValue {
  route: string;
  navigate: (to: string, options?: NavigateOptions) => void;
  goBack: (fallback?: string) => void;
  pushOverlayState: (overlayId: string) => void;
  popOverlayState: () => void;
  setPopInterceptor: (interceptor: PopInterceptor | null) => void;
  getPageState: <T>(key: string, defaultValue: T) => T;
  setPageState: <T>(key: string, value: T) => void;
  navigateBannerDestination: (banner: Pick<HomepageBanner, 'destinationType' | 'destinationValue'>) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  settings: WebsiteSettings;
  supportSettings: SupportCenterSettings;
  supportSettingsLoading: boolean;
  supportSettingsError: string | null;
  refreshSupportSettings: () => Promise<SupportCenterSettings | null>;
  brandIdentity: BrandIdentityConfig;
  categories: Category[];
  sizes: SizeGuideRow[];
  products: Product[];
  offerSections: HomepageOfferSection[];
  activeOffers: Offer[];
  promoBanners: Offer[];
  homepageBanners: HomepageBanner[];
  landingAdvertisements: PublicLandingAdvertisement[];
  landingAdvertisementsLoading: boolean;
  landingAdvertisementsError: string | null;
  refreshLandingAdvertisements: () => Promise<PublicLandingAdvertisement[]>;
  activeCoupons: Coupon[];
  fashionConfig: FashionExperienceConfig;
  fashionSections: FashionSectionConfig[];
  tailorDesigns: TailorDesignRecord[];
  preferredStyleHint: FashionDepartment | '';
  updateFashionPreference: (dept: FashionDepartment | '') => Promise<void>;
  introCompleted: boolean;
  completeIntro: () => void;
  authSessionChecked: boolean;
  recentlyViewedIds: number[];
  recentlyViewedProducts: Product[];
  recordRecentlyViewed: (productId: number) => void;
  loadingStore: boolean;
  refreshStorefront: () => Promise<void>;
  taxConfig: TaxRegistrationConfig;
  pricingAddons: { hasPremiumPackaging: boolean; hasUrgentStitching: boolean };
  paymentGateway: { mode: 'cod'; allowedMethods?: ['cod'] };
  customerUser: UserProfile | null;
  customerToken: string | null;
  setCustomerAuth: (user: UserProfile | null, token: string | null) => void;
  adminUser: UserProfile | null;
  adminToken: string | null;
  setAdminAuth: (user: UserProfile | null, token: string | null) => void;
  cart: CartItem[];
  addToCart: (item: Omit<CartItem, 'key'>) => void;
  updateCartQty: (key: string, qty: number) => void;
  removeFromCart: (key: string) => void;
  clearCart: () => void;
  cartCount: number;
  duplicateCartNotice: {
    key: string;
    productId: number;
    productName: string;
    colorName: string;
    sizeCode: string;
    quantity: number;
    maxStock: number;
  } | null;
  dismissDuplicateCartNotice: () => void;
  incrementDuplicateCartItem: () => void;
  wishlistIds: number[];
  toggleWishlist: (productId: number) => Promise<void>;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  toast: string | null;
  showToast: (msg: string) => void;
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
}

const RECENTLY_VIEWED_KEY = 'zenkart_recently_viewed';
const LANGUAGE_KEY = 'zenkart_language';
const PREFERRED_STYLE_KEY = 'zenze_preferred_style';
const INTRO_SEEN_SESSION_KEY = 'zenze_intro_seen';
const TASK_SESSION_STORAGE_KEY = 'zenze_task_session_id';

function getOrCreateTaskSessionKey(): string {
  try {
    const existing = window.localStorage.getItem(TASK_SESSION_STORAGE_KEY);
    if (existing && existing.trim().length >= 8) {
      return existing.trim();
    }
    const randomPart = Array.from(window.crypto.getRandomValues(new Uint8Array(8)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const nextKey = `zk_ts_${randomPart}`;
    window.localStorage.setItem(TASK_SESSION_STORAGE_KEY, nextKey);
    return nextKey;
  } catch {
    return `zk_ts_${Math.random().toString(36).slice(2, 12)}`;
  }
}

function makeChanceEventId(prefix: 'add' | 'qty', productId: number): string {
  try {
    if (typeof window.crypto?.randomUUID === 'function') {
      return `${prefix}_${productId}_${window.crypto.randomUUID()}`;
    }
  } catch {
    // fallback below
  }
  return `${prefix}_${productId}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function isProductDinoChanceEligible(product: Product): boolean {
  if (product.productType !== 'ready_to_ship') return false;
  if (!product.tasksEnabled) return false;
  if (product.dinoRewards && product.dinoRewards.enabled === false) return false;
  return true;
}

function isNonIntroUtilityRoute(pathname: string): boolean {
  return (
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname.startsWith('/measurements/')
  );
}

function normalizeAppRoute(rawTo: string): string {
  const input = String(rawTo || '/').trim();
  if (!input || input.startsWith('//')) return '/';
  const withoutHash = input.split('#')[0] || '/';
  const qIdx = withoutHash.indexOf('?');
  const rawPath = qIdx >= 0 ? withoutHash.slice(0, qIdx) : withoutHash;
  const search = qIdx >= 0 ? withoutHash.slice(qIdx) : '';
  const ensuredLeading = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  const cleanPath = ensuredLeading.length > 1 ? ensuredLeading.replace(/\/+$/, '') || '/' : ensuredLeading;
  return `${cleanPath}${search}`;
}

export function getParentRoute(fullRoute: string): string {
  const [rawPath, rawSearch = ''] = (fullRoute || '/').split('?');
  const path = (rawPath || '/').replace(/\/+$/, '') || '/';
  if (path.startsWith('/product/')) return '/shop';
  if (
    path === '/womens/instant' ||
    path === '/girls/instant' ||
    path === '/womens/stitch' ||
    path === '/girls/stitch' ||
    path.startsWith('/womens/category/') ||
    path.startsWith('/girls/category/')
  ) {
    return '/womens';
  }
  if (path === '/checkout') return '/cart';
  if (path === '/cart') return '/shop';
  if (path === '/orders' || path === '/wishlist') return '/account';
  if (path === '/account' && new URLSearchParams(rawSearch).get('tab')) return '/account';
  if (path === '/customer' && new URLSearchParams(rawSearch).get('tab')) return '/customer';
  if (path.startsWith('/customer/') && path !== '/customer') return '/customer';
  if (path.startsWith('/measurements/')) return '/orders';
  if (path.startsWith('/admin/') && path !== '/admin') return '/admin';
  if (path === '/login' || path === '/register') return '/';
  return '/style-select';
}

function getInitialHistoryMeta(): { zenzeIdx: number; zenzeKey: string } {
  try {
    const existing = window.history.state as { zenzeIdx?: unknown; zenzeKey?: unknown } | null;
    if (
      existing &&
      typeof existing === 'object' &&
      typeof existing.zenzeIdx === 'number' &&
      typeof existing.zenzeKey === 'string' &&
      existing.zenzeKey
    ) {
      return { zenzeIdx: existing.zenzeIdx, zenzeKey: existing.zenzeKey };
    }
    const created = {
      zenzeIdx: 0,
      zenzeKey: `zk_h_0_${Math.random().toString(36).slice(2, 8)}`,
    };
    const merged =
      existing && typeof existing === 'object' ? { ...existing, ...created } : created;
    window.history.replaceState(
      merged,
      '',
      window.location.pathname + window.location.search + window.location.hash
    );
    return created;
  } catch {
    return { zenzeIdx: 0, zenzeKey: 'zk_h_0_fallback' };
  }
}

const DEFAULT_SETTINGS: WebsiteSettings = {
  brandName: 'ZENZE',
  tagline: 'STYLE WITHOUT LIMITS.',
  announcementText: '',
  showAnnouncement: false,
  heroTitle: 'Modern Silhouettes, Tailored to Your Measure',
  heroSubtitle: 'Ready-to-Ship couture and bespoke Custom-Stitched designs.',
  supportEmail: '',
  supportPhone: '',
  atelierCity: 'Mumbai · Bengaluru · New Delhi',
  defaultAdvancePercentage: 30,
  remainingBalancePolicy: 'Remaining balance due prior to dispatch.',
};

const DEFAULT_SUPPORT_SETTINGS: SupportCenterSettings = {
  supportEnabled: false,
  supportPhone: '',
  supportEmail: '',
  supportHours: '',
  supportNote: '',
  isCallable: false,
  dialablePhone: '',
};

const DEFAULT_FASHION_CONFIG: FashionExperienceConfig = {
  welcomeHeading: 'CHOOSE YOUR STYLE',
  welcomeSubheading: 'Select your curated fashion experience.',
  boyLabel: "Men's Fashion",
  boyTitle: 'BOY',
  boySubtitle: "Explore men's collections.",
  boyCta: 'EXPLORE MEN',
  boyImage: '/src/assets/images/style_boy_mens_editorial_1796642620556.jpg',
  girlLabel: "Women's Fashion",
  girlTitle: 'GIRL',
  girlSubtitle: "Explore women's collections.",
  girlCta: 'EXPLORE WOMEN',
  girlImage: '/src/assets/images/style_girl_womens_editorial_1796642619911.jpg',
  mensHeroTitle: "Men's Editorial & Tailored Wardrobe",
  mensHeroSubtitle: 'Architectural blazers, handloom silk bandhgalas, crisp shirts, and relaxed essentials.',
  mensHeroImage: '/src/assets/images/hero_mens_editorial_1796642621215.jpg',
  womensHeroTitle: "Women's Curated Couture & Bespoke Studio",
  womensHeroSubtitle: 'Choose instant ready-to-wear silhouettes or collaborate with our master tailors.',
  womensHeroImage: '/src/assets/images/style_girl_womens_editorial_1796642619911.jpg',
  instantTitle: 'Instant Order',
  instantSubtitle: 'Discover your perfect outfit and order it instantly.',
  instantCta: 'Shop Ready-Made Dresses',
  instantImage: '/src/assets/images/womens_instant_order_1796642621650.jpg',
  stitchTitle: 'Stitch My Dress',
  stitchSubtitle: 'Your Design. Your Measurements. Our Creation.',
  stitchCta: 'Enter Bespoke Studio',
  stitchImage: '/src/assets/images/womens_stitch_atelier_1796642623268.jpg',
  stitchCoutureBannerImage: '/src/assets/images/stitch_service_couture_1796642622465.jpg',
  customStitchingBasePrice: 1450,
  customStitchingEstimatedDays: 10,
  customDressTypeRates: {
    'Anarkali Suit / Gown': 1850,
    'Bridal / Festive Lehenga': 3400,
    'Evening Couture Gown': 2400,
    'Kurti & Trouser Set': 1250,
    'Designer Saree Blouse': 950,
    'Western Midi / Wrap Dress': 1600,
    'Co-ord Set': 1400,
  },
};

const StoreContext = createContext<StoreContextValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const initialHistoryRef = useRef<{ zenzeIdx: number; zenzeKey: string } | null>(null);
  if (!initialHistoryRef.current) {
    initialHistoryRef.current = getInitialHistoryMeta();
  }
  const [route, setRoute] = useState<string>(() =>
    normalizeAppRoute(window.location.pathname + window.location.search)
  );
  const routeRef = useRef<string>(route);
  routeRef.current = route;
  const historyIdxRef = useRef<number>(initialHistoryRef.current.zenzeIdx);
  const historyKeyRef = useRef<string>(initialHistoryRef.current.zenzeKey);
  const scrollPositionsRef = useRef<Map<string, number>>(new Map());
  const pageStateCacheRef = useRef<Map<string, Record<string, unknown>>>(new Map());
  const lastBackAtRef = useRef<number>(0);
  const popInterceptorRef = useRef<PopInterceptor | null>(null);
  const overlayActiveRef = useRef<boolean>(false);
  const suppressingOverlayPopRef = useRef<boolean>(false);
  const suppressTimerRef = useRef<number | null>(null);
  const pendingBackFallbackRef = useRef<number | null>(null);
  const restoringScrollRef = useRef<boolean>(false);
  const scrollRestoreCancelRef = useRef<(() => void) | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [settings, setSettings] = useState<WebsiteSettings>(DEFAULT_SETTINGS);
  const [supportSettings, setSupportSettings] = useState<SupportCenterSettings>(DEFAULT_SUPPORT_SETTINGS);
  const [supportSettingsLoading, setSupportSettingsLoading] = useState<boolean>(false);
  const [supportSettingsError, setSupportSettingsError] = useState<string | null>(null);
  const [brandIdentity, setBrandIdentity] = useState<BrandIdentityConfig>(DEFAULT_BRAND_IDENTITY);
  const [categories, setCategories] = useState<Category[]>([]);
  const [sizes, setSizes] = useState<SizeGuideRow[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [offerSections, setOfferSections] = useState<HomepageOfferSection[]>([]);
  const [activeOffers, setActiveOffers] = useState<Offer[]>([]);
  const [promoBanners, setPromoBanners] = useState<Offer[]>([]);
  const [homepageBanners, setHomepageBanners] = useState<HomepageBanner[]>([]);
  const [landingAdvertisements, setLandingAdvertisements] = useState<PublicLandingAdvertisement[]>([]);
  const [landingAdvertisementsLoading, setLandingAdvertisementsLoading] = useState<boolean>(false);
  const [landingAdvertisementsError, setLandingAdvertisementsError] = useState<string | null>(null);
  const [activeCoupons, setActiveCoupons] = useState<Coupon[]>([]);
  const [fashionConfig, setFashionConfig] = useState<FashionExperienceConfig>(DEFAULT_FASHION_CONFIG);
  const [fashionSections, setFashionSections] = useState<FashionSectionConfig[]>([]);
  const [tailorDesigns, setTailorDesigns] = useState<TailorDesignRecord[]>([]);
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<number[]>(() => {
    try {
      const raw = window.localStorage.getItem(RECENTLY_VIEWED_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0).slice(0, 12)
        : [];
    } catch {
      return [];
    }
  });
  const [loadingStore, setLoadingStore] = useState(true);
  const [taxConfig, setTaxConfig] = useState<TaxRegistrationConfig>({
    isGstRegistered: false,
    enableTaxCalculation: false,
    gstin: '',
    defaultGstRate: 0,
    taxMode: 'inclusive',
  });
  const [pricingAddons, setPricingAddons] = useState<{
    hasPremiumPackaging: boolean;
    hasUrgentStitching: boolean;
  }>({ hasPremiumPackaging: false, hasUrgentStitching: false });
  const [paymentGateway, setPaymentGateway] = useState<{ mode: 'cod'; allowedMethods?: ['cod'] }>({
    mode: 'cod',
    allowedMethods: ['cod'],
  });

  // Security: Auth tokens stored strictly in React JS memory (never localStorage/sessionStorage)
  const [customerUser, setCustomerUser] = useState<UserProfile | null>(null);
  const [customerToken, setCustomerToken] = useState<string | null>(null);
  const customerTokenRef = useRef<string | null>(null);
  customerTokenRef.current = customerToken;
  const [adminUser, setAdminUser] = useState<UserProfile | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const cartRef = useRef<CartItem[]>([]);
  cartRef.current = cart;
  const [wishlistIds, setWishlistIds] = useState<number[]>([]);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [duplicateCartNotice, setDuplicateCartNotice] = useState<{
    key: string;
    productId: number;
    productName: string;
    colorName: string;
    sizeCode: string;
    quantity: number;
    maxStock: number;
  } | null>(null);
  const duplicateNoticeTimerRef = useRef<number | null>(null);
  const [authSessionChecked, setAuthSessionChecked] = useState<boolean>(false);
  const [introCompleted, setIntroCompleted] = useState<boolean>(() => {
    try {
      const pathOnly = window.location.pathname || '/';
      if (isNonIntroUtilityRoute(pathOnly)) return true;
      return window.sessionStorage.getItem(INTRO_SEEN_SESSION_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [preferredStyleHint, setPreferredStyleHint] = useState<FashionDepartment | ''>(() => {
    try {
      const saved = window.localStorage.getItem(PREFERRED_STYLE_KEY);
      if (saved === 'Mens' || saved === 'Womens') return saved;
    } catch {
      // ignore
    }
    return '';
  });
  const [language, setLanguageState] = useState<LanguageCode>(() => {
    try {
      const saved = window.localStorage.getItem(LANGUAGE_KEY);
      if (saved === 'te' || saved === 'hi' || saved === 'en') return saved;
    } catch {
      // ignore
    }
    return 'en';
  });

  const completeIntro = useCallback(() => {
    setIntroCompleted(true);
    try {
      window.sessionStorage.setItem(INTRO_SEEN_SESSION_KEY, '1');
    } catch {
      // ignore
    }
  }, []);

  const setLanguage = useCallback((lang: LanguageCode) => {
    setLanguageState(lang);
    try {
      window.localStorage.setItem(LANGUAGE_KEY, lang);
    } catch {
      // ignore
    }
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3400);
  }, []);

  const dismissDuplicateCartNotice = useCallback(() => {
    if (duplicateNoticeTimerRef.current !== null) {
      window.clearTimeout(duplicateNoticeTimerRef.current);
      duplicateNoticeTimerRef.current = null;
    }
    setDuplicateCartNotice(null);
  }, []);

  const openDuplicateCartNotice = useCallback(
    (payload: {
      key: string;
      productId: number;
      productName: string;
      colorName: string;
      sizeCode: string;
      quantity: number;
      maxStock: number;
    }) => {
      if (duplicateNoticeTimerRef.current !== null) {
        window.clearTimeout(duplicateNoticeTimerRef.current);
      }
      setDuplicateCartNotice(payload);
      duplicateNoticeTimerRef.current = window.setTimeout(() => {
        setDuplicateCartNotice((prev) => (prev?.key === payload.key ? null : prev));
        duplicateNoticeTimerRef.current = null;
      }, 7500);
    },
    []
  );

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const clearNavTimers = useCallback(() => {
    if (suppressTimerRef.current !== null) {
      window.clearTimeout(suppressTimerRef.current);
      suppressTimerRef.current = null;
    }
    if (pendingBackFallbackRef.current !== null) {
      window.clearTimeout(pendingBackFallbackRef.current);
      pendingBackFallbackRef.current = null;
    }
    if (scrollRestoreCancelRef.current) {
      scrollRestoreCancelRef.current();
      scrollRestoreCancelRef.current = null;
    }
  }, []);

  const navigate = useCallback(
    (to: string, options?: NavigateOptions) => {
      const normalizedTo = normalizeAppRoute(to);
      clearNavTimers();
      suppressingOverlayPopRef.current = false;
      restoringScrollRef.current = false;

      if (normalizedTo === routeRef.current) {
        if (!options?.replace) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        return;
      }

      scrollPositionsRef.current.set(historyKeyRef.current, window.scrollY || 0);
      overlayActiveRef.current = false;

      if (options?.replace) {
        window.history.replaceState(
          { zenzeIdx: historyIdxRef.current, zenzeKey: historyKeyRef.current },
          '',
          normalizedTo
        );
        routeRef.current = normalizedTo;
        setRoute(normalizedTo);
        window.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }

      const nextIdx = historyIdxRef.current + 1;
      const nextKey = `zk_h_${nextIdx}_${Math.random().toString(36).slice(2, 8)}`;
      historyIdxRef.current = nextIdx;
      historyKeyRef.current = nextKey;
      window.history.pushState({ zenzeIdx: nextIdx, zenzeKey: nextKey }, '', normalizedTo);
      routeRef.current = normalizedTo;
      setRoute(normalizedTo);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [clearNavTimers]
  );

  const pushOverlayState = useCallback((overlayId: string) => {
    try {
      if (overlayActiveRef.current) return;
      const nextIdx = historyIdxRef.current + 1;
      const nextKey = `zk_ov_${nextIdx}_${Math.random().toString(36).slice(2, 8)}`;
      historyIdxRef.current = nextIdx;
      historyKeyRef.current = nextKey;
      overlayActiveRef.current = true;
      window.history.pushState(
        { zenzeIdx: nextIdx, zenzeKey: nextKey, zenzeOverlay: overlayId },
        '',
        window.location.pathname + window.location.search + window.location.hash
      );
    } catch {
      // ignore history errors
    }
  }, []);

  const popOverlayState = useCallback(() => {
    try {
      if (!overlayActiveRef.current) return;
      overlayActiveRef.current = false;
      const state = window.history.state as { zenzeOverlay?: unknown; zenzeIdx?: unknown } | null;
      if (state && state.zenzeOverlay && typeof state.zenzeIdx === 'number' && state.zenzeIdx > 0) {
        suppressingOverlayPopRef.current = true;
        if (suppressTimerRef.current !== null) {
          window.clearTimeout(suppressTimerRef.current);
        }
        // Safety guard: never allow suppressingOverlayPopRef to get stuck true if popstate is dropped.
        suppressTimerRef.current = window.setTimeout(() => {
          suppressingOverlayPopRef.current = false;
          suppressTimerRef.current = null;
        }, 400);
        window.history.back();
      }
    } catch {
      overlayActiveRef.current = false;
      suppressingOverlayPopRef.current = false;
    }
  }, []);

  const setPopInterceptor = useCallback((interceptor: PopInterceptor | null) => {
    popInterceptorRef.current = interceptor;
  }, []);

  const goBack = useCallback(
    (fallback?: string) => {
      const now = Date.now();
      if (now - lastBackAtRef.current < 220) {
        return;
      }
      lastBackAtRef.current = now;

      if (popInterceptorRef.current && popInterceptorRef.current()) {
        return;
      }

      const safeFallback = normalizeAppRoute(fallback || getParentRoute(routeRef.current));
      const stateIdx =
        window.history.state && typeof window.history.state.zenzeIdx === 'number'
          ? window.history.state.zenzeIdx
          : historyIdxRef.current;

      if (stateIdx > 0 && window.history.length > 1) {
        const beforeRoute = routeRef.current;
        const beforeKey = historyKeyRef.current;
        if (pendingBackFallbackRef.current !== null) {
          window.clearTimeout(pendingBackFallbackRef.current);
        }
        window.history.back();
        // If browser/iframe fails to fire popstate or stays stuck on the same entry, navigate to the parent route.
        pendingBackFallbackRef.current = window.setTimeout(() => {
          pendingBackFallbackRef.current = null;
          if (routeRef.current === beforeRoute && historyKeyRef.current === beforeKey) {
            navigate(safeFallback, { replace: true });
          }
        }, 180);
        return;
      }

      navigate(safeFallback, { replace: true });
    },
    [navigate]
  );

  const getPageState = useCallback(<T,>(key: string, defaultValue: T): T => {
    const entry = pageStateCacheRef.current.get(historyKeyRef.current);
    if (entry && Object.prototype.hasOwnProperty.call(entry, key)) {
      return entry[key] as T;
    }
    return defaultValue;
  }, []);

  const setPageState = useCallback(<T,>(key: string, value: T) => {
    const hKey = historyKeyRef.current;
    const existing = pageStateCacheRef.current.get(hKey) || {};
    existing[key] = value;
    pageStateCacheRef.current.set(hKey, existing);
  }, []);

  const navigateBannerDestination = useCallback(
    (banner: Pick<HomepageBanner, 'destinationType' | 'destinationValue'>) => {
      const val = String(banner.destinationValue || '').trim();
      switch (banner.destinationType) {
        case 'category':
          navigate(val ? `/shop?category=${encodeURIComponent(val)}` : '/categories');
          return;
        case 'product':
          navigate(val ? `/product/${encodeURIComponent(val)}` : '/shop');
          return;
        case 'offer':
          navigate(val ? `/shop?offer=${encodeURIComponent(val)}` : '/shop');
          return;
        case 'section': {
          const el = val ? document.getElementById(`offer-section-${val}`) : null;
          if (el && (window.location.pathname === '/' || window.location.pathname === '/style-select')) {
            el.scrollIntoView({ behavior: 'smooth' });
            return;
          }
          navigate(val ? `/shop?offerSection=${encodeURIComponent(val)}` : '/shop');
          return;
        }
        case 'url': {
          if (val.startsWith('/') && !val.startsWith('//')) {
            navigate(val);
            return;
          }
          try {
            const parsed = new URL(val);
            if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
              window.location.assign(parsed.toString());
              return;
            }
          } catch {
            // fallback to shop on malformed URL
          }
          navigate('/shop');
          return;
        }
        default:
          navigate('/shop');
      }
    },
    [navigate]
  );

  const recordRecentlyViewed = useCallback((productId: number) => {
    if (!Number.isInteger(productId) || productId <= 0) return;
    setRecentlyViewedIds((prev) => {
      if (prev[0] === productId) return prev;
      const next = [productId, ...prev.filter((id) => id !== productId)].slice(0, 12);
      try {
        window.localStorage.setItem(RECENTLY_VIEWED_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const recentlyViewedProducts = useMemo(() => {
    if (recentlyViewedIds.length === 0 || products.length === 0) return [];
    const byId = new Map(products.map((p) => [p.id, p]));
    return recentlyViewedIds.map((id) => byId.get(id)).filter((p): p is Product => Boolean(p));
  }, [recentlyViewedIds, products]);

  useEffect(() => {
    let previousScrollRestoration: History['scrollRestoration'] | null = null;
    try {
      if ('scrollRestoration' in window.history) {
        previousScrollRestoration = window.history.scrollRestoration;
        window.history.scrollRestoration = 'manual';
      }
    } catch {
      // ignore unsupported scrollRestoration
    }

    const restoreScrollTo = (targetY: number) => {
      if (scrollRestoreCancelRef.current) {
        scrollRestoreCancelRef.current();
        scrollRestoreCancelRef.current = null;
      }

      if (targetY <= 0) {
        restoringScrollRef.current = false;
        window.requestAnimationFrame(() => {
          window.scrollTo({ top: 0, behavior: 'auto' });
        });
        return;
      }

      let cancelled = false;
      let attempts = 0;
      let rafId = 0;
      let timerId: number | null = null;
      restoringScrollRef.current = true;

      const finish = () => {
        if (cancelled) return;
        cancelled = true;
        restoringScrollRef.current = false;
        if (rafId) window.cancelAnimationFrame(rafId);
        if (timerId !== null) window.clearTimeout(timerId);
        window.removeEventListener('wheel', finish);
        window.removeEventListener('touchstart', finish);
        window.removeEventListener('pointerdown', finish);
        window.removeEventListener('keydown', finish);
        if (scrollRestoreCancelRef.current === finish) {
          scrollRestoreCancelRef.current = null;
        }
      };

      scrollRestoreCancelRef.current = finish;
      window.addEventListener('wheel', finish, { passive: true, once: true });
      window.addEventListener('touchstart', finish, { passive: true, once: true });
      window.addEventListener('pointerdown', finish, { passive: true, once: true });
      window.addEventListener('keydown', finish, { passive: true, once: true });

      const step = () => {
        if (cancelled) return;
        attempts += 1;
        window.scrollTo({ top: targetY, behavior: 'auto' });
        const maxReachable = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        if (Math.abs(window.scrollY - targetY) <= 4 || (maxReachable >= targetY && attempts >= 4) || attempts >= 16) {
          finish();
          return;
        }
        timerId = window.setTimeout(() => {
          rafId = window.requestAnimationFrame(step);
        }, 32);
      };

      rafId = window.requestAnimationFrame(() => {
        rafId = window.requestAnimationFrame(step);
      });
    };

    const onScroll = () => {
      if (restoringScrollRef.current) return;
      scrollPositionsRef.current.set(historyKeyRef.current, window.scrollY || 0);
    };

    const onPop = (event: PopStateEvent) => {
      if (pendingBackFallbackRef.current !== null) {
        window.clearTimeout(pendingBackFallbackRef.current);
        pendingBackFallbackRef.current = null;
      }
      if (suppressTimerRef.current !== null) {
        window.clearTimeout(suppressTimerRef.current);
        suppressTimerRef.current = null;
      }

      const nextRoute = normalizeAppRoute(window.location.pathname + window.location.search);
      const state =
        event.state && typeof event.state === 'object'
          ? (event.state as { zenzeIdx?: unknown; zenzeKey?: unknown; zenzeOverlay?: unknown })
          : null;
      const idx = typeof state?.zenzeIdx === 'number' ? state.zenzeIdx : 0;
      const key =
        typeof state?.zenzeKey === 'string' && state.zenzeKey
          ? state.zenzeKey
          : `zk_h_${idx}_restored`;

      // Programmatic unwind after exiting an overlay (e.g. 3D mystery game -> level select)
      if (suppressingOverlayPopRef.current) {
        suppressingOverlayPopRef.current = false;
        overlayActiveRef.current = Boolean(state?.zenzeOverlay);
        historyIdxRef.current = idx;
        historyKeyRef.current = key;
        if (nextRoute !== routeRef.current) {
          routeRef.current = nextRoute;
          setRoute(nextRoute);
        }
        return;
      }

      // User pressed Browser Back while an active overlay/game was open
      if (overlayActiveRef.current && !state?.zenzeOverlay && popInterceptorRef.current) {
        const currentRoute = routeRef.current;
        overlayActiveRef.current = false;
        historyIdxRef.current = idx;
        historyKeyRef.current = key;
        const handled = popInterceptorRef.current();
        if (handled) {
          if (normalizeAppRoute(window.location.pathname + window.location.search) !== currentRoute) {
            window.history.replaceState({ zenzeIdx: idx, zenzeKey: key }, '', currentRoute);
          }
          return;
        }
      }

      // Preserve the outgoing page's latest scroll position before swapping historyKeyRef
      if (!restoringScrollRef.current && historyKeyRef.current !== key) {
        scrollPositionsRef.current.set(historyKeyRef.current, window.scrollY || 0);
      }

      overlayActiveRef.current = Boolean(state?.zenzeOverlay);

      if (!state || typeof state.zenzeIdx !== 'number' || typeof state.zenzeKey !== 'string') {
        try {
          window.history.replaceState(
            { zenzeIdx: idx, zenzeKey: key },
            '',
            nextRoute + (window.location.hash || '')
          );
        } catch {
          // ignore
        }
      }
      historyIdxRef.current = idx;
      historyKeyRef.current = key;
      routeRef.current = nextRoute;
      setRoute(nextRoute);
      const savedY = scrollPositionsRef.current.get(key);
      restoreScrollTo(typeof savedY === 'number' ? savedY : 0);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('popstate', onPop);
    return () => {
      clearNavTimers();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('popstate', onPop);
      if (previousScrollRestoration !== null) {
        try {
          window.history.scrollRestoration = previousScrollRestoration;
        } catch {
          // ignore
        }
      }
    };
  }, [clearNavTimers]);

  const refreshSupportSettings = useCallback(async (): Promise<SupportCenterSettings | null> => {
    setSupportSettingsLoading(true);
    setSupportSettingsError(null);
    try {
      if (isSupabaseConfigured()) {
        const { settings: loaded } = await fetchPublicSupportSettingsFromSupabase();
        setSupportSettings(loaded);
        setSettings((prev) => ({
          ...prev,
          supportPhone: loaded.supportPhone,
          supportEmail: loaded.supportEmail || '',
        }));
        return loaded;
      }
      if (!BACKEND_CONNECTED) {
        return null;
      }
      const res = await apiRequest<{ supportSettings?: SupportCenterSettings }>('/api/support-settings');
      const loaded = res.supportSettings || DEFAULT_SUPPORT_SETTINGS;
      setSupportSettings(loaded);
      setSettings((prev) => ({
        ...prev,
        supportPhone: loaded.supportPhone,
        supportEmail: loaded.supportEmail || '',
      }));
      return loaded;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to load Customer Care settings.';
      setSupportSettingsError(msg);
      return null;
    } finally {
      setSupportSettingsLoading(false);
    }
  }, []);

  const refreshLandingAdvertisements = useCallback(async (): Promise<PublicLandingAdvertisement[]> => {
    setLandingAdvertisementsLoading(true);
    setLandingAdvertisementsError(null);
    try {
      if (isSupabaseConfigured()) {
        const list = await fetchPublicLandingAdvertisementsFromSupabase();
        setLandingAdvertisements(list);
        return list;
      }
      if (!BACKEND_CONNECTED) {
        return [];
      }
      const res = await apiRequest<{ advertisements?: PublicLandingAdvertisement[] }>('/api/advertisements');
      const list = Array.isArray(res.advertisements) ? res.advertisements : [];
      setLandingAdvertisements(list);
      return list;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load advertisements.';
      setLandingAdvertisementsError(msg);
      return [];
    } finally {
      setLandingAdvertisementsLoading(false);
    }
  }, []);

  const refreshStorefront = useCallback(async () => {
    if (isSupabaseConfigured()) {
      try {
        setLoadingStore(true);
        const [cats, prods, designs] = await Promise.all([
          fetchCategoriesFromSupabase({ includeInactive: false }),
          fetchProductsFromSupabase({ includeUnpublished: false }),
          fetchTailorDesignsFromSupabase({ includeInactive: false }),
          refreshSupportSettings(),
          refreshLandingAdvertisements(),
        ]);
        const approvedProducts = filterApprovedReadyMadeProducts(prods);
        const approvedDesigns = filterApprovedStitchingDesigns(designs);
        setCategories(cats);
        setProducts(approvedProducts);
        setTailorDesigns(approvedDesigns);
      } catch {
        // Keep storefront rendering cleanly if catalog migration tables are not created yet
      } finally {
        setLoadingStore(false);
      }
      return;
    }
    if (!BACKEND_CONNECTED) {
      setLoadingStore(false);
      return;
    }
    try {
      setLoadingStore(true);
      const data = await apiRequest<{
        settings: WebsiteSettings;
        supportSettings?: SupportCenterSettings;
        brandIdentity?: BrandIdentityConfig;
        categories: Category[];
        sizes: SizeGuideRow[];
        products: Product[];
        offerSections?: HomepageOfferSection[];
        activeOffers?: Offer[];
        promoBanners?: Offer[];
        homepageBanners?: HomepageBanner[];
        activeCoupons?: Coupon[];
        fashionConfig?: FashionExperienceConfig;
        fashionSections?: FashionSectionConfig[];
        tailorDesigns?: TailorDesignRecord[];
        taxConfig?: TaxRegistrationConfig;
        pricingAddons?: { hasPremiumPackaging: boolean; hasUrgentStitching: boolean };
        paymentGateway: { mode: 'cod'; allowedMethods?: ['cod'] };
      }>('/api/storefront/init', {
        token: customerToken || undefined,
      });
      const resolvedSupport = data.supportSettings || DEFAULT_SUPPORT_SETTINGS;
      setSupportSettings(resolvedSupport);
      setSupportSettingsError(null);
      setSettings({
        ...data.settings,
        supportPhone: resolvedSupport.supportPhone,
        supportEmail: resolvedSupport.supportEmail || '',
      });
      if (data.brandIdentity) {
        setBrandIdentity({ ...DEFAULT_BRAND_IDENTITY, ...data.brandIdentity });
      }
      const approvedProducts = filterApprovedReadyMadeProducts(data.products || []);
      const approvedDesigns = filterApprovedStitchingDesigns(data.tailorDesigns || []);
      setCategories(data.categories);
      setSizes(data.sizes);
      setProducts(approvedProducts);
      setCart((prev) => {
        if (prev.length === 0) return prev;
        const byId = new Map(approvedProducts.map((p) => [p.id, p]));
        return prev.map((item) => {
          const updatedProduct = byId.get(item.product.id);
          if (!updatedProduct) return item;
          const updatedVariant = updatedProduct.variants.find((v) => v.id === item.variantId);
          return {
            ...item,
            product: updatedProduct,
            colorName: updatedVariant?.colorName ?? item.colorName,
            colorHex: updatedVariant?.colorHex ?? item.colorHex,
            colorImage: updatedVariant?.images?.[0] || item.colorImage,
          };
        });
      });
      setOfferSections(data.offerSections || []);
      setActiveOffers(data.activeOffers || []);
      setPromoBanners(data.promoBanners || []);
      setHomepageBanners(data.homepageBanners || []);
      setActiveCoupons(data.activeCoupons || []);
      if (data.fashionConfig) setFashionConfig(data.fashionConfig);
      setFashionSections(data.fashionSections || []);
      setTailorDesigns(approvedDesigns);
      if (data.taxConfig) setTaxConfig(data.taxConfig);
      if (data.pricingAddons) setPricingAddons(data.pricingAddons);
      setPaymentGateway(data.paymentGateway);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingStore(false);
    }
  }, [customerToken, refreshSupportSettings, refreshLandingAdvertisements]);

  useEffect(() => {
    refreshStorefront();
  }, [refreshStorefront]);

  useEffect(() => {
    if (isSupabaseConfigured()) {
      let active = true;
      getVerifiedCustomerSession()
        .then((res) => {
          if (!active || !res) return;
          if (!customerTokenRef.current) {
            setCustomerUser(res.user);
            setCustomerToken(res.token);
            completeIntro();
            if (
              res.user.preferredFashionSection === 'Mens' ||
              res.user.preferredFashionSection === 'Womens'
            ) {
              setPreferredStyleHint(res.user.preferredFashionSection);
            }
          }
        })
        .catch(() => {})
        .finally(() => {
          if (active) setAuthSessionChecked(true);
        });

      const client = getSupabaseClient();
      const sub = client?.auth.onAuthStateChange((event, session) => {
        if (!active) return;
        if (event === 'SIGNED_OUT') {
          setCustomerUser(null);
          setCustomerToken(null);
          return;
        }
        if (event === 'TOKEN_REFRESHED' && session) {
          setCustomerToken((prev) => (prev ? session.access_token : prev));
          return;
        }
        if (event === 'SIGNED_IN' && session && !customerTokenRef.current) {
          void resolveUserProfileFromSession(session).then((resolved) => {
            if (!active || !resolved) return;
            setCustomerUser(resolved.user);
            setCustomerToken(resolved.token);
            completeIntro();
          });
        }
      });

      return () => {
        active = false;
        sub?.data.subscription.unsubscribe();
      };
    }

    if (!BACKEND_CONNECTED) {
      setAuthSessionChecked(true);
      return;
    }
    let active = true;
    apiRequest<{ authenticated: boolean; token: string | null; user: UserProfile | null }>(
      '/api/auth/session'
    )
      .then((res) => {
        if (!active) return;
        if (res.authenticated && res.user && res.token && !customerTokenRef.current) {
          setCustomerUser(res.user);
          setCustomerToken(res.token);
          completeIntro();
          if (res.user.preferredFashionSection === 'Mens' || res.user.preferredFashionSection === 'Womens') {
            setPreferredStyleHint(res.user.preferredFashionSection);
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setAuthSessionChecked(true);
      });
    return () => {
      active = false;
    };
  }, [completeIntro]);

  useEffect(() => {
    const cleanName = brandIdentity.brandName || settings.brandName || 'ZENZE';
    const cleanTagline = brandIdentity.tagline || settings.tagline || 'STYLE WITHOUT LIMITS.';
    document.title = `${cleanName} — ${cleanTagline}`;
    const faviconUrl = brandIdentity.faviconUrl || '/brand/favicon.svg';
    const iconLinks = document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]');
    iconLinks.forEach((linkEl) => {
      if (!linkEl.href.endsWith(faviconUrl)) {
        linkEl.href = faviconUrl;
      }
    });
  }, [brandIdentity.brandName, brandIdentity.tagline, brandIdentity.faviconUrl, settings.brandName, settings.tagline]);

  const setCustomerAuth = useCallback((user: UserProfile | null, token: string | null) => {
    const hadToken = Boolean(customerTokenRef.current);
    setCustomerUser(user);
    setCustomerToken(token);
    if (user?.preferredFashionSection === 'Mens' || user?.preferredFashionSection === 'Womens') {
      setPreferredStyleHint(user.preferredFashionSection);
      try {
        window.localStorage.setItem(PREFERRED_STYLE_KEY, user.preferredFashionSection);
      } catch {
        // ignore
      }
    }
    if (!token) {
      setWishlistIds([]);
      setCart([]);
      if (hadToken) {
        if (isSupabaseConfigured()) {
          void signOutSupabase();
        } else if (BACKEND_CONNECTED) {
          apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
        }
      }
    }
  }, []);

  const setAdminAuth = useCallback((user: UserProfile | null, token: string | null) => {
    setAdminUser(user);
    setAdminToken(token);
  }, []);

  useEffect(() => {
    if (!BACKEND_CONNECTED || !customerToken) return;
    const taskSessionKey = getOrCreateTaskSessionKey();
    apiRequest<{ products: Product[] }>('/api/wishlist', { token: customerToken })
      .then((res) => setWishlistIds(res.products.map((p) => p.id)))
      .catch(() => {});
    apiRequest<{ preferences?: CustomerPreferences }>('/api/account/profile', { token: customerToken })
      .then((res) => {
        if (res.preferences?.preferredLanguage) {
          setLanguage(res.preferences.preferredLanguage);
        }
      })
      .catch(() => {});
    // Claim any guest Dino Runner chances under this authenticated account & refresh cart unlock badge
    apiRequest('/api/cart-unlock/status', {
      token: customerToken,
      headers: { 'X-Zenze-Task-Session': taskSessionKey },
    })
      .then(() => {
        window.dispatchEvent(new CustomEvent(CART_UNLOCK_UPDATED_EVENT, { detail: { source: 'auth-sync' } }));
      })
      .catch(() => {});
    const pendingLocalItems = cartRef.current.filter((c) => !c.id);
    if (pendingLocalItems.length > 0) {
      apiRequest<{ items: CartItem[] }>('/api/cart/sync', {
        method: 'POST',
        token: customerToken,
        body: {
          items: pendingLocalItems.map((c) => ({
            productId: c.product.id,
            variantId: c.variantId,
            sizeCode: c.sizeCode,
            quantity: c.quantity,
            fabricSelected: c.fabricSelected,
            urgentStitching: c.urgentStitching,
            premiumPackaging: c.premiumPackaging,
            customizationNotes: c.customizationNotes,
            taskSessionKey: c.taskSessionKey,
          })),
        },
      })
        .then((res) => setCart(Array.isArray(res.items) ? res.items : []))
        .catch(() => {});
    } else {
      apiRequest<{ items: CartItem[] }>('/api/cart', { token: customerToken })
        .then((res) => setCart(Array.isArray(res.items) ? res.items : []))
        .catch(() => {});
    }
  }, [customerToken, setLanguage]);

  const toggleWishlist = useCallback(
    async (productId: number) => {
      if (!customerToken) {
        setAuthModalOpen(true);
        showToast('Please sign in to save pieces to your wishlist.');
        return;
      }
      try {
        const res = await apiRequest<{ saved: boolean }>('/api/wishlist/toggle', {
          method: 'POST',
          body: { productId },
          token: customerToken,
        });
        setWishlistIds((prev) =>
          res.saved ? (prev.includes(productId) ? prev : [...prev, productId]) : prev.filter((id) => id !== productId)
        );
        showToast(res.saved ? 'Saved to your Wishlist.' : 'Removed from Wishlist.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to update wishlist.');
      }
    },
    [customerToken, showToast]
  );

  const addToCart = useCallback(
    (item: Omit<CartItem, 'key'>) => {
      const matchedVariant = item.product.variants.find((v) => v.id === item.variantId);
      const isReady = item.product.productType === 'ready_to_ship';
      const displayColor = (matchedVariant?.colorName || item.colorName || '').trim();
      if (matchedVariant && (matchedVariant.isOutOfStock || matchedVariant.isAvailable === false)) {
        showToast(`${displayColor || item.product.name} is currently Out of Stock.`);
        return;
      }
      const matchedInv = matchedVariant?.inventory.find(
        (i) => i.sizeCode === item.sizeCode && i.isEnabled !== false
      );
      if (isReady && (!matchedInv || matchedInv.stockQty <= 0)) {
        showToast(
          displayColor
            ? `Size ${item.sizeCode} in ${displayColor} is currently not available.`
            : `Size ${item.sizeCode} is currently not available.`
        );
        return;
      }
      const maxStock = isReady && matchedInv ? matchedInv.stockQty : 99;
      const key = `${item.product.id}-${item.variantId}-${item.sizeCode}-${item.urgentStitching ? 1 : 0}-${item.premiumPackaging ? 1 : 0}-${item.taskSessionKey ? 1 : 0}`;
      const existingInCart = cartRef.current.find(
        (c) =>
          c.key === key ||
          (c.product.id === item.product.id &&
            c.variantId === item.variantId &&
            c.sizeCode === item.sizeCode &&
            Boolean(c.urgentStitching) === Boolean(item.urgentStitching) &&
            Boolean(c.premiumPackaging) === Boolean(item.premiumPackaging) &&
            (c.taskSessionKey || '') === (item.taskSessionKey || ''))
      );
      if (existingInCart) {
        openDuplicateCartNotice({
          key: existingInCart.key,
          productId: item.product.id,
          productName: item.product.name,
          colorName: displayColor,
          sizeCode: item.sizeCode,
          quantity: existingInCart.quantity,
          maxStock,
        });
        return;
      }

      dismissDuplicateCartNotice();
      const initialQty = Math.min(maxStock, Math.max(1, item.quantity));
      setCart((prev) => {
        const idx = prev.findIndex((c) => c.key === key);
        if (idx >= 0) return prev;
        return [
          ...prev,
          {
            ...item,
            colorHex: item.colorHex ?? matchedVariant?.colorHex ?? '#141413',
            quantity: initialQty,
            key,
          },
        ];
      });
      const grantGameChanceForEvent = (
        productId: number,
        reason: 'cart_add' | 'qty_increase',
        deltaQty: number,
        tokenOverride?: string | null
      ) => {
        if (!BACKEND_CONNECTED) return;
        const taskSessionKey = getOrCreateTaskSessionKey();
        const eventId = makeChanceEventId(reason === 'cart_add' ? 'add' : 'qty', productId);
        apiRequest<{ ok: boolean; granted: number; availableChances: number }>('/api/cart-unlock/grant-chance', {
          method: 'POST',
          token: (tokenOverride ?? customerToken) || undefined,
          headers: { 'X-Zenze-Task-Session': taskSessionKey },
          body: { eventId, productId, reason, deltaQty, sessionKey: taskSessionKey },
        })
          .then((res) => {
            if (res?.granted > 0) {
              window.dispatchEvent(
                new CustomEvent(CART_UNLOCK_UPDATED_EVENT, {
                  detail: { source: 'cart-chance-grant', granted: res.granted },
                })
              );
            }
          })
          .catch(() => {});
      };

      const isEligibleForChance = isProductDinoChanceEligible(item.product);
      if (customerToken) {
        apiRequest<{ duplicate?: boolean; existingQuantity?: number; items: CartItem[] }>('/api/cart/items', {
          method: 'POST',
          token: customerToken,
          body: {
            productId: item.product.id,
            variantId: item.variantId,
            sizeCode: item.sizeCode,
            quantity: initialQty,
            ifNotExists: true,
            fabricSelected: item.fabricSelected,
            urgentStitching: item.urgentStitching,
            premiumPackaging: item.premiumPackaging,
            customizationNotes: item.customizationNotes,
            taskSessionKey: item.taskSessionKey,
          },
        })
          .then((res) => {
            const nextItems = Array.isArray(res.items) ? res.items : [];
            setCart(nextItems);
            if (res.duplicate) {
              const dupRow = nextItems.find(
                (c) =>
                  c.product.id === item.product.id &&
                  c.variantId === item.variantId &&
                  c.sizeCode === item.sizeCode
              );
              openDuplicateCartNotice({
                key: dupRow?.key || key,
                productId: item.product.id,
                productName: item.product.name,
                colorName: displayColor,
                sizeCode: item.sizeCode,
                quantity: dupRow?.quantity ?? res.existingQuantity ?? 1,
                maxStock,
              });
              return;
            }
            if (isEligibleForChance) {
              grantGameChanceForEvent(item.product.id, 'cart_add', 1, customerToken);
            }
            showToast('Added to your cart successfully!');
          })
          .catch((err) => {
            apiRequest<{ items: CartItem[] }>('/api/cart', { token: customerToken })
              .then((res) => setCart(Array.isArray(res.items) ? res.items : []))
              .catch(() => {});
            showToast(err instanceof Error ? err.message : 'Unable to save item to your cart.');
          });
        return;
      }

      if (isEligibleForChance) {
        grantGameChanceForEvent(item.product.id, 'cart_add', 1, null);
      }
      showToast('Added to your cart successfully!');
    },
    [customerToken, showToast, openDuplicateCartNotice, dismissDuplicateCartNotice]
  );

  const updateCartQty = useCallback(
    (key: string, qty: number) => {
      const targetItem = cartRef.current.find((c) => c.key === key);
      if (qty <= 0) {
        setCart((prev) => prev.filter((c) => c.key !== key));
        if (customerToken && targetItem?.id) {
          apiRequest<{ items: CartItem[] }>(`/api/cart/items/${targetItem.id}`, {
            method: 'DELETE',
            token: customerToken,
          })
            .then((res) => setCart(Array.isArray(res.items) ? res.items : []))
            .catch(() => {});
        }
        return;
      }
      const previousQty = targetItem ? targetItem.quantity : 0;
      let nextClampedQty = qty;
      if (targetItem && targetItem.product.productType === 'ready_to_ship') {
        const v = targetItem.product.variants.find((vr) => vr.id === targetItem.variantId);
        const inv = v?.inventory.find(
          (i) => i.sizeCode === targetItem.sizeCode && i.isEnabled !== false
        );
        const maxStock = inv ? Math.max(0, inv.stockQty) : 0;
        if (maxStock <= 0) {
          const colorLabel = targetItem.colorName.trim();
          showToast(
            colorLabel
              ? `Size ${targetItem.sizeCode} in ${colorLabel} is currently not available.`
              : `Size ${targetItem.sizeCode} is currently not available.`
          );
          return;
        }
        if (qty > maxStock) {
          nextClampedQty = maxStock;
        }
      }
      setCart((prev) =>
        prev.map((c) => {
          if (c.key !== key) return c;
          if (c.product.productType === 'ready_to_ship') {
            const v = c.product.variants.find((vr) => vr.id === c.variantId);
            const inv = v?.inventory.find(
              (i) => i.sizeCode === c.sizeCode && i.isEnabled !== false
            );
            const maxStock = inv ? Math.max(0, inv.stockQty) : 0;
            if (maxStock > 0 && qty > maxStock) {
              const colorLabel = c.colorName.trim();
              showToast(
                colorLabel
                  ? `Only ${maxStock} left in stock for ${c.product.name} (${colorLabel}, Size ${c.sizeCode}).`
                  : `Only ${maxStock} left in stock for ${c.product.name} (Size ${c.sizeCode}).`
              );
              return { ...c, quantity: maxStock };
            }
          }
          return { ...c, quantity: qty };
        })
      );

      const deltaIncrease = targetItem ? nextClampedQty - previousQty : 0;
      const shouldGrantIncrease =
        deltaIncrease > 0 && targetItem != null && isProductDinoChanceEligible(targetItem.product);
      const fireQtyGrant = (tok: string | null) => {
        if (!shouldGrantIncrease || !targetItem) return;
        const taskSessionKey = getOrCreateTaskSessionKey();
        const eventId = makeChanceEventId('qty', targetItem.product.id);
        apiRequest<{ ok: boolean; granted: number }>('/api/cart-unlock/grant-chance', {
          method: 'POST',
          token: tok || undefined,
          headers: { 'X-Zenze-Task-Session': taskSessionKey },
          body: {
            eventId,
            productId: targetItem.product.id,
            reason: 'qty_increase',
            deltaQty: deltaIncrease,
            sessionKey: taskSessionKey,
          },
        })
          .then((res) => {
            if (res?.granted > 0) {
              window.dispatchEvent(
                new CustomEvent(CART_UNLOCK_UPDATED_EVENT, {
                  detail: { source: 'cart-chance-grant', granted: res.granted },
                })
              );
            }
          })
          .catch(() => {});
      };

      if (customerToken && targetItem?.id) {
        apiRequest<{ items: CartItem[] }>(`/api/cart/items/${targetItem.id}`, {
          method: 'PUT',
          token: customerToken,
          body: { quantity: nextClampedQty },
        })
          .then((res) => {
            setCart(Array.isArray(res.items) ? res.items : []);
            fireQtyGrant(customerToken);
          })
          .catch(() => {});
        return;
      }
      fireQtyGrant(customerToken || null);
    },
    [customerToken, showToast]
  );

  const incrementDuplicateCartItem = useCallback(() => {
    if (!duplicateCartNotice) return;
    const target = cartRef.current.find((c) => c.key === duplicateCartNotice.key);
    const currentQty = target ? target.quantity : duplicateCartNotice.quantity;
    if (currentQty >= duplicateCartNotice.maxStock) {
      showToast(
        `Only ${duplicateCartNotice.maxStock} left in stock for ${duplicateCartNotice.productName} (Size ${duplicateCartNotice.sizeCode}).`
      );
      dismissDuplicateCartNotice();
      return;
    }
    const nextQty = currentQty + 1;
    updateCartQty(duplicateCartNotice.key, nextQty);
    dismissDuplicateCartNotice();
    showToast(`Quantity updated to ${nextQty}.`);
  }, [duplicateCartNotice, updateCartQty, dismissDuplicateCartNotice, showToast]);

  const removeFromCart = useCallback(
    (key: string) => {
      const targetItem = cartRef.current.find((c) => c.key === key);
      setCart((prev) => prev.filter((c) => c.key !== key));
      if (customerToken && targetItem?.id) {
        apiRequest<{ items: CartItem[] }>(`/api/cart/items/${targetItem.id}`, {
          method: 'DELETE',
          token: customerToken,
        })
          .then((res) => setCart(Array.isArray(res.items) ? res.items : []))
          .catch(() => {});
      }
    },
    [customerToken]
  );

  const clearCart = useCallback(() => {
    setCart([]);
    if (customerToken && BACKEND_CONNECTED) {
      apiRequest('/api/cart', { method: 'DELETE', token: customerToken }).catch(() => {});
    }
  }, [customerToken]);

  const updateFashionPreference = useCallback(
    async (dept: FashionDepartment | '') => {
      setPreferredStyleHint(dept);
      try {
        if (dept) {
          window.localStorage.setItem(PREFERRED_STYLE_KEY, dept);
        } else {
          window.localStorage.removeItem(PREFERRED_STYLE_KEY);
        }
      } catch {
        // ignore storage quota errors
      }
      setCustomerUser((prev) => (prev ? { ...prev, preferredFashionSection: dept } : prev));
      if (!customerToken) return;
      if (isSupabaseConfigured() && customerUser?.authUid) {
        try {
          await updateCustomerFashionPreferenceInSupabase(customerUser.authUid, dept);
        } catch {
          // non-blocking preference sync
        }
        return;
      }
      if (!BACKEND_CONNECTED) return;
      try {
        await apiRequest('/api/account/fashion-preference', {
          method: 'PUT',
          token: customerToken,
          body: { preferredFashionSection: dept },
        });
      } catch {
        // non-blocking preference sync
      }
    },
    [customerToken, customerUser?.authUid]
  );

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <StoreContext.Provider
      value={{
        route,
        navigate,
        goBack,
        pushOverlayState,
        popOverlayState,
        setPopInterceptor,
        getPageState,
        setPageState,
        navigateBannerDestination,
        theme,
        toggleTheme,
        settings,
        supportSettings,
        supportSettingsLoading,
        supportSettingsError,
        refreshSupportSettings,
        brandIdentity,
        categories,
        sizes,
        products,
        offerSections,
        activeOffers,
        promoBanners,
        homepageBanners,
        landingAdvertisements,
        landingAdvertisementsLoading,
        landingAdvertisementsError,
        refreshLandingAdvertisements,
        activeCoupons,
        fashionConfig,
        fashionSections,
        tailorDesigns,
        preferredStyleHint,
        updateFashionPreference,
        introCompleted,
        completeIntro,
        authSessionChecked,
        recentlyViewedIds,
        recentlyViewedProducts,
        recordRecentlyViewed,
        loadingStore,
        refreshStorefront,
        taxConfig,
        pricingAddons,
        paymentGateway,
        customerUser,
        customerToken,
        setCustomerAuth,
        adminUser,
        adminToken,
        setAdminAuth,
        cart,
        addToCart,
        updateCartQty,
        removeFromCart,
        clearCart,
        cartCount,
        duplicateCartNotice,
        dismissDuplicateCartNotice,
        incrementDuplicateCartItem,
        wishlistIds,
        toggleWishlist,
        authModalOpen,
        setAuthModalOpen,
        toast,
        showToast,
        language,
        setLanguage,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest } from '../lib/api';
import { DEFAULT_BRAND_IDENTITY } from '../lib/brand';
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
  SupportCenterSettings,
  TailorDesignRecord,
  TaxRegistrationConfig,
  UserProfile,
  WebsiteSettings,
} from '../shared/types';

export interface CartItem {
  key: string;
  product: Product;
  variantId: number;
  colorName: string;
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

interface StoreContextValue {
  route: string;
  navigate: (to: string) => void;
  navigateBannerDestination: (banner: Pick<HomepageBanner, 'destinationType' | 'destinationValue'>) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  settings: WebsiteSettings;
  supportSettings: SupportCenterSettings;
  brandIdentity: BrandIdentityConfig;
  categories: Category[];
  sizes: SizeGuideRow[];
  products: Product[];
  offerSections: HomepageOfferSection[];
  activeOffers: Offer[];
  promoBanners: Offer[];
  homepageBanners: HomepageBanner[];
  activeCoupons: Coupon[];
  fashionConfig: FashionExperienceConfig;
  fashionSections: FashionSectionConfig[];
  tailorDesigns: TailorDesignRecord[];
  preferredStyleHint: FashionDepartment | '';
  updateFashionPreference: (dept: FashionDepartment | '') => Promise<void>;
  introCompleted: boolean;
  completeIntro: () => void;
  recentlyViewedIds: number[];
  recentlyViewedProducts: Product[];
  recordRecentlyViewed: (productId: number) => void;
  compareIds: number[];
  compareProducts: Product[];
  toggleCompare: (productId: number) => void;
  removeCompare: (productId: number) => void;
  clearCompare: () => void;
  loadingStore: boolean;
  refreshStorefront: () => Promise<void>;
  taxConfig: TaxRegistrationConfig;
  pricingAddons: { hasPremiumPackaging: boolean; hasUrgentStitching: boolean };
  paymentGateway: { mode: 'live' | 'demo'; keyId: string };
  customerUser: UserProfile | null;
  customerToken: string | null;
  setCustomerAuth: (user: UserProfile | null, token: string | null) => void;
  adminUser: UserProfile | null;
  adminToken: string | null;
  setAdminAuth: (user: UserProfile | null, token: string | null) => void;
  staffUser: UserProfile | null;
  staffToken: string | null;
  setStaffAuth: (user: UserProfile | null, token: string | null) => void;
  driverUser: UserProfile | null;
  driverToken: string | null;
  setDriverAuth: (user: UserProfile | null, token: string | null) => void;
  cart: CartItem[];
  addToCart: (item: Omit<CartItem, 'key'>) => void;
  updateCartQty: (key: string, qty: number) => void;
  removeFromCart: (key: string) => void;
  clearCart: () => void;
  cartCount: number;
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
const COMPARE_IDS_KEY = 'zenze_compare_ids';
const LANGUAGE_KEY = 'zenkart_language';
const PREFERRED_STYLE_KEY = 'zenze_preferred_style';
const INTRO_SEEN_SESSION_KEY = 'zenze_intro_seen';

function isNonIntroUtilityRoute(pathname: string): boolean {
  return (
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname === '/staff' ||
    pathname.startsWith('/staff/') ||
    pathname === '/driver' ||
    pathname.startsWith('/driver/') ||
    pathname.startsWith('/measurements/')
  );
}

const DEFAULT_SETTINGS: WebsiteSettings = {
  brandName: 'ZENZE',
  tagline: 'Your Vision, Our Creation.',
  announcementText: '',
  showAnnouncement: false,
  heroTitle: 'Modern Silhouettes, Tailored to Your Measure',
  heroSubtitle: 'Ready-to-Ship couture and bespoke Custom-Stitched designs.',
  supportEmail: 'concierge@zenze.fashion',
  supportPhone: '',
  atelierCity: 'Mumbai · Bengaluru · New Delhi',
  defaultAdvancePercentage: 30,
  remainingBalancePolicy: 'Remaining balance due prior to dispatch.',
};

const DEFAULT_SUPPORT_SETTINGS: SupportCenterSettings = {
  supportEnabled: false,
  supportPhone: '',
  supportHours: 'Monday – Saturday · 10:00 AM to 7:00 PM IST',
  supportNote: 'Speak directly with our ZENZE support team for order help, custom sizing, or returns.',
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
  const [route, setRoute] = useState<string>(() => window.location.pathname + window.location.search);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [settings, setSettings] = useState<WebsiteSettings>(DEFAULT_SETTINGS);
  const [supportSettings, setSupportSettings] = useState<SupportCenterSettings>(DEFAULT_SUPPORT_SETTINGS);
  const [brandIdentity, setBrandIdentity] = useState<BrandIdentityConfig>(DEFAULT_BRAND_IDENTITY);
  const [categories, setCategories] = useState<Category[]>([]);
  const [sizes, setSizes] = useState<SizeGuideRow[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [offerSections, setOfferSections] = useState<HomepageOfferSection[]>([]);
  const [activeOffers, setActiveOffers] = useState<Offer[]>([]);
  const [promoBanners, setPromoBanners] = useState<Offer[]>([]);
  const [homepageBanners, setHomepageBanners] = useState<HomepageBanner[]>([]);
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
  const [compareIds, setCompareIds] = useState<number[]>(() => {
    try {
      const raw = window.localStorage.getItem(COMPARE_IDS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0).slice(0, 3)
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
  const [paymentGateway, setPaymentGateway] = useState<{ mode: 'live' | 'demo'; keyId: string }>({
    mode: 'demo',
    keyId: '',
  });

  // Security: Auth tokens stored strictly in React JS memory (never localStorage/sessionStorage)
  const [customerUser, setCustomerUser] = useState<UserProfile | null>(null);
  const [customerToken, setCustomerToken] = useState<string | null>(null);
  const customerTokenRef = useRef<string | null>(null);
  customerTokenRef.current = customerToken;
  const [adminUser, setAdminUser] = useState<UserProfile | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [staffUser, setStaffUser] = useState<UserProfile | null>(null);
  const [staffToken, setStaffToken] = useState<string | null>(null);
  const [driverUser, setDriverUser] = useState<UserProfile | null>(null);
  const [driverToken, setDriverToken] = useState<string | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [wishlistIds, setWishlistIds] = useState<number[]>([]);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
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

  const navigate = useCallback((to: string) => {
    window.history.pushState({}, '', to);
    setRoute(to);
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
          if (el && window.location.pathname === '/') {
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

  const compareProducts = useMemo(() => {
    if (compareIds.length === 0 || products.length === 0) return [];
    const byId = new Map(products.map((p) => [p.id, p]));
    return compareIds.map((id) => byId.get(id)).filter((p): p is Product => Boolean(p));
  }, [compareIds, products]);

  const toggleCompare = useCallback(
    (productId: number) => {
      if (!Number.isInteger(productId) || productId <= 0) return;
      if (compareIds.includes(productId)) {
        const next = compareIds.filter((id) => id !== productId);
        setCompareIds(next);
        try {
          window.localStorage.setItem(COMPARE_IDS_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        showToast('Removed dress from Compare.');
        return;
      }
      if (compareIds.length >= 3) {
        showToast('You can compare up to 3 dresses at a time. Remove one to add another.');
        return;
      }
      const next = [...compareIds, productId];
      setCompareIds(next);
      try {
        window.localStorage.setItem(COMPARE_IDS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      showToast(`Added to Compare (${next.length}/3).`);
    },
    [compareIds, showToast]
  );

  const removeCompare = useCallback((productId: number) => {
    setCompareIds((prev) => {
      const next = prev.filter((id) => id !== productId);
      try {
        window.localStorage.setItem(COMPARE_IDS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const clearCompare = useCallback(() => {
    setCompareIds([]);
    try {
      window.localStorage.removeItem(COMPARE_IDS_KEY);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const onPop = () => {
      setRoute(window.location.pathname + window.location.search);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    try {
      const searchParams = new URLSearchParams(window.location.search || '');
      const rawRef = (searchParams.get('ref') || '').trim().toUpperCase();
      if (!rawRef) return;
      window.sessionStorage.setItem('zenze_pending_ref', rawRef);
      if (rawRef.startsWith('ZENZE-')) {
        let visitorKey =
          window.localStorage.getItem('zenze_task_session_id') ||
          window.sessionStorage.getItem('zenze_task_session_id') ||
          '';
        if (!visitorKey) {
          visitorKey = `zk_vis_${Math.random().toString(36).slice(2, 12)}`;
          window.localStorage.setItem('zenze_task_session_id', visitorKey);
        } else {
          window.localStorage.setItem('zenze_task_session_id', visitorKey);
        }
        apiRequest('/api/referrals/track-visit', {
          method: 'POST',
          token: customerToken || undefined,
          body: {
            referralCode: rawRef,
            visitorKey,
            qualifyEngagement: Boolean(customerToken),
          },
        }).catch(() => {});
      }
    } catch {
      // ignore referral tracking errors
    }
  }, [route, customerToken]);

  const refreshStorefront = useCallback(async () => {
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
        paymentGateway: { mode: 'live' | 'demo'; keyId: string };
      }>('/api/storefront/init', {
        token: customerToken || undefined,
      });
      setSettings(data.settings);
      if (data.supportSettings) {
        setSupportSettings(data.supportSettings);
      } else {
        setSupportSettings(DEFAULT_SUPPORT_SETTINGS);
      }
      if (data.brandIdentity) {
        setBrandIdentity({ ...DEFAULT_BRAND_IDENTITY, ...data.brandIdentity });
      }
      setCategories(data.categories);
      setSizes(data.sizes);
      setProducts(data.products);
      setCart((prev) => {
        if (prev.length === 0) return prev;
        const byId = new Map(data.products.map((p) => [p.id, p]));
        return prev.map((item) => {
          const updatedProduct = byId.get(item.product.id);
          return updatedProduct ? { ...item, product: updatedProduct } : item;
        });
      });
      setOfferSections(data.offerSections || []);
      setActiveOffers(data.activeOffers || []);
      setPromoBanners(data.promoBanners || []);
      setHomepageBanners(data.homepageBanners || []);
      setActiveCoupons(data.activeCoupons || []);
      if (data.fashionConfig) setFashionConfig(data.fashionConfig);
      setFashionSections(data.fashionSections || []);
      setTailorDesigns(data.tailorDesigns || []);
      if (data.taxConfig) setTaxConfig(data.taxConfig);
      if (data.pricingAddons) setPricingAddons(data.pricingAddons);
      setPaymentGateway(data.paymentGateway);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingStore(false);
    }
  }, [customerToken]);

  useEffect(() => {
    refreshStorefront();
  }, [refreshStorefront]);

  useEffect(() => {
    let active = true;
    apiRequest<{ authenticated: boolean; token: string | null; user: UserProfile | null }>(
      '/api/auth/session'
    )
      .then((res) => {
        if (!active) return;
        if (res.authenticated && res.user && res.token && !customerTokenRef.current) {
          setCustomerUser(res.user);
          setCustomerToken(res.token);
          if (res.user.preferredFashionSection === 'Mens' || res.user.preferredFashionSection === 'Womens') {
            setPreferredStyleHint(res.user.preferredFashionSection);
          }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const cleanName = brandIdentity.brandName || settings.brandName || 'ZENZE';
    const cleanTagline = brandIdentity.tagline || settings.tagline || 'Your Vision, Our Creation.';
    document.title = `${cleanName} — ${cleanTagline.replace(/\.$/, '')}`;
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
      if (hadToken) {
        apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
      }
    }
  }, []);

  const setAdminAuth = useCallback((user: UserProfile | null, token: string | null) => {
    setAdminUser(user);
    setAdminToken(token);
  }, []);

  const setStaffAuth = useCallback((user: UserProfile | null, token: string | null) => {
    setStaffUser(user);
    setStaffToken(token);
  }, []);

  const setDriverAuth = useCallback((user: UserProfile | null, token: string | null) => {
    setDriverUser(user);
    setDriverToken(token);
  }, []);

  useEffect(() => {
    if (!customerToken) return;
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
      const key = `${item.product.id}-${item.variantId}-${item.sizeCode}-${item.urgentStitching ? 1 : 0}-${item.premiumPackaging ? 1 : 0}-${item.taskSessionKey ? 1 : 0}`;
      setCart((prev) => {
        const idx = prev.findIndex((c) => c.key === key);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = { ...updated[idx], quantity: updated[idx].quantity + item.quantity };
          return updated;
        }
        return [...prev, { ...item, key }];
      });
      showToast(`Added ${item.product.name} (${item.colorName}) to your Cart.`);
    },
    [showToast]
  );

  const updateCartQty = useCallback((key: string, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((c) => c.key !== key));
      return;
    }
    setCart((prev) => prev.map((c) => (c.key === key ? { ...c, quantity: qty } : c)));
  }, []);

  const removeFromCart = useCallback((key: string) => {
    setCart((prev) => prev.filter((c) => c.key !== key));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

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
    [customerToken]
  );

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <StoreContext.Provider
      value={{
        route,
        navigate,
        navigateBannerDestination,
        theme,
        toggleTheme,
        settings,
        supportSettings,
        brandIdentity,
        categories,
        sizes,
        products,
        offerSections,
        activeOffers,
        promoBanners,
        homepageBanners,
        activeCoupons,
        fashionConfig,
        fashionSections,
        tailorDesigns,
        preferredStyleHint,
        updateFashionPreference,
        introCompleted,
        completeIntro,
        recentlyViewedIds,
        recentlyViewedProducts,
        recordRecentlyViewed,
        compareIds,
        compareProducts,
        toggleCompare,
        removeCompare,
        clearCompare,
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
        staffUser,
        staffToken,
        setStaffAuth,
        driverUser,
        driverToken,
        setDriverAuth,
        cart,
        addToCart,
        updateCartQty,
        removeFromCart,
        clearCart,
        cartCount,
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

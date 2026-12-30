import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Boxes,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  Gamepad2,
  Headphones,
  Images,
  KeyRound,
  Layers,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Package,
  Plus,
  Scissors,
  ShieldAlert,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  Star,
  Sun,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { BrandLogo } from '../../components/BrandLogo';
import { SmartImage } from '../../components/SmartImage';
import { useStore } from '../../context/StoreContext';
import {
  getSupabaseConfigDiagnostic,
  getSupabaseConfigurationErrorMessage,
} from '../../config/supabaseConfig';
import { apiRequest, BACKEND_CONNECTED, type ApiRequestError } from '../../lib/api';
import { getSupabaseClient } from '../../lib/supabase';
import {
  fetchAdminOverviewCountsFromSupabase,
  getVerifiedAdminSession,
  sendPasswordResetWithSupabase,
  signInAdminWithSupabase,
  signOutSupabase,
  updatePasswordWithSupabase,
} from '../../lib/supabaseAuth';
import {
  createCategoryInSupabase,
  deleteCategoryFromSupabase,
  deleteProductFromSupabase,
  fetchCategoriesFromSupabase,
  fetchProductsFromSupabase,
  fetchTailorDesignsFromSupabase,
  updateCategoryInSupabase,
} from '../../lib/supabaseCatalog';
import { toggleProductPublishedInSupabase } from '../../lib/supabaseAdmin';
import { authService } from '../../services/authService';
import { formatINR } from '../../lib/format';
import { isGirlsParentSection, isMensParentSection, resolveDepartmentGender } from '../../shared/gender';
import {
  filterApprovedReadyMadeProducts,
  filterApprovedStitchingDesigns,
} from '../../shared/approvedCatalogue';
import type { Category, Product, TailorDesignRecord, UserProfile } from '../../shared/types';
import { AdminCustomerAnalyticsOverview } from '../../components/admin/AdminCustomerAnalyticsOverview';
import { AdminPreRequestManager } from '../../components/admin/AdminPreRequestManager';
import { AdminStitchingDesignsManager } from '../../components/admin/AdminStitchingDesignsManager';
import { AdminAdvertisements } from './AdminAdvertisements';
import { AdminCustomers } from './AdminCustomers';
import { AdminGpsTutorialVideo } from './AdminGpsTutorialVideo';
import { AdminInventoryPanel } from './AdminInventoryPanel';
import { AdminIpTutorialVideo } from './AdminIpTutorialVideo';
import { AdminLoginSecurityAlerts } from './AdminLoginSecurityAlerts';
import { AdminProductEditor } from './AdminProductEditor';
import { AdminReviewsModeration } from './AdminReviewsModeration';
import { AdminSimpleOrders } from './AdminSimpleOrders';
import { AdminStitchRequests } from './AdminStitchRequests';
import { AdminSupportManagement } from './AdminSupportManagement';
import { AdminSupportSettings } from './AdminSupportSettings';
import { AdminSystemHealth } from './AdminSystemHealth';
import { AdminGamesManagement } from './AdminGamesManagement';

type AdminNavId =
  | 'products'
  | 'ready_made'
  | 'add_product'
  | 'add_ready_made'
  | 'add_boys_ready_made'
  | 'add_girls_ready_made'
  | 'stitching_designs'
  | 'pre_requests'
  | 'inventory'
  | 'stitch_requests'
  | 'games_management'
  | 'orders'
  | 'customers'
  | 'support_tickets'
  | 'reviews'
  | 'gps_tutorial_video'
  | 'ip_tutorial_video'
  | 'advertisements'
  | 'support_settings'
  | 'security_alerts'
  | 'system_health';

const NAV_ITEMS: Array<{
  id: AdminNavId;
  label: string;
  section: 'Catalog & Orders' | 'Website Content & Settings' | 'Team & Operations';
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'products', label: 'Ready-Made Dresses', section: 'Catalog & Orders', icon: ShoppingBag },
  { id: 'add_boys_ready_made', label: 'Boys Ready-Made', section: 'Catalog & Orders', icon: Plus },
  { id: 'add_girls_ready_made', label: 'Girls Ready-Made', section: 'Catalog & Orders', icon: Plus },
  { id: 'stitching_designs', label: 'Stitching Designs', section: 'Catalog & Orders', icon: Scissors },
  { id: 'pre_requests', label: 'Get My Dress', section: 'Catalog & Orders', icon: Shirt },
  { id: 'inventory', label: 'Stock & Inventory', section: 'Catalog & Orders', icon: Boxes },
  { id: 'stitch_requests', label: 'Stitching Order Requests', section: 'Catalog & Orders', icon: Scissors },
  { id: 'orders', label: 'Orders', section: 'Catalog & Orders', icon: Package },
  { id: 'customers', label: 'Customers & Uploads', section: 'Catalog & Orders', icon: Users },
  { id: 'support_tickets', label: 'Support Tickets', section: 'Catalog & Orders', icon: MessageSquare },
  { id: 'reviews', label: 'Dress Feedback / Reviews', section: 'Catalog & Orders', icon: Star },
  { id: 'advertisements', label: 'Advertisement Management', section: 'Website Content & Settings', icon: Images },
  { id: 'gps_tutorial_video', label: 'GPS Location Tutorial Video', section: 'Website Content & Settings', icon: Video },
  { id: 'support_settings', label: 'Customer Care Settings', section: 'Website Content & Settings', icon: Headphones },
  { id: 'games_management', label: 'Game Management', section: 'Team & Operations', icon: Gamepad2 },
  { id: 'security_alerts', label: 'Login Security Alerts', section: 'Team & Operations', icon: ShieldAlert },
  { id: 'system_health', label: 'System Health', section: 'Team & Operations', icon: Activity },
];

interface AdminOverviewData {
  kpis: {
    totalProducts: number;
    totalOrders: number;
    pendingOrders: number;
    taskCompletedOrders?: number;
    returnRequests: number;
  };
}

const VALID_ADMIN_NAV_IDS: AdminNavId[] = [
  'products',
  'ready_made',
  'add_product',
  'add_ready_made',
  'add_boys_ready_made',
  'add_girls_ready_made',
  'stitching_designs',
  'pre_requests',
  'inventory',
  'stitch_requests',
  'games_management',
  'orders',
  'customers',
  'support_tickets',
  'reviews',
  'advertisements',
  'gps_tutorial_video',
  'ip_tutorial_video',
  'support_settings',
  'security_alerts',
  'system_health',
];

export function AdminPanel() {
  const {
    adminUser,
    adminToken,
    setAdminAuth,
    theme,
    toggleTheme,
    route,
    navigate,
    goBack,
    getPageState,
    setPageState,
    refreshStorefront,
  } = useStore();
  const pathPart = (route || '/admin').split('?')[0].replace(/\/+$/, '');
  const subSlug = pathPart.startsWith('/admin/') ? pathPart.slice('/admin/'.length) : '';
  const isRemovedSubSlug =
    subSlug === 'pickup_video' || subSlug === 'delivery_areas' || subSlug === 'staff_tailors';
  const rawNav: AdminNavId = VALID_ADMIN_NAV_IDS.includes(subSlug as AdminNavId)
    ? (subSlug as AdminNavId)
    : 'products';
  const activeNav: AdminNavId =
    rawNav === 'ready_made'
      ? 'products'
      : rawNav === 'add_ready_made' || rawNav === 'add_product'
        ? 'add_girls_ready_made'
        : rawNav;

  const isLegacyTasksGamesSlug = subSlug === 'tasks_games';
  useEffect(() => {
    if (isRemovedSubSlug) {
      navigate('/admin', { replace: true });
    } else if (isLegacyTasksGamesSlug) {
      navigate('/admin/games_management', { replace: true });
    }
  }, [isRemovedSubSlug, isLegacyTasksGamesSlug, navigate]);
  const isEditorNav = activeNav === 'add_boys_ready_made' || activeNav === 'add_girls_ready_made';
  const editorDepartment: 'boys' | 'girls' =
    activeNav === 'add_boys_ready_made' ? 'boys' : 'girls';
  const [autoOpenStitchUpload, setAutoOpenStitchUpload] = useState(false);
  const selectAdminNav = useCallback(
    (nextNav: AdminNavId, options?: { replace?: boolean }) => {
      navigate(nextNav === 'products' ? '/admin' : `/admin/${nextNav}`, options);
    },
    [navigate]
  );
  const [productFilter, setProductFilter] = useState<'all' | 'girls' | 'mens'>(() => {
    const saved = getPageState<string>('admin_product_filter', 'all');
    return saved === 'girls' || saved === 'mens' ? saved : 'all';
  });
  const [productCategoryFilter, setProductCategoryFilter] = useState<string>(() =>
    getPageState('admin_product_cat', 'all')
  );
  const [productSearch, setProductSearch] = useState(() => getPageState('admin_product_search', ''));
  const adminRouteRef = useRef(route);
  const [approvedStitchingCount, setApprovedStitchingCount] = useState<number>(0);
  const [newSecurityAlertCount, setNewSecurityAlertCount] = useState<number>(0);
  const [setupState, setSetupState] = useState<{
    requiresSetup: boolean;
    hasEnvAdmin: boolean;
    authorizedAdminEmail?: string;
  } | null>(null);
  const supabaseDiagnostic = getSupabaseConfigDiagnostic();
  const supabaseReady = supabaseDiagnostic.isConfigured;
  const supabaseConfigError = getSupabaseConfigurationErrorMessage(supabaseDiagnostic);
  const [sessionChecking, setSessionChecking] = useState(supabaseReady && !adminToken);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [ownerName, setOwnerName] = useState('ZENZE Owner');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotMessage, setForgotMessage] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('reset_token') || '';
    } catch {
      return '';
    }
  });
  const [resetNewPw, setResetNewPw] = useState('');
  const [resetConfirmPw, setResetConfirmPw] = useState('');
  const [resetSuccess, setResetSuccess] = useState<string | null>(null);
  const [mfaChallengeToken, setMfaChallengeToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaEmail, setMfaEmail] = useState('');
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwNotice, setPwNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [adminProducts, setAdminProducts] = useState<Product[]>([]);
  const [adminCategories, setAdminCategories] = useState<Category[]>([]);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [viewingProduct, setViewingProduct] = useState<Product | null>(null);
  const [deleteTargetProduct, setDeleteTargetProduct] = useState<Product | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [catalogNotice, setCatalogNotice] = useState<string | null>(null);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategorySection, setNewCategorySection] = useState<Category['parentSection']>('Womens');
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [editingCatName, setEditingCatName] = useState('');
  const [categoryBusy, setCategoryBusy] = useState(false);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const adminScrollMapRef = useRef<Map<string, number>>(new Map());
  const restoringAdminScrollRef = useRef(false);

  useEffect(() => {
    if (adminRouteRef.current !== route) {
      adminRouteRef.current = route;
      setProductFilter(getPageState('admin_product_filter', 'all'));
      setProductCategoryFilter(getPageState('admin_product_cat', 'all'));
      setProductSearch(getPageState('admin_product_search', ''));
      const savedTop = adminScrollMapRef.current.get(route) ?? 0;
      restoringAdminScrollRef.current = true;
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          mainScrollRef.current?.scrollTo({ top: savedTop, behavior: 'auto' });
          window.setTimeout(() => {
            restoringAdminScrollRef.current = false;
          }, 80);
        });
      });
      return;
    }
    setPageState('admin_product_filter', productFilter);
    setPageState('admin_product_cat', productCategoryFilter);
    setPageState('admin_product_search', productSearch);
  }, [route, productFilter, productCategoryFilter, productSearch, getPageState, setPageState]);

  useEffect(() => {
    if (!isEditorNav && editingProduct) {
      setEditingProduct(null);
    }
  }, [isEditorNav, editingProduct]);

  useEffect(() => {
    if (supabaseReady) {
      let active = true;
      setSetupState({ requiresSetup: false, hasEnvAdmin: true });
      const hash = typeof window !== 'undefined' ? window.location.hash : '';
      if (hash.includes('type=recovery')) {
        setResetToken('supabase-recovery');
      }
      const client = getSupabaseClient();
      const sub = client?.auth.onAuthStateChange((event) => {
        if (!active) return;
        if (event === 'PASSWORD_RECOVERY') {
          setResetToken('supabase-recovery');
        } else if (event === 'SIGNED_OUT') {
          setAdminAuth(null, null);
        }
      });

      if (!adminToken) {
        getVerifiedAdminSession()
          .then((res) => {
            if (!active) return;
            if (res) {
              setAdminAuth(res.user, res.token);
            }
          })
          .catch(() => {})
          .finally(() => {
            if (active) setSessionChecking(false);
          });
      } else {
        setSessionChecking(false);
      }

      return () => {
        active = false;
        sub?.data.subscription.unsubscribe();
      };
    }

    if (!BACKEND_CONNECTED) {
      setSetupState({ requiresSetup: false, hasEnvAdmin: false });
      setSessionChecking(false);
      return;
    }
    let active = true;
    Promise.all([
      apiRequest<{ requiresSetup: boolean; hasEnvAdmin: boolean; authorizedAdminEmail?: string }>(
        '/api/auth/admin/status'
      ).catch(() => ({
        requiresSetup: false,
        hasEnvAdmin: false,
        authorizedAdminEmail: undefined,
      })),
      !adminToken
        ? apiRequest<{ authenticated: boolean; token: string | null; user: UserProfile | null }>(
            '/api/auth/admin/session'
          ).catch(() => ({ authenticated: false, token: null, user: null }))
        : Promise.resolve(null),
    ]).then(([statusRes, sessionRes]) => {
      if (!active) return;
      setSetupState(statusRes);
      if (statusRes.requiresSetup && statusRes.authorizedAdminEmail) {
        setEmail(statusRes.authorizedAdminEmail);
      }
      if (sessionRes && sessionRes.authenticated && sessionRes.token && sessionRes.user) {
        setAdminAuth(sessionRes.user, sessionRes.token);
      }
      setSessionChecking(false);
    });
    return () => {
      active = false;
    };
  }, [adminToken, setAdminAuth, supabaseReady]);

  // Redirect unauthenticated visits to any /admin/* sub-route cleanly back to /admin login
  useEffect(() => {
    if (!sessionChecking && (!adminUser || !adminToken) && subSlug) {
      navigate('/admin', { replace: true });
    }
  }, [sessionChecking, adminUser, adminToken, subSlug, navigate]);

  const loadAdminData = useCallback(async () => {
    if (!adminToken) return;
    if (supabaseReady) {
      const [kpis, prods, cats, designs] = await Promise.all([
        fetchAdminOverviewCountsFromSupabase(),
        fetchProductsFromSupabase({ includeUnpublished: true }),
        fetchCategoriesFromSupabase({ includeInactive: true }),
        fetchTailorDesignsFromSupabase({ includeInactive: true }),
      ]);
      const approvedProds = filterApprovedReadyMadeProducts(prods);
      const approvedDesigns = filterApprovedStitchingDesigns(designs);
      setAdminProducts(approvedProds);
      setAdminCategories(cats);
      setApprovedStitchingCount(approvedDesigns.length);
      setOverview({
        kpis: {
          ...kpis,
          totalProducts: approvedProds.length,
        },
      });
      return;
    }
    const [ov, pr, ca, td, secAlerts] = await Promise.all([
      apiRequest<AdminOverviewData>('/api/admin/overview', { token: adminToken }),
      apiRequest<{ products: Product[] }>('/api/admin/products', { token: adminToken }),
      apiRequest<{ categories: Array<Record<string, unknown>> }>('/api/admin/categories', { token: adminToken }),
      apiRequest<{ designs: TailorDesignRecord[] }>('/api/admin/tailor-designs', { token: adminToken }).catch(() => ({
        designs: [] as TailorDesignRecord[],
      })),
      apiRequest<{ counts?: { newCount?: number } }>('/api/admin/security-alerts?limit=1', {
        token: adminToken,
      }).catch(() => ({ counts: { newCount: 0 } })),
    ]);
    setOverview(ov);
    setAdminProducts(filterApprovedReadyMadeProducts(pr.products || []));
    setApprovedStitchingCount(filterApprovedStitchingDesigns(td.designs || []).length);
    setNewSecurityAlertCount(Number(secAlerts.counts?.newCount || 0));
    setAdminCategories(
      ca.categories.map((c) => ({
        id: Number(c.id),
        name: String(c.name),
        slug: String(c.slug),
        description: String(c.description),
        parentSection: c.parent_section as Category['parentSection'],
        imageUrl: String(c.image_url || ''),
        displayOrder: Number(c.display_order),
        isActive: Boolean(c.is_active),
      }))
    );
  }, [adminToken, supabaseReady]);

  useEffect(() => {
    if (adminToken) {
      loadAdminData().catch((err: ApiRequestError) => {
        if (err?.status === 401 || err?.status === 403) {
          setAdminAuth(null, null);
          setAuthError('Your administrator session has expired. Please sign in again.');
        }
      });
    }
  }, [adminToken, loadAdminData, setAdminAuth]);

  const handleAdminAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (supabaseReady) {
      setAuthLoading(true);
      try {
        const res = await signInAdminWithSupabase(email, password);
        setAdminAuth(res.user, res.token);
        setPassword('');
        setShowPassword(false);
        setMfaChallengeToken(null);
        setMfaCode('');
        if (pathPart !== '/admin') {
          navigate('/admin', { replace: true });
        }
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Invalid admin email or password.');
      } finally {
        setAuthLoading(false);
      }
      return;
    }
    if (!BACKEND_CONNECTED) {
      setAuthError(supabaseConfigError);
      return;
    }
    setAuthLoading(true);
    try {
      const endpoint = setupState?.requiresSetup ? '/api/auth/admin/claim' : '/api/auth/admin/login';
      const body = setupState?.requiresSetup ? { email, password, name: ownerName } : { email, password };
      const res = await apiRequest<{
        token?: string;
        user?: UserProfile;
        mfaRequired?: boolean;
        mfaChallengeToken?: string;
        email?: string;
      }>(endpoint, {
        method: 'POST',
        body,
      });
      if (res.mfaRequired && res.mfaChallengeToken) {
        setMfaChallengeToken(res.mfaChallengeToken);
        setMfaEmail(res.email || email);
        setMfaCode('');
        setPassword('');
        return;
      }
      if (res.token && res.user) {
        setAdminAuth(res.user, res.token);
        setPassword('');
        setShowPassword(false);
        setMfaChallengeToken(null);
        setMfaCode('');
        setSetupState({ requiresSetup: false, hasEnvAdmin: Boolean(setupState?.hasEnvAdmin) });
        if (pathPart !== '/admin') {
          navigate('/admin', { replace: true });
        }
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid email or password.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAdminMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaChallengeToken) return;
    setAuthError(null);
    if (!BACKEND_CONNECTED) {
      setAuthError(
        'Admin authentication is temporarily unavailable because the backend is disconnected.'
      );
      return;
    }
    setAuthLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/admin/mfa/verify', {
        method: 'POST',
        body: { mfaChallengeToken, code: mfaCode.trim() },
      });
      setAdminAuth(res.user, res.token);
      setMfaChallengeToken(null);
      setMfaCode('');
      setMfaEmail('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAdminLogout = async () => {
    try {
      if (supabaseReady) {
        await signOutSupabase();
      } else {
        await apiRequest('/api/auth/admin/logout', { method: 'POST', token: adminToken });
      }
    } catch {
      // clear local state even if request fails
    }
    setOverview(null);
    setAdminProducts([]);
    setAdminAuth(null, null);
    setPassword('');
    setShowPassword(false);
    setMfaChallengeToken(null);
    setMfaCode('');
    setAuthError(null);
    navigate('/admin', { replace: true });
  };

  const handleAdminPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwNotice(null);
    const strongPw =
      newPw.length >= 12 &&
      /[a-z]/.test(newPw) &&
      /[A-Z]/.test(newPw) &&
      /[0-9]/.test(newPw) &&
      /[^A-Za-z0-9]/.test(newPw);
    if (!strongPw) {
      setPwNotice({
        type: 'err',
        text: 'Use at least 12 characters with uppercase, lowercase, number, and symbol.',
      });
      return;
    }
    if (newPw !== confirmPw) {
      setPwNotice({ type: 'err', text: 'New password and confirmation do not match.' });
      return;
    }
    setPwBusy(true);
    try {
      if (supabaseReady) {
        await updatePasswordWithSupabase(newPw);
        setCurrentPw('');
        setNewPw('');
        setConfirmPw('');
        setPwNotice({ type: 'ok', text: 'Administrator password updated cleanly.' });
        return;
      }
      const res = await apiRequest<{ updated: boolean; token: string; user: UserProfile }>(
        '/api/auth/admin/change-password',
        {
          method: 'POST',
          token: adminToken,
          body: { currentPassword: currentPw, newPassword: newPw },
        }
      );
      setAdminAuth(res.user, res.token);
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
      setPwNotice({ type: 'ok', text: 'Administrator password updated cleanly.' });
    } catch (err) {
      setPwNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to update password.' });
    } finally {
      setPwBusy(false);
    }
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setForgotMessage(null);
    if (supabaseReady) {
      setAuthLoading(true);
      try {
        await sendPasswordResetWithSupabase(email.trim(), '/admin');
        setForgotMessage(
          'If an authorized admin account exists for that email, a password reset link has been sent.'
        );
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to process password reset request.');
      } finally {
        setAuthLoading(false);
      }
      return;
    }
    if (!BACKEND_CONNECTED) {
      setAuthError(supabaseConfigError);
      return;
    }
    setAuthLoading(true);
    try {
      const res = await authService.forgotAdminPassword(email.trim());
      setForgotMessage(res.message);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to process password reset request.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setResetSuccess(null);
    const strongPw =
      resetNewPw.length >= 12 &&
      /[a-z]/.test(resetNewPw) &&
      /[A-Z]/.test(resetNewPw) &&
      /[0-9]/.test(resetNewPw) &&
      /[^A-Za-z0-9]/.test(resetNewPw);
    if (!strongPw) {
      setAuthError('Use at least 12 characters with uppercase, lowercase, number, and symbol.');
      return;
    }
    if (resetNewPw !== resetConfirmPw) {
      setAuthError('New password and confirmation do not match.');
      return;
    }
    if (supabaseReady) {
      setAuthLoading(true);
      try {
        await updatePasswordWithSupabase(resetNewPw);
        setResetSuccess('Your administrator password has been updated. Please sign in.');
        setResetToken('');
        setResetNewPw('');
        setResetConfirmPw('');
        setForgotMode(false);
        try {
          window.history.replaceState({}, '', window.location.pathname);
        } catch {
          // ignore history error
        }
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Reset link is invalid or expired.');
      } finally {
        setAuthLoading(false);
      }
      return;
    }
    if (!BACKEND_CONNECTED) {
      setAuthError(supabaseConfigError);
      return;
    }
    setAuthLoading(true);
    try {
      const res = await authService.resetAdminPassword({ token: resetToken, newPassword: resetNewPw });
      setResetSuccess(res.message);
      setResetToken('');
      setResetNewPw('');
      setResetConfirmPw('');
      setForgotMode(false);
      setSetupState((prev) => (prev ? { ...prev, requiresSetup: false } : prev));
      try {
        const cleanUrl = window.location.pathname;
        window.history.replaceState({}, '', cleanUrl);
      } catch {
        // ignore history error
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Reset link is invalid or expired.');
    } finally {
      setAuthLoading(false);
    }
  };

  if (sessionChecking && (!adminUser || !adminToken)) {
    return (
      <div className="min-h-dvh py-6 flex items-center justify-center bg-[#FAF9F7] dark:bg-[#0E0E10] px-4">
        <div className="text-xs text-[#6B6862] dark:text-[#A39F97]">
          Verifying administrator session...
        </div>
      </div>
    );
  }

  if (!adminUser || !adminToken) {
    return (
      <div className="min-h-dvh py-6 flex items-center justify-center bg-[#FAF9F7] dark:bg-[#0E0E10] px-4">
        <div className="w-full max-w-md p-5 sm:p-8 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-6">
          <div className="space-y-3">
            <BrandLogo variant="simplified" imgClassName="h-8" showTagline taglineClassName="mt-1 text-[8.5px] font-semibold tracking-[0.2em]" />
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E]">
                <ShieldCheck className="w-4 h-4" />
                <span>ZENZE Private Administration</span>
              </div>
              <h1 className="font-display text-3xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                {resetToken
                  ? 'Set New Admin Password'
                  : forgotMode
                    ? 'Reset Admin Password'
                    : setupState?.requiresSetup
                      ? 'Claim Owner Admin Access'
                      : 'Admin Login'}
              </h1>
              <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                {resetToken
                  ? 'Choose a new strong password for your administrator account.'
                  : forgotMode
                    ? 'Enter your authorized administrator email to receive a single-use reset link.'
                    : setupState?.requiresSetup
                      ? 'Set a strong password for the authorized ZENZE owner email to initialize the Admin Console.'
                      : 'Authorized ZENZE administrators only.'}
              </p>
            </div>
          </div>

          {!supabaseReady && (
            <div
              role="status"
              className="p-3 rounded-lg bg-[#FEF3C7] dark:bg-[#3B2F13] border border-[#FCD34D] dark:border-[#92400E] text-[#92400E] dark:text-[#FDE68A] text-xs leading-relaxed space-y-1"
            >
              <p>{supabaseConfigError}</p>
              <p className="text-[11px] opacity-90">
                Config check — URL:{' '}
                {supabaseDiagnostic.urlValid
                  ? `present (${supabaseDiagnostic.urlSource})`
                  : supabaseDiagnostic.hasUrl
                    ? 'invalid format'
                    : 'missing'}{' '}
                · Public key:{' '}
                {supabaseDiagnostic.keyRejectedAsSecret
                  ? 'blocked (secret key detected)'
                  : supabaseDiagnostic.publicKeyValid
                    ? `present (${supabaseDiagnostic.publicKeySource})`
                    : supabaseDiagnostic.hasPublicKey
                      ? 'invalid format'
                      : 'missing'}
              </p>
            </div>
          )}

          {authError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs"
            >
              {authError}
            </div>
          )}

          {resetSuccess && (
            <div
              role="status"
              className="p-3 rounded-lg bg-[#DCFCE7] dark:bg-[#143522] text-[#166534] dark:text-[#86EFAC] text-xs"
            >
              {resetSuccess}
            </div>
          )}

          {resetToken ? (
            <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
              <div>
                <label htmlFor="admin-reset-new-pw" className="block text-xs font-medium mb-1">
                  New Admin Password
                </label>
                <div className="relative">
                  <input
                    id="admin-reset-new-pw"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={12}
                    autoComplete="new-password"
                    value={resetNewPw}
                    onChange={(e) => setResetNewPw(e.target.value)}
                    placeholder="Min 12 chars (upper, lower, number, symbol)"
                    className="w-full pl-3.5 pr-11 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6B6862] hover:text-[#141413] dark:text-[#A39F97] dark:hover:text-[#F5F3EE] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="admin-reset-confirm-pw" className="block text-xs font-medium mb-1">
                  Confirm New Password
                </label>
                <input
                  id="admin-reset-confirm-pw"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={12}
                  autoComplete="new-password"
                  value={resetConfirmPw}
                  onChange={(e) => setResetConfirmPw(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 px-4 text-sm font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] dark:hover:bg-[#C43E52] dark:hover:text-white rounded-lg cursor-pointer disabled:opacity-50"
              >
                {authLoading ? 'Updating Password...' : 'Save New Password'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setResetToken('');
                  setAuthError(null);
                  try {
                    window.history.replaceState({}, '', window.location.pathname);
                  } catch {
                    // ignore
                  }
                }}
                className="w-full py-2 text-xs text-[#6B6862] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer"
              >
                Back to Admin Login
              </button>
            </form>
          ) : forgotMode ? (
            <form onSubmit={handleForgotPasswordSubmit} className="space-y-4">
              {forgotMessage && (
                <div
                  role="status"
                  className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] text-xs text-[#57544F] dark:text-[#B5B0A8]"
                >
                  {forgotMessage}
                </div>
              )}
              <div>
                <label htmlFor="admin-forgot-email" className="block text-xs font-medium mb-1">
                  Admin Email Address
                </label>
                <input
                  id="admin-forgot-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter authorized admin email"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 px-4 text-sm font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] dark:hover:bg-[#C43E52] dark:hover:text-white rounded-lg cursor-pointer disabled:opacity-50"
              >
                {authLoading ? 'Sending Reset Link...' : 'Send Reset Link'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setForgotMode(false);
                  setForgotMessage(null);
                  setAuthError(null);
                }}
                className="w-full py-2 text-xs text-[#6B6862] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer"
              >
                Back to Admin Login
              </button>
            </form>
          ) : mfaChallengeToken ? (
            <form onSubmit={handleAdminMfaSubmit} className="space-y-4">
              <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] text-xs text-[#57544F] dark:text-[#B5B0A8]">
                Enter the 6-digit code from your authenticator app or a single-use recovery code for{' '}
                <strong className="text-[#141413] dark:text-[#F5F3EE]">{mfaEmail}</strong>.
              </div>
              <div>
                <label htmlFor="admin-mfa-code" className="block text-xs font-medium mb-1">
                  Authenticator or Recovery Code
                </label>
                <input
                  id="admin-mfa-code"
                  type="text"
                  required
                  autoFocus
                  autoComplete="one-time-code"
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder="123456 or XXXX-XXXX"
                  className="w-full px-3.5 py-2.5 text-sm font-mono-tabular tracking-wider rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 px-4 text-sm font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] dark:hover:bg-[#C43E52] dark:hover:text-white rounded-lg cursor-pointer disabled:opacity-50"
              >
                {authLoading ? 'Verifying...' : 'Verify & Login'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMfaChallengeToken(null);
                  setMfaCode('');
                  setAuthError(null);
                }}
                className="w-full py-2 text-xs text-[#6B6862] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer"
              >
                Back to Password Sign In
              </button>
            </form>
          ) : (
            <form onSubmit={handleAdminAuthSubmit} className="space-y-4">
              {setupState?.requiresSetup && (
                <div>
                  <label htmlFor="admin-owner-name" className="block text-xs font-medium mb-1">
                    Owner Display Name
                  </label>
                  <input
                    id="admin-owner-name"
                    type="text"
                    required
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
              )}
              <div>
                <label htmlFor="admin-login-email" className="block text-xs font-medium mb-1">
                  Admin Email Address
                </label>
                <input
                  id="admin-login-email"
                  type="email"
                  required
                  readOnly={Boolean(setupState?.requiresSetup && setupState?.authorizedAdminEmail)}
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter admin email address"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] read-only:opacity-80"
                />
              </div>
              <div>
                <label htmlFor="admin-login-password" className="block text-xs font-medium mb-1">
                  Admin Password
                </label>
                <div className="relative">
                  <input
                    id="admin-login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={setupState?.requiresSetup ? 'new-password' : 'current-password'}
                    minLength={setupState?.requiresSetup ? 12 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      setupState?.requiresSetup
                        ? 'Min 12 chars (upper, lower, number, symbol)'
                        : 'Enter password'
                    }
                    className="w-full pl-3.5 pr-11 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6B6862] hover:text-[#141413] dark:text-[#A39F97] dark:hover:text-[#F5F3EE] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 px-4 text-sm font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] dark:hover:bg-[#C43E52] dark:hover:text-white rounded-lg cursor-pointer disabled:opacity-50"
              >
                {authLoading
                  ? 'Logging in...'
                  : setupState?.requiresSetup
                    ? 'Initialize Admin Account'
                    : 'Login'}
              </button>
              {!setupState?.requiresSetup && (
                <button
                  type="button"
                  onClick={() => {
                    setForgotMode(true);
                    setForgotMessage(null);
                    setResetSuccess(null);
                    setAuthError(null);
                  }}
                  className="w-full py-1.5 text-xs text-[#6B6862] hover:text-[#8C1D2F] dark:text-[#A39F97] dark:hover:text-[#E06D7E] cursor-pointer"
                >
                  Forgot password?
                </button>
              )}
            </form>
          )}
        </div>
      </div>
    );
  }

  const refreshAll = async () => {
    await Promise.all([loadAdminData(), refreshStorefront()]);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTargetProduct) return;
    setDeleteBusy(true);
    try {
      if (supabaseReady) {
        await deleteProductFromSupabase(deleteTargetProduct.id);
        await refreshAll();
        setCatalogNotice(`Deleted "${deleteTargetProduct.name}" from Supabase.`);
        setDeleteTargetProduct(null);
        return;
      }
      const res = await apiRequest<{ deleted?: boolean; unpublished?: boolean; message?: string }>(
        `/api/admin/products/${deleteTargetProduct.id}`,
        {
          method: 'DELETE',
          token: adminToken,
        }
      );
      await refreshAll();
      setCatalogNotice(
        res.message ||
          (res.deleted
            ? `Deleted "${deleteTargetProduct.name}" from the catalog.`
            : `Updated "${deleteTargetProduct.name}".`)
      );
      setDeleteTargetProduct(null);
    } finally {
      setDeleteBusy(false);
    }
  };

  // Strictly Ready-Made products only — Stitching Designs are managed exclusively in Stitching Designs.
  const stitchingCategoryIds = new Set(
    adminCategories
      .filter((c) => c.slug.toLowerCase() === 'stitching-dresses')
      .map((c) => c.id)
  );
  const readyMadeProducts = adminProducts.filter(
    (p) => p.productType === 'ready_to_ship' && !stitchingCategoryIds.has(p.categoryId)
  );
  const girlsReadyCount = readyMadeProducts.filter((p) => isGirlsParentSection(p.parentSection)).length;
  const mensReadyCount = readyMadeProducts.filter((p) => isMensParentSection(p.parentSection)).length;

  const filteredProducts = readyMadeProducts.filter((p) => {
    if (productFilter === 'girls' && !isGirlsParentSection(p.parentSection)) return false;
    if (productFilter === 'mens' && !isMensParentSection(p.parentSection)) return false;
    if (productCategoryFilter !== 'all' && String(p.categoryId) !== productCategoryFilter) return false;
    if (productSearch.trim()) {
      const q = productSearch.trim().toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        (p.productCode || '').toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q) ||
        p.parentSection.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const activeTitle = isEditorNav
    ? editingProduct
      ? `Edit ${editorDepartment === 'boys' ? 'Boys' : 'Girls'} Ready-Made: ${editingProduct.name}`
      : `${editorDepartment === 'boys' ? 'Boys' : 'Girls'} Ready-Made Upload`
    : NAV_ITEMS.find((n) => n.id === activeNav)?.label || 'Ready-Made Dresses';

  return (
    <div className="h-screen supports-[height:100dvh]:h-dvh w-full max-w-full overflow-hidden overflow-x-clip flex bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE]">
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Clean Admin Sidebar */}
      <aside
        aria-label="Admin sidebar navigation"
        className={`fixed inset-y-0 left-0 z-50 h-screen supports-[height:100dvh]:h-dvh w-[min(17rem,85vw)] md:w-64 shrink-0 border-r border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#141417] flex flex-col overflow-hidden transform transition-transform md:static md:h-full md:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 shrink-0 px-5 border-b border-[#E8E4DC] dark:border-[#27272C] flex items-center justify-between">
          <BrandLogo variant="simplified" imgClassName="h-7" />
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-[#8C1D2F] dark:text-[#E06D7E] font-medium">Admin</span>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close admin menu"
              className="md:hidden p-1 rounded hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain p-3 space-y-4">
          {(['Catalog & Orders', 'Website Content & Settings', 'Team & Operations'] as const).map(
            (section) => (
              <div key={section} className="space-y-1">
                <div className="px-3.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#8C867E] dark:text-[#7E7A74]">
                  {section}
                </div>
                {NAV_ITEMS.filter((item) => item.section === section).map((item) => {
                  const Icon = item.icon;
                  const active = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (item.id === 'add_boys_ready_made' || item.id === 'add_girls_ready_made') {
                          setEditingProduct(null);
                        }
                        setMobileNavOpen(false);
                        selectAdminNav(item.id);
                        mainScrollRef.current?.scrollTo({ top: 0 });
                      }}
                      className={`w-full min-h-[40px] flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors text-left cursor-pointer ${
                        active
                          ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
                          : 'text-[#57544F] dark:text-[#A39F97] hover:bg-[#F2EFE9] dark:hover:bg-[#1E1E24]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate flex-1">{item.label}</span>
                      {item.id === 'security_alerts' && newSecurityAlertCount > 0 && (
                        <span className="ml-auto px-1.5 py-0.5 rounded-full text-[10px] font-bold font-mono-tabular bg-[#DC2626] text-white leading-none">
                          {newSecurityAlertCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )
          )}
        </nav>

        <div className="shrink-0 p-3 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-2">
          <div className="px-2 text-[11px] text-[#6B6862] truncate">{adminUser.email}</div>
          <button
            type="button"
            onClick={() => {
              setPwNotice(null);
              setPwModalOpen(true);
            }}
            className="w-full flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-lg hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Change Password</span>
          </button>
          <button
            type="button"
            onClick={handleAdminLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-lg hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 min-h-0 h-full flex flex-col overflow-hidden">
        <header className="h-16 shrink-0 sticky top-0 z-20 px-3 sm:px-6 border-b border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#141417] flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 text-xs text-[#6B6862] dark:text-[#A39F97] min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open admin menu"
              className="md:hidden min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-md hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] text-[#141413] dark:text-[#F5F3EE]"
            >
              <Menu className="w-4 h-4" />
            </button>
            {activeNav !== 'products' && (
              <button
                type="button"
                onClick={() => {
                  if (isEditorNav) setEditingProduct(null);
                  goBack('/admin');
                }}
                aria-label="Back to previous admin page"
                className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#1B1B20] text-[#141413] dark:text-[#F5F3EE] hover:bg-[#141413] hover:text-white dark:hover:bg-[#F5F3EE] dark:hover:text-[#141413] text-xs font-medium shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Back</span>
              </button>
            )}
            <span className="truncate">
              <span className="hidden sm:inline">ZENZE Admin / </span>
              <strong className="text-[#141413] dark:text-[#F5F3EE]">{activeTitle}</strong>
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-md hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setAutoOpenStitchUpload(true);
                selectAdminNav('stitching_designs');
                mainScrollRef.current?.scrollTo({ top: 0 });
              }}
              className="hidden sm:inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 text-xs font-medium border border-[#8C1D2F] text-[#8C1D2F] dark:text-[#E06D7E] hover:bg-[#8C1D2F] hover:text-white rounded-md whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Upload Stitching</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingProduct(null);
                selectAdminNav('add_boys_ready_made');
                mainScrollRef.current?.scrollTo({ top: 0 });
              }}
              className="hidden sm:inline-flex items-center gap-1.5 min-h-[38px] px-3 py-2 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Boys Ready-Made</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingProduct(null);
                selectAdminNav('add_girls_ready_made');
                mainScrollRef.current?.scrollTo({ top: 0 });
              }}
              className="hidden sm:inline-flex items-center gap-1.5 min-h-[38px] px-3 py-2 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Girls Ready-Made</span>
            </button>
          </div>
        </header>

        <main
          ref={mainScrollRef}
          onScroll={(e) => {
            if (!restoringAdminScrollRef.current) {
              adminScrollMapRef.current.set(route, e.currentTarget.scrollTop);
            }
          }}
          aria-label="Admin main content"
          className="flex-1 min-h-0 overflow-y-auto overflow-x-clip overscroll-y-contain"
        >
          <div className="p-4 sm:p-6 lg:p-8 max-w-6xl 2xl:max-w-7xl mx-auto w-full min-w-0 space-y-6">
            {/* Mobile Quick-Upload Actions (moved out of top header to prevent horizontal overflow on 320px–639px) */}
            <div className="sm:hidden flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setAutoOpenStitchUpload(true);
                  selectAdminNav('stitching_designs');
                  mainScrollRef.current?.scrollTo({ top: 0 });
                }}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-2 text-xs font-medium border border-[#8C1D2F] text-[#8C1D2F] dark:text-[#E06D7E] hover:bg-[#8C1D2F] hover:text-white rounded-md cursor-pointer"
              >
                <Scissors className="w-3.5 h-3.5 shrink-0" />
                <span>Stitching</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingProduct(null);
                  selectAdminNav('add_boys_ready_made');
                  mainScrollRef.current?.scrollTo({ top: 0 });
                }}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-2 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Boys</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingProduct(null);
                  selectAdminNav('add_girls_ready_made');
                  mainScrollRef.current?.scrollTo({ top: 0 });
                }}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-2 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Girls</span>
              </button>
            </div>
            {activeNav === 'products' && (
              <AdminCustomerAnalyticsOverview
                adminToken={adminToken}
                onViewAllCustomers={() => {
                  setMobileNavOpen(false);
                  selectAdminNav('customers');
                  mainScrollRef.current?.scrollTo({ top: 0 });
                }}
              />
            )}
            {/* 5 Focused KPI Cards */}
            {overview && !isEditorNav && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {[
                  ['Total Products', readyMadeProducts.length + approvedStitchingCount],
                  ['Total Orders', overview.kpis.totalOrders],
                  ['Pending Orders', overview.kpis.pendingOrders],
                  ['Task-Completed Orders', overview.kpis.taskCompletedOrders ?? 0],
                  ['Return Requests', overview.kpis.returnRequests],
                ].map(([label, val]) => (
                  <div
                    key={String(label)}
                    className="min-w-0 p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                  >
                    <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] mb-1 truncate">{label}</p>
                    <p className="text-lg font-semibold font-mono-tabular">{val}</p>
                  </div>
                ))}
              </div>
            )}

            {activeNav === 'products' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="w-full mb-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#15803D] dark:text-[#86EFAC]">
                        <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                        <span>Ready-Made Category Only · Never Mixed With Stitching</span>
                      </div>
                      <h2 className="font-display text-xl sm:text-2xl font-semibold">
                        Ready-Made Dresses ({readyMadeProducts.length})
                      </h2>
                    </div>
                    {(
                      [
                        ['all', `All (${readyMadeProducts.length})`],
                        ['mens', `Boys Ready-Made (${mensReadyCount})`],
                        ['girls', `Girls Ready-Made (${girlsReadyCount})`],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setProductFilter(key)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                          productFilter === key
                            ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
                            : 'bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={productCategoryFilter}
                      onChange={(e) => setProductCategoryFilter(e.target.value)}
                      aria-label="Filter products by category"
                      className="px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] text-xs"
                    >
                      <option value="all">All Categories</option>
                      {adminCategories.some(
                        (c) =>
                          isGirlsParentSection(c.parentSection) &&
                          c.slug.toLowerCase() !== 'stitching-dresses'
                      ) && (
                        <optgroup label="Girls Categories">
                          {adminCategories
                            .filter(
                              (c) =>
                                isGirlsParentSection(c.parentSection) &&
                                c.slug.toLowerCase() !== 'stitching-dresses'
                            )
                            .map((c) => (
                              <option key={c.id} value={String(c.id)}>
                                {c.name}
                              </option>
                            ))}
                        </optgroup>
                      )}
                      {adminCategories.some((c) => isMensParentSection(c.parentSection)) && (
                        <optgroup label="Men's Categories">
                          {adminCategories
                            .filter((c) => isMensParentSection(c.parentSection))
                            .map((c) => (
                              <option key={c.id} value={String(c.id)}>
                                {c.name}
                              </option>
                            ))}
                        </optgroup>
                      )}
                      {adminCategories.some((c) => resolveDepartmentGender(c.parentSection) === 'Kids') && (
                        <optgroup label="Kids Categories">
                          {adminCategories
                            .filter((c) => resolveDepartmentGender(c.parentSection) === 'Kids')
                            .map((c) => (
                              <option key={c.id} value={String(c.id)}>
                                {c.name}
                              </option>
                            ))}
                        </optgroup>
                      )}
                    </select>
                    {supabaseReady && (
                      <button
                        type="button"
                        onClick={() => {
                          setCategoryError(null);
                          setCategoryModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] hover:border-[#8C1D2F] text-xs font-medium cursor-pointer"
                      >
                        <Layers className="w-3.5 h-3.5 shrink-0" />
                        <span>Categories</span>
                      </button>
                    )}
                    <input
                      type="text"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Search by name, code, category..."
                      className="w-full sm:w-auto px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] text-xs sm:min-w-[200px]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setEditingProduct(null);
                        selectAdminNav('add_boys_ready_made');
                        mainScrollRef.current?.scrollTo({ top: 0 });
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Boys Ready-Made</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingProduct(null);
                        selectAdminNav('add_girls_ready_made');
                        mainScrollRef.current?.scrollTo({ top: 0 });
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Girls Ready-Made</span>
                    </button>
                  </div>
                </div>

                {catalogNotice && (
                  <div className="p-3 rounded-lg bg-[#DCFCE7] dark:bg-[#14532D]/40 text-[#166534] dark:text-[#BBF7D0] text-xs flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{catalogNotice}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setCatalogNotice(null)}
                      className="text-[11px] underline cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-x-auto">
                  <table className="w-full min-w-[820px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                        <th className="py-2 pr-4">Product</th>
                        <th className="py-2 pr-4">Type</th>
                        <th className="py-2 pr-4">Dress Cost</th>
                        <th className="py-2 pr-4">Delivery</th>
                        <th className="py-2 pr-4">Total Price</th>
                        <th className="py-2 pr-4">Stock</th>
                        <th className="py-2 pr-4">ZENZE Unlock</th>
                        <th className="py-2 pr-4">Availability</th>
                        <th className="py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
                      {filteredProducts.map((p) => {
                        const dressCostDisplay =
                          p.priceBreakdown?.baseDressPrice ?? p.adminPricing?.dressCostSummary ?? p.adminPricing?.sellingPrice ?? 0;
                        const deliveryDisplay =
                          p.priceBreakdown?.unitDeliveryCharge ?? p.adminPricing?.deliveryCharges ?? 0;
                        const totalPriceDisplay =
                          p.priceBreakdown?.unitTotal ?? p.adminPricing?.sellingPrice ?? 0;
                        const namedShades = p.variants.filter((v) => v.colorName.trim() !== '').length;
                        return (
                        <tr key={p.id}>
                          <td className="py-3 pr-4">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-12 rounded overflow-hidden shrink-0 bg-[#EFECE6] dark:bg-[#1E1E24]">
                                <SmartImage
                                  src={p.variants[0]?.images[0] || p.primaryImages[0]}
                                  alt={p.name}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-semibold">{p.name}</span>
                                </div>
                                <div className="text-[11px] text-[#6B6862]">
                                  <span className="font-mono-tabular">{p.productCode}</span> · {p.parentSection} · {p.categoryName}
                                  {namedShades > 0 ? ` · ${namedShades} colour${namedShades === 1 ? '' : 's'}` : ''}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 pr-4">
                            {p.productType === 'custom_stitching'
                              ? 'Custom Stitching'
                              : 'Ready-to-Ship'}
                          </td>
                          <td className="py-3 pr-4 font-mono-tabular">
                            {p.priceDisplayMode === 'selling_price'
                              ? '—'
                              : formatINR(dressCostDisplay)}
                          </td>
                          <td className="py-3 pr-4 font-mono-tabular">
                            {p.priceDisplayMode === 'selling_price'
                              ? 'Selling Price'
                              : formatINR(deliveryDisplay)}
                          </td>
                          <td className="py-3 pr-4 font-mono-tabular font-semibold">
                            {formatINR(totalPriceDisplay)}
                          </td>
                          <td className="py-3 pr-4 font-mono-tabular">
                            <div className="font-semibold">{p.totalStockQty ?? 0}</div>
                            {p.productType === 'ready_to_ship' && p.variants?.[0]?.inventory && p.variants[0].inventory.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1 max-w-[180px]">
                                {p.variants[0].inventory.map((inv) => {
                                  const enabled = inv.isEnabled !== false;
                                  return (
                                    <span
                                      key={inv.sizeCode}
                                      title={
                                        !enabled
                                          ? `${inv.sizeCode}: Disabled (hidden)`
                                          : `${inv.sizeCode}: ${inv.stockQty} in stock`
                                      }
                                      className={`px-1 py-0.5 text-[10px] rounded border leading-none ${
                                        !enabled
                                          ? 'border-[#E8E4DC] dark:border-[#27272C] text-[#9E9990] line-through opacity-70'
                                          : inv.stockQty > 0
                                            ? 'border-[#E8E4DC] dark:border-[#27272C] text-[#141413] dark:text-[#F5F3EE]'
                                            : 'border-[#DC2626]/40 text-[#DC2626] bg-[#FEF2F2]/60 dark:bg-[#2A1418]/40'
                                      }`}
                                    >
                                      {inv.sizeCode}:{inv.stockQty}
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                          </td>
                          <td className="py-3 pr-4 font-mono-tabular text-[#8C1D2F]">
                            {p.tasksEnabled && p.taskCompletionPrice != null
                              ? formatINR(p.taskCompletionPrice)
                              : <span className="text-[#6B6862]">Disabled</span>}
                          </td>
                          <td className="py-3 pr-4">
                            <button
                              type="button"
                              title={p.isPublished ? 'Click to deactivate product' : 'Click to activate product'}
                              onClick={async () => {
                                const nextState = !p.isPublished;
                                try {
                                  if (supabaseReady) {
                                    await toggleProductPublishedInSupabase(p.id, nextState);
                                  } else {
                                    await apiRequest(`/api/admin/products/${p.id}`, {
                                      method: 'PUT',
                                      token: adminToken,
                                      body: { isPublished: nextState },
                                    });
                                  }
                                  await refreshAll();
                                  setCatalogNotice(
                                    nextState
                                      ? `"${p.name}" activated and visible in storefront.`
                                      : `"${p.name}" deactivated and hidden from storefront.`
                                  );
                                } catch (err) {
                                  setCatalogNotice(
                                    err instanceof Error
                                      ? err.message
                                      : 'Unable to update product visibility.'
                                  );
                                }
                              }}
                              className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                                p.isPublished
                                  ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                                  : 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#27272C] dark:text-[#A39F97]'
                              }`}
                            >
                              {p.isPublished ? 'Active' : 'Inactive'}
                            </button>
                          </td>
                          <td className="py-3 text-right whitespace-nowrap space-x-1.5">
                            <button
                              type="button"
                              onClick={() => setViewingProduct(p)}
                              className="inline-flex items-center gap-1 px-2 py-1 border border-[#E8E4DC] dark:border-[#27272C] rounded cursor-pointer hover:bg-[#FAF9F7] dark:hover:bg-[#1E1E24]"
                            >
                              <Eye className="w-3 h-3" />
                              <span>View</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingProduct(p);
                                selectAdminNav(
                                  isMensParentSection(p.parentSection)
                                    ? 'add_boys_ready_made'
                                    : 'add_girls_ready_made'
                                );
                                mainScrollRef.current?.scrollTo({ top: 0 });
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 border border-[#E8E4DC] dark:border-[#27272C] rounded cursor-pointer hover:bg-[#FAF9F7] dark:hover:bg-[#1E1E24]"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTargetProduct(p)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[#DC2626] border border-transparent hover:border-[#FECACA] rounded cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Delete</span>
                            </button>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {isEditorNav && (
              <AdminProductEditor
                key={`editor-${editorDepartment}-${editingProduct?.id ?? 'new'}`}
                adminToken={adminToken}
                categories={adminCategories}
                department={editorDepartment}
                initialProduct={editingProduct}
                onSaved={async () => {
                  const wasEditing = Boolean(editingProduct);
                  const deptLabel = editorDepartment === 'boys' ? 'Boys' : 'Girls';
                  await refreshAll();
                  setCatalogNotice(
                    wasEditing
                      ? `${deptLabel} ready-made dress changes saved.`
                      : `New ${deptLabel} ready-made dress published.`
                  );
                  setEditingProduct(null);
                  selectAdminNav('products', { replace: true });
                }}
                onCancel={() => {
                  setEditingProduct(null);
                  goBack('/admin');
                }}
              />
            )}

            {activeNav === 'stitching_designs' && (
              <AdminStitchingDesignsManager
                token={adminToken}
                onRefresh={refreshAll}
                autoOpenUpload={autoOpenStitchUpload}
                onAutoOpenConsumed={() => setAutoOpenStitchUpload(false)}
              />
            )}

            {activeNav === 'pre_requests' && (
              <AdminPreRequestManager
                token={adminToken}
                onRefreshStorefront={() => {
                  void refreshAll();
                  void refreshStorefront();
                }}
              />
            )}

            {activeNav === 'stitch_requests' && (
              <AdminStitchRequests
                token={adminToken}
                onRefresh={refreshAll}
                onOpenStitchingDesigns={() => {
                  selectAdminNav('stitching_designs');
                  mainScrollRef.current?.scrollTo({ top: 0 });
                }}
              />
            )}

            {activeNav === 'games_management' && (
              <AdminGamesManagement token={adminToken} onRefresh={refreshAll} />
            )}

            {activeNav === 'orders' && (
              <AdminSimpleOrders token={adminToken} onRefresh={refreshAll} />
            )}

            {activeNav === 'customers' && (
              <AdminCustomers
                token={adminToken}
                onOpenSupportTickets={() => navigate('/admin/support_tickets')}
              />
            )}

            {activeNav === 'support_tickets' && (
              <AdminSupportManagement token={adminToken} />
            )}

            {activeNav === 'reviews' && (
              <AdminReviewsModeration token={adminToken} onRefresh={refreshAll} />
            )}

            {activeNav === 'advertisements' && (
              <AdminAdvertisements token={adminToken} onRefresh={refreshAll} />
            )}

            {activeNav === 'gps_tutorial_video' && (
              <AdminGpsTutorialVideo token={adminToken} onRefresh={refreshAll} />
            )}

            {activeNav === 'ip_tutorial_video' && (
              <AdminIpTutorialVideo token={adminToken} onRefresh={refreshAll} />
            )}

            {activeNav === 'support_settings' && (
              <AdminSupportSettings token={adminToken} onRefresh={refreshAll} />
            )}

            {activeNav === 'security_alerts' && (
              <AdminLoginSecurityAlerts
                token={adminToken}
                onNewCountChange={setNewSecurityAlertCount}
              />
            )}

            {activeNav === 'system_health' && (
              <AdminSystemHealth token={adminToken} />
            )}

            {activeNav === 'inventory' && (
              <AdminInventoryPanel token={adminToken} onInventoryChanged={refreshAll} />
            )}
          </div>
        </main>
      </div>

      {/* Product Details Inspection Modal */}
      {viewingProduct && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="w-full max-w-3xl max-h-[88dvh] overflow-y-auto rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 sm:p-6 space-y-5 text-xs">
            <div className="flex items-start justify-between gap-4 border-b border-[#E8E4DC] dark:border-[#27272C] pb-4">
              <div>
                <p className="text-[11px] font-mono-tabular text-[#8C1D2F] dark:text-[#E06D7E] font-semibold">
                  {viewingProduct.productCode} · {viewingProduct.parentSection} / {viewingProduct.categoryName}
                </p>
                <h3 className="font-display text-2xl font-semibold mt-0.5">{viewingProduct.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setViewingProduct(null)}
                aria-label="Close product details"
                className="p-1.5 rounded-md hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-3.5 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] font-mono-tabular">
              <div>
                <span className="block text-[10px] text-[#6B6862]">Customer Dress Price</span>
                <strong>
                  {formatINR(
                    viewingProduct.adminPricing?.customerDressPrice ??
                      viewingProduct.adminPricing?.dressCost ??
                      0
                  )}
                </strong>
              </div>
              <div>
                <span className="block text-[10px] text-[#6B6862]">Company Profit</span>
                <strong className="text-[#16A34A]">
                  {formatINR(
                    viewingProduct.adminPricing?.companyProfitInput ??
                      viewingProduct.adminPricing?.companyProfit ??
                      0
                  )}
                </strong>
              </div>
              <div>
                <span className="block text-[10px] text-[#6B6862]">Dress Cost</span>
                <strong>{formatINR(viewingProduct.priceBreakdown.baseDressPrice)}</strong>
              </div>
              <div>
                <span className="block text-[10px] text-[#6B6862]">Delivery Charges</span>
                <strong>{formatINR(viewingProduct.priceBreakdown.unitDeliveryCharge ?? 0)}</strong>
              </div>
              <div>
                <span className="block text-[10px] text-[#6B6862]">Final Price</span>
                <strong className="text-[#8C1D2F] dark:text-[#E06D7E]">
                  {formatINR(viewingProduct.priceBreakdown.unitTotal)}
                </strong>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="font-semibold text-[#141413] dark:text-[#F5F3EE]">Description &amp; Fabric</p>
              <p className="text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
                {viewingProduct.description || 'No description added.'}
              </p>
              <p className="text-[#6B6862] dark:text-[#A39F97]">
                Price Model:{' '}
                <strong className="text-[#141413] dark:text-[#F5F3EE]">
                  {viewingProduct.priceDisplayMode === 'selling_price'
                    ? 'Customer Selling Price'
                    : 'Customer Bill Breakdown'}
                </strong>
                {viewingProduct.fabricName?.trim() && (
                  <>
                    {' · '}Cloth / Fabric:{' '}
                    <strong className="text-[#141413] dark:text-[#F5F3EE]">
                      {viewingProduct.fabricName}
                    </strong>
                  </>
                )}
                {viewingProduct.dressModel?.trim() && (
                  <>
                    {' · '}Model:{' '}
                    <strong className="text-[#141413] dark:text-[#F5F3EE]">
                      {viewingProduct.dressModel}
                    </strong>
                  </>
                )}
              </p>
            </div>

            <div className="space-y-3">
              <p className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Photo &amp; Colour Sections ({viewingProduct.variants.length})
              </p>
              <div className="space-y-3">
                {viewingProduct.variants.map((v, idx) => (
                  <div
                    key={v.id}
                    className="p-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 font-semibold">
                        {v.colorName.trim() ? (
                          <>
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-black/20 dark:border-white/20"
                              style={{ backgroundColor: v.colorHex }}
                            />
                            <span>{v.colorName}</span>
                          </>
                        ) : (
                          <span>Photo Section #{idx + 1} (No Colour Selected)</span>
                        )}
                      </span>
                      <span className="text-[11px] text-[#6B6862]">
                        {!v.isEnabled ? 'Hidden' : v.isOutOfStock ? 'Out of Stock' : 'Available'} · Stock: {v.totalStockQty ?? 0}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {v.images.map((imgUrl, i) => (
                        <div key={`${imgUrl}-${i}`} className="w-14 h-18 rounded overflow-hidden border border-[#E8E4DC] dark:border-[#27272C]">
                          <SmartImage src={imgUrl} alt={v.colorName || viewingProduct.name} className="w-full h-full object-cover" />
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {v.inventory.map((inv) => {
                        const enabled = inv.isEnabled !== false;
                        return (
                          <span
                            key={inv.sizeCode}
                            className={`px-2 py-0.5 rounded border font-mono-tabular ${
                              !enabled
                                ? 'border-[#E8E4DC] dark:border-[#27272C] text-[#9E9990] line-through opacity-70'
                                : inv.stockQty > 0
                                  ? 'border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]'
                                  : 'border-[#DC2626]/40 text-[#DC2626]'
                            }`}
                          >
                            {inv.sizeCode}: {inv.stockQty}
                            {!enabled ? ' (Hidden)' : ''}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
              <button
                type="button"
                onClick={() => setViewingProduct(null)}
                className="px-4 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = viewingProduct;
                  setViewingProduct(null);
                  setEditingProduct(target);
                  selectAdminNav(
                    isMensParentSection(target.parentSection)
                      ? 'add_boys_ready_made'
                      : 'add_girls_ready_made'
                  );
                  mainScrollRef.current?.scrollTo({ top: 0 });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#8C1D2F] text-white font-medium cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Product</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Product Confirmation Modal */}
      {deleteTargetProduct && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Delete Product?
              </h3>
              <button
                type="button"
                onClick={() => setDeleteTargetProduct(null)}
                aria-label="Cancel delete"
                className="p-1 rounded hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
              Are you sure you want to delete <strong>{deleteTargetProduct.name}</strong> ({deleteTargetProduct.productCode})? Products with existing customer orders will be safely hidden instead of breaking order history.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1 text-xs">
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => setDeleteTargetProduct(null)}
                className="px-3.5 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteBusy}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-md bg-[#DC2626] text-white font-medium cursor-pointer disabled:opacity-50"
              >
                {deleteBusy ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {pwModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold">Change Admin Password</h3>
              <button
                type="button"
                onClick={() => setPwModalOpen(false)}
                aria-label="Close password dialog"
                className="p-1 rounded hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {pwNotice && (
              <div
                className={`p-2.5 rounded-lg text-xs ${
                  pwNotice.type === 'ok'
                    ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                    : 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
                }`}
              >
                {pwNotice.text}
              </div>
            )}
            <form onSubmit={handleAdminPasswordChange} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Current Password</label>
                <input
                  type="password"
                  required
                  value={currentPw}
                  onChange={(e) => setCurrentPw(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">
                  New Password (min 12 chars, A-Z, a-z, 0-9, symbol)
                </label>
                <input
                  type="password"
                  required
                  minLength={12}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Confirm New Password</label>
                <input
                  type="password"
                  required
                  minLength={12}
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPwModalOpen(false)}
                  className="px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pwBusy}
                  className="px-4 py-2 rounded-lg bg-[#8C1D2F] text-white font-medium cursor-pointer disabled:opacity-50"
                >
                  {pwBusy ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Supabase Category Management Modal */}
      {categoryModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setCategoryModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 space-y-4 max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-semibold">Manage Categories</h3>
                <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                  Changes sync directly to Supabase <code className="font-mono">public.categories</code>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCategoryModalOpen(false)}
                className="p-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {categoryError && (
              <div className="p-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#451A1A]/50 dark:text-[#FCA5A5] text-xs">
                {categoryError}
              </div>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newCategoryName.trim()) return;
                setCategoryBusy(true);
                setCategoryError(null);
                try {
                  await createCategoryInSupabase({
                    name: newCategoryName.trim(),
                    parentSection: newCategorySection,
                  });
                  setNewCategoryName('');
                  await refreshAll();
                } catch (err) {
                  setCategoryError(err instanceof Error ? err.message : 'Unable to add category.');
                } finally {
                  setCategoryBusy(false);
                }
              }}
              className="flex flex-wrap gap-2 text-xs"
            >
              <input
                type="text"
                required
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="New category name..."
                className="flex-1 min-w-[160px] px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
              <select
                value={newCategorySection}
                onChange={(e) => setNewCategorySection(e.target.value as Category['parentSection'])}
                className="px-2.5 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              >
                <option value="Womens">Girls / Womens</option>
                <option value="Mens">Boys / Mens</option>
                <option value="Kids">Kids</option>
              </select>
              <button
                type="submit"
                disabled={categoryBusy}
                className="px-3.5 py-2 rounded-lg bg-[#8C1D2F] text-white font-medium cursor-pointer disabled:opacity-50"
              >
                Add
              </button>
            </form>

            <div className="divide-y divide-[#E8E4DC] dark:divide-[#27272C] border-t border-[#E8E4DC] dark:border-[#27272C] text-xs">
              {adminCategories.length === 0 ? (
                <p className="py-4 text-center text-[#6B6862]">No categories found in Supabase.</p>
              ) : (
                adminCategories.map((cat) => (
                  <div key={cat.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      {editingCatId === cat.id ? (
                        <input
                          type="text"
                          value={editingCatName}
                          onChange={(e) => setEditingCatName(e.target.value)}
                          className="w-full px-2.5 py-1 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        />
                      ) : (
                        <div className="truncate font-medium">
                          {cat.name}{' '}
                          <span className="text-[11px] font-normal text-[#6B6862] dark:text-[#A39F97]">
                            ({cat.parentSection === 'Womens' ? 'Girls' : cat.parentSection === 'Mens' ? 'Boys' : cat.parentSection})
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {editingCatId === cat.id ? (
                        <>
                          <button
                            type="button"
                            disabled={categoryBusy}
                            onClick={async () => {
                              setCategoryBusy(true);
                              setCategoryError(null);
                              try {
                                await updateCategoryInSupabase(cat.id, { name: editingCatName });
                                setEditingCatId(null);
                                await refreshAll();
                              } catch (err) {
                                setCategoryError(err instanceof Error ? err.message : 'Unable to rename category.');
                              } finally {
                                setCategoryBusy(false);
                              }
                            }}
                            className="px-2 py-1 rounded bg-[#15803D] text-white cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCatId(null)}
                            className="px-2 py-1 rounded border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={categoryBusy}
                            onClick={async () => {
                              setCategoryBusy(true);
                              setCategoryError(null);
                              try {
                                await updateCategoryInSupabase(cat.id, { isActive: !cat.isActive });
                                await refreshAll();
                              } catch (err) {
                                setCategoryError(err instanceof Error ? err.message : 'Unable to update status.');
                              } finally {
                                setCategoryBusy(false);
                              }
                            }}
                            className={`px-2 py-1 rounded text-[11px] cursor-pointer ${
                              cat.isActive
                                ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                                : 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#27272C] dark:text-[#A39F97]'
                            }`}
                          >
                            {cat.isActive ? 'Active' : 'Hidden'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCatId(cat.id);
                              setEditingCatName(cat.name);
                            }}
                            className="p-1.5 rounded border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
                            title="Rename category"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={categoryBusy}
                            onClick={async () => {
                              setCategoryBusy(true);
                              setCategoryError(null);
                              try {
                                await deleteCategoryFromSupabase(cat.id);
                                await refreshAll();
                              } catch (err) {
                                setCategoryError(err instanceof Error ? err.message : 'Unable to delete category.');
                              } finally {
                                setCategoryBusy(false);
                              }
                            }}
                            className="p-1.5 rounded border border-transparent hover:border-[#FECACA] text-[#DC2626] cursor-pointer"
                            title="Delete category"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

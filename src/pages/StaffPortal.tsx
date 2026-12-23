import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  BadgeIndianRupee,
  Building2,
  Check,
  CreditCard,
  Edit3,
  Headphones,
  Lock,
  LogOut,
  Menu,
  Moon,
  Package,
  PackageCheck,
  Plus,
  Scissors,
  Send,
  ShieldCheck,
  Sun,
  UserCheck,
  X,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { SmartImage } from '../components/SmartImage';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { formatINR } from '../lib/format';
import type {
  Category,
  MonthlyStaffReport,
  PermissionKey,
  Product,
  StaffMember,
  SupplierRecord,
  UserProfile,
} from '../shared/types';
import { AdminParcelManagement } from './admin/AdminParcelManagement';
import { AdminProductEditor } from './admin/AdminProductEditor';
import { AdminReturnManagement } from './admin/AdminReturnManagement';
import { AdminStitchingManagement } from './admin/AdminStitchingManagement';
import { AdminSupportManagement } from './admin/AdminSupportManagement';
import { PaymentManagerPanel } from './staff/PaymentManagerPanel';
import { TailorDesignStudio } from './staff/TailorDesignStudio';

type StaffModuleId =
  | 'overview'
  | 'products'
  | 'add_product'
  | 'suppliers'
  | 'stitching'
  | 'tailor_designs'
  | 'payments'
  | 'parcels'
  | 'return_pickups'
  | 'support'
  | 'returns_support'
  | 'my_salary';

const ROLE_LABELS: Record<string, string> = {
  product_manager: 'Product Manager',
  stitching_manager: 'Stitching Manager',
  payment_manager: 'Payment Manager',
  parcel_manager: 'Parcel Manager',
  customer_support_manager: 'Customer Support Manager',
  tailor: 'Master Tailor',
  packer: 'Packer & Dispatch',
  manager: 'Store Manager',
  support: 'Support Associate',
  other: 'Staff Member',
};

export function StaffPortal() {
  const { staffUser, staffToken, setStaffAuth, theme, toggleTheme, route, navigate, goBack, refreshStorefront } =
    useStore();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [staffProfile, setStaffProfile] = useState<StaffMember | null>(null);
  const [salaryReport, setSalaryReport] = useState<MonthlyStaffReport | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  const [supName, setSupName] = useState('');
  const [supPerson, setSupPerson] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supAddress, setSupAddress] = useState('');
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const mainScrollRef = useRef<HTMLElement | null>(null);

  const perms = useMemo(() => new Set<PermissionKey>(staffUser?.permissions || []), [staffUser]);
  const hasAny = useCallback(
    (keys: PermissionKey[]) => keys.some((k) => perms.has(k)),
    [perms]
  );

  const canProducts = hasAny(['products.create', 'products.edit', 'products.submit_approval', 'products.publish']);
  const canSuppliers = hasAny(['suppliers.manage', 'products.create', 'products.edit']);
  const canStitching = hasAny([
    'stitching.view',
    'stitching.assign_tailor',
    'stitching.update_charges',
    'stitching.update_progress',
    'stitching.report_problem',
  ]);
  const canPayments = hasAny([
    'payments.view',
    'payments.supplier_records',
    'payments.tailor_records',
    'payments.view_refunds',
    'payments.authorize_refund',
    'payments.reports',
    'payments.record_transactions',
  ]);
  const canParcels = hasAny([
    'parcels.view',
    'parcels.create',
    'parcels.assign_driver',
    'parcels.dispatch',
    'parcels.update_status',
  ]);
  const canReturnPickups = perms.has('parcels.return_pickups');
  const canSupport = hasAny([
    'support.view_queries',
    'support.respond_queries',
    'support.cancellations',
    'support.escalate_refunds',
  ]);
  const canSupportReturns = hasAny(['support.review_returns', 'support.escalate_refunds']);

  const canTailorStudio =
    perms.has('tailor.manage_own_designs') ||
    staffUser?.jobRole === 'tailor' ||
    canStitching ||
    canProducts;

  const navItems = useMemo(() => {
    const list: Array<{ id: StaffModuleId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
      { id: 'overview', label: 'My Workspace', icon: UserCheck },
    ];
    if (canProducts) {
      list.push({ id: 'products', label: 'Product Catalog', icon: Package });
      if (hasAny(['products.create', 'products.edit'])) {
        list.push({ id: 'add_product', label: 'Upload / Submit Dress', icon: Plus });
      }
    }
    if (canSuppliers) {
      list.push({ id: 'suppliers', label: 'Suppliers Directory', icon: Building2 });
    }
    if (canStitching) {
      list.push({ id: 'stitching', label: 'Stitching Orders', icon: Scissors });
    }
    if (canTailorStudio) {
      list.push({ id: 'tailor_designs', label: 'My Dress Designs', icon: Scissors });
    }
    if (canPayments) {
      list.push({ id: 'payments', label: 'Payments & Payables', icon: CreditCard });
    }
    if (canParcels) {
      list.push({ id: 'parcels', label: 'Parcel Dispatch', icon: PackageCheck });
    }
    if (canReturnPickups) {
      list.push({ id: 'return_pickups', label: 'Return Pickups', icon: ArrowLeftRight });
    }
    if (canSupport) {
      list.push({ id: 'support', label: 'Customer Support', icon: Headphones });
    }
    if (canSupportReturns) {
      list.push({ id: 'returns_support', label: 'Return Requests Review', icon: ArrowLeftRight });
    }
    list.push({ id: 'my_salary', label: 'My Salary & Stats', icon: BadgeIndianRupee });
    return list;
  }, [
    canProducts,
    canSuppliers,
    canStitching,
    canTailorStudio,
    canPayments,
    canParcels,
    canReturnPickups,
    canSupport,
    canSupportReturns,
    hasAny,
  ]);

  // URL-based sub-route enforcement under /staff/<module>
  const pathPart = route.split('?')[0].replace(/\/+$/, '');
  const subSlug = pathPart.startsWith('/staff/') ? pathPart.slice('/staff/'.length) : '';
  const requestedModule = (subSlug || 'overview') as StaffModuleId;

  const isModuleAuthorized = useMemo(() => {
    if (!staffUser) return true;
    if (requestedModule === 'overview' || requestedModule === 'my_salary') return true;
    return navItems.some((item) => item.id === requestedModule);
  }, [staffUser, requestedModule, navItems]);

  const activeNav: StaffModuleId = isModuleAuthorized ? requestedModule : 'overview';

  const selectModule = (mod: StaffModuleId) => {
    setMobileNavOpen(false);
    mainScrollRef.current?.scrollTo({ top: 0 });
    navigate(mod === 'overview' ? '/staff' : `/staff/${mod}`);
  };

  const loadWorkspaceData = useCallback(async () => {
    if (!staffToken) return;
    try {
      const salRes = await apiRequest<{ staff: StaffMember; report: MonthlyStaffReport | null }>(
        '/api/staff/my-salary',
        { token: staffToken }
      );
      setStaffProfile(salRes.staff);
      setSalaryReport(salRes.report);

      if (canProducts) {
        const [prRes, catRes] = await Promise.all([
          apiRequest<{ products: Product[] }>('/api/admin/products', { token: staffToken }),
          apiRequest<{ categories: Array<Record<string, unknown>> }>('/api/admin/categories', {
            token: staffToken,
          }),
        ]);
        setProducts(prRes.products);
        setCategories(
          catRes.categories.map((c) => ({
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
      }
      if (canSuppliers) {
        const supRes = await apiRequest<{ suppliers: SupplierRecord[] }>('/api/admin/suppliers', {
          token: staffToken,
        });
        setSuppliers(supRes.suppliers);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to refresh employee workspace.');
    }
  }, [staffToken, canProducts, canSuppliers]);

  useEffect(() => {
    if (staffToken) {
      loadWorkspaceData();
    }
  }, [staffToken, loadWorkspaceData]);

  const handleStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile; staff: StaffMember }>(
        '/api/auth/staff/login',
        {
          method: 'POST',
          body: { identifier: identifier.trim(), password },
        }
      );
      setStaffAuth(res.user, res.token);
      setStaffProfile(res.staff);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Staff sign in failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  if (!staffUser || !staffToken) {
    return (
      <div className="min-h-dvh py-6 flex items-center justify-center bg-[#FAF9F7] dark:bg-[#0E0E10] px-4">
        <div className="w-full max-w-md p-5 sm:p-8 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-6">
          <div className="space-y-3">
            <BrandLogo variant="simplified" imgClassName="h-8" showTagline taglineClassName="mt-1 text-[8.5px] font-semibold tracking-[0.2em]" />
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E]">
                <ShieldCheck className="w-4 h-4" />
                <span>ZENZE Employee Portal</span>
              </div>
              <h1 className="font-display text-3xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Staff Sign In
              </h1>
              <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                Sign in with your assigned ZENZE Staff ID (e.g. ZKS-0001) or registered employee email.
              </p>
            </div>
          </div>

          {authError && (
            <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs">
              {authError}
            </div>
          )}

          <form onSubmit={handleStaffLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium mb-1">Staff ID or Registered Email</label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="ZKS-0001 or manager@zenze.fashion"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter employee password"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-3 px-4 text-sm font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] dark:hover:bg-[#C43E52] dark:hover:text-white rounded-lg cursor-pointer disabled:opacity-50"
            >
              {authLoading ? 'Signing In...' : 'Enter Staff Dashboard'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen supports-[height:100dvh]:h-dvh overflow-hidden flex bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE]">
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Staff Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 h-screen supports-[height:100dvh]:h-dvh w-[min(17rem,85vw)] md:w-64 shrink-0 border-r border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#141417] flex flex-col overflow-hidden transform transition-transform md:static md:h-full md:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 shrink-0 px-5 border-b border-[#E8E4DC] dark:border-[#27272C] flex items-center justify-between">
          <div className="space-y-0.5">
            <BrandLogo variant="simplified" imgClassName="h-6" />
            <div className="text-[10px] font-mono-tabular text-[#8C1D2F] dark:text-[#E06D7E]">
              {staffUser.staffCode || 'STAFF'} · {ROLE_LABELS[staffUser.jobRole || ''] || 'Staff'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="md:hidden p-1 rounded hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain p-3 space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'add_product') setEditingProduct(null);
                  selectModule(item.id);
                }}
                className={`w-full min-h-[40px] flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors text-left cursor-pointer ${
                  active
                    ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
                    : 'text-[#57544F] dark:text-[#A39F97] hover:bg-[#F2EFE9] dark:hover:bg-[#1E1E24]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="shrink-0 p-3 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-2">
          <div className="px-2">
            <div className="text-xs font-medium truncate">{staffUser.name}</div>
            <div className="text-[11px] text-[#6B6862] truncate">{staffUser.email}</div>
          </div>
          <button
            type="button"
            onClick={() => setStaffAuth(null, null)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-lg hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 min-h-0 h-full flex flex-col overflow-hidden">
        <header className="h-16 shrink-0 sticky top-0 z-20 px-3 sm:px-6 border-b border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#141417] flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 text-xs text-[#6B6862] min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open staff menu"
              className="md:hidden min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-md hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] text-[#141413] dark:text-[#F5F3EE]"
            >
              <Menu className="w-4 h-4" />
            </button>
            {activeNav !== 'overview' && (
              <button
                type="button"
                onClick={() => {
                  if (activeNav === 'add_product') setEditingProduct(null);
                  goBack('/staff');
                }}
                aria-label="Back to previous staff page"
                className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#1B1B20] text-[#141413] dark:text-[#F5F3EE] hover:bg-[#141413] hover:text-white dark:hover:bg-[#F5F3EE] dark:hover:text-[#141413] text-xs font-medium shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Back</span>
              </button>
            )}
            <span className="truncate">
              <span className="hidden sm:inline">Employee Portal / </span>
              <strong className="text-[#141413] dark:text-[#F5F3EE]">
                {ROLE_LABELS[staffUser.jobRole || ''] || 'Staff'}
              </strong>
            </span>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-md hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
        </header>

        <main ref={mainScrollRef} className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain">
          <div className="p-4 sm:p-6 lg:p-8 max-w-6xl 2xl:max-w-7xl mx-auto w-full space-y-6">
            {actionMessage && (
              <div className="p-3 rounded-lg bg-[#DCFCE7] dark:bg-[#14532D]/40 text-[#166534] dark:text-[#BBF7D0] text-xs flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" />
                <span>{actionMessage}</span>
              </div>
            )}
            {actionError && (
              <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs">
                {actionError}
              </div>
            )}

            {!isModuleAuthorized ? (
              <div className="p-8 rounded-xl border border-[#DC2626]/35 bg-[#FFFFFF] dark:bg-[#16161A] space-y-3 text-center max-w-lg mx-auto">
                <Lock className="w-8 h-8 text-[#DC2626] mx-auto" />
                <h2 className="font-display text-xl font-semibold">Access Restricted</h2>
                <p className="text-xs text-[#6B6862]">
                  Your current role ({ROLE_LABELS[staffUser.jobRole || ''] || 'Staff'}) is not authorized to open this module.
                </p>
                <button
                  type="button"
                  onClick={() => selectModule('overview')}
                  className="px-4 py-2 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer"
                >
                  Return to My Workspace
                </button>
              </div>
            ) : (
              <>
                {activeNav === 'overview' && (
                  <div className="space-y-6">
                    <div>
                      <h2 className="font-display text-2xl font-semibold">
                        Welcome, {staffUser.name}
                      </h2>
                      <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                        Staff ID: <span className="font-mono-tabular font-semibold">{staffUser.staffCode}</span> · Role:{' '}
                        <strong>{ROLE_LABELS[staffUser.jobRole || ''] || staffUser.jobRole}</strong>
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
                        <p className="text-[11px] text-[#6B6862]">Authorized Modules</p>
                        <p className="text-lg font-semibold font-mono-tabular mt-1">
                          {navItems.length - 2}
                        </p>
                      </div>
                      <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
                        <p className="text-[11px] text-[#6B6862]">Active Permissions</p>
                        <p className="text-lg font-semibold font-mono-tabular mt-1">
                          {(staffUser.permissions || []).length}
                        </p>
                      </div>
                      <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
                        <p className="text-[11px] text-[#6B6862]">Month Payable Salary</p>
                        <p className="text-lg font-semibold font-mono-tabular mt-1">
                          {formatINR(salaryReport?.finalPayableAmount || staffProfile?.monthlySalary || 0)}
                        </p>
                      </div>
                    </div>

                    <div className="p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-3">
                      <h3 className="text-sm font-semibold">Quick Launch Authorized Tools</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {navItems
                          .filter((n) => n.id !== 'overview')
                          .map((item) => {
                            const Icon = item.icon;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => selectModule(item.id)}
                                className="p-4 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] hover:border-[#8C1D2F] text-left flex items-center gap-3 cursor-pointer"
                              >
                                <Icon className="w-4 h-4 text-[#8C1D2F] shrink-0" />
                                <span className="text-xs font-medium">{item.label}</span>
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  </div>
                )}

                {activeNav === 'products' && canProducts && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="font-display text-2xl font-semibold">Product Catalog & Approvals</h2>
                        <p className="text-xs text-[#6B6862]">
                          Manage dress listings, costing, variants, and submit items for Main Admin publishing approval.
                        </p>
                      </div>
                      {hasAny(['products.create']) && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProduct(null);
                            selectModule('add_product');
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#8C1D2F] text-white rounded-md cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Upload New Dress</span>
                        </button>
                      )}
                    </div>

                    <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-x-auto">
                      <table className="w-full min-w-[600px] text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                            <th className="py-2 pr-3">Dress</th>
                            <th className="py-2 pr-3">Cost</th>
                            <th className="py-2 pr-3">Selling Price</th>
                            <th className="py-2 pr-3">Approval Status</th>
                            <th className="py-2 pr-3">Live</th>
                            <th className="py-2 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
                          {products.map((p) => {
                            const st = p.approvalStatus || 'approved';
                            return (
                              <tr key={p.id}>
                                <td className="py-3 pr-3">
                                  <div className="flex items-center gap-3">
                                    <div className="w-10 h-12 rounded overflow-hidden bg-[#EFECE6] shrink-0">
                                      <SmartImage
                                        src={p.variants[0]?.images[0] || p.primaryImages[0]}
                                        alt={p.name}
                                        className="w-full h-full object-cover"
                                      />
                                    </div>
                                    <div>
                                      <div className="font-semibold">{p.name}</div>
                                      <div className="text-[11px] text-[#6B6862] font-mono-tabular">
                                        {p.productCode} · {p.categoryName}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3 pr-3 font-mono-tabular">
                                  {formatINR(p.adminPricing?.internalTotalCost || 0)}
                                </td>
                                <td className="py-3 pr-3 font-mono-tabular font-semibold">
                                  {formatINR(p.adminPricing?.sellingPrice || 0)}
                                </td>
                                <td className="py-3 pr-3">
                                  <span
                                    className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                                      st === 'approved'
                                        ? 'bg-[#DCFCE7] text-[#166534]'
                                        : st === 'rejected'
                                          ? 'bg-[#FEE2E2] text-[#991B1B]'
                                          : 'bg-[#FEF3C7] text-[#92400E]'
                                    }`}
                                  >
                                    {st.replace(/_/g, ' ')}
                                  </span>
                                  {p.approvalNotes && (
                                    <div className="text-[10px] text-[#6B6862] mt-0.5">{p.approvalNotes}</div>
                                  )}
                                </td>
                                <td className="py-3 pr-3">
                                  {p.isPublished ? 'Published' : 'Draft / Pending'}
                                </td>
                                <td className="py-3 text-right space-x-2">
                                  {hasAny(['products.edit']) && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingProduct(p);
                                        selectModule('add_product');
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E8E4DC] dark:border-[#27272C] rounded cursor-pointer"
                                    >
                                      <Edit3 className="w-3 h-3" />
                                      <span>Edit</span>
                                    </button>
                                  )}
                                  {perms.has('products.submit_approval') && st !== 'approved' && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        setActionError(null);
                                        try {
                                          await apiRequest(`/api/admin/products/${p.id}/submit-approval`, {
                                            method: 'POST',
                                            token: staffToken,
                                            body: { notes: 'Submitted for Main Admin review.' },
                                          });
                                          setActionMessage(`Submitted "${p.name}" for Main Admin approval.`);
                                          await loadWorkspaceData();
                                        } catch (err) {
                                          setActionError(err instanceof Error ? err.message : 'Submit failed.');
                                        }
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#141413] text-white rounded cursor-pointer"
                                    >
                                      <Send className="w-3 h-3" />
                                      <span>Submit</span>
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {activeNav === 'add_product' && canProducts && (
                  <AdminProductEditor
                    adminToken={staffToken}
                    categories={categories}
                    initialProduct={editingProduct}
                    staffMode={{
                      canPublish: perms.has('products.publish'),
                      canSubmitApproval: perms.has('products.submit_approval'),
                    }}
                    onSaved={async () => {
                      await Promise.all([loadWorkspaceData(), refreshStorefront()]);
                      setActionMessage('Product saved and queued for Main Admin review.');
                      setEditingProduct(null);
                      selectModule('products');
                    }}
                    onCancel={() => {
                      setEditingProduct(null);
                      selectModule('products');
                    }}
                  />
                )}

                {activeNav === 'suppliers' && canSuppliers && (
                  <div className="space-y-6">
                    <div>
                      <h2 className="font-display text-2xl font-semibold">Supplier & Vendor Directory</h2>
                      <p className="text-xs text-[#6B6862]">
                        Maintain verified fabric mills and boutique dress suppliers for catalog procurement.
                      </p>
                    </div>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setActionError(null);
                        try {
                          await apiRequest('/api/admin/suppliers', {
                            method: 'POST',
                            token: staffToken,
                            body: {
                              name: supName,
                              contactPerson: supPerson,
                              phone: supPhone,
                              email: supEmail,
                              address: supAddress,
                            },
                          });
                          setSupName('');
                          setSupPerson('');
                          setSupPhone('');
                          setSupEmail('');
                          setSupAddress('');
                          setActionMessage('Supplier added to directory.');
                          await loadWorkspaceData();
                        } catch (err) {
                          setActionError(err instanceof Error ? err.message : 'Unable to save supplier.');
                        }
                      }}
                      className="p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] grid grid-cols-1 sm:grid-cols-3 gap-3"
                    >
                      <input
                        type="text"
                        required
                        value={supName}
                        onChange={(e) => setSupName(e.target.value)}
                        placeholder="Supplier / Boutique Name"
                        className="px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                      />
                      <input
                        type="text"
                        value={supPerson}
                        onChange={(e) => setSupPerson(e.target.value)}
                        placeholder="Contact Person"
                        className="px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                      />
                      <input
                        type="text"
                        value={supPhone}
                        onChange={(e) => setSupPhone(e.target.value)}
                        placeholder="Phone Number"
                        className="px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                      />
                      <input
                        type="email"
                        value={supEmail}
                        onChange={(e) => setSupEmail(e.target.value)}
                        placeholder="Email"
                        className="px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                      />
                      <input
                        type="text"
                        value={supAddress}
                        onChange={(e) => setSupAddress(e.target.value)}
                        placeholder="City / Address"
                        className="px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 text-xs font-medium bg-[#8C1D2F] text-white rounded-lg cursor-pointer"
                      >
                        Add Supplier
                      </button>
                    </form>

                    <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-x-auto">
                      <table className="w-full min-w-[500px] text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                            <th className="py-2 pr-3">Supplier</th>
                            <th className="py-2 pr-3">Contact</th>
                            <th className="py-2 pr-3">Phone</th>
                            <th className="py-2">Address</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
                          {suppliers.map((s) => (
                            <tr key={s.id}>
                              <td className="py-2.5 pr-3 font-medium">{s.name}</td>
                              <td className="py-2.5 pr-3">{s.contactPerson || '—'}</td>
                              <td className="py-2.5 pr-3 font-mono-tabular">{s.phone || '—'}</td>
                              <td className="py-2.5 text-[#6B6862]">{s.address || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {activeNav === 'stitching' && canStitching && (
                  <AdminStitchingManagement
                    token={staffToken}
                    canAssignTailor={perms.has('stitching.assign_tailor')}
                    canUpdateCharges={perms.has('stitching.update_charges')}
                    canUpdateProgress={perms.has('stitching.update_progress')}
                    canReportProblem={perms.has('stitching.report_problem')}
                  />
                )}

                {activeNav === 'tailor_designs' && canTailorStudio && (
                  <TailorDesignStudio
                    token={staffToken}
                    tailorName={staffProfile?.fullName || staffUser.name}
                    onDataUpdated={async () => {
                      await Promise.all([loadWorkspaceData(), refreshStorefront()]);
                    }}
                  />
                )}

                {activeNav === 'payments' && canPayments && (
                  <PaymentManagerPanel
                    token={staffToken}
                    canViewPayments={perms.has('payments.view')}
                    canManagePayables={hasAny([
                      'payments.supplier_records',
                      'payments.tailor_records',
                      'payments.record_transactions',
                    ])}
                    canViewRefunds={perms.has('payments.view_refunds') || perms.has('payments.authorize_refund')}
                    canAuthorizeRefund={perms.has('payments.authorize_refund')}
                    canViewReports={perms.has('payments.reports')}
                    onDataUpdated={loadWorkspaceData}
                  />
                )}

                {activeNav === 'parcels' && canParcels && (
                  <AdminParcelManagement adminToken={staffToken} mode="parcels" />
                )}

                {activeNav === 'return_pickups' && canReturnPickups && (
                  <AdminReturnManagement
                    adminToken={staffToken}
                    canReview={false}
                    canManagePickup={true}
                    canInspect={true}
                    canAuthorizeRefund={perms.has('payments.authorize_refund')}
                    canEscalateRefund={false}
                    onDataUpdated={loadWorkspaceData}
                  />
                )}

                {activeNav === 'support' && canSupport && (
                  <AdminSupportManagement
                    token={staffToken}
                    canRespond={perms.has('support.respond_queries')}
                    canCancelOrder={perms.has('support.cancellations')}
                    canEscalate={perms.has('support.escalate_refunds')}
                  />
                )}

                {activeNav === 'returns_support' && canSupportReturns && (
                  <AdminReturnManagement
                    adminToken={staffToken}
                    canReview={perms.has('support.review_returns')}
                    canManagePickup={false}
                    canInspect={false}
                    canAuthorizeRefund={perms.has('payments.authorize_refund')}
                    canEscalateRefund={perms.has('support.escalate_refunds')}
                    onDataUpdated={loadWorkspaceData}
                  />
                )}

                {activeNav === 'my_salary' && (
                  <div className="space-y-6">
                    <div>
                      <h2 className="font-display text-2xl font-semibold">My Profile & Monthly Salary</h2>
                      <p className="text-xs text-[#6B6862]">
                        Personal compensation breakdown scoped exclusively to your Staff ID ({staffUser.staffCode}).
                      </p>
                    </div>
                    <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
                      <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
                        <p className="text-[11px] text-[#6B6862]">Base / Monthly Pay</p>
                        <p className="text-lg font-semibold font-mono-tabular mt-1">
                          {formatINR(salaryReport?.baseEarnings || staffProfile?.monthlySalary || 0)}
                        </p>
                      </div>
                      <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
                        <p className="text-[11px] text-[#6B6862]">Bonuses / Incentives</p>
                        <p className="text-lg font-semibold font-mono-tabular mt-1 text-[#16A34A]">
                          {formatINR(
                            (salaryReport?.totalBonuses || 0) +
                              (salaryReport?.returnPickupEarnings || 0)
                          )}
                        </p>
                      </div>
                      <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
                        <p className="text-[11px] text-[#6B6862]">Paid This Month</p>
                        <p className="text-lg font-semibold font-mono-tabular mt-1">
                          {formatINR(salaryReport?.previouslyPaidAmount || 0)}
                        </p>
                      </div>
                      <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
                        <p className="text-[11px] text-[#6B6862]">Remaining Payable</p>
                        <p className="text-lg font-semibold font-mono-tabular mt-1 text-[#8C1D2F]">
                          {formatINR(salaryReport?.remainingSalary || 0)}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

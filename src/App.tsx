import React, { useEffect, useState } from 'react';
import { Plus, ShoppingBag, X } from 'lucide-react';
import { CustomerAuthModal } from './components/CustomerAuthModal';
import { CustomerFooter } from './components/CustomerFooter';
import { CustomerHeader } from './components/CustomerHeader';
import { InnerPageBackBar } from './components/InnerPageBackBar';
import { MobileBottomNav } from './components/MobileBottomNav';
import { StoreProvider, useStore } from './context/StoreContext';
import { AdminPanel } from './pages/admin/AdminPanel';
import { AboutPage } from './pages/AboutPage';
import { CartCheckoutPage } from './pages/CartCheckoutPage';
import { ContactPage } from './pages/ContactPage';
import { CustomerAccountOrdersPage } from './pages/CustomerAccountOrdersPage';
import { CustomerPortalPage } from './pages/CustomerPortalPage';
import { GamesTasksPage } from './pages/GamesTasksPage';
import { GirlsCategoryPage } from './pages/GirlsCategoryPage';
import { IntroLandingPage } from './pages/IntroLandingPage';
import { MeasurementFormPage } from './pages/MeasurementFormPage';
import { MensFashionPage } from './pages/MensFashionPage';
import { PreRequestDressesPage } from './pages/PreRequestDressesPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { ShopPage } from './pages/ShopPage';
import { StitchMyDressPage } from './pages/StitchMyDressPage';
import { StyleSelectionPage } from './pages/StyleSelectionPage';
import { WomensFashionLandingPage } from './pages/WomensFashionLandingPage';
import { WomensInstantPage } from './pages/WomensInstantPage';

function ToastBanner({ toast }: { toast: string | null }) {
  if (!toast) return null;
  return (
    <div className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-4 right-4 sm:left-auto sm:right-5 sm:max-w-sm z-50 px-4 py-2.5 rounded-lg bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] text-xs font-medium shadow-lg break-words">
      {toast}
    </div>
  );
}

function isProtectedCustomerRoute(path: string): boolean {
  return path === '/account' || path === '/orders' || path === '/wishlist' || path === '/checkout';
}

function sanitizePostLoginTarget(searchQuery: string, currentPath?: string): string {
  try {
    const raw = new URLSearchParams(searchQuery).get('redirect') || '';
    if (
      raw.startsWith('/') &&
      !raw.startsWith('//') &&
      !raw.startsWith('/admin') &&
      !raw.startsWith('/login') &&
      !raw.startsWith('/register') &&
      !raw.startsWith('/customer/login') &&
      !raw.startsWith('/customer/register')
    ) {
      return raw;
    }
  } catch {
    // ignore malformed query
  }
  if (currentPath === '/customer/login' || currentPath === '/customer/register') {
    return '/customer';
  }
  return '/style-select';
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected display error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('ZENZE UI ErrorBoundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-6 sm:p-8 text-center space-y-4">
            <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8C1D2F] dark:text-[#E06D7E]">
              ZENZE Notice
            </div>
            <h1 className="font-display text-2xl font-semibold">Unable to Load This Page</h1>
            <p className="text-xs text-[#6B6862] dark:text-[#A39F97] break-words">
              {this.state.errorMessage}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, errorMessage: '' });
                  if (window.history.length > 1) {
                    window.history.back();
                  } else {
                    window.location.assign('/');
                  }
                }}
                className="px-4 py-2 text-xs font-semibold border border-[#E8E4DC] dark:border-[#27272C] rounded-lg cursor-pointer"
              >
                Go Back
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 text-xs font-semibold bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer"
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function NotFoundPage({ path }: { path: string }) {
  const { goBack, navigate } = useStore();
  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-20 text-center space-y-4">
      <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8C1D2F] dark:text-[#E06D7E]">
        404 · Page Not Found
      </div>
      <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
        We Couldn&apos;t Find That Page
      </h1>
      <p className="text-sm text-[#6B6862] dark:text-[#A39F97] break-words">
        The link <span className="font-mono-tabular">{path}</span> does not match any active ZENZE page.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <button
          type="button"
          onClick={() => goBack('/style-select')}
          className="px-5 py-2.5 text-xs font-semibold border border-[#E8E4DC] dark:border-[#27272C] rounded-lg cursor-pointer"
        >
          Go Back
        </button>
        <button
          type="button"
          onClick={() => navigate('/style-select')}
          className="px-5 py-2.5 text-xs font-semibold bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer"
        >
          Go to Homepage
        </button>
      </div>
    </div>
  );
}

function RouterView() {
  const {
    route,
    toast,
    customerUser,
    customerToken,
    authSessionChecked,
    navigate,
    preferredStyleHint,
    duplicateCartNotice,
    dismissDuplicateCartNotice,
    incrementDuplicateCartItem,
  } = useStore();
  const [pathOnly = '/', searchQuery = ''] = (route || '/').split('?');
  const path = pathOnly.length > 1 ? pathOnly.replace(/\/+$/, '') || '/' : pathOnly || '/';

  const isPortalOrUtility =
    path === '/admin' ||
    path.startsWith('/admin/') ||
    path.startsWith('/measurements/');

  const hasCustomerResetToken = (() => {
    try {
      return Boolean(new URLSearchParams(searchQuery).get('customerResetToken'));
    } catch {
      return false;
    }
  })();

  const isCustomerAuthenticated = Boolean(customerUser && customerToken);
  const needsLoginRedirect =
    !isPortalOrUtility && authSessionChecked && !isCustomerAuthenticated && isProtectedCustomerRoute(path);
  const needsPostAuthRedirect =
    !isPortalOrUtility &&
    authSessionChecked &&
    isCustomerAuthenticated &&
    !hasCustomerResetToken &&
    (path === '/login' || path === '/register' || path === '/customer/login' || path === '/customer/register');

  useEffect(() => {
    if (needsLoginRedirect) {
      navigate(`/login?redirect=${encodeURIComponent(route)}`, { replace: true });
    } else if (needsPostAuthRedirect) {
      navigate(sanitizePostLoginTarget(searchQuery, path), { replace: true });
    }
  }, [needsLoginRedirect, needsPostAuthRedirect, navigate, path, route, searchQuery]);

  // Separate Admin Portal (/admin) — never modified or intercepted by customer flow
  if (path === '/admin' || path.startsWith('/admin/')) {
    return (
      <>
        <AdminPanel />
        <ToastBanner toast={toast} />
      </>
    );
  }

  // Standalone game routes are disabled — games launch internally via Cart → ZENZE UNLOCK

  // Dedicated measurement intake links bypass customer entry flow
  if (path.startsWith('/measurements/')) {
    const orderNumber = decodeURIComponent(path.slice('/measurements/'.length));
    return (
      <div className="min-h-screen flex flex-col bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] overflow-x-clip">
        <CustomerHeader />
        <main className="flex-1 min-w-0">
          <InnerPageBackBar />
          <MeasurementFormPage orderNumber={orderNumber} />
        </main>
        <CustomerFooter />
        <ToastBanner toast={toast} />
      </div>
    );
  }

  // Wait for initial cookie session hydration so logged-in refreshes never flash intro or login redirects
  if (!authSessionChecked || needsLoginRedirect || needsPostAuthRedirect) {
    return (
      <div className="min-h-[100dvh] bg-[#0B0B0D] text-[#FAF9F7] flex items-center justify-center">
        <div className="text-xs font-medium tracking-[0.26em] uppercase text-[#C9C2B6]">ZENZE</div>
      </div>
    );
  }

  // Step 1: New / unauthenticated visitor opening root URL sees ZENZE Introduction Page first
  if (path === '/' && !isCustomerAuthenticated) {
    return (
      <>
        <IntroLandingPage />
        <ToastBanner toast={toast} />
      </>
    );
  }

  // Step 2: Dedicated Registration / Login Page (/login, /register, or signed-out /customer)
  if (path === '/login' || path === '/register' || ((path === '/customer' || path.startsWith('/customer/')) && !isCustomerAuthenticated)) {
    return (
      <>
        <CustomerPortalPage
          initialAuthMode={path === '/register' || path === '/customer/register' ? 'register' : 'login'}
        />
        <ToastBanner toast={toast} />
      </>
    );
  }

  // Step 3: Existing ZENZE Website
  let content: React.ReactNode = <NotFoundPage path={path} />;
  if (path === '/' || path === '/style-select') {
    content = <StyleSelectionPage />;
  } else if (path === '/mens') {
    content = <MensFashionPage />;
  } else if (path === '/womens' || path === '/girls') {
    content = <WomensFashionLandingPage />;
  } else if (path === '/womens/instant' || path === '/girls/instant') {
    content = <WomensInstantPage />;
  } else if (path === '/womens/stitch' || path === '/girls/stitch') {
    content = <StitchMyDressPage />;
  } else if (path.startsWith('/girls/category/') || path.startsWith('/womens/category/')) {
    const prefix = path.startsWith('/girls/category/') ? '/girls/category/' : '/womens/category/';
    const slug = decodeURIComponent(path.slice(prefix.length));
    content = <GirlsCategoryPage slug={slug} />;
  } else if (path === '/about') {
    content = <AboutPage />;
  } else if (path === '/contact' || path === '/support') {
    content = <ContactPage />;
  } else if (path === '/shop') {
    content = <ShopPage mode="shop" />;
  } else if (path === '/explore' || path === '/categories') {
    content = <ShopPage mode="explore" />;
  } else if (path === '/new-in' || path === '/new-arrivals') {
    content = <ShopPage mode="explore" />;
  } else if (path === '/pre-request' || path === '/pre-request-dresses') {
    content = <PreRequestDressesPage />;
  } else if (path === '/zenze-unlock' || path === '/games-tasks') {
    content = <GamesTasksPage />;
  } else if (path.startsWith('/product/')) {
    const slug = decodeURIComponent(path.slice('/product/'.length));
    content = <ProductDetailPage slug={slug} />;
  } else if (path === '/cart' || path === '/checkout') {
    content = <CartCheckoutPage />;
  } else if (path === '/wishlist') {
    content = <CustomerAccountOrdersPage view="wishlist" />;
  } else if (path === '/orders') {
    content = <CustomerAccountOrdersPage view="orders" />;
  } else if (path === '/account') {
    content = <CustomerAccountOrdersPage view="account" />;
  } else if (path === '/customer' || path.startsWith('/customer/')) {
    content = <CustomerPortalPage />;
  }

  const isInitialStyleSelectScreen = path === '/' || path === '/style-select';
  const hasSelectedDepartment =
    preferredStyleHint === 'Mens' ||
    preferredStyleHint === 'Womens' ||
    customerUser?.preferredFashionSection === 'Mens' ||
    customerUser?.preferredFashionSection === 'Womens';
  const showBottomNav =
    isCustomerAuthenticated && hasSelectedDepartment && !isInitialStyleSelectScreen;

  return (
    <div
      className={`min-h-screen flex flex-col bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] overflow-x-clip ${
        showBottomNav ? 'pb-[calc(4.5rem+env(safe-area-inset-bottom))]' : ''
      }`}
    >
      <CustomerHeader />
      <main className="flex-1 min-w-0">
        <InnerPageBackBar />
        {content}
      </main>
      <CustomerFooter />
      {showBottomNav && <MobileBottomNav />}
      <CustomerAuthModal />
      {duplicateCartNotice && (
        <div
          role="status"
          aria-live="polite"
          data-testid="duplicate-cart-notice"
          className={`fixed left-3 right-3 sm:left-auto sm:right-5 sm:w-[360px] z-50 rounded-xl bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE] border-2 border-[#C6A769] shadow-2xl p-4 space-y-3 ${
            showBottomNav ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))]' : 'bottom-5'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-full bg-[#8C1D2F]/12 text-[#8C1D2F] dark:text-[#E06D7E] flex items-center justify-center shrink-0 mt-0.5">
                <ShoppingBag className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold leading-snug">
                  You already have this dress in your cart!
                </p>
                <p className="text-xs text-[#6B6862] dark:text-[#A39F97] mt-0.5 leading-snug">
                  Want more? Press +1 to increase the quantity.
                </p>
                <p className="text-[11px] font-mono-tabular text-[#8E8980] mt-1 truncate">
                  {duplicateCartNotice.productName}
                  {duplicateCartNotice.colorName ? ` · ${duplicateCartNotice.colorName}` : ''}
                  {duplicateCartNotice.sizeCode ? ` · Size ${duplicateCartNotice.sizeCode}` : ''}
                  {` · Qty ${duplicateCartNotice.quantity}`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissDuplicateCartNotice}
              aria-label="Close message"
              className="p-1 text-[#6B6862] hover:text-[#141413] dark:text-[#A39F97] dark:hover:text-[#F5F3EE] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={incrementDuplicateCartItem}
              data-testid="duplicate-cart-plus-one-btn"
              className="flex-1 min-h-[40px] px-4 py-2 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+1</span>
            </button>
            <button
              type="button"
              onClick={() => {
                dismissDuplicateCartNotice();
                navigate('/cart');
              }}
              data-testid="duplicate-cart-view-btn"
              className="flex-1 min-h-[40px] px-4 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#2E2E35] bg-[#FAF9F7] dark:bg-[#0E0E10] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer"
            >
              View Cart
            </button>
          </div>
        </div>
      )}
      {toast && !duplicateCartNotice && (
        <div
          className={`fixed left-4 right-4 sm:left-auto sm:right-5 sm:max-w-sm z-50 px-4 py-2.5 rounded-lg bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] text-xs font-medium shadow-lg break-words ${
            showBottomNav ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))]' : 'bottom-5'
          }`}
        >
          {toast}
        </div>
      )}
    </div>
  );
}

function GmpQuotaBanner() {
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  if (!quotaExceeded) return null;
  return (
    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <StoreProvider>
        <GmpQuotaBanner />
        <RouterView />
      </StoreProvider>
    </AppErrorBoundary>
  );
}

import React, { useEffect } from 'react';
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
import { DriverPickupDashboard } from './pages/DriverPickupDashboard';
import { GamesTasksPage } from './pages/GamesTasksPage';
import { GirlsCategoryPage } from './pages/GirlsCategoryPage';
import { IntroLandingPage } from './pages/IntroLandingPage';
import { MeasurementFormPage } from './pages/MeasurementFormPage';
import { MensFashionPage } from './pages/MensFashionPage';
import { PreRequestDressesPage } from './pages/PreRequestDressesPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { ShopPage } from './pages/ShopPage';
import { StaffPortal } from './pages/StaffPortal';
import { StitchMyDressPage } from './pages/StitchMyDressPage';
import { StyleSelectionPage } from './pages/StyleSelectionPage';
import { WomensFashionLandingPage } from './pages/WomensFashionLandingPage';
import { WomensInstantPage } from './pages/WomensInstantPage';
import { ZenzeVideosPage } from './pages/ZenzeVideosPage';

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

function sanitizePostLoginTarget(searchQuery: string): string {
  try {
    const raw = new URLSearchParams(searchQuery).get('redirect') || '';
    if (
      raw.startsWith('/') &&
      !raw.startsWith('//') &&
      !raw.startsWith('/admin') &&
      !raw.startsWith('/staff') &&
      !raw.startsWith('/driver') &&
      !raw.startsWith('/login') &&
      !raw.startsWith('/register')
    ) {
      return raw;
    }
  } catch {
    // ignore malformed query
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
  const { route, toast, customerUser, customerToken, authSessionChecked, navigate, preferredStyleHint } = useStore();
  const [pathOnly = '/', searchQuery = ''] = (route || '/').split('?');
  const path = pathOnly.length > 1 ? pathOnly.replace(/\/+$/, '') || '/' : pathOnly || '/';

  const isPortalOrUtility =
    path === '/admin' ||
    path.startsWith('/admin/') ||
    path === '/staff' ||
    path.startsWith('/staff/') ||
    path === '/driver' ||
    path.startsWith('/driver/') ||
    path.startsWith('/measurements/');

  const isCustomerAuthenticated = Boolean(customerUser && customerToken);
  const needsLoginRedirect =
    !isPortalOrUtility && authSessionChecked && !isCustomerAuthenticated && isProtectedCustomerRoute(path);
  const needsPostAuthRedirect =
    !isPortalOrUtility && authSessionChecked && isCustomerAuthenticated && (path === '/login' || path === '/register');

  useEffect(() => {
    if (needsLoginRedirect) {
      navigate(`/login?redirect=${encodeURIComponent(route)}`, { replace: true });
    } else if (needsPostAuthRedirect) {
      navigate(sanitizePostLoginTarget(searchQuery), { replace: true });
    }
  }, [needsLoginRedirect, needsPostAuthRedirect, navigate, route, searchQuery]);

  // Separate Admin Portal (/admin) — never modified or intercepted by customer flow
  if (path === '/admin' || path.startsWith('/admin/')) {
    return (
      <>
        <AdminPanel />
        <ToastBanner toast={toast} />
      </>
    );
  }

  // Separate Employee / Tailor Portal (/staff) — never modified or intercepted by customer flow
  if (path === '/staff' || path.startsWith('/staff/')) {
    return (
      <>
        <StaffPortal />
        <ToastBanner toast={toast} />
      </>
    );
  }

  // Separate Delivery Person Portal (/driver) — never modified or intercepted by customer flow
  if (path === '/driver' || path.startsWith('/driver/')) {
    return (
      <>
        <DriverPickupDashboard />
        <ToastBanner toast={toast} />
      </>
    );
  }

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
        <CustomerPortalPage initialAuthMode={path === '/register' ? 'register' : 'login'} />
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
  } else if (path === '/videos') {
    content = <ZenzeVideosPage />;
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
      {toast && (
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

export default function App() {
  return (
    <AppErrorBoundary>
      <StoreProvider>
        <RouterView />
      </StoreProvider>
    </AppErrorBoundary>
  );
}

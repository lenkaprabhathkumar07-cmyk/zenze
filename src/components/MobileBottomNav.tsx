import React from 'react';
import { Compass, Heart, Package, Shirt, UserCircle } from 'lucide-react';
import { useStore } from '../context/StoreContext';

type BottomNavKey = 'explore' | 'orders' | 'get-my-dress' | 'wishlist' | 'account' | null;

function resolveActiveBottomNavKey(pathOnly: string): BottomNavKey {
  if (pathOnly === '/orders') return 'orders';
  if (pathOnly === '/pre-request' || pathOnly === '/pre-request-dresses') return 'get-my-dress';
  if (pathOnly === '/wishlist') return 'wishlist';
  if (
    pathOnly === '/account' ||
    pathOnly === '/customer' ||
    pathOnly.startsWith('/customer/')
  ) {
    return 'account';
  }
  if (
    pathOnly === '/explore' ||
    pathOnly === '/categories' ||
    pathOnly === '/shop' ||
    pathOnly === '/mens' ||
    pathOnly.startsWith('/mens/') ||
    pathOnly === '/womens' ||
    pathOnly.startsWith('/womens/') ||
    pathOnly === '/girls' ||
    pathOnly.startsWith('/girls/') ||
    pathOnly.startsWith('/product/')
  ) {
    return 'explore';
  }
  return null;
}

export function MobileBottomNav() {
  const { route, navigate, wishlistIds } = useStore();
  const [pathOnly = '/'] = (route || '/').split('?');
  const normalizedPath = pathOnly.length > 1 ? pathOnly.replace(/\/+$/, '') || '/' : pathOnly || '/';
  const activeKey = resolveActiveBottomNavKey(normalizedPath);

  const navItems: Array<{
    key: Exclude<BottomNavKey, null>;
    label: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    to: string;
    badge?: number;
  }> = [
    { key: 'explore', label: 'Explore', icon: Compass, to: '/explore' },
    { key: 'orders', label: 'Orders', icon: Package, to: '/orders' },
    { key: 'get-my-dress', label: 'Get My Dress', icon: Shirt, to: '/pre-request' },
    { key: 'wishlist', label: 'Wishlist', icon: Heart, to: '/wishlist', badge: wishlistIds.length },
    { key: 'account', label: 'Account', icon: UserCircle, to: '/account' },
  ];

  return (
    <nav
      aria-label="Primary bottom navigation"
      className="fixed bottom-0 inset-x-0 z-40 pointer-events-none pb-[env(safe-area-inset-bottom)]"
    >
      <div className="pointer-events-auto grid grid-cols-5 h-[62px] sm:h-[64px] w-full lg:max-w-2xl xl:max-w-3xl lg:mx-auto bg-[#FAF9F7]/96 dark:bg-[#111114]/96 backdrop-blur-md border-t lg:border-x border-[#E8E4DC] dark:border-[#27272C] lg:rounded-t-2xl shadow-[0_-6px_24px_rgba(20,20,19,0.08)] dark:shadow-[0_-8px_28px_rgba(0,0,0,0.45)]">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeKey === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => navigate(item.to)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative min-w-0 min-h-[44px] px-0.5 sm:px-2 flex flex-col items-center justify-center gap-1 transition-all duration-200 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#8C1D2F] ${
                isActive
                  ? 'text-[#8C1D2F] dark:text-[#E5C98B] font-semibold'
                  : 'text-[#6B6862] dark:text-[#9CA3AF] hover:text-[#141413] dark:hover:text-[#F5F3EE] font-medium'
              }`}
            >
              {/* Premium ZENZE Active Indicator */}
              <span
                aria-hidden="true"
                className={`absolute top-0 inset-x-2 min-[360px]:inset-x-3 sm:inset-x-6 h-[2.5px] rounded-b-full transition-all duration-200 ${
                  isActive
                    ? 'bg-gradient-to-r from-[#8C1D2F] via-[#C8A46B] to-[#8C1D2F] dark:from-[#C8A46B] dark:via-[#F2D27C] dark:to-[#C8A46B] opacity-100 scale-x-100'
                    : 'opacity-0 scale-x-50'
                }`}
              />
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-x-0.5 min-[360px]:inset-x-1 sm:inset-x-2 inset-y-1.5 rounded-xl transition-opacity duration-200 ${
                  isActive
                    ? 'bg-[#8C1D2F]/[0.07] dark:bg-[#C8A46B]/[0.12] opacity-100'
                    : 'opacity-0'
                }`}
              />
              <div className="relative z-10 flex items-center justify-center">
                <Icon
                  className={`w-[18px] h-[18px] min-[390px]:w-[19px] min-[390px]:h-[19px] sm:w-5 sm:h-5 transition-transform duration-200 ${
                    isActive ? 'scale-105' : 'scale-100'
                  } ${item.key === 'wishlist' && isActive ? 'fill-current' : ''}`}
                  strokeWidth={isActive ? 2.25 : 1.75}
                />
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#8C1D2F] dark:bg-[#E5C98B] text-white dark:text-[#141413] text-[10px] font-mono-tabular font-semibold flex items-center justify-center leading-none">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </div>
              <span className="relative z-10 text-[8.5px] min-[350px]:text-[9.5px] min-[380px]:text-[10px] min-[410px]:text-[10.5px] sm:text-[11px] tracking-[-0.015em] min-[360px]:tracking-[0.005em] sm:tracking-[0.04em] leading-none whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

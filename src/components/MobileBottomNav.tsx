import React from 'react';
import { Award, Compass, ShoppingBag, Sparkles, UserCircle } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { ACCOUNT_I18N } from '../lib/i18n';

export function MobileBottomNav() {
  const { route, navigate, cartCount, language } = useStore();
  const [pathOnly, queryPart = ''] = route.split('?');
  const params = new URLSearchParams(queryPart);
  const t = ACCOUNT_I18N[language] || ACCOUNT_I18N.en;

  const isExplore = pathOnly === '/explore' || pathOnly === '/categories';
  const isNewIn =
    pathOnly === '/new-in' ||
    pathOnly === '/new-arrivals' ||
    (pathOnly === '/shop' &&
      (params.get('sort') === 'newest' || params.get('offerSection') === 'new_arrivals'));
  const isGames = pathOnly === '/zenze-unlock' || pathOnly === '/games-tasks';
  const isBag = pathOnly === '/cart' || pathOnly === '/checkout';
  const isAccount =
    pathOnly === '/account' || pathOnly === '/orders' || pathOnly === '/wishlist';

  const navItems = [
    { key: 'explore', label: t.bottomExplore, icon: Compass, to: '/explore', active: isExplore },
    { key: 'new-in', label: t.bottomNewIn, icon: Sparkles, to: '/new-in', active: isNewIn },
    { key: 'games', label: 'ZENZE Unlock', icon: Award, to: '/zenze-unlock', active: isGames },
    { key: 'bag', label: t.bottomBag, icon: ShoppingBag, to: '/cart', active: isBag, badge: cartCount },
    { key: 'account', label: t.bottomMyAccount, icon: UserCircle, to: '/account', active: isAccount },
  ];

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#FFFFFF]/95 dark:bg-[#141416]/95 backdrop-blur-md border-t border-[#E8E4DC] dark:border-[#27272C] shadow-[0_-4px_20px_rgba(20,20,19,0.06)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 h-[60px] max-w-xl mx-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => navigate(item.to)}
              aria-current={item.active ? 'page' : undefined}
              className={`relative min-h-[44px] min-w-[44px] flex flex-col items-center justify-center gap-1 transition-all duration-200 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#8C1D2F] ${
                item.active
                  ? 'text-[#8C1D2F] dark:text-[#E06D7E] font-semibold'
                  : 'text-[#6B6862] dark:text-[#9CA3AF] hover:text-[#141413] dark:hover:text-[#F5F3EE]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute top-0 inset-x-4 h-0.5 rounded-b-full transition-opacity duration-200 ${
                  item.active
                    ? 'bg-[#8C1D2F] dark:bg-[#E06D7E] opacity-100'
                    : 'opacity-0'
                }`}
              />
              <div className="relative flex items-center justify-center">
                <Icon
                  className={`w-5 h-5 transition-transform duration-200 ${
                    item.active ? 'scale-105' : 'scale-100'
                  }`}
                  strokeWidth={item.active ? 2.2 : 1.75}
                />
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#8C1D2F] dark:bg-[#E06D7E] text-white dark:text-[#141413] text-[10px] font-mono-tabular font-semibold flex items-center justify-center leading-none">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </div>
              <span className="text-[10px] sm:text-[11px] leading-none tracking-tight whitespace-nowrap truncate max-w-full px-0.5">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

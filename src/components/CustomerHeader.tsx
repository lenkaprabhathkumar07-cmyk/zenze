import React, { useState } from 'react';
import { GitCompareArrows, Heart, Menu, Moon, Search, ShoppingBag, Sun, User, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { BrandLogo } from './BrandLogo';

export function CustomerHeader() {
  const {
    route,
    navigate,
    theme,
    toggleTheme,
    settings,
    brandIdentity,
    cartCount,
    customerUser,
    setAuthModalOpen,
    wishlistIds,
    compareIds,
  } = useStore();

  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentPath = route.split('?')[0];

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    setSearchOpen(false);
    navigate(q ? `/shop?search=${encodeURIComponent(q)}` : '/shop');
  };

  return (
    <div className="sticky top-0 z-40 bg-[#FAF9F7]/95 dark:bg-[#0E0E10]/95 backdrop-blur-md border-b border-[#E8E4DC] dark:border-[#27272C]">
      {settings.showAnnouncement && settings.announcementText && !bannerDismissed && (
        <div className="hidden sm:flex items-center justify-between px-6 h-8 bg-[#141413] text-[#F5F3EE] dark:bg-[#1A1A1E] text-xs">
          <div className="w-4" />
          <p className="truncate text-center tracking-wide">{settings.announcementText}</p>
          <button
            type="button"
            onClick={() => setBannerDismissed(true)}
            aria-label="Dismiss announcement"
            className="text-[#A39F97] hover:text-white transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <header className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4 lg:gap-8">
        {/* Zone 1: Single-element Brand Logo (Secondary on Desktop, Simplified on Mobile) */}
        <button
          type="button"
          onClick={() => navigate('/style-select')}
          aria-label={`${brandIdentity.brandName || settings.brandName || 'ZENZE'} — Choose Your Style`}
          className="inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer py-1 min-h-[40px]"
        >
          <BrandLogo variant="secondary" imgClassName="h-8 sm:h-9 lg:h-11" className="hidden md:inline-flex" />
          <BrandLogo variant="simplified" imgClassName="h-6 min-[360px]:h-7 sm:h-8" className="inline-flex md:hidden" />
        </button>

        {/* Zone 2a: Balanced Tablet quick navigation (768px - 1023px) */}
        <nav
          aria-label="Tablet navigation"
          className="hidden md:flex lg:hidden items-center gap-3.5 text-xs font-medium text-[#57544F] dark:text-[#B5B0A8]"
        >
          {[
            { label: 'Men', to: '/mens' },
            { label: 'Women', to: '/womens' },
            { label: 'Explore', to: '/explore' },
            { label: 'New In', to: '/new-in' },
          ].map((link) => {
            const active =
              currentPath === link.to ||
              (link.to === '/new-in' && currentPath === '/new-arrivals') ||
              (link.to !== '/' && currentPath.startsWith(link.to));
            return (
              <button
                key={link.to}
                type="button"
                onClick={() => navigate(link.to)}
                className={`whitespace-nowrap shrink-0 py-1.5 border-b transition-colors cursor-pointer ${
                  active
                    ? 'border-[#8C1D2F] text-[#141413] dark:border-[#C43E52] dark:text-[#F5F3EE]'
                    : 'border-transparent hover:text-[#141413] dark:hover:text-[#F5F3EE]'
                }`}
              >
                {link.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 2b: Clean single-line Desktop/Laptop navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-5 xl:gap-6 text-sm font-medium text-[#57544F] dark:text-[#B5B0A8]"
        >
          {[
            { label: 'Men', to: '/mens' },
            { label: 'Women', to: '/womens' },
            { label: 'Explore', to: '/explore' },
            { label: 'New In', to: '/new-in' },
            { label: 'Wishlist', to: '/wishlist' },
            { label: 'My Orders', to: '/orders' },
          ].map((link) => {
            const active =
              currentPath === link.to ||
              (link.to === '/new-in' && currentPath === '/new-arrivals') ||
              (link.to !== '/' && currentPath.startsWith(link.to));
            return (
              <button
                key={link.to}
                type="button"
                onClick={() => navigate(link.to)}
                className={`whitespace-nowrap shrink-0 py-1 border-b transition-colors cursor-pointer ${
                  active
                    ? 'border-[#8C1D2F] text-[#141413] dark:border-[#C43E52] dark:text-[#F5F3EE]'
                    : 'border-transparent hover:text-[#141413] dark:hover:text-[#F5F3EE]'
                }`}
              >
                {link.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Primary action & compact utility affordances */}
        <div className="flex items-center gap-1 min-[380px]:gap-1.5 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            aria-label="Search dresses"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center p-2 sm:p-2.5 text-[#141413] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] rounded-md transition-colors cursor-pointer"
          >
            <Search className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center p-2 sm:p-2.5 text-[#141413] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] rounded-md transition-colors cursor-pointer"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => navigate('/compare')}
            aria-label={`Compare Dresses (${compareIds.length})`}
            className="hidden sm:inline-flex items-center justify-center gap-1 min-h-[40px] min-w-[40px] p-2 sm:p-2.5 text-[#141413] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] rounded-md transition-colors cursor-pointer"
          >
            <GitCompareArrows className="w-4 h-4" />
            {compareIds.length > 0 && (
              <span className="text-xs font-mono-tabular">{compareIds.length}</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => navigate('/wishlist')}
            aria-label="Wishlist"
            className="hidden sm:inline-flex items-center justify-center gap-1 min-h-[40px] min-w-[40px] p-2 sm:p-2.5 text-[#141413] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] rounded-md transition-colors cursor-pointer"
          >
            <Heart className="w-4 h-4" />
            {wishlistIds.length > 0 && (
              <span className="text-xs font-mono-tabular">{wishlistIds.length}</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => (customerUser ? navigate('/account') : setAuthModalOpen(true))}
            aria-label="My Account"
            className="hidden sm:inline-flex items-center gap-1.5 min-h-[40px] px-2.5 sm:px-3 py-2 text-xs font-medium text-[#141413] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <User className="w-4 h-4" />
            <span className="max-w-[90px] truncate">
              {customerUser ? customerUser.name.split(' ')[0] : 'Account'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/cart')}
            aria-label={`Cart (${cartCount} items)`}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-2.5 sm:px-3.5 py-2 text-xs font-medium bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] dark:hover:bg-[#C43E52] dark:hover:text-white rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden min-[360px]:inline">Cart</span>
            <span className="font-mono-tabular">({cartCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle menu"
            aria-expanded={mobileMenuOpen}
            className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center p-2 text-[#141413] dark:text-[#F5F3EE] rounded-md hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {searchOpen && (
        <div className="border-t border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] px-3 sm:px-6 py-3">
          <form onSubmit={handleSearchSubmit} className="max-w-3xl mx-auto flex items-center gap-2 sm:gap-3">
            <Search className="w-4 h-4 text-[#6B6862] shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Anarkali, Silk Lehenga, Bandhgala..."
              autoFocus
              className="min-w-0 w-full bg-transparent text-sm text-[#141413] dark:text-[#F5F3EE] placeholder:text-[#8E8980] focus:outline-none py-1.5"
            />
            <button
              type="submit"
              className="min-h-[38px] px-3.5 sm:px-4 py-2 text-xs font-medium bg-[#8C1D2F] text-white rounded-md whitespace-nowrap shrink-0 cursor-pointer"
            >
              Search
            </button>
          </form>
        </div>
      )}

      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] px-4 py-3 max-h-[calc(100dvh-4rem)] overflow-y-auto space-y-1">
          {[
            { label: 'Switch Style (Boy / Girl)', to: '/style-select' },
            { label: "Men's Fashion", to: '/mens' },
            { label: "Women's Fashion", to: '/womens' },
            { label: 'Stitch My Dress', to: '/womens/stitch' },
            { label: 'Explore Collections', to: '/explore' },
            { label: 'New In', to: '/new-in' },
            { label: 'Shop All Dresses', to: '/shop' },
            { label: `Compare Dresses${compareIds.length ? ` (${compareIds.length})` : ''}`, to: '/compare' },
            { label: 'Wishlist', to: '/wishlist' },
            { label: 'My Orders', to: '/orders' },
            { label: 'Help & Support', to: '/contact' },
            { label: customerUser ? 'My Account' : 'Sign In / Register', to: '/account' },
          ].map((item) => (
            <button
              key={item.to}
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                if (item.to === '/account' && !customerUser) {
                  setAuthModalOpen(true);
                } else {
                  navigate(item.to);
                }
              }}
              className="block w-full text-left min-h-[44px] px-3 py-2.5 text-sm font-medium text-[#141413] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#1A1A1E] rounded-md cursor-pointer"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

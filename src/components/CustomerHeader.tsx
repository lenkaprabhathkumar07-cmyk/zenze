import React, { useState } from 'react';
import { Menu, Moon, Search, Sun, X } from 'lucide-react';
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
  } = useStore();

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
      <header className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-2.5 min-[360px]:px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-1.5 min-[360px]:gap-2 sm:gap-3 lg:gap-5">
        {/* Zone 1: Brand Logo */}
        <button
          type="button"
          onClick={() => navigate('/style-select')}
          aria-label={`${brandIdentity.brandName || settings.brandName || 'ZENZE'} — ${brandIdentity.tagline || settings.tagline || 'STYLE WITHOUT LIMITS.'}`}
          className="inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer py-1 min-h-[40px]"
        >
          <BrandLogo
            variant="auto"
            imgClassName="h-6 min-[360px]:h-[26px] sm:h-7 lg:h-8"
            showTagline
            align="center"
            taglineClassName="mt-0.5 text-[7px] min-[360px]:text-[7.5px] sm:text-[8px] lg:text-[8.5px] tracking-[0.14em] sm:tracking-[0.18em]"
          />
        </button>

        {/* Zone 2a: Balanced Tablet navigation (no duplicates of bottom nav & no New In) */}
        <nav
          aria-label="Tablet navigation"
          className="hidden md:flex lg:hidden items-center gap-3 text-xs font-medium text-[#57544F] dark:text-[#B5B0A8]"
        >
          {[
            { label: 'Pre-Request', to: '/pre-request', ariaLabel: 'Pre-Request Dresses' },
            { label: 'Boys', to: '/mens' },
            { label: 'Girls', to: '/womens' },
            { label: 'ZENZE UNLOCK', to: '/zenze-unlock' },
            { label: 'Orders', to: '/orders' },
          ].map((link) => {
            const active =
              currentPath === link.to ||
              (link.to === '/pre-request' && (currentPath === '/pre-request' || currentPath === '/pre-request-dresses')) ||
              (link.to === '/zenze-unlock' && currentPath === '/games-tasks') ||
              (link.to === '/womens' && currentPath.startsWith('/girls')) ||
              (link.to !== '/' && currentPath.startsWith(link.to));
            return (
              <button
                key={link.to}
                type="button"
                aria-label={'ariaLabel' in link ? link.ariaLabel : undefined}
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

        {/* Zone 2b: Clean single-line Desktop navigation (no duplicates of bottom nav & no New In) */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-4 xl:gap-6 text-xs xl:text-[13px] font-medium text-[#57544F] dark:text-[#B5B0A8]"
        >
          {[
            { label: 'Pre-Request Dresses', to: '/pre-request' },
            { label: 'Boys', to: '/mens' },
            { label: 'Girls', to: '/womens' },
            { label: 'ZENZE UNLOCK', to: '/zenze-unlock' },
            { label: 'My Orders', to: '/orders' },
          ].map((link) => {
            const active =
              currentPath === link.to ||
              (link.to === '/pre-request' && (currentPath === '/pre-request' || currentPath === '/pre-request-dresses')) ||
              (link.to === '/zenze-unlock' && currentPath === '/games-tasks') ||
              (link.to === '/womens' && currentPath.startsWith('/girls')) ||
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

        {/* Zone 3: Non-duplicate utility actions */}
        <div className="flex items-center gap-1 min-[360px]:gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            aria-label="Search dresses"
            className="min-h-[40px] min-w-[36px] min-[360px]:min-w-[40px] flex items-center justify-center p-2 text-[#141413] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] rounded-md transition-colors cursor-pointer"
          >
            <Search className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            className="min-h-[40px] min-w-[36px] min-[360px]:min-w-[40px] flex items-center justify-center p-2 text-[#141413] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] rounded-md transition-colors cursor-pointer"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle menu"
            aria-expanded={mobileMenuOpen}
            className="lg:hidden min-h-[40px] min-w-[36px] min-[360px]:min-w-[40px] flex items-center justify-center p-2 text-[#141413] dark:text-[#F5F3EE] rounded-md hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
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
            { label: 'Switch Style (Boys / Girls)', to: '/style-select' },
            { label: 'Pre-Request Dresses', to: '/pre-request' },
            { label: "Boys' / Men's Fashion", to: '/mens' },
            { label: "Girls' Fashion", to: '/womens' },
            { label: 'Stitch My Dress', to: '/womens/stitch' },
            { label: 'ZENZE UNLOCK', to: '/zenze-unlock' },
            { label: 'My Orders', to: '/orders' },
            { label: 'Help & Support', to: '/contact' },
          ].map((item, idx) => (
            <button
              key={`${item.to}-${idx}`}
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                navigate(item.to);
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

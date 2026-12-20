import React from 'react';
import { useStore } from '../context/StoreContext';
import { BrandLogo } from './BrandLogo';

export function CustomerFooter() {
  const { navigate, settings, supportSettings, brandIdentity, customerUser, setAuthModalOpen } = useStore();
  const brandName = brandIdentity.brandName || settings.brandName || 'ZENZE';

  return (
    <footer className="border-t border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#121215] mt-12 sm:mt-20">
      <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-10 sm:py-14 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 sm:gap-10">
        <div className="sm:col-span-2 space-y-4 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/style-select')}
            aria-label={`${brandName} — ${brandIdentity.tagline || settings.tagline || 'STYLE WITHOUT LIMITS.'}`}
            className="inline-flex items-center cursor-pointer"
          >
            <BrandLogo
              variant="primary"
              imgClassName="h-14 sm:h-20"
              showTagline
              align="center"
              taglineClassName="mt-2 text-[9px] sm:text-[10px] font-semibold tracking-[0.26em]"
            />
          </button>
          <p className="text-sm text-[#6B6862] dark:text-[#A39F97] max-w-md leading-relaxed">
            Curated Ready-to-Ship apparel and bespoke Custom-Stitched couture.
          </p>
          <p className="text-xs text-[#8E8980] pt-1 break-words">
            {settings.atelierCity} · {brandIdentity.supportEmail || settings.supportEmail}
            {supportSettings.isCallable && supportSettings.supportPhone ? ` · ${supportSettings.supportPhone}` : ''}
          </p>
        </div>

        <div className="space-y-3">
          <h4 className="text-xs font-semibold tracking-wider text-[#141413] dark:text-[#F5F3EE]">
            Collections
          </h4>
          <ul className="space-y-2 text-sm text-[#6B6862] dark:text-[#A39F97]">
            <li>
              <button type="button" onClick={() => navigate('/shop?type=ready_to_ship')} className="hover:text-[#8C1D2F] dark:hover:text-[#C43E52] cursor-pointer py-0.5 text-left">
                Ready-to-Ship Dresses
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/shop?type=custom_stitching')} className="hover:text-[#8C1D2F] dark:hover:text-[#C43E52] cursor-pointer py-0.5 text-left">
                Custom-Stitching Designs
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/womens')} className="hover:text-[#8C1D2F] dark:hover:text-[#C43E52] cursor-pointer py-0.5 text-left">
                Girls&apos; Fashion
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/mens')} className="hover:text-[#8C1D2F] dark:hover:text-[#C43E52] cursor-pointer py-0.5 text-left">
                Menswear
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/shop?section=Traditional')} className="hover:text-[#8C1D2F] dark:hover:text-[#C43E52] cursor-pointer py-0.5 text-left">
                Traditional Wear
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/zenze-unlock')} className="hover:text-[#8C1D2F] dark:hover:text-[#C43E52] cursor-pointer py-0.5 text-left">
                ZENZE UNLOCK
              </button>
            </li>
          </ul>
        </div>

        <div className="space-y-3">
          <h4 className="text-xs font-semibold tracking-wider text-[#141413] dark:text-[#F5F3EE]">
            Client Care
          </h4>
          <ul className="space-y-2 text-sm text-[#6B6862] dark:text-[#A39F97]">
            <li>
              <button type="button" onClick={() => navigate('/about')} className="hover:text-[#8C1D2F] dark:hover:text-[#C43E52] cursor-pointer py-0.5 text-left">
                About {brandName}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/contact')} className="hover:text-[#8C1D2F] dark:hover:text-[#C43E52] cursor-pointer py-0.5 text-left">
                Help & Support Center
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/compare')} className="hover:text-[#8C1D2F] dark:hover:text-[#C43E52] cursor-pointer py-0.5 text-left">
                Compare Dresses
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/orders')} className="hover:text-[#8C1D2F] dark:hover:text-[#C43E52] cursor-pointer py-0.5 text-left">
                Track My Orders
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/wishlist')} className="hover:text-[#8C1D2F] dark:hover:text-[#C43E52] cursor-pointer py-0.5 text-left">
                Saved Wishlist
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => (customerUser ? navigate('/account') : setAuthModalOpen(true))}
                className="hover:text-[#8C1D2F] dark:hover:text-[#C43E52] cursor-pointer py-0.5 text-left"
              >
                {customerUser ? 'My Account & Rewards' : 'Sign In / Register'}
              </button>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-[#E8E4DC] dark:border-[#27272C] py-5 px-4 sm:px-6 max-w-7xl 2xl:max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 sm:gap-3 text-center sm:text-left text-xs text-[#8E8980]">
        <span>© {new Date().getFullYear()} {brandName}. All rights reserved.</span>
        <span>{brandIdentity.footerHeritageLine || 'ZENZE · Modern Black & White Couture'}</span>
      </div>
    </footer>
  );
}

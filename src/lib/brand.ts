import type { BrandIdentityConfig, BrandLogoVariant } from '../shared/types';

export const DEFAULT_BRAND_IDENTITY: BrandIdentityConfig = {
  brandName: 'ZENZE',
  tagline: 'Your Vision, Our Creation.',
  subTagline: 'Crafted Couture & Modern Ready-to-Wear',
  logoVersion: 'zenze-v1-monochrome',
  primaryLogoLight: '/brand/zenze-primary-black.svg',
  primaryLogoDark: '/brand/zenze-primary-white.svg',
  secondaryLogoLight: '/brand/zenze-secondary-black.svg',
  secondaryLogoDark: '/brand/zenze-secondary-white.svg',
  simplifiedLogoLight: '/brand/zenze-simplified-black.svg',
  simplifiedLogoDark: '/brand/zenze-simplified-white.svg',
  submarkLogoLight: '/brand/zenze-submark-black.svg',
  submarkLogoDark: '/brand/zenze-submark-white.svg',
  faviconUrl: '/brand/favicon.svg',
  supportEmail: 'concierge@zenze.fashion',
  footerHeritageLine: 'ZENZE Atelier · Modern Black & White Couture',
};

export const ZENZE_LOGO_PRESETS: Record<
  'zenze-v1-monochrome' | 'zenze-v1-inverted',
  Pick<
    BrandIdentityConfig,
    | 'primaryLogoLight'
    | 'primaryLogoDark'
    | 'secondaryLogoLight'
    | 'secondaryLogoDark'
    | 'simplifiedLogoLight'
    | 'simplifiedLogoDark'
    | 'submarkLogoLight'
    | 'submarkLogoDark'
    | 'faviconUrl'
  >
> = {
  'zenze-v1-monochrome': {
    primaryLogoLight: '/brand/zenze-primary-black.svg',
    primaryLogoDark: '/brand/zenze-primary-white.svg',
    secondaryLogoLight: '/brand/zenze-secondary-black.svg',
    secondaryLogoDark: '/brand/zenze-secondary-white.svg',
    simplifiedLogoLight: '/brand/zenze-simplified-black.svg',
    simplifiedLogoDark: '/brand/zenze-simplified-white.svg',
    submarkLogoLight: '/brand/zenze-submark-black.svg',
    submarkLogoDark: '/brand/zenze-submark-white.svg',
    faviconUrl: '/brand/favicon.svg',
  },
  'zenze-v1-inverted': {
    primaryLogoLight: '/brand/zenze-primary-black.png',
    primaryLogoDark: '/brand/zenze-primary-white.png',
    secondaryLogoLight: '/brand/zenze-secondary-black.png',
    secondaryLogoDark: '/brand/zenze-secondary-white.png',
    simplifiedLogoLight: '/brand/zenze-simplified-black.png',
    simplifiedLogoDark: '/brand/zenze-simplified-white.png',
    submarkLogoLight: '/brand/zenze-submark-black.png',
    submarkLogoDark: '/brand/zenze-submark-white.png',
    faviconUrl: '/brand/favicon-64.png',
  },
};

export function resolveBrandLogoSrc(
  config: BrandIdentityConfig,
  variant: BrandLogoVariant,
  surface: 'light' | 'dark'
): string {
  const isDarkSurface = surface === 'dark';
  switch (variant) {
    case 'primary':
      return (isDarkSurface ? config.primaryLogoDark : config.primaryLogoLight) || DEFAULT_BRAND_IDENTITY.primaryLogoLight;
    case 'secondary':
      return (isDarkSurface ? config.secondaryLogoDark : config.secondaryLogoLight) || DEFAULT_BRAND_IDENTITY.secondaryLogoLight;
    case 'simplified':
      return (isDarkSurface ? config.simplifiedLogoDark : config.simplifiedLogoLight) || DEFAULT_BRAND_IDENTITY.simplifiedLogoLight;
    case 'submark':
    default:
      return (isDarkSurface ? config.submarkLogoDark : config.submarkLogoLight) || DEFAULT_BRAND_IDENTITY.submarkLogoLight;
  }
}

export const ZENZE_MONOGRAM_PATHS = {
  topHalf: 'M 10 10 H 74 L 35.4 75 H 20.9 L 52.7 21.5 H 10 Z',
  bottomHalf: 'M 71.6 25 H 86.1 L 54.3 78.5 H 90 V 90 H 33 Z',
};

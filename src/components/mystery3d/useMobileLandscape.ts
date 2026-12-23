import { useCallback, useEffect, useRef, useState } from 'react';

interface OrientationLockable {
  lock?: (orientation: 'landscape' | 'portrait' | 'any') => Promise<void>;
  unlock?: () => void;
}

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface FullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

export type GameOrientationMode = 'portrait' | 'landscape';
export type GameLayoutMode = 'native' | 'css-landscape' | 'css-portrait';

export function detectMobileGamingDevice(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const coarse = window.matchMedia?.('(pointer: coarse)').matches;
    const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
    const smallTouch =
      ('ontouchstart' in window || navigator.maxTouchPoints > 0) &&
      Math.min(window.innerWidth, window.innerHeight) <= 920;
    return Boolean(coarse || uaMobile || smallTouch);
  } catch {
    return false;
  }
}

export function useMobileLandscape(rootRef: React.RefObject<HTMLElement | null>) {
  const [isMobile, setIsMobile] = useState<boolean>(() => detectMobileGamingDevice());
  const [viewportIsPortrait, setViewportIsPortrait] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false
  );
  const [userOrientation, setUserOrientation] = useState<'auto' | GameOrientationMode>('auto');
  const [resizeVersion, setResizeVersion] = useState(0);

  const effectiveOrientation: GameOrientationMode =
    userOrientation === 'auto'
      ? viewportIsPortrait
        ? 'portrait'
        : 'landscape'
      : userOrientation;

  let layoutMode: GameLayoutMode = 'native';
  if (effectiveOrientation === 'landscape' && viewportIsPortrait) {
    layoutMode = 'css-landscape';
  } else if (effectiveOrientation === 'portrait' && !viewportIsPortrait) {
    layoutMode = 'css-portrait';
  }

  const layoutModeRef = useRef<GameLayoutMode>(layoutMode);
  layoutModeRef.current = layoutMode;

  useEffect(() => {
    const updateOrientation = () => {
      setIsMobile(detectMobileGamingDevice());
      setViewportIsPortrait(window.innerHeight > window.innerWidth);
      setResizeVersion((v) => v + 1);
    };
    updateOrientation();
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', updateOrientation);
    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
      vv?.removeEventListener('resize', updateOrientation);
    };
  }, []);

  // Re-trigger Three.js canvas resize whenever orientation / CSS layout mode changes
  useEffect(() => {
    setResizeVersion((v) => v + 1);
    const t1 = window.setTimeout(() => setResizeVersion((v) => v + 1), 60);
    const t2 = window.setTimeout(() => setResizeVersion((v) => v + 1), 220);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [layoutMode, effectiveOrientation]);

  // Lock page scrolling only while the 3D game viewport is mounted
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.overscrollBehavior = prevOverscroll;
    };
  }, []);

  const applyNativeOrientation = useCallback(
    async (target: GameOrientationMode, wantFullscreen: boolean) => {
      if (!detectMobileGamingDevice()) return;
      const el = rootRef.current as FullscreenElement | null;
      if (wantFullscreen && el) {
        try {
          const doc = document as FullscreenDocument;
          if (!doc.fullscreenElement && !doc.webkitFullscreenElement) {
            if (typeof el.requestFullscreen === 'function') {
              await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
            } else if (typeof el.webkitRequestFullscreen === 'function') {
              await el.webkitRequestFullscreen();
            }
          }
        } catch {
          // Fallback to CSS-based rotation smoothly
        }
      }
      try {
        const orientation = screen.orientation as OrientationLockable | undefined;
        if (orientation && typeof orientation.lock === 'function') {
          await orientation.lock(target);
        }
      } catch {
        // Unsupported (e.g. iOS Safari or desktop) — CSS rotation handles layout seamlessly
      }
    },
    [rootRef]
  );

  const toggleOrientation = useCallback(async () => {
    const next: GameOrientationMode =
      effectiveOrientation === 'landscape' ? 'portrait' : 'landscape';
    setUserOrientation(next);
    await applyNativeOrientation(next, next === 'landscape');
  }, [effectiveOrientation, applyNativeOrientation]);

  const enterLandscapeMode = useCallback(async () => {
    if (!detectMobileGamingDevice()) return;
    setUserOrientation('landscape');
    await applyNativeOrientation('landscape', true);
  }, [applyNativeOrientation]);

  const exitLandscapeMode = useCallback(() => {
    setUserOrientation('auto');
    try {
      const orientation = screen.orientation as OrientationLockable | undefined;
      if (orientation && typeof orientation.unlock === 'function') {
        orientation.unlock();
      }
    } catch {
      // ignore
    }
    try {
      const doc = document as FullscreenDocument;
      if (doc.fullscreenElement && typeof doc.exitFullscreen === 'function') {
        void doc.exitFullscreen().catch(() => undefined);
      } else if (doc.webkitFullscreenElement && typeof doc.webkitExitFullscreen === 'function') {
        void doc.webkitExitFullscreen();
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    return () => {
      exitLandscapeMode();
    };
  }, [exitLandscapeMode]);

  return {
    isMobile,
    viewportIsPortrait,
    effectiveOrientation,
    layoutMode,
    layoutModeRef,
    resizeVersion,
    toggleOrientation,
    enterLandscapeMode,
    exitLandscapeMode,
  };
}

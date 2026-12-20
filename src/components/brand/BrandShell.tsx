'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'framer-motion';
import SplashScreen from './SplashScreen';
import { LogoMark } from './Logo';

type Variant = 'default' | 'welcome' | 'farewell';

type NavigateOptions = {
  variant?: Variant;
  /** Secondary line shown on the overlay, e.g. "Signed in as Doctor". */
  label?: string;
};

type BrandContextValue = {
  /** True once the splash has finished (or was skipped). Page intros wait for this. */
  ready: boolean;
  /** Navigate with the branded transition overlay. */
  navigate: (href: string, options?: NavigateOptions) => void;
};

const BrandContext = createContext<BrandContextValue>({
  ready: true,
  navigate: (href) => {
    window.location.href = href;
  },
});

export const useBrand = () => useContext(BrandContext);

type OverlayState = {
  id: number;
  variant: Variant;
  label?: string;
  x: number;
  y: number;
};

const COVER_MS = 180; // snappy transition for intentional sign-in / sign-out overlays
const SAFETY_MS = 4000; // never leave the user stuck behind the overlay
const ease = [0.22, 1, 0.36, 1] as const;

const COPY: Record<Variant, { title: string; sub: string }> = {
  default: { title: '', sub: '' },
  welcome: { title: 'Welcome back', sub: 'Preparing your workspace' },
  farewell: { title: 'Signing out', sub: 'See you soon' },
};

/**
 * Global brand layer:
 *  - splash intro (+ `ready` flag so page intros play after it)
 *  - reduced-motion handling
 *  - route transitions: every internal link click and every `navigate()` call
 *    plays a circular reveal from the pointer position, then reveals the new page.
 */
export default function BrandShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const reduce = useReducedMotion();

  const [ready, setReady] = useState(false);
  const [overlay, setOverlay] = useState<OverlayState | null>(null);

  const navigatingRef = useRef(false);
  const startPathRef = useRef(pathname);
  const pathnameRef = useRef(pathname);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  const timersRef = useRef<number[]>([]);
  const variantRef = useRef<Variant>('default');

  const clearTimers = () => {
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];
  };

  const closeOverlay = useCallback(() => {
    clearTimers();
    setOverlay(null);
    navigatingRef.current = false;
  }, []);

  const navigate = useCallback(
    (href: string, options: NavigateOptions = {}) => {
      if (navigatingRef.current) return;

      let target: URL;
      try {
        target = new URL(href, window.location.href);
      } catch {
        window.location.href = href;
        return;
      }
      if (target.origin !== window.location.origin) {
        window.location.href = href;
        return;
      }

      const next = `${target.pathname}${target.search}${target.hash}`;
      const variant = options.variant ?? 'default';
      // Navigate immediately without blocking normal page switches behind a full-screen logo overlay.
      if (variant === 'default' || reduce || target.pathname === window.location.pathname) {
        router.push(next);
        return;
      }

      navigatingRef.current = true;
      startPathRef.current = pathnameRef.current;
      variantRef.current = variant;

      const p = pointerRef.current ?? {
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      };
      setOverlay({
        id: Date.now(),
        variant: options.variant ?? 'default',
        label: options.label,
        x: p.x,
        y: p.y,
      });

      try {
        router.prefetch(next);
      } catch {
        /* prefetch is best-effort */
      }

      timersRef.current.push(window.setTimeout(() => router.push(next), COVER_MS));
      timersRef.current.push(window.setTimeout(closeOverlay, SAFETY_MS));
    },
    [closeOverlay, reduce, router]
  );

  // Reveal the new page quickly once the route has actually changed.
  useEffect(() => {
    pathnameRef.current = pathname;
    if (navigatingRef.current && pathname !== startPathRef.current) {
      const hold = variantRef.current === 'welcome' ? 280 : 180;
      timersRef.current.push(window.setTimeout(closeOverlay, hold));
    }
  }, [pathname, closeOverlay]);

  // Track the pointer so the reveal grows from where the user clicked.
  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      pointerRef.current = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener('pointerdown', onPointer, { capture: true, passive: true });
    return () => window.removeEventListener('pointerdown', onPointer, { capture: true });
  }, []);

  // Internal <a> clicks navigate natively via Next.js <Link> with no blocking logo overlay.

  // Cleanup on unmount.
  useEffect(() => () => clearTimers(), []);

  const handleReady = useCallback(() => setReady(true), []);
  const value = useMemo(() => ({ ready, navigate }), [ready, navigate]);

  return (
    <MotionConfig reducedMotion="user">
      <BrandContext.Provider value={value}>
        <SplashScreen onReady={handleReady} />
        {children}
        <TransitionOverlay overlay={overlay} />
      </BrandContext.Provider>
    </MotionConfig>
  );
}

function TransitionOverlay({ overlay }: { overlay: OverlayState | null }) {
  return (
    <AnimatePresence>
      {overlay && (
        <motion.div
          key={overlay.id}
          aria-hidden="true"
          className="fixed inset-0 z-[95] flex items-center justify-center overflow-hidden"
          style={{
            background:
              overlay.variant === 'welcome'
                ? 'linear-gradient(135deg, #0E1C31 0%, #0E1C31 45%, #0A5F52 100%)'
                : '#0E1C31',
          }}
          initial={{ clipPath: `circle(0px at ${overlay.x}px ${overlay.y}px)` }}
          animate={{ clipPath: `circle(150% at ${overlay.x}px ${overlay.y}px)` }}
          exit={{ clipPath: 'circle(0% at 50% 50%)' }}
          transition={{ duration: 0.25, ease }}
        >
          {/* teal glow */}
          <motion.div
            className="absolute h-[560px] w-[560px] rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(15,163,138,0.30) 0%, rgba(15,163,138,0) 65%)',
            }}
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 1, delay: 0.2, ease }}
          />

          {/* expanding rings (welcome only) */}
          {overlay.variant === 'welcome' &&
            [0, 1, 2].map((i) => (
              <motion.span
                key={i}
                className="absolute h-40 w-40 rounded-full border border-[#0FA38A]/40"
                initial={{ scale: 0.6, opacity: 0.8 }}
                animate={{ scale: 3.2, opacity: 0 }}
                transition={{ duration: 1.8, delay: 0.5 + i * 0.35, ease: 'easeOut', repeat: Infinity }}
              />
            ))}

          <div className="relative flex flex-col items-center text-center">
            <motion.div
              initial={{ scale: 0.7, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.5, delay: 0.25, ease }}
            >
              {overlay.variant === 'welcome' ? (
                <LogoMark size={96} ringColor="#FFFFFF" animated shimmer delay={0.3} />
              ) : (
                <motion.div
                  animate={{ scale: [1, 1.06, 1] }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                >
                  <LogoMark size={84} ringColor="#FFFFFF" />
                </motion.div>
              )}
            </motion.div>

            {COPY[overlay.variant].title && (
              <motion.h2
                className="mt-6 font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.55, ease }}
              >
                {COPY[overlay.variant].title}
              </motion.h2>
            )}
            {(overlay.label || COPY[overlay.variant].sub) && (
              <motion.p
                className="mt-2 text-sm text-white/70"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.75, ease }}
              >
                {overlay.label || COPY[overlay.variant].sub}
              </motion.p>
            )}

            <motion.div
              className="mt-8 h-[3px] w-40 overflow-hidden rounded-full bg-white/15"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.6 }}
            >
              <motion.div
                className="h-full w-1/2 rounded-full bg-[#0FA38A]"
                animate={{ x: ['-100%', '200%'] }}
                transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
              />
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

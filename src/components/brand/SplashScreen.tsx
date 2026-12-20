'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { LogoMark, Wordmark } from './Logo';

const STORAGE_KEY = 'careproof:splash-seen';
const SPLASH_MS = 900;
const REDUCED_MS = 350;

/**
 * Full-screen brand intro, modelled on the CareProof logo animation:
 * orbit arc → ring draws → check wipes in → wordmark rises → light sweep.
 * Plays once per browser session; click, tap or Esc to skip.
 */
export default function SplashScreen({ onReady }: { onReady?: () => void }) {
  const reduce = useReducedMotion();
  const [visible, setVisible] = useState(true);

  const dismiss = useCallback(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, '1');
    } catch {
      /* storage can be unavailable (private mode); splash just replays */
    }
    setVisible(false);
    onReady?.();
  }, [onReady]);

  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      seen = false;
    }
    if (seen) {
      const skipTimer = window.setTimeout(() => {
        setVisible(false);
        onReady?.();
      }, 0);
      return () => window.clearTimeout(skipTimer);
    }
    const timer = window.setTimeout(dismiss, reduce ? REDUCED_MS : SPLASH_MS);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [dismiss, reduce, onReady]);

  useEffect(() => {
    if (!visible) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [visible]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="splash"
          role="status"
          aria-label="Loading CareProof"
          onClick={dismiss}
          className="fixed inset-0 z-[100] flex cursor-pointer flex-col items-center justify-center overflow-hidden bg-[#F6F6F4]"
          style={{ clipPath: 'circle(150% at 50% 40%)' }}
          exit={{ clipPath: 'circle(0% at 50% 40%)' }}
          transition={{ duration: 0.35, ease: [0.76, 0, 0.24, 1] }}
        >
          {/* soft studio backdrop */}
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse 80% 60% at 50% 38%, #FFFFFF 0%, #F6F6F4 55%, #E9E9E6 100%)',
            }}
          />
          <motion.div
            aria-hidden="true"
            className="absolute left-1/2 top-[38%] h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(15,163,138,0.16) 0%, rgba(15,163,138,0) 65%)',
            }}
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 1.6, delay: 0.5, ease: [0.22, 1, 0.36, 1] }}
          />

          <div className="relative flex flex-col items-center">
            {reduce ? (
              <LogoMark size={150} />
            ) : (
              <motion.div
                initial={{ scale: 0.9 }}
                animate={{ scale: 1 }}
                transition={{ duration: 2.4, ease: [0.22, 1, 0.36, 1] }}
              >
                <LogoMark size={150} animated shimmer delay={0.15} />
              </motion.div>
            )}

            <div className="mt-8 text-[38px] text-[#0E1C31] sm:text-[44px]">
              {reduce ? <Wordmark /> : <Wordmark animated delay={1.35} />}
            </div>

            <motion.p
              className="mt-3 text-[11px] font-medium uppercase tracking-[0.28em] text-[#0A8571]"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: reduce ? 0 : 1.9 }}
            >
              Verified care · Proven impact
            </motion.p>

            {/* ground shadow */}
            <motion.div
              aria-hidden="true"
              className="mt-12 h-3 w-56 rounded-[50%] bg-[#0E1C31]/10 blur-md"
              initial={{ scaleX: 0.2, opacity: 0 }}
              animate={{ scaleX: 1, opacity: 1 }}
              transition={{ duration: 1.2, delay: 1.2, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>

          {/* progress hairline */}
          <div className="absolute bottom-0 left-0 h-[3px] w-full bg-transparent" aria-hidden="true">
            <motion.div
              className="h-full origin-left bg-gradient-to-r from-[#0FA38A] to-[#0E1C31]"
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: (reduce ? REDUCED_MS : SPLASH_MS) / 1000, ease: 'linear' }}
            />
          </div>

          <span className="absolute bottom-6 text-[11px] text-[#64748B]">Tap to skip</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

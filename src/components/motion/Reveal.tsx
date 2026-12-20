'use client';

import React, { useEffect, useRef } from 'react';
import { animate, motion, useInView, useMotionValue, useTransform } from 'framer-motion';

const ease = [0.22, 1, 0.36, 1] as const;

type RevealProps = {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  as?: 'div' | 'li' | 'section';
};

/** Fade + rise when scrolled into view. */
export function Reveal({ children, className, delay = 0, y = 22, as = 'div' }: RevealProps) {
  const Comp = motion[as];
  return (
    <Comp
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.6, delay, ease }}
    >
      {children}
    </Comp>
  );
}

type CountUpProps = {
  to: number;
  prefix?: string;
  suffix?: string;
  duration?: number;
  className?: string;
};

/** Number that counts up the first time it is visible. */
export function CountUp({ to, prefix = '', suffix = '', duration = 1.4, className }: CountUpProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: '-40px' });
  const value = useMotionValue(0);
  const text = useTransform(value, (v) => `${prefix}${Math.round(v).toLocaleString('en-IN')}${suffix}`);

  useEffect(() => {
    if (!inView) return;
    const controls = animate(value, to, { duration, ease });
    return () => controls.stop();
  }, [inView, to, duration, value]);

  return (
    <motion.span ref={ref} className={className}>
      {text}
    </motion.span>
  );
}

type GrowBarProps = {
  percent: number;
  className?: string;
  barClassName?: string;
  delay?: number;
};

/** Progress bar that fills when scrolled into view. */
export function GrowBar({ percent, className = '', barClassName = 'bg-[#0A8571]', delay = 0 }: GrowBarProps) {
  const pct = Math.max(0, Math.min(100, percent));
  return (
    <div className={`w-full overflow-hidden rounded-full bg-[#EEF2F1] ${className}`}>
      <motion.div
        className={`h-full origin-left rounded-full ${barClassName}`}
        style={{ width: `${pct}%` }}
        initial={{ scaleX: 0 }}
        whileInView={{ scaleX: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 1.1, delay, ease }}
      />
    </div>
  );
}

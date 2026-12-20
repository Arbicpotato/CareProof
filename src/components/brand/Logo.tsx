'use client';

import React, { useId } from 'react';
import { motion } from 'framer-motion';

export const BRAND = {
  navy: '#0E1C31',
  teal: '#0FA38A',
  tealDeep: '#0A8571',
} as const;

/**
 * Geometry traced from the CareProof logo animation.
 * Coordinates are centred on the ring's centre; the check forms the "pin" tip.
 */
export const RING_PATH =
  'M125 -118 A172 172 0 0 0 -143.2 95.2 L-90.5 42.5 A100 100 0 0 1 74.1 -67.1 Z';
export const CHECK_PATH =
  'M-134 120 L-80 67 L-29 128 L162.1 -63.1 A174 174 0 0 1 173.3 15.7 L-29 218 Z';

const VIEWBOX = '-186 -186 372 420';

type MarkProps = {
  /** Width in px. Height follows the aspect ratio (372:420). */
  size?: number;
  className?: string;
  ringColor?: string;
  checkColor?: string;
  /** Play the draw-in animation (used by the splash screen). */
  animated?: boolean;
  /** Seconds to wait before the animation starts. */
  delay?: number;
  /** Run a light sweep across the mark after it has drawn. */
  shimmer?: boolean;
};

export function LogoMark({
  size = 32,
  className,
  ringColor = BRAND.navy,
  checkColor = BRAND.teal,
  animated = false,
  delay = 0,
  shimmer = false,
}: MarkProps) {
  const uid = useId().replace(/:/g, '');
  const height = (size * 420) / 372;

  if (!animated) {
    return (
      <svg
        width={size}
        height={height}
        viewBox={VIEWBOX}
        className={className}
        role="img"
        aria-label="CareProof"
      >
        <path d={RING_PATH} fill={ringColor} />
        <path d={CHECK_PATH} fill={checkColor} />
      </svg>
    );
  }

  const ease = [0.22, 1, 0.36, 1] as const;

  return (
    <svg
      width={size}
      height={height}
      viewBox={VIEWBOX}
      className={className}
      role="img"
      aria-label="CareProof"
      overflow="visible"
    >
      <defs>
        <linearGradient id={`${uid}-orbit`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={BRAND.teal} stopOpacity="0.35" />
          <stop offset="0.25" stopColor={BRAND.teal} />
          <stop offset="0.45" stopColor={ringColor} />
          <stop offset="1" stopColor={ringColor} />
        </linearGradient>
        <linearGradient id={`${uid}-sheen`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.85" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>

        {/* Ring is revealed by a thick stroke travelling along its arc */}
        <mask id={`${uid}-ringMask`} maskUnits="userSpaceOnUse" x="-200" y="-200" width="400" height="440">
          <motion.path
            d="M -96 96 A 136 136 0 0 1 117 -68"
            fill="none"
            stroke="#fff"
            strokeWidth={96}
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.85, delay: delay + 0.35, ease }}
          />
        </mask>

        {/* Check is wiped in left → right */}
        <mask id={`${uid}-checkMask`} maskUnits="userSpaceOnUse" x="-200" y="-200" width="400" height="440">
          <motion.rect
            x={-200}
            y={-200}
            height={440}
            fill="#fff"
            initial={{ width: 0 }}
            animate={{ width: 400 }}
            transition={{ duration: 0.55, delay: delay + 1.0, ease }}
          />
        </mask>

        <clipPath id={`${uid}-shape`}>
          <path d={RING_PATH} />
          <path d={CHECK_PATH} />
        </clipPath>
      </defs>

      {/* Orbit arc that "scans" over the mark, then dissolves into the ring */}
      <motion.path
        d="M -198 -52 A 205 205 0 0 1 150 -140"
        fill="none"
        stroke={`url(#${uid}-orbit)`}
        strokeWidth={9}
        strokeLinecap="round"
        initial={{ pathLength: 0, opacity: 1 }}
        animate={{ pathLength: 1, opacity: [1, 1, 0], scale: [1, 1, 0.82] }}
        style={{ transformOrigin: '0px 0px' }}
        transition={{ duration: 1.1, delay, times: [0, 0.7, 1], ease: 'easeInOut' }}
      />

      <g mask={`url(#${uid}-ringMask)`}>
        <path d={RING_PATH} fill={ringColor} />
      </g>

      <g mask={`url(#${uid}-checkMask)`}>
        <motion.path
          d={CHECK_PATH}
          fill={checkColor}
          initial={{ y: 10 }}
          animate={{ y: 0 }}
          transition={{ type: 'spring', stiffness: 220, damping: 14, delay: delay + 1.0 }}
        />
      </g>

      {shimmer && (
        <g clipPath={`url(#${uid}-shape)`} style={{ pointerEvents: 'none' }}>
          <motion.rect
            y={-260}
            width={90}
            height={560}
            fill={`url(#${uid}-sheen)`}
            style={{ rotate: 20, transformOrigin: 'center' }}
            initial={{ x: -320, opacity: 0 }}
            animate={{ x: 320, opacity: [0, 1, 1, 0] }}
            transition={{ duration: 0.9, delay: delay + 1.8, ease: 'easeInOut' }}
          />
        </g>
      )}
    </svg>
  );
}

type WordmarkProps = {
  className?: string;
  /** Stagger letters in (splash). */
  animated?: boolean;
  delay?: number;
  color?: string;
};

export function Wordmark({ className = '', animated = false, delay = 0, color }: WordmarkProps) {
  const letters = 'CareProof'.split('');
  const style = color ? { color } : undefined;

  if (!animated) {
    return (
      <span className={`font-display font-semibold tracking-tight ${className}`} style={style}>
        CareProof
      </span>
    );
  }

  return (
    <span
      className={`font-display font-semibold tracking-tight inline-flex overflow-hidden pb-[0.12em] ${className}`}
      style={style}
      aria-label="CareProof"
    >
      {letters.map((l, i) => (
        <motion.span
          key={i}
          aria-hidden="true"
          className="inline-block"
          initial={{ y: '110%', opacity: 0 }}
          animate={{ y: '0%', opacity: 1 }}
          transition={{ duration: 0.6, delay: delay + i * 0.045, ease: [0.22, 1, 0.36, 1] }}
        >
          {l}
        </motion.span>
      ))}
    </span>
  );
}

type LogoProps = {
  className?: string;
  markSize?: number;
  textClassName?: string;
  /** Light variant for dark backgrounds. */
  onDark?: boolean;
  subtitle?: string;
};

/** Mark + wordmark lock-up for headers. */
export function Logo({ className = '', markSize = 26, textClassName = 'text-[19px]', onDark = false, subtitle }: LogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 group ${className}`}>
      <motion.span
        className="inline-flex"
        whileHover={{ rotate: -6, scale: 1.06 }}
        transition={{ type: 'spring', stiffness: 300, damping: 14 }}
      >
        <LogoMark size={markSize} ringColor={onDark ? '#FFFFFF' : BRAND.navy} />
      </motion.span>
      <span className="flex flex-col leading-none">
        <Wordmark className={textClassName} color={onDark ? '#FFFFFF' : BRAND.navy} />
        {subtitle && (
          <span className="text-[10px] font-mono uppercase tracking-widest text-teal-300 mt-1">{subtitle}</span>
        )}
      </span>
    </span>
  );
}

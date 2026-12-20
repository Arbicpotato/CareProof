'use client';

import { motion } from 'framer-motion';

/**
 * A template re-mounts on every navigation, so each page eases in
 * (the branded overlay in BrandShell handles the cover / reveal).
 */
export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      className="flex flex-1 flex-col"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { motion } from 'framer-motion';
import { LOKALA_EASE } from './primitives';

/**
 * Smooth entrance transition for route changes inside AppShell / workspace layouts.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <motion.div
      key={pathname}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.42, ease: LOKALA_EASE }}
    >
      {children}
    </motion.div>
  );
}

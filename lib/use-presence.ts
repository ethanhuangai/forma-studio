'use client';

import { useEffect, useState } from 'react';

/**
 * Keeps a menu or panel mounted while its exit animation plays.
 * `mounted` tells you whether to render it; `closing` is true during the exit.
 */
export function usePresence(open: boolean, exitMs = 170) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      return;
    }
    if (!mounted) return;
    setClosing(true);
    const timer = setTimeout(() => {
      setMounted(false);
      setClosing(false);
    }, exitMs);
    return () => clearTimeout(timer);
    // Only react to open changes; mounted is read at the moment open flips.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, exitMs]);

  return { mounted, closing };
}

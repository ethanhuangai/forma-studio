import type { PointerEvent } from 'react';

/**
 * Gentle pointer tilt for cards, 2.4 degrees at most. Sets CSS variables on the
 * card; app/motion.css does the transform and respects reduced motion.
 * Touch and pen input are left alone, so taps never tilt anything.
 */
export function tiltMove(e: PointerEvent<HTMLElement>) {
  if (e.pointerType !== 'mouse') return;
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const px = (e.clientX - rect.left) / rect.width - 0.5;
  const py = (e.clientY - rect.top) / rect.height - 0.5;
  el.style.setProperty('--tilt-x', `${(-py * 2.4).toFixed(2)}deg`);
  el.style.setProperty('--tilt-y', `${(px * 2.4).toFixed(2)}deg`);
}

export function tiltLeave(e: PointerEvent<HTMLElement>) {
  const el = e.currentTarget;
  el.style.setProperty('--tilt-x', '0deg');
  el.style.setProperty('--tilt-y', '0deg');
}

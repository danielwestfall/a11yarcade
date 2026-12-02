import confetti from 'canvas-confetti';

/**
 * Triggers canvas-confetti only when reduced motion is NOT active
 * (respects both OS prefers-reduced-motion and the in-app Reduced Motion toggle).
 */
export function isReducedMotionActive() {
  if (typeof window === 'undefined') return true;
  if (document.body?.classList.contains('reduced-motion')) return true;
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return true;
  } catch {
    // ignore
  }
  return false;
}

export function fireConfetti(options = {}) {
  if (isReducedMotionActive()) return;
  try {
    confetti(options);
  } catch {
    // ignore canvas-confetti failures in headless environments
  }
}

export default fireConfetti;

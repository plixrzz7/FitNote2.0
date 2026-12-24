export type HapticPattern = 'tap' | 'lock' | 'warning' | 'success';

const HAPTIC_SEQUENCES: Record<HapticPattern, number[]> = {
  tap: [8],
  lock: [10, 32, 18],
  warning: [16, 40, 16],
  success: [12, 28, 22],
};

/**
 * Triggers subtle, non-intrusive tactile haptic feedback on supported touch devices.
 * Safely no-ops on SSR, desktop browsers, or when the user prefers reduced motion.
 */
export function triggerHaptic(pattern: HapticPattern = 'tap'): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return false;
  }
  if (typeof navigator.vibrate !== 'function') {
    return false;
  }
  try {
    return navigator.vibrate(HAPTIC_SEQUENCES[pattern]);
  } catch {
    return false;
  }
}

interface DocumentWithViewTransition {
  startViewTransition?: (updateCallback: () => void) => { finished: Promise<void> };
}

/**
 * Executes a React state transition inside the native View Transitions API when supported,
 * gracefully falling back to immediate execution on unsupported browsers or reduced-motion settings.
 */
export function runViewTransition(update: () => void): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    update();
    return;
  }
  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const doc = document as unknown as DocumentWithViewTransition;

  if (!prefersReduced && typeof doc.startViewTransition === 'function') {
    try {
      doc.startViewTransition(() => {
        update();
      });
      return;
    } catch {
      // Fall through to synchronous update
    }
  }
  update();
}

/**
 * Leading + cooldown request debouncer for API calls such as AI Fit Scan.
 * Prevents duplicate bursts from rapid clicks while allowing a single clean invocation per window.
 */
export function createRequestDebouncer(cooldownMs = 1_200) {
  let lastTriggerAt = 0;
  let pendingTimer: ReturnType<typeof setTimeout> | null = null;

  return {
    canFire(now = Date.now()): boolean {
      return now - lastTriggerAt >= cooldownMs;
    },
    markFired(now = Date.now()): void {
      lastTriggerAt = now;
    },
    scheduleTrailing(fn: () => void, delayMs = 260): void {
      if (pendingTimer !== null) {
        clearTimeout(pendingTimer);
      }
      pendingTimer = setTimeout(() => {
        pendingTimer = null;
        fn();
      }, delayMs);
    },
    cancel(): void {
      if (pendingTimer !== null) {
        clearTimeout(pendingTimer);
        pendingTimer = null;
      }
    },
  };
}

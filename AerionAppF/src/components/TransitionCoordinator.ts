import {useEffect, useRef, useState, type MutableRefObject} from 'react';
import {AccessibilityInfo} from 'react-native';

const activeLocks = new Map<symbol, ReturnType<typeof setTimeout>>();
let navWindowTimer: ReturnType<typeof setTimeout> | null = null;
const navWindowToken = Symbol('navigation-window');

let cachedReduceMotion = false;

export async function queryReduceMotion(): Promise<boolean> {
  try {
    const enabled = Boolean(await AccessibilityInfo.isReduceMotionEnabled());
    cachedReduceMotion = enabled;
    return enabled;
  } catch {
    return false;
  }
}

export function getCachedReduceMotion(): boolean {
  return cachedReduceMotion;
}

/**
 * Acquires a ref-counted lock while a page or popup transition is running so
 * trigger/close buttons ignore rapid double-taps until the animation finishes.
 * Automatically releases after `maxDurationMs` to prevent stale locks.
 */
export function acquireTransitionLock(maxDurationMs = 900): () => void {
  const token = Symbol('transition-lock');
  const failsafeTimer = setTimeout(() => {
    activeLocks.delete(token);
  }, maxDurationMs);
  activeLocks.set(token, failsafeTimer);

  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    const timer = activeLocks.get(token);
    if (timer) {
      clearTimeout(timer);
    }
    activeLocks.delete(token);
  };
}

/**
 * Keeps global trigger buttons locked across an outgoing screen unmount
 * while the incoming screen completes its entry transition (`durationMs`).
 */
export function lockNavigationWindow(durationMs: number): void {
  if (durationMs <= 0) {
    return;
  }
  if (navWindowTimer) {
    clearTimeout(navWindowTimer);
  }
  navWindowTimer = setTimeout(() => {
    navWindowTimer = null;
    activeLocks.delete(navWindowToken);
  }, durationMs);
  activeLocks.set(navWindowToken, navWindowTimer);
}

/**
 * Returns true while any page or popup open/close transition is actively running.
 */
export function isAnyTransitionRunning(): boolean {
  return activeLocks.size > 0;
}

/**
 * Reactive hook exposing whether system Reduce Motion accessibility mode is active,
 * kept synchronized with a mutable ref for synchronous transition checks.
 */
export function useSystemReduceMotion(): {
  reduceMotion: boolean;
  reduceMotionRef: MutableRefObject<boolean>;
} {
  const [reduceMotion, setReduceMotion] = useState(cachedReduceMotion);
  const reduceMotionRef = useRef(cachedReduceMotion);

  useEffect(() => {
    let mounted = true;
    queryReduceMotion().then(enabled => {
      if (mounted) {
        reduceMotionRef.current = enabled;
        setReduceMotion(enabled);
      }
    });

    const subscription = AccessibilityInfo.addEventListener?.(
      'reduceMotionChanged',
      enabled => {
        const next = Boolean(enabled);
        cachedReduceMotion = next;
        if (mounted) {
          reduceMotionRef.current = next;
          setReduceMotion(next);
        }
      },
    );

    return () => {
      mounted = false;
      subscription?.remove?.();
    };
  }, []);

  return {reduceMotion, reduceMotionRef};
}

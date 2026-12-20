import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';
import {Animated, Platform, StatusBar} from 'react-native';

export interface MorphTargetRect {
  cx: number;
  cy: number;
  size: number;
}

export type OpeningMorphMode = 'idle' | 'home' | 'role' | 'done';

export interface StartMorphOptions {
  mode: 'home' | 'role';
  includeSos?: boolean;
  onSettled?: () => void;
}

export interface OpeningTransitionContextValue {
  hasProvider: boolean;
  mode: OpeningMorphMode;
  includeSos: boolean;
  isOverlayActive: boolean;
  /** Shared `0..1` reveal value synchronized with the shrinking iris morph (1 when idle/done). */
  contentRevealAnim: Animated.Value;
  /** Shared `0..1` reveal value for SOS white ring + label + pulse right as lower circle lands. */
  sosRevealAnim: Animated.Value;
  headerLogoTarget: MorphTargetRect | null;
  sosTarget: MorphTargetRect | null;
  roleLogoTarget: MorphTargetRect | null;
  registerHeaderLogoTarget: (rect: MorphTargetRect) => void;
  registerSosTarget: (rect: MorphTargetRect) => void;
  registerRoleLogoTarget: (rect: MorphTargetRect) => void;
  measureOverlayRelative: (
    measureFn: (
      cb: (x: number, y: number, width: number, height: number) => void,
    ) => void,
    onMeasured: (rect: MorphTargetRect) => void,
  ) => void;
  setOverlayOrigin: (x: number, y: number) => void;
  beginMorph: (opts: StartMorphOptions) => void;
  completeMorph: () => void;
  resetForTestOrLogout: () => void;
}

const DEFAULT_REVEAL = new Animated.Value(1);

const NOOP_CONTEXT: OpeningTransitionContextValue = {
  hasProvider: false,
  mode: 'done',
  includeSos: false,
  isOverlayActive: false,
  contentRevealAnim: DEFAULT_REVEAL,
  sosRevealAnim: DEFAULT_REVEAL,
  headerLogoTarget: null,
  sosTarget: null,
  roleLogoTarget: null,
  registerHeaderLogoTarget: () => {},
  registerSosTarget: () => {},
  registerRoleLogoTarget: () => {},
  measureOverlayRelative: () => {},
  setOverlayOrigin: () => {},
  beginMorph: () => {},
  completeMorph: () => {},
  resetForTestOrLogout: () => {},
};

const OpeningTransitionContext =
  createContext<OpeningTransitionContextValue>(NOOP_CONTEXT);

export function useOpeningTransition(): OpeningTransitionContextValue {
  return useContext(OpeningTransitionContext);
}

export function getFallbackHeaderLogoTarget(topInset?: number): MorphTargetRect {
  const resolvedTop =
    typeof topInset === 'number' && topInset > 0
      ? topInset
      : Platform.OS === 'android'
        ? (StatusBar.currentHeight ?? 24)
        : 44;
  return {
    cx: 24 + 18,
    cy: resolvedTop + 33,
    size: 36,
  };
}

export function getFallbackSosTarget(
  windowWidth: number,
  windowHeight: number,
): MorphTargetRect {
  const dockBottom = Platform.OS === 'ios' ? 22 : 16;
  const dockHeight = 74;
  const sosSize = 70;
  // sosWrapper top: -18 relative to dockAnchor top
  const cy = windowHeight - dockBottom - dockHeight - 18 + sosSize / 2;
  return {
    cx: windowWidth / 2,
    cy,
    size: sosSize,
  };
}

export function OpeningTransitionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [mode, setMode] = useState<OpeningMorphMode>('idle');
  const [includeSos, setIncludeSos] = useState(false);

  const [headerLogoTarget, setHeaderLogoTarget] =
    useState<MorphTargetRect | null>(null);
  const [sosTarget, setSosTarget] = useState<MorphTargetRect | null>(null);
  const [roleLogoTarget, setRoleLogoTarget] =
    useState<MorphTargetRect | null>(null);

  const overlayOriginRef = useRef<{x: number; y: number}>({x: 0, y: 0});
  const onSettledRef = useRef<(() => void) | undefined>(undefined);
  const contentRevealAnim = useRef(new Animated.Value(1)).current;
  const sosRevealAnim = useRef(new Animated.Value(1)).current;

  const setOverlayOrigin = useCallback((x: number, y: number) => {
    overlayOriginRef.current = {x, y};
  }, []);

  const registerHeaderLogoTarget = useCallback((rect: MorphTargetRect) => {
    if (rect.size > 0 && Number.isFinite(rect.cx) && Number.isFinite(rect.cy)) {
      setHeaderLogoTarget(rect);
    }
  }, []);

  const registerSosTarget = useCallback((rect: MorphTargetRect) => {
    if (rect.size > 0 && Number.isFinite(rect.cx) && Number.isFinite(rect.cy)) {
      setSosTarget(rect);
    }
  }, []);

  const registerRoleLogoTarget = useCallback((rect: MorphTargetRect) => {
    if (rect.size > 0 && Number.isFinite(rect.cx) && Number.isFinite(rect.cy)) {
      setRoleLogoTarget(rect);
    }
  }, []);

  const measureOverlayRelative = useCallback(
    (
      measureFn: (
        cb: (x: number, y: number, width: number, height: number) => void,
      ) => void,
      onMeasured: (rect: MorphTargetRect) => void,
    ) => {
      try {
        measureFn((x, y, width, height) => {
          if (width > 0 && height > 0) {
            const ox = overlayOriginRef.current.x;
            const oy = overlayOriginRef.current.y;
            onMeasured({
              cx: x - ox + width / 2,
              cy: y - oy + height / 2,
              size: Math.min(width, height),
            });
          }
        });
      } catch {
        // Safe fallback in headless tests
      }
    },
    [],
  );

  const beginMorph = useCallback(
    (opts: StartMorphOptions) => {
      onSettledRef.current = opts.onSettled;
      contentRevealAnim.setValue(0);
      sosRevealAnim.setValue(opts.mode === 'home' && opts.includeSos ? 0 : 1);
      setIncludeSos(Boolean(opts.includeSos));
      setMode(opts.mode);
    },
    [contentRevealAnim, sosRevealAnim],
  );

  const completeMorph = useCallback(() => {
    contentRevealAnim.setValue(1);
    sosRevealAnim.setValue(1);
    const cb = onSettledRef.current;
    onSettledRef.current = undefined;
    setMode('done');
    cb?.();
  }, [contentRevealAnim, sosRevealAnim]);

  const resetForTestOrLogout = useCallback(() => {
    contentRevealAnim.setValue(1);
    sosRevealAnim.setValue(1);
    onSettledRef.current = undefined;
    setMode('done');
  }, [contentRevealAnim, sosRevealAnim]);

  const isOverlayActive = mode === 'home' || mode === 'role';

  const value = useMemo<OpeningTransitionContextValue>(
    () => ({
      hasProvider: true,
      mode,
      includeSos,
      isOverlayActive,
      contentRevealAnim,
      sosRevealAnim,
      headerLogoTarget,
      sosTarget,
      roleLogoTarget,
      registerHeaderLogoTarget,
      registerSosTarget,
      registerRoleLogoTarget,
      measureOverlayRelative,
      setOverlayOrigin,
      beginMorph,
      completeMorph,
      resetForTestOrLogout,
    }),
    [
      mode,
      includeSos,
      isOverlayActive,
      contentRevealAnim,
      sosRevealAnim,
      headerLogoTarget,
      sosTarget,
      roleLogoTarget,
      registerHeaderLogoTarget,
      registerSosTarget,
      registerRoleLogoTarget,
      measureOverlayRelative,
      setOverlayOrigin,
      beginMorph,
      completeMorph,
      resetForTestOrLogout,
    ],
  );

  return (
    <OpeningTransitionContext.Provider value={value}>
      {children}
    </OpeningTransitionContext.Provider>
  );
}

import React, {useEffect, useRef, useState} from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {AerionAnimatedLogoMark} from './AerionAnimatedLogoMark';
import {
  getFallbackHeaderLogoTarget,
  getFallbackSosTarget,
  useOpeningTransition,
} from './OpeningTransitionContext';

const INTRO_LOGO_SIZE = 196;
const TOP_CIRCLE_BASE = 600;
const BOTTOM_CIRCLE_BASE = 500;
const MORPH_EASING = Easing.bezier(0.16, 1, 0.3, 1);
const CIRCLE_SHRINK_EASING = Easing.bezier(0.22, 0.88, 0.32, 1);

/**
 * Full-screen root morph overlay (`useNativeDriver: true`, 60fps):
 * - Case 1 (`mode === 'home'`): Black screen splits into two shrinking black circles:
 *   upper circle + Aerion logo shrink up-left into `DashboardTopBar` `AppLogo` (`36px`),
 *   while lower black circle shrinks down-center into the `SOS` orb (`70px`), revealing the Dashboard cleanly.
 * - Case 2 (`mode === 'role'`): Single black iris + Aerion logo shrink smoothly directly into
 *   the centered `108px` `AppLogo` on the Login / Role screen, then turn off cleanly.
 */
export function AerionOpeningOverlay() {
  const {width: winW, height: winH} = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const {
    mode,
    includeSos,
    isOverlayActive,
    contentRevealAnim,
    sosRevealAnim,
    headerLogoTarget,
    sosTarget,
    roleLogoTarget,
    setOverlayOrigin,
    completeMorph,
  } = useOpeningTransition();

  const rootRef = useRef<View | null>(null);
  const [layoutSize, setLayoutSize] = useState<{w: number; h: number}>({
    w: winW,
    h: winH,
  });

  const morphAnim = useRef(new Animated.Value(0)).current;
  const circleScaleAnim = useRef(new Animated.Value(0)).current;
  const veilOpacity = useRef(new Animated.Value(1)).current;
  const overlayFadeOpacity = useRef(new Animated.Value(1)).current;
  const reducedMotionRef = useRef(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then(v => {
        reducedMotionRef.current = Boolean(v);
      })
      .catch(() => {});
  }, []);

  const [lockedTargets, setLockedTargets] = useState<{
    mode: 'home' | 'role';
    includeSos: boolean;
    top: {cx: number; cy: number; size: number};
    bot: {cx: number; cy: number; size: number};
  } | null>(null);

  const runningForModeRef = useRef<string | null>(null);
  const latestTargetsRef = useRef({
    headerLogoTarget,
    sosTarget,
    roleLogoTarget,
    insetsTop: insets.top,
    w: layoutSize.w || winW,
    h: layoutSize.h || winH,
  });
  latestTargetsRef.current = {
    headerLogoTarget,
    sosTarget,
    roleLogoTarget,
    insetsTop: insets.top,
    w: layoutSize.w || winW,
    h: layoutSize.h || winH,
  };

  const measureRoot = () => {
    try {
      rootRef.current?.measureInWindow?.((x, y) => {
        if (Number.isFinite(x) && Number.isFinite(y)) {
          setOverlayOrigin(x, y);
        }
      });
    } catch {
      // Safe no-op in headless tests
    }
  };

  useEffect(() => {
    if (!isOverlayActive) {
      runningForModeRef.current = null;
      setLockedTargets(null);
      return;
    }

    const activeMode = mode === 'home' ? 'home' : 'role';
    if (runningForModeRef.current === activeMode) {
      return;
    }

    let cancelled = false;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    let animRef: Animated.CompositeAnimation | null = null;
    const isJestEnv =
      typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);

    morphAnim.setValue(0);
    circleScaleAnim.setValue(0);
    veilOpacity.setValue(1);
    overlayFadeOpacity.setValue(1);

    const startTime = Date.now();
    const maxWaitMs = isJestEnv ? 0 : 24;

    const launchMorph = () => {
      if (cancelled) {
        return;
      }
      if (reducedMotionRef.current) {
        completeMorph();
        return;
      }

      const snap = latestTargetsRef.current;
      const resolvedTop =
        activeMode === 'home'
          ? (snap.headerLogoTarget ?? getFallbackHeaderLogoTarget(snap.insetsTop))
          : (snap.roleLogoTarget ?? {
              cx: snap.w / 2,
              cy: snap.h * 0.36,
              size: 108,
            });
      const resolvedBot =
        snap.sosTarget ?? getFallbackSosTarget(snap.w, snap.h);

      runningForModeRef.current = activeMode;
      setLockedTargets({
        mode: activeMode,
        includeSos: activeMode === 'home' && includeSos,
        top: resolvedTop,
        bot: resolvedBot,
      });

      const morphDuration = activeMode === 'home' ? 620 : 540;
      const revealDelay = activeMode === 'home' ? 120 : 140;
      const revealDuration = activeMode === 'home' ? 440 : 380;

      const animations: Animated.CompositeAnimation[] = [
        // Fade initial solid black veil once the overlapping circles take over
        Animated.timing(veilOpacity, {
          toValue: 0,
          duration: 90,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(morphAnim, {
          toValue: 1,
          duration: morphDuration,
          easing: MORPH_EASING,
          useNativeDriver: true,
        }),
        Animated.timing(circleScaleAnim, {
          toValue: 1,
          duration: morphDuration,
          easing: CIRCLE_SHRINK_EASING,
          useNativeDriver: true,
        }),
        Animated.sequence([
          Animated.delay(revealDelay),
          Animated.timing(contentRevealAnim, {
            toValue: 1,
            duration: revealDuration,
            easing: MORPH_EASING,
            useNativeDriver: true,
          }),
        ]),
      ];

      if (activeMode === 'home' && includeSos) {
        animations.push(
          Animated.sequence([
            Animated.delay(Math.round(morphDuration * 0.66)),
            Animated.timing(sosRevealAnim, {
              toValue: 1,
              duration: 240,
              easing: MORPH_EASING,
              useNativeDriver: true,
            }),
          ]),
        );
      }

      animRef = Animated.parallel(animations);
      animRef.start(({finished}) => {
        if (!finished || cancelled) {
          return;
        }
        const fadeOut = Animated.timing(overlayFadeOpacity, {
          toValue: 0,
          duration: 70,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        });
        animRef = fadeOut;
        fadeOut.start(() => {
          if (!cancelled) {
            completeMorph();
          }
        });
      });
    };

    const waitForTargets = () => {
      if (cancelled) {
        return;
      }
      const snap = latestTargetsRef.current;
      const hasMeasured =
        activeMode === 'home'
          ? Boolean(snap.headerLogoTarget && (!includeSos || snap.sosTarget))
          : Boolean(snap.roleLogoTarget);
      if (hasMeasured || Date.now() - startTime >= maxWaitMs) {
        launchMorph();
        return;
      }
      pollTimer = setTimeout(waitForTargets, 8);
    };

    waitForTargets();

    return () => {
      cancelled = true;
      if (pollTimer) {
        clearTimeout(pollTimer);
      }
      animRef?.stop();
    };
  }, [
    isOverlayActive,
    mode,
    includeSos,
    morphAnim,
    circleScaleAnim,
    veilOpacity,
    overlayFadeOpacity,
    contentRevealAnim,
    sosRevealAnim,
    completeMorph,
  ]);

  const w = layoutSize.w || winW;
  const h = layoutSize.h || winH;
  const startX = w / 2;
  const startY = h / 2;

  const activeTop =
    lockedTargets?.top ??
    (mode === 'home'
      ? (headerLogoTarget ?? getFallbackHeaderLogoTarget(insets.top))
      : (roleLogoTarget ?? {cx: startX, cy: h * 0.36, size: 108}));
  const activeBot = lockedTargets?.bot ?? sosTarget ?? getFallbackSosTarget(w, h);
  const showSosCircle =
    lockedTargets?.includeSos ?? (mode === 'home' && includeSos);

  const initTopScale = Math.ceil(Math.hypot(w, h) * 1.15) / TOP_CIRCLE_BASE;
  const finalTopScale = Math.max(0.03, activeTop.size / TOP_CIRCLE_BASE);

  const initBotScale =
    Math.max(w * 1.05, h * 0.68) / BOTTOM_CIRCLE_BASE;
  const finalBotScale = Math.max(0.05, activeBot.size / BOTTOM_CIRCLE_BASE);

  const topCenterX = morphAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [startX, activeTop.cx],
  });
  const topCenterY = morphAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [startY, activeTop.cy],
  });
  const topScale = circleScaleAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [initTopScale, finalTopScale],
  });
  const logoScale = morphAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, activeTop.size / INTRO_LOGO_SIZE],
  });

  const botCenterX = morphAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [startX, activeBot.cx],
  });
  const botCenterY = morphAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [h * 0.66, activeBot.cy],
  });
  const botScale = circleScaleAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [initBotScale, finalBotScale],
  });

  return (
    <View
      ref={rootRef}
      pointerEvents="none"
      onLayout={e => {
        const {width, height} = e.nativeEvent.layout;
        if (width > 0 && height > 0) {
          setLayoutSize({w: width, h: height});
        }
        measureRoot();
      }}
      style={styles.overlayAnchor}>
      {isOverlayActive ? (
        <Animated.View
          style={[styles.overlayCanvas, {opacity: overlayFadeOpacity}]}
          testID="aerion-opening-morph-overlay">
          {/* Initial solid black cover before circles separate cleanly */}
          <Animated.View
            style={[styles.solidBlackVeil, {opacity: veilOpacity}]}
          />

          {/* Lower black circle morphing into SOS orb (Case 1 Patient Home) */}
          {showSosCircle ? (
            <Animated.View
              style={[
                styles.bottomBlackCircle,
                {
                  transform: [
                    {translateX: botCenterX},
                    {translateY: botCenterY},
                    {scale: botScale},
                  ],
                },
              ]}
              testID="opening-morph-sos-circle"
            />
          ) : null}

          {/* Upper black circle shrinking into target AppLogo (Header or Role center) */}
          <Animated.View
            style={[
              styles.topBlackCircle,
              {
                transform: [
                  {translateX: topCenterX},
                  {translateY: topCenterY},
                  {scale: topScale},
                ],
              },
            ]}
            testID="opening-morph-logo-circle"
          />

          {/* Completed Aerion Logo gliding cleanly inside the shrinking upper circle */}
          <Animated.View
            style={[
              styles.flyingLogoWrap,
              {
                transform: [
                  {translateX: topCenterX},
                  {translateY: topCenterY},
                  {scale: logoScale},
                ],
              },
            ]}>
            <AerionAnimatedLogoMark size={INTRO_LOGO_SIZE} staticComplete />
          </Animated.View>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  overlayAnchor: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9999,
    elevation: 9999,
  },
  overlayCanvas: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
  },
  solidBlackVeil: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#000000',
  },
  topBlackCircle: {
    position: 'absolute',
    left: -TOP_CIRCLE_BASE / 2,
    top: -TOP_CIRCLE_BASE / 2,
    width: TOP_CIRCLE_BASE,
    height: TOP_CIRCLE_BASE,
    borderRadius: TOP_CIRCLE_BASE / 2,
    backgroundColor: '#000000',
  },
  bottomBlackCircle: {
    position: 'absolute',
    left: -BOTTOM_CIRCLE_BASE / 2,
    top: -BOTTOM_CIRCLE_BASE / 2,
    width: BOTTOM_CIRCLE_BASE,
    height: BOTTOM_CIRCLE_BASE,
    borderRadius: BOTTOM_CIRCLE_BASE / 2,
    backgroundColor: '#000000',
  },
  flyingLogoWrap: {
    position: 'absolute',
    left: -INTRO_LOGO_SIZE / 2,
    top: -INTRO_LOGO_SIZE / 2,
    width: INTRO_LOGO_SIZE,
    height: INTRO_LOGO_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

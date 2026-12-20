import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  Animated,
  Dimensions,
  Easing,
  StatusBar,
  StyleSheet,
  View,
  type ImageSourcePropType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {COLORS} from '../theme/colors';
import {FONT_FAMILIES} from '../theme/typography';
import {AerionAnimatedLogoMark} from './AerionAnimatedLogoMark';
import {getRecentTapOrigin} from './TransitionOrigin';

export interface SplashThemeColors {
  background: string;
  primary: string;
  text: string;
  mutedText: string;
}

export interface ReusableSplashScreenProps {
  logo: ImageSourcePropType;
  title: string;
  tagline?: string;
  colors: SplashThemeColors;
  /** Time from mount (ms) when splash exit starts (default 2500ms). */
  holdDuration?: number;
  /** Optional circular crop around square logos inside halo rings (default true). */
  logoRounded?: boolean;
  /** Optional tint applied for monochrome logo assets. */
  logoTintColor?: string;
  /** Logo diameter in px (default 116 to harmonize with landing screens). */
  logoSize?: number;
  /** Render transparent canvas when nested over an existing ambient background. */
  transparentBackground?: boolean;
  /** Target opacity at end of splash exit for seamless handoff (default 0). */
  exitOpacityTo?: number;
  /** Target vertical slide at end of splash exit (default -8). */
  exitTranslateYTo?: number;
  /** Skip exit fade when handing off directly to `AerionOpeningOverlay` at 100% black. */
  skipExitFade?: boolean;
  onFinish: () => void;
  testID?: string;
}

export interface ScreenTransitionEntryProps {
  children: React.ReactNode;
  skip?: boolean;
  duration?: number;
  translateYStart?: number;
  scaleStart?: number;
  /** Optional starting opacity for handoff transitions (default 0). */
  initialOpacity?: number;
  /** Expand screen smoothly from the button coordinates that triggered navigation. */
  originTransform?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

interface ScreenExitContextValue {
  dismissWithCollapse: (onDone: () => void) => void;
}

const ScreenExitContext = createContext<ScreenExitContextValue>({
  dismissWithCollapse: onDone => onDone(),
});

export function useScreenExit() {
  return useContext(ScreenExitContext);
}

const SPLASH_CURVE = Easing.bezier(0.22, 1, 0.36, 1);
const EXIT_CURVE = Easing.in(Easing.ease);

const EXIT_DURATION_MS = 220;
const SCREEN_IN_DURATION_MS = 380;
const SCREEN_IN_TRANSLATE_Y = 10;
const REDUCED_HOLD_MS = 220;

/**
 * Reusable minimal splash screen adapting dynamically to any logo, title,
 * optional tagline, and light/dark color theme.
 *
 * Sequence (~3.1s total):
 * - 0ms – 660ms: Container fades in (0 -> 1) and scales (0.93 -> 1)
 * - 660ms – 2500ms: Holds steady
 * - 2500ms – 2720ms: Exits cleanly (opacity 1 -> 0, translateY 0 -> -8) -> triggers onFinish
 */
export function ReusableSplashScreen({
  title,
  holdDuration = 1650,
  logoSize = 196,
  exitOpacityTo = 0,
  skipExitFade = false,
  onFinish,
  testID = 'reusable-splash-screen',
}: ReusableSplashScreenProps) {
  const containerOpacity = useRef(new Animated.Value(1)).current;
  const legProgress = useRef(new Animated.Value(0)).current;
  const inhalerProgress = useRef(new Animated.Value(0)).current;
  const pumpProgress = useRef(new Animated.Value(0)).current;
  const puffProgress = useRef(new Animated.Value(0)).current;
  const cloudProgress = useRef(new Animated.Value(0)).current;

  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  useEffect(() => {
    let mounted = true;
    let holdTimer: ReturnType<typeof setTimeout> | null = null;
    let safetyTimer: ReturnType<typeof setTimeout> | null = null;
    let seqAnim: Animated.CompositeAnimation | null = null;
    let exitAnim: Animated.CompositeAnimation | null = null;
    let finishedCalled = false;

    const completeSplash = () => {
      if (!mounted || finishedCalled) {
        return;
      }
      finishedCalled = true;
      onFinishRef.current();
    };

    const fluidEase = Easing.bezier(0.16, 1, 0.3, 1);
    const pressDownEase = Easing.bezier(0.32, 0, 0.2, 1);

    // Strictly sequential choreography (starts immediately on frame 0):
    // 1. Half "A" diagonal leg sweeps in cleanly (0–260ms)
    // 2. Inhaler barrel + blue cap + crossbar settle smoothly (260–560ms)
    // 3. Canister cap presses DOWN cleanly (560–720ms)
    // 4. ONLY AFTER trigger hits bottom (720ms): aerosol mist sprays left (720–1060ms) while cap rebounds (720–940ms)
    // 5. ONLY AFTER spray finishes (1060ms): white cloud blooms smoothly behind (1060–1400ms)
    // -> As soon as cloud reaches full bloom, closing morph starts immediately!
    seqAnim = Animated.parallel([
      Animated.timing(legProgress, {
        toValue: 1,
        duration: 260,
        easing: fluidEase,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(260),
        Animated.timing(inhalerProgress, {
          toValue: 1,
          duration: 300,
          easing: fluidEase,
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.delay(560),
        Animated.timing(pumpProgress, {
          toValue: 1,
          duration: 160,
          easing: pressDownEase,
          useNativeDriver: true,
        }),
        Animated.timing(pumpProgress, {
          toValue: 0,
          duration: 220,
          easing: fluidEase,
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.delay(720),
        Animated.timing(puffProgress, {
          toValue: 1,
          duration: 340,
          easing: fluidEase,
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.delay(1060),
        Animated.timing(cloudProgress, {
          toValue: 1,
          duration: 340,
          easing: fluidEase,
          useNativeDriver: true,
        }),
      ]),
    ]);
    seqAnim.start(({finished}) => {
      if (finished && mounted && skipExitFade) {
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
        completeSplash();
      }
    });

    holdTimer = setTimeout(() => {
      if (!mounted) {
        return;
      }
      if (skipExitFade) {
        completeSplash();
        return;
      }
      exitAnim = Animated.timing(containerOpacity, {
        toValue: exitOpacityTo,
        duration: EXIT_DURATION_MS,
        easing: EXIT_CURVE,
        useNativeDriver: true,
      });
      exitAnim.start(({finished}) => {
        if (finished) {
          completeSplash();
        }
      });
      safetyTimer = setTimeout(completeSplash, EXIT_DURATION_MS + 60);
    }, Math.max(1200, holdDuration));

    AccessibilityInfo.isReduceMotionEnabled()
      .then(enabled => {
        if (!mounted || !enabled) {
          return;
        }
        seqAnim?.stop();
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
        legProgress.setValue(1);
        inhalerProgress.setValue(1);
        pumpProgress.setValue(0);
        puffProgress.setValue(0);
        cloudProgress.setValue(1);
        holdTimer = setTimeout(completeSplash, REDUCED_HOLD_MS);
      })
      .catch(() => {});

    return () => {
      mounted = false;
      if (holdTimer) {
        clearTimeout(holdTimer);
      }
      if (safetyTimer) {
        clearTimeout(safetyTimer);
      }
      seqAnim?.stop();
      exitAnim?.stop();
    };
  }, [
    holdDuration,
    exitOpacityTo,
    skipExitFade,
    containerOpacity,
    legProgress,
    inhalerProgress,
    pumpProgress,
    puffProgress,
    cloudProgress,
  ]);

  const wordmarkText = title.trim().toLowerCase() === 'aerion' ? 'Aerion' : title;

  return (
    <Animated.View
      style={[
        styles.introBlackRoot,
        {opacity: containerOpacity},
      ]}
      testID={testID}>
      <StatusBar translucent barStyle="light-content" backgroundColor="#000000" />

      <View
        style={styles.introLockup}
        testID="splash-brand-title"
        accessibilityRole="header"
        accessibilityLabel={wordmarkText}>
        <AerionAnimatedLogoMark
          size={logoSize}
          legProgress={legProgress}
          inhalerProgress={inhalerProgress}
          pumpProgress={pumpProgress}
          puffProgress={puffProgress}
          cloudProgress={cloudProgress}
        />
      </View>
    </Animated.View>
  );
}

/**
 * Reusable screen-entry & exit container transform (`useNativeDriver: true`):
 * - Opens smoothly out of the tapped trigger button (`scale -> 1`, `translateX/Y -> 0`, `opacity -> 1`)
 *   or via clean vertical settle when triggered after Splash (`originTransform={false}`).
 * - Provides `dismissWithCollapse(cb)` via `useScreenExit()` so closing folds back toward that origin.
 */
export function ScreenTransitionEntry({
  children,
  skip = false,
  duration = SCREEN_IN_DURATION_MS,
  translateYStart = SCREEN_IN_TRANSLATE_Y,
  scaleStart = 1,
  initialOpacity = 0,
  originTransform = true,
  style,
  testID,
}: ScreenTransitionEntryProps) {
  const initialOriginRef = useRef(
    !skip && originTransform ? getRecentTapOrigin(850) : null,
  );
  const reducedMotionRef = useRef(false);
  const isExitingRef = useRef(false);
  const [isExiting, setIsExiting] = useState(false);

  const delta = useMemo(() => {
    const origin = initialOriginRef.current;
    if (!origin) {
      return {
        hasOrigin: false,
        dx: 0,
        dy: translateYStart,
        startScale: scaleStart,
      };
    }
    const {width: winW, height: winH} = Dimensions.get('window');
    return {
      hasOrigin: true,
      dx: Math.max(-165, Math.min(165, (origin.cx - winW / 2) * 0.62)),
      dy: Math.max(-260, Math.min(260, (origin.cy - winH / 2) * 0.62)),
      startScale: 0.76,
    };
  }, [translateYStart, scaleStart]);

  const opacity = useRef(
    new Animated.Value(skip ? 1 : delta.hasOrigin ? 0.16 : initialOpacity),
  ).current;
  const translateX = useRef(new Animated.Value(skip ? 0 : delta.dx)).current;
  const translateY = useRef(new Animated.Value(skip ? 0 : delta.dy)).current;
  const scale = useRef(new Animated.Value(skip ? 1 : delta.startScale)).current;
  const activeAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (skip) {
      opacity.setValue(1);
      translateX.setValue(0);
      translateY.setValue(0);
      scale.setValue(1);
      return;
    }

    let mounted = true;

    const runEntry = async () => {
      let reduced = false;
      try {
        reduced = Boolean(await AccessibilityInfo.isReduceMotionEnabled());
      } catch {
        reduced = false;
      }
      reducedMotionRef.current = reduced;
      if (!mounted) {
        return;
      }

      if (reduced) {
        opacity.setValue(1);
        translateX.setValue(0);
        translateY.setValue(0);
        scale.setValue(1);
        return;
      }

      opacity.setValue(delta.hasOrigin ? 0.16 : initialOpacity);
      translateX.setValue(delta.dx);
      translateY.setValue(delta.dy);
      scale.setValue(delta.startScale);

      const animations: Animated.CompositeAnimation[] = [
        Animated.timing(opacity, {
          toValue: 1,
          duration: delta.hasOrigin ? Math.round(duration * 0.7) : duration,
          easing: SPLASH_CURVE,
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: 0,
          duration,
          easing: SPLASH_CURVE,
          useNativeDriver: true,
        }),
      ];
      if (delta.dx !== 0) {
        animations.push(
          Animated.timing(translateX, {
            toValue: 0,
            duration,
            easing: SPLASH_CURVE,
            useNativeDriver: true,
          }),
        );
      }
      if (delta.startScale !== 1) {
        animations.push(
          Animated.timing(scale, {
            toValue: 1,
            duration,
            easing: SPLASH_CURVE,
            useNativeDriver: true,
          }),
        );
      }

      activeAnimRef.current = Animated.parallel(animations);
      activeAnimRef.current.start();
    };

    runEntry();

    return () => {
      mounted = false;
      activeAnimRef.current?.stop();
      if (exitTimerRef.current) {
        clearTimeout(exitTimerRef.current);
      }
    };
  }, [
    skip,
    duration,
    initialOpacity,
    delta,
    opacity,
    translateX,
    translateY,
    scale,
  ]);

  const dismissWithCollapse = useCallback(
    (onDone: () => void) => {
      if (isExitingRef.current) {
        return;
      }
      const isJestEnv =
        typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);
      if (skip || reducedMotionRef.current || isJestEnv) {
        onDone();
        return;
      }

      isExitingRef.current = true;
      setIsExiting(true);
      activeAnimRef.current?.stop();

      const closeDuration = 175;
      const targetScale = delta.hasOrigin ? 0.78 : 0.94;
      const targetDx = delta.hasOrigin ? delta.dx * 0.75 : 0;
      const targetDy = delta.hasOrigin ? delta.dy * 0.75 : 10;

      let completed = false;
      const finish = () => {
        if (completed) {
          return;
        }
        completed = true;
        if (exitTimerRef.current) {
          clearTimeout(exitTimerRef.current);
          exitTimerRef.current = null;
        }
        onDone();
      };

      activeAnimRef.current = Animated.parallel([
        Animated.timing(opacity, {
          toValue: 0,
          duration: closeDuration,
          easing: EXIT_CURVE,
          useNativeDriver: true,
        }),
        Animated.timing(translateX, {
          toValue: targetDx,
          duration: closeDuration,
          easing: EXIT_CURVE,
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: targetDy,
          duration: closeDuration,
          easing: EXIT_CURVE,
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: targetScale,
          duration: closeDuration,
          easing: EXIT_CURVE,
          useNativeDriver: true,
        }),
      ]);
      activeAnimRef.current.start(({finished}) => {
        if (finished) {
          finish();
        }
      });
      exitTimerRef.current = setTimeout(finish, closeDuration + 24);
    },
    [skip, delta, opacity, translateX, translateY, scale],
  );

  const contextValue = useMemo(
    () => ({dismissWithCollapse}),
    [dismissWithCollapse],
  );

  const needsScale = delta.startScale !== 1 || delta.hasOrigin || isExiting;
  const needsX = delta.dx !== 0 || isExiting;

  return (
    <ScreenExitContext.Provider value={contextValue}>
      <Animated.View
        pointerEvents={isExiting ? 'none' : 'auto'}
        style={[
          styles.transitionFill,
          style,
          {
            opacity,
            transform: [
              ...(needsX ? [{translateX}] : []),
              {translateY},
              ...(needsScale ? [{scale}] : []),
            ],
          },
        ]}
        testID={testID}>
        {children}
      </Animated.View>
    </ScreenExitContext.Provider>
  );
}

const styles = StyleSheet.create({
  introBlackRoot: {
    flex: 1,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  introLockup: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  introDividerLine: {
    position: 'absolute',
    width: 1.5,
    height: 112,
    backgroundColor: '#FFFFFF',
    borderRadius: 1,
  },
  introWordmark: {
    fontFamily: FONT_FAMILIES.title,
    color: '#FFFFFF',
    letterSpacing: 0.6,
    lineHeight: 52,
    includeFontPadding: false,
  },
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  rootTransparent: {
    backgroundColor: 'transparent',
  },
  centerStack: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoHaloWrap: {
    width: 140,
    height: 140,
    alignItems: 'center',
    justifyContent: 'center',
  },
  haloRing: {
    position: 'absolute',
    borderWidth: 1,
  },
  logoFrame: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoFrameRounded: {
    borderWidth: 2,
    backgroundColor: COLORS.black,
  },
  logoFrameFlat: {
    borderWidth: 0,
    backgroundColor: 'transparent',
  },
  logoImage: {
    width: '100%',
    height: '100%',
  },
  brandWordmarkWrap: {
    marginTop: 20,
  },
  tagline: {
    marginTop: 12,
    fontFamily: FONT_FAMILIES.body,
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
    maxWidth: 280,
  },
  transitionFill: {
    flex: 1,
  },
});

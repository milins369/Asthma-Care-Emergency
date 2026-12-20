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
  const crossbarProgress = useRef(new Animated.Value(0)).current;
  const inhalerProgress = useRef(new Animated.Value(0)).current;
  const dockProgress = useRef(new Animated.Value(0)).current;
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

    const fluidEase = Easing.bezier(0.22, 1, 0.36, 1);
    const dockEase = Easing.bezier(0.22, 1, 0.36, 1);
    const pressDownEase = Easing.bezier(0.32, 0, 0.2, 1);

    // Slower, ultra-smooth choreography matching WhatsApp_Video_2026-12-20_at_01.11.14.mp4:
    // 1. Sky-blue "A" right leg rises smoothly (0–720ms)
    // 2. Blue crossbar slides leftward (580–1020ms)
    // 3. Grey L-inhaler + blue cap glide in upright beside "A" (1040–1520ms)
    // 4. Inhaler pauses briefly, tilts clockwise & docks onto "A" apex (1680–2180ms)
    // 5. Canister cap presses down & soft white puff blooms left (2240–2720ms)
    // 6. White cloud blooms behind the assembled logo (2520–3160ms)
    seqAnim = Animated.parallel([
      Animated.timing(legProgress, {
        toValue: 1,
        duration: 720,
        easing: fluidEase,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(580),
        Animated.timing(crossbarProgress, {
          toValue: 1,
          duration: 440,
          easing: fluidEase,
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.delay(1040),
        Animated.timing(inhalerProgress, {
          toValue: 1,
          duration: 480,
          easing: fluidEase,
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.delay(1680),
        Animated.timing(dockProgress, {
          toValue: 1,
          duration: 500,
          easing: dockEase,
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.delay(2240),
        Animated.timing(pumpProgress, {
          toValue: 1,
          duration: 200,
          easing: pressDownEase,
          useNativeDriver: true,
        }),
        Animated.timing(pumpProgress, {
          toValue: 0,
          duration: 280,
          easing: fluidEase,
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.delay(2320),
        Animated.timing(puffProgress, {
          toValue: 1,
          duration: 440,
          easing: fluidEase,
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.delay(2520),
        Animated.timing(cloudProgress, {
          toValue: 1,
          duration: 640,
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
    }, Math.max(2300, holdDuration));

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
        crossbarProgress.setValue(1);
        inhalerProgress.setValue(1);
        dockProgress.setValue(1);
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
    crossbarProgress,
    inhalerProgress,
    dockProgress,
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
          crossbarProgress={crossbarProgress}
          inhalerProgress={inhalerProgress}
          dockProgress={dockProgress}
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
    // Ultra-fast, zero-tremble, butter-smooth screen settle:
    // No horizontal jumps or large scale pops that feel like shaking.
    return {
      hasOrigin: false,
      dx: 0,
      dy: skip ? 0 : Math.min(6, Math.max(0, translateYStart)),
      startScale: skip ? 1 : 0.985,
    };
  }, [skip, translateYStart]);

  const opacity = useRef(
    new Animated.Value(skip ? 1 : Math.max(0.92, initialOpacity)),
  ).current;
  const translateX = useRef(new Animated.Value(0)).current;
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

    // Start immediately without an async snap-back jump (prevents trembling/flicker!)
    const animDuration = Math.min(150, Math.max(95, duration));
    activeAnimRef.current = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: animDuration,
        easing: SPLASH_CURVE,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: animDuration,
        easing: SPLASH_CURVE,
        useNativeDriver: true,
      }),
      Animated.timing(scale, {
        toValue: 1,
        duration: animDuration,
        easing: SPLASH_CURVE,
        useNativeDriver: true,
      }),
    ]);
    activeAnimRef.current.start();

    return () => {
      activeAnimRef.current?.stop();
      if (exitTimerRef.current) {
        clearTimeout(exitTimerRef.current);
      }
    };
  }, [skip, duration, opacity, translateX, translateY, scale]);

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

      const closeDuration = 120;
      const targetScale = 0.985;
      const targetDx = 0;
      const targetDy = 5;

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

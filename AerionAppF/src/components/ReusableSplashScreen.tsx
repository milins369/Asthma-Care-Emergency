import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  Animated,
  Dimensions,
  Easing,
  Image,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  type ImageSourcePropType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, {Defs, RadialGradient, Rect, Stop} from 'react-native-svg';
import {COLORS} from '../theme/colors';
import {FONT_FAMILIES, TYPOGRAPHY} from '../theme/typography';
import {BrandWordmark, ThickEmberText} from './BrandWordmark';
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

const INTRO_WORDMARK_WHITE = require('../../assets/aerion_wordmark_white.png');
const INTRO_WORDMARK_ASPECT = 859 / 218;
const SPLASH_CURVE = Easing.bezier(0.22, 1, 0.36, 1);
const EXIT_CURVE = Easing.in(Easing.ease);

const ENTRY_DURATION_MS = 660;
const ENTRY_SCALE_START = 0.93;
const DEFAULT_HOLD_UNTIL_MS = 2500;
const EXIT_DURATION_MS = 220;
const EXIT_TRANSLATE_Y = -8;
const SCREEN_IN_DURATION_MS = 380;
const SCREEN_IN_TRANSLATE_Y = 10;
const REDUCED_HOLD_MS = 220;

interface RgbTuple {
  r: number;
  g: number;
  b: number;
}

function parseColorRgb(color: string): RgbTuple | null {
  const trimmed = color.trim();
  const hexMatch = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.exec(
    trimmed,
  );
  if (hexMatch) {
    const hex = hexMatch[1];
    if (hex.length === 3) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
      };
    }
    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16),
    };
  }

  const rgbMatch =
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*[\d.]+\s*)?\)$/i.exec(
      trimmed,
    );
  if (rgbMatch) {
    return {
      r: Math.min(255, Number(rgbMatch[1])),
      g: Math.min(255, Number(rgbMatch[2])),
      b: Math.min(255, Number(rgbMatch[3])),
    };
  }
  return null;
}

function isDarkColor(color: string): boolean {
  const rgb = parseColorRgb(color);
  if (!rgb) {
    return false;
  }
  const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return luminance < 0.5;
}

function colorWithAlpha(color: string, alpha: number): string {
  const clamped = Math.max(0, Math.min(1, alpha));
  const rgb = parseColorRgb(color);
  if (!rgb) {
    return color;
  }
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${clamped})`;
}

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
  logo,
  title,
  holdDuration = 2380,
  logoSize = 84,
  exitOpacityTo = 0,
  onFinish,
  testID = 'reusable-splash-screen',
}: ReusableSplashScreenProps) {
  const containerOpacity = useRef(new Animated.Value(1)).current;
  const lineOpacity = useRef(new Animated.Value(0)).current;
  const lineScaleY = useRef(new Animated.Value(0.1)).current;

  const leftX = useRef(new Animated.Value(-135)).current;
  const leftScale = useRef(new Animated.Value(1.52)).current;
  const leftOpacity = useRef(new Animated.Value(0)).current;
  const leftGhost1X = useRef(new Animated.Value(-195)).current;
  const leftGhost2X = useRef(new Animated.Value(-245)).current;
  const ghostOpacity = useRef(new Animated.Value(0)).current;

  const rightX = useRef(new Animated.Value(135)).current;
  const rightScale = useRef(new Animated.Value(1.42)).current;
  const rightOpacity = useRef(new Animated.Value(0)).current;
  const rightGhost1X = useRef(new Animated.Value(195)).current;
  const rightGhost2X = useRef(new Animated.Value(245)).current;

  const lockupScale = useRef(new Animated.Value(1.04)).current;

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

    const run = async () => {
      let reduced = false;
      try {
        reduced = Boolean(await AccessibilityInfo.isReduceMotionEnabled());
      } catch {
        reduced = false;
      }
      if (!mounted) {
        return;
      }
      if (reduced) {
        leftX.setValue(0);
        leftScale.setValue(1);
        leftOpacity.setValue(1);
        rightX.setValue(0);
        rightScale.setValue(1);
        rightOpacity.setValue(1);
        lockupScale.setValue(1);
        holdTimer = setTimeout(completeSplash, REDUCED_HOLD_MS);
        return;
      }

      const introEase = Easing.bezier(0.18, 0.92, 0.24, 1);

      seqAnim = Animated.parallel([
        // Center vertical white glint line appears briefly then dissolves cleanly
        Animated.sequence([
          Animated.parallel([
            Animated.timing(lineOpacity, {
              toValue: 0.88,
              duration: 190,
              easing: Easing.out(Easing.ease),
              useNativeDriver: true,
            }),
            Animated.timing(lineScaleY, {
              toValue: 1,
              duration: 380,
              easing: introEase,
              useNativeDriver: true,
            }),
          ]),
          Animated.delay(360),
          Animated.timing(lineOpacity, {
            toValue: 0,
            duration: 280,
            easing: Easing.in(Easing.ease),
            useNativeDriver: true,
          }),
        ]),
        // Monochrome white ghost trail pulse (zero color burst!)
        Animated.sequence([
          Animated.timing(ghostOpacity, {
            toValue: 1,
            duration: 220,
            useNativeDriver: true,
          }),
          Animated.delay(260),
          Animated.timing(ghostOpacity, {
            toValue: 0,
            duration: 460,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]),
        // Left logo glides in to center lockup
        Animated.timing(leftOpacity, {
          toValue: 1,
          duration: 340,
          useNativeDriver: true,
        }),
        Animated.timing(leftX, {
          toValue: 0,
          duration: 980,
          easing: introEase,
          useNativeDriver: true,
        }),
        Animated.timing(leftScale, {
          toValue: 1,
          duration: 1020,
          easing: introEase,
          useNativeDriver: true,
        }),
        Animated.timing(leftGhost1X, {
          toValue: 0,
          duration: 1020,
          easing: introEase,
          useNativeDriver: true,
        }),
        Animated.timing(leftGhost2X, {
          toValue: 0,
          duration: 1090,
          easing: introEase,
          useNativeDriver: true,
        }),
        // Right wordmark glides in to center lockup
        Animated.timing(rightOpacity, {
          toValue: 1,
          duration: 360,
          useNativeDriver: true,
        }),
        Animated.timing(rightX, {
          toValue: 0,
          duration: 980,
          easing: introEase,
          useNativeDriver: true,
        }),
        Animated.timing(rightScale, {
          toValue: 1,
          duration: 1020,
          easing: introEase,
          useNativeDriver: true,
        }),
        Animated.timing(rightGhost1X, {
          toValue: 0,
          duration: 1020,
          easing: introEase,
          useNativeDriver: true,
        }),
        Animated.timing(rightGhost2X, {
          toValue: 0,
          duration: 1090,
          easing: introEase,
          useNativeDriver: true,
        }),
        Animated.timing(lockupScale, {
          toValue: 1,
          duration: 1180,
          easing: introEase,
          useNativeDriver: true,
        }),
      ]);
      seqAnim.start();

      holdTimer = setTimeout(() => {
        if (!mounted) {
          return;
        }
        exitAnim = Animated.timing(containerOpacity, {
          toValue: exitOpacityTo,
          duration: 280,
          easing: EXIT_CURVE,
          useNativeDriver: true,
        });
        exitAnim.start(({finished}) => {
          if (finished) {
            completeSplash();
          }
        });
        safetyTimer = setTimeout(completeSplash, 340);
      }, Math.max(1500, holdDuration));
    };

    run();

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
    containerOpacity,
    lineOpacity,
    lineScaleY,
    leftX,
    leftScale,
    leftOpacity,
    leftGhost1X,
    leftGhost2X,
    rightX,
    rightScale,
    rightOpacity,
    rightGhost1X,
    rightGhost2X,
    ghostOpacity,
    lockupScale,
  ]);

  const wordmarkText = title.trim().toLowerCase() === 'aerion' ? 'Aerion' : title;
  const wordH = 38;
  const wordW = Math.round(wordH * INTRO_WORDMARK_ASPECT);

  return (
    <Animated.View
      style={[
        styles.introBlackRoot,
        {opacity: containerOpacity},
      ]}
      testID={testID}>
      <StatusBar translucent barStyle="light-content" backgroundColor="#000000" />

      <Animated.View
        style={[
          styles.introLockup,
          {transform: [{scale: lockupScale}]},
        ]}>
        {/* Center thin vertical white glint divider */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.introDividerLine,
            {
              opacity: lineOpacity,
              transform: [{scaleY: lineScaleY}],
            },
          ]}
        />

        {/* Left white silhouette logo + pure white depth trails (no color burst) */}
        <View style={{width: logoSize, height: logoSize, position: 'relative'}}>
          <Animated.Image
            source={logo}
            fadeDuration={0}
            resizeMode="contain"
            style={{
              position: 'absolute',
              width: logoSize,
              height: logoSize,
              opacity: Animated.multiply(ghostOpacity, 0.14),
              transform: [{translateX: leftGhost2X}, {scale: leftScale}],
            }}
          />
          <Animated.Image
            source={logo}
            fadeDuration={0}
            resizeMode="contain"
            style={{
              position: 'absolute',
              width: logoSize,
              height: logoSize,
              opacity: Animated.multiply(ghostOpacity, 0.28),
              transform: [{translateX: leftGhost1X}, {scale: leftScale}],
            }}
          />
          <Animated.Image
            source={logo}
            fadeDuration={0}
            resizeMode="contain"
            accessibilityLabel={`${wordmarkText} logo`}
            style={{
              width: logoSize,
              height: logoSize,
              opacity: leftOpacity,
              transform: [{translateX: leftX}, {scale: leftScale}],
            }}
          />
        </View>

        {/* Right exact logo-extracted white "Aerion" + pure white depth trails */}
        <View style={{width: wordW, height: wordH, position: 'relative', justifyContent: 'center'}}>
          <Animated.Image
            source={INTRO_WORDMARK_WHITE}
            fadeDuration={0}
            resizeMode="contain"
            style={{
              position: 'absolute',
              width: wordW,
              height: wordH,
              opacity: Animated.multiply(ghostOpacity, 0.12),
              transform: [{translateX: rightGhost2X}, {scale: rightScale}],
            }}
          />
          <Animated.Image
            source={INTRO_WORDMARK_WHITE}
            fadeDuration={0}
            resizeMode="contain"
            style={{
              position: 'absolute',
              width: wordW,
              height: wordH,
              opacity: Animated.multiply(ghostOpacity, 0.24),
              transform: [{translateX: rightGhost1X}, {scale: rightScale}],
            }}
          />
          <Animated.Image
            source={INTRO_WORDMARK_WHITE}
            fadeDuration={0}
            resizeMode="contain"
            testID="splash-brand-title"
            accessibilityRole="header"
            accessibilityLabel={wordmarkText}
            style={{
              width: wordW,
              height: wordH,
              opacity: rightOpacity,
              transform: [{translateX: rightX}, {scale: rightScale}],
            }}
          />
        </View>
      </Animated.View>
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

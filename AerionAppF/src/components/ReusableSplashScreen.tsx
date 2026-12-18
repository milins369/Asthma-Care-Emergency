import React, {useEffect, useId, useMemo, useRef} from 'react';
import {
  AccessibilityInfo,
  Animated,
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
import {FONT_FAMILIES} from '../theme/typography';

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
  onFinish: () => void;
  testID?: string;
}

export interface ScreenTransitionEntryProps {
  children: React.ReactNode;
  skip?: boolean;
  duration?: number;
  translateYStart?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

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
  tagline,
  colors,
  holdDuration = DEFAULT_HOLD_UNTIL_MS,
  logoRounded = true,
  logoTintColor,
  onFinish,
  testID = 'reusable-splash-screen',
}: ReusableSplashScreenProps) {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const glowGradId = `splash-radial-glow-${safeId}`;

  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(ENTRY_SCALE_START)).current;
  const translateY = useRef(new Animated.Value(0)).current;

  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const darkTheme = useMemo(
    () => isDarkColor(colors.background),
    [colors.background],
  );

  const rings = useMemo(
    () => [
      {
        size: 344,
        borderColor: colorWithAlpha(colors.primary, darkTheme ? 0.14 : 0.11),
        fillColor: colorWithAlpha(colors.primary, darkTheme ? 0.04 : 0.025),
      },
      {
        size: 272,
        borderColor: colorWithAlpha(colors.primary, darkTheme ? 0.2 : 0.16),
        fillColor: colorWithAlpha(colors.primary, darkTheme ? 0.06 : 0.035),
      },
      {
        size: 204,
        borderColor: colorWithAlpha(colors.primary, darkTheme ? 0.28 : 0.22),
        fillColor: colorWithAlpha(colors.primary, darkTheme ? 0.08 : 0.05),
      },
    ],
    [colors.primary, darkTheme],
  );

  useEffect(() => {
    let mounted = true;
    let holdTimer: ReturnType<typeof setTimeout> | null = null;
    let safetyTimer: ReturnType<typeof setTimeout> | null = null;
    let entryAnim: Animated.CompositeAnimation | null = null;
    let exitAnim: Animated.CompositeAnimation | null = null;
    let finishedCalled = false;

    const completeSplash = () => {
      if (!mounted || finishedCalled) {
        return;
      }
      finishedCalled = true;
      onFinishRef.current();
    };

    const runSequence = async () => {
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
        opacity.setValue(1);
        scale.setValue(1);
        translateY.setValue(0);
        holdTimer = setTimeout(
          completeSplash,
          Math.min(Math.max(0, holdDuration), REDUCED_HOLD_MS),
        );
        return;
      }

      opacity.setValue(0);
      scale.setValue(ENTRY_SCALE_START);
      translateY.setValue(0);

      entryAnim = Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: ENTRY_DURATION_MS,
          easing: SPLASH_CURVE,
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 1,
          duration: ENTRY_DURATION_MS,
          easing: SPLASH_CURVE,
          useNativeDriver: true,
        }),
      ]);
      entryAnim.start();

      const exitStartDelay = Math.max(ENTRY_DURATION_MS, holdDuration);
      holdTimer = setTimeout(() => {
        if (!mounted) {
          return;
        }
        exitAnim = Animated.parallel([
          Animated.timing(opacity, {
            toValue: 0,
            duration: EXIT_DURATION_MS,
            easing: EXIT_CURVE,
            useNativeDriver: true,
          }),
          Animated.timing(translateY, {
            toValue: EXIT_TRANSLATE_Y,
            duration: EXIT_DURATION_MS,
            easing: EXIT_CURVE,
            useNativeDriver: true,
          }),
        ]);
        exitAnim.start(({finished}) => {
          if (finished) {
            completeSplash();
          }
        });

        // Safety fallback if native driver callback is delayed under heavy load
        safetyTimer = setTimeout(completeSplash, EXIT_DURATION_MS + 32);
      }, exitStartDelay);
    };

    runSequence();

    return () => {
      mounted = false;
      if (holdTimer) {
        clearTimeout(holdTimer);
      }
      if (safetyTimer) {
        clearTimeout(safetyTimer);
      }
      entryAnim?.stop();
      exitAnim?.stop();
    };
  }, [holdDuration, opacity, scale, translateY]);

  const trimmedTagline = tagline?.trim();

  return (
    <SafeAreaView
      style={[styles.root, {backgroundColor: colors.background}]}
      testID={testID}>
      <StatusBar
        barStyle={darkTheme ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background}
      />

      {/* Subtle radial glow blending primary tint smoothly into background */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%">
          <Defs>
            <RadialGradient id={glowGradId} cx="50%" cy="46%" r="55%">
              <Stop
                offset="0%"
                stopColor={colors.primary}
                stopOpacity={darkTheme ? '0.24' : '0.20'}
              />
              <Stop
                offset="45%"
                stopColor={colors.primary}
                stopOpacity={darkTheme ? '0.09' : '0.07'}
              />
              <Stop
                offset="100%"
                stopColor={colors.background}
                stopOpacity="0"
              />
            </RadialGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${glowGradId})`} />
        </Svg>
      </View>

      {/* Animated Center Content Stack: Concentric Halo Rings + Logo + Title + Optional Tagline */}
      <Animated.View
        style={[
          styles.centerStack,
          {
            opacity,
            transform: [{scale}, {translateY}],
          },
        ]}>
        <View style={styles.logoHaloWrap}>
          {rings.map(ring => (
            <View
              key={ring.size}
              pointerEvents="none"
              style={[
                styles.haloRing,
                {
                  width: ring.size,
                  height: ring.size,
                  borderRadius: ring.size / 2,
                  borderColor: ring.borderColor,
                  backgroundColor: ring.fillColor,
                },
              ]}
            />
          ))}

          <Image
            source={logo}
            fadeDuration={0}
            resizeMode="contain"
            style={[
              styles.logoImage,
              logoRounded && styles.logoCircular,
              logoTintColor ? {tintColor: logoTintColor} : undefined,
            ]}
            accessibilityLabel={`${title} logo`}
          />
        </View>

        <Text
          style={[styles.title, {color: colors.text}]}
          numberOfLines={1}
          adjustsFontSizeToFit
          testID="splash-brand-title">
          {title}
        </Text>

        {trimmedTagline ? (
          <Text
            style={[styles.tagline, {color: colors.mutedText}]}
            testID="splash-brand-tagline">
            {trimmedTagline}
          </Text>
        ) : null}
      </Animated.View>
    </SafeAreaView>
  );
}

/**
 * Reusable screen-entry transition using React Native Animated (`useNativeDriver: true`).
 * Stage 4 (2720ms – 3100ms): opacity 0 -> 1, translateY 10 -> 0 over 380ms cubic-bezier(0.22, 1, 0.36, 1).
 */
export function ScreenTransitionEntry({
  children,
  skip = false,
  duration = SCREEN_IN_DURATION_MS,
  translateYStart = SCREEN_IN_TRANSLATE_Y,
  style,
  testID,
}: ScreenTransitionEntryProps) {
  const opacity = useRef(new Animated.Value(skip ? 1 : 0)).current;
  const translateY = useRef(
    new Animated.Value(skip ? 0 : translateYStart),
  ).current;

  useEffect(() => {
    if (skip) {
      opacity.setValue(1);
      translateY.setValue(0);
      return;
    }

    let mounted = true;
    let entryAnim: Animated.CompositeAnimation | null = null;

    const runEntry = async () => {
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
        opacity.setValue(1);
        translateY.setValue(0);
        return;
      }

      opacity.setValue(0);
      translateY.setValue(translateYStart);

      entryAnim = Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration,
          easing: SPLASH_CURVE,
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: 0,
          duration,
          easing: SPLASH_CURVE,
          useNativeDriver: true,
        }),
      ]);
      entryAnim.start();
    };

    runEntry();

    return () => {
      mounted = false;
      entryAnim?.stop();
    };
  }, [skip, duration, translateYStart, opacity, translateY]);

  return (
    <Animated.View
      style={[
        styles.transitionFill,
        style,
        {
          opacity,
          transform: [{translateY}],
        },
      ]}
      testID={testID}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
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
  logoImage: {
    width: 140,
    height: 140,
  },
  logoCircular: {
    borderRadius: 70,
  },
  title: {
    marginTop: 24,
    fontFamily: FONT_FAMILIES.title,
    fontWeight: '800',
    fontSize: 40,
    lineHeight: 46,
    letterSpacing: -1.5,
    includeFontPadding: false,
    textAlign: 'center',
  },
  tagline: {
    marginTop: 12,
    fontFamily: FONT_FAMILIES.body,
    fontWeight: '500',
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
    maxWidth: 280,
  },
  transitionFill: {
    flex: 1,
  },
});

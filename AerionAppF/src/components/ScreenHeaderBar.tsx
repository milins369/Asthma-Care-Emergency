import {ArrowLeft, Menu} from 'lucide-react-native';
import React, {useContext, useId, useRef} from 'react';
import {
  Animated,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {SafeAreaInsetsContext} from 'react-native-safe-area-context';
import Svg, {
  Defs,
  LinearGradient as SvgLinearGradient,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import {SHADOWS, SPACING, TYPOGRAPHY} from '../theme/theme';
import {AnimatedPressable} from './AnimatedPressable';
import {AppLogo} from './AppLogo';
import {BrandWordmark} from './BrandWordmark';
import {NativeBackdropBlur} from './NativeBackdropBlur';
import {useOpeningTransition} from './OpeningTransitionContext';
import {useScreenExit} from './ReusableSplashScreen';

const HEADER_CONTENT_HEIGHT = 66;
const HEADER_BOTTOM_RADIUS = 28;

export function useHeaderMetrics() {
  const insets = useContext(SafeAreaInsetsContext);
  const topInset =
    insets?.top && insets.top > 0
      ? insets.top
      : Platform.OS === 'android'
        ? (StatusBar.currentHeight ?? 24)
        : 0;
  const totalHeight = topInset + HEADER_CONTENT_HEIGHT;
  return {topInset, totalHeight, contentTopPadding: totalHeight + SPACING.md};
}

interface GlassHeaderShellProps {
  children: React.ReactNode;
}

/**
 * Full-bleed Apple-style top frosted glass shell:
 * - Sharp top corners (0px) sitting flush against top screen edge
 * - Curved bottom corners (28px)
 * - GPU saturated live backdrop blur + pure Soft Air Blue (#A8CFF0) luminous frost
 */
function GlassHeaderShell({children}: GlassHeaderShellProps) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(
    () => createStyles(colors, isDark),
    [colors, isDark],
  );
  const {topInset} = useHeaderMetrics();
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const blueWashId = `hdr-blue-wash-${safeId}`;
  const blueSheenId = `hdr-blue-sheen-${safeId}`;

  return (
    <View
      style={[
        styles.overlayRoot,
        {paddingTop: topInset, minHeight: topInset + HEADER_CONTENT_HEIGHT},
      ]}
      pointerEvents="box-none"
      testID="aerion-glass-header">
      <NativeBackdropBlur blurRadius={38} />

      {/* Single-color Air Blue luminous frost tint (lets underlying colors bleed smoothly like Apple frost) */}
      <View pointerEvents="none" style={styles.tintLayer}>
        <Svg width="100%" height="100%">
          <Defs>
            <SvgLinearGradient id={blueWashId} x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor={colors.primaryAccent} stopOpacity={isDark ? '0.09' : '0.22'} />
              <Stop offset="52%" stopColor={isDark ? colors.surface2 : '#FFFFFF'} stopOpacity={isDark ? '0.18' : '0.14'} />
              <Stop offset="100%" stopColor={colors.primaryAccent} stopOpacity={isDark ? '0.07' : '0.18'} />
            </SvgLinearGradient>
            <RadialGradient id={blueSheenId} cx="28%" cy="18%" r="72%">
              <Stop offset="0%" stopColor={colors.primaryAccent} stopOpacity={isDark ? '0.08' : '0.20'} />
              <Stop offset="65%" stopColor={colors.primaryAccent} stopOpacity={isDark ? '0.02' : '0.05'} />
              <Stop offset="100%" stopColor={colors.primaryAccent} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${blueWashId})`} />
          <Rect width="100%" height="100%" fill={`url(#${blueSheenId})`} />
        </Svg>
      </View>

      {/* Apple-style creamy frosted white mist so scrolled cards blur totally without sharp edges */}
      <View pointerEvents="none" style={styles.frostedVeil} />

      {children}
    </View>
  );
}

export interface StackHeaderProps {
  title: string;
  onBack?: () => void;
  rightElement?: React.ReactNode;
}

export function StackHeader({title, onBack, rightElement}: StackHeaderProps) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(
    () => createStyles(colors, isDark),
    [colors, isDark],
  );
  const {dismissWithCollapse} = useScreenExit();
  return (
    <GlassHeaderShell>
      <View style={styles.stackRow}>
        <View style={styles.leftSlot}>
          {onBack ? (
            <AnimatedPressable
              captureOrigin={false}
              onPress={() => dismissWithCollapse(onBack)}
              scaleTo={0.9}
              hoverScaleTo={1.06}
              style={styles.glassCircleButton}
              hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              testID="header-back-button">
              <ArrowLeft size={21} color={colors.textPrimary} strokeWidth={2} />
            </AnimatedPressable>
          ) : null}
        </View>

        <Text style={styles.stackTitle} numberOfLines={1}>
          {title}
        </Text>

        <View style={styles.rightSlot}>{rightElement}</View>
      </View>
    </GlassHeaderShell>
  );
}

export interface DashboardTopBarProps {
  onMenuPress: () => void;
  onBrandPress?: () => void;
}

export function DashboardTopBar({
  onMenuPress,
  onBrandPress,
}: DashboardTopBarProps) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(
    () => createStyles(colors, isDark),
    [colors, isDark],
  );
  const openingTransition = useOpeningTransition();
  const logoAnchorRef = useRef<View | null>(null);

  const measureHeaderLogo = () => {
    if (!openingTransition.hasProvider || !logoAnchorRef.current) {
      return;
    }
    openingTransition.measureOverlayRelative(
      cb => logoAnchorRef.current?.measureInWindow?.(cb),
      rect => openingTransition.registerHeaderLogoTarget(rect),
    );
  };

  const isMorphingHome =
    openingTransition.isOverlayActive && openingTransition.mode === 'home';
  const revealOpacity = isMorphingHome
    ? openingTransition.contentRevealAnim
    : 1;

  return (
    <GlassHeaderShell>
      <View style={styles.dashboardRow}>
        <AnimatedPressable
          captureOrigin={false}
          disabled={!onBrandPress}
          onPress={onBrandPress}
          hitSlop={{top: 8, bottom: 8, left: 6, right: 8}}
          style={styles.brandInlineRow}
          accessibilityRole={onBrandPress ? 'button' : undefined}
          accessibilityLabel="Go to Dashboard top"
          testID="dashboard-brand-button">
          <View
            ref={logoAnchorRef}
            collapsable={false}
            onLayout={measureHeaderLogo}>
            <AppLogo
              size={36}
              borderWidth={1.5}
              borderColor={colors.primaryAccent}
            />
          </View>
          <Animated.View style={{opacity: revealOpacity}}>
            <BrandWordmark
              inline
              size={26}
              lineHeight={31}
            />
          </Animated.View>
        </AnimatedPressable>

        <Animated.View style={{opacity: revealOpacity}}>
          <AnimatedPressable
            captureOrigin={false}
            onPress={onMenuPress}
            scaleTo={0.9}
            hoverScaleTo={1.06}
            style={styles.glassCircleButton}
            hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}
            accessibilityRole="button"
            accessibilityLabel="Open navigation drawer"
            testID="hamburger-menu-button">
            <Menu size={22} color={colors.textPrimary} strokeWidth={2} />
          </AnimatedPressable>
        </Animated.View>
      </View>
    </GlassHeaderShell>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  overlayRoot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 30,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    borderBottomLeftRadius: HEADER_BOTTOM_RADIUS,
    borderBottomRightRadius: HEADER_BOTTOM_RADIUS,
    overflow: 'hidden',
    ...(isDark ? {} : SHADOWS.subtle),
  },
  tintLayer: {
    ...StyleSheet.absoluteFillObject,
  },
  frostedVeil: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: isDark
      ? colors.headerGlass
      : 'rgba(255, 255, 255, 0.54)',
    borderBottomLeftRadius: HEADER_BOTTOM_RADIUS,
    borderBottomRightRadius: HEADER_BOTTOM_RADIUS,
    borderBottomWidth: 1,
    borderLeftWidth: 0.75,
    borderRightWidth: 0.75,
    borderColor: isDark
      ? 'rgba(255, 255, 255, 0.08)'
      : 'rgba(255, 255, 255, 0.85)',
  },
  stackRow: {
    height: HEADER_CONTENT_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.xl,
  },
  leftSlot: {
    minWidth: 68,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  rightSlot: {
    minWidth: 68,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  glassCircleButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: isDark
      ? colors.surface2
      : 'rgba(255, 255, 255, 0.68)',
    borderWidth: 1,
    borderColor: isDark
      ? colors.cardBorderSubtle
      : 'rgba(255, 255, 255, 0.90)',
  },
  stackTitle: {
    ...TYPOGRAPHY.screenHeader,
    color: colors.textPrimary,
    fontSize: 22,
    lineHeight: 26,
    includeFontPadding: false,
    textAlignVertical: 'center',
    textAlign: 'center',
    flex: 1,
  },
  dashboardRow: {
    height: HEADER_CONTENT_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.xl,
  },
  brandInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
  },
});

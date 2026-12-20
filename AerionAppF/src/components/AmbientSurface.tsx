import React from 'react';
import {StyleSheet, View, type StyleProp, type ViewStyle} from 'react-native';
import Svg, {Defs, RadialGradient, Rect, Stop} from 'react-native-svg';
import {useTheme} from '../theme/ThemeContext';
import {RADII} from '../theme/theme';
import {AmbientCanvasBackground} from './AmbientCanvasBackground';

export interface AmbientSurfaceProps {
  children: React.ReactNode;
  backgroundColor?: string;
  glowColor?: string;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Borderless tonal squircle surface with optional diffused ambient radial glow.
 * In Dark Mode adds a calm 1px subtle border for crisp elevation without heavy shadows.
 */
export function AmbientSurface({
  children,
  backgroundColor,
  glowColor,
  borderRadius = RADII.squircle,
  style,
  testID,
}: AmbientSurfaceProps) {
  const {colors, isDark} = useTheme();
  const resolvedBg = backgroundColor ?? colors.tonalNeutral;
  return (
    <View
      testID={testID}
      style={[
        styles.surface,
        {
          backgroundColor: resolvedBg,
          borderRadius,
          borderWidth: isDark ? 1 : 0,
          borderColor: isDark ? colors.cardBorderSubtle : 'transparent',
        },
        style,
      ]}>
      {glowColor ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Svg width="100%" height="100%">
            <Defs>
              <RadialGradient id="ambientGlow" cx="72%" cy="22%" r="78%">
                <Stop offset="0%" stopColor={glowColor} stopOpacity={isDark ? '0.68' : '0.95'} />
                <Stop offset="65%" stopColor={glowColor} stopOpacity={isDark ? '0.18' : '0.25'} />
                <Stop offset="100%" stopColor={glowColor} stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#ambientGlow)" />
          </Svg>
        </View>
      ) : null}
      {children}
    </View>
  );
}

export interface DrawerScaleContainerProps {
  isDrawerOpen: boolean;
  children: React.ReactNode;
}

export function DrawerScaleContainer({
  children,
}: DrawerScaleContainerProps) {
  const {colors} = useTheme();
  return (
    <View style={[styles.drawerStage, {backgroundColor: colors.canvas}]}>
      <AmbientCanvasBackground />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  surface: {
    overflow: 'hidden',
  },
  drawerStage: {
    flex: 1,
  },
});

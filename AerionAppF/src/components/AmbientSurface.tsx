import React from 'react';
import {StyleSheet, View, type StyleProp, type ViewStyle} from 'react-native';
import Svg, {Defs, RadialGradient, Rect, Stop} from 'react-native-svg';
import {COLORS, RADII} from '../theme/theme';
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
 */
export function AmbientSurface({
  children,
  backgroundColor = COLORS.tonalNeutral,
  glowColor,
  borderRadius = RADII.squircle,
  style,
  testID,
}: AmbientSurfaceProps) {
  return (
    <View
      testID={testID}
      style={[
        styles.surface,
        {
          backgroundColor,
          borderRadius,
        },
        style,
      ]}>
      {glowColor ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Svg width="100%" height="100%">
            <Defs>
              <RadialGradient id="ambientGlow" cx="72%" cy="22%" r="78%">
                <Stop offset="0%" stopColor={glowColor} stopOpacity="0.95" />
                <Stop offset="65%" stopColor={glowColor} stopOpacity="0.25" />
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

/**
 * Wrapper container preserving full-scale 100% layout without zoom-out behind the side drawer.
 */
export function DrawerScaleContainer({
  children,
}: DrawerScaleContainerProps) {
  return (
    <View style={styles.drawerStage}>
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
    backgroundColor: COLORS.white,
  },
});

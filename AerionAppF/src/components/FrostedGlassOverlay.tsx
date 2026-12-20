import React, {useId} from 'react';
import {Pressable, StyleSheet, View, type StyleProp, type ViewStyle} from 'react-native';
import Svg, {Defs, LinearGradient, RadialGradient, Rect, Stop} from 'react-native-svg';
import {useTheme} from '../theme/ThemeContext';
import {NativeBackdropBlur} from './NativeBackdropBlur';

export interface FrostedGlassLayerProps {
  blurRadius?: number;
  excludeAncestors?: number;
  tintColor?: string;
  veilOpacity?: number;
  showBlueSheen?: boolean;
}

export function FrostedGlassLayer({
  blurRadius = 38,
  excludeAncestors = 2,
  tintColor,
  veilOpacity = 0.56,
  showBlueSheen = true,
}: FrostedGlassLayerProps) {
  const {colors, isDark} = useTheme();
  const resolvedTint = tintColor ?? colors.primaryAccent;
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const sheenId = `glass-sheen-${safeId}`;

  return (
    <View pointerEvents="none" style={styles.fill}>
      <NativeBackdropBlur
        blurRadius={blurRadius}
        excludeAncestors={excludeAncestors}
      />
      {showBlueSheen ? (
        <View style={styles.fill}>
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id={sheenId} x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor={resolvedTint} stopOpacity={isDark ? '0.10' : '0.22'} />
                <Stop offset="50%" stopColor={isDark ? '#262A31' : '#FFFFFF'} stopOpacity={isDark ? '0.14' : '0.12'} />
                <Stop offset="100%" stopColor={resolvedTint} stopOpacity={isDark ? '0.08' : '0.16'} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill={`url(#${sheenId})`} />
          </Svg>
        </View>
      ) : null}
      <View
        style={[
          styles.fill,
          {
            backgroundColor: isDark
              ? `rgba(24, 28, 34, ${Math.max(0.76, veilOpacity)})`
              : `rgba(255, 255, 255, ${veilOpacity})`,
          },
        ]}
      />
    </View>
  );
}

export interface FrostedModalBackdropProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  tintTone?: 'neutral' | 'emergency';
  onBackdropPress?: () => void;
}

export function FrostedModalBackdrop({
  children,
  style,
  tintTone = 'neutral',
  onBackdropPress,
}: FrostedModalBackdropProps) {
  const {colors, isDark} = useTheme();
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const glowId = `modal-glow-${safeId}`;

  return (
    <View style={[styles.modalRoot, style]}>
      <View pointerEvents="none" style={styles.fill}>
        <NativeBackdropBlur blurRadius={40} />
        <Svg width="100%" height="100%" style={styles.fill}>
          <Defs>
            <RadialGradient id={glowId} cx="50%" cy="42%" r="65%">
              <Stop
                offset="0%"
                stopColor={
                  tintTone === 'emergency'
                    ? colors.emergencyRed
                    : colors.primaryAccent
                }
                stopOpacity={tintTone === 'emergency' ? '0.14' : isDark ? '0.10' : '0.18'}
              />
              <Stop offset="100%" stopColor="#000000" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${glowId})`} />
        </Svg>
        <View
          style={[
            styles.fill,
            {
              backgroundColor: isDark
                ? tintTone === 'emergency'
                  ? 'rgba(32, 8, 8, 0.72)'
                  : colors.overlayBackdrop
                : tintTone === 'emergency'
                  ? 'rgba(32, 8, 8, 0.28)'
                  : 'rgba(12, 18, 28, 0.24)',
            },
          ]}
        />
      </View>

      {onBackdropPress ? (
        <Pressable
          style={styles.fill}
          onPress={onBackdropPress}
          accessibilityLabel="Dismiss dialog"
        />
      ) : null}

      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    ...StyleSheet.absoluteFillObject,
  },
  modalRoot: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
});

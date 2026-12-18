import React, {useId} from 'react';
import {Pressable, StyleSheet, View, type StyleProp, type ViewStyle} from 'react-native';
import Svg, {Defs, LinearGradient, RadialGradient, Rect, Stop} from 'react-native-svg';
import {COLORS} from '../theme/theme';
import {NativeBackdropBlur} from './NativeBackdropBlur';

export interface FrostedGlassLayerProps {
  blurRadius?: number;
  excludeAncestors?: number;
  tintColor?: string;
  veilOpacity?: number;
  showBlueSheen?: boolean;
}

/**
 * Reusable live-blurred frosted glass background layer for any surface overlapping content
 * (floating bottom docks, side drawer panels, swipe tracks).
 */
export function FrostedGlassLayer({
  blurRadius = 38,
  excludeAncestors = 2,
  tintColor = COLORS.primaryAccent,
  veilOpacity = 0.56,
  showBlueSheen = true,
}: FrostedGlassLayerProps) {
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
                <Stop offset="0%" stopColor={tintColor} stopOpacity="0.22" />
                <Stop offset="50%" stopColor={COLORS.white} stopOpacity="0.12" />
                <Stop offset="100%" stopColor={tintColor} stopOpacity="0.16" />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill={`url(#${sheenId})`} />
          </Svg>
        </View>
      ) : null}
      <View
        style={[
          styles.fill,
          {backgroundColor: `rgba(255, 255, 255, ${veilOpacity})`},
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

/**
 * Apple-style live-blurred modal backdrop + gentle tint behind every popup dialog.
 */
export function FrostedModalBackdrop({
  children,
  style,
  tintTone = 'neutral',
  onBackdropPress,
}: FrostedModalBackdropProps) {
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
                    ? COLORS.emergencyRed
                    : COLORS.primaryAccent
                }
                stopOpacity={tintTone === 'emergency' ? '0.16' : '0.18'}
              />
              <Stop offset="100%" stopColor={COLORS.black} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${glowId})`} />
        </Svg>
        <View
          style={[
            styles.fill,
            tintTone === 'emergency' ? styles.emergencyScrim : styles.neutralScrim,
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
  neutralScrim: {
    backgroundColor: 'rgba(12, 18, 28, 0.24)',
  },
  emergencyScrim: {
    backgroundColor: 'rgba(32, 8, 8, 0.28)',
  },
});

import React, {useId} from 'react';
import {Animated, StyleSheet, View, type StyleProp, type ViewStyle} from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';

export interface AerionAnimatedLogoMarkProps {
  /** Overall square size in px (default 196 for bold center presentation). */
  size?: number;
  /** Animated progress `0..1` for the tilted sky-blue "A" right leg growing up (Step 1). */
  legProgress?: Animated.Value;
  /** Animated progress `0..1` for the blue "A" crossbar sliding left out of the leg (Step 2). */
  crossbarProgress?: Animated.Value;
  /** Animated progress `0..1` for the grey L-inhaler + blue cap sliding in upright (Step 3). */
  inhalerProgress?: Animated.Value;
  /** Animated progress `0..1` for the inhaler tilting clockwise to dock onto the "A" apex (Step 4). */
  dockProgress?: Animated.Value;
  /** Animated progress `0..1` for the inhaler canister pump depression & rebound (Step 5a). */
  pumpProgress?: Animated.Value;
  /** Animated progress `0..1` for the leftward aerosol mist puff from mouthpiece (Step 5b). */
  puffProgress?: Animated.Value;
  /** Animated progress `0..1` for the white 4-lobe cloud blooming behind (Step 6). */
  cloudProgress?: Animated.Value;
  /** Render completely assembled at rest (no animation values needed). */
  staticComplete?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const SKY_BLUE = '#8FC6F4';
const INHALER_GREY = '#E2E5EA';
const INK = '#000000';
const WHITE = '#FFFFFF';

/**
 * Exact animated vector choreography matching `WhatsApp_Video_2026-12-20_at_01.11.14.mp4`:
 * 1. Sky-blue "A" right leg grows upward from its bottom-right foot on pure black.
 * 2. Sky-blue crossbar slides leftward out of the diagonal leg.
 * 3. Grey L-inhaler + blue cap enter vertically upright beside the "A" with clear spacing.
 * 4. Inhaler tilts clockwise smoothly so its blue cap docks tightly onto the "A" apex.
 * 5. Subtle canister press + soft radial white puff glow radiates from the mouthpiece left edge.
 * 6. White 4-lobe cloud blooms smoothly behind the inhaler and "A".
 */
export function AerionAnimatedLogoMark({
  size = 196,
  legProgress,
  crossbarProgress,
  inhalerProgress,
  dockProgress,
  pumpProgress,
  puffProgress,
  cloudProgress,
  staticComplete = false,
  style,
  testID,
}: AerionAnimatedLogoMarkProps) {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const puffGradId = `aerion-puff-${safeId}`;

  if (staticComplete) {
    return (
      <View
        style={[styles.container, {width: size, height: size}, style]}
        testID={testID}>
        <Svg width={size} height={size} viewBox="0 0 200 200">
          <CloudShape />
          <BlueALegShape />
          <BlueABridgeAndCap />
          <InhalerBodyShape />
        </Svg>
      </View>
    );
  }

  // Step 1: Blue "A" right leg rises upward from bottom-right foot
  const legOpacity = legProgress
    ? legProgress.interpolate({
        inputRange: [0, 0.08, 1],
        outputRange: [0, 1, 1],
        extrapolate: 'clamp',
      })
    : 1;
  const legScaleY = legProgress
    ? legProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [0.06, 1],
        extrapolate: 'clamp',
      })
    : 1;
  const legTranslateY = legProgress
    ? legProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [size * 0.21, 0],
        extrapolate: 'clamp',
      })
    : 0;
  const legTranslateX = legProgress
    ? legProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [size * 0.085, 0],
        extrapolate: 'clamp',
      })
    : 0;

  // Step 2: Crossbar extends leftward out of the blue diagonal leg
  const barOpacity = crossbarProgress
    ? crossbarProgress.interpolate({
        inputRange: [0, 0.15, 1],
        outputRange: [0, 1, 1],
        extrapolate: 'clamp',
      })
    : 1;
  const barScaleX = crossbarProgress
    ? crossbarProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [0.05, 1],
        extrapolate: 'clamp',
      })
    : 1;
  const barTranslateX = crossbarProgress
    ? crossbarProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [size * 0.095, 0],
        extrapolate: 'clamp',
      })
    : 0;

  // Step 3: Grey L-inhaler + blue cap appear vertically upright to the left of the "A"
  const inhalerOpacity = inhalerProgress
    ? inhalerProgress.interpolate({
        inputRange: [0, 0.25, 1],
        outputRange: [0, 1, 1],
        extrapolate: 'clamp',
      })
    : 1;
  const inhalerEnterX = inhalerProgress
    ? inhalerProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [-size * 0.06, 0],
        extrapolate: 'clamp',
      })
    : 0;
  const inhalerScale = inhalerProgress
    ? inhalerProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [0.9, 1],
        extrapolate: 'clamp',
      })
    : 1;

  // Step 4: Upright inhaler tilts clockwise (-13deg -> 0deg) & glides right to dock with "A" apex
  const dockRotate = dockProgress
    ? dockProgress.interpolate({
        inputRange: [0, 1],
        outputRange: ['-13deg', '0deg'],
        extrapolate: 'clamp',
      })
    : '0deg';
  const dockTranslateX = dockProgress
    ? dockProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [-size * 0.085, 0],
        extrapolate: 'clamp',
      })
    : 0;
  const dockTranslateY = dockProgress
    ? dockProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [-size * 0.012, 0],
        extrapolate: 'clamp',
      })
    : 0;

  // Step 5a: Canister cap pumps down cleanly, then rebounds
  const capPressY = pumpProgress
    ? pumpProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [0, size * 0.045],
        extrapolate: 'clamp',
      })
    : 0;
  const capPressX = pumpProgress
    ? pumpProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [0, -size * 0.01],
        extrapolate: 'clamp',
      })
    : 0;

  // Step 5b: Soft white glow puff blooms at bottom-left mouthpiece corner
  const puffOpacity = puffProgress
    ? puffProgress.interpolate({
        inputRange: [0, 0.25, 0.65, 1],
        outputRange: [0, 0.95, 0.72, 0],
        extrapolate: 'clamp',
      })
    : 0;
  const puffScale = puffProgress
    ? puffProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [0.35, 1.48],
        extrapolate: 'clamp',
      })
    : 0.35;
  const puffTranslateX = puffProgress
    ? puffProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [0, -size * 0.08],
        extrapolate: 'clamp',
      })
    : 0;

  // Step 6: White cloud blooms smoothly behind inhaler and "A"
  const cloudOpacity = cloudProgress
    ? cloudProgress.interpolate({
        inputRange: [0, 0.22, 1],
        outputRange: [0, 0.94, 1],
        extrapolate: 'clamp',
      })
    : 1;
  const cloudScale = cloudProgress
    ? cloudProgress.interpolate({
        inputRange: [0, 0.78, 1],
        outputRange: [0.46, 1.02, 1],
        extrapolate: 'clamp',
      })
    : 1;
  const cloudTranslateY = cloudProgress
    ? cloudProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [size * 0.02, 0],
        extrapolate: 'clamp',
      })
    : 0;

  return (
    <View
      style={[styles.container, {width: size, height: size}, style]}
      testID={testID}>
      {/* Step 6 (behind): White 4-lobe cloud */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.layer,
          {
            opacity: cloudOpacity,
            transform: [{translateY: cloudTranslateY}, {scale: cloudScale}],
          },
        ]}>
        <Svg width={size} height={size} viewBox="0 0 200 200">
          <CloudShape />
        </Svg>
      </Animated.View>

      {/* Step 5b: Soft white glow puff at bottom-left mouthpiece */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.layer,
          {
            opacity: puffOpacity,
            transform: [{translateX: puffTranslateX}, {scale: puffScale}],
          },
        ]}>
        <Svg width={size} height={size} viewBox="0 0 200 200">
          <Defs>
            <RadialGradient id={puffGradId} cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={WHITE} stopOpacity="1" />
              <Stop offset="48%" stopColor={WHITE} stopOpacity="0.62" />
              <Stop offset="100%" stopColor={WHITE} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx="44" cy="119" r="24" fill={`url(#${puffGradId})`} />
          <Circle cx="33" cy="114" r="18" fill={`url(#${puffGradId})`} />
          <Circle cx="36" cy="125" r="17" fill={`url(#${puffGradId})`} />
        </Svg>
      </Animated.View>

      {/* Step 1: Sky-blue tilted "A" right leg growing upward */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.layer,
          {
            opacity: legOpacity,
            transform: [
              {translateX: legTranslateX},
              {translateY: legTranslateY},
              {scaleY: legScaleY},
            ],
          },
        ]}>
        <Svg width={size} height={size} viewBox="0 0 200 200">
          <BlueALegShape />
        </Svg>
      </Animated.View>

      {/* Step 2: Blue "A" crossbar sliding left out of the leg */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.layer,
          {
            opacity: barOpacity,
            transform: [{translateX: barTranslateX}, {scaleX: barScaleX}],
          },
        ]}>
        <Svg width={size} height={size} viewBox="0 0 200 200">
          <BlueACrossbarShape />
        </Svg>
      </Animated.View>

      {/* Steps 3, 4 & 5a: Grey L-inhaler + blue canister cap enter upright then tilt & dock onto "A" */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.layer,
          {
            opacity: inhalerOpacity,
            transform: [
              {translateX: inhalerEnterX},
              {translateX: dockTranslateX},
              {translateY: dockTranslateY},
              {rotate: dockRotate},
              {scale: inhalerScale},
            ],
          },
        ]}>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.layer,
            {
              transform: [{translateX: capPressX}, {translateY: capPressY}],
            },
          ]}>
          <Svg width={size} height={size} viewBox="0 0 200 200">
            <CanisterCapShape />
          </Svg>
        </Animated.View>

        <Svg width={size} height={size} viewBox="0 0 200 200">
          <InhalerBodyShape />
        </Svg>
      </Animated.View>
    </View>
  );
}

function CloudShape() {
  return (
    <Path
      d="M 41 131 C 32 126, 33 106, 46 99 C 49 97, 56 97, 61 99 C 60 85, 70 72, 85 73 C 96 74, 102 80, 106 82 C 110 71, 127 69, 136 81 C 140 86, 141 91, 141 95 C 154 93, 166 105, 164 119 C 162 127, 157 131, 151 131 Z"
      fill={WHITE}
    />
  );
}

function BlueALegShape() {
  return (
    <Path
      d="M 105 44 L 111.5 44 L 148.5 133 L 137.5 133 L 103 55 Z"
      fill={SKY_BLUE}
      stroke={INK}
      strokeWidth={2}
      strokeLinejoin="round"
    />
  );
}

function BlueACrossbarShape() {
  return (
    <Path
      d="M 96 100 L 131 100 L 135 112 L 103 112 L 101 124 L 91 124 Z"
      fill={SKY_BLUE}
      stroke={INK}
      strokeWidth={2}
      strokeLinejoin="round"
    />
  );
}

function CanisterCapShape() {
  return (
    <Path
      d="M 88 44 C 95 41, 107 43, 111.5 49 L 108 60 L 84.5 54 Z"
      fill={SKY_BLUE}
      stroke={INK}
      strokeWidth={2.2}
      strokeLinejoin="round"
    />
  );
}

function BlueABridgeAndCap() {
  return (
    <G>
      <BlueACrossbarShape />
      <CanisterCapShape />
    </G>
  );
}

function InhalerBodyShape() {
  return (
    <G>
      <Path
        d="M 80 56 C 81 52, 85 51, 93 53 C 103 55.5, 110 59, 111 66 C 112 72, 105 97, 98 125 C 96.5 131, 93.5 133, 87 133 L 55 133 C 46 133, 42 125, 43 116 C 44 106, 51 102, 59 102 L 69 102 L 80 56 Z"
        fill={INHALER_GREY}
        stroke={INK}
        strokeWidth={2.2}
        strokeLinejoin="round"
      />
      <Path
        d="M 103 73 L 94 114"
        stroke={INK}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
      <Circle cx="92" cy="121" r="1.4" fill={INK} />
    </G>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  layer: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

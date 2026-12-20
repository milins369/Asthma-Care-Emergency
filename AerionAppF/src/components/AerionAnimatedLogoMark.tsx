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
  /** Animated progress `0..1` for the tilted sky-blue "A" right leg sweep (Step 1). */
  legProgress?: Animated.Value;
  /** Animated progress `0..1` for the inhaler body, blue cap, and "A" bridge (Step 2). */
  inhalerProgress?: Animated.Value;
  /** Animated progress `0..1` for the inhaler canister pump depression & rebound (Step 3a). */
  pumpProgress?: Animated.Value;
  /** Animated progress `0..1` for the leftward aerosol mist puff from mouthpiece (Step 3b). */
  puffProgress?: Animated.Value;
  /** Animated progress `0..1` for the white 4-lobe cloud blooming behind (Step 4). */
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
 * Animated vector reproduction of `assets/logo.png` with clear sequential steps:
 * 1. Tilted sky-blue "A" right leg draws down
 * 2. Grey L-inhaler + blue canister cap + "A" bridge assemble
 * 3. Canister cap pumps down & back while soft white mist puffs out left of mouthpiece
 * 4. White 4-lobe cloud blooms behind the inhaler & "A"
 */
export function AerionAnimatedLogoMark({
  size = 196,
  legProgress,
  inhalerProgress,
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

  // Visible from frame 0 with gentle sweep and zero snap
  const legOpacity = legProgress
    ? legProgress.interpolate({
        inputRange: [0, 0.14, 1],
        outputRange: [0.18, 0.96, 1],
        extrapolate: 'clamp',
      })
    : 1;
  const legTranslateY = legProgress
    ? legProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [-Math.round(size * 0.14), 0],
        extrapolate: 'clamp',
      })
    : 0;
  const legScaleY = legProgress
    ? legProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [0.36, 1],
        extrapolate: 'clamp',
      })
    : 1;

  const inhalerOpacity = inhalerProgress
    ? inhalerProgress.interpolate({
        inputRange: [0, 0.3, 1],
        outputRange: [0, 0.92, 1],
        extrapolate: 'clamp',
      })
    : 1;
  const inhalerScale = inhalerProgress
    ? inhalerProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [0.92, 1],
        extrapolate: 'clamp',
      })
    : 1;
  const inhalerTranslateX = inhalerProgress
    ? inhalerProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [-Math.round(size * 0.04), 0],
        extrapolate: 'clamp',
      })
    : 0;
  const inhalerTranslateY = inhalerProgress
    ? inhalerProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [Math.round(size * 0.022), 0],
        extrapolate: 'clamp',
      })
    : 0;

  // Pump motion: canister cap presses smoothly 0 -> 1 (down), then rebounds 1 -> 0
  const capPressY = pumpProgress
    ? pumpProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [0, Math.round(size * 0.068)],
        extrapolate: 'clamp',
      })
    : 0;
  const capPressX = pumpProgress
    ? pumpProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [0, -Math.round(size * 0.016)],
        extrapolate: 'clamp',
      })
    : 0;
  const bodyPumpRecoil = pumpProgress
    ? pumpProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [1, 0.972],
        extrapolate: 'clamp',
      })
    : 1;

  // Soft white aerosol puff sprays cleanly left AFTER trigger finishes pressing down
  const puffOpacity = puffProgress
    ? puffProgress.interpolate({
        inputRange: [0, 0.16, 0.56, 1],
        outputRange: [0, 0.96, 0.74, 0],
        extrapolate: 'clamp',
      })
    : 0;
  const puffScale = puffProgress
    ? puffProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [0.38, 1.45],
        extrapolate: 'clamp',
      })
    : 0.38;
  const puffTranslateX = puffProgress
    ? puffProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [0, -Math.round(size * 0.15)],
        extrapolate: 'clamp',
      })
    : 0;
  const puffTranslateY = puffProgress
    ? puffProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [0, -Math.round(size * 0.014)],
        extrapolate: 'clamp',
      })
    : 0;

  // Puffy white cloud blooms smoothly behind AFTER spray puff completes
  const cloudOpacity = cloudProgress
    ? cloudProgress.interpolate({
        inputRange: [0, 0.28, 1],
        outputRange: [0, 0.92, 1],
        extrapolate: 'clamp',
      })
    : 1;
  const cloudScale = cloudProgress
    ? cloudProgress.interpolate({
        inputRange: [0, 0.82, 1],
        outputRange: [0.58, 1.015, 1],
        extrapolate: 'clamp',
      })
    : 1;
  const cloudTranslateY = cloudProgress
    ? cloudProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [Math.round(size * 0.025), 0],
        extrapolate: 'clamp',
      })
    : 0;

  return (
    <View
      style={[styles.container, {width: size, height: size}, style]}
      testID={testID}>
      {/* Step 4 (behind): White 4-lobe cloud */}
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

      {/* Step 3b: Soft aerosol mist puff drifting left from mouthpiece */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.layer,
          {
            opacity: puffOpacity,
            transform: [
              {translateX: puffTranslateX},
              {translateY: puffTranslateY},
              {scale: puffScale},
            ],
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
          <Circle cx="41" cy="117" r="24" fill={`url(#${puffGradId})`} />
          <Circle cx="30" cy="112" r="18" fill={`url(#${puffGradId})`} />
          <Circle cx="33" cy="122" r="17" fill={`url(#${puffGradId})`} />
        </Svg>
      </Animated.View>

      {/* Step 1: Sky-blue tilted "A" right leg */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.layer,
          {
            opacity: legOpacity,
            transform: [{translateY: legTranslateY}, {scaleY: legScaleY}],
          },
        ]}>
        <Svg width={size} height={size} viewBox="0 0 200 200">
          <BlueALegShape />
        </Svg>
      </Animated.View>

      {/* Step 2 & 3a: "A" bridge + sliding canister cap (sits behind grey actuator barrel) */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.layer,
          {
            opacity: inhalerOpacity,
            transform: [
              {translateX: inhalerTranslateX},
              {translateY: inhalerTranslateY},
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
          <BlueACrossbarShape />
        </Svg>

        {/* Grey L-shaped inhaler actuator body in front of cap rim */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.layer,
            {
              transform: [{scaleY: bodyPumpRecoil}],
            },
          ]}>
          <Svg width={size} height={size} viewBox="0 0 200 200">
            <InhalerBodyShape />
          </Svg>
        </Animated.View>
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

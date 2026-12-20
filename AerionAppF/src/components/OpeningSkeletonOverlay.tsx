import React, {useEffect, useRef, useState} from 'react';
import {Animated, Easing, StyleSheet, View} from 'react-native';

function useSkeletonPulse(active: boolean) {
  const pulse = useRef(new Animated.Value(0.65)).current;

  useEffect(() => {
    if (!active) {
      return;
    }
    const isJestEnv =
      typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);
    if (isJestEnv) {
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 620,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.48,
          duration: 620,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, pulse]);

  return pulse;
}

function useSkeletonVisibility(visible: boolean, fadeDurationMs: number) {
  const [rendered, setRendered] = useState(visible);
  const containerOpacity = useRef(new Animated.Value(visible ? 1 : 0)).current;

  useEffect(() => {
    if (visible) {
      setRendered(true);
      containerOpacity.setValue(1);
      return;
    }
    if (!rendered) {
      return;
    }
    let settled = false;
    const finishFade = () => {
      if (settled) {
        return;
      }
      settled = true;
      setRendered(false);
    };
    const fadeOut = Animated.timing(containerOpacity, {
      toValue: 0,
      duration: fadeDurationMs,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    fadeOut.start(({finished}) => {
      if (finished) {
        finishFade();
      }
    });
    const safetyTimer = setTimeout(finishFade, fadeDurationMs + 40);
    return () => {
      fadeOut.stop();
      clearTimeout(safetyTimer);
    };
  }, [visible, rendered, containerOpacity, fadeDurationMs]);

  return {rendered, containerOpacity};
}

interface DashboardSkeletonOverlayProps {
  visible: boolean;
  topPadding: number;
  variant?: 'patient' | 'caretaker';
  testID?: string;
}

/**
 * Displays a clean tonal skeleton screen matching Home / Caregiver Home
 * behind the closing black-circle opening morph, then smoothly dissolves
 * once both the opening animation settles and dashboard data finishes loading.
 */
export function DashboardSkeletonOverlay({
  visible,
  topPadding,
  variant = 'patient',
  testID = 'dashboard-opening-skeleton',
}: DashboardSkeletonOverlayProps) {
  const {rendered, containerOpacity} = useSkeletonVisibility(visible, 240);
  const pulseOpacity = useSkeletonPulse(rendered);

  if (!rendered) {
    return null;
  }

  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={[
        styles.overlayRoot,
        {paddingTop: topPadding + 10, opacity: containerOpacity},
      ]}
      testID={testID}>
      <Animated.View style={[styles.pulseWrap, {opacity: pulseOpacity}]}>
        {/* Hero Greeting Skeleton */}
        <View style={styles.greetingSection}>
          <View style={[styles.bar, styles.greetingTitleBar]} />
          <View style={[styles.bar, styles.greetingSubBar]} />
          {variant === 'caretaker' ? (
            <View style={[styles.bar, styles.pillChipBar]} />
          ) : null}
        </View>

        {/* Dashboard Link Section Skeleton */}
        <View style={styles.sectionBlock}>
          <View style={[styles.bar, styles.sectionTitleBar]} />
          <View style={[styles.bar, styles.reportPillBar]} />
        </View>

        {/* AQI Alert Card Skeleton */}
        <View style={styles.sectionBlock}>
          <View style={[styles.bar, styles.aqiTitleBar]} />
          <View style={styles.locationSkeletonRow}>
            <View style={[styles.bar, styles.locationBar]} />
            <View style={[styles.bar, styles.refreshChipBar]} />
          </View>

          <View style={styles.aqiHeroCardSkeleton}>
            <View style={styles.aqiCardTopRow}>
              <View style={styles.aqiScoreCircle} />
              <View style={styles.aqiMetaCol}>
                <View style={[styles.bar, styles.aqiBadgeBar]} />
                <View style={[styles.bar, styles.aqiDescLine1]} />
                <View style={[styles.bar, styles.aqiDescLine2]} />
              </View>
            </View>

            <View style={styles.metricChipRow}>
              <View style={styles.metricChip} />
              <View style={styles.metricChip} />
              <View style={styles.metricChip} />
            </View>
          </View>
        </View>

        {/* Destination / Care Overview Skeleton */}
        <View style={styles.bottomCardSkeleton}>
          <View style={styles.bottomCardLeft}>
            <View style={[styles.bar, styles.destTitleBar]} />
            <View style={[styles.bar, styles.destSubBar]} />
          </View>
          <View style={styles.roundChevronStub} />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

interface RoleSkeletonOverlayProps {
  visible: boolean;
  testID?: string;
}

/**
 * Displays sleek skeleton placeholders for the Aerion title and login buttons
 * while the Case 2 Login iris animation closes onto the centered AppLogo,
 * fading cleanly out into the interactive Login UI once settled.
 */
export function RoleSkeletonOverlay({
  visible,
  testID = 'role-opening-skeleton',
}: RoleSkeletonOverlayProps) {
  const {rendered, containerOpacity} = useSkeletonVisibility(visible, 220);
  const pulseOpacity = useSkeletonPulse(rendered);

  if (!rendered) {
    return null;
  }

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.roleSkeletonWrap, {opacity: containerOpacity}]}
      testID={testID}>
      <Animated.View style={[styles.rolePulseInner, {opacity: pulseOpacity}]}>
        <View style={[styles.bar, styles.wordmarkSkeleton]} />
        <View style={[styles.bar, styles.accentSkeleton]} />
        <View style={styles.roleButtonsSkeletonStack}>
          <View style={[styles.bar, styles.roleButtonSkeleton]} />
          <View style={[styles.bar, styles.roleButtonSkeletonDark]} />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const SKELETON_FILL = 'rgba(186, 186, 186, 0.28)';
const SKELETON_SOFT = 'rgba(168, 207, 240, 0.20)';
const SKELETON_CARD = 'rgba(244, 246, 249, 0.94)';

const styles = StyleSheet.create({
  overlayRoot: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    paddingHorizontal: 20,
    zIndex: 18,
  },
  pulseWrap: {
    flex: 1,
  },
  bar: {
    backgroundColor: SKELETON_FILL,
    borderRadius: 10,
  },
  greetingSection: {
    marginBottom: 22,
    gap: 10,
  },
  greetingTitleBar: {
    width: '62%',
    height: 34,
    borderRadius: 12,
  },
  greetingSubBar: {
    width: '44%',
    height: 18,
    borderRadius: 9,
  },
  pillChipBar: {
    width: '56%',
    height: 26,
    borderRadius: 999,
    backgroundColor: SKELETON_SOFT,
  },
  sectionBlock: {
    marginBottom: 22,
    gap: 10,
  },
  sectionTitleBar: {
    width: 132,
    height: 22,
  },
  reportPillBar: {
    width: 168,
    height: 22,
    borderRadius: 999,
    backgroundColor: SKELETON_SOFT,
  },
  aqiTitleBar: {
    width: 116,
    height: 22,
  },
  locationSkeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  locationBar: {
    width: '58%',
    height: 16,
    borderRadius: 8,
  },
  refreshChipBar: {
    width: 78,
    height: 26,
    borderRadius: 999,
  },
  aqiHeroCardSkeleton: {
    marginTop: 6,
    borderRadius: 28,
    backgroundColor: SKELETON_CARD,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.05)',
    padding: 20,
    gap: 18,
  },
  aqiCardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  aqiScoreCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: SKELETON_SOFT,
  },
  aqiMetaCol: {
    flex: 1,
    gap: 9,
  },
  aqiBadgeBar: {
    width: 96,
    height: 22,
    borderRadius: 999,
    backgroundColor: SKELETON_SOFT,
  },
  aqiDescLine1: {
    width: '92%',
    height: 14,
  },
  aqiDescLine2: {
    width: '70%',
    height: 14,
  },
  metricChipRow: {
    flexDirection: 'row',
    gap: 10,
  },
  metricChip: {
    flex: 1,
    height: 54,
    borderRadius: 16,
    backgroundColor: 'rgba(186, 186, 186, 0.18)',
  },
  bottomCardSkeleton: {
    borderRadius: 24,
    backgroundColor: SKELETON_CARD,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.05)',
    paddingHorizontal: 18,
    paddingVertical: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bottomCardLeft: {
    flex: 1,
    gap: 8,
  },
  destTitleBar: {
    width: '54%',
    height: 18,
  },
  destSubBar: {
    width: '76%',
    height: 13,
  },
  roundChevronStub: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: SKELETON_FILL,
  },
  roleSkeletonWrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    backgroundColor: 'transparent',
    zIndex: 4,
  },
  rolePulseInner: {
    width: '100%',
    alignItems: 'center',
  },
  wordmarkSkeleton: {
    width: 152,
    height: 40,
    borderRadius: 12,
    marginTop: 22,
  },
  accentSkeleton: {
    width: 40,
    height: 4,
    borderRadius: 999,
    backgroundColor: SKELETON_SOFT,
    marginTop: 14,
  },
  roleButtonsSkeletonStack: {
    width: '100%',
    marginTop: 38,
    gap: 16,
  },
  roleButtonSkeleton: {
    width: '100%',
    height: 54,
    borderRadius: 999,
    backgroundColor: SKELETON_SOFT,
  },
  roleButtonSkeletonDark: {
    width: '100%',
    height: 54,
    borderRadius: 999,
    backgroundColor: SKELETON_FILL,
  },
});

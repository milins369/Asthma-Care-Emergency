import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {PhoneCall} from 'lucide-react-native';
import React from 'react';
import {StatusBar, StyleSheet, Text, View} from 'react-native';
import Animated from 'react-native-reanimated';
import {AmbientCanvasBackground} from '../components/AmbientCanvasBackground';
import {AmbientSurface} from '../components/AmbientSurface';
import {PrimaryButton} from '../components/PrimaryButton';
import {StackHeader, useHeaderMetrics} from '../components/ScreenHeaderBar';
import {
  ScreenTransitionStage,
  useScreenTransition,
} from '../components/TransitionStage';
import type {RootStackParamList} from '../navigation/types';
import {
  COLORS,
  RADII,
  SPACING,
  TYPOGRAPHY,
  staggeredEntry,
} from '../theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'AiVoiceCall'>;

export function AiVoiceCallScreen({navigation}: Props) {
  const {contentTopPadding} = useHeaderMetrics();
  const {stageStyle, isTransitioning, triggerExitThen} = useScreenTransition();
  return (
    <View style={styles.safeArea}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle="dark-content"
      />
      <AmbientCanvasBackground />

      <ScreenTransitionStage
        stageStyle={stageStyle}
        isTransitioning={isTransitioning}>
        <View style={[styles.container, {paddingTop: contentTopPadding}]}>
          <Animated.View entering={staggeredEntry(0)}>
            <AmbientSurface
              backgroundColor={COLORS.tonalNeutral}
              glowColor={COLORS.tonalBlueGlow}
              borderRadius={RADII.squircle}
              style={styles.heroSurface}>
              <View style={styles.iconCircle}>
                <PhoneCall size={30} color={COLORS.black} strokeWidth={1.75} />
              </View>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>Upcoming Feature</Text>
              </View>
              <Text style={styles.title}>Aerion AI Voice Companion</Text>
              <Text style={styles.description}>
                Hands-free guided breathing support, instant inhaler step-by-step
                coaching, and automated symptom triage calls will be enabled here
                in a future release.
              </Text>
            </AmbientSurface>
          </Animated.View>

          <Animated.View entering={staggeredEntry(1)}>
            <PrimaryButton
              title="Back to Home"
              variant="primary"
              transitionRole="screen"
              onPress={() => triggerExitThen(() => navigation.goBack())}
            />
          </Animated.View>
        </View>

        <StackHeader
          title="AI Voice Call"
          onBack={() => triggerExitThen(() => navigation.goBack())}
        />
      </ScreenTransitionStage>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  container: {
    flex: 1,
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.xl,
    paddingBottom: SPACING.xxl,
    justifyContent: 'space-between',
  },
  heroSurface: {
    padding: SPACING.xxl,
    alignItems: 'center',
  },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  badge: {
    backgroundColor: COLORS.warmAlert,
    paddingHorizontal: SPACING.md,
    paddingVertical: 5,
    borderRadius: RADII.full,
    marginBottom: SPACING.md,
  },
  badgeText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.black,
  },
  title: {
    ...TYPOGRAPHY.screenHeader,
    textAlign: 'center',
    marginBottom: SPACING.sm,
  },
  description: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
  },
});

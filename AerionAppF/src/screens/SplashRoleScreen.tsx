import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import React, {useEffect, useState} from 'react';
import {SafeAreaView, StatusBar, StyleSheet, View} from 'react-native';
import appConfig from '../../app.json';
import {AmbientCanvasBackground} from '../components/AmbientCanvasBackground';
import {AppLogo} from '../components/AppLogo';
import {BrandWordmark} from '../components/BrandWordmark';
import {PrimaryButton} from '../components/PrimaryButton';
import {
  ReusableSplashScreen,
  ScreenTransitionEntry,
} from '../components/ReusableSplashScreen';
import {
  ScreenTransitionStage,
  useScreenTransition,
} from '../components/TransitionStage';
import {useApp} from '../context/AppContext';
import type {RootStackParamList} from '../navigation/types';
import {COLORS, RADII, SPLASH_MOTION, SPACING} from '../theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'SplashRole'>;

const LOGO_ASSET = require('../../assets/logo.png');

export function SplashRoleScreen({navigation, route}: Props) {
  const skipAnimation = route.params?.skipAnimation ?? false;
  const {isReady, session, patient, locationPermission} = useApp();

  const [splashDone, setSplashDone] = useState(skipAnimation);
  const {stageStyle, isTransitioning, triggerExitThen} = useScreenTransition({
    skipInitialEntry: !skipAnimation,
  });

  // Redirect signed-in users immediately after splash exit completes (only when location is granted)
  useEffect(() => {
    if (
      !splashDone ||
      !isReady ||
      skipAnimation ||
      locationPermission !== 'granted'
    ) {
      return;
    }
    if (session && patient) {
      const target =
        session.role === 'caretaker'
          ? 'CaretakerHome'
          : patient.onboardingCompleted === false
            ? 'CompleteProfile'
            : 'Home';
      navigation.reset({
        index: 0,
        routes: [{name: target, params: {fromSplash: true}}],
      });
    }
  }, [
    splashDone,
    isReady,
    session,
    patient,
    locationPermission,
    skipAnimation,
    navigation,
  ]);

  const navigateWithExit = (target: 'PatientAuthHub' | 'CaretakerLogin') => {
    triggerExitThen(() => {
      navigation.navigate(target, {fromTransition: true});
    });
  };

  if (!splashDone) {
    return (
      <ReusableSplashScreen
        logo={LOGO_ASSET}
        title={appConfig.displayName || appConfig.name}
        colors={{
          background: COLORS.white,
          primary: COLORS.primaryAccent,
          text: COLORS.black,
          mutedText: COLORS.textSecondary,
        }}
        holdDuration={SPLASH_MOTION.holdUntilMs}
        onFinish={() => setSplashDone(true)}
        testID="splash-brand-unit"
      />
    );
  }

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.white} />
      <AmbientCanvasBackground />

      <SafeAreaView style={styles.safeArea}>
        <ScreenTransitionStage
          stageStyle={stageStyle}
          isTransitioning={isTransitioning}
          style={styles.content}>
          <ScreenTransitionEntry
            skip={skipAnimation}
            style={styles.entryCenter}
            testID="splash-main-entry">
            <View style={styles.brandAnchor} testID="splash-brand-unit">
              <AppLogo
                size={108}
                borderWidth={2}
                borderColor={COLORS.primaryAccent}
                backgroundColor={COLORS.black}
              />
              <BrandWordmark
                size={50}
                lineHeight={56}
                strokeWeight={0.95}
                containerStyle={styles.brandTitleWrap}
                testID="splash-brand-title"
              />
              <View style={styles.accentBar} />
            </View>

            <View style={styles.actionsContainer}>
              <PrimaryButton
                title="Patient Login"
                variant="primary"
                transitionRole="screen"
                disabled={isTransitioning}
                onPress={() => navigateWithExit('PatientAuthHub')}
                style={styles.actionButton}
                testID="role-patient-login"
              />
              <PrimaryButton
                title="Caretaker Login"
                variant="dark"
                transitionRole="screen"
                disabled={isTransitioning}
                onPress={() => navigateWithExit('CaretakerLogin')}
                style={styles.actionButton}
                testID="role-caretaker-login"
              />
            </View>
          </ScreenTransitionEntry>
        </ScreenTransitionStage>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  safeArea: {
    flex: 1,
  },
  content: {
    flex: 1,
    paddingHorizontal: SPACING.xl,
    paddingBottom: SPACING.xl,
  },
  entryCenter: {
    flex: 1,
    justifyContent: 'center',
  },
  brandAnchor: {
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  brandTitleWrap: {
    marginTop: 18,
  },
  accentBar: {
    width: 40,
    height: 3.5,
    borderRadius: RADII.full,
    backgroundColor: COLORS.primaryAccent,
    marginTop: 12,
  },
  actionsContainer: {
    marginTop: SPACING.xl,
    width: '100%',
    gap: SPACING.md,
  },
  actionButton: {
    width: '100%',
  },
});

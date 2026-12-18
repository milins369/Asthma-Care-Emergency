import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import React, {useState} from 'react';
import {StatusBar, StyleSheet, Text, View} from 'react-native';
import Animated from 'react-native-reanimated';
import {AmbientCanvasBackground} from '../components/AmbientCanvasBackground';
import {AppLogo} from '../components/AppLogo';
import {BrandWordmark} from '../components/BrandWordmark';
import {GoogleContinueButton} from '../components/GoogleContinueButton';
import {PrimaryButton} from '../components/PrimaryButton';
import {StackHeader, useHeaderMetrics} from '../components/ScreenHeaderBar';
import {
  ScreenTransitionStage,
  useScreenTransition,
} from '../components/TransitionStage';
import {useApp} from '../context/AppContext';
import type {RootStackParamList} from '../navigation/types';
import {signInPatientWithGoogle} from '../services/firebase';
import {COLORS, SPACING, TYPOGRAPHY, smoothFadeIn} from '../theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'PatientAuthHub'>;

export function PatientAuthHubScreen({navigation}: Props) {
  const {setSessionAndPatient, verifyLocationBeforeAuth} = useApp();
  const {totalHeight} = useHeaderMetrics();
  const {stageStyle, isTransitioning, triggerExitThen} = useScreenTransition();
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);

  const navigateWithExit = (target: 'PatientLogin' | 'PatientSignUp') => {
    triggerExitThen(() => {
      navigation.navigate(target, {fromTransition: true});
    });
  };

  const handleGoogleContinue = async () => {
    if (isTransitioning || googleLoading) {
      return;
    }
    setGoogleError(null);
    setGoogleLoading(true);
    try {
      const locationReady = await verifyLocationBeforeAuth();
      if (!locationReady) {
        return;
      }
      const outcome = await signInPatientWithGoogle();
      if (outcome.status === 'cancelled') {
        return;
      }
      if (outcome.status === 'authenticated') {
        setSessionAndPatient(outcome.session, outcome.patient);
        triggerExitThen(() => {
          navigation.reset({
            index: 0,
            routes: [
              {
                name:
                  outcome.patient.onboardingCompleted === false
                    ? 'CompleteProfile'
                    : 'Home',
              },
            ],
          });
        });
        return;
      }
      triggerExitThen(() => {
        navigation.navigate('PatientSignUp', {
          fromTransition: true,
          googlePrefill: outcome.googlePrefill,
        });
      });
    } catch (err) {
      setGoogleError(
        err instanceof Error ? err.message : 'Google Sign-In failed.',
      );
    } finally {
      setGoogleLoading(false);
    }
  };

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
        <View style={[styles.container, {paddingTop: totalHeight}]}>
          <View style={styles.brandSection}>
            <AppLogo
              size={104}
              borderWidth={2}
              borderColor={COLORS.primaryAccent}
            />
            <BrandWordmark
              size={46}
              lineHeight={52}
              strokeWeight={0.9}
              containerStyle={styles.brandNameWrap}
            />
            <Text style={styles.subtitle}>
              Your calm respiratory companion for inhalers, triggers, and air
              quality alerts.
            </Text>
          </View>

          <View style={styles.buttonStack}>
            <PrimaryButton
              title="Login"
              variant="primary"
              transitionRole="screen"
              disabled={isTransitioning || googleLoading}
              onPress={() => navigateWithExit('PatientLogin')}
              testID="patient-hub-login-btn"
            />
            <PrimaryButton
              title="Sign Up"
              variant="secondary"
              transitionRole="screen"
              disabled={isTransitioning || googleLoading}
              onPress={() => navigateWithExit('PatientSignUp')}
              testID="patient-hub-signup-btn"
            />

            <View style={styles.orRow}>
              <View style={styles.orHairline} />
              <Text style={styles.orText}>or</Text>
              <View style={styles.orHairline} />
            </View>

            <GoogleContinueButton
              loading={googleLoading}
              disabled={isTransitioning}
              onPress={handleGoogleContinue}
              testID="patient-hub-google-btn"
            />

            {googleError ? (
              <Animated.Text
                entering={smoothFadeIn}
                style={styles.errorText}
                testID="patient-hub-google-error">
                {googleError}
              </Animated.Text>
            ) : null}
          </View>
        </View>

        <StackHeader
          title="Patient Login"
          onBack={() =>
            triggerExitThen(() => {
              if (navigation.canGoBack()) {
                navigation.goBack();
              } else {
                navigation.replace('SplashRole', {skipAnimation: true});
              }
            })
          }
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
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
    paddingBottom: SPACING.xxxl,
  },
  brandSection: {
    alignItems: 'center',
    marginBottom: SPACING.xxxl + 8,
  },
  brandNameWrap: {
    marginTop: SPACING.lg,
  },
  subtitle: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: SPACING.sm,
    maxWidth: 290,
  },
  buttonStack: {
    gap: SPACING.md,
  },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    marginVertical: 2,
  },
  orHairline: {
    flex: 1,
    height: 1,
    backgroundColor: COLORS.hairline,
  },
  orText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textMuted,
  },
  errorText: {
    ...TYPOGRAPHY.caption,
    fontSize: 12,
    color: COLORS.errorRed,
    textAlign: 'center',
  },
});

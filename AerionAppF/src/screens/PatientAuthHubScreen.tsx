import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import React, {useState} from 'react';
import {StatusBar, StyleSheet, Text, View} from 'react-native';
import Animated from 'react-native-reanimated';
import {AmbientCanvasBackground} from '../components/AmbientCanvasBackground';
import {AppLogo} from '../components/AppLogo';
import {BrandWordmark} from '../components/BrandWordmark';
import {GoogleContinueButton} from '../components/GoogleContinueButton';
import {
  HeroFloatDepth,
  ValidationShakeView,
} from '../components/MotionPrimitives';
import {PrimaryButton} from '../components/PrimaryButton';
import {ScreenTransitionEntry} from '../components/ReusableSplashScreen';
import {StackHeader, useHeaderMetrics} from '../components/ScreenHeaderBar';
import {useApp} from '../context/AppContext';
import type {RootStackParamList} from '../navigation/types';
import {signInPatientWithGoogle} from '../services/firebase';
import {
  SPACING,
  TYPOGRAPHY,
  heroReveal,
  smoothFadeIn,
  smoothFadeOut,
  staggeredEntry,
} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';

type Props = NativeStackScreenProps<RootStackParamList, 'PatientAuthHub'>;

export function PatientAuthHubScreen({navigation}: Props) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const {setSessionAndPatient, verifyLocationBeforeAuth} = useApp();
  const {totalHeight} = useHeaderMetrics();
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);

  const handleGoogleContinue = async () => {
    if (googleLoading) {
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
        return;
      }
      navigation.navigate('PatientSignUp', {
        googlePrefill: outcome.googlePrefill,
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
        barStyle={isDark ? 'light-content' : 'dark-content'}
      />
      <AmbientCanvasBackground />

      <ScreenTransitionEntry duration={300} translateYStart={8} scaleStart={0.96}>
        <View style={[styles.container, {paddingTop: totalHeight}]}>
        <Animated.View entering={heroReveal(0)} style={styles.brandSection}>
          <HeroFloatDepth amplitude={3.5} scaleRange={0.02}>
            <AppLogo
              size={104}
              borderWidth={2}
              borderColor={colors.primaryAccent}
            />
          </HeroFloatDepth>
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
        </Animated.View>

        <Animated.View entering={staggeredEntry(1)} style={styles.buttonStack}>
          <PrimaryButton
            title="Login"
            variant="primary"
            disabled={googleLoading}
            onPress={() => navigation.navigate('PatientLogin')}
            testID="patient-hub-login-btn"
          />
          <PrimaryButton
            title="Sign Up"
            variant="secondary"
            disabled={googleLoading}
            onPress={() => navigation.navigate('PatientSignUp')}
            testID="patient-hub-signup-btn"
          />

          <View style={styles.orRow}>
            <View style={styles.orHairline} />
            <Text style={styles.orText}>or</Text>
            <View style={styles.orHairline} />
          </View>

          <GoogleContinueButton
            loading={googleLoading}
            onPress={handleGoogleContinue}
            testID="patient-hub-google-btn"
          />

          {googleError ? (
            <ValidationShakeView triggerKey={googleError}>
              <Animated.Text
                entering={smoothFadeIn}
                exiting={smoothFadeOut}
                style={styles.errorText}
                testID="patient-hub-google-error">
                {googleError}
              </Animated.Text>
            </ValidationShakeView>
          ) : null}
        </Animated.View>
        </View>

      <StackHeader
        title="Patient Login"
        onBack={() => {
          if (navigation.canGoBack()) {
            navigation.goBack();
          } else {
            navigation.replace('SplashRole', {skipAnimation: true});
          }
        }}
      />
      </ScreenTransitionEntry>
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.white,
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
    color: colors.textSecondary,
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
    backgroundColor: colors.hairline,
  },
  orText: {
    ...TYPOGRAPHY.caption,
    color: colors.textMuted,
  },
  errorText: {
    ...TYPOGRAPHY.caption,
    fontSize: 12,
    color: colors.errorRed,
    textAlign: 'center',
  },
});

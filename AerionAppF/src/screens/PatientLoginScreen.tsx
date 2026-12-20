import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import React, {useRef, useState} from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import {AmbientCanvasBackground} from '../components/AmbientCanvasBackground';
import {AnimatedPressable} from '../components/AnimatedPressable';
import {AppLogo} from '../components/AppLogo';
import {BrandWordmark} from '../components/BrandWordmark';
import {ForgotPasswordModal} from '../components/ForgotPasswordModal';
import {FormInput} from '../components/FormInput';
import {GoogleContinueButton} from '../components/GoogleContinueButton';
import {
  HeroFloatDepth,
  ValidationShakeView,
} from '../components/MotionPrimitives';
import {PrimaryButton} from '../components/PrimaryButton';
import {ScreenTransitionEntry} from '../components/ReusableSplashScreen';
import {StackHeader, useHeaderMetrics} from '../components/ScreenHeaderBar';
import {useApp} from '../context/AppContext';
import {useAdaptiveKeyboardPadding} from '../hooks/useKeyboardInset';
import type {RootStackParamList} from '../navigation/types';
import {
  DEMO_SEED_CREDENTIALS,
  loginPatient,
  signInPatientWithGoogle,
} from '../services/firebase';
import {
  RADII,
  SPACING,
  TYPOGRAPHY,
  heroReveal,
  smoothFadeIn,
  smoothFadeOut,
  staggeredEntry,
} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import {isValidEmail, isValidPhone} from '../utils/validation';

type Props = NativeStackScreenProps<RootStackParamList, 'PatientLogin'>;

interface LoginFieldErrors {
  email?: string;
  phone?: string;
  password?: string;
  general?: string;
}

export function PatientLoginScreen({navigation}: Props) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const {setSessionAndPatient, isFirebaseLive, verifyLocationBeforeAuth} =
    useApp();
  const {contentTopPadding} = useHeaderMetrics();
  const {contentBottomPadding, onKeyboardContainerLayout} =
    useAdaptiveKeyboardPadding(SPACING.xxxl);
  const scrollViewRef = useRef<ScrollView>(null);

  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<LoginFieldErrors>({});
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);

  const clearFieldError = (field: keyof LoginFieldErrors) => {
    setErrors(prev => ({...prev, [field]: undefined, general: undefined}));
  };

  const fillDemo = () => {
    setEmail(DEMO_SEED_CREDENTIALS.email);
    setPhone(DEMO_SEED_CREDENTIALS.phone);
    setPassword(DEMO_SEED_CREDENTIALS.password);
    setErrors({});
  };

  const handleLogin = async () => {
    const nextErrors: LoginFieldErrors = {};

    if (!email.trim()) {
      nextErrors.email = 'Email is required.';
    } else if (!isValidEmail(email)) {
      nextErrors.email = 'Enter a valid email address.';
    }

    if (!phone.trim()) {
      nextErrors.phone = 'Phone number is required.';
    } else if (!isValidPhone(phone)) {
      nextErrors.phone = 'Enter a valid phone number.';
    }

    if (!password) {
      nextErrors.password = 'Password is required.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setLoading(true);
    try {
      const locationReady = await verifyLocationBeforeAuth();
      if (!locationReady) {
        return;
      }
      const {patient, session} = await loginPatient({
        email,
        phone,
        password,
      });
      setSessionAndPatient(session, patient);
      navigation.reset({
        index: 0,
        routes: [
          {
            name:
              patient.onboardingCompleted === false
                ? 'CompleteProfile'
                : 'Home',
          },
        ],
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in.';
      if (msg.toLowerCase().includes('phone')) {
        setErrors({phone: msg});
      } else {
        setErrors({general: msg});
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (loading || googleLoading) {
      return;
    }
    setErrors({});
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
      setErrors({
        general: err instanceof Error ? err.message : 'Google Sign-In failed.',
      });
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
        <KeyboardAvoidingView
          style={styles.flex}
          onLayout={onKeyboardContainerLayout}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            ref={scrollViewRef}
            contentContainerStyle={[
              styles.scrollContent,
              {
                paddingTop: contentTopPadding,
                paddingBottom: contentBottomPadding,
              },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}>
            <Animated.View entering={heroReveal(0)} style={styles.brandBlock}>
              <HeroFloatDepth amplitude={3} scaleRange={0.02}>
                <AppLogo
                  size={92}
                  borderWidth={2}
                  borderColor={colors.primaryAccent}
                />
              </HeroFloatDepth>
              <BrandWordmark
                size={44}
                lineHeight={50}
                strokeWeight={0.85}
                containerStyle={styles.brandNameWrap}
              />
            </Animated.View>

          <Animated.View entering={staggeredEntry(1)}>
            <FormInput
              label="Email"
              placeholder="you@example.com"
              value={email}
              onChangeText={v => {
                setEmail(v);
                clearFieldError('email');
              }}
              error={errors.email}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              testID="patient-login-email"
            />

            <FormInput
              label="Phone Number"
              placeholder="+91 9876543210"
              value={phone}
              onChangeText={v => {
                setPhone(v);
                clearFieldError('phone');
              }}
              error={errors.phone}
              keyboardType="phone-pad"
              testID="patient-login-phone"
            />

            <FormInput
              label="Password"
              placeholder="Enter your password"
              value={password}
              onChangeText={v => {
                setPassword(v);
                clearFieldError('password');
              }}
              error={errors.password}
              isPassword
              autoCapitalize="none"
              testID="patient-login-password"
            />

            <AnimatedPressable
              onPress={() => setShowForgotPassword(true)}
              style={styles.forgotLink}
              testID="patient-login-forgot-password">
              <Text style={styles.forgotLinkText}>Forgot Password?</Text>
            </AnimatedPressable>
          </Animated.View>

          {errors.general ? (
            <ValidationShakeView triggerKey={errors.general}>
              <Animated.Text
                entering={smoothFadeIn}
                exiting={smoothFadeOut}
                style={styles.generalErrorText}
                testID="patient-login-error">
                {errors.general}
              </Animated.Text>
            </ValidationShakeView>
          ) : null}

          <Animated.View entering={staggeredEntry(2)}>
            <PrimaryButton
              title="Login"
              variant="primary"
              loading={loading}
              disabled={googleLoading}
              onPress={handleLogin}
              style={styles.loginButton}
              testID="patient-login-submit"
            />

            <View style={styles.orRow}>
              <View style={styles.orHairline} />
              <Text style={styles.orText}>or</Text>
              <View style={styles.orHairline} />
            </View>

            <GoogleContinueButton
              loading={googleLoading}
              disabled={loading}
              onPress={handleGoogleLogin}
              testID="patient-login-google-btn"
            />

            {!isFirebaseLive ? (
              <AnimatedPressable
                onPress={fillDemo}
                style={styles.demoHelper}
                testID="fill-demo-patient-btn">
                <Text style={styles.demoHelperText}>
                  Demo Mode — Tap to fill seed patient
                </Text>
              </AnimatedPressable>
            ) : null}
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>

      <StackHeader title="Login" onBack={() => navigation.goBack()} />
      </ScreenTransitionEntry>

      <ForgotPasswordModal
        visible={showForgotPassword}
        initialEmail={email}
        initialPhone={phone}
        onSuccess={resetEmail => {
          if (resetEmail) {
            setEmail(resetEmail);
          }
          setPassword('');
          clearFieldError('password');
        }}
        onClose={() => setShowForgotPassword(false)}
      />
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.white,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xxxl,
  },
  brandBlock: {
    alignItems: 'center',
    marginBottom: SPACING.xl,
  },
  brandNameWrap: {
    marginTop: SPACING.md,
  },
  generalErrorText: {
    ...TYPOGRAPHY.caption,
    fontSize: 12,
    color: colors.errorRed,
    marginBottom: SPACING.sm,
    marginLeft: 6,
  },
  loginButton: {
    marginTop: SPACING.xs,
  },
  forgotLink: {
    alignSelf: 'flex-end',
    marginTop: -SPACING.sm,
    marginBottom: SPACING.md,
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  forgotLinkText: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    color: colors.black,
    textDecorationLine: 'underline',
  },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    marginVertical: SPACING.md,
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
  demoHelper: {
    marginTop: SPACING.lg,
    alignSelf: 'center',
    paddingVertical: SPACING.sm + 2,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.full,
    backgroundColor: colors.tonalBlue,
  },
  demoHelperText: {
    ...TYPOGRAPHY.caption,
    color: colors.black,
  },
});

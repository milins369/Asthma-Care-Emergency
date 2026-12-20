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
import {FormInput} from '../components/FormInput';
import {
  NameFieldsGroup,
  type NameFieldsErrorMap,
} from '../components/NameFieldsGroup';
import {PrimaryButton} from '../components/PrimaryButton';
import {ScreenTransitionEntry} from '../components/ReusableSplashScreen';
import {StackHeader, useHeaderMetrics} from '../components/ScreenHeaderBar';
import {useApp} from '../context/AppContext';
import {useAdaptiveKeyboardPadding} from '../hooks/useKeyboardInset';
import type {RootStackParamList} from '../navigation/types';
import {DEMO_SEED_CREDENTIALS, loginCaretaker} from '../services/firebase';
import {HeroFloatDepth, ValidationShakeView} from '../components/MotionPrimitives';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import {
  RADII,
  SPACING,
  TYPOGRAPHY,
  heroReveal,
  smoothFadeIn,
  smoothFadeOut,
  staggeredEntry,
} from '../theme/theme';
import {
  isValidEmail,
  isValidLinkCode,
  isValidPhone,
  splitFullName,
} from '../utils/validation';

type Props = NativeStackScreenProps<RootStackParamList, 'CaretakerLogin'>;

interface CaretakerLoginErrors extends NameFieldsErrorMap {
  phone?: string;
  email?: string;
  linkCode?: string;
  general?: string;
}

export function CaretakerLoginScreen({navigation}: Props) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(
    () => createStyles(colors, isDark),
    [colors, isDark],
  );
  const {setSessionAndPatient, isFirebaseLive, verifyLocationBeforeAuth} =
    useApp();
  const {contentTopPadding} = useHeaderMetrics();
  const {contentBottomPadding, onKeyboardContainerLayout} =
    useAdaptiveKeyboardPadding(SPACING.xxxl + 80);
  const scrollViewRef = useRef<ScrollView>(null);

  const scrollToField = (yOffset: number) => {
    setTimeout(() => {
      scrollViewRef.current?.scrollTo({
        y: Math.max(0, yOffset),
        animated: true,
      });
    }, 140);
  };

  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [linkCode, setLinkCode] = useState('');
  const [errors, setErrors] = useState<CaretakerLoginErrors>({});
  const [loading, setLoading] = useState(false);

  const clearFieldError = (field: keyof CaretakerLoginErrors) => {
    setErrors(prev => ({...prev, [field]: undefined, general: undefined}));
  };

  const fillDemo = () => {
    const split = splitFullName(DEMO_SEED_CREDENTIALS.caretakerName);
    setFirstName(split.firstName);
    setMiddleName(split.middleName);
    setLastName(split.lastName);
    setPhone(DEMO_SEED_CREDENTIALS.caretakerPhone);
    setEmail(DEMO_SEED_CREDENTIALS.caretakerEmail);
    setLinkCode(DEMO_SEED_CREDENTIALS.caretakerLinkCode);
    setErrors({});
  };

  const handleLogin = async () => {
    const nextErrors: CaretakerLoginErrors = {};

    if (!phone.trim()) {
      nextErrors.phone = 'Phone number is required.';
    } else if (!isValidPhone(phone)) {
      nextErrors.phone = 'Enter a valid phone number.';
    }

    if (!email.trim()) {
      nextErrors.email = 'Email is required.';
    } else if (!isValidEmail(email)) {
      nextErrors.email = 'Enter a valid email address.';
    }

    if (!linkCode.trim()) {
      nextErrors.linkCode = 'Patient Link Code is required.';
    } else if (!isValidLinkCode(linkCode)) {
      nextErrors.linkCode =
        'Enter a valid Patient Link Code from the patient account.';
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
      const {patient, session} = await loginCaretaker({
        firstName: firstName.trim(),
        middleName: middleName.trim(),
        lastName: lastName.trim(),
        phone,
        email,
        linkCode,
      });
      setSessionAndPatient(session, patient);
      navigation.reset({
        index: 0,
        routes: [{name: 'CaretakerHome'}],
      });
    } catch (err) {
      setErrors({
        general:
          err instanceof Error
            ? err.message
            : 'Unable to verify caregiver credentials.',
      });
    } finally {
      setLoading(false);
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

      <ScreenTransitionEntry duration={260} translateYStart={8} scaleStart={0.96}>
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
              <HeroFloatDepth amplitude={4} durationMs={3800}>
                <AppLogo
                  size={88}
                  borderWidth={2}
                  borderColor={colors.primaryAccent}
                />
              </HeroFloatDepth>
              <BrandWordmark
                size={42}
                lineHeight={48}
                strokeWeight={0.8}
                containerStyle={styles.brandNameWrap}
              />
            <Text style={styles.subtitle}>
              Login matches your registered phone number, email, and unique
              Patient Link Code (any name works).
            </Text>
          </Animated.View>

          <Animated.View entering={staggeredEntry(1)}>
            <NameFieldsGroup
              firstName={firstName}
              middleName={middleName}
              lastName={lastName}
              onChangeFirstName={v => {
                setFirstName(v);
                clearFieldError('firstName');
              }}
              onChangeMiddleName={setMiddleName}
              onChangeLastName={v => {
                setLastName(v);
                clearFieldError('lastName');
              }}
              errors={{
                firstName: errors.firstName,
                middleName: errors.middleName,
                lastName: errors.lastName,
              }}
              firstPlaceholder="e.g. Riya"
              lastPlaceholder="e.g. Mehta"
              testIdPrefix="caretaker-login"
            />

            <FormInput
              label="Phone Number"
              placeholder="Your registered phone number"
              value={phone}
              onFocus={() => scrollToField(280)}
              onChangeText={v => {
                setPhone(v);
                clearFieldError('phone');
              }}
              error={errors.phone}
              keyboardType="phone-pad"
              testID="caretaker-login-phone"
            />

            <FormInput
              label="Email"
              placeholder="Your registered email"
              value={email}
              onFocus={() => scrollToField(360)}
              onChangeText={v => {
                setEmail(v);
                clearFieldError('email');
              }}
              error={errors.email}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              testID="caretaker-login-email"
            />

            <FormInput
              label="Patient Link Code"
              placeholder="e.g. K7@mP2#x9"
              value={linkCode}
              onFocus={() => scrollToField(460)}
              onChangeText={v => {
                setLinkCode(v.replace(/\s/g, '').slice(0, 16));
                clearFieldError('linkCode');
              }}
              error={errors.linkCode}
              autoCapitalize="none"
              autoCorrect={false}
              testID="caretaker-login-code"
            />
          </Animated.View>

          <ValidationShakeView triggerKey={errors.general}>
            {errors.general ? (
              <Animated.Text
                entering={smoothFadeIn}
                exiting={smoothFadeOut}
                style={styles.generalErrorText}
                testID="caretaker-login-error">
                {errors.general}
              </Animated.Text>
            ) : null}
          </ValidationShakeView>

          <Animated.View entering={staggeredEntry(2)}>
            <PrimaryButton
              title="Verify & Login"
              variant="dark"
              loading={loading}
              onPress={handleLogin}
              style={styles.submitBtn}
              testID="caretaker-login-submit"
            />

            {!isFirebaseLive ? (
              <AnimatedPressable
                onPress={fillDemo}
                style={styles.demoHelper}
                testID="fill-demo-caretaker-btn">
                <Text style={styles.demoHelperText}>
                  Demo Mode — Tap to fill seed caregiver
                </Text>
              </AnimatedPressable>
            ) : null}
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>

      <StackHeader
        title="Caregiver Login"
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

const createStyles = (colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.canvas,
    },
    flex: {
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: SPACING.xl,
      paddingTop: SPACING.sm,
      paddingBottom: SPACING.xxxl,
    },
    brandBlock: {
      alignItems: 'center',
      marginBottom: SPACING.lg,
    },
    brandNameWrap: {
      marginTop: SPACING.md,
    },
    subtitle: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      textAlign: 'center',
      marginTop: SPACING.xs,
      maxWidth: 300,
    },
    generalErrorText: {
      ...TYPOGRAPHY.caption,
      fontSize: 12,
      color: colors.errorRed,
      marginBottom: SPACING.sm,
      marginLeft: 6,
    },
    submitBtn: {
      marginTop: SPACING.xs,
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
      color: colors.textPrimary,
      textAlign: 'center',
    },
  });

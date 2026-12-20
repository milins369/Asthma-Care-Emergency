import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {Calendar, Plus, Trash2} from 'lucide-react-native';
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
import {AerionDatePickerModal} from '../components/AerionDatePickerModal';
import {AmbientCanvasBackground} from '../components/AmbientCanvasBackground';
import {AmbientSurface} from '../components/AmbientSurface';
import {AnimatedPressable} from '../components/AnimatedPressable';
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
import {MAX_CARETAKERS, MIN_CARETAKERS} from '../data/constants';
import {useAdaptiveKeyboardPadding} from '../hooks/useKeyboardInset';
import type {RootStackParamList} from '../navigation/types';
import {
  checkPhoneAvailableForSignup,
  registerGooglePatient,
  registerPatient,
} from '../services/firebase';
import {ValidationShakeView} from '../components/MotionPrimitives';
import {
  RADII,
  SPACING,
  TYPOGRAPHY,
  fluidLayout,
  smoothFadeIn,
  smoothFadeOut,
  staggeredEntry,
} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import type {Caretaker} from '../types/models';
import {
  buildFullName,
  formatDisplayDate,
  generateId,
  isValidEmail,
  isValidPhone,
  splitFullName,
  toIsoDateString,
  validateCaretakersList,
} from '../utils/validation';

type Props = NativeStackScreenProps<RootStackParamList, 'PatientSignUp'>;

interface CaretakerDraft extends Caretaker {
  firstName: string;
  middleName: string;
  lastName: string;
}

function createEmptyCaretaker(): CaretakerDraft {
  return {
    id: generateId('ct'),
    fullName: '',
    firstName: '',
    middleName: '',
    lastName: '',
    phone: '',
    email: '',
  };
}

interface CaretakerErrorMap extends NameFieldsErrorMap {
  phone?: string;
  email?: string;
}

interface SignUpErrors extends NameFieldsErrorMap {
  phone?: string;
  email?: string;
  dob?: string;
  password?: string;
  confirmPassword?: string;
  caretakers?: Record<number, CaretakerErrorMap>;
  general?: string;
}

export function PatientSignUpScreen({navigation, route}: Props) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const {setSessionAndPatient, isFirebaseLive, verifyLocationBeforeAuth} =
    useApp();
  const {contentTopPadding} = useHeaderMetrics();
  const {contentBottomPadding, onKeyboardContainerLayout} =
    useAdaptiveKeyboardPadding(SPACING.xxxl);
  const scrollViewRef = useRef<ScrollView>(null);
  const googlePrefill = route.params?.googlePrefill;
  const isGoogleSignUp = Boolean(googlePrefill);

  const prefilledSplit = splitFullName(googlePrefill?.fullName ?? '');
  const [firstName, setFirstName] = useState(
    googlePrefill?.firstName ?? prefilledSplit.firstName,
  );
  const [middleName, setMiddleName] = useState(
    googlePrefill?.middleName ?? prefilledSplit.middleName,
  );
  const [lastName, setLastName] = useState(
    googlePrefill?.lastName ?? prefilledSplit.lastName,
  );
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(googlePrefill?.email ?? '');
  const [dobDate, setDobDate] = useState<Date | null>(null);
  const [showDobPicker, setShowDobPicker] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [caretakers, setCaretakers] = useState<CaretakerDraft[]>([]);

  const [errors, setErrors] = useState<SignUpErrors>({});
  const [submitting, setSubmitting] = useState(false);

  const dobIso = dobDate ? toIsoDateString(dobDate) : '';

  const clearPatientError = (field: keyof Omit<SignUpErrors, 'caretakers'>) => {
    setErrors(prev => ({...prev, [field]: undefined, general: undefined}));
  };

  const handleConfirmDob = (selected: Date) => {
    setDobDate(selected);
    clearPatientError('dob');
    setShowDobPicker(false);
  };

  const handleAddCaretaker = () => {
    if (caretakers.length >= MAX_CARETAKERS) {
      return;
    }
    setCaretakers(prev => [...prev, createEmptyCaretaker()]);
  };

  const handleRemoveCaretaker = (index: number) => {
    if (caretakers.length <= MIN_CARETAKERS) {
      return;
    }
    setCaretakers(prev => prev.filter((_, i) => i !== index));
    setErrors(prev => ({...prev, caretakers: undefined}));
  };

  const updateCaretakerField = (
    index: number,
    field: 'firstName' | 'middleName' | 'lastName' | 'phone' | 'email',
    value: string,
  ) => {
    setCaretakers(prev =>
      prev.map((item, i) => {
        if (i !== index) {
          return item;
        }
        const nextItem: CaretakerDraft = {...item, [field]: value};
        nextItem.fullName = buildFullName(nextItem);
        return nextItem;
      }),
    );
    setErrors(prev => {
      if (!prev.caretakers?.[index]) {
        return prev;
      }
      const nextCt = {...prev.caretakers};
      nextCt[index] = {...nextCt[index], [field]: undefined};
      return {...prev, caretakers: nextCt, general: undefined};
    });
  };

  const handlePasswordChange = (v: string) => {
    setPassword(v);
    setErrors(prev => ({
      ...prev,
      password: undefined,
      confirmPassword:
        confirmPassword && v !== confirmPassword
          ? 'Password and Confirm Password must match.'
          : undefined,
      general: undefined,
    }));
  };

  const handleConfirmPasswordChange = (v: string) => {
    setConfirmPassword(v);
    setErrors(prev => ({
      ...prev,
      confirmPassword:
        v && password !== v
          ? 'Password and Confirm Password must match.'
          : undefined,
      general: undefined,
    }));
  };

  const validateForm = (): SignUpErrors => {
    const next: SignUpErrors = {};

    if (!firstName.trim()) {
      next.firstName = 'First name is required.';
    }
    if (!phone.trim()) {
      next.phone = 'Phone number is required.';
    } else if (!isValidPhone(phone)) {
      next.phone = 'Enter a valid phone number.';
    }
    if (!email.trim()) {
      next.email = 'Email is required.';
    } else if (!isValidEmail(email)) {
      next.email = 'Enter a valid email address.';
    }
    if (!dobIso) {
      next.dob = 'Please select your Date of Birth.';
    }
    if (!isGoogleSignUp) {
      if (!password) {
        next.password = 'Password is required.';
      } else if (password.length < 6) {
        next.password = 'Password must be at least 6 characters.';
      }
      if (!confirmPassword) {
        next.confirmPassword = 'Please confirm your password.';
      } else if (password !== confirmPassword) {
        next.confirmPassword = 'Password and Confirm Password must match.';
      }
    }

    const ctErrors: Record<number, CaretakerErrorMap> = {};
    caretakers.forEach((c, idx) => {
      const entryErr: CaretakerErrorMap = {};
      if (!c.firstName.trim()) {
        entryErr.firstName = `Caregiver ${idx + 1} first name is required.`;
      }
      if (!c.phone.trim()) {
        entryErr.phone = `Caregiver ${idx + 1} phone is required.`;
      } else if (!isValidPhone(c.phone)) {
        entryErr.phone = 'Enter a valid phone number.';
      }
      if (!c.email.trim()) {
        entryErr.email = `Caregiver ${idx + 1} email is required.`;
      } else if (!isValidEmail(c.email)) {
        entryErr.email = 'Enter a valid email address.';
      }
      if (Object.keys(entryErr).length > 0) {
        ctErrors[idx] = entryErr;
      }
    });

    if (Object.keys(ctErrors).length > 0) {
      next.caretakers = ctErrors;
    } else if (caretakers.length > 0) {
      const listErr = validateCaretakersList(caretakers);
      if (listErr) {
        next.general = listErr;
      }
    }

    return next;
  };

  const handleSubmit = async () => {
    const nextErrors = validateForm();
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const locationReady = await verifyLocationBeforeAuth();
      if (!locationReady) {
        return;
      }

      if (isFirebaseLive) {
        try {
          const phoneAvailable = await checkPhoneAvailableForSignup(phone);
          if (!phoneAvailable) {
            setErrors({
              phone:
                'This phone number is already registered with another account.',
            });
            return;
          }
        } catch (checkErr) {
          if (
            checkErr instanceof Error &&
            /already|exists|registered/i.test(checkErr.message)
          ) {
            setErrors({phone: checkErr.message});
            return;
          }
        }
      }

      const preparedCaretakers: Caretaker[] = caretakers.map(c => ({
        id: c.id,
        firstName: c.firstName.trim(),
        middleName: c.middleName.trim(),
        lastName: c.lastName.trim(),
        fullName: buildFullName(c),
        phone: c.phone.trim(),
        email: c.email.trim().toLowerCase(),
      }));
      const fullName = buildFullName({firstName, middleName, lastName});
      const {patient, session} =
        isGoogleSignUp && googlePrefill
          ? await registerGooglePatient({
              authUid: googlePrefill.authUid,
              firstName,
              middleName,
              lastName,
              fullName,
              phone,
              email: googlePrefill.email || email,
              dob: dobIso,
              caretakers: preparedCaretakers,
            })
          : await registerPatient({
              firstName,
              middleName,
              lastName,
              fullName,
              phone,
              email,
              dob: dobIso,
              password,
              caretakers: preparedCaretakers,
            });
      setSessionAndPatient(session, patient);
      navigation.reset({
        index: 0,
        routes: [{name: 'CompleteProfile'}],
      });
    } catch (err) {
      setErrors({
        general:
          err instanceof Error ? err.message : 'Unable to create account.',
      });
    } finally {
      setSubmitting(false);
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

      <ScreenTransitionEntry duration={280} translateYStart={6} scaleStart={0.99}>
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
          <Animated.View entering={staggeredEntry(0)}>
            {isGoogleSignUp ? (
              <Text style={styles.heroTitle}>Complete Google Registration</Text>
            ) : (
              <View style={styles.heroBrandRow}>
                <Text style={styles.heroTitle}>Create your </Text>
                <BrandWordmark
                  inline
                  size={27}
                  lineHeight={33}
                  strokeWeight={0.75}
                  containerStyle={styles.heroInlineBrandWrap}
                />
                <Text style={styles.heroTitle}> profile</Text>
              </View>
            )}
            <Text style={styles.heroSubtitle}>
              {isGoogleSignUp
                ? 'Google account verified — complete your phone, DOB, and optional caregiver details below.'
                : 'Enter your details below and optionally link 0 to 4 caregivers.'}
            </Text>
          </Animated.View>

          <Animated.View entering={staggeredEntry(1)}>
            <Text style={styles.sectionTitle}>Patient Information</Text>

            <NameFieldsGroup
              firstName={firstName}
              middleName={middleName}
              lastName={lastName}
              onChangeFirstName={v => {
                setFirstName(v);
                clearPatientError('firstName');
              }}
              onChangeMiddleName={setMiddleName}
              onChangeLastName={v => {
                setLastName(v);
                clearPatientError('lastName');
              }}
              errors={{
                firstName: errors.firstName,
                middleName: errors.middleName,
                lastName: errors.lastName,
              }}
              testIdPrefix="signup"
            />

            <FormInput
              label="Phone Number"
              placeholder="e.g. +91 9876543210"
              value={phone}
              onChangeText={v => {
                setPhone(v);
                clearPatientError('phone');
              }}
              error={errors.phone}
              keyboardType="phone-pad"
              testID="signup-phone"
            />

            <FormInput
              label="Email"
              placeholder="e.g. aarav@example.com"
              value={email}
              editable={!isGoogleSignUp}
              onChangeText={v => {
                setEmail(v);
                clearPatientError('email');
              }}
              error={errors.email}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              testID="signup-email"
            />

            <View style={styles.dobWrapper}>
              <Text style={styles.dobLabel}>Date of Birth (YYYY-MM-DD)</Text>
              <AnimatedPressable
                onPress={() => setShowDobPicker(true)}
                style={[
                  styles.dobPill,
                  errors.dob && styles.dobPillError,
                ]}
                testID="signup-dob-button"
                accessibilityRole="button"
                accessibilityLabel="Select Date of Birth">
                <Text
                  style={[
                    styles.dobValue,
                    !dobIso && styles.dobPlaceholder,
                  ]}>
                  {dobIso ? formatDisplayDate(dobIso) : 'YYYY-MM-DD'}
                </Text>
                <Calendar size={18} color={colors.textSecondary} />
              </AnimatedPressable>
              {errors.dob ? (
                <Animated.Text
                  entering={smoothFadeIn}
                  exiting={smoothFadeOut}
                  style={styles.inlineErrorText}>
                  {errors.dob}
                </Animated.Text>
              ) : null}
            </View>

            {!isGoogleSignUp ? (
              <>
                <FormInput
                  label="Password"
                  placeholder="Minimum 6 characters"
                  value={password}
                  onChangeText={handlePasswordChange}
                  error={errors.password}
                  isPassword
                  autoCapitalize="none"
                  testID="signup-password"
                />

                <FormInput
                  label="Confirm Password"
                  placeholder="Re-enter your password"
                  value={confirmPassword}
                  onChangeText={handleConfirmPasswordChange}
                  error={errors.confirmPassword}
                  isPassword
                  autoCapitalize="none"
                  testID="signup-confirm-password"
                />
              </>
            ) : null}
          </Animated.View>

          <View style={styles.hairline} />

          {/* Caregiver Section */}
          <Animated.View
            entering={staggeredEntry(2)}
            style={styles.caretakerHeaderBlock}>
            <Text style={styles.sectionTitle}>
              Add Caregiver's Details (Optional)
            </Text>
            <Text style={styles.helperSubtitle}>
              (0 caregivers is completely okay, up to 4 max. Each caregiver
              receives their own unique Patient Link Code.)
            </Text>
          </Animated.View>

          {caretakers.map((caretaker, index) => {
            const ctErr = errors.caretakers?.[index];
            return (
              <Animated.View
                key={caretaker.id}
                entering={staggeredEntry(index)}
                layout={fluidLayout}
                style={styles.caretakerBlockWrap}
                testID={`signup-caretaker-card-${index + 1}`}>
                <AmbientSurface
                  backgroundColor="rgba(186, 186, 186, 0.08)"
                  borderRadius={RADII.squircle}
                  style={styles.caretakerSurface}>
                  <View style={styles.caretakerTop}>
                    <Text style={styles.caretakerSubheader}>
                      Caregiver {index + 1}
                    </Text>
                    <AnimatedPressable
                      onPress={() => handleRemoveCaretaker(index)}
                      style={styles.removePill}
                      testID={`remove-caretaker-${index + 1}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove Caregiver ${index + 1}`}>
                      <Trash2 size={14} color={isDark ? '#1A1D21' : colors.black} />
                      <Text style={styles.removeText}>Remove</Text>
                    </AnimatedPressable>
                  </View>

                  <NameFieldsGroup
                    firstName={caretaker.firstName}
                    middleName={caretaker.middleName}
                    lastName={caretaker.lastName}
                    onChangeFirstName={v =>
                      updateCaretakerField(index, 'firstName', v)
                    }
                    onChangeMiddleName={v =>
                      updateCaretakerField(index, 'middleName', v)
                    }
                    onChangeLastName={v =>
                      updateCaretakerField(index, 'lastName', v)
                    }
                    errors={{
                      firstName: ctErr?.firstName,
                      middleName: ctErr?.middleName,
                      lastName: ctErr?.lastName,
                    }}
                    firstPlaceholder="e.g. Riya"
                    lastPlaceholder="e.g. Mehta"
                    testIdPrefix={`caretaker-${index + 1}`}
                  />

                  <FormInput
                    label="Phone Number"
                    placeholder="Caregiver phone number"
                    value={caretaker.phone}
                    onChangeText={v => updateCaretakerField(index, 'phone', v)}
                    error={ctErr?.phone}
                    keyboardType="phone-pad"
                    testID={`caretaker-${index + 1}-phone`}
                  />

                  <FormInput
                    label="Email"
                    placeholder="Caregiver email address"
                    value={caretaker.email}
                    onChangeText={v => updateCaretakerField(index, 'email', v)}
                    error={ctErr?.email}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    testID={`caretaker-${index + 1}-email`}
                  />
                </AmbientSurface>
              </Animated.View>
            );
          })}

          {caretakers.length < MAX_CARETAKERS ? (
            <AnimatedPressable
              onPress={handleAddCaretaker}
              style={styles.addAnotherPill}
              testID="add-another-caretaker-btn">
              <Plus size={18} color={colors.black} />
              <Text style={styles.addAnotherText}>
                {caretakers.length === 0
                  ? 'Add Caregiver (Optional)'
                  : 'Add Another Caregiver'}
              </Text>
            </AnimatedPressable>
          ) : null}

          <ValidationShakeView triggerKey={errors.general}>
            {errors.general ? (
              <Animated.Text
                entering={smoothFadeIn}
                exiting={smoothFadeOut}
                style={styles.inlineErrorText}
                testID="signup-error-banner">
                {errors.general}
              </Animated.Text>
            ) : null}
          </ValidationShakeView>

          <PrimaryButton
            title="Create Account"
            variant="primary"
            loading={submitting}
            onPress={handleSubmit}
            style={styles.submitButton}
            testID="signup-submit-btn"
          />
          </ScrollView>
      </KeyboardAvoidingView>

      <StackHeader title="Sign Up" onBack={() => navigation.goBack()} />
      </ScreenTransitionEntry>

      <AerionDatePickerModal
        visible={showDobPicker}
        value={dobDate ?? new Date(2000, 0, 1)}
        title="Date of Birth"
        minimumDate={new Date(1910, 0, 1)}
        maximumDate={new Date()}
        onConfirm={handleConfirmDob}
        onClose={() => setShowDobPicker(false)}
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
  heroBrandRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  heroInlineBrandWrap: {
    alignSelf: 'center',
  },
  heroTitle: {
    ...TYPOGRAPHY.heroTitle,
    color: colors.textPrimary,
    fontSize: 27,
    lineHeight: 33,
  },
  heroSubtitle: {
    ...TYPOGRAPHY.body,
    color: colors.textSecondary,
    marginTop: SPACING.xs,
    marginBottom: SPACING.xxl,
  },
  sectionTitle: {
    ...TYPOGRAPHY.sectionTitle,
    color: colors.textPrimary,
    marginBottom: SPACING.md,
  },
  dobWrapper: {
    marginBottom: SPACING.lg,
  },
  dobLabel: {
    ...TYPOGRAPHY.label,
    color: colors.textSecondary,
    marginBottom: 6,
    marginLeft: 4,
  },
  dobPill: {
    minHeight: 52,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.tonalNeutral,
  },
  dobPillError: {
    backgroundColor: colors.errorSurface,
  },
  dobValue: {
    ...TYPOGRAPHY.body,
    color: colors.black,
  },
  dobPlaceholder: {
    color: colors.textMuted,
  },
  inlineErrorText: {
    ...TYPOGRAPHY.caption,
    fontSize: 12,
    color: colors.errorRed,
    marginTop: 5,
    marginLeft: 6,
    marginBottom: 4,
  },
  hairline: {
    height: 1,
    backgroundColor: colors.hairline,
    marginVertical: SPACING.xl,
  },
  caretakerHeaderBlock: {
    marginBottom: SPACING.lg,
  },
  helperSubtitle: {
    ...TYPOGRAPHY.caption,
    color: colors.textSecondary,
    marginTop: -SPACING.sm,
  },
  caretakerBlockWrap: {
    marginBottom: SPACING.lg,
  },
  caretakerSurface: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xs,
  },
  caretakerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  caretakerSubheader: {
    ...TYPOGRAPHY.cardTitle,
    color: colors.textPrimary,
    fontSize: 17,
  },
  removePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.warmAlert,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADII.full,
  },
  removeText: {
    ...TYPOGRAPHY.caption,
    color: colors.black,
  },
  addAnotherPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: RADII.full,
    paddingVertical: SPACING.md,
    marginBottom: SPACING.xl,
    backgroundColor: colors.tonalBlue,
  },
  addAnotherText: {
    ...TYPOGRAPHY.body,
    color: colors.black,
  },
  submitButton: {
    marginTop: SPACING.xs,
  },
});

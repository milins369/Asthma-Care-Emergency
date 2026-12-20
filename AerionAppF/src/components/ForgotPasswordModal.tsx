import {Calendar, CheckCircle2, KeyRound, X} from 'lucide-react-native';
import React, {useEffect, useRef, useState} from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import {
  resetPasswordWithDobVerification,
  verifyForgotPasswordWithDob,
} from '../services/firebase';
import {
  RADII,
  SHADOWS,
  SPACING,
  TYPOGRAPHY,
  smoothFadeIn,
  stepSlideEntry,
} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import {
  formatDisplayDate,
  isValidEmail,
  isValidPhone,
  toIsoDateString,
} from '../utils/validation';
import {AerionDatePickerModal} from './AerionDatePickerModal';
import {AnimatedPressable} from './AnimatedPressable';
import {FormInput} from './FormInput';
import {PopBadge, ValidationShakeView} from './MotionPrimitives';
import {PrimaryButton} from './PrimaryButton';
import {AnimatedPopupModal} from './TransitionModal';

export interface ForgotPasswordModalProps {
  visible: boolean;
  initialEmail?: string;
  initialPhone?: string;
  onSuccess?: (resetEmail: string) => void;
  onClose: () => void;
}

type ResetStep = 'verify' | 'password' | 'done';

/**
 * Password Reset flow verified directly against Firestore database records:
 * 1) Match Registered Email + Phone Number + Date of Birth (DOB)
 * 2) Set New Password & Confirm New Password
 */
export function ForgotPasswordModal({
  visible,
  initialEmail = '',
  initialPhone = '',
  onSuccess,
  onClose,
}: ForgotPasswordModalProps) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [step, setStep] = useState<ResetStep>('verify');
  const [email, setEmail] = useState(initialEmail);
  const [phone, setPhone] = useState(initialPhone);
  const [dobDate, setDobDate] = useState<Date | null>(null);
  const [showDobPicker, setShowDobPicker] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [loading, setLoading] = useState(false);

  const [emailErr, setEmailErr] = useState<string | undefined>();
  const [phoneErr, setPhoneErr] = useState<string | undefined>();
  const [dobErr, setDobErr] = useState<string | undefined>();
  const [passErr, setPassErr] = useState<string | undefined>();
  const [confirmErr, setConfirmErr] = useState<string | undefined>();
  const [generalErr, setGeneralErr] = useState<string | null>(null);

  const wasVisibleRef = useRef(false);

  useEffect(() => {
    if (visible && !wasVisibleRef.current) {
      setStep('verify');
      setEmail(initialEmail);
      setPhone(initialPhone);
      setDobDate(null);
      setShowDobPicker(false);
      setNewPassword('');
      setConfirmPassword('');
      setResetToken('');
      setLoading(false);
      setEmailErr(undefined);
      setPhoneErr(undefined);
      setDobErr(undefined);
      setPassErr(undefined);
      setConfirmErr(undefined);
      setGeneralErr(null);
    }
    wasVisibleRef.current = visible;
  }, [visible, initialEmail, initialPhone]);

  const dobIso = dobDate ? toIsoDateString(dobDate) : '';

  const handleVerifyIdentity = async () => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim();

    const nextEmailErr = isValidEmail(cleanEmail)
      ? undefined
      : 'Enter your registered email address.';
    const nextPhoneErr = isValidPhone(cleanPhone)
      ? undefined
      : 'Enter your registered phone number.';
    const nextDobErr = dobIso ? undefined : 'Select your registered Date of Birth.';

    setEmailErr(nextEmailErr);
    setPhoneErr(nextPhoneErr);
    setDobErr(nextDobErr);
    setGeneralErr(null);

    if (nextEmailErr || nextPhoneErr || nextDobErr) {
      return;
    }

    setLoading(true);
    try {
      const res = await verifyForgotPasswordWithDob({
        email: cleanEmail,
        phone: cleanPhone,
        dob: dobIso,
      });
      setResetToken(res.resetToken ?? '');
      setStep('password');
    } catch (err) {
      setGeneralErr(
        err instanceof Error
          ? err.message
          : 'Could not verify your details against our records.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSavePassword = async () => {
    const nextPassErr =
      newPassword.length >= 6
        ? undefined
        : 'Password must be at least 6 characters.';
    const nextConfirmErr =
      confirmPassword.length === 0
        ? 'Confirm your new password.'
        : confirmPassword !== newPassword
          ? 'Passwords do not match.'
          : undefined;
    setPassErr(nextPassErr);
    setConfirmErr(nextConfirmErr);
    setGeneralErr(null);
    if (nextPassErr || nextConfirmErr) {
      return;
    }

    setLoading(true);
    try {
      const normalized = email.trim().toLowerCase();
      await resetPasswordWithDobVerification({
        email: normalized,
        phone: phone.trim(),
        dob: dobIso,
        newPassword,
        resetToken,
      });
      setStep('done');
    } catch (err) {
      setGeneralErr(
        err instanceof Error
          ? err.message
          : 'Failed to update password. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <AnimatedPopupModal
        visible={visible && !showDobPicker}
        contentWrapperStyle={styles.keyboardWrap}
        onRequestClose={() => {
          if (!loading) {
            onClose();
          }
        }}
        onBackdropPress={() => {
          if (!loading) {
            onClose();
          }
        }}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.keyboardWrap}>
          <ScrollView
            contentContainerStyle={styles.scrollCenter}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}>
            <View style={styles.card}>
              <View style={styles.headerRow}>
                <PopBadge activeKey={step}>
                  <View
                    style={[
                      styles.iconOrb,
                      step === 'done' && styles.iconOrbSuccess,
                    ]}>
                    {step === 'done' ? (
                      <CheckCircle2 size={24} color="#2E7D32" />
                    ) : (
                      <KeyRound size={22} color={colors.black} />
                    )}
                  </View>
                </PopBadge>
                <AnimatedPressable
                  onPress={onClose}
                  disabled={loading}
                  style={styles.closeBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Close password reset">
                  <X size={18} color={colors.black} />
                </AnimatedPressable>
              </View>

                {step === 'verify' ? (
                  <Animated.View key="verify" entering={smoothFadeIn}>
                    <Text style={styles.title}>Forgot Password?</Text>

                    <FormInput
                      label="Registered Email"
                      placeholder="patient@example.com"
                      keyboardType="email-address"
                      autoCapitalize="none"
                      value={email}
                      onChangeText={t => {
                        setEmail(t);
                        setEmailErr(undefined);
                        setGeneralErr(null);
                      }}
                      error={emailErr}
                      editable={!loading}
                    />

                    <FormInput
                      label="Registered Phone Number"
                      placeholder="+91 98765 43210"
                      keyboardType="phone-pad"
                      value={phone}
                      onChangeText={t => {
                        setPhone(t);
                        setPhoneErr(undefined);
                        setGeneralErr(null);
                      }}
                      error={phoneErr}
                      editable={!loading}
                    />

                    <View style={styles.dobWrapper}>
                      <Text style={styles.dobLabel}>
                        Date of Birth (YYYY-MM-DD)
                      </Text>
                      <ValidationShakeView triggerKey={dobErr ?? null}>
                        <AnimatedPressable
                          onPress={() => {
                            if (!loading) {
                              setShowDobPicker(true);
                            }
                          }}
                          style={[
                            styles.dobPill,
                            dobErr && styles.dobPillError,
                          ]}
                          testID="forgot-password-dob-btn">
                          <Text
                            style={[
                              styles.dobValue,
                              !dobIso && styles.dobPlaceholder,
                            ]}>
                            {dobIso ? formatDisplayDate(dobIso) : 'YYYY-MM-DD'}
                          </Text>
                          <Calendar size={18} color={colors.textSecondary} />
                        </AnimatedPressable>
                      </ValidationShakeView>
                      {dobErr ? (
                        <Animated.Text
                          entering={smoothFadeIn}
                          style={styles.dobErrorText}>
                          {dobErr}
                        </Animated.Text>
                      ) : null}
                    </View>

                    {generalErr ? (
                      <ValidationShakeView triggerKey={generalErr}>
                        <Animated.Text
                          entering={smoothFadeIn}
                          style={styles.generalError}>
                          {generalErr}
                        </Animated.Text>
                      </ValidationShakeView>
                    ) : null}

                    <View style={styles.actionRow}>
                      <PrimaryButton
                        title="Cancel"
                        variant="secondary"
                        disabled={loading}
                        onPress={onClose}
                        style={styles.actionBtn}
                      />
                      <PrimaryButton
                        title="Verify Details"
                        variant="primary"
                        loading={loading}
                        onPress={handleVerifyIdentity}
                        style={styles.actionBtn}
                      />
                    </View>
                  </Animated.View>
                ) : null}

                {step === 'password' ? (
                  <Animated.View key="password" entering={stepSlideEntry(1)}>
                    <Text style={styles.title}>Set New Password</Text>

                    <FormInput
                      label="New Password"
                      placeholder="Min. 6 characters"
                      isPassword
                      value={newPassword}
                      onChangeText={t => {
                        setNewPassword(t);
                        setPassErr(undefined);
                        setGeneralErr(null);
                      }}
                      error={passErr}
                      editable={!loading}
                    />

                    <FormInput
                      label="Confirm New Password"
                      placeholder="Re-enter new password"
                      isPassword
                      value={confirmPassword}
                      onChangeText={t => {
                        setConfirmPassword(t);
                        setConfirmErr(undefined);
                        setGeneralErr(null);
                      }}
                      error={confirmErr}
                      editable={!loading}
                    />

                    {generalErr ? (
                      <ValidationShakeView triggerKey={generalErr}>
                        <Animated.Text
                          entering={smoothFadeIn}
                          style={styles.generalError}>
                          {generalErr}
                        </Animated.Text>
                      </ValidationShakeView>
                    ) : null}

                    <View style={styles.actionRow}>
                      <PrimaryButton
                        title="Back"
                        variant="secondary"
                        disabled={loading}
                        onPress={() => {
                          setStep('verify');
                          setGeneralErr(null);
                        }}
                        style={styles.actionBtn}
                      />
                      <PrimaryButton
                        title="Save Password"
                        variant="primary"
                        loading={loading}
                        onPress={handleSavePassword}
                        style={styles.actionBtn}
                      />
                    </View>
                  </Animated.View>
                ) : null}

                {step === 'done' ? (
                  <Animated.View key="done" entering={stepSlideEntry(1)}>
                    <Text style={styles.title}>Password Updated</Text>
                    <Text style={styles.subtitle}>
                      Your password has been updated securely. You can now use
                      your new password to sign in or confirm changes.
                    </Text>
                    <PrimaryButton
                      title="Done"
                      variant="primary"
                      onPress={() => {
                        const normalized = email.trim().toLowerCase();
                        onSuccess?.(normalized);
                        onClose();
                      }}
                    />
                  </Animated.View>
                ) : null}
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
      </AnimatedPopupModal>

      <AerionDatePickerModal
        visible={visible && showDobPicker}
        value={dobDate ?? new Date(2000, 0, 1)}
        title="Date of Birth"
        minimumDate={new Date(1910, 0, 1)}
        maximumDate={new Date()}
        onConfirm={selected => {
          setDobDate(selected);
          setDobErr(undefined);
          setGeneralErr(null);
          setShowDobPicker(false);
        }}
        onClose={() => setShowDobPicker(false)}
      />
    </>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  keyboardWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  scrollCenter: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  card: {
    backgroundColor: isDark ? colors.surface3 : 'rgba(255, 255, 255, 0.95)',
    borderWidth: 1,
    borderColor: isDark ? colors.modalBorderSubtle : 'rgba(168, 207, 240, 0.45)',
    borderRadius: RADII.xl,
    padding: SPACING.xl,
    ...(isDark ? {} : SHADOWS.elevated),
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  iconOrb: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.tonalBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconOrbSuccess: {
    backgroundColor: '#E8F5E9',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.tonalNeutral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...TYPOGRAPHY.sectionTitle,
    color: colors.textPrimary,
    fontSize: 21,
    marginBottom: SPACING.md,
  },
  subtitle: {
    ...TYPOGRAPHY.body,
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
    marginBottom: SPACING.lg,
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
  dobErrorText: {
    ...TYPOGRAPHY.caption,
    fontSize: 12,
    color: colors.errorRed,
    marginTop: 5,
    marginLeft: 6,
  },
  generalError: {
    ...TYPOGRAPHY.caption,
    color: colors.errorRed,
    marginBottom: SPACING.md,
  },
  actionRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  actionBtn: {
    flex: 1,
    minHeight: 48,
  },
});

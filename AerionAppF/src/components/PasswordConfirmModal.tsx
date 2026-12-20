import {Lock, ShieldCheck, X} from 'lucide-react-native';
import React, {useEffect, useState} from 'react';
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
  setPasswordForCurrentGoogleUser,
  verifyCurrentUserPassword,
} from '../services/firebase';
import {
  RADII,
  SHADOWS,
  SPACING,
  TYPOGRAPHY,
  smoothFadeIn,
} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import {AnimatedPressable} from './AnimatedPressable';
import {FormInput} from './FormInput';
import {PopBadge, ValidationShakeView} from './MotionPrimitives';
import {PrimaryButton} from './PrimaryButton';
import {AnimatedPopupModal} from './TransitionModal';

export interface PasswordConfirmModalProps {
  visible: boolean;
  /** False when the user signed in purely with Google and hasn't linked a password yet. */
  hasPasswordProvider: boolean;
  title?: string;
  subtitle?: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirmed: () => void | Promise<void>;
  onForgotPassword: () => void;
  onClose: () => void;
}

/**
 * Prompts the patient for their account password (with a Forgot Password option)
 * before saving profile changes or deleting caretakers.
 */
export function PasswordConfirmModal({
  visible,
  hasPasswordProvider,
  title,
  subtitle,
  confirmLabel,
  destructive = false,
  onConfirmed,
  onForgotPassword,
  onClose,
}: PasswordConfirmModalProps) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordErr, setPasswordErr] = useState<string | undefined>();
  const [confirmErr, setConfirmErr] = useState<string | undefined>();
  const [generalErr, setGeneralErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) {
      return;
    }
    setPassword('');
    setConfirmPassword('');
    setPasswordErr(undefined);
    setConfirmErr(undefined);
    setGeneralErr(null);
    setLoading(false);
  }, [visible]);

  const handleConfirm = async () => {
    setPasswordErr(undefined);
    setConfirmErr(undefined);
    setGeneralErr(null);

    if (hasPasswordProvider) {
      if (!password) {
        setPasswordErr('Enter your current password to save changes.');
        return;
      }
    } else {
      if (password.length < 6) {
        setPasswordErr('Set a password (at least 6 characters).');
        return;
      }
      if (confirmPassword !== password) {
        setConfirmErr('Passwords do not match.');
        return;
      }
    }

    setLoading(true);
    try {
      if (hasPasswordProvider) {
        await verifyCurrentUserPassword(password);
      } else {
        await setPasswordForCurrentGoogleUser(password);
      }
      await onConfirmed();
    } catch (err) {
      setGeneralErr(
        err instanceof Error
          ? err.message
          : 'Password verification failed. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatedPopupModal
      visible={visible}
      tintTone={destructive ? 'emergency' : 'neutral'}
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
              <PopBadge activeKey={visible}>
                <View
                  style={[
                    styles.iconOrb,
                    destructive && styles.iconOrbDanger,
                  ]}>
                  {hasPasswordProvider ? (
                    <Lock
                      size={22}
                      color={destructive ? colors.emergencyRed : colors.black}
                    />
                  ) : (
                    <ShieldCheck
                      size={22}
                      color={destructive ? colors.emergencyRed : colors.black}
                    />
                  )}
                </View>
              </PopBadge>
              <AnimatedPressable
                onPress={onClose}
                disabled={loading}
                style={styles.closeBtn}
                accessibilityRole="button"
                accessibilityLabel="Close password confirmation">
                <X size={18} color={colors.black} />
              </AnimatedPressable>
            </View>

              <Text style={styles.title}>
                {hasPasswordProvider
                  ? title ?? 'Confirm Your Password'
                  : 'Create Profile Lock Password'}
              </Text>
              {hasPasswordProvider && subtitle ? (
                <Text style={styles.subtitle}>{subtitle}</Text>
              ) : !hasPasswordProvider ? (
                <Text style={styles.subtitle}>
                  You signed in with Google without a password. Set a password
                  now to confirm database changes.
                </Text>
              ) : null}

              <FormInput
                label={hasPasswordProvider ? 'Password' : 'New Password'}
                placeholder="Enter password"
                isPassword
                value={password}
                onChangeText={t => {
                  setPassword(t);
                  setPasswordErr(undefined);
                  setGeneralErr(null);
                }}
                error={passwordErr}
                editable={!loading}
              />

              {!hasPasswordProvider ? (
                <FormInput
                  label="Confirm Password"
                  placeholder="Re-enter password"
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
              ) : null}

              {hasPasswordProvider ? (
                <AnimatedPressable
                  onPress={onForgotPassword}
                  disabled={loading}
                  style={styles.forgotLink}>
                  <Text style={styles.forgotLinkText}>Forgot Password?</Text>
                </AnimatedPressable>
              ) : null}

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
                  title={
                    confirmLabel ??
                    (hasPasswordProvider ? 'Confirm & Save' : 'Set & Save')
                  }
                  variant={destructive ? 'danger' : 'primary'}
                  loading={loading}
                  onPress={handleConfirm}
                  style={styles.actionBtn}
                />
              </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </AnimatedPopupModal>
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
  iconOrbDanger: {
    backgroundColor: colors.emergencyRedSoft,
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
  forgotLink: {
    alignSelf: 'flex-end',
    marginTop: -SPACING.xs,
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
  generalError: {
    ...TYPOGRAPHY.caption,
    color: colors.errorRed,
    marginBottom: SPACING.md,
  },
  actionRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  actionBtn: {
    flex: 1,
    minHeight: 48,
  },
});

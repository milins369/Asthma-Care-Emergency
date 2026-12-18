import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {COLORS, RADII, SPACING, TYPOGRAPHY} from '../theme/theme';
import {AnimatedPressable, type PressTransitionRole} from './AnimatedPressable';

export type ButtonVariant =
  | 'primary'
  | 'dark'
  | 'secondary'
  | 'alert'
  | 'danger';

export interface PrimaryButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  preventDoubleTap?: boolean;
  transitionRole?: PressTransitionRole;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function PrimaryButton({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  preventDoubleTap = true,
  transitionRole = 'none',
  style,
  testID,
}: PrimaryButtonProps) {
  const isDisabled = disabled || loading;

  const containerVariantStyle =
    variant === 'dark'
      ? styles.darkContainer
      : variant === 'secondary'
        ? styles.secondaryContainer
        : variant === 'danger'
          ? styles.dangerContainer
          : variant === 'alert'
            ? styles.alertContainer
            : styles.primaryContainer;

  const textColor =
    variant === 'dark' || variant === 'danger' ? COLORS.white : COLORS.black;
  const isPrimaryAction = variant !== 'secondary';

  return (
    <AnimatedPressable
      testID={testID}
      disabled={isDisabled}
      preventDoubleTap={preventDoubleTap}
      transitionRole={transitionRole}
      onPress={onPress}
      style={[
        styles.base,
        containerVariantStyle,
        isDisabled && styles.disabled,
        style,
      ]}
      accessibilityRole="button"
      accessibilityLabel={title}>
      {loading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : (
        <Text
          style={[
            isPrimaryAction ? styles.primaryLabel : styles.secondaryLabel,
            {color: textColor},
          ]}>
          {title}
        </Text>
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 54,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md,
  },
  primaryContainer: {
    backgroundColor: COLORS.primaryAccent,
  },
  darkContainer: {
    backgroundColor: COLORS.black,
  },
  secondaryContainer: {
    backgroundColor: COLORS.tonalNeutral,
  },
  alertContainer: {
    backgroundColor: COLORS.warmAlert,
  },
  dangerContainer: {
    backgroundColor: COLORS.emergencyRed,
  },
  disabled: {
    opacity: 0.48,
  },
  primaryLabel: {
    ...TYPOGRAPHY.primaryButton,
    lineHeight: 19,
    includeFontPadding: false,
    textAlign: 'center',
    textAlignVertical: 'center',
  },
  secondaryLabel: {
    ...TYPOGRAPHY.button,
    lineHeight: 19,
    includeFontPadding: false,
    textAlign: 'center',
    textAlignVertical: 'center',
  },
});

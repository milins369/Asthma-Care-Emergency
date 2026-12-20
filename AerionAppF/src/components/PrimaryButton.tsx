import React, {useMemo} from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated from 'react-native-reanimated';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import {RADII, SPACING, TYPOGRAPHY, smoothFadeIn} from '../theme/theme';
import {AnimatedPressable} from './AnimatedPressable';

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
  compact?: boolean;
  preventDoubleTap?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function PrimaryButton({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  compact = false,
  preventDoubleTap = true,
  style,
  testID,
}: PrimaryButtonProps) {
  const {colors, isDark} = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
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
    variant === 'dark'
      ? isDark
        ? colors.ctaText
        : '#FFFFFF'
      : variant === 'danger'
        ? colors.emergencyOnFill
        : variant === 'primary'
          ? isDark
            ? colors.ctaText
            : '#000000'
          : variant === 'alert'
            ? '#121417'
            : colors.textPrimary;
  const isPrimaryAction = variant !== 'secondary';

  return (
    <AnimatedPressable
      testID={testID}
      disabled={isDisabled}
      preventDoubleTap={preventDoubleTap}
      onPress={onPress}
      style={[
        styles.base,
        compact && styles.baseCompact,
        containerVariantStyle,
        isDisabled && styles.disabled,
        style,
      ]}
      accessibilityRole="button"
      accessibilityLabel={title}>
      {loading ? (
        <Animated.View entering={smoothFadeIn}>
          <ActivityIndicator size="small" color={textColor} />
        </Animated.View>
      ) : (
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.85}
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

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    base: {
      minHeight: 54,
      borderRadius: RADII.full,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: SPACING.xl,
      paddingVertical: SPACING.md,
    },
    baseCompact: {
      minHeight: 46,
      paddingVertical: SPACING.sm + 2,
    },
    primaryContainer: {
      backgroundColor: isDark ? colors.ctaBg : colors.primaryAccent,
    },
    darkContainer: {
      backgroundColor: isDark ? colors.primaryAccent : '#000000',
    },
    secondaryContainer: {
      backgroundColor: colors.tonalNeutral,
    },
    alertContainer: {
      backgroundColor: colors.warmAlert,
    },
    dangerContainer: {
      backgroundColor: colors.emergencyRed,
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

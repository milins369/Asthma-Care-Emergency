import {Eye, EyeOff} from 'lucide-react-native';
import React, {useState} from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type TextInputProps,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  COLORS,
  MOTION,
  RADII,
  SPACING,
  TYPOGRAPHY,
  smoothFadeIn,
} from '../theme/theme';

export interface FormInputProps extends TextInputProps {
  label: string;
  error?: string;
  helperText?: string;
  isPassword?: boolean;
  rightAdornment?: React.ReactNode;
}

/**
 * Borderless soft-tinted fluid pill/squircle input with animated #A8CFF0 focus highlight
 * and clean small red inline validation text underneath.
 */
export function FormInput({
  label,
  error,
  helperText,
  isPassword = false,
  rightAdornment,
  style,
  editable = true,
  ...rest
}: FormInputProps) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(isPassword);
  const focusProgress = useSharedValue(0);

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{scaleX: error ? 1 : focusProgress.value}],
    opacity: error ? 1 : focusProgress.value,
  }));

  const pillBackground = error
    ? COLORS.errorSurface
    : !editable
      ? 'rgba(186, 186, 186, 0.09)'
      : focused
        ? COLORS.tonalBlue
        : COLORS.tonalNeutral;

  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.pillContainer, {backgroundColor: pillBackground}]}>
        <View style={styles.inputRow}>
          <TextInput
            {...rest}
            editable={editable}
            secureTextEntry={isPassword ? hidden : rest.secureTextEntry}
            placeholderTextColor={COLORS.textMuted}
            onFocus={e => {
              setFocused(true);
              focusProgress.value = withSpring(1, MOTION.snappySpring);
              rest.onFocus?.(e);
            }}
            onBlur={e => {
              setFocused(false);
              focusProgress.value = withTiming(0, {duration: 180});
              rest.onBlur?.(e);
            }}
            style={[styles.input, style]}
          />
          {isPassword ? (
            <TouchableOpacity
              onPress={() => setHidden(prev => !prev)}
              style={styles.toggleBtn}
              hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
              accessibilityRole="button"
              accessibilityLabel={hidden ? 'Show password' : 'Hide password'}>
              {hidden ? (
                <Eye size={18} color={COLORS.textSecondary} />
              ) : (
                <EyeOff size={18} color={COLORS.textSecondary} />
              )}
            </TouchableOpacity>
          ) : null}
          {rightAdornment}
        </View>
        <Animated.View
          style={[
            styles.focusLine,
            error ? styles.errorLine : styles.accentLine,
            indicatorStyle,
          ]}
        />
      </View>

      {error ? (
        <Animated.Text entering={smoothFadeIn} style={styles.errorText}>
          {error}
        </Animated.Text>
      ) : helperText ? (
        <Text style={styles.helperText}>{helperText}</Text>
      ) : null}
    </View>
  );
}

export const FluidInput = FormInput;

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: SPACING.lg,
  },
  label: {
    ...TYPOGRAPHY.label,
    color: COLORS.textSecondary,
    marginBottom: SPACING.xs + 2,
    marginLeft: 4,
  },
  pillContainer: {
    borderRadius: RADII.md,
    overflow: 'hidden',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    minHeight: 52,
  },
  input: {
    ...TYPOGRAPHY.body,
    flex: 1,
    color: COLORS.black,
    paddingVertical: SPACING.sm,
  },
  toggleBtn: {
    paddingLeft: SPACING.sm,
    justifyContent: 'center',
  },
  focusLine: {
    height: 2.5,
    width: '100%',
  },
  accentLine: {
    backgroundColor: COLORS.primaryAccent,
  },
  errorLine: {
    backgroundColor: COLORS.errorRed,
  },
  errorText: {
    ...TYPOGRAPHY.caption,
    fontSize: 12,
    color: COLORS.errorRed,
    marginTop: 5,
    marginLeft: 6,
  },
  helperText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textMuted,
    marginTop: 5,
    marginLeft: 6,
  },
});

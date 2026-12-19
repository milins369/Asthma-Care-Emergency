import {Eye, EyeOff} from 'lucide-react-native';
import React, {useState} from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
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
  FONT_FAMILIES,
  MOTION,
  RADII,
  SPACING,
  TYPOGRAPHY,
  smoothFadeIn,
  smoothFadeOut,
  useReducedMotion,
} from '../theme/theme';
import {AnimatedPressable} from './AnimatedPressable';
import {PopBadge, ValidationShakeView} from './MotionPrimitives';

export interface FormInputProps extends TextInputProps {
  label: string;
  error?: string;
  helperText?: string;
  isPassword?: boolean;
  compact?: boolean;
  boldLabel?: boolean;
  rightAdornment?: React.ReactNode;
}

/**
 * Borderless soft-tinted fluid pill/squircle input with animated #A8CFF0 focus highlight,
 * tactile eye reveal button, validation micro-shake, and clean inline error transitions.
 */
export function FormInput({
  label,
  error,
  helperText,
  isPassword = false,
  compact = false,
  boldLabel = false,
  rightAdornment,
  style,
  editable = true,
  ...rest
}: FormInputProps) {
  const reduceMotion = useReducedMotion();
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
    <View style={[styles.wrapper, compact && styles.wrapperCompact]}>
      <Text
        style={[
          styles.label,
          compact && styles.labelCompact,
          boldLabel && styles.labelBold,
          focused && styles.labelFocused,
        ]}>
        {label}
      </Text>
      <ValidationShakeView triggerKey={error ?? null}>
        <View style={[styles.pillContainer, {backgroundColor: pillBackground}]}>
          <View style={[styles.inputRow, compact && styles.inputRowCompact]}>
            <TextInput
              {...rest}
              editable={editable}
              secureTextEntry={isPassword ? hidden : rest.secureTextEntry}
              placeholderTextColor={COLORS.textMuted}
              onFocus={e => {
                setFocused(true);
                focusProgress.value = reduceMotion
                  ? 1
                  : withSpring(1, MOTION.snappySpring);
                rest.onFocus?.(e);
              }}
              onBlur={e => {
                setFocused(false);
                focusProgress.value = reduceMotion
                  ? 0
                  : withTiming(0, {duration: 180});
                rest.onBlur?.(e);
              }}
              style={[styles.input, compact && styles.inputCompact, style]}
            />
            {isPassword ? (
              <AnimatedPressable
                onPress={() => setHidden(prev => !prev)}
                scaleTo={0.86}
                hoverScaleTo={1.08}
                style={styles.toggleBtn}
                hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
                accessibilityRole="button"
                accessibilityLabel={hidden ? 'Show password' : 'Hide password'}>
                <PopBadge activeKey={hidden ? 'hidden' : 'visible'}>
                  {hidden ? (
                    <Eye size={18} color={COLORS.textSecondary} />
                  ) : (
                    <EyeOff size={18} color={COLORS.textSecondary} />
                  )}
                </PopBadge>
              </AnimatedPressable>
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
      </ValidationShakeView>

      {error ? (
        <Animated.Text
          entering={smoothFadeIn}
          exiting={smoothFadeOut}
          style={styles.errorText}>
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
  wrapperCompact: {
    marginBottom: SPACING.sm,
  },
  label: {
    ...TYPOGRAPHY.label,
    color: COLORS.textSecondary,
    marginBottom: SPACING.xs + 2,
    marginLeft: 4,
  },
  labelCompact: {
    marginBottom: 4,
  },
  labelBold: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 14.5,
    color: COLORS.black,
  },
  labelFocused: {
    color: COLORS.black,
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
  inputRowCompact: {
    minHeight: 44,
    paddingHorizontal: SPACING.md + 4,
  },
  input: {
    ...TYPOGRAPHY.body,
    flex: 1,
    color: COLORS.black,
    paddingVertical: SPACING.sm,
  },
  inputCompact: {
    paddingVertical: 7,
    fontSize: 16,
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

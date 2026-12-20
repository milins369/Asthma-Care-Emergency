import React, {useMemo} from 'react';
import {ActivityIndicator, StyleSheet, Text, View} from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, {Path} from 'react-native-svg';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import {RADII, SPACING, TYPOGRAPHY, smoothFadeIn} from '../theme/theme';
import {AnimatedPressable} from './AnimatedPressable';

export interface GoogleContinueButtonProps {
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  testID?: string;
}

function GoogleBrandMark() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" accessibilityLabel="Google logo">
      <Path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <Path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <Path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <Path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </Svg>
  );
}

export function GoogleContinueButton({
  onPress,
  loading = false,
  disabled = false,
  testID = 'google-continue-btn',
}: GoogleContinueButtonProps) {
  const {colors, isDark} = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const isDisabled = disabled || loading;

  return (
    <AnimatedPressable
      onPress={onPress}
      disabled={isDisabled}
      preventDoubleTap
      scaleTo={0.97}
      style={[styles.button, isDisabled && styles.disabled]}
      accessibilityRole="button"
      accessibilityLabel="Continue with Google"
      testID={testID}>
      {loading ? (
        <Animated.View entering={smoothFadeIn}>
          <ActivityIndicator size="small" color={colors.textPrimary} />
        </Animated.View>
      ) : (
        <View style={styles.innerRow}>
          <GoogleBrandMark />
          <Text style={styles.label}>Continue with Google</Text>
        </View>
      )}
    </AnimatedPressable>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    button: {
      minHeight: 54,
      borderRadius: RADII.full,
      backgroundColor: isDark ? colors.surface1 : '#FFFFFF',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.14)' : colors.hairline,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: SPACING.xl,
    },
    disabled: {
      opacity: 0.65,
    },
    innerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.sm + 2,
    },
    label: {
      ...TYPOGRAPHY.primaryButton,
      color: colors.textPrimary,
    },
  });

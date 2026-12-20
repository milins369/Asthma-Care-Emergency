import {Check} from 'lucide-react-native';
import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import Animated from 'react-native-reanimated';
import {
  FONT_FAMILIES,
  RADII,
  SPACING,
  TYPOGRAPHY,
  zoomPopEntry,
} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import {AnimatedPressable} from './AnimatedPressable';
import {PopBadge} from './MotionPrimitives';

export interface CheckboxRowProps {
  label: string;
  checked: boolean;
  onPress: () => void;
  radio?: boolean;
  testID?: string;
}

/**
 * Borderless soft-tinted pill row replacing rigid boxed checkboxes,
 * with crisp indicator spring pop and tactile hover/press feedback.
 */
export function CheckboxRow({
  label,
  checked,
  onPress,
  radio = false,
  testID,
}: CheckboxRowProps) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  return (
    <AnimatedPressable
      testID={testID}
      onPress={onPress}
      scaleTo={0.97}
      style={[
        styles.row,
        checked ? styles.rowChecked : styles.rowUnchecked,
      ]}
      accessibilityRole={radio ? 'radio' : 'checkbox'}
      accessibilityState={{checked}}>
      <PopBadge activeKey={checked}>
        <View
          style={[
            styles.dotIndicator,
            radio ? styles.radioRing : styles.checkPill,
            checked ? styles.indicatorActive : styles.indicatorIdle,
          ]}>
          {checked ? (
            radio ? (
              <Animated.View
                entering={zoomPopEntry(0)}
                style={styles.radioDot}
              />
            ) : (
              <Animated.View entering={zoomPopEntry(0)}>
                <Check size={13} color={isDark ? '#1A1D21' : colors.white} strokeWidth={2.8} />
              </Animated.View>
            )
          ) : null}
        </View>
      </PopBadge>
      <Text style={[styles.label, checked && styles.labelChecked]}>
        {label}
      </Text>
    </AnimatedPressable>
  );
}

export interface TriggerPillChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}

/**
 * Fluid tactile selectable pill chip for triggers & multi-select tags.
 */
export function TriggerPillChip({
  label,
  selected,
  onPress,
  testID,
}: TriggerPillChipProps) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  return (
    <PopBadge activeKey={selected}>
      <AnimatedPressable
        testID={testID}
        onPress={onPress}
        scaleTo={0.93}
        hoverScaleTo={1.03}
        style={[
          styles.chip,
          selected ? styles.chipSelected : styles.chipIdle,
        ]}
        accessibilityRole="checkbox"
        accessibilityState={{checked: selected}}>
        {selected ? (
          <Animated.View entering={zoomPopEntry(0)} style={styles.chipCheckDot}>
            <Check size={11} color={isDark ? '#1A1D21' : colors.white} strokeWidth={2.8} />
          </Animated.View>
        ) : null}
        <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
          {label}
        </Text>
      </AnimatedPressable>
    </PopBadge>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.lg,
    marginBottom: SPACING.sm,
  },
  rowChecked: {
    backgroundColor: colors.tonalBlue,
  },
  rowUnchecked: {
    backgroundColor: colors.tonalNeutral,
  },
  dotIndicator: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: SPACING.md,
  },
  checkPill: {
    borderRadius: 11,
  },
  radioRing: {
    borderRadius: 11,
  },
  indicatorActive: {
    backgroundColor: colors.black,
  },
  indicatorIdle: {
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
  },
  radioDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.white,
  },
  label: {
    ...TYPOGRAPHY.body,
    color: colors.textSecondary,
    flex: 1,
  },
  labelChecked: {
    fontFamily: FONT_FAMILIES.title,
    color: colors.black,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 38,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADII.full,
  },
  chipIdle: {
    backgroundColor: colors.tonalNeutral,
  },
  chipSelected: {
    backgroundColor: colors.primaryAccent,
  },
  chipCheckDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: isDark ? '#1A1D21' : colors.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: {
    ...TYPOGRAPHY.label,
    lineHeight: 16,
    includeFontPadding: false,
    textAlignVertical: 'center',
    color: colors.textSecondary,
  },
  chipTextSelected: {
    fontFamily: FONT_FAMILIES.title,
    color: isDark ? '#1A1D21' : colors.black,
  },
});

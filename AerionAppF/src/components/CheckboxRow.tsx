import {Check} from 'lucide-react-native';
import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {
  COLORS,
  FONT_FAMILIES,
  RADII,
  SPACING,
  TYPOGRAPHY,
} from '../theme/theme';
import {AnimatedPressable} from './AnimatedPressable';

export interface CheckboxRowProps {
  label: string;
  checked: boolean;
  onPress: () => void;
  radio?: boolean;
  testID?: string;
}

/**
 * Borderless soft-tinted pill row replacing rigid boxed checkboxes.
 */
export function CheckboxRow({
  label,
  checked,
  onPress,
  radio = false,
  testID,
}: CheckboxRowProps) {
  return (
    <AnimatedPressable
      testID={testID}
      onPress={onPress}
      scaleTo={0.975}
      style={[
        styles.row,
        checked ? styles.rowChecked : styles.rowUnchecked,
      ]}
      accessibilityRole={radio ? 'radio' : 'checkbox'}
      accessibilityState={{checked}}>
      <View
        style={[
          styles.dotIndicator,
          radio ? styles.radioRing : styles.checkPill,
          checked ? styles.indicatorActive : styles.indicatorIdle,
        ]}>
        {checked ? (
          radio ? (
            <View style={styles.radioDot} />
          ) : (
            <Check size={13} color={COLORS.white} strokeWidth={2.8} />
          )
        ) : null}
      </View>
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
  return (
    <AnimatedPressable
      testID={testID}
      onPress={onPress}
      scaleTo={0.94}
      style={[
        styles.chip,
        selected ? styles.chipSelected : styles.chipIdle,
      ]}
      accessibilityRole="checkbox"
      accessibilityState={{checked: selected}}>
      {selected ? (
        <View style={styles.chipCheckDot}>
          <Check size={11} color={COLORS.white} strokeWidth={2.8} />
        </View>
      ) : null}
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
        {label}
      </Text>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.lg,
    marginBottom: SPACING.sm,
  },
  rowChecked: {
    backgroundColor: COLORS.tonalBlue,
  },
  rowUnchecked: {
    backgroundColor: COLORS.tonalNeutral,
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
    backgroundColor: COLORS.black,
  },
  indicatorIdle: {
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
  },
  radioDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.white,
  },
  label: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    flex: 1,
  },
  labelChecked: {
    fontFamily: FONT_FAMILIES.title,
    color: COLORS.black,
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
    backgroundColor: COLORS.tonalNeutral,
  },
  chipSelected: {
    backgroundColor: COLORS.primaryAccent,
  },
  chipCheckDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: COLORS.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: {
    ...TYPOGRAPHY.label,
    lineHeight: 16,
    includeFontPadding: false,
    textAlignVertical: 'center',
    color: COLORS.textSecondary,
  },
  chipTextSelected: {
    fontFamily: FONT_FAMILIES.title,
    color: COLORS.black,
  },
});

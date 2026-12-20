import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {BLOOD_GROUPS} from '../data/constants';
import {
  FONT_FAMILIES,
  RADII,
  TYPOGRAPHY,
} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import {AnimatedPressable} from './AnimatedPressable';
import {PopBadge} from './MotionPrimitives';

export interface BloodGroupSelectorProps {
  value: string;
  onChange: (bloodGroup: string) => void;
}

export function BloodGroupSelector({value, onChange}: BloodGroupSelectorProps) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  return (
    <View style={styles.grid}>
      {BLOOD_GROUPS.map(group => {
        const selected = value === group;
        return (
          <View key={group} style={styles.slot}>
            <PopBadge activeKey={selected}>
              <AnimatedPressable
                onPress={() => onChange(group)}
                scaleTo={0.93}
                hoverScaleTo={1.03}
                style={[styles.chip, selected ? styles.chipSelected : styles.chipIdle]}
                accessibilityRole="radio"
                accessibilityState={{selected}}
                testID={`blood-group-${group}`}>
                <View
                  style={[
                    styles.radioDot,
                    selected ? styles.radioDotActive : styles.radioDotIdle,
                  ]}
                />
                <Text
                  style={[
                    styles.chipText,
                    selected && styles.chipTextSelected,
                  ]}>
                  {group}
                </Text>
              </AnimatedPressable>
            </PopBadge>
          </View>
        );
      })}
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -4,
  },
  slot: {
    width: '25%',
    padding: 4,
  },
  chip: {
    width: '100%',
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: RADII.full,
  },
  chipIdle: {
    backgroundColor: colors.tonalNeutral,
  },
  chipSelected: {
    backgroundColor: colors.primaryAccent,
  },
  radioDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  radioDotIdle: {
    backgroundColor: colors.neutral,
  },
  radioDotActive: {
    backgroundColor: colors.black,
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

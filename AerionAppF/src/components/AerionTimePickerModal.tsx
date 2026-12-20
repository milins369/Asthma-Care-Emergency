import {X} from 'lucide-react-native';
import React, {useCallback, useEffect, useState} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {
  FONT_FAMILIES,
  RADII,
  SHADOWS,
  SPACING,
  TYPOGRAPHY,
} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import {AnimatedPressable} from './AnimatedPressable';
import {PrimaryButton} from './PrimaryButton';
import {AnimatedPopupModal} from './TransitionModal';
import {
  WheelTimePicker,
  dateToWheelTime,
  wheelTimeToDate,
  type WheelTimeValue,
} from './WheelTimePicker';

export interface AerionTimePickerModalProps {
  visible: boolean;
  value: Date;
  title?: string;
  onConfirm: (date: Date) => void;
  onClose: () => void;
}

/**
 * Custom Aerion Alarm Time Picker modal backed by the 3-column scroll wheel.
 */
export function AerionTimePickerModal({
  visible,
  value,
  title = 'Set Alarm Time',
  onConfirm,
  onClose,
}: AerionTimePickerModalProps) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [wheelTime, setWheelTime] = useState<WheelTimeValue>(() =>
    dateToWheelTime(value),
  );

  useEffect(() => {
    if (visible) {
      setWheelTime(dateToWheelTime(value));
    }
  }, [visible, value]);

  const handleTimeChange = useCallback((next: WheelTimeValue) => {
    setWheelTime(next);
  }, []);

  const handleConfirm = () => {
    onConfirm(wheelTimeToDate(wheelTime, value));
  };

  return (
    <AnimatedPopupModal
      visible={visible}
      onRequestClose={onClose}
      onBackdropPress={onClose}>
      <View style={styles.sheetCard}>
        <View style={styles.headerRow}>
          <Text style={styles.title}>{title}</Text>
          <AnimatedPressable
            onPress={onClose}
            style={styles.closeBtn}
            hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
            accessibilityRole="button"
            accessibilityLabel="Close time picker">
            <X size={18} color={colors.black} />
          </AnimatedPressable>
        </View>

        <WheelTimePicker
          key={visible ? 'open' : 'closed'}
          value={wheelTime}
          onTimeChange={handleTimeChange}
          style={styles.wheelSpacing}
        />

        <View style={styles.footerActions}>
          <PrimaryButton
            title="Cancel"
            variant="secondary"
            onPress={onClose}
            style={styles.footerBtn}
          />
          <PrimaryButton
            title="Set Time"
            variant="primary"
            onPress={handleConfirm}
            style={styles.footerBtn}
            testID="time-picker-confirm-btn"
          />
        </View>
      </View>
    </AnimatedPopupModal>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  sheetCard: {
    backgroundColor: isDark ? colors.surface3 : 'rgba(255, 255, 255, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(168, 207, 240, 0.45)',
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
  title: {
    ...TYPOGRAPHY.sectionTitle,
    fontFamily: FONT_FAMILIES.title,
    color: colors.black,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.full,
    backgroundColor: colors.tonalNeutral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wheelSpacing: {
    marginVertical: SPACING.md,
  },
  footerActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  footerBtn: {
    flex: 1,
    minHeight: 46,
  },
});

import {ChevronDown, ChevronLeft, ChevronRight, X} from 'lucide-react-native';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import {
  FONT_FAMILIES,
  MOTION,
  RADII,
  SHADOWS,
  SPACING,
  TYPOGRAPHY,
  smoothFadeIn,
  stepSlideEntry,
  useReducedMotion,
} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import {toIsoDateString} from '../utils/validation';
import {AnimatedPressable} from './AnimatedPressable';
import {PopBadge} from './MotionPrimitives';
import {PrimaryButton} from './PrimaryButton';
import {AnimatedPopupModal} from './TransitionModal';

const WEEK_DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export interface AerionDatePickerModalProps {
  visible: boolean;
  value: Date;
  title?: string;
  minimumDate?: Date;
  maximumDate?: Date;
  onConfirm: (date: Date) => void;
  onClose: () => void;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/**
 * Custom Aerion calendar modal replacing the native Android system date dialog.
 */
export function AerionDatePickerModal({
  visible,
  value,
  title = 'Select Date of Birth',
  minimumDate = new Date(1910, 0, 1),
  maximumDate = new Date(),
  onConfirm,
  onClose,
}: AerionDatePickerModalProps) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const minDay = useMemo(() => startOfDay(minimumDate), [minimumDate]);
  const maxDay = useMemo(() => startOfDay(maximumDate), [maximumDate]);

  const clampDate = (candidate: Date): Date => {
    const clean = startOfDay(candidate);
    if (clean.getTime() < minDay.getTime()) {
      return new Date(minDay.getTime());
    }
    if (clean.getTime() > maxDay.getTime()) {
      return new Date(maxDay.getTime());
    }
    return clean;
  };

  const reduceMotion = useReducedMotion();
  const [draftDate, setDraftDate] = useState<Date>(() => clampDate(value));
  const [viewYear, setViewYear] = useState<number>(() =>
    clampDate(value).getFullYear(),
  );
  const [viewMonth, setViewMonth] = useState<number>(() =>
    clampDate(value).getMonth(),
  );
  const [yearMode, setYearMode] = useState(false);
  const [monthDirection, setMonthDirection] = useState<1 | -1>(1);
  const hasSteppedMonthRef = useRef(false);

  const yearChevronDeg = useSharedValue(0);
  useEffect(() => {
    const target = yearMode ? 180 : 0;
    yearChevronDeg.value = reduceMotion
      ? target
      : withSpring(target, MOTION.snappySpring);
  }, [yearMode, reduceMotion, yearChevronDeg]);

  const yearChevronStyle = useAnimatedStyle(() => ({
    transform: [{rotate: `${yearChevronDeg.value}deg`}],
  }));

  useEffect(() => {
    if (visible) {
      const clamped = clampDate(value);
      hasSteppedMonthRef.current = false;
      setDraftDate(clamped);
      setViewYear(clamped.getFullYear());
      setViewMonth(clamped.getMonth());
      setYearMode(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, value]);

  const yearsList = useMemo(() => {
    const minY = minDay.getFullYear();
    const maxY = maxDay.getFullYear();
    const list: number[] = [];
    for (let y = maxY; y >= minY; y -= 1) {
      list.push(y);
    }
    return list;
  }, [minDay, maxDay]);

  const dayCells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{day: number | null; date: Date | null}> = [];
    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push({day: null, date: null});
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push({day: d, date: new Date(viewYear, viewMonth, d)});
    }
    while (cells.length % 7 !== 0) {
      cells.push({day: null, date: null});
    }
    return cells;
  }, [viewYear, viewMonth]);

  const isDisabledDay = (date: Date): boolean => {
    const t = startOfDay(date).getTime();
    return t < minDay.getTime() || t > maxDay.getTime();
  };

  const canGoPrevMonth =
    viewYear > minDay.getFullYear() ||
    (viewYear === minDay.getFullYear() && viewMonth > minDay.getMonth());
  const canGoNextMonth =
    viewYear < maxDay.getFullYear() ||
    (viewYear === maxDay.getFullYear() && viewMonth < maxDay.getMonth());

  const stepMonth = (delta: number) => {
    let nextMonth = viewMonth + delta;
    let nextYear = viewYear;
    if (nextMonth < 0) {
      nextMonth = 11;
      nextYear -= 1;
    } else if (nextMonth > 11) {
      nextMonth = 0;
      nextYear += 1;
    }
    if (nextYear < minDay.getFullYear() || nextYear > maxDay.getFullYear()) {
      return;
    }
    hasSteppedMonthRef.current = true;
    setMonthDirection(delta >= 0 ? 1 : -1);
    setViewYear(nextYear);
    setViewMonth(nextMonth);
  };

  const handleSelectYear = (year: number) => {
    setViewYear(year);
    const candidate = clampDate(new Date(year, viewMonth, draftDate.getDate()));
    setViewMonth(candidate.getMonth());
    setDraftDate(candidate);
    setYearMode(false);
  };

  const formattedHeadline = toIsoDateString(draftDate);

  return (
    <AnimatedPopupModal
      visible={visible}
      onRequestClose={onClose}
      onBackdropPress={onClose}>
      <View style={styles.sheetCard}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.selectedPreview}>{formattedHeadline}</Text>
          </View>
          <AnimatedPressable
            onPress={onClose}
            style={styles.closeBtn}
            hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
            accessibilityRole="button"
            accessibilityLabel="Close calendar">
            <X size={18} color={colors.black} />
          </AnimatedPressable>
        </View>

          {/* Month + Quick Year Switcher Bar */}
          <View style={styles.toolbar}>
            <AnimatedPressable
              onPress={() => setYearMode(prev => !prev)}
              style={[styles.yearPill, yearMode && styles.yearPillActive]}
              testID="calendar-year-toggle">
              <Text
                style={[
                  styles.yearPillText,
                  yearMode && styles.yearPillTextActive,
                ]}>
                {MONTH_NAMES[viewMonth]} {viewYear}
              </Text>
              <Animated.View style={yearChevronStyle}>
                <ChevronDown
                  size={16}
                  color={yearMode ? colors.white : colors.black}
                />
              </Animated.View>
            </AnimatedPressable>

            {!yearMode ? (
              <View style={styles.navArrows}>
                <AnimatedPressable
                  onPress={() => stepMonth(-1)}
                  disabled={!canGoPrevMonth}
                  style={[styles.arrowBtn, !canGoPrevMonth && styles.arrowDisabled]}
                  testID="calendar-prev-month">
                  <ChevronLeft size={18} color={colors.black} />
                </AnimatedPressable>
                <AnimatedPressable
                  onPress={() => stepMonth(1)}
                  disabled={!canGoNextMonth}
                  style={[styles.arrowBtn, !canGoNextMonth && styles.arrowDisabled]}
                  testID="calendar-next-month">
                  <ChevronRight size={18} color={colors.black} />
                </AnimatedPressable>
              </View>
            ) : null}
          </View>

          {yearMode ? (
            <Animated.View entering={smoothFadeIn}>
              <ScrollView
                style={styles.yearScroll}
                contentContainerStyle={styles.yearGrid}
                showsVerticalScrollIndicator={false}>
                {yearsList.map(year => {
                  const isSelected = year === viewYear;
                  return (
                    <View key={year} style={styles.yearSlot}>
                      <AnimatedPressable
                        onPress={() => handleSelectYear(year)}
                        scaleTo={0.93}
                        style={[
                          styles.yearCell,
                          isSelected && styles.yearCellSelected,
                        ]}>
                        <Text
                          style={[
                            styles.yearCellText,
                            isSelected && styles.yearCellTextSelected,
                          ]}>
                          {year}
                        </Text>
                      </AnimatedPressable>
                    </View>
                  );
                })}
              </ScrollView>
            </Animated.View>
          ) : (
            <Animated.View
              key={`${viewYear}-${viewMonth}`}
              entering={
                hasSteppedMonthRef.current
                  ? stepSlideEntry(monthDirection)
                  : smoothFadeIn
              }
              style={styles.calendarBody}>
              <View style={styles.weekRow}>
                {WEEK_DAYS.map(wd => (
                  <View key={wd} style={styles.weekDaySlot}>
                    <Text style={styles.weekDayText}>{wd}</Text>
                  </View>
                ))}
              </View>

              <View style={styles.daysGrid}>
                {dayCells.map((cell, idx) => {
                  if (!cell.day || !cell.date) {
                    return (
                      <View key={`empty_${idx}`} style={styles.daySlot}>
                        <View style={styles.dayCellSpacer} />
                      </View>
                    );
                  }
                  const disabled = isDisabledDay(cell.date);
                  const isSelected =
                    cell.date.getFullYear() === draftDate.getFullYear() &&
                    cell.date.getMonth() === draftDate.getMonth() &&
                    cell.date.getDate() === draftDate.getDate();

                  return (
                    <View key={`day_${cell.day}`} style={styles.daySlot}>
                      <PopBadge activeKey={isSelected}>
                        <AnimatedPressable
                          disabled={disabled}
                          onPress={() => setDraftDate(cell.date!)}
                          scaleTo={0.9}
                          style={[
                            styles.dayCell,
                            isSelected && styles.dayCellSelected,
                            disabled && styles.dayCellDisabled,
                          ]}>
                          <Text
                            style={[
                              styles.dayText,
                              isSelected && styles.dayTextSelected,
                              disabled && styles.dayTextDisabled,
                            ]}>
                            {cell.day}
                          </Text>
                        </AnimatedPressable>
                      </PopBadge>
                    </View>
                  );
                })}
              </View>
            </Animated.View>
          )}

          <View style={styles.footerActions}>
            <PrimaryButton
              title="Cancel"
              variant="secondary"
              onPress={onClose}
              style={styles.footerBtn}
            />
            <PrimaryButton
              title="Confirm Date"
              variant="primary"
              onPress={() => onConfirm(draftDate)}
              style={styles.footerBtn}
              testID="calendar-confirm-btn"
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
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.md,
  },
  title: {
    ...TYPOGRAPHY.label,
    color: colors.textSecondary,
    fontSize: 13,
  },
  selectedPreview: {
    ...TYPOGRAPHY.sectionTitle,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 22,
    color: colors.black,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.full,
    backgroundColor: colors.tonalNeutral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.tonalBlue,
    borderRadius: RADII.lg,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    marginBottom: SPACING.md,
  },
  yearPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADII.full,
    backgroundColor: colors.white,
  },
  yearPillActive: {
    backgroundColor: colors.black,
  },
  yearPillText: {
    ...TYPOGRAPHY.label,
    fontFamily: FONT_FAMILIES.title,
    color: colors.black,
  },
  yearPillTextActive: {
    color: isDark ? '#1A1D21' : colors.white,
  },
  navArrows: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  arrowBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.full,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowDisabled: {
    opacity: 0.35,
  },
  yearScroll: {
    maxHeight: 248,
    marginBottom: SPACING.md,
  },
  yearGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -4,
    paddingVertical: SPACING.xs,
  },
  yearSlot: {
    width: '25%',
    padding: 4,
  },
  yearCell: {
    width: '100%',
    height: 40,
    borderRadius: RADII.md,
    backgroundColor: colors.tonalNeutral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  yearCellSelected: {
    backgroundColor: colors.black,
  },
  yearCellText: {
    fontFamily: FONT_FAMILIES.body,
    fontSize: 14,
    lineHeight: 16,
    includeFontPadding: false,
    textAlign: 'center',
    textAlignVertical: 'center',
    color: colors.black,
  },
  yearCellTextSelected: {
    color: isDark ? '#1A1D21' : colors.white,
    fontFamily: FONT_FAMILIES.title,
  },
  calendarBody: {
    marginBottom: SPACING.md,
  },
  weekRow: {
    flexDirection: 'row',
    marginBottom: SPACING.xs,
  },
  weekDaySlot: {
    width: '14.285%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekDayText: {
    fontFamily: FONT_FAMILIES.body,
    fontSize: 12,
    lineHeight: 15,
    includeFontPadding: false,
    textAlign: 'center',
    color: colors.textSecondary,
  },
  daysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  daySlot: {
    width: '14.285%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 3,
  },
  dayCellSpacer: {
    width: 38,
    height: 38,
  },
  dayCell: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCellSelected: {
    backgroundColor: colors.black,
  },
  dayCellDisabled: {
    opacity: 0.28,
  },
  dayText: {
    fontFamily: FONT_FAMILIES.body,
    fontSize: 14,
    lineHeight: 16,
    includeFontPadding: false,
    textAlign: 'center',
    textAlignVertical: 'center',
    color: colors.black,
  },
  dayTextSelected: {
    fontFamily: FONT_FAMILIES.title,
    color: isDark ? '#1A1D21' : colors.white,
  },
  dayTextDisabled: {
    color: colors.textMuted,
  },
  footerActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  footerBtn: {
    flex: 1,
    minHeight: 46,
  },
});

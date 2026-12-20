import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {FONT_FAMILIES, SPACING} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';

export type TimePeriod = 'am' | 'pm';

export interface WheelTimeValue {
  hour: number; // 1..12
  minute: number; // 0..59
  period: TimePeriod; // 'am' | 'pm'
}

export interface WheelTimePickerProps {
  value?: WheelTimeValue;
  initialTime?: WheelTimeValue;
  onTimeChange: (time: WheelTimeValue) => void;
  rowHeight?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const DEFAULT_ROW_HEIGHT = 48;
const VISIBLE_ROWS = 3;

const HOURS_BASE: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const MINUTES_BASE: readonly number[] = Array.from({length: 60}, (_, i) => i);
const PERIODS_BASE: readonly TimePeriod[] = ['am', 'pm'];

const HOUR_CYCLES = 9;
const HOUR_MIDDLE_CYCLE = Math.floor(HOUR_CYCLES / 2);
const MINUTE_CYCLES = 5;
const MINUTE_MIDDLE_CYCLE = Math.floor(MINUTE_CYCLES / 2);

interface WheelSlot<T> {
  key: string;
  isSpacer: boolean;
  value?: T;
  label: string;
}

export function dateToWheelTime(date: Date): WheelTimeValue {
  const h24 = date.getHours();
  const minute = date.getMinutes();
  const period: TimePeriod = h24 >= 12 ? 'pm' : 'am';
  const hour = h24 % 12 === 0 ? 12 : h24 % 12;
  return {hour, minute, period};
}

export function wheelTimeToDate(
  time: WheelTimeValue,
  baseDate: Date = new Date(),
): Date {
  let h24 = time.hour % 12;
  if (String(time.period).toLowerCase() === 'pm') {
    h24 += 12;
  }
  const next = new Date(baseDate.getTime());
  next.setHours(h24, time.minute, 0, 0);
  return next;
}

interface WheelRowProps {
  index: number;
  label: string;
  isSpacer: boolean;
  isSelected: boolean;
  rowHeight: number;
  scrollY: Animated.Value;
  onPress: (centerIndex: number) => void;
  styles: ReturnType<typeof createStyles>;
}

const WheelRow = React.memo(function WheelRow({
  index,
  label,
  isSpacer,
  isSelected,
  rowHeight,
  scrollY,
  onPress,
  styles,
}: WheelRowProps) {
  if (isSpacer) {
    return <View style={[styles.rowSlot, {height: rowHeight}]} />;
  }

  // Slot at array index `i` sits dead-center in row 1 when scrollY === (i - 1) * rowHeight.
  const inputRange = [
    (index - 2) * rowHeight,
    (index - 1) * rowHeight,
    index * rowHeight,
  ];

  const opacity = scrollY.interpolate({
    inputRange,
    outputRange: [0.36, 1, 0.36],
    extrapolate: 'clamp',
  });

  const scale = scrollY.interpolate({
    inputRange,
    outputRange: [0.78, 1, 0.78],
    extrapolate: 'clamp',
  });

  const fontSize = rowHeight >= 44 ? 25 : rowHeight >= 40 ? 24 : 22;

  return (
    <Pressable
      onPress={() => onPress(index)}
      style={[styles.rowSlot, {height: rowHeight}]}>
      <Animated.View
        style={[
          styles.rowAnimatedWrap,
          {height: rowHeight, opacity, transform: [{scale}]},
        ]}>
        <Text
          numberOfLines={1}
          allowFontScaling={false}
          style={[
            styles.rowTextBase,
            {height: rowHeight, lineHeight: rowHeight, fontSize},
            isSelected ? styles.rowTextActive : styles.rowTextMuted,
          ]}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
});

interface WheelColumnProps<T extends string | number> {
  items: readonly T[];
  selectedValue: T;
  formatItem: (value: T) => string;
  loop: boolean;
  cycles?: number;
  middleCycle?: number;
  rowHeight: number;
  columnStyle: StyleProp<ViewStyle>;
  onValueChange: (value: T) => void;
  testID?: string;
}

function WheelColumn<T extends string | number>({
  items,
  selectedValue,
  formatItem,
  loop,
  cycles = 1,
  middleCycle = 0,
  rowHeight,
  columnStyle,
  onValueChange,
  testID,
}: WheelColumnProps<T>) {
  const {colors, isDark} = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const scrollRef = useRef<ScrollView>(null);
  const isInteractingRef = useRef(false);
  const isMomentumRef = useRef(false);
  const didUserScrollRef = useRef(false);
  const snapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCommittedRef = useRef<T>(selectedValue);
  const [liveValue, setLiveValue] = useState<T>(selectedValue);
  const liveValueRef = useRef<T>(selectedValue);

  const slots = useMemo<WheelSlot<T>[]>(() => {
    if (!loop) {
      return [
        {key: 'spacer-top', isSpacer: true, label: ''},
        ...items.map((item, idx) => ({
          key: `item-${idx}-${String(item)}`,
          isSpacer: false,
          value: item,
          label: formatItem(item),
        })),
        {key: 'spacer-bottom', isSpacer: true, label: ''},
      ];
    }

    const result: WheelSlot<T>[] = [];
    for (let c = 0; c < cycles; c++) {
      for (let i = 0; i < items.length; i++) {
        const val = items[i];
        result.push({
          key: `c${c}-i${i}`,
          isSpacer: false,
          value: val,
          label: formatItem(val),
        });
      }
    }
    return result;
  }, [items, formatItem, loop, cycles]);

  const computeTopIndexForValue = useCallback(
    (target: T): number => {
      const idx = Math.max(0, items.indexOf(target));
      if (!loop) {
        return idx;
      }
      const centerIndex = middleCycle * items.length + idx;
      return centerIndex - 1;
    },
    [items, loop, middleCycle],
  );

  const initialTopIndex = useMemo(
    () => computeTopIndexForValue(selectedValue),
    // Computed once at mount so initial scrollY aligns strictly with selected row
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const initialContentOffset = useMemo(
    () => ({x: 0, y: initialTopIndex * rowHeight}),
    [initialTopIndex, rowHeight],
  );

  const latestOffsetRef = useRef<number>(initialTopIndex * rowHeight);
  const scrollY = useRef(
    new Animated.Value(initialTopIndex * rowHeight),
  ).current;

  const nonLoopSnapOffsets = useMemo<number[] | undefined>(
    () => (loop ? undefined : items.map((_, idx) => idx * rowHeight)),
    [loop, items, rowHeight],
  );

  const jumpToTopIndex = useCallback(
    (topIndex: number, animated: boolean) => {
      const clampedTop = loop
        ? Math.max(0, Math.min(slots.length - VISIBLE_ROWS, topIndex))
        : Math.max(0, Math.min(items.length - 1, topIndex));
      const y = clampedTop * rowHeight;
      latestOffsetRef.current = y;
      scrollRef.current?.scrollTo({x: 0, y, animated});
      if (!animated) {
        scrollY.setValue(y);
      }
    },
    [loop, slots.length, items.length, rowHeight, scrollY],
  );

  const resolveValueAtOffset = useCallback(
    (offsetY: number): {value: T; rawTop: number; rawCenter: number; valIdx: number} => {
      const rawTop = Math.round(offsetY / rowHeight);
      if (!loop) {
        const clampedTop = Math.max(0, Math.min(items.length - 1, rawTop));
        return {
          value: items[clampedTop],
          rawTop: clampedTop,
          rawCenter: clampedTop + 1,
          valIdx: clampedTop,
        };
      }
      const rawCenter = rawTop + 1;
      const valIdx = ((rawCenter % items.length) + items.length) % items.length;
      return {value: items[valIdx], rawTop, rawCenter, valIdx};
    },
    [items, loop, rowHeight],
  );

  useEffect(() => {
    return () => {
      if (snapTimerRef.current) {
        clearTimeout(snapTimerRef.current);
      }
      if (initSyncTimerRef.current) {
        clearTimeout(initSyncTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (selectedValue !== lastCommittedRef.current && !isInteractingRef.current) {
      lastCommittedRef.current = selectedValue;
      liveValueRef.current = selectedValue;
      setLiveValue(selectedValue);
      const topIdx = computeTopIndexForValue(selectedValue);
      jumpToTopIndex(topIdx, false);
    }
  }, [selectedValue, computeTopIndexForValue, jumpToTopIndex]);

  const commitCenteredValue = useCallback(
    (nextVal: T | undefined) => {
      if (nextVal === undefined) {
        return;
      }
      if (nextVal !== liveValueRef.current) {
        liveValueRef.current = nextVal;
        setLiveValue(nextVal);
      }
      if (nextVal !== lastCommittedRef.current) {
        lastCommittedRef.current = nextVal;
        onValueChange(nextVal);
      }
    },
    [onValueChange],
  );

  const settleAtOffset = useCallback(
    (offsetY: number) => {
      isInteractingRef.current = false;
      const {value: nextVal, rawTop, rawCenter, valIdx} =
        resolveValueAtOffset(offsetY);
      commitCenteredValue(nextVal);

      if (!loop) {
        const exactY = rawTop * rowHeight;
        if (Math.abs(offsetY - exactY) > 0.5) {
          jumpToTopIndex(rawTop, true);
        }
        return;
      }

      // Silently recenter into middle cycles if user spun near edges; otherwise snap strictly dead-center
      const minSafeCenter = items.length;
      const maxSafeCenter = slots.length - items.length - 1;
      if (rawCenter < minSafeCenter || rawCenter > maxSafeCenter) {
        const middleTop = middleCycle * items.length + valIdx - 1;
        jumpToTopIndex(middleTop, false);
        return;
      }

      const exactY = rawTop * rowHeight;
      if (Math.abs(offsetY - exactY) > 0.5) {
        jumpToTopIndex(rawTop, true);
      }
    },
    [
      resolveValueAtOffset,
      commitCenteredValue,
      loop,
      rowHeight,
      items.length,
      slots.length,
      middleCycle,
      jumpToTopIndex,
    ],
  );

  const handleScrollListener = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y;
      latestOffsetRef.current = y;
      const {value: centered} = resolveValueAtOffset(y);
      commitCenteredValue(centered);
    },
    [resolveValueAtOffset, commitCenteredValue],
  );

  const handleScrollBeginDrag = useCallback(() => {
    didUserScrollRef.current = true;
    isInteractingRef.current = true;
    isMomentumRef.current = false;
    if (snapTimerRef.current) {
      clearTimeout(snapTimerRef.current);
      snapTimerRef.current = null;
    }
  }, []);

  const handleMomentumScrollBegin = useCallback(() => {
    isInteractingRef.current = true;
    isMomentumRef.current = true;
    if (snapTimerRef.current) {
      clearTimeout(snapTimerRef.current);
      snapTimerRef.current = null;
    }
  }, []);

  const handleScrollEndDrag = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      latestOffsetRef.current = e.nativeEvent.contentOffset.y;
      if (snapTimerRef.current) {
        clearTimeout(snapTimerRef.current);
      }
      snapTimerRef.current = setTimeout(() => {
        if (!isMomentumRef.current) {
          settleAtOffset(latestOffsetRef.current);
        }
      }, 90);
    },
    [settleAtOffset],
  );

  const handleMomentumScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      isMomentumRef.current = false;
      if (snapTimerRef.current) {
        clearTimeout(snapTimerRef.current);
        snapTimerRef.current = null;
      }
      const y = e.nativeEvent.contentOffset.y;
      latestOffsetRef.current = y;
      settleAtOffset(y);
    },
    [settleAtOffset],
  );

  const handleRowPress = useCallback(
    (centerIndex: number) => {
      didUserScrollRef.current = true;
      const targetTop = Math.max(0, centerIndex - 1);
      jumpToTopIndex(targetTop, true);
      const {value: pressedVal} = resolveValueAtOffset(targetTop * rowHeight);
      commitCenteredValue(pressedVal);
      if (snapTimerRef.current) {
        clearTimeout(snapTimerRef.current);
      }
      snapTimerRef.current = setTimeout(() => {
        settleAtOffset(targetTop * rowHeight);
      }, 240);
    },
    [
      jumpToTopIndex,
      resolveValueAtOffset,
      rowHeight,
      commitCenteredValue,
      settleAtOffset,
    ],
  );

  const syncInitialPosition = useCallback(() => {
    if (didUserScrollRef.current || isInteractingRef.current) {
      return;
    }
    const targetTop = computeTopIndexForValue(lastCommittedRef.current);
    jumpToTopIndex(targetTop, false);
  }, [computeTopIndexForValue, jumpToTopIndex]);

  const handleLayout = useCallback(() => {
    syncInitialPosition();
    if (initSyncTimerRef.current) {
      clearTimeout(initSyncTimerRef.current);
    }
    initSyncTimerRef.current = setTimeout(syncInitialPosition, 60);
  }, [syncInitialPosition]);

  const handleContentSizeChange = useCallback(() => {
    syncInitialPosition();
  }, [syncInitialPosition]);

  const onScroll = useMemo(
    () =>
      Animated.event([{nativeEvent: {contentOffset: {y: scrollY}}}], {
        useNativeDriver: true,
        listener: handleScrollListener,
      }),
    [scrollY, handleScrollListener],
  );

  return (
    <View
      style={[
        styles.columnViewport,
        {height: rowHeight * VISIBLE_ROWS},
        columnStyle,
      ]}
      testID={testID}>
      <Animated.ScrollView
        ref={scrollRef}
        contentOffset={initialContentOffset}
        showsVerticalScrollIndicator={false}
        snapToInterval={loop ? rowHeight : undefined}
        snapToOffsets={nonLoopSnapOffsets}
        snapToAlignment="start"
        decelerationRate="fast"
        bounces={false}
        overScrollMode="never"
        nestedScrollEnabled
        onLayout={handleLayout}
        onContentSizeChange={handleContentSizeChange}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onScrollBeginDrag={handleScrollBeginDrag}
        onMomentumScrollBegin={handleMomentumScrollBegin}
        onScrollEndDrag={handleScrollEndDrag}
        onMomentumScrollEnd={handleMomentumScrollEnd}>
        {slots.map((slot, index) => (
          <WheelRow
            key={slot.key}
            index={index}
            label={slot.label}
            isSpacer={slot.isSpacer}
            isSelected={!slot.isSpacer && slot.value === liveValue}
            rowHeight={rowHeight}
            scrollY={scrollY}
            onPress={handleRowPress}
            styles={styles}
          />
        ))}
      </Animated.ScrollView>
    </View>
  );
}

/**
 * 3-column circular/snapping vertical scroll-wheel Time Picker:
 * - Hours (1..12 single digits, looping) + Static centered ":" + Minutes (00..59, looping) + AM/PM (non-looping)
 * - Strictly 3 visible rows; selected value snaps dead-center vertically with bold weight and full opacity.
 */
export function WheelTimePicker({
  value,
  initialTime,
  onTimeChange,
  rowHeight = DEFAULT_ROW_HEIGHT,
  style,
  testID,
}: WheelTimePickerProps) {
  const {colors, isDark} = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const seed = value ?? initialTime ?? {hour: 8, minute: 0, period: 'am'};
  const currentRef = useRef<WheelTimeValue>(seed);
  const wheelHeight = rowHeight * VISIBLE_ROWS;
  const colonFontSize = rowHeight >= 44 ? 25 : rowHeight >= 40 ? 24 : 22;

  if (value) {
    currentRef.current = value;
  }

  const formatHour = useCallback((h: number) => String(h), []);
  const formatMinute = useCallback(
    (m: number) => String(m).padStart(2, '0'),
    [],
  );
  const formatPeriod = useCallback(
    (p: TimePeriod) => (p === 'pm' ? 'PM' : 'AM'),
    [],
  );

  const handleHourChange = useCallback(
    (hour: number) => {
      const next: WheelTimeValue = {...currentRef.current, hour};
      currentRef.current = next;
      onTimeChange(next);
    },
    [onTimeChange],
  );

  const handleMinuteChange = useCallback(
    (minute: number) => {
      const next: WheelTimeValue = {...currentRef.current, minute};
      currentRef.current = next;
      onTimeChange(next);
    },
    [onTimeChange],
  );

  const handlePeriodChange = useCallback(
    (period: TimePeriod) => {
      const next: WheelTimeValue = {...currentRef.current, period};
      currentRef.current = next;
      onTimeChange(next);
    },
    [onTimeChange],
  );

  return (
    <View
      style={[styles.container, {height: wheelHeight}, style]}
      testID={testID ?? 'wheel-time-picker'}>
      <WheelColumn
        items={HOURS_BASE}
        selectedValue={seed.hour}
        formatItem={formatHour}
        loop
        cycles={HOUR_CYCLES}
        middleCycle={HOUR_MIDDLE_CYCLE}
        rowHeight={rowHeight}
        columnStyle={styles.numberColumn}
        onValueChange={handleHourChange}
        testID="wheel-hours"
      />

      <View
        style={[styles.colonColumn, {height: wheelHeight}]}
        pointerEvents="none">
        <Text
          allowFontScaling={false}
          style={[
            styles.colonText,
            {height: rowHeight, lineHeight: rowHeight, fontSize: colonFontSize},
          ]}>
          :
        </Text>
      </View>

      <WheelColumn
        items={MINUTES_BASE}
        selectedValue={seed.minute}
        formatItem={formatMinute}
        loop
        cycles={MINUTE_CYCLES}
        middleCycle={MINUTE_MIDDLE_CYCLE}
        rowHeight={rowHeight}
        columnStyle={styles.numberColumn}
        onValueChange={handleMinuteChange}
        testID="wheel-minutes"
      />

      <WheelColumn
        items={PERIODS_BASE}
        selectedValue={seed.period}
        formatItem={formatPeriod}
        loop={false}
        rowHeight={rowHeight}
        columnStyle={styles.periodColumn}
        onValueChange={handlePeriodChange}
        testID="wheel-period"
      />
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: DEFAULT_ROW_HEIGHT * VISIBLE_ROWS,
    paddingHorizontal: SPACING.sm,
    backgroundColor: 'transparent',
  },
  columnViewport: {
    height: DEFAULT_ROW_HEIGHT * VISIBLE_ROWS,
    overflow: 'hidden',
  },
  numberColumn: {
    width: 66,
  },
  periodColumn: {
    width: 68,
    marginLeft: SPACING.sm,
  },
  colonColumn: {
    width: 18,
    height: DEFAULT_ROW_HEIGHT * VISIBLE_ROWS,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colonText: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 25,
    height: DEFAULT_ROW_HEIGHT,
    lineHeight: DEFAULT_ROW_HEIGHT,
    includeFontPadding: false,
    textAlign: 'center',
    textAlignVertical: 'center',
    color: colors.textPrimary,
  },
  rowSlot: {
    width: '100%',
    height: DEFAULT_ROW_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowAnimatedWrap: {
    width: '100%',
    height: DEFAULT_ROW_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTextBase: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 25,
    height: DEFAULT_ROW_HEIGHT,
    lineHeight: DEFAULT_ROW_HEIGHT,
    includeFontPadding: false,
    textAlign: 'center',
    textAlignVertical: 'center',
  },
  rowTextActive: {
    color: colors.textPrimary,
  },
  rowTextMuted: {
    color: colors.textMuted,
  },
});

import React, {useEffect, useRef, useState} from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  type View,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {COLORS, TRANSITION_MOTION, useReducedMotion} from '../theme/theme';
import {recordTapOrigin} from './TransitionOrigin';

const RNAnimatedPressable = Animated.createAnimatedComponent(Pressable);
const PRESS_IN_CURVE = Easing.out(Easing.quad);
const PRESS_OUT_CURVE = Easing.bezier(0.22, 1, 0.36, 1);

export interface AnimatedPressableProps extends Omit<PressableProps, 'style'> {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Target press scale (`1` disables scaling cleanly). Defaults to `0.965`. */
  scaleTo?: number;
  hoverScaleTo?: number;
  hoverStyle?: StyleProp<ViewStyle>;
  focusRingColor?: string;
  preventDoubleTap?: boolean;
  doubleTapLockMs?: number;
  /** Capture button window coordinates so triggered popups/pages expand from it. */
  captureOrigin?: boolean;
}

/**
 * Tactile pressable button with unified press, hover, focus, and tap feedback:
 * - Mobile & desktop press (`1 -> scaleTo`, 90ms in / 160ms cubic-bezier out)
 * - Refined desktop hover lift (`1 -> hoverScaleTo`, 150ms) and keyboard focus ring
 * - Optional local double-tap debounce without blocking sibling buttons
 * - Honors accessibility Reduced Motion cleanly
 */
export function AnimatedPressable({
  children,
  style,
  hoverStyle,
  scaleTo = TRANSITION_MOTION.pressScale,
  hoverScaleTo = TRANSITION_MOTION.hoverScale,
  focusRingColor = COLORS.primaryAccent,
  preventDoubleTap = false,
  doubleTapLockMs = 280,
  captureOrigin = true,
  disabled,
  onPress,
  onPressIn,
  onPressOut,
  ...rest
}: AnimatedPressableProps) {
  const reduceMotion = useReducedMotion();

  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [localLocked, setLocalLocked] = useState(false);

  const lockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localLockRef = useRef(false);
  const pressAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const pressableRef = useRef<View | null>(null);

  const captureButtonRect = (e?: GestureResponderEvent) => {
    if (!captureOrigin) {
      return;
    }
    const pageX = e?.nativeEvent?.pageX;
    const pageY = e?.nativeEvent?.pageY;
    if (
      typeof pageX === 'number' &&
      typeof pageY === 'number' &&
      Number.isFinite(pageX) &&
      Number.isFinite(pageY) &&
      (pageX > 0 || pageY > 0)
    ) {
      recordTapOrigin({
        x: pageX - 60,
        y: pageY - 24,
        width: 120,
        height: 48,
      });
    }

    const hostNode = pressableRef.current as
      | (View & {measureInWindow?: View['measureInWindow']})
      | null;
    const targetNode =
      hostNode && typeof hostNode.measureInWindow === 'function'
        ? hostNode
        : (e?.currentTarget as unknown as
            | {measureInWindow?: View['measureInWindow']}
            | undefined);

    targetNode?.measureInWindow?.((x, y, width, height) => {
      if (width > 0 && height > 0) {
        recordTapOrigin({x, y, width, height});
      }
    });
  };

  useEffect(() => {
    if (reduceMotion || scaleTo === 1) {
      pressAnimRef.current?.stop();
      scaleAnim.setValue(1);
    }
  }, [reduceMotion, scaleTo, scaleAnim]);

  useEffect(() => {
    return () => {
      pressAnimRef.current?.stop();
      localLockRef.current = false;
      if (lockTimerRef.current) {
        clearTimeout(lockTimerRef.current);
      }
    };
  }, []);

  const isDisabled = Boolean(disabled || localLocked);
  const shouldScale = !reduceMotion && scaleTo !== 1;

  const animateScale = (toValue: number, duration: number, easing: (t: number) => number) => {
    pressAnimRef.current?.stop();
    pressAnimRef.current = Animated.timing(scaleAnim, {
      toValue,
      duration,
      easing,
      useNativeDriver: true,
    });
    pressAnimRef.current.start();
  };

  const handlePressIn = (e: GestureResponderEvent) => {
    captureButtonRect(e);
    if (shouldScale && !isDisabled && !localLockRef.current) {
      animateScale(
        scaleTo,
        TRANSITION_MOTION.pressInDurationMs,
        PRESS_IN_CURVE,
      );
    }
    onPressIn?.(e);
  };

  const handlePressOut = (e: GestureResponderEvent) => {
    if (shouldScale) {
      animateScale(
        hovered && !isDisabled ? hoverScaleTo : 1,
        TRANSITION_MOTION.pressOutDurationMs,
        PRESS_OUT_CURVE,
      );
    } else {
      scaleAnim.setValue(1);
    }
    onPressOut?.(e);
  };

  const handleHoverIn = () => {
    if (isDisabled) {
      return;
    }
    setHovered(true);
    if (shouldScale && !localLockRef.current) {
      animateScale(
        hoverScaleTo,
        TRANSITION_MOTION.hoverDurationMs,
        PRESS_OUT_CURVE,
      );
    }
  };

  const handleHoverOut = () => {
    setHovered(false);
    if (shouldScale) {
      animateScale(1, TRANSITION_MOTION.hoverDurationMs, PRESS_OUT_CURVE);
    }
  };

  const handlePress = (e: GestureResponderEvent) => {
    if (isDisabled || localLockRef.current) {
      return;
    }
    captureButtonRect(e);
    if (preventDoubleTap) {
      localLockRef.current = true;
      setLocalLocked(true);
      if (lockTimerRef.current) {
        clearTimeout(lockTimerRef.current);
      }
      lockTimerRef.current = setTimeout(() => {
        localLockRef.current = false;
        setLocalLocked(false);
      }, doubleTapLockMs);
    }
    onPress?.(e);
  };

  const sharedStyles = [
    style,
    hovered && (hoverStyle ?? styles.defaultHover),
    focused && [
      styles.focusRing,
      {borderColor: focusRingColor},
      Platform.OS === 'web'
        ? ({
            outlineStyle: 'solid',
            outlineWidth: 2,
            outlineColor: focusRingColor,
            outlineOffset: 2,
          } as ViewStyle)
        : null,
    ],
  ];

  return (
    <RNAnimatedPressable
      {...rest}
      ref={pressableRef as never}
      collapsable={rest.collapsable ?? false}
      disabled={isDisabled}
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onHoverIn={handleHoverIn}
      onHoverOut={handleHoverOut}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={[{transform: [{scale: scaleAnim}]}, ...sharedStyles]}>
      {children}
    </RNAnimatedPressable>
  );
}

const styles = StyleSheet.create({
  defaultHover: {
    opacity: 0.94,
  },
  focusRing: {
    borderWidth: 2,
  },
});

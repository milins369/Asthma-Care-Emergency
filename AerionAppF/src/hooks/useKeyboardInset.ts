import {useCallback, useEffect, useRef, useState} from 'react';
import {
  Keyboard,
  Platform,
  type KeyboardEvent,
  type LayoutChangeEvent,
} from 'react-native';

/**
 * Tracks the active soft-keyboard height across Android and iOS.
 * Safely guards listener setup in headless Jest environments.
 */
export function useKeyboardHeight(enabled = true): number {
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setKeyboardHeight(0);
      return;
    }

    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const handleShow = (event: KeyboardEvent) => {
      const nextHeight = Math.max(
        0,
        Math.round(event?.endCoordinates?.height ?? 0),
      );
      setKeyboardHeight(nextHeight);
    };

    const handleHide = () => {
      setKeyboardHeight(0);
    };

    const showSub =
      typeof Keyboard?.addListener === 'function'
        ? Keyboard.addListener(showEvent, handleShow)
        : null;
    const hideSub =
      typeof Keyboard?.addListener === 'function'
        ? Keyboard.addListener(hideEvent, handleHide)
        : null;

    return () => {
      showSub?.remove?.();
      hideSub?.remove?.();
    };
  }, [enabled]);

  return keyboardHeight;
}

/**
 * Measures container layout height vs soft-keyboard height so Android ScrollViews
 * add only the exact uncovered keyboard inset (preventing fields or submit
 * buttons from sitting behind the keyboard on translucent / edge-to-edge screens).
 */
export function useAdaptiveKeyboardPadding(basePaddingBottom = 32) {
  const keyboardHeight = useKeyboardHeight(true);
  const restingHeightRef = useRef<number>(0);
  const [containerHeight, setContainerHeight] = useState<number>(0);

  const onKeyboardContainerLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const measuredHeight = event?.nativeEvent?.layout?.height ?? 0;
      if (measuredHeight <= 0) {
        return;
      }
      if (keyboardHeight === 0) {
        restingHeightRef.current = measuredHeight;
      } else if (restingHeightRef.current === 0) {
        restingHeightRef.current = measuredHeight;
      }
      setContainerHeight(measuredHeight);
    },
    [keyboardHeight],
  );

  const osShrunkBy =
    keyboardHeight > 0 && restingHeightRef.current > 0 && containerHeight > 0
      ? Math.max(0, restingHeightRef.current - containerHeight)
      : 0;

  const extraBottomInset =
    Platform.OS === 'ios' || keyboardHeight === 0
      ? 0
      : Math.max(0, keyboardHeight - osShrunkBy);

  const contentBottomPadding =
    basePaddingBottom +
    (extraBottomInset > 0
      ? extraBottomInset + 20
      : keyboardHeight > 0
      ? 18
      : 0);

  return {
    keyboardHeight,
    extraBottomInset,
    contentBottomPadding,
    onKeyboardContainerLayout,
  };
}

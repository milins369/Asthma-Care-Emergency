import React, {useEffect, useId, useRef, useState} from 'react';
import {
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, {Defs, RadialGradient, Rect, Stop} from 'react-native-svg';
import {useKeyboardHeight} from '../hooks/useKeyboardInset';
import {COLORS, POPUP_MOTION, isReducedMotionEnabled} from '../theme/theme';
import {NativeBackdropBlur} from './NativeBackdropBlur';
import {getRecentTapOrigin, type TapOriginRect} from './TransitionOrigin';

const OPEN_CURVE = Easing.bezier(0.22, 1, 0.36, 1);
const BACKDROP_OPEN_CURVE = Easing.out(Easing.ease);
const CLOSE_CURVE = Easing.in(Easing.cubic);

export interface AnimatedPopupModalProps {
  visible: boolean;
  onRequestClose: () => void;
  onBackdropPress?: () => void;
  avoidKeyboard?: boolean;
  tintTone?: 'neutral' | 'emergency';
  containerStyle?: StyleProp<ViewStyle>;
  contentWrapperStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * Smooth Apple-style frosted modal wrapper:
 * - Open (280ms): backdrop blur + tint fade in while card rises & scales smoothly (`0.94 -> 1`).
 * - Close (180ms): card gently settles (`1 -> 0.96`) & fades out while touches lock,
 *   unmounting the native `<Modal>` cleanly once the exit animation finishes.
 */
export function AnimatedPopupModal({
  visible,
  onRequestClose,
  onBackdropPress,
  avoidKeyboard = true,
  tintTone = 'neutral',
  containerStyle,
  contentWrapperStyle,
  children,
}: AnimatedPopupModalProps) {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const glowId = `popup-modal-glow-${safeId}`;
  const {width: windowWidth, height: windowHeight} = useWindowDimensions();

  const [rendered, setRendered] = useState(visible);
  const keyboardHeight = useKeyboardHeight(rendered && avoidKeyboard);
  const [isExiting, setIsExiting] = useState(false);

  const originRectRef = useRef<TapOriginRect | null>(null);
  const wasVisibleRef = useRef(false);

  const backdropOpacity = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const cardOpacity = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const cardTranslateX = useRef(new Animated.Value(0)).current;
  const cardTranslateY = useRef(
    new Animated.Value(visible ? 0 : POPUP_MOTION.openTranslateY),
  ).current;
  const cardScale = useRef(
    new Animated.Value(visible ? 1 : POPUP_MOTION.openScale),
  ).current;

  const animRef = useRef<Animated.CompositeAnimation | null>(null);
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const renderedRef = useRef(rendered);
  renderedRef.current = rendered;

  useEffect(() => {
    return () => {
      animRef.current?.stop();
      if (safetyTimerRef.current) {
        clearTimeout(safetyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let active = true;

    const clearPending = () => {
      animRef.current?.stop();
      animRef.current = null;
      if (safetyTimerRef.current) {
        clearTimeout(safetyTimerRef.current);
        safetyTimerRef.current = null;
      }
    };

    if (visible) {
      clearPending();
      if (!wasVisibleRef.current) {
        originRectRef.current = getRecentTapOrigin(850);
      }
      wasVisibleRef.current = true;
      setIsExiting(false);
      setRendered(true);

      const origin = originRectRef.current;
      const startDx = origin
        ? Math.max(
            -windowWidth * 0.42,
            Math.min(windowWidth * 0.42, origin.cx - windowWidth / 2),
          )
        : 0;
      const startDy = origin
        ? Math.max(
            -windowHeight * 0.42,
            Math.min(windowHeight * 0.42, origin.cy - windowHeight / 2),
          )
        : POPUP_MOTION.openTranslateY;
      const startScale = origin
        ? Math.max(
            0.24,
            Math.min(0.56, origin.width / Math.max(280, windowWidth - 48)),
          )
        : POPUP_MOTION.openScale;

      const runOpen = async () => {
        const reduced = await isReducedMotionEnabled();
        if (!active) {
          return;
        }
        if (reduced) {
          backdropOpacity.setValue(1);
          cardOpacity.setValue(1);
          cardTranslateX.setValue(0);
          cardTranslateY.setValue(0);
          cardScale.setValue(1);
          return;
        }

        backdropOpacity.setValue(0);
        cardOpacity.setValue(origin ? 0.15 : 0);
        cardTranslateX.setValue(startDx);
        cardTranslateY.setValue(startDy);
        cardScale.setValue(startScale);

        const openAnim = Animated.parallel([
          Animated.timing(backdropOpacity, {
            toValue: 1,
            duration: POPUP_MOTION.backdropInDurationMs,
            easing: BACKDROP_OPEN_CURVE,
            useNativeDriver: true,
          }),
          Animated.timing(cardOpacity, {
            toValue: 1,
            duration: origin
              ? Math.round(POPUP_MOTION.openDurationMs * 0.65)
              : POPUP_MOTION.openDurationMs,
            easing: OPEN_CURVE,
            useNativeDriver: true,
          }),
          Animated.timing(cardTranslateX, {
            toValue: 0,
            duration: POPUP_MOTION.openDurationMs,
            easing: OPEN_CURVE,
            useNativeDriver: true,
          }),
          Animated.timing(cardTranslateY, {
            toValue: 0,
            duration: POPUP_MOTION.openDurationMs,
            easing: OPEN_CURVE,
            useNativeDriver: true,
          }),
          Animated.timing(cardScale, {
            toValue: 1,
            duration: POPUP_MOTION.openDurationMs,
            easing: OPEN_CURVE,
            useNativeDriver: true,
          }),
        ]);
        animRef.current = openAnim;
        openAnim.start();
      };

      runOpen();
    } else if (renderedRef.current) {
      wasVisibleRef.current = false;
      clearPending();
      setIsExiting(true);

      const origin = originRectRef.current;
      const closeDx = origin
        ? Math.max(
            -windowWidth * 0.36,
            Math.min(windowWidth * 0.36, (origin.cx - windowWidth / 2) * 0.85),
          )
        : 0;
      const closeDy = origin
        ? Math.max(
            -windowHeight * 0.36,
            Math.min(
              windowHeight * 0.36,
              (origin.cy - windowHeight / 2) * 0.85,
            ),
          )
        : POPUP_MOTION.closeTranslateY;
      const closeScale = origin
        ? Math.max(
            0.22,
            Math.min(
              0.48,
              (origin.width / Math.max(280, windowWidth - 48)) * 0.9,
            ),
          )
        : POPUP_MOTION.closeScale;

      const runClose = async () => {
        const reduced = await isReducedMotionEnabled();
        if (!active) {
          return;
        }
        if (reduced) {
          backdropOpacity.setValue(0);
          cardOpacity.setValue(0);
          setIsExiting(false);
          setRendered(false);
          return;
        }

        let finishedHandled = false;
        const completeClose = () => {
          if (!active || finishedHandled) {
            return;
          }
          finishedHandled = true;
          if (safetyTimerRef.current) {
            clearTimeout(safetyTimerRef.current);
            safetyTimerRef.current = null;
          }
          setIsExiting(false);
          setRendered(false);
        };

        const closeAnim = Animated.parallel([
          Animated.timing(cardOpacity, {
            toValue: 0,
            duration: POPUP_MOTION.closeDurationMs,
            easing: CLOSE_CURVE,
            useNativeDriver: true,
          }),
          Animated.timing(cardTranslateX, {
            toValue: closeDx,
            duration: POPUP_MOTION.closeDurationMs,
            easing: CLOSE_CURVE,
            useNativeDriver: true,
          }),
          Animated.timing(cardTranslateY, {
            toValue: closeDy,
            duration: POPUP_MOTION.closeDurationMs,
            easing: CLOSE_CURVE,
            useNativeDriver: true,
          }),
          Animated.timing(cardScale, {
            toValue: closeScale,
            duration: POPUP_MOTION.closeDurationMs,
            easing: CLOSE_CURVE,
            useNativeDriver: true,
          }),
          Animated.timing(backdropOpacity, {
            toValue: 0,
            duration: POPUP_MOTION.closeDurationMs,
            easing: CLOSE_CURVE,
            useNativeDriver: true,
          }),
        ]);
        animRef.current = closeAnim;
        closeAnim.start(({finished}) => {
          if (finished) {
            completeClose();
          }
        });

        safetyTimerRef.current = setTimeout(
          completeClose,
          POPUP_MOTION.closeDurationMs + 28,
        );
      };

      runClose();
    } else {
      wasVisibleRef.current = false;
    }

    return () => {
      active = false;
    };
  }, [
    visible,
    windowWidth,
    windowHeight,
    backdropOpacity,
    cardOpacity,
    cardTranslateX,
    cardTranslateY,
    cardScale,
  ]);

  if (!rendered) {
    return null;
  }

  return (
    <Modal
      visible={rendered}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="none"
      onRequestClose={() => {
        if (!isExiting) {
          onRequestClose();
        }
      }}>
      <View
        style={[
          styles.modalRoot,
          containerStyle,
          keyboardHeight > 0 && Platform.OS !== 'ios'
            ? {
                paddingBottom: keyboardHeight + 14,
                paddingTop: Math.max(24, (StatusBar.currentHeight ?? 24) + 8),
              }
            : null,
        ]}>
        <Animated.View
          pointerEvents="none"
          style={[styles.fill, {opacity: backdropOpacity}]}>
          <NativeBackdropBlur blurRadius={40} />
          <Svg width="100%" height="100%" style={styles.fill}>
            <Defs>
              <RadialGradient id={glowId} cx="50%" cy="42%" r="65%">
                <Stop
                  offset="0%"
                  stopColor={
                    tintTone === 'emergency'
                      ? COLORS.emergencyRed
                      : COLORS.primaryAccent
                  }
                  stopOpacity={tintTone === 'emergency' ? '0.16' : '0.18'}
                />
                <Stop offset="100%" stopColor={COLORS.black} stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Rect width="100%" height="100%" fill={`url(#${glowId})`} />
          </Svg>
          <View
            style={[
              styles.fill,
              tintTone === 'emergency'
                ? styles.emergencyScrim
                : styles.neutralScrim,
            ]}
          />
        </Animated.View>

        {onBackdropPress && !isExiting ? (
          <Pressable
            style={styles.fill}
            onPress={onBackdropPress}
            accessibilityLabel="Dismiss dialog"
          />
        ) : null}

        <Animated.View
          pointerEvents={isExiting ? 'none' : 'box-none'}
          style={[
            contentWrapperStyle,
            keyboardHeight > 0 && Platform.OS !== 'ios'
              ? {
                  maxHeight: Math.max(240, windowHeight - keyboardHeight - 40),
                }
              : null,
            {
              opacity: cardOpacity,
              transform: [
                {translateX: cardTranslateX},
                {translateY: cardTranslateY},
                {scale: cardScale},
              ],
            },
          ]}>
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: {
    ...StyleSheet.absoluteFillObject,
  },
  modalRoot: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  neutralScrim: {
    backgroundColor: 'rgba(12, 18, 28, 0.24)',
  },
  emergencyScrim: {
    backgroundColor: 'rgba(32, 8, 8, 0.28)',
  },
});

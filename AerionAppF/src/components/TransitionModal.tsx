import React, {useEffect, useId, useRef, useState} from 'react';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, {Defs, RadialGradient, Rect, Stop} from 'react-native-svg';
import {COLORS, POPUP_MOTION} from '../theme/theme';
import {NativeBackdropBlur} from './NativeBackdropBlur';
import {
  acquireTransitionLock,
  queryReduceMotion,
  useSystemReduceMotion,
} from './TransitionCoordinator';

const OPEN_CURVE = Easing.bezier(0.22, 1, 0.36, 1);
const BACKDROP_OPEN_CURVE = Easing.out(Easing.ease);
const CLOSE_CURVE = Easing.in(Easing.ease);

export interface AnimatedPopupModalProps {
  visible: boolean;
  onRequestClose: () => void;
  onBackdropPress?: () => void;
  tintTone?: 'neutral' | 'emergency';
  containerStyle?: StyleProp<ViewStyle>;
  contentWrapperStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * Shared animated popup / modal wrapper delivering:
 * - Open (`380ms`): backdrop `opacity 0 -> 1` (240ms ease-out), container
 *   `opacity 0 -> 1`, `translateY 10 -> 0`, `scale 0.96 -> 1` (`cubic-bezier(0.22, 1, 0.36, 1)`).
 * - Close (`220ms`): touches disabled inside popup, container `opacity 1 -> 0`,
 *   `translateY 0 -> -8`, `scale 1 -> 0.97`, backdrop `opacity 1 -> 0` (`Easing.in(Easing.ease)`).
 *   Unmounts the underlying `<Modal>` ONLY after exit completes.
 * - Full Reduced Motion respect (instant 0ms switch) + unmount timer cleanup.
 */
export function AnimatedPopupModal({
  visible,
  onRequestClose,
  onBackdropPress,
  tintTone = 'neutral',
  containerStyle,
  contentWrapperStyle,
  children,
}: AnimatedPopupModalProps) {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const glowId = `popup-modal-glow-${safeId}`;

  const {reduceMotionRef} = useSystemReduceMotion();
  const [rendered, setRendered] = useState(visible);
  const [isExiting, setIsExiting] = useState(false);

  const backdropOpacity = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const cardOpacity = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const cardTranslateY = useRef(
    new Animated.Value(visible ? 0 : POPUP_MOTION.openTranslateY),
  ).current;
  const cardScale = useRef(
    new Animated.Value(visible ? 1 : POPUP_MOTION.openScale),
  ).current;

  const animRef = useRef<Animated.CompositeAnimation | null>(null);
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const releaseLockRef = useRef<(() => void) | null>(null);
  const renderedRef = useRef(rendered);
  renderedRef.current = rendered;

  const releaseActiveLock = () => {
    releaseLockRef.current?.();
    releaseLockRef.current = null;
  };

  useEffect(() => {
    return () => {
      animRef.current?.stop();
      if (safetyTimerRef.current) {
        clearTimeout(safetyTimerRef.current);
      }
      releaseActiveLock();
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
      releaseActiveLock();
    };

    if (visible) {
      clearPending();
      setIsExiting(false);
      setRendered(true);

      const runOpen = async () => {
        const reduced = await queryReduceMotion();
        reduceMotionRef.current = reduced;
        if (!active) {
          return;
        }
        if (reduced) {
          backdropOpacity.setValue(1);
          cardOpacity.setValue(1);
          cardTranslateY.setValue(0);
          cardScale.setValue(1);
          return;
        }

        backdropOpacity.setValue(0);
        cardOpacity.setValue(0);
        cardTranslateY.setValue(POPUP_MOTION.openTranslateY);
        cardScale.setValue(POPUP_MOTION.openScale);

        releaseLockRef.current = acquireTransitionLock(
          POPUP_MOTION.openDurationMs + 40,
        );

        const openAnim = Animated.parallel([
          Animated.timing(backdropOpacity, {
            toValue: 1,
            duration: POPUP_MOTION.backdropInDurationMs,
            easing: BACKDROP_OPEN_CURVE,
            useNativeDriver: true,
          }),
          Animated.timing(cardOpacity, {
            toValue: 1,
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
        openAnim.start(() => {
          if (active) {
            releaseActiveLock();
          }
        });
      };

      runOpen();
    } else if (renderedRef.current) {
      clearPending();
      setIsExiting(true);

      const runClose = async () => {
        const reduced = await queryReduceMotion();
        reduceMotionRef.current = reduced;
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
          releaseActiveLock();
          setIsExiting(false);
          setRendered(false);
        };

        releaseLockRef.current = acquireTransitionLock(
          POPUP_MOTION.closeDurationMs + 40,
        );

        const closeAnim = Animated.parallel([
          Animated.timing(cardOpacity, {
            toValue: 0,
            duration: POPUP_MOTION.closeDurationMs,
            easing: CLOSE_CURVE,
            useNativeDriver: true,
          }),
          Animated.timing(cardTranslateY, {
            toValue: POPUP_MOTION.closeTranslateY,
            duration: POPUP_MOTION.closeDurationMs,
            easing: CLOSE_CURVE,
            useNativeDriver: true,
          }),
          Animated.timing(cardScale, {
            toValue: POPUP_MOTION.closeScale,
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
    }

    return () => {
      active = false;
    };
  }, [
    visible,
    backdropOpacity,
    cardOpacity,
    cardTranslateY,
    cardScale,
    reduceMotionRef,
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
      <View style={[styles.modalRoot, containerStyle]}>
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
            {
              opacity: cardOpacity,
              transform: [{translateY: cardTranslateY}, {scale: cardScale}],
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

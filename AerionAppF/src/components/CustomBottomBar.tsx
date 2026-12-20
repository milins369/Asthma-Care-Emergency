import {ChevronUp, Phone, ShieldAlert, X} from 'lucide-react-native';
import React, {useEffect, useRef, useState} from 'react';
import {
  Animated as RNAnimated,
  Dimensions,
  Linking,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  interpolateColor,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import {
  FONT_FAMILIES,
  MOTION,
  RADII,
  SHADOWS,
  SPACING,
  TYPOGRAPHY,
  smoothFadeIn,
  tooltipEnter,
  tooltipExit,
  useReducedMotion,
} from '../theme/theme';
import type {Caretaker} from '../types/models';
import {resolveFirstName} from '../utils/validation';
import {
  triggerHapticLight,
  triggerHapticSuccess,
  triggerHapticWarning,
} from '../utils/haptics';
import {AnimatedPressable} from './AnimatedPressable';
import {
  ChatbotDockIcon,
  HumanTriggersDockIcon,
  MedicineKitDockIcon,
  SmartwatchVitalsDockIcon,
  type DockIconProps,
} from './BottomDockIcons';
import {FrostedGlassLayer} from './FrostedGlassOverlay';
import {PopBadge} from './MotionPrimitives';
import {useOpeningTransition} from './OpeningTransitionContext';
import {PrimaryButton} from './PrimaryButton';
import {AnimatedPopupModal} from './TransitionModal';

export type BottomTabKey = 'Medications' | 'Tab2' | 'Tab3' | 'Tab4';

export interface CustomBottomBarProps {
  activeTab?: BottomTabKey | 'Home';
  onSelectTab: (tab: BottomTabKey) => void;
  caretakers?: Caretaker[];
  patientName?: string;
}

const {height: SCREEN_HEIGHT} = Dimensions.get('window');
const DOCK_HEIGHT = 72;
const DOCK_BOTTOM_OFFSET = Platform.OS === 'ios' ? 22 : 16;
const SOS_SIZE = 70;
const SWIPE_TRACK_HEIGHT = Math.min(340, Math.max(240, SCREEN_HEIGHT * 0.42));
const SOS_TRIGGER_THRESHOLD = SWIPE_TRACK_HEIGHT * 0.82;

/**
 * Floating frosted dock with Black resting SOS orb that smoothly converts to Red
 * while swiping upward, concentric pulse rings, and RED Emergency Confirmation Modal.
 */
export function CustomBottomBar({
  activeTab = 'Home',
  onSelectTab,
  caretakers = [],
  patientName = 'Patient',
}: CustomBottomBarProps) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(
    () => createStyles(colors, isDark),
    [colors, isDark],
  );
  const reduceMotion = useReducedMotion();
  const openingTransition = useOpeningTransition();
  const sosAnchorRef = useRef<View | null>(null);
  const prevMorphModeRef = useRef(openingTransition.mode);

  const [confirmModalVisible, setConfirmModalVisible] = useState(false);
  const [emergencyActive, setEmergencyActive] = useState(false);
  const [tapHintVisible, setTapHintVisible] = useState(false);

  const dragY = useSharedValue(0);
  const isDragging = useSharedValue(0);
  const crossedThreshold = useSharedValue(false);
  const idlePulse = useSharedValue(0);
  const sosArrivalScale = useSharedValue(1);

  const measureSosAnchor = () => {
    if (!openingTransition.hasProvider || !sosAnchorRef.current) {
      return;
    }
    openingTransition.measureOverlayRelative(
      cb => sosAnchorRef.current?.measureInWindow?.(cb),
      rect => openingTransition.registerSosTarget(rect),
    );
  };

  useEffect(() => {
    const prevMode = prevMorphModeRef.current;
    prevMorphModeRef.current = openingTransition.mode;
    if (prevMode === 'home' && openingTransition.mode === 'done' && !reduceMotion) {
      sosArrivalScale.value = withSequence(
        withTiming(1.09, {duration: 170, easing: Easing.out(Easing.quad)}),
        withSpring(1, MOTION.elasticDockSpring),
      );
    }
  }, [openingTransition.mode, reduceMotion, sosArrivalScale]);

  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(idlePulse);
      idlePulse.value = 0;
      return;
    }
    idlePulse.value = withRepeat(
      withSequence(
        withTiming(1, {duration: 1400, easing: Easing.out(Easing.quad)}),
        withTiming(0, {duration: 1400, easing: Easing.in(Easing.quad)}),
      ),
      -1,
      false,
    );
    return () => cancelAnimation(idlePulse);
  }, [idlePulse, reduceMotion]);

  const showTapGuidance = () => {
    setTapHintVisible(true);
    setTimeout(() => setTapHintVisible(false), 2200);
  };

  const openConfirmationModal = () => {
    triggerHapticSuccess();
    setEmergencyActive(false);
    setConfirmModalVisible(true);
  };

  const panGesture = Gesture.Pan()
    .onBegin(() => {
      crossedThreshold.value = false;
      isDragging.value = withTiming(1, {duration: 150});
      runOnJS(triggerHapticLight)();
    })
    .onUpdate(event => {
      const rawUpward = Math.min(0, event.translationY);
      const dampedUpward =
        Math.abs(rawUpward) > SWIPE_TRACK_HEIGHT
          ? -SWIPE_TRACK_HEIGHT -
            (Math.abs(rawUpward) - SWIPE_TRACK_HEIGHT) * 0.22
          : rawUpward;
      dragY.value = dampedUpward;

      const progressDist = Math.abs(dampedUpward);
      if (progressDist >= SOS_TRIGGER_THRESHOLD && !crossedThreshold.value) {
        crossedThreshold.value = true;
        runOnJS(triggerHapticWarning)();
      } else if (
        progressDist < SOS_TRIGGER_THRESHOLD &&
        crossedThreshold.value
      ) {
        crossedThreshold.value = false;
      }
    })
    .onEnd(event => {
      const movedDistance = Math.abs(dragY.value);
      const reachedMidScreen = movedDistance >= SOS_TRIGGER_THRESHOLD;

      if (reachedMidScreen) {
        runOnJS(openConfirmationModal)();
      } else if (Math.abs(event.translationY) < 12) {
        runOnJS(showTapGuidance)();
      }

      dragY.value = withSpring(0, MOTION.elasticDockSpring);
      isDragging.value = withTiming(0, {duration: 200});
      crossedThreshold.value = false;
    });

  const sosThumbAnimatedStyle = useAnimatedStyle(() => {
    const progress = interpolate(
      Math.abs(dragY.value),
      [0, SOS_TRIGGER_THRESHOLD],
      [0, 1],
      Extrapolation.CLAMP,
    );
    const scale = interpolate(progress, [0, 1], [1, 1.18], Extrapolation.CLAMP);
    const backgroundColor = interpolateColor(
      progress,
      [0, 0.35, 0.75, 1],
      [
        isDark ? '#262A31' : '#000000',
        colors.emergencyRedMid,
        colors.emergencyRed,
        colors.emergencyRedDeep,
      ],
    );

    return {
      transform: [
        {translateY: dragY.value},
        {scale: scale * sosArrivalScale.value},
      ],
      backgroundColor,
    };
  });

  const sosTextAnimatedStyle = useAnimatedStyle(() => ({
    color: '#FFFFFF',
  }));

  const idleBreathStyle = useAnimatedStyle(() => ({
    transform: [{scale: 1 + idlePulse.value * 0.16}],
    opacity: (1 - isDragging.value) * (0.28 - idlePulse.value * 0.22),
  }));

  const outerPulseRingStyle = useAnimatedStyle(() => {
    const progress = interpolate(
      Math.abs(dragY.value),
      [0, SOS_TRIGGER_THRESHOLD],
      [0, 1],
      Extrapolation.CLAMP,
    );
    const scale = interpolate(progress, [0, 1], [1, 1.82], Extrapolation.CLAMP);
    const opacity = interpolate(
      progress,
      [0, 0.15, 1],
      [0, 0.55, 0.9],
      Extrapolation.CLAMP,
    );
    return {
      transform: [{translateY: dragY.value}, {scale}],
      opacity: isDragging.value * opacity,
    };
  });

  const innerPulseRingStyle = useAnimatedStyle(() => {
    const progress = interpolate(
      Math.abs(dragY.value),
      [0, SOS_TRIGGER_THRESHOLD],
      [0, 1],
      Extrapolation.CLAMP,
    );
    const scale = interpolate(progress, [0, 1], [1, 1.44], Extrapolation.CLAMP);
    return {
      transform: [{translateY: dragY.value}, {scale}],
      opacity: isDragging.value * 0.7,
    };
  });

  const trackAnimatedStyle = useAnimatedStyle(() => ({
    opacity: isDragging.value,
  }));

  const trackFillAnimatedStyle = useAnimatedStyle(() => {
    const progress = interpolate(
      Math.abs(dragY.value),
      [0, SWIPE_TRACK_HEIGHT],
      [0, 1],
      Extrapolation.CLAMP,
    );
    const height = interpolate(
      progress,
      [0, 1],
      [42, SWIPE_TRACK_HEIGHT + 16],
      Extrapolation.CLAMP,
    );
    const backgroundColor = interpolateColor(
      progress,
      [0, 0.4, 1],
      [
        isDark ? '#262A31' : '#000000',
        colors.emergencyRedMid,
        colors.emergencyRedDeep,
      ],
    );
    return {
      height,
      backgroundColor,
    };
  });

  const handleConfirmYes = () => {
    setEmergencyActive(true);
  };

  const handleConfirmNo = () => {
    setConfirmModalVisible(false);
    setEmergencyActive(false);
  };

  const callNumber = (phoneNumber: string) => {
    const sanitized = phoneNumber.replace(/[^\d+]/g, '');
    Linking.openURL(`tel:${sanitized}`).catch(() => {});
  };

  const renderTab = (
    key: BottomTabKey,
    label: string,
    Icon: React.ComponentType<DockIconProps>,
    testId: string,
  ) => {
    const isActive = activeTab === key;
    return (
      <AnimatedPressable
        key={key}
        onPress={() => onSelectTab(key)}
        scaleTo={0.93}
        hoverScaleTo={1.04}
        style={styles.tabButton}
        testID={testId}
        accessibilityRole="tab"
        accessibilityLabel={label}
        accessibilityState={{selected: isActive}}>
        <PopBadge activeKey={isActive}>
          <View
            style={[styles.tabIconPill, isActive && styles.tabIconPillActive]}>
            <Icon
              size={30}
              color={isActive && isDark ? '#1A1D21' : colors.textPrimary}
              strokeWidth={isActive ? 1.7 : 1.5}
            />
          </View>
        </PopBadge>
      </AnimatedPressable>
    );
  };

  return (
    <>
      {/* Glowing vertical swipe-up guide track */}
      <Animated.View
        pointerEvents="none"
        style={[styles.trackOverlayWrapper, trackAnimatedStyle]}>
        <View style={styles.trackShell}>
          <View style={styles.trackHeaderPill}>
            <ChevronUp size={15} color={isDark ? colors.emergencyRed : colors.emergencyRedDeep} />
            <Text style={styles.trackInstruction}>
              Swipe up to mid-screen for SOS
            </Text>
          </View>
          <View style={styles.trackRail}>
            <FrostedGlassLayer
              blurRadius={32}
              tintColor={colors.emergencyRed}
              veilOpacity={0.5}
            />
            <View style={styles.thresholdMarker} />
            <Animated.View
              style={[styles.trackProgressFill, trackFillAnimatedStyle]}
            />
          </View>
        </View>
      </Animated.View>

      {tapHintVisible ? (
        <Animated.View
          entering={tooltipEnter}
          exiting={tooltipExit}
          style={styles.tapHintPill}>
          <Text style={styles.tapHintText}>
            Swipe SOS upward toward center for emergency
          </Text>
        </Animated.View>
      ) : null}

      {/* Floating Frosted Glass Pill Dock */}
      <View style={styles.dockAnchor} pointerEvents="box-none">
        <View style={styles.floatingDock}>
          <FrostedGlassLayer blurRadius={38} veilOpacity={0.56} />
          <RNAnimated.View
            style={[
              styles.sideGroup,
              openingTransition.isOverlayActive &&
              openingTransition.mode === 'home'
                ? {
                    opacity: openingTransition.contentRevealAnim,
                    transform: [
                      {
                        translateY:
                          openingTransition.contentRevealAnim.interpolate({
                            inputRange: [0, 1],
                            outputRange: [8, 0],
                          }),
                      },
                    ],
                  }
                : undefined,
            ]}>
            {renderTab(
              'Medications',
              'Reminders',
              MedicineKitDockIcon,
              'bottom-tab-medications',
            )}
            {renderTab(
              'Tab2',
              'Add Wearable',
              SmartwatchVitalsDockIcon,
              'bottom-tab-2',
            )}
          </RNAnimated.View>

          <View style={styles.centerGap} />

          <RNAnimated.View
            style={[
              styles.sideGroup,
              openingTransition.isOverlayActive &&
              openingTransition.mode === 'home'
                ? {
                    opacity: openingTransition.contentRevealAnim,
                    transform: [
                      {
                        translateY:
                          openingTransition.contentRevealAnim.interpolate({
                            inputRange: [0, 1],
                            outputRange: [8, 0],
                          }),
                      },
                    ],
                  }
                : undefined,
            ]}>
            {renderTab(
              'Tab3',
              'Breathwork',
              HumanTriggersDockIcon,
              'bottom-tab-3',
            )}
            {renderTab('Tab4', 'FAQs', ChatbotDockIcon, 'bottom-tab-4')}
          </RNAnimated.View>
        </View>

        {/* Elevated Circular Swipe-Up SOS Orb (Black at rest -> Red on swipe) */}
        <View style={styles.sosWrapper} pointerEvents="box-none">
          <Animated.View
            pointerEvents="none"
            style={[styles.idleBreathRing, idleBreathStyle]}
          />
          <Animated.View
            pointerEvents="none"
            style={[styles.pulseRingOuter, outerPulseRingStyle]}
          />
          <Animated.View
            pointerEvents="none"
            style={[styles.pulseRingInner, innerPulseRingStyle]}
          />

          <GestureDetector gesture={panGesture}>
            <View
              ref={sosAnchorRef}
              collapsable={false}
              onLayout={measureSosAnchor}>
              <Animated.View
                testID="sos-swipe-button"
                style={[styles.sosOrb, sosThumbAnimatedStyle]}
                accessibilityRole="button"
                accessibilityLabel="Swipe up SOS emergency button">
                <RNAnimated.View
                  style={
                    openingTransition.isOverlayActive &&
                    openingTransition.mode === 'home' &&
                    openingTransition.includeSos
                      ? {opacity: openingTransition.sosRevealAnim}
                      : undefined
                  }>
                  <Animated.Text style={[styles.sosText, sosTextAnimatedStyle]}>
                    SOS
                  </Animated.Text>
                </RNAnimated.View>
              </Animated.View>
            </View>
          </GestureDetector>
        </View>
      </View>

      {/* RED Emergency Confirmation Modal */}
      <AnimatedPopupModal
        visible={confirmModalVisible}
        tintTone="emergency"
        onRequestClose={handleConfirmNo}
        onBackdropPress={handleConfirmNo}>
        <View style={styles.modalCard} testID="emergency-confirmation-modal">
          <View style={styles.modalTopRow}>
            <View style={styles.alertIconCircle}>
              <ShieldAlert size={24} color={colors.emergencyRed} />
            </View>
            <AnimatedPressable
              onPress={handleConfirmNo}
              style={styles.modalCloseBtn}
              hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
              accessibilityRole="button"
              accessibilityLabel="Close emergency confirmation">
              <X size={18} color={colors.textPrimary} />
            </AnimatedPressable>
          </View>

          {!emergencyActive ? (
            <Animated.View entering={smoothFadeIn}>
              <Text style={styles.modalTitle}>Are you in an emergency?</Text>
              <Text style={styles.modalSubtitle}>
                Confirming will open immediate emergency calling and quick
                access to {patientName}'s caregivers.
              </Text>

              <View style={styles.modalActions}>
                <PrimaryButton
                  title="No"
                  variant="secondary"
                  onPress={handleConfirmNo}
                  style={styles.modalActionBtn}
                  testID="sos-confirm-no"
                />
                <PrimaryButton
                  title="Yes"
                  variant="danger"
                  onPress={handleConfirmYes}
                  style={styles.modalActionBtn}
                  testID="sos-confirm-yes"
                />
              </View>
            </Animated.View>
          ) : (
            <Animated.View entering={smoothFadeIn}>
              <Text style={styles.modalTitle}>Emergency Assistance</Text>
              <Text style={styles.modalSubtitle}>
                Dial emergency services immediately or call a registered
                caregiver below.
              </Text>

              <AnimatedPressable
                onPress={() => callNumber('112')}
                style={styles.emergencyDialBtn}
                accessibilityRole="button"
                accessibilityLabel="Call Emergency Services 112">
                <Phone size={18} color={colors.emergencyOnFill} />
                <Text
                  style={styles.emergencyDialText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.82}>
                  Call Emergency Services (112)
                </Text>
              </AnimatedPressable>

              {caretakers.length > 0 ? (
                <View style={styles.caretakerCallList}>
                  <Text style={styles.caretakerHeader}>
                    Registered Caregivers
                  </Text>
                  {caretakers.map(ct => (
                    <AnimatedPressable
                      key={ct.id}
                      onPress={() => callNumber(ct.phone)}
                      style={styles.caretakerCallRow}>
                      <View>
                        <Text style={styles.ctName}>{ct.fullName}</Text>
                        <Text style={styles.ctPhone}>{ct.phone}</Text>
                      </View>
                      <View style={styles.callBadge}>
                        <Phone size={14} color={colors.emergencyOnFill} />
                        <Text style={styles.callBadgeText}>
                          Call {resolveFirstName(ct) || 'Caregiver'}
                        </Text>
                      </View>
                    </AnimatedPressable>
                  ))}
                </View>
              ) : null}

              <PrimaryButton
                title="Close"
                variant="secondary"
                onPress={handleConfirmNo}
                style={styles.closeBtn}
              />
            </Animated.View>
          )}
        </View>
      </AnimatedPopupModal>
    </>
  );
}

export const SwipeUpSOS = CustomBottomBar;

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  dockAnchor: {
    position: 'absolute',
    bottom: DOCK_BOTTOM_OFFSET,
    left: SPACING.lg,
    right: SPACING.lg,
    height: DOCK_HEIGHT,
    justifyContent: 'center',
    zIndex: 40,
    elevation: 40,
  },
  floatingDock: {
    height: DOCK_HEIGHT,
    borderRadius: RADII.full,
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: isDark
      ? 'rgba(255, 255, 255, 0.12)'
      : 'rgba(255, 255, 255, 0.85)',
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 0,
    zIndex: 1,
    ...(isDark ? {elevation: 1} : SHADOWS.floatingDock),
  },
  sideGroup: {
    flex: 1,
    height: '100%',
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    gap: 2,
  },
  centerGap: {
    width: SOS_SIZE + 12,
  },
  tabButton: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 0,
    paddingHorizontal: 2,
  },
  tabIconPill: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabIconPillActive: {
    backgroundColor: colors.primaryAccent,
  },
  sosWrapper: {
    position: 'absolute',
    top: -18,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 50,
    elevation: 50,
  },
  idleBreathRing: {
    position: 'absolute',
    width: SOS_SIZE,
    height: SOS_SIZE,
    borderRadius: SOS_SIZE / 2,
    backgroundColor: colors.emergencyRedGlow,
  },
  pulseRingOuter: {
    position: 'absolute',
    width: SOS_SIZE,
    height: SOS_SIZE,
    borderRadius: SOS_SIZE / 2,
    backgroundColor: colors.emergencyRedGlow,
  },
  pulseRingInner: {
    position: 'absolute',
    width: SOS_SIZE,
    height: SOS_SIZE,
    borderRadius: SOS_SIZE / 2,
    backgroundColor: colors.emergencyRedDeepGlow,
  },
  sosOrb: {
    width: SOS_SIZE,
    height: SOS_SIZE,
    borderRadius: SOS_SIZE / 2,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    zIndex: 52,
    ...(isDark ? {elevation: 22} : SHADOWS.elevated),
  },
  sosText: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 17,
    lineHeight: 19,
    includeFontPadding: false,
    textAlign: 'center',
    textAlignVertical: 'center',
    letterSpacing: 1.2,
  },
  trackOverlayWrapper: {
    position: 'absolute',
    bottom: DOCK_HEIGHT + DOCK_BOTTOM_OFFSET + 20,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 35,
  },
  trackShell: {
    alignItems: 'center',
  },
  trackHeaderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.emergencyRedSoft,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 7,
    marginBottom: SPACING.sm,
    borderWidth: isDark ? 1 : 0,
    borderColor: colors.emergencyBorder,
    ...(isDark ? {} : SHADOWS.subtle),
  },
  trackInstruction: {
    ...TYPOGRAPHY.caption,
    color: isDark ? colors.emergencyRed : colors.emergencyRedDeep,
  },
  trackRail: {
    width: 70,
    height: SWIPE_TRACK_HEIGHT,
    borderRadius: 35,
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colors.emergencyBorder,
    justifyContent: 'flex-end',
    alignItems: 'center',
    overflow: 'hidden',
    ...(isDark ? {} : SHADOWS.subtle),
  },
  thresholdMarker: {
    position: 'absolute',
    top: SWIPE_TRACK_HEIGHT - SOS_TRIGGER_THRESHOLD,
    left: 14,
    right: 14,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.emergencyRed,
    opacity: 0.45,
  },
  trackProgressFill: {
    width: '100%',
    borderRadius: 35,
  },
  tapHintPill: {
    position: 'absolute',
    bottom: DOCK_HEIGHT + DOCK_BOTTOM_OFFSET + 36,
    alignSelf: 'center',
    backgroundColor: colors.emergencyRedDeep,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.full,
    zIndex: 45,
    ...(isDark ? {} : SHADOWS.subtle),
  },
  tapHintText: {
    ...TYPOGRAPHY.caption,
    color: '#FFFFFF',
  },
  modalCard: {
    backgroundColor: isDark ? colors.surface3 : 'rgba(255, 255, 255, 0.94)',
    borderRadius: RADII.xl,
    borderWidth: isDark ? 1 : 0,
    borderColor: isDark ? colors.modalBorderSubtle : 'transparent',
    borderTopWidth: 5,
    borderTopColor: colors.emergencyRed,
    padding: SPACING.xl,
    ...(isDark ? {} : SHADOWS.elevated),
  },
  modalTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  alertIconCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: colors.emergencyRedSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.tonalNeutral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    ...TYPOGRAPHY.screenHeader,
    color: colors.textPrimary,
    fontSize: 22,
    marginBottom: SPACING.xs,
  },
  modalSubtitle: {
    ...TYPOGRAPHY.body,
    color: colors.textSecondary,
    marginBottom: SPACING.xl,
  },
  modalActions: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  modalActionBtn: {
    flex: 1,
  },
  emergencyDialBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    minHeight: 52,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    backgroundColor: isDark ? colors.emergencyRedDeep : colors.emergencyRed,
    borderRadius: RADII.full,
    overflow: 'hidden',
    borderWidth: isDark ? 1 : 0,
    borderColor: isDark ? colors.emergencyBorder : 'transparent',
    marginBottom: SPACING.lg,
  },
  emergencyDialText: {
    ...TYPOGRAPHY.primaryButton,
    color: isDark ? '#E6E8EB' : '#FFFFFF',
    flexShrink: 1,
    includeFontPadding: false,
    textAlign: 'center',
  },
  caretakerCallList: {
    marginBottom: SPACING.lg,
  },
  caretakerHeader: {
    ...TYPOGRAPHY.sectionHeadingLabel,
    color: colors.textSecondary,
    textTransform: 'uppercase',
    marginBottom: SPACING.sm,
  },
  caretakerCallRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: RADII.lg,
    backgroundColor: colors.emergencyRedSoft,
    borderWidth: isDark ? 1 : 0,
    borderColor: colors.emergencyBorder,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  ctName: {
    ...TYPOGRAPHY.cardTitle,
    color: colors.textPrimary,
  },
  ctPhone: {
    ...TYPOGRAPHY.caption,
    color: colors.textSecondary,
  },
  callBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.emergencyRed,
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
    borderRadius: RADII.full,
  },
  callBadgeText: {
    ...TYPOGRAPHY.label,
    fontSize: 13,
    lineHeight: 16,
    includeFontPadding: false,
    textAlignVertical: 'center',
    color: colors.emergencyOnFill,
  },
  closeBtn: {
    marginTop: SPACING.xs,
  },
});

import {
  Info,
  LogOut,
  Moon,
  PhoneCall,
  Sun,
  User,
  Users,
  Wind,
  X,
} from 'lucide-react-native';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Animated as RNAnimated,
  BackHandler,
  Dimensions,
  Easing,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import {
  MOTION,
  RADII,
  SHADOWS,
  SPACING,
  TRANSITION_MOTION,
  TYPOGRAPHY,
  staggeredEntry,
  useReducedMotion,
} from '../theme/theme';
import type {UserRole} from '../types/models';
import {AerionAlertModal} from './AerionAlertModal';
import {AnimatedPressable} from './AnimatedPressable';
import {FrostedGlassLayer} from './FrostedGlassOverlay';
import {NativeBackdropBlur} from './NativeBackdropBlur';

export type DrawerDestination =
  | 'Profile'
  | 'Caretakers'
  | 'AiVoiceCall'
  | 'CheckInhaler'
  | 'CaretakerProfile'
  | 'PatientDetail'
  | 'AboutUs';

export interface SideDrawerProps {
  visible: boolean;
  role?: UserRole;
  onClose: () => void;
  onNavigate: (destination: DrawerDestination) => void;
  onSignOut: () => void;
}

const SCREEN_WIDTH = Dimensions.get('window').width;
const DRAWER_WIDTH = Math.round(SCREEN_WIDTH * 0.6);

const PATIENT_MENU_ITEMS: Array<{
  key: DrawerDestination;
  label: string;
  Icon: typeof User;
}> = [
  {key: 'Profile', label: 'Your Profile', Icon: User},
  {key: 'Caretakers', label: "Caregiver's Detail", Icon: Users},
  {key: 'AiVoiceCall', label: 'AI Voice Call', Icon: PhoneCall},
  {key: 'CheckInhaler', label: 'Check your Inhaler', Icon: Wind},
  {key: 'AboutUs', label: 'About Us', Icon: Info},
];

const CARETAKER_MENU_ITEMS: Array<{
  key: DrawerDestination;
  label: string;
  Icon: typeof User;
}> = [
  {key: 'CaretakerProfile', label: 'Your Profile', Icon: User},
  {key: 'PatientDetail', label: "Patient's Detail", Icon: Users},
  {key: 'AboutUs', label: 'About Us', Icon: Info},
];

/**
 * 60%-width frosted right drawer featuring:
 * - One-tap circular Moon/Sun Dark Mode toggle (top-left, replacing Aerion logo/name)
 * - Crisp non-wrapping menu labels
 * - Sign Out confirmation ("Do you want to sign out?")
 */
export function SideDrawer({
  visible,
  role = 'patient',
  onClose,
  onNavigate,
  onSignOut,
}: SideDrawerProps) {
  const {colors, isDark, toggleTheme} = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const reduceMotion = useReducedMotion();
  const menuItems =
    role === 'caretaker' ? CARETAKER_MENU_ITEMS : PATIENT_MENU_ITEMS;

  const [shouldRender, setShouldRender] = useState(visible);
  const [confirmSignOutVisible, setConfirmSignOutVisible] = useState(false);
  const shouldRenderRef = useRef(visible);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const themeBtnRef = useRef<View | null>(null);
  const translateX = useSharedValue(visible ? 0 : DRAWER_WIDTH);
  const backdropOpacity = useSharedValue(visible ? 1 : 0);

  const iconSwapAnim = useRef(new RNAnimated.Value(isDark ? 1 : 0)).current;
  useEffect(() => {
    RNAnimated.timing(iconSwapAnim, {
      toValue: isDark ? 1 : 0,
      duration: 280,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    }).start();
  }, [isDark, iconSwapAnim]);

  useEffect(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    if (visible) {
      shouldRenderRef.current = true;
      setShouldRender(true);
      if (reduceMotion) {
        translateX.value = 0;
        backdropOpacity.value = 1;
      } else {
        translateX.value = withSpring(0, MOTION.fluidSheetSpring);
        backdropOpacity.value = withTiming(1, {
          duration: TRANSITION_MOTION.drawerOpenDurationMs,
        });
      }
    } else if (shouldRenderRef.current) {
      if (reduceMotion) {
        translateX.value = DRAWER_WIDTH;
        backdropOpacity.value = 0;
        shouldRenderRef.current = false;
        setShouldRender(false);
      } else {
        translateX.value = withTiming(DRAWER_WIDTH, {
          duration: TRANSITION_MOTION.drawerCloseDurationMs,
        });
        backdropOpacity.value = withTiming(0, {duration: 180});
        closeTimerRef.current = setTimeout(() => {
          shouldRenderRef.current = false;
          setShouldRender(false);
          closeTimerRef.current = null;
        }, TRANSITION_MOTION.drawerCloseDurationMs + 16);
      }
    }

    return () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [visible, reduceMotion, translateX, backdropOpacity]);

  useEffect(() => {
    if (!visible) {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onClose]);

  const panGesture = Gesture.Pan()
    .onUpdate(e => {
      if (e.translationX > 0) {
        translateX.value = Math.min(DRAWER_WIDTH, e.translationX);
      }
    })
    .onEnd(e => {
      if (e.translationX > DRAWER_WIDTH * 0.28 || e.velocityX > 360) {
        translateX.value = withTiming(DRAWER_WIDTH, {duration: 180});
        backdropOpacity.value = withTiming(0, {duration: 180});
        runOnJS(onClose)();
      } else {
        translateX.value = withSpring(0, MOTION.fluidSheetSpring);
      }
    });

  const drawerStyle = useAnimatedStyle(() => ({
    transform: [{translateX: translateX.value}],
  }));

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const handleToggleTheme = () => {
    if (themeBtnRef.current && themeBtnRef.current.measureInWindow) {
      themeBtnRef.current.measureInWindow((x, y, w, h) => {
        toggleTheme({cx: x + w / 2, cy: y + h / 2});
      });
    } else {
      toggleTheme();
    }
  };

  if (!shouldRender && !confirmSignOutVisible) {
    return null;
  }

  const iconRotate = iconSwapAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });
  const iconScale = iconSwapAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 0.72, 1],
  });

  return (
    <>
      {shouldRender ? (
        <View
          style={styles.overlayRoot}
          pointerEvents={visible ? 'auto' : 'none'}
          testID="side-drawer-overlay">
          <Animated.View style={[styles.backdrop, backdropStyle]}>
            <NativeBackdropBlur blurRadius={15} excludeAncestors={2} />
            <View pointerEvents="none" style={styles.backdropScrim} />
            <Pressable
              style={styles.backdropPressable}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close menu overlay"
              testID="drawer-backdrop"
            />
          </Animated.View>

          <GestureDetector gesture={panGesture}>
            <Animated.View
              style={[styles.drawerPanel, drawerStyle]}
              testID="side-drawer-panel">
              <FrostedGlassLayer
                blurRadius={38}
                excludeAncestors={2}
                veilOpacity={isDark ? 0.88 : 0.78}
              />
              <View style={styles.drawerHeader}>
                <View ref={themeBtnRef} collapsable={false}>
                  <AnimatedPressable
                    captureOrigin={false}
                    onPress={handleToggleTheme}
                    scaleTo={0.88}
                    style={styles.themeToggleCircle}
                    hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}
                    accessibilityRole="button"
                    accessibilityLabel={
                      isDark ? 'Switch to light mode' : 'Switch to dark mode'
                    }
                    testID="drawer-theme-toggle">
                    <RNAnimated.View
                      style={{
                        transform: [{rotate: iconRotate}, {scale: iconScale}],
                      }}>
                      {isDark ? (
                        <Sun
                          size={20}
                          color={colors.warmAlert}
                          strokeWidth={2}
                        />
                      ) : (
                        <Moon
                          size={20}
                          color={colors.textPrimary}
                          strokeWidth={2}
                        />
                      )}
                    </RNAnimated.View>
                  </AnimatedPressable>
                </View>

                <AnimatedPressable
                  onPress={onClose}
                  style={styles.closeBtn}
                  hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}
                  accessibilityRole="button"
                  accessibilityLabel="Close navigation drawer">
                  <X size={18} color={colors.textPrimary} />
                </AnimatedPressable>
              </View>

              <View style={styles.menuList}>
                {menuItems.map(({key, label, Icon}, index) => (
                  <Animated.View key={key} entering={staggeredEntry(index)}>
                    <AnimatedPressable
                      onPress={() => {
                        onClose();
                        onNavigate(key);
                      }}
                      style={styles.menuRow}
                      testID={`drawer-item-${key}`}>
                      <View style={styles.menuIconPill}>
                        <Icon
                          size={18}
                          color={colors.textPrimary}
                          strokeWidth={1.85}
                        />
                      </View>
                      <Text
                        style={styles.menuLabel}
                        numberOfLines={1}>
                        {label}
                      </Text>
                    </AnimatedPressable>
                  </Animated.View>
                ))}
              </View>

              <View style={styles.footer}>
                <AnimatedPressable
                  onPress={() => {
                    onClose();
                    setConfirmSignOutVisible(true);
                  }}
                  style={styles.signOutBtn}
                  testID="drawer-sign-out">
                  <View style={styles.signOutIconPill}>
                    <LogOut
                      size={15}
                      color={isDark ? colors.emergencyRed : colors.emergencyRedDeep}
                      strokeWidth={2.2}
                    />
                  </View>
                  <Text style={styles.signOutText} numberOfLines={1}>
                    Sign Out
                  </Text>
                </AnimatedPressable>
              </View>
            </Animated.View>
          </GestureDetector>
        </View>
      ) : null}

      <AerionAlertModal
        visible={confirmSignOutVisible}
        title="Sign Out"
        message="Do you want to sign out?"
        confirmLabel="Yes"
        cancelLabel="No"
        destructive
        onCancel={() => setConfirmSignOutVisible(false)}
        onConfirm={() => {
          setConfirmSignOutVisible(false);
          onSignOut();
        }}
      />
    </>
  );
}

export const RightDrawer = SideDrawer;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    overlayRoot: {
      ...StyleSheet.absoluteFillObject,
      zIndex: 999,
      elevation: 32,
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
    },
    backdropScrim: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: isDark
        ? 'rgba(0, 0, 0, 0.56)'
        : 'rgba(18, 28, 42, 0.08)',
    },
    backdropPressable: {
      flex: 1,
    },
    drawerPanel: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      width: DRAWER_WIDTH,
      backgroundColor: 'transparent',
      overflow: 'hidden',
      borderLeftWidth: 1,
      borderLeftColor: isDark
        ? 'rgba(255, 255, 255, 0.10)'
        : 'rgba(255, 255, 255, 0.94)',
      paddingTop:
        Platform.OS === 'android'
          ? Math.max(StatusBar.currentHeight ?? 0, 28) + SPACING.lg
          : SPACING.xxl + 12,
      paddingBottom: Platform.OS === 'android' ? SPACING.xxxl : SPACING.xxl,
      paddingHorizontal: SPACING.md,
      justifyContent: 'space-between',
      ...(isDark ? {} : SHADOWS.elevated),
    },
    drawerHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingBottom: SPACING.lg,
      borderBottomWidth: 1,
      borderBottomColor: colors.hairline,
    },
    themeToggleCircle: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: isDark ? colors.surface2 : colors.tonalBlue,
      borderWidth: 1,
      borderColor: isDark ? colors.cardBorderSubtle : colors.softBlueBorder,
      alignItems: 'center',
      justifyContent: 'center',
    },
    closeBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: colors.tonalNeutral,
      alignItems: 'center',
      justifyContent: 'center',
    },
    menuList: {
      flex: 1,
      paddingTop: SPACING.xl,
      gap: SPACING.sm,
    },
    menuRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 54,
      paddingVertical: SPACING.sm,
      paddingHorizontal: SPACING.sm + 2,
      borderRadius: RADII.lg,
      backgroundColor: isDark ? colors.surface2 : colors.tonalNeutral,
      borderWidth: isDark ? 1 : 0,
      borderColor: isDark ? colors.cardBorderSubtle : 'transparent',
      gap: SPACING.sm + 2,
    },
    menuIconPill: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: colors.tonalBlue,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    menuLabel: {
      ...TYPOGRAPHY.label,
      fontSize: 13.5,
      lineHeight: 18,
      flex: 1,
      color: colors.textPrimary,
      includeFontPadding: false,
    },
    footer: {
      paddingTop: SPACING.md,
      borderTopWidth: 1,
      borderTopColor: colors.hairline,
    },
    signOutBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.sm,
      minHeight: 48,
      paddingHorizontal: SPACING.md,
      borderRadius: RADII.full,
      backgroundColor: colors.emergencyRedSoft,
      borderWidth: 1,
      borderColor: colors.emergencyBorder,
      ...(isDark
        ? {}
        : {
            shadowColor: colors.emergencyRed,
            shadowOffset: {width: 0, height: 4},
            shadowOpacity: 0.14,
            shadowRadius: 10,
            elevation: 3,
          }),
    },
    signOutIconPill: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: isDark ? colors.surface3 : colors.white,
      alignItems: 'center',
      justifyContent: 'center',
    },
    signOutText: {
      ...TYPOGRAPHY.cardTitle,
      fontSize: 15,
      lineHeight: 18,
      includeFontPadding: false,
      color: isDark ? colors.emergencyRed : colors.emergencyRedDeep,
    },
  });

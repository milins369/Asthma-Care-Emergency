import {
  Info,
  LogOut,
  PhoneCall,
  User,
  Users,
  Wind,
  X,
} from 'lucide-react-native';
import React, {useEffect, useRef, useState} from 'react';
import {
  BackHandler,
  Dimensions,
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
import {
  COLORS,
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
import {AnimatedPressable} from './AnimatedPressable';
import {AppLogo} from './AppLogo';
import {BrandWordmark} from './BrandWordmark';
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
const DRAWER_WIDTH = SCREEN_WIDTH * 0.5;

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
 * Edge-to-edge 50% width animated right side drawer rendered full-screen
 * (no Android Modal status-bar/nav-bar top/bottom gaps) with swipe dismiss.
 */
export function SideDrawer({
  visible,
  role = 'patient',
  onClose,
  onNavigate,
  onSignOut,
}: SideDrawerProps) {
  const reduceMotion = useReducedMotion();
  const menuItems =
    role === 'caretaker' ? CARETAKER_MENU_ITEMS : PATIENT_MENU_ITEMS;

  const [shouldRender, setShouldRender] = useState(visible);
  const shouldRenderRef = useRef(visible);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const translateX = useSharedValue(visible ? 0 : DRAWER_WIDTH);
  const backdropOpacity = useSharedValue(visible ? 1 : 0);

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

  if (!shouldRender) {
    return null;
  }

  return (
    <View
      style={styles.overlayRoot}
      pointerEvents={visible ? 'auto' : 'none'}
      testID="side-drawer-overlay">
      {/* Full-height blurred overlay behind drawer (keeps HomePage recognizable while consistently frosted) */}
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

      {/* Full-height right 50% frosted Air-Blue fluid drawer */}
      <GestureDetector gesture={panGesture}>
        <Animated.View
          style={[styles.drawerPanel, drawerStyle]}
          testID="side-drawer-panel">
          <FrostedGlassLayer
            blurRadius={38}
            excludeAncestors={2}
            veilOpacity={0.78}
          />
          <View style={styles.drawerHeader}>
            <View style={styles.brandRow}>
              <AppLogo
                size={30}
                borderWidth={1.5}
                borderColor={COLORS.primaryAccent}
              />
              <BrandWordmark
                inline
                size={23}
                lineHeight={28}
                adjustsFontSizeToFit
                containerStyle={styles.brandWordmarkWrap}
              />
            </View>
            <AnimatedPressable
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}
              accessibilityRole="button"
              accessibilityLabel="Close navigation drawer">
              <X size={18} color={COLORS.black} />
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
                    <Icon size={17} color={COLORS.black} strokeWidth={1.85} />
                  </View>
                  <Text style={styles.menuLabel} numberOfLines={2}>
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
                onSignOut();
              }}
              style={styles.signOutBtn}
              testID="drawer-sign-out">
              <View style={styles.signOutIconPill}>
                <LogOut
                  size={15}
                  color={COLORS.emergencyRedDeep}
                  strokeWidth={2.2}
                />
              </View>
              <Text style={styles.signOutText}>Sign Out</Text>
            </AnimatedPressable>
          </View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

export const RightDrawer = SideDrawer;

const styles = StyleSheet.create({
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
    backgroundColor: 'rgba(18, 28, 42, 0.08)',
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
    borderLeftWidth: 1.5,
    borderLeftColor: 'rgba(255, 255, 255, 0.94)',
    paddingTop:
      Platform.OS === 'android'
        ? Math.max(StatusBar.currentHeight ?? 0, 28) + SPACING.lg
        : SPACING.xxl + 12,
    paddingBottom: Platform.OS === 'android' ? SPACING.xxxl : SPACING.xxl,
    paddingHorizontal: SPACING.md,
    justifyContent: 'space-between',
    ...SHADOWS.elevated,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: SPACING.lg,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.hairline,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    flexShrink: 1,
  },
  brandWordmarkWrap: {
    flexShrink: 1,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.tonalNeutral,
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
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.tonalNeutral,
    gap: SPACING.sm + 2,
  },
  menuIconPill: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.tonalBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuLabel: {
    ...TYPOGRAPHY.label,
    flex: 1,
    color: COLORS.black,
  },
  footer: {
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.hairline,
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    minHeight: 48,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: COLORS.emergencyRedSoft,
    borderWidth: 1,
    borderColor: 'rgba(211, 47, 47, 0.24)',
    shadowColor: COLORS.emergencyRed,
    shadowOffset: {width: 0, height: 4},
    shadowOpacity: 0.14,
    shadowRadius: 10,
    elevation: 3,
  },
  signOutIconPill: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signOutText: {
    ...TYPOGRAPHY.cardTitle,
    fontSize: 15,
    lineHeight: 18,
    includeFontPadding: false,
    color: COLORS.emergencyRedDeep,
  },
});

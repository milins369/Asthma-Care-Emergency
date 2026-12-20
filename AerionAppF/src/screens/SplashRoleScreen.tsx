import AsyncStorage from '@react-native-async-storage/async-storage';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import React, {useEffect, useRef, useState} from 'react';
import {
  Animated as RNAnimated,
  AppState,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import appConfig from '../../app.json';
import {AmbientCanvasBackground} from '../components/AmbientCanvasBackground';
import {AppLogo} from '../components/AppLogo';
import {BrandWordmark} from '../components/BrandWordmark';
import {HeroFloatDepth} from '../components/MotionPrimitives';
import {RoleSkeletonOverlay} from '../components/OpeningSkeletonOverlay';
import {useOpeningTransition} from '../components/OpeningTransitionContext';
import {PrimaryButton} from '../components/PrimaryButton';
import {
  ReusableSplashScreen,
  ScreenTransitionEntry,
} from '../components/ReusableSplashScreen';
import {useApp} from '../context/AppContext';
import {
  LAST_ACTIVE_STORAGE_KEY,
  LAST_ROUTE_STORAGE_KEY,
} from '../navigation/AppNavigator';
import type {RootStackParamList} from '../navigation/types';
import {
  RADII,
  SPLASH_MOTION,
  SPACING,
  staggeredEntry,
} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';

type Props = NativeStackScreenProps<RootStackParamList, 'SplashRole'>;

const INTRO_WHITE_LOGO_ASSET = require('../../assets/logo_intro_white.png');

// Process-level cache: play the opening animation once per cold app open,
// never replaying on in-process resets or background resumes while in RAM.
let hasCompletedIntroInProcess = false;
const RESUME_CACHE_TTL_MS = 30 * 60 * 1000;

const DASHBOARD_MORPH_ROUTES = new Set<string>([
  'Home',
  'CaretakerHome',
  'Medications',
  'Wearable',
  'PlaceholderTab',
]);

export function SplashRoleScreen({navigation, route}: Props) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const skipAnimation =
    (route.params?.skipAnimation ?? false) || hasCompletedIntroInProcess;
  const {isReady, session, patient, locationPermission} = useApp();
  const openingTransition = useOpeningTransition();

  const [phase1Finished, setPhase1Finished] = useState(skipAnimation);
  const [splashDone, setSplashDone] = useState(skipAnimation);
  const [resumeChecked, setResumeChecked] = useState(false);
  const [cachedRoute, setCachedRoute] = useState<string | null>(null);

  const morphTriggeredRef = useRef(false);
  const roleLogoRef = useRef<View | null>(null);

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'background' || state === 'inactive') {
        AsyncStorage.setItem(
          LAST_ACTIVE_STORAGE_KEY,
          String(Date.now()),
        ).catch(() => {});
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [lastAtRaw, lastRouteName] = await Promise.all([
          AsyncStorage.getItem(LAST_ACTIVE_STORAGE_KEY),
          AsyncStorage.getItem(LAST_ROUTE_STORAGE_KEY),
        ]);
        if (!mounted) {
          return;
        }
        const lastAt = Number(lastAtRaw || '0');
        if (
          lastRouteName &&
          Number.isFinite(lastAt) &&
          Date.now() - lastAt < RESUME_CACHE_TTL_MS
        ) {
          setCachedRoute(lastRouteName);
        }
      } catch {
        // Proceed normally
      } finally {
        if (mounted) {
          setResumeChecked(true);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Trigger Case 1 (signed in -> Home/Dashboard morph) or Case 2 (signed out -> center logo morph)
  useEffect(() => {
    if (skipAnimation || !phase1Finished || !isReady || !resumeChecked) {
      return;
    }
    if (morphTriggeredRef.current) {
      return;
    }
    morphTriggeredRef.current = true;

    // Always honor persisted login session (Patient or Caregiver) regardless of OS location state.
    if (session) {
      const validRestoreRoutes = new Set([
        'Home',
        'Medications',
        'Wearable',
        'Breathwork',
        'FaqChat',
        'Report',
        'Profile',
        'Caretakers',
        'CheckInhaler',
        'AboutUs',
        'CaretakerHome',
        'CaretakerProfile',
        'PatientDetail',
      ]);
      const onboardingIncomplete =
        session.role === 'patient' && patient?.onboardingCompleted === false;
      const fallback =
        session.role === 'caretaker'
          ? 'CaretakerHome'
          : onboardingIncomplete
            ? 'CompleteProfile'
            : 'Home';
      const target =
        cachedRoute &&
        validRestoreRoutes.has(cachedRoute) &&
        !onboardingIncomplete
          ? (cachedRoute as keyof RootStackParamList)
          : fallback;

      const useMorph =
        openingTransition.hasProvider && DASHBOARD_MORPH_ROUTES.has(target);
      if (useMorph) {
        openingTransition.beginMorph({
          mode: 'home',
          includeSos: target === 'Home' || target === 'Medications',
        });
      }

      hasCompletedIntroInProcess = true;
      setSplashDone(true);

      const delayMs = useMorph ? 16 : 0;
      const timer = setTimeout(() => {
        navigation.reset({
          index: 0,
          routes: [{name: target as any, params: {fromSplash: true}}],
        });
      }, delayMs);
      return () => clearTimeout(timer);
    }

    // Case 2: Not logged in -> shrink black iris into the centered 108px logo on Role screen
    if (openingTransition.hasProvider) {
      openingTransition.beginMorph({
        mode: 'role',
        includeSos: false,
      });
    }
    hasCompletedIntroInProcess = true;
    setSplashDone(true);
  }, [
    skipAnimation,
    phase1Finished,
    isReady,
    resumeChecked,
    cachedRoute,
    session,
    patient,
    locationPermission,
    openingTransition,
    navigation,
  ]);

  // If returning in-process with skipAnimation=true while signed in, redirect without replaying intro
  useEffect(() => {
    if (
      !skipAnimation ||
      !splashDone ||
      !isReady ||
      !resumeChecked ||
      (route.params?.skipAnimation ?? false)
    ) {
      return;
    }
    if (session) {
      const onboardingIncomplete =
        session.role === 'patient' && patient?.onboardingCompleted === false;
      const target =
        session.role === 'caretaker'
          ? 'CaretakerHome'
          : onboardingIncomplete
            ? 'CompleteProfile'
            : 'Home';
      navigation.reset({
        index: 0,
        routes: [{name: target as any, params: {fromSplash: true}}],
      });
    }
  }, [
    skipAnimation,
    splashDone,
    isReady,
    resumeChecked,
    session,
    patient,
    route.params?.skipAnimation,
    navigation,
  ]);

  const measureRoleLogo = () => {
    if (!openingTransition.hasProvider || !roleLogoRef.current) {
      return;
    }
    openingTransition.measureOverlayRelative(
      cb => roleLogoRef.current?.measureInWindow?.(cb),
      rect => openingTransition.registerRoleLogoTarget(rect),
    );
  };

  if (!splashDone) {
    return (
      <View style={styles.blackIntroRoot}>
        <ReusableSplashScreen
          logo={INTRO_WHITE_LOGO_ASSET}
          title={appConfig.displayName || appConfig.name}
          colors={{
            background: '#000000',
            primary: '#FFFFFF',
            text: '#FFFFFF',
            mutedText: 'rgba(255,255,255,0.72)',
          }}
          logoSize={196}
          logoRounded={false}
          exitOpacityTo={0}
          exitTranslateYTo={0}
          holdDuration={2300}
          skipExitFade={openingTransition.hasProvider}
          onFinish={() => {
            setPhase1Finished(true);
          }}
          testID="splash-brand-unit"
        />
      </View>
    );
  }

  // Prevent flashing login buttons while a signed-in user auto-transitions behind overlay
  if (isReady && session && !(route.params?.skipAnimation ?? false)) {
    return <View style={styles.blackIntroRoot} />;
  }

  const isMorphReveal = openingTransition.hasProvider && !skipAnimation;
  const showRoleSkeleton = isMorphReveal && openingTransition.isOverlayActive;
  const revealOpacity = isMorphReveal ? openingTransition.contentRevealAnim : 1;
  const revealTranslateY = isMorphReveal
    ? openingTransition.contentRevealAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [12, 0],
      })
    : 0;

  return (
    <View style={styles.root}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle={isDark ? 'light-content' : 'dark-content'}
      />
      <AmbientCanvasBackground />

      <SafeAreaView style={styles.safeArea}>
        <View style={styles.content}>
          <ScreenTransitionEntry
            skip={skipAnimation || isMorphReveal}
            originTransform={false}
            initialOpacity={1}
            translateYStart={0}
            scaleStart={1}
            duration={SPLASH_MOTION.mainEntryDurationMs}
            style={styles.entryCenter}
            testID="splash-main-entry">
            <View style={styles.brandAnchor} testID="splash-brand-unit">
              <View
                ref={roleLogoRef}
                collapsable={false}
                onLayout={measureRoleLogo}>
                <HeroFloatDepth amplitude={4} scaleRange={0.025}>
                  <AppLogo
                    size={108}
                    borderWidth={2}
                    borderColor={colors.primaryAccent}
                    backgroundColor={colors.black}
                  />
                </HeroFloatDepth>
              </View>
            </View>

            <View style={styles.roleLowerWrap}>
              <RNAnimated.View
                style={{
                  opacity: revealOpacity,
                  transform: [{translateY: revealTranslateY}],
                  alignItems: 'center',
                }}>
                <BrandWordmark
                  size={42}
                  lineHeight={49}
                  containerStyle={styles.brandTitleWrap}
                  testID="splash-brand-title"
                />
                <Animated.View
                  entering={
                    skipAnimation || isMorphReveal ? undefined : staggeredEntry(0)
                  }
                  style={styles.accentBar}
                />
              </RNAnimated.View>

              <RNAnimated.View
                style={[
                  styles.actionsContainer,
                  {
                    opacity: revealOpacity,
                    transform: [{translateY: revealTranslateY}],
                  },
                ]}>
                <Animated.View
                  entering={
                    skipAnimation || isMorphReveal ? undefined : staggeredEntry(1)
                  }
                  style={styles.actionsInner}>
                  <PrimaryButton
                    title="Patient Login"
                    variant="primary"
                    onPress={() => navigation.navigate('PatientAuthHub')}
                    style={styles.actionButton}
                    testID="role-patient-login"
                  />
                  <PrimaryButton
                    title="Caregiver Login"
                    variant="dark"
                    onPress={() => navigation.navigate('CaretakerLogin')}
                    style={styles.actionButton}
                    testID="role-caretaker-login"
                  />
                </Animated.View>
              </RNAnimated.View>

              <RoleSkeletonOverlay visible={showRoleSkeleton} />
            </View>
          </ScreenTransitionEntry>
        </View>
      </SafeAreaView>
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.white,
  },
  blackIntroRoot: {
    flex: 1,
    backgroundColor: '#000000',
  },
  safeArea: {
    flex: 1,
  },
  content: {
    flex: 1,
    paddingHorizontal: SPACING.xl,
    paddingBottom: SPACING.xl,
  },
  entryCenter: {
    flex: 1,
    justifyContent: 'center',
  },
  brandAnchor: {
    alignItems: 'center',
  },
  roleLowerWrap: {
    position: 'relative',
    width: '100%',
  },
  brandTitleWrap: {
    marginTop: 18,
  },
  accentBar: {
    width: 40,
    height: 3.5,
    borderRadius: RADII.full,
    backgroundColor: colors.primaryAccent,
    marginTop: 12,
  },
  actionsContainer: {
    marginTop: SPACING.xl,
    width: '100%',
  },
  actionsInner: {
    width: '100%',
    gap: SPACING.md,
  },
  actionButton: {
    width: '100%',
  },
});

import AsyncStorage from '@react-native-async-storage/async-storage';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import React, {useEffect, useState} from 'react';
import {AppState, SafeAreaView, StatusBar, StyleSheet, View} from 'react-native';
import Animated from 'react-native-reanimated';
import appConfig from '../../app.json';
import {AmbientCanvasBackground} from '../components/AmbientCanvasBackground';
import {AppLogo} from '../components/AppLogo';
import {BrandWordmark} from '../components/BrandWordmark';
import {HeroFloatDepth} from '../components/MotionPrimitives';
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
  COLORS,
  RADII,
  SPLASH_MOTION,
  SPACING,
  staggeredEntry,
} from '../theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'SplashRole'>;

const LOGO_ASSET = require('../../assets/logo.png');
const INTRO_WHITE_LOGO_ASSET = require('../../assets/logo_intro_white.png');

// Process-level cache: never replay full splash intro when returning from RAM/background
let hasCompletedIntroInProcess = false;
const RESUME_CACHE_TTL_MS = 30 * 60 * 1000;

export function SplashRoleScreen({navigation, route}: Props) {
  const skipAnimation =
    (route.params?.skipAnimation ?? false) || hasCompletedIntroInProcess;
  const {isReady, session, patient, locationPermission} = useApp();

  const [splashDone, setSplashDone] = useState(skipAnimation);
  const [resumeChecked, setResumeChecked] = useState(false);
  const [cachedRoute, setCachedRoute] = useState<string | null>(null);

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
          if (hasCompletedIntroInProcess || lastAt > 0) {
            hasCompletedIntroInProcess = true;
            setSplashDone(true);
          }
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

  // Redirect signed-in users immediately (restoring last cached route when resuming from RAM)
  useEffect(() => {
    if (
      !splashDone ||
      !isReady ||
      !resumeChecked ||
      (route.params?.skipAnimation ?? false) ||
      locationPermission === 'services-disabled'
    ) {
      return;
    }
    if (session && patient) {
      const validRestoreRoutes = new Set([
        'Home',
        'Medications',
        'Wearable',
        'Breathwork',
        'FaqChat',
        'Profile',
        'Caretakers',
        'CheckInhaler',
        'AboutUs',
        'CaretakerHome',
        'CaretakerProfile',
        'PatientDetail',
      ]);
      const fallback =
        session.role === 'caretaker'
          ? 'CaretakerHome'
          : patient.onboardingCompleted === false
          ? 'CompleteProfile'
          : 'Home';
      const target =
        cachedRoute &&
        validRestoreRoutes.has(cachedRoute) &&
        patient.onboardingCompleted !== false
          ? (cachedRoute as keyof RootStackParamList)
          : fallback;
      navigation.reset({
        index: 0,
        routes: [{name: target as any, params: {fromSplash: true}}],
      });
    }
  }, [
    splashDone,
    isReady,
    resumeChecked,
    cachedRoute,
    session,
    patient,
    locationPermission,
    route.params?.skipAnimation,
    navigation,
  ]);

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
          logoSize={84}
          logoRounded={false}
          exitOpacityTo={0}
          exitTranslateYTo={0}
          holdDuration={2400}
          onFinish={() => {
            hasCompletedIntroInProcess = true;
            setSplashDone(true);
          }}
          testID="splash-brand-unit"
        />
      </View>
    );
  }

  // Prevent flashing login buttons while a signed-in user auto-transitions after splash
  if (
    !skipAnimation &&
    isReady &&
    locationPermission === 'granted' &&
    session &&
    patient
  ) {
    return <View style={styles.root} />;
  }

  return (
    <View style={styles.root}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle="dark-content"
      />
      <AmbientCanvasBackground />

      <SafeAreaView style={styles.safeArea}>
        <View style={styles.content}>
          <ScreenTransitionEntry
            skip={skipAnimation}
            originTransform={false}
            initialOpacity={skipAnimation ? 1 : 0.94}
            translateYStart={skipAnimation ? 0 : 28}
            scaleStart={1}
            duration={SPLASH_MOTION.mainEntryDurationMs}
            style={styles.entryCenter}
            testID="splash-main-entry">
            <View style={styles.brandAnchor} testID="splash-brand-unit">
              <HeroFloatDepth amplitude={4} scaleRange={0.025}>
                <AppLogo
                  size={108}
                  borderWidth={2}
                  borderColor={COLORS.primaryAccent}
                  backgroundColor={COLORS.black}
                />
              </HeroFloatDepth>
              <BrandWordmark
                size={42}
                lineHeight={49}
                containerStyle={styles.brandTitleWrap}
                testID="splash-brand-title"
              />
              <Animated.View
                entering={skipAnimation ? undefined : staggeredEntry(0)}
                style={styles.accentBar}
              />
            </View>

            <Animated.View
              entering={skipAnimation ? undefined : staggeredEntry(1)}
              style={styles.actionsContainer}>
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
          </ScreenTransitionEntry>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.white,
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
    marginBottom: SPACING.md,
  },
  brandTitleWrap: {
    marginTop: 18,
  },
  accentBar: {
    width: 40,
    height: 3.5,
    borderRadius: RADII.full,
    backgroundColor: COLORS.primaryAccent,
    marginTop: 12,
  },
  actionsContainer: {
    marginTop: SPACING.xl,
    width: '100%',
    gap: SPACING.md,
  },
  actionButton: {
    width: '100%',
  },
});

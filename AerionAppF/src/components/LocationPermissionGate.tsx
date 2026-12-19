import {MapPin, ShieldAlert} from 'lucide-react-native';
import React, {useEffect, useRef, useState} from 'react';
import {
  AccessibilityInfo,
  AppState,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {useApp} from '../context/AppContext';
import {
  isLocationPermissionPromptInFlight,
  openAppPermissionSettings,
  openDeviceLocationSettings,
} from '../services/locationService';
import {
  COLORS,
  RADII,
  SPLASH_MOTION,
  SPACING,
  TYPOGRAPHY,
} from '../theme/theme';
import {AmbientCanvasBackground} from './AmbientCanvasBackground';
import {AmbientSurface} from './AmbientSurface';
import {AppLogo} from './AppLogo';
import {BrandWordmark} from './BrandWordmark';
import {FadeUpEntry} from './FadeUpEntry';
import {HeroFloatDepth, PopBadge} from './MotionPrimitives';
import {PrimaryButton} from './PrimaryButton';

/**
 * First-launch & foreground location gate shown before login/signup:
 * 1. Explains location use, server processing, and retention first (never spams OS dialogs).
 * 2. Requests minimum foreground approximate location when user continues.
 * 3. Handles denied, blocked, and Location Services OFF states with clear Retry & Settings actions.
 */
export function LocationPermissionGate({
  children,
}: {
  children: React.ReactNode;
}) {
  const {
    locationPermission,
    recheckPermissionAndServices,
    requestForegroundLocation,
  } = useApp();

  const [launchIntroReady, setLaunchIntroReady] = useState(false);
  const [displayedNonGrantedStatus, setDisplayedNonGrantedStatus] = useState<
    Exclude<typeof locationPermission, 'checking' | 'granted'> | null
  >(null);
  const hasResolvedInitialRef = useRef(false);

  useEffect(() => {
    let mounted = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const scheduleGateUnlock = async () => {
      let reduced = false;
      try {
        reduced = Boolean(await AccessibilityInfo.isReduceMotionEnabled());
      } catch {
        reduced = false;
      }
      if (!mounted) {
        return;
      }
      const delayMs = reduced
        ? SPLASH_MOTION.reducedHoldDurationMs
        : SPLASH_MOTION.holdUntilMs + SPLASH_MOTION.exitDurationMs;
      timer = setTimeout(() => {
        if (mounted) {
          setLaunchIntroReady(true);
        }
      }, delayMs);
    };

    scheduleGateUnlock();
    return () => {
      mounted = false;
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, []);

  useEffect(() => {
    recheckPermissionAndServices();

    const sub = AppState.addEventListener('change', nextState => {
      if (nextState === 'active' && !isLocationPermissionPromptInFlight()) {
        recheckPermissionAndServices();
      }
    });

    return () => {
      sub?.remove?.();
    };
  }, [recheckPermissionAndServices]);

  useEffect(() => {
    if (locationPermission !== 'checking') {
      hasResolvedInitialRef.current = true;
      if (locationPermission === 'granted') {
        setDisplayedNonGrantedStatus(null);
      } else {
        setDisplayedNonGrantedStatus(locationPermission);
      }
    }
  }, [locationPermission]);

  if (locationPermission === 'granted') {
    return <>{children}</>;
  }

  // Let SplashRoleScreen's starting animation play directly on launch instead of
  // flashing an intermediate black circle + loading spinner during permission checks.
  if (
    !launchIntroReady ||
    (!hasResolvedInitialRef.current && locationPermission === 'checking') ||
    displayedNonGrantedStatus === null
  ) {
    return <>{children}</>;
  }

  const isCheckingAction = locationPermission === 'checking';
  const effectiveStatus = isCheckingAction
    ? displayedNonGrantedStatus
    : locationPermission;

  const isExplanation = effectiveStatus === 'needs-explanation';
  const isBlocked = effectiveStatus === 'blocked';
  const isServicesOff = effectiveStatus === 'services-disabled';
  const isUnavailable = effectiveStatus === 'unavailable';

  const getTitle = () => {
    if (isExplanation) {
      return 'Share Location';
    }
    if (isServicesOff) {
      return 'Location Services Off';
    }
    if (isBlocked) {
      return 'Enable Location in Settings';
    }
    if (isUnavailable) {
      return 'Location Unavailable';
    }
    return 'Location Required';
  };

  const getDescription = () => {
    if (isExplanation) {
      return 'Aerion uses approximate foreground location while open to identify your country, state/region, and city for live AQI and linked caregiver alerts. Raw GPS is never stored.';
    }
    if (isServicesOff) {
      return 'Turn on device Location / GPS in Settings so Aerion can check air quality in your area.';
    }
    if (isBlocked) {
      return 'Location access is blocked. Open device settings to allow approximate location while using the app.';
    }
    if (isUnavailable) {
      return 'Location services are unavailable right now. Check device settings and retry.';
    }
    return 'Allow approximate foreground location so Aerion can detect your city and show live local AQI.';
  };

  return (
    <SafeAreaView style={styles.safeArea} testID="location-permission-gate">
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.white} />
      <AmbientCanvasBackground />

      <FadeUpEntry>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}>
        <View style={styles.brandBlock}>
          <AppLogo
            size={88}
            borderWidth={2}
            borderColor={COLORS.primaryAccent}
          />
          <BrandWordmark
            size={40}
            lineHeight={46}
            strokeWeight={0.85}
            containerStyle={styles.brandWordmarkWrap}
          />
        </View>

        <AmbientSurface
          backgroundColor={COLORS.tonalNeutral}
          glowColor={
            isBlocked || isServicesOff
              ? COLORS.warmAlert
              : COLORS.tonalBlueGlow
          }
          borderRadius={RADII.squircle}
          style={styles.card}>
          <HeroFloatDepth amplitude={4} durationMs={3600}>
            <PopBadge activeKey={effectiveStatus}>
              <View style={styles.iconCircle}>
                {isServicesOff || isBlocked || isUnavailable ? (
                  <ShieldAlert
                    size={28}
                    color={COLORS.emergencyRed}
                    strokeWidth={1.85}
                  />
                ) : (
                  <MapPin size={28} color={COLORS.black} strokeWidth={1.85} />
                )}
              </View>
            </PopBadge>
          </HeroFloatDepth>

          <Text style={styles.title} testID="location-gate-title">
            {getTitle()}
          </Text>

          <Text style={styles.description}>{getDescription()}</Text>

          {isExplanation ? (
            <View style={styles.actionStack}>
              <PrimaryButton
                title="Continue & Allow Location"
                variant="primary"
                loading={isCheckingAction}
                onPress={() => {
                  requestForegroundLocation();
                }}
                testID="explain-continue-location-btn"
              />
            </View>
          ) : isServicesOff ? (
            <View style={styles.actionStack}>
              <PrimaryButton
                title="Open Location Settings"
                variant="primary"
                disabled={isCheckingAction}
                onPress={() => {
                  openDeviceLocationSettings();
                }}
                testID="open-location-services-btn"
              />
              <PrimaryButton
                title="Retry Location Check"
                variant="secondary"
                loading={isCheckingAction}
                onPress={() => {
                  recheckPermissionAndServices();
                }}
                testID="retry-location-services-btn"
              />
            </View>
          ) : isBlocked ? (
            <View style={styles.actionStack}>
              <PrimaryButton
                title="Open Device Settings"
                variant="primary"
                disabled={isCheckingAction}
                onPress={() => {
                  openAppPermissionSettings();
                }}
                testID="open-app-settings-btn"
              />
              <PrimaryButton
                title="Check Permission Again"
                variant="secondary"
                loading={isCheckingAction}
                onPress={() => {
                  recheckPermissionAndServices();
                }}
                testID="recheck-location-permission-btn"
              />
            </View>
          ) : (
            <View style={styles.actionStack}>
              <PrimaryButton
                title="Retry Location Permission"
                variant="primary"
                loading={isCheckingAction}
                onPress={() => {
                  requestForegroundLocation();
                }}
                testID="retry-location-permission-btn"
              />
              <PrimaryButton
                title="Open Device Settings"
                variant="secondary"
                disabled={isCheckingAction}
                onPress={() => {
                  openAppPermissionSettings();
                }}
                testID="open-device-settings-btn"
              />
            </View>
          )}
        </AmbientSurface>
        </ScrollView>
      </FadeUpEntry>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.xxl,
  },
  brandBlock: {
    alignItems: 'center',
    marginBottom: SPACING.xl,
  },
  brandWordmarkWrap: {
    marginTop: SPACING.md,
  },
  card: {
    padding: SPACING.xl,
    alignItems: 'center',
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  title: {
    ...TYPOGRAPHY.screenHeader,
    textAlign: 'center',
    marginBottom: SPACING.sm,
  },
  description: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: SPACING.xl,
  },
  actionStack: {
    width: '100%',
    gap: SPACING.md,
  },
});

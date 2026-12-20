import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {
  ArrowRight,
  Bell,
  Droplet,
  MapPin,
  Phone,
  RefreshCw,
} from 'lucide-react-native';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Animated as RNAnimated,
  AppState,
  Linking,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import {
  AmbientSurface,
  DrawerScaleContainer,
} from '../components/AmbientSurface';
import {AnimatedPressable} from '../components/AnimatedPressable';
import {
  AqiAdvisoryCard,
  AqiAttributionFooter,
} from '../components/AqiAdvisoryCard';
import {ThickEmberText} from '../components/BrandWordmark';
import {
  CaretakerBottomBar,
  type CaretakerTabKey,
} from '../components/CaretakerBottomBar';
import {DashboardTopBar, useHeaderMetrics} from '../components/ScreenHeaderBar';
import {DashboardSkeletonOverlay} from '../components/OpeningSkeletonOverlay';
import {useOpeningTransition} from '../components/OpeningTransitionContext';
import {HeroGreeting} from '../components/HeroGreeting';
import {
  ScrollRevealView,
  SpinningIcon,
  useScrollViewportState,
} from '../components/MotionPrimitives';
import {ScreenTransitionEntry} from '../components/ReusableSplashScreen';
import {SideDrawer, type DrawerDestination} from '../components/SideDrawer';
import {useApp} from '../context/AppContext';
import {DEMO_DEFAULT_LOCATION} from '../data/constants';
import type {RootStackParamList} from '../navigation/types';
import {
  getLatestReportApi,
  type AiReportApiResponse,
} from '../services/aiService';
import {
  fetchAqiForLocation,
  isWithinAqiRefreshWindow,
} from '../services/aqiService';
import {FOREGROUND_LOCATION_CHECK_INTERVAL_MS} from '../services/locationService';
import {areLocationsSameArea} from '../utils/locationMatch';
import {
  FONT_FAMILIES,
  RADII,
  SPACING,
  TRANSITION_MOTION,
  TYPOGRAPHY,
  staggeredEntry,
  useReducedMotion,
} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import type {AqiReading, LocationData} from '../types/models';
import {resolveFirstName} from '../utils/validation';

type Props = NativeStackScreenProps<RootStackParamList, 'CaretakerHome'>;

export function CaretakerHomeScreen({navigation, route}: Props) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const {patient, session, signOut, refreshPatient} = useApp();
  const {contentTopPadding} = useHeaderMetrics();
  const fromSplash = Boolean(route.params?.fromSplash);
  const openingTransition = useOpeningTransition();
  const reduceMotion = useReducedMotion();
  const {scrollBottom, handleScroll, handleContainerLayout} =
    useScrollViewportState();

  const arrowNudge = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(arrowNudge);
      arrowNudge.value = 0;
      return;
    }
    arrowNudge.value = withRepeat(
      withSequence(
        withTiming(4, {duration: 900, easing: Easing.inOut(Easing.quad)}),
        withTiming(0, {duration: 900, easing: Easing.inOut(Easing.quad)}),
      ),
      -1,
      false,
    );
    return () => cancelAnimation(arrowNudge);
  }, [arrowNudge, reduceMotion]);

  const arrowStyle = useAnimatedStyle(() => ({
    transform: [{translateX: arrowNudge.value}],
  }));

  const [drawerOpen, setDrawerOpen] = useState(false);
  const scrollViewRef = useRef<ScrollView>(null);

  const scrollToDashboardTop = useCallback(() => {
    setDrawerOpen(false);
    scrollViewRef.current?.scrollTo({y: 0, animated: true});
  }, []);

  const scrollToTopAt = route.params?.scrollToTopAt;
  useEffect(() => {
    if (scrollToTopAt) {
      scrollViewRef.current?.scrollTo({y: 0, animated: true});
    }
  }, [scrollToTopAt]);
  const caretakerFirstName =
    resolveFirstName(session?.caretaker) || 'Caregiver';
  const patientFirstName = resolveFirstName(patient) || 'Patient';

  const patientLocation: LocationData =
    patient?.currentLocation ?? patient?.location ?? DEMO_DEFAULT_LOCATION;
  const [patientAqi, setPatientAqi] = useState<AqiReading | null>(null);
  const patientAqiRef = useRef<AqiReading | null>(null);
  patientAqiRef.current = patientAqi;
  const [loadingAqi, setLoadingAqi] = useState(false);
  const [patientAqiError, setPatientAqiError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [patientReportPreview, setPatientReportPreview] =
    useState<AiReportApiResponse | null>(null);

  const patientUid = patient?.patientUid ?? session?.patientUid ?? '';

  useEffect(() => {
    if (!patientUid) {
      return;
    }
    let mounted = true;
    getLatestReportApi(patientUid)
      .then(resp => {
        if (mounted && resp.has_report) {
          setPatientReportPreview(resp);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [patientUid]);

  const displayedPatientLocation: LocationData =
    patientAqi?.location ?? patientLocation;

  const syncPatientCityAqi = useCallback(
    async (loc: LocationData, forceRefresh: boolean = false) => {
      const existing = patientAqiRef.current;
      const sameArea = areLocationsSameArea(loc, existing?.location);
      const sameStation =
        !loc.stationId ||
        !existing?.stationId ||
        loc.stationId === existing.stationId;

      if (
        !forceRefresh &&
        sameArea &&
        sameStation &&
        isWithinAqiRefreshWindow(existing)
      ) {
        setPatientAqiError(null);
        return;
      }

      setLoadingAqi(true);
      setPatientAqiError(null);
      try {
        const reading = await fetchAqiForLocation(loc, {
          allowParentCityFallback: true,
        });
        setPatientAqi(reading);
      } catch (err) {
        setPatientAqi(null);
        setPatientAqiError(
          err instanceof Error
            ? err.message
            : "Unable to load patient's area AQI right now.",
        );
      } finally {
        setLoadingAqi(false);
      }
    },
    [],
  );

  const locCountry = patientLocation.country;
  const locState = patientLocation.state;
  const locCity = patientLocation.city;
  const locStationId = patientLocation.stationId;
  const locCountryCode = patientLocation.countryCode;
  const locRegionCode = patientLocation.regionCode;
  const locPlaceId = patientLocation.placeId;

  useEffect(() => {
    syncPatientCityAqi({
      country: locCountry,
      state: locState,
      city: locCity,
      countryCode: locCountryCode,
      regionCode: locRegionCode,
      placeId: locPlaceId,
      stationId: locStationId,
    });
  }, [
    locCountry,
    locState,
    locCity,
    locCountryCode,
    locRegionCode,
    locPlaceId,
    locStationId,
    syncPatientCityAqi,
  ]);

  useEffect(() => {
    const refreshFromLatestPatient = async () => {
      const latestPatient = await refreshPatient();
      const targetLoc =
        latestPatient?.currentLocation ??
        latestPatient?.location ??
        patientLocation;
      await syncPatientCityAqi(targetLoc);
    };

    const intervalId = setInterval(() => {
      refreshFromLatestPatient().catch(() => {});
    }, FOREGROUND_LOCATION_CHECK_INTERVAL_MS);

    const appSub = AppState.addEventListener('change', nextState => {
      if (nextState === 'active') {
        refreshFromLatestPatient().catch(() => {});
      }
    });

    return () => {
      clearInterval(intervalId);
      appSub?.remove?.();
    };
  }, [refreshPatient, syncPatientCityAqi, patientLocation]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const latestPatient = await refreshPatient();
      const targetLoc =
        latestPatient?.currentLocation ??
        latestPatient?.location ??
        patientLocation;
      await syncPatientCityAqi(targetLoc);
    } finally {
      setRefreshing(false);
    }
  };

  const handleCallPatient = () => {
    if (!patient?.phone) {
      return;
    }
    const sanitized = patient.phone.replace(/[^\d+]/g, '');
    Linking.openURL(`tel:${sanitized}`).catch(() => {});
  };

  const handleBottomTab = (tab: CaretakerTabKey) => {
    if (tab === 'Medications') {
      navigation.navigate('Medications');
    }
  };

  const handleDrawerNavigate = (dest: DrawerDestination) => {
    navigation.navigate(dest);
  };

  const handleSignOut = async () => {
    await signOut();
    navigation.reset({
      index: 0,
      routes: [{name: 'SplashRole', params: {skipAnimation: true}}],
    });
  };

  const activeMedsCount = (patient?.medications ?? []).filter(
    m => m.isEnabled,
  ).length;

  return (
    <View style={styles.root}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle={isDark ? 'light-content' : 'dark-content'}
      />
      <DrawerScaleContainer isDrawerOpen={drawerOpen}>
        <ScreenTransitionEntry
          skip={fromSplash}
          duration={TRANSITION_MOTION.screenInDurationMs}
          translateYStart={8}
          scaleStart={0.99}>
          <View style={styles.safeArea}>
            <ScrollView
              ref={scrollViewRef}
              style={styles.scroll}
              contentContainerStyle={[
                styles.scrollContent,
                {paddingTop: contentTopPadding},
              ]}
              showsVerticalScrollIndicator={false}
              scrollEventThrottle={16}
              onScroll={handleScroll}
              onLayout={handleContainerLayout}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={handleRefresh}
                  progressViewOffset={contentTopPadding}
                  tintColor={colors.black}
                />
              }>
              <RNAnimated.View
                style={
                  fromSplash && openingTransition.isOverlayActive
                    ? {
                        opacity: openingTransition.contentRevealAnim,
                        transform: [
                          {
                            translateY:
                              openingTransition.contentRevealAnim.interpolate({
                                inputRange: [0, 1],
                                outputRange: [10, 0],
                              }),
                          },
                        ],
                      }
                    : undefined
                }>
              <Animated.View
                entering={fromSplash ? undefined : staggeredEntry(0)}
                style={styles.greetingSection}>
                <HeroGreeting
                  firstName={caretakerFirstName}
                  testID="caretaker-home-greeting"
                />
                <View style={styles.monitoringPill}>
                  <Text style={styles.monitoringPillText}>
                    Caregiver for {patientFirstName} • Code{' '}
                    {session?.caretaker?.linkCode ??
                      session?.linkCode ??
                      '------'}
                  </Text>
                </View>
              </Animated.View>

              {/* Patient Dashboard Report Link */}
              <Animated.View
                entering={staggeredEntry(1)}
                style={styles.sectionBlock}>
                <ThickEmberText
                  text="Patient Dashboard"
                  size={23}
                  lineHeight={28}
                  strokeWeight={0.5}
                  containerStyle={styles.topicWrap}
                  testID="caretaker-dashboard-topic"
                />
                <AnimatedPressable
                  onPress={() => navigation.navigate('Report')}
                  style={styles.reportPillRow}
                  testID="caretaker-view-report-link">
                  <Text style={styles.reportLinkText}>
                    View patient's report
                  </Text>
                  <Animated.View style={arrowStyle}>
                    <ArrowRight
                      size={18}
                      color={colors.black}
                      strokeWidth={2}
                    />
                  </Animated.View>
                </AnimatedPressable>
                {patientReportPreview?.report ? (
                  <AmbientSurface
                    backgroundColor={isDark ? colors.surface1 : '#E9F8EE'}
                    borderRadius={RADII.lg}
                    style={{
                      marginTop: SPACING.sm,
                      padding: SPACING.md,
                    }}>
                    <Text
                      style={{
                        ...TYPOGRAPHY.caption,
                        fontFamily: FONT_FAMILIES.title,
                        color: colors.textPrimary,
                        marginBottom: 4,
                      }}>
                      Latest 24h Wellness Summary
                    </Text>
                    <Text
                      numberOfLines={3}
                      style={{
                        ...TYPOGRAPHY.caption,
                        color: colors.textSecondary,
                        lineHeight: 18,
                      }}>
                      {patientReportPreview.report.greeting_and_celebration}
                    </Text>
                  </AmbientSurface>
                ) : null}
              </Animated.View>

              {/* Patient Ambient Location AQI (Read-Only) */}
              <Animated.View
                entering={staggeredEntry(2)}
                style={styles.sectionBlock}>
                <View style={styles.sectionHeaderRow}>
                  <ThickEmberText
                    text="Patient AQI Alert"
                    size={23}
                    lineHeight={28}
                    strokeWeight={0.5}
                    testID="caretaker-aqi-topic"
                  />
                </View>

                <View style={styles.cityControlRow}>
                  <View style={styles.locationRow}>
                    <MapPin size={16} color={colors.textSecondary} />
                    <Text style={styles.currentLocationText}>
                      Patient's Location:{' '}
                      <Text
                        style={styles.cityBold}
                        testID="caretaker-patient-city">
                        {displayedPatientLocation.city}
                      </Text>
                      {[
                        displayedPatientLocation.state,
                        displayedPatientLocation.country,
                      ]
                        .filter(Boolean)
                        .map(part => `, ${part}`)
                        .join('')}
                    </Text>
                  </View>

                  <AnimatedPressable
                    onPress={handleRefresh}
                    disabled={loadingAqi || refreshing}
                    style={styles.refreshChip}
                    hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
                    testID="caretaker-refresh-aqi-btn">
                    <SpinningIcon spinning={loadingAqi || refreshing}>
                      <RefreshCw size={13} color={colors.black} />
                    </SpinningIcon>
                    <Text style={styles.refreshChipText}>
                      {loadingAqi || refreshing ? 'Refreshing...' : 'Refresh'}
                    </Text>
                  </AnimatedPressable>
                </View>

                <AqiAdvisoryCard
                  reading={patientAqi}
                  loading={loadingAqi}
                  errorMessage={patientAqiError}
                  onRetry={handleRefresh}
                />
              </Animated.View>

              {/* Borderless Tonal Care Overview */}
              <Animated.View
                entering={staggeredEntry(3)}
                style={styles.sectionBlock}>
                <ThickEmberText
                  text="Care Overview"
                  size={23}
                  lineHeight={28}
                  strokeWeight={0.5}
                  containerStyle={styles.topicWrap}
                />
                <AmbientSurface
                  backgroundColor={colors.tonalNeutral}
                  borderRadius={RADII.squircle}
                  style={styles.overviewSurface}>
                  <View style={styles.overviewRow}>
                    <View style={styles.overviewPill}>
                      <Droplet size={15} color={colors.black} />
                      <Text style={styles.overviewLabel}>
                        Blood Group: {patient?.bloodGroup || 'Not set'}
                      </Text>
                    </View>
                    <View style={styles.overviewPill}>
                      <Bell size={15} color={colors.black} />
                      <Text style={styles.overviewLabel}>
                        Active Alarms: {activeMedsCount}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.actionRow}>
                    <AnimatedPressable
                      onPress={() => navigation.navigate('Medications')}
                      style={styles.primaryActionPill}
                      testID="caretaker-open-meds-btn">
                      <Bell size={17} color={colors.black} />
                      <Text style={styles.actionText}>
                        Manage Inhaler & Alarms
                      </Text>
                    </AnimatedPressable>

                    {patient?.phone ? (
                      <AnimatedPressable
                        onPress={handleCallPatient}
                        style={styles.callPatientPill}
                        testID="caretaker-call-patient-btn">
                        <Phone size={17} color={isDark ? '#1A1D21' : colors.white} />
                        <Text style={styles.callPatientText}>
                          Call {patientFirstName}
                        </Text>
                      </AnimatedPressable>
                    ) : null}
                  </View>
                </AmbientSurface>
              </Animated.View>

              <ScrollRevealView scrollBottom={scrollBottom} delayMs={60}>
                <AqiAttributionFooter
                  attributions={patientAqi?.attributions ?? []}
                />
              </ScrollRevealView>
              </RNAnimated.View>
            </ScrollView>

            <DashboardSkeletonOverlay
              visible={
                fromSplash &&
                (openingTransition.isOverlayActive ||
                  (loadingAqi && !patientAqi && !patientAqiError))
              }
              topPadding={contentTopPadding}
              variant="caretaker"
            />

            <CaretakerBottomBar
              activeTab="Dashboard"
              onSelectTab={handleBottomTab}
            />

            <DashboardTopBar
              onMenuPress={() => setDrawerOpen(true)}
              onBrandPress={scrollToDashboardTop}
            />
          </View>
        </ScreenTransitionEntry>
      </DrawerScaleContainer>

      <SideDrawer
        visible={drawerOpen}
        role="caretaker"
        onClose={() => setDrawerOpen(false)}
        onNavigate={handleDrawerNavigate}
        onSignOut={handleSignOut}
      />
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.white,
  },
  safeArea: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.lg,
    paddingBottom: 116,
  },
  greetingSection: {
    marginTop: SPACING.md,
    marginBottom: SPACING.xxl + 8,
  },
  monitoringPill: {
    alignSelf: 'flex-start',
    marginTop: SPACING.sm,
    backgroundColor: colors.tonalBlue,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
  },
  monitoringPillText: {
    ...TYPOGRAPHY.caption,
    color: colors.black,
  },
  sectionBlock: {
    marginBottom: SPACING.xxl,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  topicWrap: {
    marginBottom: SPACING.md,
  },
  refreshChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADII.full,
    backgroundColor: colors.tonalNeutral,
  },
  refreshChipText: {
    ...TYPOGRAPHY.caption,
    fontFamily: FONT_FAMILIES.title,
    color: colors.black,
  },
  reportPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.tonalBlue,
    borderRadius: RADII.full,
    paddingVertical: SPACING.md + 2,
    paddingHorizontal: SPACING.xl,
  },
  reportLinkText: {
    ...TYPOGRAPHY.cardTitle,
    color: colors.black,
  },
  cityControlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  currentLocationText: {
    ...TYPOGRAPHY.body,
    color: colors.textSecondary,
    flex: 1,
  },
  cityBold: {
    ...TYPOGRAPHY.cardTitle,
    color: colors.black,
  },
  overviewSurface: {
    padding: SPACING.xl,
    gap: SPACING.lg,
  },
  overviewRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  overviewPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.white,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.full,
  },
  overviewLabel: {
    ...TYPOGRAPHY.label,
    color: colors.black,
  },
  actionRow: {
    gap: SPACING.sm,
  },
  primaryActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    backgroundColor: colors.primaryAccent,
    borderRadius: RADII.full,
    paddingVertical: SPACING.md + 2,
  },
  actionText: {
    ...TYPOGRAPHY.primaryButton,
    color: isDark ? '#1A1D21' : colors.black,
  },
  callPatientPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    backgroundColor: isDark ? colors.ctaBg : colors.black,
    borderRadius: RADII.full,
    paddingVertical: SPACING.md + 2,
  },
  callPatientText: {
    ...TYPOGRAPHY.primaryButton,
    color: isDark ? colors.ctaText : colors.white,
  },
});

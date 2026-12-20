import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {ArrowRight, ChevronDown, MapPin, RefreshCw} from 'lucide-react-native';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Animated as RNAnimated,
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
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {DrawerScaleContainer} from '../components/AmbientSurface';
import {AnimatedPressable} from '../components/AnimatedPressable';
import {
  AqiAdvisoryCard,
  AqiAttributionFooter,
  mergeAqiAttributions,
} from '../components/AqiAdvisoryCard';
import {ThickEmberText} from '../components/BrandWordmark';
import {
  CustomBottomBar,
  type BottomTabKey,
} from '../components/CustomBottomBar';
import {HeroGreeting} from '../components/HeroGreeting';
import {LocationSelector} from '../components/LocationSelector';
import {
  ScrollRevealView,
  SpinningIcon,
  useScrollViewportState,
} from '../components/MotionPrimitives';
import {DashboardTopBar, useHeaderMetrics} from '../components/ScreenHeaderBar';
import {DashboardSkeletonOverlay} from '../components/OpeningSkeletonOverlay';
import {useOpeningTransition} from '../components/OpeningTransitionContext';
import {ScreenTransitionEntry} from '../components/ReusableSplashScreen';
import {SideDrawer, type DrawerDestination} from '../components/SideDrawer';
import {useApp} from '../context/AppContext';
import {DEMO_DEFAULT_LOCATION} from '../data/constants';
import type {RootStackParamList} from '../navigation/types';
import {fetchAqiForLocation} from '../services/aqiService';
import {
  FONT_FAMILIES,
  MOTION,
  RADII,
  SPACING,
  TRANSITION_MOTION,
  TYPOGRAPHY,
  bannerEnter,
  bannerExit,
  fluidLayout,
  smoothFadeIn,
  smoothFadeOut,
  staggeredEntry,
  useReducedMotion,
} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import type {AqiReading, LocationData} from '../types/models';
import {resolveFirstName} from '../utils/validation';

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;

const locationModalStyles = StyleSheet.create({
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: 'rgba(255, 236, 181, 0.48)',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 8,
  },
  errorBannerText: {
    flex: 1,
    fontFamily: 'AmazonEmber-Bold',
    fontSize: 12,
    color: '#1A1D21',
  },
  retryBtn: {
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  retryBtnText: {
    fontFamily: 'AmazonEmber-Bold',
    fontSize: 12,
    color: '#1A1D21',
  },
});

export function HomeScreen({navigation, route}: Props) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const {
    patient,
    session,
    signOut,
    refreshPatient,
    locationMode,
    detectedLocation,
    currentAqi,
    loadingLocation,
    loadingAqi,
    locationError,
    aqiError,
    switchToDetectedLocation,
  } = useApp();
  const {contentTopPadding} = useHeaderMetrics();
  const fromSplash = Boolean(route.params?.fromSplash);
  const openingTransition = useOpeningTransition();
  const reduceMotion = useReducedMotion();
  const {scrollBottom, handleScroll, handleContainerLayout} =
    useScrollViewportState();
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

  const fallbackLocation: LocationData | null =
    detectedLocation ?? patient?.currentLocation ?? null;

  // Keep city/location synchronized atomically with the displayed AQI reading
  const displayedLocation: LocationData | null =
    currentAqi?.location ?? fallbackLocation;
  const isBusyRefreshing = loadingLocation || loadingAqi;

  // Destination AQI Checker
  const [destinationExpanded, setDestinationExpanded] = useState(false);
  const [destinationLocation, setDestinationLocation] = useState<LocationData>({
    ...DEMO_DEFAULT_LOCATION,
  });
  const [destinationAqi, setDestinationAqi] = useState<AqiReading | null>(null);
  const [loadingDestAqi, setLoadingDestAqi] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Subtle gliding arrow micro-animation for "View your report ->"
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

  const chevronRotate = useSharedValue(0);
  useEffect(() => {
    const target = destinationExpanded ? 180 : 0;
    chevronRotate.value = reduceMotion
      ? withTiming(target, {duration: 0})
      : withSpring(target, MOTION.snappySpring);
  }, [destinationExpanded, chevronRotate, reduceMotion]);

  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{rotate: `${chevronRotate.value}deg`}],
  }));

  const [destAqiError, setDestAqiError] = useState<string | null>(null);

  const loadDestinationAqi = useCallback(async (loc: LocationData) => {
    if (!loc.city.trim() || !isMountedRef.current) {
      return;
    }
    setLoadingDestAqi(true);
    setDestAqiError(null);
    try {
      const reading = await fetchAqiForLocation(loc);
      if (isMountedRef.current) {
        setDestinationAqi(reading);
      }
    } catch (err) {
      if (isMountedRef.current) {
        setDestinationAqi(null);
        setDestAqiError(
          err instanceof Error
            ? err.message
            : 'Unable to load AQI for that destination.',
        );
      }
    } finally {
      if (isMountedRef.current) {
        setLoadingDestAqi(false);
      }
    }
  }, []);

  const destCountry = destinationLocation.country;
  const destState = destinationLocation.state;
  const destCity = destinationLocation.city;
  const destStationId = destinationLocation.stationId;
  const destCountryCode = destinationLocation.countryCode;

  useEffect(() => {
    if (destinationExpanded && destCity.trim()) {
      loadDestinationAqi({
        country: destCountry,
        state: destState,
        city: destCity,
        ...(destCountryCode ? {countryCode: destCountryCode} : {}),
        ...(destStationId ? {stationId: destStationId} : {}),
      });
    }
  }, [
    destinationExpanded,
    destCountry,
    destState,
    destCity,
    destCountryCode,
    destStationId,
    loadDestinationAqi,
  ]);

  const handlePullToRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshPatient();
      await switchToDetectedLocation();
      if (destinationExpanded && destinationLocation.city.trim()) {
        await loadDestinationAqi(destinationLocation);
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleRefreshLiveLocation = () => {
    if (isBusyRefreshing) {
      return;
    }
    switchToDetectedLocation();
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

  const handleBottomTab = (tab: BottomTabKey) => {
    if (tab === 'Medications') {
      navigation.navigate('Medications');
    } else if (tab === 'Tab2') {
      navigation.navigate('Wearable');
    } else if (tab === 'Tab3') {
      navigation.navigate('Breathwork');
    } else {
      navigation.navigate('FaqChat');
    }
  };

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
                  onRefresh={handlePullToRefresh}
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
              {/* One UI Open Editorial Hero Greeting */}
              <Animated.View
                entering={fromSplash ? undefined : staggeredEntry(0)}
                style={styles.greetingSection}>
                <HeroGreeting
                  firstName={resolveFirstName(patient) || 'there'}
                  testID="home-greeting"
                />
                {session?.role === 'caretaker' ? (
                  <View style={styles.caretakerSessionBadge}>
                    <Text style={styles.caretakerSessionText}>
                      Caregiver Access • Monitoring {resolveFirstName(patient)}
                    </Text>
                  </View>
                ) : null}
              </Animated.View>

              {/* Borderless Dashboard & Gliding Report Link */}
              <Animated.View
                entering={staggeredEntry(1)}
                style={styles.sectionBlock}>
                <ThickEmberText
                  text="Dashboard"
                  size={23}
                  lineHeight={28}
                  strokeWeight={0.5}
                  containerStyle={styles.dashboardTopicWrap}
                  testID="home-dashboard-topic"
                />
                <AnimatedPressable
                  onPress={() => navigation.navigate('Report')}
                  style={styles.reportPillRow}
                  testID="view-report-link">
                  <Text style={styles.reportLinkText}>View your report</Text>
                  <Animated.View style={arrowStyle}>
                    <ArrowRight
                      size={18}
                      color={colors.black}
                      strokeWidth={2}
                    />
                  </Animated.View>
                </AnimatedPressable>
              </Animated.View>

              {/* Ambient AQI Hero (No Rigid Box) */}
              <Animated.View
                entering={staggeredEntry(2)}
                style={styles.sectionBlock}>
                <View style={styles.sectionHeaderRow}>
                  <ThickEmberText
                    text="AQI Alert"
                    size={23}
                    lineHeight={28}
                    strokeWeight={0.5}
                    testID="home-aqi-topic"
                  />
                </View>

                <View style={styles.cityControlRow}>
                  <View style={styles.locationRow}>
                    <MapPin size={16} color={colors.textSecondary} />
                    <Text style={styles.currentLocationText}>
                      Current Location:{' '}
                      <Text style={styles.cityBold} testID="home-current-city">
                        {displayedLocation?.city || 'Detecting...'}
                      </Text>
                      {displayedLocation
                        ? [displayedLocation.state, displayedLocation.country]
                            .filter(Boolean)
                            .map(part => `, ${part}`)
                            .join('')
                        : ''}
                    </Text>
                  </View>

                  <AnimatedPressable
                    onPress={handleRefreshLiveLocation}
                    disabled={isBusyRefreshing}
                    style={styles.refreshChip}
                    hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
                    testID="refresh-location-aqi-btn">
                    <SpinningIcon spinning={isBusyRefreshing}>
                      <RefreshCw size={13} color={colors.black} />
                    </SpinningIcon>
                    <Text style={styles.refreshChipText}>
                      {isBusyRefreshing ? 'Refreshing...' : 'Refresh'}
                    </Text>
                  </AnimatedPressable>
                </View>

                {locationMode === 'gps' && locationError && currentAqi ? (
                  <Animated.View
                    entering={bannerEnter}
                    exiting={bannerExit}
                    style={locationModalStyles.errorBanner}
                    testID="home-location-error">
                    <Text style={locationModalStyles.errorBannerText}>
                      {locationError}
                    </Text>
                    <AnimatedPressable
                      onPress={handleRefreshLiveLocation}
                      style={locationModalStyles.retryBtn}>
                      <Text style={locationModalStyles.retryBtnText}>
                        Retry
                      </Text>
                    </AnimatedPressable>
                  </Animated.View>
                ) : null}

                <AqiAdvisoryCard
                  reading={currentAqi}
                  loading={isBusyRefreshing}
                  errorMessage={
                    aqiError ??
                    (locationMode === 'gps' && !currentAqi
                      ? locationError
                      : null)
                  }
                  onRetry={handleRefreshLiveLocation}
                />
              </Animated.View>

              {/* Fluid Morphing Destination AQI Checker */}
              <Animated.View
                entering={staggeredEntry(3)}
                layout={fluidLayout}
                style={styles.sectionBlock}>
                <AnimatedPressable
                  onPress={() => setDestinationExpanded(prev => !prev)}
                  style={[
                    styles.destinationPromptPill,
                    destinationExpanded && styles.destinationPromptActive,
                  ]}
                  testID="destination-aqi-toggle">
                  <View style={styles.destinationPromptLeft}>
                    <Text style={styles.destinationPromptTitle}>
                      Are you going anywhere?
                    </Text>
                    <Text style={styles.destinationPromptSub}>
                      Check air quality & mask guidance before heading out
                    </Text>
                  </View>
                  <Animated.View style={[styles.chevronCircle, chevronStyle]}>
                    <ChevronDown size={18} color={colors.black} />
                  </Animated.View>
                </AnimatedPressable>

                {destinationExpanded ? (
                  <Animated.View
                    entering={smoothFadeIn}
                    exiting={smoothFadeOut}
                    layout={fluidLayout}
                    style={styles.destinationExpandedPanel}
                    testID="destination-aqi-panel">
                    <LocationSelector
                      value={destinationLocation}
                      onChange={setDestinationLocation}
                      compact
                    />
                    {destinationLocation.city ? (
                      <Animated.View
                        entering={smoothFadeIn}
                        style={styles.destinationResultWrap}>
                        <Text style={styles.destinationCityHeader}>
                          {destinationLocation.city},{' '}
                          {destinationLocation.state}
                        </Text>
                        <AqiAdvisoryCard
                          reading={destinationAqi}
                          loading={loadingDestAqi}
                          errorMessage={destAqiError}
                          onRetry={() =>
                            loadDestinationAqi(destinationLocation)
                          }
                          labelPrefix="Destination AQI"
                          heroMode={false}
                        />
                      </Animated.View>
                    ) : null}
                  </Animated.View>
                ) : null}
              </Animated.View>

              <ScrollRevealView scrollBottom={scrollBottom} delayMs={60}>
                <AqiAttributionFooter
                  attributions={mergeAqiAttributions([
                    currentAqi,
                    destinationExpanded ? destinationAqi : null,
                  ])}
                />
              </ScrollRevealView>
              </RNAnimated.View>
            </ScrollView>

            {/* Floating Frosted Glass Dock + Elevated Swipe-Up SOS */}
            <DashboardSkeletonOverlay
              visible={
                fromSplash &&
                (openingTransition.isOverlayActive ||
                  (isBusyRefreshing &&
                    !currentAqi &&
                    !aqiError &&
                    !locationError))
              }
              topPadding={contentTopPadding}
              variant="patient"
            />

            <CustomBottomBar
              activeTab="Home"
              onSelectTab={handleBottomTab}
              caretakers={patient?.caretakers ?? []}
              patientName={resolveFirstName(patient) || 'Patient'}
            />

            <DashboardTopBar
              onMenuPress={() => setDrawerOpen(true)}
              onBrandPress={scrollToDashboardTop}
            />
          </View>
        </ScreenTransitionEntry>
      </DrawerScaleContainer>

      {/* 50% Right Side Drawer */}
      <SideDrawer
        visible={drawerOpen}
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
    paddingBottom: 126,
  },
  greetingSection: {
    marginTop: SPACING.md,
    marginBottom: SPACING.xxl + 8,
  },
  caretakerSessionBadge: {
    alignSelf: 'flex-start',
    marginTop: SPACING.sm,
    backgroundColor: colors.tonalBlue,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: 5,
  },
  caretakerSessionText: {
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
  dashboardTopicWrap: {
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
    flexShrink: 1,
  },
  cityBold: {
    ...TYPOGRAPHY.cardTitle,
    color: colors.black,
  },
  destinationPromptPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.tonalNeutral,
    borderRadius: RADII.squircle,
    paddingVertical: SPACING.lg,
    paddingHorizontal: SPACING.xl,
  },
  destinationPromptActive: {
    backgroundColor: colors.tonalBlue,
  },
  destinationPromptLeft: {
    flex: 1,
    paddingRight: SPACING.md,
  },
  destinationPromptTitle: {
    ...TYPOGRAPHY.cardTitle,
    color: colors.textPrimary,
    marginBottom: 2,
  },
  destinationPromptSub: {
    ...TYPOGRAPHY.caption,
    color: colors.textSecondary,
  },
  chevronCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: isDark ? colors.surface2 : 'rgba(255, 255, 255, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  destinationExpandedPanel: {
    marginTop: SPACING.md,
    borderRadius: RADII.squircle,
    padding: SPACING.lg,
    backgroundColor: 'rgba(186, 186, 186, 0.08)',
  },
  destinationResultWrap: {
    marginTop: SPACING.md,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },
  destinationCityHeader: {
    ...TYPOGRAPHY.label,
    color: colors.textSecondary,
    marginBottom: 4,
  },
});

import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {Activity, ArrowLeft, HeartPulse, Sparkles} from 'lucide-react-native';
import React, {useState} from 'react';
import {
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import {
  AmbientSurface,
  DrawerScaleContainer,
} from '../components/AmbientSurface';
import {AnimatedPressable} from '../components/AnimatedPressable';
import {
  CustomBottomBar,
  type BottomTabKey,
} from '../components/CustomBottomBar';
import {HeroFloatDepth} from '../components/MotionPrimitives';
import {PrimaryButton} from '../components/PrimaryButton';
import {ScreenTransitionEntry} from '../components/ReusableSplashScreen';
import {
  DashboardTopBar,
  useHeaderMetrics,
} from '../components/ScreenHeaderBar';
import {SideDrawer, type DrawerDestination} from '../components/SideDrawer';
import {useApp} from '../context/AppContext';
import type {RootStackParamList} from '../navigation/types';
import {
  COLORS,
  RADII,
  SPACING,
  TYPOGRAPHY,
  staggeredEntry,
  zoomPopEntry,
} from '../theme/theme';
import {resolveFirstName} from '../utils/validation';

type Props = NativeStackScreenProps<RootStackParamList, 'PlaceholderTab'>;

export function PlaceholderTabScreen({navigation, route}: Props) {
  const {tabNumber, title, subtitle} = route.params;
  const {patient, session, signOut} = useApp();
  const {contentTopPadding} = useHeaderMetrics();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const homeRoute =
    session?.role === 'caretaker' ? 'CaretakerHome' : 'Home';

  const activeTab: BottomTabKey =
    tabNumber === 2 ? 'Tab2' : tabNumber === 3 ? 'Tab3' : 'Tab4';

  const Icon =
    tabNumber === 2 ? Activity : tabNumber === 3 ? HeartPulse : Sparkles;

  const handleBottomTab = (tab: BottomTabKey) => {
    if (tab === activeTab) {
      navigation.navigate('Home');
      return;
    }
    if (tab === 'Medications') {
      navigation.navigate('Medications');
    } else if (tab === 'Tab2') {
      navigation.navigate('PlaceholderTab', {
        tabNumber: 2,
        title: 'Respiratory Vitals',
        subtitle:
          'Peak flow readings and daily breathing trends will appear here.',
      });
    } else if (tab === 'Tab3') {
      navigation.navigate('Breathwork');
    } else {
      navigation.navigate('FaqChat');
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

  return (
    <View style={styles.root}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle="dark-content"
      />
      <DrawerScaleContainer isDrawerOpen={drawerOpen}>
        <ScreenTransitionEntry duration={280} translateYStart={6}>
          <View style={styles.safeArea}>
            <View style={[styles.content, {paddingTop: contentTopPadding}]}>
              <AnimatedPressable
                onPress={() =>
                  navigation.navigate(homeRoute, {scrollToTopAt: Date.now()})
                }
                style={styles.backToDashPill}>
                <ArrowLeft size={15} color={COLORS.black} />
                <Text style={styles.backToDashText}>Dashboard</Text>
              </AnimatedPressable>

              <Animated.View entering={staggeredEntry(0)}>
                <AmbientSurface
                  backgroundColor={COLORS.tonalNeutral}
                  glowColor={COLORS.tonalBlueGlow}
                  borderRadius={RADII.squircle}
                  style={styles.stubSurface}>
                  <HeroFloatDepth amplitude={4.5} durationMs={3000}>
                    <Animated.View
                      entering={zoomPopEntry(0)}
                      style={styles.iconCircle}>
                      <Icon size={28} color={COLORS.black} strokeWidth={1.75} />
                    </Animated.View>
                  </HeroFloatDepth>
                  <Animated.View
                    entering={zoomPopEntry(1)}
                    style={styles.badgePill}>
                    <Text style={styles.badge}>
                      Module {tabNumber} • Coming Soon
                    </Text>
                  </Animated.View>
                  <Text style={styles.title}>{title}</Text>
                  <Text style={styles.subtitle}>{subtitle}</Text>

                  <PrimaryButton
                    title="Return to Dashboard"
                    variant="primary"
                    onPress={() => navigation.navigate('Home')}
                    style={styles.returnBtn}
                  />
                </AmbientSurface>
              </Animated.View>
            </View>

            <CustomBottomBar
              activeTab={activeTab}
              onSelectTab={handleBottomTab}
              caretakers={patient?.caretakers ?? []}
              patientName={resolveFirstName(patient) || 'Patient'}
            />

            <DashboardTopBar
              onMenuPress={() => setDrawerOpen(true)}
              onBrandPress={() =>
                navigation.navigate(homeRoute, {scrollToTopAt: Date.now()})
              }
            />
        </View>
        </ScreenTransitionEntry>
      </DrawerScaleContainer>

      <SideDrawer
        visible={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onNavigate={handleDrawerNavigate}
        onSignOut={handleSignOut}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  safeArea: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  content: {
    flex: 1,
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.sm,
  },
  backToDashPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: COLORS.tonalNeutral,
    marginBottom: SPACING.xl,
  },
  backToDashText: {
    ...TYPOGRAPHY.label,
    color: COLORS.black,
  },
  stubSurface: {
    padding: SPACING.xxl,
    alignItems: 'center',
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  badgePill: {
    backgroundColor: COLORS.warmAlert,
    paddingHorizontal: SPACING.md,
    paddingVertical: 5,
    borderRadius: RADII.full,
    marginBottom: SPACING.md,
  },
  badge: {
    ...TYPOGRAPHY.caption,
    color: COLORS.black,
  },
  title: {
    ...TYPOGRAPHY.screenHeader,
    marginBottom: SPACING.sm,
    textAlign: 'center',
  },
  subtitle: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginBottom: SPACING.xl,
  },
  returnBtn: {
    width: '100%',
  },
});

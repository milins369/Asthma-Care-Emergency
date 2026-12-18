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
import {PrimaryButton} from '../components/PrimaryButton';
import {
  DashboardTopBar,
  useHeaderMetrics,
} from '../components/ScreenHeaderBar';
import {SideDrawer, type DrawerDestination} from '../components/SideDrawer';
import {
  ScreenTransitionStage,
  useScreenTransition,
} from '../components/TransitionStage';
import {useApp} from '../context/AppContext';
import type {RootStackParamList} from '../navigation/types';
import {
  COLORS,
  RADII,
  SPACING,
  TYPOGRAPHY,
  staggeredEntry,
} from '../theme/theme';
import {resolveFirstName} from '../utils/validation';

type Props = NativeStackScreenProps<RootStackParamList, 'PlaceholderTab'>;

export function PlaceholderTabScreen({navigation, route}: Props) {
  const {tabNumber, title, subtitle} = route.params;
  const {patient, session, signOut} = useApp();
  const {contentTopPadding} = useHeaderMetrics();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const {stageStyle, isTransitioning, triggerExitThen} = useScreenTransition();
  const homeRoute =
    session?.role === 'caretaker' ? 'CaretakerHome' : 'Home';

  const activeTab: BottomTabKey =
    tabNumber === 2 ? 'Tab2' : tabNumber === 3 ? 'Tab3' : 'Tab4';

  const Icon =
    tabNumber === 2 ? Activity : tabNumber === 3 ? HeartPulse : Sparkles;

  const handleBottomTab = (tab: BottomTabKey) => {
    if (tab === activeTab) {
      triggerExitThen(() => navigation.navigate('Home'));
      return;
    }
    if (tab === 'Medications') {
      triggerExitThen(() => navigation.navigate('Medications'));
    } else if (tab === 'Tab2') {
      triggerExitThen(() => {
        navigation.navigate('PlaceholderTab', {
          tabNumber: 2,
          title: 'Respiratory Vitals',
          subtitle:
            'Peak flow readings and daily breathing trends will appear here.',
        });
      });
    } else if (tab === 'Tab3') {
      triggerExitThen(() => {
        navigation.navigate('PlaceholderTab', {
          tabNumber: 3,
          title: 'Trigger Log',
          subtitle:
            'Symptom diary and environmental trigger correlation tools coming soon.',
        });
      });
    } else {
      triggerExitThen(() => {
        navigation.navigate('PlaceholderTab', {
          tabNumber: 4,
          title: 'Care Insights',
          subtitle:
            'Personalized asthma action plans and forecasts will live here.',
        });
      });
    }
  };

  const handleDrawerNavigate = (dest: DrawerDestination) => {
    triggerExitThen(() => navigation.navigate(dest));
  };

  const handleSignOut = () => {
    triggerExitThen(async () => {
      await signOut();
      navigation.reset({
        index: 0,
        routes: [{name: 'SplashRole', params: {skipAnimation: true}}],
      });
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
        <ScreenTransitionStage
          stageStyle={stageStyle}
          isTransitioning={isTransitioning}>
          <View style={styles.safeArea}>
            <View style={[styles.content, {paddingTop: contentTopPadding}]}>
              <AnimatedPressable
                onPress={() =>
                  triggerExitThen(() =>
                    navigation.navigate(homeRoute, {scrollToTopAt: Date.now()}),
                  )
                }
                transitionRole="screen"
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
                  <View style={styles.iconCircle}>
                    <Icon size={28} color={COLORS.black} strokeWidth={1.75} />
                  </View>
                  <View style={styles.badgePill}>
                    <Text style={styles.badge}>
                      Module {tabNumber} • Coming Soon
                    </Text>
                  </View>
                  <Text style={styles.title}>{title}</Text>
                  <Text style={styles.subtitle}>{subtitle}</Text>

                  <PrimaryButton
                    title="Return to Dashboard"
                    variant="primary"
                    transitionRole="screen"
                    onPress={() =>
                      triggerExitThen(() => navigation.navigate('Home'))
                    }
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
              brandNavigatesScreen
              onBrandPress={() =>
                triggerExitThen(() =>
                  navigation.navigate(homeRoute, {scrollToTopAt: Date.now()}),
                )
              }
            />
          </View>
        </ScreenTransitionStage>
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

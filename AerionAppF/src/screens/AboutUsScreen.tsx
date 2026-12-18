import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {Briefcase, Code2, ExternalLink} from 'lucide-react-native';
import React, {useRef} from 'react';
import {Linking, ScrollView, StatusBar, StyleSheet, Text, View} from 'react-native';
import Animated from 'react-native-reanimated';
import {AmbientCanvasBackground} from '../components/AmbientCanvasBackground';
import {AmbientSurface} from '../components/AmbientSurface';
import {AnimatedPressable} from '../components/AnimatedPressable';
import {AppLogo} from '../components/AppLogo';
import {BrandWordmark} from '../components/BrandWordmark';
import {StackHeader, useHeaderMetrics} from '../components/ScreenHeaderBar';
import {
  ScreenTransitionStage,
  useScreenTransition,
} from '../components/TransitionStage';
import {useApp} from '../context/AppContext';
import {CREATOR_PROFILES} from '../data/constants';
import type {RootStackParamList} from '../navigation/types';
import {
  COLORS,
  RADII,
  SPACING,
  TYPOGRAPHY,
  staggeredEntry,
} from '../theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'AboutUs'>;

export function AboutUsScreen({navigation}: Props) {
  const {session} = useApp();
  const {contentTopPadding} = useHeaderMetrics();
  const scrollViewRef = useRef<ScrollView>(null);
  const {stageStyle, isTransitioning, triggerExitThen} = useScreenTransition({
    scrollRef: scrollViewRef,
  });
  const openUrl = (url: string) => {
    Linking.openURL(url).catch(() => {});
  };

  const handleBrandPress = () => {
    if (!session) {
      return;
    }
    const targetRoute =
      session.role === 'caretaker' ? 'CaretakerHome' : 'Home';
    triggerExitThen(() => {
      navigation.navigate(targetRoute, {scrollToTopAt: Date.now()});
    });
  };

  return (
    <View style={styles.safeArea}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle="dark-content"
      />
      <AmbientCanvasBackground />

      <ScreenTransitionStage
        stageStyle={stageStyle}
        isTransitioning={isTransitioning}>
        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={[
            styles.scrollContent,
            {paddingTop: contentTopPadding},
          ]}
          showsVerticalScrollIndicator={false}>
          <Animated.View
            entering={staggeredEntry(0)}
            style={styles.brandHeader}>
            <AnimatedPressable
              disabled={!session}
              onPress={handleBrandPress}
              transitionRole={session ? 'screen' : 'none'}
              style={styles.brandPressable}>
            <AppLogo
              size={88}
              borderWidth={2}
              borderColor={COLORS.primaryAccent}
            />
            <BrandWordmark
              size={42}
              lineHeight={48}
              strokeWeight={0.8}
              containerStyle={styles.brandTitleWrap}
            />
          </AnimatedPressable>
          <Text style={styles.missionText}>
            Built to give individuals living with asthma and respiratory
            conditions calm, reliable air-quality guidance, medication alarms,
            and emergency caretaker support.
          </Text>
        </Animated.View>

        <Text style={styles.sectionLabel}>Creators</Text>

        {CREATOR_PROFILES.map((creator, idx) => (
          <Animated.View
            key={creator.name}
            entering={staggeredEntry(idx + 1)}
            style={styles.creatorWrap}>
            <AmbientSurface
              backgroundColor={COLORS.tonalNeutral}
              borderRadius={RADII.squircle}
              style={styles.creatorSurface}>
              <Text style={styles.creatorName}>{creator.name}</Text>
              <Text style={styles.creatorRole}>{creator.role}</Text>

              <View style={styles.linksContainer}>
                <AnimatedPressable
                  onPress={() => openUrl(creator.linkedinUrl)}
                  style={styles.linkRow}
                  testID={`about-linkedin-${creator.name}`}>
                  <View style={styles.linkLeft}>
                    <View style={styles.linkIconWrap}>
                      <Briefcase size={16} color={COLORS.black} />
                    </View>
                    <Text style={styles.linkLabel}>LinkedIn</Text>
                  </View>
                  <ExternalLink size={16} color={COLORS.textMuted} />
                </AnimatedPressable>

                <AnimatedPressable
                  onPress={() => openUrl(creator.githubUrl)}
                  style={styles.linkRow}
                  testID={`about-github-${creator.name}`}>
                  <View style={styles.linkLeft}>
                    <View style={styles.linkIconWrap}>
                      <Code2 size={16} color={COLORS.black} />
                    </View>
                    <Text style={styles.linkLabel}>GitHub</Text>
                  </View>
                  <ExternalLink size={16} color={COLORS.textMuted} />
                </AnimatedPressable>
              </View>
            </AmbientSurface>
          </Animated.View>
        ))}
        </ScrollView>

        <StackHeader
          title="About Us"
          onBack={() => triggerExitThen(() => navigation.goBack())}
        />
      </ScreenTransitionStage>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  scrollContent: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.xl,
    paddingBottom: SPACING.xxxl,
  },
  brandHeader: {
    alignItems: 'center',
    marginBottom: SPACING.xxl,
  },
  brandPressable: {
    alignItems: 'center',
  },
  brandTitleWrap: {
    marginTop: SPACING.md,
  },
  missionText: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: SPACING.sm,
    maxWidth: 310,
  },
  sectionLabel: {
    ...TYPOGRAPHY.sectionHeadingLabel,
    textTransform: 'uppercase',
    marginBottom: SPACING.md,
  },
  creatorWrap: {
    marginBottom: SPACING.lg,
  },
  creatorSurface: {
    padding: SPACING.xl,
  },
  creatorName: {
    ...TYPOGRAPHY.sectionTitle,
    fontSize: 20,
  },
  creatorRole: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    marginTop: 2,
    marginBottom: SPACING.lg,
  },
  linksContainer: {
    gap: SPACING.sm,
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: RADII.full,
    paddingVertical: SPACING.sm + 2,
    paddingHorizontal: SPACING.md,
    backgroundColor: COLORS.white,
  },
  linkLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  linkIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.tonalBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkLabel: {
    ...TYPOGRAPHY.body,
    color: COLORS.black,
  },
});

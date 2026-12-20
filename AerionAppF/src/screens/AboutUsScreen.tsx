import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import React, {useState} from 'react';
import {
  Linking,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, {Path, Rect} from 'react-native-svg';
import {AmbientCanvasBackground} from '../components/AmbientCanvasBackground';
import {AnimatedPressable} from '../components/AnimatedPressable';
import {AppLogo} from '../components/AppLogo';
import {BrandWordmark} from '../components/BrandWordmark';
import {HeroFloatDepth} from '../components/MotionPrimitives';
import {ScreenTransitionEntry} from '../components/ReusableSplashScreen';
import {StackHeader, useHeaderMetrics} from '../components/ScreenHeaderBar';
import {useApp} from '../context/AppContext';
import {CREATOR_PROFILES} from '../data/constants';
import type {RootStackParamList} from '../navigation/types';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import {
  FONT_FAMILIES,
  RADII,
  SPACING,
  TYPOGRAPHY,
  staggeredEntry,
} from '../theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'AboutUs'>;

function LinkedInLogoSvg({size = 18, color = '#0A66C2'}: {size?: number; color?: string}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Rect x="1.5" y="1.5" width="21" height="21" rx="4.5" fill={color} />
      <Path
        d="M6.94 8.6a1.38 1.38 0 1 1 0-2.76 1.38 1.38 0 0 1 0 2.76Z"
        fill="#FFFFFF"
      />
      <Rect
        x="5.7"
        y="9.85"
        width="2.48"
        height="8.15"
        rx="0.3"
        fill="#FFFFFF"
      />
      <Path
        d="M10.1 9.85h2.36v1.12h.04c.33-.63 1.14-1.32 2.36-1.32 2.52 0 2.99 1.66 2.99 3.82V18h-2.48v-3.96c0-.94-.02-2.15-1.32-2.15-1.32 0-1.52 1.03-1.52 2.09V18H10.1V9.85Z"
        fill="#FFFFFF"
      />
    </Svg>
  );
}

function GitHubLogoSvg({size = 18, color = '#181717'}: {size?: number; color?: string}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        fill={color}
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 1.5C6.2 1.5 1.5 6.2 1.5 12c0 4.65 3.01 8.58 7.19 9.97.52.1.72-.22.72-.5 0-.25-.01-1.08-.01-1.96-2.92.63-3.54-1.24-3.54-1.24-.48-1.21-1.17-1.54-1.17-1.54-.95-.65.07-.64.07-.64 1.06.07 1.61 1.08 1.61 1.08.94 1.61 2.46 1.14 3.06.87.09-.68.37-1.14.67-1.4-2.33-.26-4.78-1.16-4.78-5.19 0-1.15.41-2.09 1.08-2.82-.11-.27-.47-1.34.1-2.79 0 0 .88-.28 2.89 1.08a10.02 10.02 0 0 1 5.26 0c2.01-1.36 2.89-1.08 2.89-1.08.57 1.45.21 2.52.1 2.79.67.73 1.08 1.67 1.08 2.82 0 4.04-2.46 4.92-4.8 5.18.38.33.71.97.71 1.96 0 1.42-.01 2.56-.01 2.91 0 .28.19.61.73.5A10.51 10.51 0 0 0 22.5 12C22.5 6.2 17.8 1.5 12 1.5Z"
      />
    </Svg>
  );
}

export function AboutUsScreen({navigation}: Props) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(
    () => createStyles(colors, isDark),
    [colors, isDark],
  );
  const {session} = useApp();
  const {contentTopPadding} = useHeaderMetrics();
  const [activeLinks, setActiveLinks] = useState<
    Record<string, 'linkedin' | 'github'>
  >({});

  const openProfileLink = (
    creatorName: string,
    kind: 'linkedin' | 'github',
    url: string,
  ) => {
    setActiveLinks(prev => ({...prev, [creatorName]: kind}));
    const normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    Linking.openURL(normalized).catch(() => {});
  };

  const handleBrandPress = () => {
    if (!session) {
      return;
    }
    const targetRoute = session.role === 'caretaker' ? 'CaretakerHome' : 'Home';
    navigation.navigate(targetRoute, {scrollToTopAt: Date.now()});
  };

  return (
    <View style={styles.safeArea}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle={isDark ? 'light-content' : 'dark-content'}
      />
      <AmbientCanvasBackground />

      <ScreenTransitionEntry
        duration={240}
        translateYStart={6}
        scaleStart={0.96}>
        <ScrollView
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
              style={styles.brandPressable}>
              <HeroFloatDepth amplitude={3.5} scaleRange={0.02}>
                <AppLogo
                  size={92}
                  borderWidth={2}
                  borderColor={colors.primaryAccent}
                />
              </HeroFloatDepth>
              <BrandWordmark
                size={42}
                lineHeight={49}
                containerStyle={styles.brandTitleWrap}
              />
            </AnimatedPressable>
            <View style={styles.brandAccentBar} />
            <Text style={styles.missionText}>
              Built to give individuals living with asthma and respiratory
              conditions calm, reliable air-quality guidance, medication alarms,
              and emergency caregiver support.
            </Text>
          </Animated.View>

          <View style={styles.sectionDivider} />
          <Text style={styles.sectionLabel}>Created By</Text>

          {CREATOR_PROFILES.map((creator, idx) => {
            const initials = creator.name
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map(part => part[0].toUpperCase())
              .join('');
            const selectedKind = activeLinks[creator.name];

            return (
              <Animated.View
                key={creator.name}
                entering={staggeredEntry(idx + 1)}
                style={[
                  styles.creatorSection,
                  idx < CREATOR_PROFILES.length - 1 && styles.creatorDivider,
                ]}>
                <View style={styles.creatorIdentityRow}>
                  <View style={styles.monogramOrb}>
                    <Text style={styles.monogramText}>{initials}</Text>
                  </View>
                  <View style={styles.creatorTitleCol}>
                    <Text style={styles.creatorName}>{creator.name}</Text>
                    <Text style={styles.creatorRole}>{creator.role}</Text>
                  </View>
                </View>

                {/* Clean 2-word toggle rail: ONLY "LinkedIn" and "Github" (NO raw URLs shown!) */}
                <View style={styles.toggleRow}>
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() =>
                      openProfileLink(
                        creator.name,
                        'linkedin',
                        creator.linkedinUrl,
                      )
                    }
                    style={[
                      styles.toggleTab,
                      selectedKind === 'linkedin' && styles.toggleTabActive,
                    ]}
                    testID={`about-linkedin-${creator.name}`}>
                    <LinkedInLogoSvg size={18} color={colors.linkedinIcon} />
                    <Text
                      style={[
                        styles.toggleLabel,
                        selectedKind === 'linkedin' && styles.toggleLabelActive,
                      ]}>
                      LinkedIn
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() =>
                      openProfileLink(
                        creator.name,
                        'github',
                        creator.githubUrl,
                      )
                    }
                    style={[
                      styles.toggleTab,
                      selectedKind === 'github' && styles.toggleTabActive,
                    ]}
                    testID={`about-github-${creator.name}`}>
                    <GitHubLogoSvg size={18} color={colors.githubIcon} />
                    <Text
                      style={[
                        styles.toggleLabel,
                        selectedKind === 'github' && styles.toggleLabelActive,
                      ]}>
                      Github
                    </Text>
                  </TouchableOpacity>
                </View>
              </Animated.View>
            );
          })}
        </ScrollView>

        <StackHeader title="About Us" onBack={() => navigation.goBack()} />
      </ScreenTransitionEntry>
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  scrollContent: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.xl,
    paddingBottom: SPACING.xxxl,
  },
  brandHeader: {
    alignItems: 'center',
    marginBottom: SPACING.xl,
  },
  brandPressable: {
    alignItems: 'center',
  },
  brandTitleWrap: {
    marginTop: SPACING.md,
  },
  brandAccentBar: {
    width: 38,
    height: 3,
    borderRadius: RADII.full,
    backgroundColor: colors.primaryAccent,
    marginTop: SPACING.sm + 2,
  },
  missionText: {
    ...TYPOGRAPHY.body,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: SPACING.md,
    lineHeight: 22,
    maxWidth: 316,
  },
  sectionDivider: {
    height: 1,
    backgroundColor: colors.hairline,
    marginBottom: SPACING.xl,
  },
  sectionLabel: {
    ...TYPOGRAPHY.sectionHeadingLabel,
    color: colors.textSecondary,
    textTransform: 'uppercase',
    marginBottom: SPACING.lg,
  },
  creatorSection: {
    paddingVertical: SPACING.sm,
  },
  creatorDivider: {
    paddingBottom: SPACING.xl,
    marginBottom: SPACING.xl,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  creatorIdentityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    marginBottom: SPACING.md,
  },
  monogramOrb: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.tonalBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monogramText: {
    ...TYPOGRAPHY.cardTitle,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 16,
    color: colors.textPrimary,
  },
  creatorTitleCol: {
    flex: 1,
  },
  creatorName: {
    ...TYPOGRAPHY.sectionTitle,
    color: colors.textPrimary,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 21,
  },
  creatorRole: {
    ...TYPOGRAPHY.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xl,
    marginLeft: 58,
  },
  toggleTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingBottom: 6,
    borderBottomWidth: 2.5,
    borderBottomColor: 'transparent',
  },
  toggleTabActive: {
    borderBottomColor: isDark ? colors.inhalerAccent : '#1976D2',
  },
  toggleLabel: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 15.5,
    color: colors.textPrimary,
  },
  toggleLabelActive: {
    color: isDark ? colors.inhalerAccent : '#1976D2',
  },
});

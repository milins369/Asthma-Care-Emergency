import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {
  ArrowLeft,
  Pause,
  Play,
  RotateCcw,
  Wind,
} from 'lucide-react-native';
import React, {useRef, useState} from 'react';
import {
  Linking,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  UIManager,
  View,
  findNodeHandle,
  requireNativeComponent,
  type ViewProps,
} from 'react-native';
import {AmbientSurface} from '../components/AmbientSurface';
import {AnimatedPressable} from '../components/AnimatedPressable';
import {ScreenTransitionEntry} from '../components/ReusableSplashScreen';
import {StackHeader, useHeaderMetrics} from '../components/ScreenHeaderBar';
import type {RootStackParamList} from '../navigation/types';
import {
  COLORS,
  FONT_FAMILIES,
  RADII,
  SPACING,
  TYPOGRAPHY,
} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';

type Props = NativeStackScreenProps<RootStackParamList, 'CheckInhaler'>;

interface NativeVideoProps extends ViewProps {
  rawName: string;
  paused: boolean;
  onVideoLoad?: (e: {nativeEvent: {durationMs: number}}) => void;
  onVideoProgress?: (e: {
    nativeEvent: {positionMs: number; durationMs: number};
  }) => void;
  onVideoEnd?: () => void;
  onVideoError?: (e: {nativeEvent: {message?: string}}) => void;
}

const NativeAerionVideo =
  requireNativeComponent<NativeVideoProps>('AerionVideoView');

const INHALER_TECH_PARAGRAPH =
  'A study conducted by Al-Jahdali et al. (2013), involving 450 asthma patients, found that 45% (203 patients) demonstrated improper inhaler technique. The study also found that improper inhaler use was associated with poor asthma control and more frequent emergency department visits.';

const STUDY_SOURCE_URL = 'https://pmc.ncbi.nlm.nih.gov/articles/PMC3605255/';

const INHALER_VIDEOS = [
  {
    id: 'mdi-no-spacer',
    heading: 'Metered-Dose Inhaler (MDI) — Without Spacer',
    subtitle: 'How to Use a Metered-Dose Inhaler without a Valved Holding Chamber',
    rawName: 'inhaler_mdi_no_spacer',
    tag: 'MDI • No Spacer',
  },
  {
    id: 'mdi-spacer',
    heading: 'Metered-Dose Inhaler (MDI) — With Spacer',
    subtitle:
      'Mastering Your Inhaler: Step-by-Step to Using a Spacer with a Metered-Dose Inhaler',
    rawName: 'inhaler_mdi_spacer',
    tag: 'MDI + Spacer',
  },
  {
    id: 'dpi',
    heading: 'Dry Powder Inhaler (DPI)',
    subtitle: 'Asthma how-to: How to use a Dry Powder Inhaler',
    rawName: 'inhaler_dpi',
    tag: 'DPI',
  },
] as const;

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function InhalerVideoCard({
  item,
  isPlaying,
  onTogglePlay,
  onEnded,
}: {
  item: (typeof INHALER_VIDEOS)[number];
  isPlaying: boolean;
  onTogglePlay: () => void;
  onEnded: () => void;
}) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(
    () => createStyles(colors, isDark),
    [colors, isDark],
  );
  const videoRef = useRef<any>(null);
  const [durationMs, setDurationMs] = useState(0);
  const [positionMs, setPositionMs] = useState(0);
  const [errorText, setErrorText] = useState<string | null>(null);

  const handleRestart = () => {
    const tag = findNodeHandle(videoRef.current);
    if (tag != null) {
      UIManager.dispatchViewManagerCommand(tag, 'restart', []);
      setPositionMs(0);
      if (!isPlaying) {
        onTogglePlay();
      }
    }
  };

  const progressPct =
    durationMs > 0 ? Math.min(100, (positionMs / durationMs) * 100) : 0;
  const accentColor = isDark ? '#1A1D21' : colors.black;
  const playOrbBg = isDark ? 'rgba(18, 20, 23, 0.72)' : COLORS.white;
  const playBtnIconColor = isDark ? colors.ctaText : COLORS.white;

  return (
    <AmbientSurface
      backgroundColor={colors.tonalNeutral}
      borderRadius={RADII.squircle}
      style={styles.videoCard}>
      <View style={styles.videoHeaderRow}>
        <View style={styles.videoTagPill}>
          <Wind size={13} color={accentColor} strokeWidth={2.2} />
          <Text style={[styles.videoTagText, isDark && {color: accentColor}]}>
            {item.tag}
          </Text>
        </View>
      </View>

      <Text style={styles.videoHeading}>{item.heading}</Text>
      <Text style={styles.videoSub}>{item.subtitle}</Text>

      <View style={styles.videoFrame}>
        <NativeAerionVideo
          ref={videoRef}
          rawName={item.rawName}
          paused={!isPlaying}
          style={styles.nativeVideo}
          onVideoLoad={e => setDurationMs(e.nativeEvent.durationMs || 0)}
          onVideoProgress={e => {
            setPositionMs(e.nativeEvent.positionMs || 0);
            if (e.nativeEvent.durationMs > 0) {
              setDurationMs(e.nativeEvent.durationMs);
            }
          }}
          onVideoEnd={onEnded}
          onVideoError={e =>
            setErrorText(
              e.nativeEvent.message || 'Unable to play video on this device.',
            )
          }
        />

        <TouchableOpacity
          activeOpacity={0.85}
          onPress={onTogglePlay}
          style={styles.videoOverlayTap}
          accessibilityRole="button"
          accessibilityLabel={
            isPlaying ? `Pause ${item.heading}` : `Play ${item.heading}`
          }>
          {!isPlaying ? (
            <View
              style={[
                styles.centerPlayOrb,
                isDark && {backgroundColor: playOrbBg},
              ]}>
              <Play
                size={26}
                color={isDark ? colors.textPrimary : COLORS.black}
                fill={isDark ? colors.textPrimary : COLORS.black}
                style={{marginLeft: 2}}
              />
            </View>
          ) : null}
        </TouchableOpacity>
      </View>

      {errorText ? <Text style={styles.videoError}>{errorText}</Text> : null}

      <View style={styles.controlsRow}>
        <TouchableOpacity onPress={onTogglePlay} style={styles.ctrlBtn}>
          {isPlaying ? (
            <Pause size={15} color={playBtnIconColor} />
          ) : (
            <Play size={15} color={playBtnIconColor} />
          )}
          <Text style={styles.ctrlBtnText}>{isPlaying ? 'Pause' : 'Play'}</Text>
        </TouchableOpacity>

        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              {width: `${progressPct}%`},
              isDark && {backgroundColor: colors.inhalerAccent},
            ]}
          />
        </View>

        <Text style={styles.timeText}>
          {formatMs(positionMs)} / {formatMs(durationMs)}
        </Text>

        <TouchableOpacity
          onPress={handleRestart}
          style={styles.restartBtn}
          accessibilityLabel={`Restart ${item.heading}`}>
          <RotateCcw size={15} color={colors.textPrimary} />
        </TouchableOpacity>
      </View>
    </AmbientSurface>
  );
}

export function CheckInhalerScreen({navigation}: Props) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const {contentTopPadding} = useHeaderMetrics();
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);

  return (
    <View style={styles.root}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle={isDark ? 'light-content' : 'dark-content'}
      />
      <ScreenTransitionEntry duration={260} translateYStart={6}>
        <View style={styles.safeArea}>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[
              styles.scrollContent,
              {paddingTop: contentTopPadding},
            ]}
            showsVerticalScrollIndicator={false}>
            <AnimatedPressable
              captureOrigin={false}
              onPress={() => navigation.goBack()}
              style={styles.backPill}>
              <ArrowLeft size={16} color={colors.black} strokeWidth={2.3} />
              <Text style={styles.backPillText}>Back</Text>
            </AnimatedPressable>

            <Text style={styles.pageTitle}>Check your Inhaler</Text>

            {/* Exact letter-to-letter paragraph from Inhaler_tech.txt */}
            <AmbientSurface
              backgroundColor={colors.tonalBlue}
              borderRadius={RADII.squircle}
              style={styles.studyCard}>
              <Text style={styles.studyParagraph} testID="inhaler-tech-text">
                {INHALER_TECH_PARAGRAPH}
              </Text>
            </AmbientSurface>

            <Text style={styles.sectionTitle}>Technique Demonstration Videos</Text>

            {INHALER_VIDEOS.map(item => (
              <InhalerVideoCard
                key={item.id}
                item={item}
                isPlaying={activeVideoId === item.id}
                onTogglePlay={() =>
                  setActiveVideoId(prev => (prev === item.id ? null : item.id))
                }
                onEnded={() =>
                  setActiveVideoId(prev => (prev === item.id ? null : prev))
                }
              />
            ))}

            {/* Sources section at end of page (no numbering) */}
            <AmbientSurface
              backgroundColor={colors.tonalNeutral}
              borderRadius={RADII.lg}
              style={styles.sourcesCard}>
              <Text style={styles.sourcesTitle}>Sources</Text>
              <Text style={styles.sourceItem}>
                Source: Al-Jahdali H, et al. (2013). Improper inhaler technique
                is associated with poor asthma control and frequent emergency
                department visits. Allergy, Asthma &amp; Clinical Immunology,
                9(1):8.{' '}
                <Text
                  onPress={() => Linking.openURL(STUDY_SOURCE_URL).catch(() => {})}
                  style={styles.doiLinkText}
                  accessibilityRole="link"
                  testID="inhaler-access-it-link">
                  Access it
                </Text>
              </Text>

              <Text style={styles.sourceItem}>
                &ldquo;How to use a dry powder inhaler?&rdquo; : Nationwide
                Children&apos;s
              </Text>
              <Text style={styles.sourceItem}>
                &ldquo;How to Use a Metered-Dose Inhaler without a Valved
                Holding Chamber?&rdquo; : American Lung Association
              </Text>
              <Text style={styles.sourceItem}>
                &ldquo;Mastering Your Inhaler Step-by-Step to Using a Spacer
                with a Metered-Dose Inhaler&rdquo; : American Lung Association
              </Text>
            </AmbientSurface>
          </ScrollView>

          <StackHeader
            title="Check your Inhaler"
            onBack={() => navigation.goBack()}
          />
        </View>
      </ScreenTransitionEntry>
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  root: {flex: 1, backgroundColor: colors.white},
  safeArea: {flex: 1},
  scroll: {flex: 1},
  scrollContent: {
    paddingHorizontal: SPACING.xl,
    paddingBottom: 60,
  },
  backPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: colors.tonalNeutral,
    marginBottom: SPACING.md,
  },
  backPillText: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 13.5,
    color: colors.black,
  },
  pageTitle: {
    ...TYPOGRAPHY.heroTitle,
    color: colors.black,
    marginBottom: SPACING.md,
  },
  studyCard: {
    padding: SPACING.lg,
    marginBottom: SPACING.xl,
  },
  studyParagraph: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 14.5,
    lineHeight: 22,
    color: colors.black,
  },
  sectionTitle: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 18,
    color: colors.black,
    marginBottom: SPACING.md,
  },
  videoCard: {
    padding: SPACING.lg,
    marginBottom: SPACING.lg,
  },
  videoHeaderRow: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  videoTagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primaryAccent,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.full,
  },
  videoTagText: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 11,
    color: isDark ? '#1A1D21' : colors.black,
  },
  videoHeading: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 16.5,
    color: colors.black,
  },
  videoSub: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
    marginBottom: SPACING.md,
  },
  videoFrame: {
    width: '100%',
    height: 196,
    borderRadius: RADII.lg,
    overflow: 'hidden',
    backgroundColor: colors.black,
    position: 'relative',
  },
  nativeVideo: {
    width: '100%',
    height: '100%',
  },
  videoOverlayTap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerPlayOrb: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoError: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 11.5,
    color: colors.emergencyRed,
    marginTop: 6,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  ctrlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.black,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.full,
  },
  ctrlBtnText: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 11.5,
    color: isDark ? '#1A1D21' : colors.white,
  },
  progressTrack: {
    flex: 1,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(0,0,0,0.12)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#1967B2',
  },
  timeText: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 10.5,
    color: colors.textSecondary,
  },
  restartBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sourcesCard: {
    padding: SPACING.lg,
    gap: 8,
    marginTop: SPACING.sm,
  },
  sourcesTitle: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 16,
    color: colors.black,
  },
  sourceItem: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  doiLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 4,
  },
  doiLinkText: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 12,
    color: '#1967B2',
    textDecorationLine: 'underline',
  },
});

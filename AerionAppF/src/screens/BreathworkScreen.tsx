import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {
  ArrowLeft,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react-native';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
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
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Svg, {
  Circle,
  Defs,
  LinearGradient as SvgLinearGradient,
  RadialGradient,
  Stop,
} from 'react-native-svg';
import {useApp} from '../context/AppContext';
import type {RootStackParamList} from '../navigation/types';
import {saveDailyActivityStatusApi} from '../services/aiService';
import {
  getLocalYmd,
  recordBreathworkCompletion,
} from '../services/reportHistoryService';
import {playRawAudioCue, stopAudioPlayback} from '../services/voiceAudioService';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import {
  FONT_FAMILIES,
  RADII,
  SPACING,
} from '../theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'Breathwork'>;

type BreathLanguage = 'en' | 'hi';
type BreathMode = 'moderate' | 'slow';
type BreathDurationMinutes = 10 | 20 | 45;
type SessionPhase =
  | 'setup'
  | 'intro'
  | 'inhale'
  | 'exhale'
  | 'encouragement'
  | 'complete'
  | 'ended';

type CueKey = 'intro' | 'breathe_in' | 'breathe_out' | 'encouragement' | 'complete';

/**
 * Exact asthma-friendly 1:2 inhale-to-exhale pacing ratios from `breathe_assist.py`.
 */
const MODES: Record<BreathMode, {inhale: number; hold: number; exhale: number}> = {
  moderate: {inhale: 2.5, hold: 0, exhale: 5.0},
  slow: {inhale: 3.5, hold: 0, exhale: 7.0},
};

const DURATION_OPTIONS: readonly BreathDurationMinutes[] = [10, 20, 45];

/**
 * Exact cue texts from `breathe_assist.py`.
 */
const CUES: Record<BreathLanguage, Record<CueKey, string>> = {
  en: {
    intro:
      'Sit comfortably. Relax your shoulders. Let your breath settle. We will begin shortly.',
    breathe_in: 'Breathe in.',
    breathe_out: 'Breathe out slowly.',
    encouragement: 'You are doing great. Keep your exhale slow and steady.',
    complete:
      'Well done. Your breathing session is complete. Breathe normally.',
  },
  hi: {
    intro:
      'आराम से बैठें। कंधे ढीले रखें। अपनी सास को स्थिर होने दें। हम शीघ्र शुरू करेंगे।',
    breathe_in: 'सास अंदर लें।',
    breathe_out: 'सास धीरे बाहर छोड़ें।',
    encouragement: 'आप बहुत अच्छा कर रहे हैं। सास धीरे बाहर छोड़ते रहें।',
    complete:
      'बहुत बढ़िया। आपका सास अभ्यास पूरा हुआ। अब सामान्य रूप से सास लें।',
  },
};

const ORB_SIZE = 228;
const MEDITATION_GREEN = '#A4E4BC';
const MEDITATION_GREEN_TOP = '#6FCF97';
const MEDITATION_GREEN_SOFT = '#DCF6E6';
const MEDITATION_GREEN_TINT = 'rgba(164, 228, 188, 0.22)';

function formatRemaining(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function BreathworkScreen({navigation}: Props) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(
    () => createStyles(colors, isDark),
    [colors, isDark],
  );
  const {patient, session} = useApp();
  const patientUid = patient?.patientUid ?? session?.patientUid ?? '';
  const insets = useSafeAreaInsets();

  const [language, setLanguage] = useState<BreathLanguage>('en');
  const [durationMinutes, setDurationMinutes] =
    useState<BreathDurationMinutes>(10);
  const [mode, setMode] = useState<BreathMode>('moderate');

  const [phase, setPhase] = useState<SessionPhase>('setup');
  const [cueText, setCueText] = useState('');
  const [remainingSeconds, setRemainingSeconds] = useState(10 * 60);
  const [soundMuted, setSoundMuted] = useState(false);

  const cancelledRef = useRef(false);
  const mountedRef = useRef(true);
  const mutedRef = useRef(false);
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sleepResolverRef = useRef<(() => void) | null>(null);
  const sleepTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const orbScale = useSharedValue(1);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelledRef.current = true;
      cancelAnimation(orbScale);
      if (countdownTimerRef.current) {
        clearInterval(countdownTimerRef.current);
      }
      if (sleepTimeoutRef.current) {
        clearTimeout(sleepTimeoutRef.current);
      }
      sleepResolverRef.current?.();
      stopAudioPlayback().catch(() => {});
    };
  }, [orbScale]);

  useEffect(() => {
    if (phase === 'setup' || phase === 'ended') {
      orbScale.value = withRepeat(
        withSequence(
          withTiming(1.03, {duration: 3200, easing: Easing.inOut(Easing.sin)}),
          withTiming(0.985, {duration: 3200, easing: Easing.inOut(Easing.sin)}),
        ),
        -1,
        false,
      );
    }
  }, [phase, orbScale]);

  const orbAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{scale: orbScale.value}],
  }));

  const interruptibleSleep = useCallback((ms: number): Promise<void> => {
    if (ms <= 0 || cancelledRef.current) {
      return Promise.resolve();
    }
    return new Promise(resolve => {
      sleepResolverRef.current = resolve;
      sleepTimeoutRef.current = setTimeout(() => {
        sleepTimeoutRef.current = null;
        sleepResolverRef.current = null;
        resolve();
      }, ms);
    });
  }, []);

  const stopSession = useCallback(
    async (navigateBack: boolean) => {
      cancelledRef.current = true;
      if (countdownTimerRef.current) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
      if (sleepTimeoutRef.current) {
        clearTimeout(sleepTimeoutRef.current);
        sleepTimeoutRef.current = null;
      }
      sleepResolverRef.current?.();
      sleepResolverRef.current = null;

      await stopAudioPlayback();

      if (mountedRef.current) {
        if (navigateBack) {
          navigation.goBack();
        } else {
          setPhase('setup');
          setCueText('');
        }
      }
    },
    [navigation],
  );

  const playCueAndWait = useCallback(
    async (
      lang: BreathLanguage,
      key: CueKey,
      minPhaseSeconds: number,
      minSilenceAfterSeconds: number = 0.6,
    ) => {
      const startMs = Date.now();
      if (!mutedRef.current) {
        await playRawAudioCue(`breathe_${lang}_${key}`).catch(() => false);
      }
      if (cancelledRef.current) {
        return;
      }
      const spokenSeconds = (Date.now() - startMs) / 1000;
      const remainingWaitSec = Math.max(
        minSilenceAfterSeconds,
        minPhaseSeconds - spokenSeconds,
      );
      await interruptibleSleep(remainingWaitSec * 1000);
    },
    [interruptibleSleep],
  );

  const initiateSession = useCallback(async () => {
    cancelledRef.current = false;
    const cfg = MODES[mode];
    const totalMs = durationMinutes * 60 * 1000;
    const startMs = Date.now();
    const endTimeMs = startMs + totalMs - 12_000; // reserve 12s for completion cue
    const halfwayMs = startMs + totalMs / 2;
    let encouraged = false;

    setRemainingSeconds(durationMinutes * 60);
    setPhase('intro');
    setCueText(CUES[language].intro);

    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
    }
    countdownTimerRef.current = setInterval(() => {
      const leftSec = Math.max(0, Math.ceil((startMs + totalMs - Date.now()) / 1000));
      setRemainingSeconds(leftSec);
    }, 500);

    try {
      // Intro cue (calm gentle hold)
      orbScale.value = withTiming(1.02, {
        duration: 2400,
        easing: Easing.inOut(Easing.sin),
      });
      await playCueAndWait(language, 'intro', 0, 2.5);

      // Main inhale / exhale breathing loop
      while (!cancelledRef.current && mountedRef.current && Date.now() < endTimeMs) {
        setPhase('inhale');
        setCueText(CUES[language].breathe_in);
        orbScale.value = withTiming(1.13, {
          duration: Math.round(cfg.inhale * 1000),
          easing: Easing.inOut(Easing.sin),
        });
        await playCueAndWait(language, 'breathe_in', cfg.inhale);
        if (cancelledRef.current || !mountedRef.current) {
          return;
        }

        setPhase('exhale');
        setCueText(CUES[language].breathe_out);
        orbScale.value = withTiming(0.92, {
          duration: Math.round(cfg.exhale * 1000),
          easing: Easing.inOut(Easing.sin),
        });
        await playCueAndWait(language, 'breathe_out', cfg.exhale);
        if (cancelledRef.current || !mountedRef.current) {
          return;
        }

        if (!encouraged && Date.now() >= halfwayMs) {
          encouraged = true;
          setPhase('encouragement');
          setCueText(CUES[language].encouragement);
          orbScale.value = withTiming(1.0, {
            duration: 2200,
            easing: Easing.inOut(Easing.sin),
          });
          await playCueAndWait(language, 'encouragement', 0, 1.5);
        }
      }

      if (cancelledRef.current || !mountedRef.current) {
        return;
      }

      // Completion cue & automatic session end
      setPhase('complete');
      setCueText(CUES[language].complete);
      orbScale.value = withTiming(1.0, {
        duration: 2600,
        easing: Easing.inOut(Easing.sin),
      });
      await playCueAndWait(language, 'complete', 0, 0.5);

      if (countdownTimerRef.current) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }

      if (!cancelledRef.current && mountedRef.current) {
        setRemainingSeconds(0);
        setPhase('ended');
        await recordBreathworkCompletion({
          durationMinutes,
          language,
          mode,
        }).catch(() => {});
        if (patientUid) {
          saveDailyActivityStatusApi({
            patientId: patientUid,
            activityType: 'BREATHWORK_DAILY_STATUS',
            date: getLocalYmd(),
            completed: true,
          }).catch(() => {});
        }
        await interruptibleSleep(1500);
        if (!cancelledRef.current && mountedRef.current) {
          navigation.goBack();
        }
      }
    } catch {
      if (countdownTimerRef.current) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
      if (mountedRef.current && !cancelledRef.current) {
        setPhase('setup');
      }
    }
  }, [
    durationMinutes,
    interruptibleSleep,
    language,
    mode,
    navigation,
    orbScale,
    patientUid,
    playCueAndWait,
  ]);

  const handleToggleMute = () => {
    const next = !soundMuted;
    mutedRef.current = next;
    setSoundMuted(next);
    if (next) {
      stopAudioPlayback().catch(() => {});
    }
  };

  const isSessionActive =
    phase === 'intro' ||
    phase === 'inhale' ||
    phase === 'exhale' ||
    phase === 'encouragement' ||
    phase === 'complete';

  const statusHeading =
    phase === 'setup'
      ? 'Choose your session settings'
      : phase === 'intro'
        ? language === 'hi'
          ? 'आराम से बैठें'
          : 'Settle in comfortably'
        : phase === 'inhale'
          ? language === 'hi'
            ? 'सास अंदर लें'
            : 'Breathe In'
          : phase === 'exhale'
            ? language === 'hi'
              ? 'धीरे बाहर छोड़ें'
              : 'Breathe Out'
            : phase === 'encouragement'
              ? language === 'hi'
                ? 'बहुत अच्छा'
                : 'Keep going'
              : phase === 'complete' || phase === 'ended'
                ? language === 'hi'
                  ? 'अभ्यास पूरा हुआ'
                  : 'Session Complete'
                : '';

  const topPad =
    insets.top > 0
      ? insets.top + 10
      : Platform.OS === 'android'
        ? (StatusBar.currentHeight ?? 24) + 10
        : 18;
  const bottomPad = Math.max(insets.bottom, 18) + 18;
  const breathInk = isDark ? colors.textPrimary : colors.white;
  const breathOnFill = isDark ? colors.ctaText : colors.black;
  const greenTop = isDark ? '#5CA87B' : MEDITATION_GREEN_TOP;
  const greenMid = isDark ? colors.breathworkAccent : MEDITATION_GREEN;
  const greenSoft = isDark ? '#B7E2C8' : MEDITATION_GREEN_SOFT;
  const greenMist = isDark ? '#E6E8EB' : colors.white;

  return (
    <View style={styles.root}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle="light-content"
      />

      {/* Top minimal controls matching Aerion Voice */}
      <View style={[styles.topBar, {paddingTop: topPad}]}>
        <TouchableOpacity
          onPress={() => stopSession(true)}
          style={styles.topCircleBtn}
          accessibilityRole="button"
          accessibilityLabel="Back"
          testID="breathwork-back-btn">
          <ArrowLeft size={20} color={breathInk} strokeWidth={2} />
        </TouchableOpacity>

        <View style={styles.topCenter}>
          <Text style={styles.topTitle}>Aerion Guided Meditation</Text>
          {isSessionActive ? (
            <Text style={styles.topTimer}>
              {formatRemaining(remainingSeconds)} remaining •{' '}
              {language === 'hi' ? 'Hindi' : 'English'} •{' '}
              {mode === 'slow' ? 'Slow' : 'Moderate'}
            </Text>
          ) : null}
        </View>

        <View style={styles.topRightSpacer} />
      </View>

      {/* Center Opaque Light-Green Bubble (matching Aerion Voice style) */}
      <View style={styles.centerStage}>
        <Animated.View style={[styles.orbWrap, orbAnimatedStyle]}>
          <Svg width={ORB_SIZE} height={ORB_SIZE} viewBox="0 0 228 228">
            <Defs>
              <SvgLinearGradient
                id="aerionMeditationGreen"
                x1="50%"
                y1="0%"
                x2="50%"
                y2="100%">
                <Stop offset="0%" stopColor={greenTop} stopOpacity="1" />
                <Stop offset="48%" stopColor={greenMid} stopOpacity="1" />
                <Stop offset="78%" stopColor={greenSoft} stopOpacity="1" />
                <Stop offset="100%" stopColor={greenMist} stopOpacity="1" />
              </SvgLinearGradient>
              <RadialGradient
                id="aerionMeditationMist"
                cx="50%"
                cy="74%"
                rx="54%"
                ry="42%">
                <Stop offset="0%" stopColor={greenMist} stopOpacity="0.92" />
                <Stop offset="58%" stopColor={greenSoft} stopOpacity="0.60" />
                <Stop offset="100%" stopColor={greenMid} stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Circle
              cx="114"
              cy="114"
              r="114"
              fill="url(#aerionMeditationGreen)"
            />
            <Circle
              cx="114"
              cy="114"
              r="114"
              fill="url(#aerionMeditationMist)"
            />
          </Svg>
        </Animated.View>

        <Text style={styles.statusLabel} testID="breathwork-status-text">
          {statusHeading}
        </Text>

        {phase === 'setup' ? (
          <View style={styles.optionsCard}>
            {/* Duration */}
            <View style={styles.optionGroup}>
              <Text style={styles.optionLabel}>Duration</Text>
              <View style={styles.pillRow}>
                {DURATION_OPTIONS.map(mins => {
                  const selected = durationMinutes === mins;
                  return (
                    <TouchableOpacity
                      key={mins}
                      onPress={() => setDurationMinutes(mins)}
                      style={[styles.optionPill, selected && styles.optionPillActive]}
                      testID={`breathwork-duration-${mins}`}>
                      <Text
                        style={[
                          styles.optionPillText,
                          selected && styles.optionPillTextActive,
                        ]}>
                        {mins} min
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Language */}
            <View style={styles.optionGroup}>
              <Text style={styles.optionLabel}>Language</Text>
              <View style={styles.pillRow}>
                {(
                  [
                    {key: 'en', label: 'English'},
                    {key: 'hi', label: 'हिंदी (Hindi)'},
                  ] as const
                ).map(item => {
                  const selected = language === item.key;
                  return (
                    <TouchableOpacity
                      key={item.key}
                      onPress={() => setLanguage(item.key)}
                      style={[styles.optionPill, selected && styles.optionPillActive]}
                      testID={`breathwork-lang-${item.key}`}>
                      <Text
                        style={[
                          styles.optionPillText,
                          selected && styles.optionPillTextActive,
                        ]}>
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Mode */}
            <View style={styles.optionGroup}>
              <Text style={styles.optionLabel}>Mode</Text>
              <View style={styles.pillRow}>
                {(
                  [
                    {key: 'moderate', label: 'Moderate (2.5s / 5s)'},
                    {key: 'slow', label: 'Slow (3.5s / 7s)'},
                  ] as const
                ).map(item => {
                  const selected = mode === item.key;
                  return (
                    <TouchableOpacity
                      key={item.key}
                      onPress={() => setMode(item.key)}
                      style={[styles.optionPill, selected && styles.optionPillActive]}
                      testID={`breathwork-mode-${item.key}`}>
                      <Text
                        style={[
                          styles.optionPillText,
                          selected && styles.optionPillTextActive,
                        ]}>
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>
        ) : (
          <>
            {cueText ? (
              <Text style={styles.captionText}>{cueText}</Text>
            ) : null}
            {isSessionActive ? (
              <View style={styles.timerBadge}>
                <Text style={styles.timerBadgeText}>
                  {formatRemaining(remainingSeconds)}
                </Text>
              </View>
            ) : null}
          </>
        )}
      </View>

      {/* Bottom controls mirroring Aerion Voice */}
      <View style={[styles.bottomBar, {paddingBottom: bottomPad}]}>
        {isSessionActive ? (
          <>
            <TouchableOpacity
              onPress={handleToggleMute}
              style={[
                styles.speakerPill,
                soundMuted && styles.speakerPillMuted,
              ]}
              accessibilityRole="button"
              accessibilityLabel={soundMuted ? 'Unmute voice cues' : 'Mute voice cues'}
              testID="breathwork-mute-toggle">
              {soundMuted ? (
                <VolumeX size={20} color={breathOnFill} strokeWidth={2} />
              ) : (
                <Volume2 size={20} color={breathInk} strokeWidth={2} />
              )}
              <Text
                style={[
                  styles.speakerPillText,
                  soundMuted && styles.speakerPillTextMuted,
                ]}>
                {soundMuted ? 'Voice Muted' : 'Voice On'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => stopSession(true)}
              style={styles.endCircle}
              accessibilityRole="button"
              accessibilityLabel="End meditation session"
              testID="breathwork-end-btn">
              <X size={25} color={breathOnFill} strokeWidth={2.4} />
            </TouchableOpacity>
          </>
        ) : (
          <View style={styles.idleActionsRow}>
            <TouchableOpacity
              onPress={initiateSession}
              style={styles.startPill}
              accessibilityRole="button"
              accessibilityLabel="Initiate your session!"
              testID="breathwork-start-btn">
              <Wind size={20} color={breathOnFill} strokeWidth={2.2} />
              <Text style={styles.startPillText}>Initiate your session!</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => stopSession(true)}
              style={styles.endCircle}
              accessibilityRole="button"
              accessibilityLabel="Close">
              <X size={25} color={breathOnFill} strokeWidth={2.4} />
            </TouchableOpacity>
          </View>
        )}
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) => {
  const breathSurface = isDark ? colors.breathworkSurface : colors.black;
  const breathSurfaceAlt = isDark ? '#1D3026' : 'rgba(255, 255, 255, 0.14)';
  const breathAccent = isDark ? colors.breathworkAccent : MEDITATION_GREEN;
  const breathGlow = isDark
    ? 'rgba(122, 198, 152, 0.16)'
    : MEDITATION_GREEN_TINT;
  const breathInk = isDark ? colors.textPrimary : colors.white;
  const breathOnFill = isDark ? colors.ctaText : colors.black;
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: breathSurface,
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: SPACING.xl,
    },
    topCircleBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: breathSurfaceAlt,
      borderWidth: isDark ? 1 : 0,
      borderColor: isDark ? 'rgba(122, 198, 152, 0.22)' : 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
    topRightSpacer: {
      width: 44,
      height: 44,
    },
    topCenter: {
      flex: 1,
      alignItems: 'center',
      paddingHorizontal: SPACING.sm,
    },
    topTitle: {
      fontFamily: FONT_FAMILIES.title,
      fontSize: 17,
      color: breathInk,
      textAlign: 'center',
    },
    topTimer: {
      fontFamily: FONT_FAMILIES.body,
      fontSize: 12,
      color: breathAccent,
      marginTop: 2,
      textAlign: 'center',
    },
    centerStage: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: SPACING.xl,
      gap: SPACING.md,
    },
    orbWrap: {
      width: ORB_SIZE,
      height: ORB_SIZE,
      borderRadius: ORB_SIZE / 2,
      overflow: 'hidden',
      backgroundColor: breathAccent,
      marginBottom: SPACING.sm,
    },
    statusLabel: {
      fontFamily: FONT_FAMILIES.title,
      fontSize: 19,
      color: breathInk,
      textAlign: 'center',
    },
    optionsCard: {
      width: '100%',
      gap: SPACING.md,
      marginTop: SPACING.xs,
    },
    optionGroup: {
      gap: 6,
    },
    optionLabel: {
      fontFamily: FONT_FAMILIES.body,
      fontSize: 12.5,
      color: isDark ? colors.textSecondary : 'rgba(255, 255, 255, 0.72)',
      textAlign: 'center',
    },
    pillRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: SPACING.sm,
    },
    optionPill: {
      paddingHorizontal: SPACING.md + 2,
      paddingVertical: 9,
      borderRadius: RADII.full,
      backgroundColor: breathSurfaceAlt,
      borderWidth: isDark ? 1 : 0,
      borderColor: isDark ? 'rgba(122, 198, 152, 0.16)' : 'transparent',
    },
    optionPillActive: {
      backgroundColor: breathAccent,
      borderColor: 'transparent',
    },
    optionPillText: {
      fontFamily: FONT_FAMILIES.body,
      fontSize: 13.5,
      color: breathInk,
    },
    optionPillTextActive: {
      fontFamily: FONT_FAMILIES.title,
      color: breathOnFill,
    },
    captionText: {
      fontFamily: FONT_FAMILIES.body,
      fontSize: 15,
      lineHeight: 22,
      color: isDark ? colors.textSecondary : 'rgba(255, 255, 255, 0.86)',
      textAlign: 'center',
      maxWidth: 320,
    },
    timerBadge: {
      backgroundColor: breathGlow,
      borderRadius: RADII.full,
      paddingHorizontal: SPACING.lg,
      paddingVertical: 8,
      marginTop: SPACING.xs,
    },
    timerBadgeText: {
      fontFamily: FONT_FAMILIES.title,
      fontSize: 15,
      color: breathAccent,
    },
    bottomBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: SPACING.xl,
      gap: SPACING.md,
    },
    idleActionsRow: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
    },
    startPill: {
      flex: 1,
      height: 56,
      borderRadius: 28,
      backgroundColor: breathAccent,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.sm,
    },
    startPillText: {
      fontFamily: FONT_FAMILIES.title,
      fontSize: 16,
      color: breathOnFill,
    },
    speakerPill: {
      flex: 1,
      height: 56,
      borderRadius: 28,
      backgroundColor: breathSurfaceAlt,
      borderWidth: isDark ? 1 : 0,
      borderColor: isDark ? 'rgba(122, 198, 152, 0.20)' : 'transparent',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.sm,
      paddingHorizontal: SPACING.md,
    },
    speakerPillMuted: {
      backgroundColor: isDark ? colors.ctaBg : colors.white,
    },
    speakerPillText: {
      fontFamily: FONT_FAMILIES.body,
      fontSize: 15,
      color: breathInk,
    },
    speakerPillTextMuted: {
      color: breathOnFill,
    },
    endCircle: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: isDark ? colors.ctaBg : colors.white,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
};

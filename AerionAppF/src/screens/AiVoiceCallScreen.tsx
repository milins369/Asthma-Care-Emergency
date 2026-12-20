import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {
  ArrowLeft,
  Mic,
  MicOff,
  PhoneCall,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react-native';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  AppState,
  BackHandler,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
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
import {
  abandonVoiceSession,
  getVoiceQuotaApi,
  sendVoiceTurn,
  startVoiceSession,
  type VoicePromptAudio,
} from '../services/aiService';
import {
  cancelActiveRecording,
  cleanupTempAudioFile,
  playBase64Wav,
  recordVoiceTurn,
  requestMicrophoneAccess,
  setMicrophoneMuted,
  setSpeakerphoneEnabled,
  stopActiveRecording,
  stopAudioPlayback,
  subscribeToAudioLevel,
} from '../services/voiceAudioService';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import {
  FONT_FAMILIES,
  RADII,
  SHADOWS,
  SPACING,
  TYPOGRAPHY,
} from '../theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'AiVoiceCall'>;

type CallPhase =
  | 'idle'
  | 'connecting'
  | 'speaking'
  | 'listening'
  | 'processing'
  | 'ending'
  | 'ended'
  | 'error';

const ORB_SIZE = 228;
const AUTO_END_SECONDS = 5;

function formatCallDuration(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function AiVoiceCallScreen({navigation}: Props) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(
    () => createStyles(colors, isDark),
    [colors, isDark],
  );
  const {patient, session} = useApp();
  const insets = useSafeAreaInsets();

  const patientUid = patient?.patientUid ?? session?.patientUid ?? '';

  const [phase, setPhase] = useState<CallPhase>('idle');
  const [statusText, setStatusText] = useState(
    'Tap Start Call to turn on speaker & microphone',
  );
  const [captionText, setCaptionText] = useState('');
  const [activeLanguage, setActiveLanguage] = useState<'en' | 'hi' | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [endCountdown, setEndCountdown] = useState<number | null>(null);
  const [dailyRemaining, setDailyRemaining] = useState<number | null>(null);

  useEffect(() => {
    if (!patientUid) {
      return;
    }
    let mounted = true;
    getVoiceQuotaApi(patientUid)
      .then(q => {
        if (mounted) {
          setDailyRemaining(q.remaining);
          if (!q.allowed) {
            setStatusText(
              "You've completed today's 2 voice check-ins. Please come back tomorrow.",
            );
          }
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [patientUid]);

  const activeSessionIdRef = useRef<string | null>(null);
  const callAbortedRef = useRef(false);
  const callCompletedRef = useRef(false);
  const abandonSentForRef = useRef<string | null>(null);
  const activeWavPromiseRef = useRef<Promise<{wavPath: string; cancelled: boolean}> | null>(null);
  const patientUidRef = useRef(patientUid);
  patientUidRef.current = patientUid;
  const mountedRef = useRef(true);
  const autoEndIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const callTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Smooth animated scale & glow for the opaque light-blue orb (ChatGPT Voice style)
  const orbScale = useSharedValue(1);
  const audioBoost = useSharedValue(0);

  const persistIncompleteSession = useCallback(async (reason: string) => {
    const sid = activeSessionIdRef.current;
    if (!sid || callCompletedRef.current || abandonSentForRef.current === sid) {
      return;
    }
    abandonSentForRef.current = sid;
    activeSessionIdRef.current = null;

    let partialWavPath = '';
    try {
      await stopActiveRecording();
      if (activeWavPromiseRef.current) {
        const res = await Promise.race([
          activeWavPromiseRef.current,
          new Promise<{wavPath: string; cancelled: boolean}>(resolve =>
            setTimeout(() => resolve({wavPath: '', cancelled: true}), 1200),
          ),
        ]);
        if (res && !res.cancelled && res.wavPath) {
          partialWavPath = res.wavPath;
        }
      }
    } catch {
      partialWavPath = '';
    }

    const pid = patientUidRef.current;
    if (pid) {
      try {
        await abandonVoiceSession({
          sessionId: sid,
          patientId: pid,
          reason,
          wavPath: partialWavPath || undefined,
        });
      } catch {
        // Best effort — server also persists on DELETE if reachable
      }
    }
    if (partialWavPath) {
      cleanupTempAudioFile(partialWavPath).catch(() => {});
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;

    const unsubAudio = subscribeToAudioLevel(ev => {
      const normalized = Math.min(1, ev.rms / 0.16);
      audioBoost.value = withTiming(normalized * 0.04, {duration: 480});
    });

    const appStateSub = AppState.addEventListener('change', nextState => {
      if (nextState === 'background' && activeSessionIdRef.current && !callCompletedRef.current) {
        callAbortedRef.current = true;
        persistIncompleteSession('app_background').catch(() => {});
      }
    });

    return () => {
      mountedRef.current = false;
      callAbortedRef.current = true;
      appStateSub.remove();
      unsubAudio();
      if (autoEndIntervalRef.current) {
        clearInterval(autoEndIntervalRef.current);
      }
      if (callTimerRef.current) {
        clearInterval(callTimerRef.current);
      }
      if (activeSessionIdRef.current && !callCompletedRef.current) {
        persistIncompleteSession('screen_unmount').catch(() => {});
      } else {
        cancelActiveRecording().catch(() => {});
      }
      stopAudioPlayback().catch(() => {});
      setSpeakerphoneEnabled(false).catch(() => {});
    };
  }, [audioBoost, persistIncompleteSession]);

  useEffect(() => {
    if (phase === 'speaking') {
      orbScale.value = withRepeat(
        withSequence(
          withTiming(1.04, {duration: 2800, easing: Easing.inOut(Easing.sin)}),
          withTiming(0.985, {duration: 2800, easing: Easing.inOut(Easing.sin)}),
        ),
        -1,
        false,
      );
    } else if (phase === 'listening') {
      orbScale.value = withRepeat(
        withSequence(
          withTiming(1.03, {duration: 3600, easing: Easing.inOut(Easing.sin)}),
          withTiming(0.99, {duration: 3600, easing: Easing.inOut(Easing.sin)}),
        ),
        -1,
        false,
      );
    } else if (phase === 'processing' || phase === 'connecting') {
      orbScale.value = withRepeat(
        withSequence(
          withTiming(1.025, {duration: 3000, easing: Easing.inOut(Easing.sin)}),
          withTiming(0.985, {duration: 3000, easing: Easing.inOut(Easing.sin)}),
        ),
        -1,
        false,
      );
    } else {
      orbScale.value = withSpring(1, {damping: 20, stiffness: 90});
      audioBoost.value = withTiming(0, {duration: 400});
    }
  }, [phase, orbScale, audioBoost]);

  const orbAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{scale: orbScale.value + audioBoost.value}],
  }));

  const stopTimers = useCallback(() => {
    if (autoEndIntervalRef.current) {
      clearInterval(autoEndIntervalRef.current);
      autoEndIntervalRef.current = null;
    }
    if (callTimerRef.current) {
      clearInterval(callTimerRef.current);
      callTimerRef.current = null;
    }
  }, []);

  const endCallImmediately = useCallback(
    async (navigateBack: boolean = false, reason: string = 'user_exit') => {
      callAbortedRef.current = true;
      stopTimers();
      setEndCountdown(null);

      await stopAudioPlayback();
      if (activeSessionIdRef.current && !callCompletedRef.current) {
        await persistIncompleteSession(reason);
      } else {
        await cancelActiveRecording();
      }
      await setMicrophoneMuted(false);
      await setSpeakerphoneEnabled(false);

      if (mountedRef.current) {
        setIsMuted(false);
        setPhase('ended');
        setStatusText('Call ended');
        if (navigateBack) {
          navigation.goBack();
        }
      }
    },
    [navigation, persistIncompleteSession, stopTimers],
  );

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (activeSessionIdRef.current && !callCompletedRef.current) {
        endCallImmediately(true, 'hardware_back').catch(() => {});
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [endCallImmediately]);

  const playPrompts = useCallback(
    async (prompts: VoicePromptAudio[]): Promise<boolean> => {
      for (const prompt of prompts) {
        if (callAbortedRef.current || !mountedRef.current) {
          return false;
        }
        setCaptionText(prompt.text);
        if (prompt.audio_base64) {
          await playBase64Wav(prompt.audio_base64);
        }
      }
      return !callAbortedRef.current && mountedRef.current;
    },
    [],
  );

  const startAutoEndCountdown = useCallback(
    (seconds: number) => {
      const total = Math.max(1, seconds);
      setPhase('ending');
      setEndCountdown(total);
      setStatusText(`Call ending in ${total}s...`);

      let remaining = total;
      autoEndIntervalRef.current = setInterval(() => {
        remaining -= 1;
        if (callAbortedRef.current || !mountedRef.current) {
          if (autoEndIntervalRef.current) {
            clearInterval(autoEndIntervalRef.current);
            autoEndIntervalRef.current = null;
          }
          return;
        }
        if (remaining <= 0) {
          if (autoEndIntervalRef.current) {
            clearInterval(autoEndIntervalRef.current);
            autoEndIntervalRef.current = null;
          }
          endCallImmediately(true).catch(() => {});
        } else {
          setEndCountdown(remaining);
          setStatusText(`Call ending in ${remaining}s...`);
        }
      }, 1000);
    },
    [endCallImmediately],
  );

  const startCall = useCallback(async () => {
    callAbortedRef.current = false;
    callCompletedRef.current = false;
    abandonSentForRef.current = null;
    setErrorMessage(null);
    setEndCountdown(null);
    setElapsedSeconds(0);
    setActiveLanguage(null);
    setCaptionText('');
    setIsMuted(false);
    setIsSpeakerOn(true);
    setPhase('connecting');
    setStatusText('Enabling speaker & microphone...');

    const micGranted = await requestMicrophoneAccess();
    if (callAbortedRef.current || !mountedRef.current) {
      return;
    }
    if (!micGranted) {
      setPhase('error');
      setErrorMessage(
        'Microphone permission is required to start the Aerion Voice Call.',
      );
      setStatusText('Microphone permission denied');
      return;
    }

    await setSpeakerphoneEnabled(true);
    await setMicrophoneMuted(false);

    if (callTimerRef.current) {
      clearInterval(callTimerRef.current);
    }
    callTimerRef.current = setInterval(() => {
      setElapsedSeconds(prev => prev + 1);
    }, 1000);

    try {
      setStatusText('Checking today’s voice check-in availability...');
      if (patientUid) {
        try {
          const quota = await getVoiceQuotaApi(patientUid);
          setDailyRemaining(quota.remaining);
          if (!quota.allowed) {
            if (callTimerRef.current) {
              clearInterval(callTimerRef.current);
              callTimerRef.current = null;
            }
            setPhase('error');
            setErrorMessage(
              "You've completed today's 2 voice check-ins. Please try again tomorrow.",
            );
            setStatusText('Daily limit reached (2/2 today)');
            return;
          }
        } catch {
          // Server enforces the 2/day limit authoritatively on /voice/start
        }
      }
      setStatusText('Connecting to Aerion Voice...');
      const startRes = await startVoiceSession({patientId: patientUid});
      setDailyRemaining(prev => (prev !== null ? Math.max(0, prev - 1) : null));
      if (callAbortedRef.current || !mountedRef.current) {
        activeSessionIdRef.current = startRes.session_id;
        persistIncompleteSession('cancelled_before_start').catch(() => {});
        return;
      }

      activeSessionIdRef.current = startRes.session_id;
      let nextPrompts = startRes.prompts;
      let isFinal = startRes.is_final;
      let autoEndSec = startRes.auto_end_after_sec ?? AUTO_END_SECONDS;

      while (!callAbortedRef.current && mountedRef.current) {
        // 1. Aerion speaks
        setPhase('speaking');
        setStatusText('Aerion is speaking...');
        const finishedSpeaking = await playPrompts(nextPrompts);
        if (!finishedSpeaking) {
          return;
        }

        // 2. Final sign-off completed -> auto-end after 5 seconds!
        if (isFinal) {
          callCompletedRef.current = true;
          activeSessionIdRef.current = null;
          startAutoEndCountdown(autoEndSec || AUTO_END_SECONDS);
          return;
        }

        // 3. Turn on microphone and listen until silence
        setPhase('listening');
        setStatusText('Listening... speak your answer');
        const recPromise = recordVoiceTurn({
          maxSeconds: 45,
          silenceThreshold: 0.015,
          silenceDurationSeconds: 2.5,
        });
        activeWavPromiseRef.current = recPromise;
        const recording = await recPromise;
        activeWavPromiseRef.current = null;

        if (recording.cancelled || callAbortedRef.current || !mountedRef.current) {
          // If call exited mid-turn, persistIncompleteSession handles uploading & deleting this WAV
          if (!callAbortedRef.current && recording.wavPath) {
            cleanupTempAudioFile(recording.wavPath).catch(() => {});
          }
          return;
        }

        // 4. Upload recorded WAV -> backend transcribes, uploads to S3, returns next prompt
        setPhase('processing');
        setStatusText('Understanding your answer...');
        try {
          const turnRes = await sendVoiceTurn({
            sessionId: activeSessionIdRef.current!,
            patientId: patientUid,
            wavPath: recording.wavPath,
          });
          cleanupTempAudioFile(recording.wavPath).catch(() => {});

          if (callAbortedRef.current || !mountedRef.current) {
            return;
          }
          if (turnRes.language === 'en' || turnRes.language === 'hi') {
            setActiveLanguage(turnRes.language);
          }
          if (turnRes.transcript) {
            setCaptionText(`You: ${turnRes.transcript}`);
          }
          nextPrompts = turnRes.prompts;
          isFinal = turnRes.is_final;
          autoEndSec = turnRes.auto_end_after_sec ?? AUTO_END_SECONDS;
        } catch (turnErr) {
          cleanupTempAudioFile(recording.wavPath).catch(() => {});
          throw turnErr;
        }
      }
    } catch (err) {
      stopTimers();
      await setSpeakerphoneEnabled(false);
      if (activeSessionIdRef.current && !callCompletedRef.current) {
        await persistIncompleteSession('connection_error');
      }
      if (mountedRef.current && !callAbortedRef.current) {
        setPhase('error');
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Unable to complete the voice call.',
        );
        setStatusText('Connection issue');
      }
    }
  }, [patientUid, persistIncompleteSession, playPrompts, startAutoEndCountdown, stopTimers]);

  const handleToggleMute = async () => {
    const next = !isMuted;
    setIsMuted(next);
    await setMicrophoneMuted(next);
  };

  const handleToggleSpeaker = async () => {
    const next = !isSpeakerOn;
    setIsSpeakerOn(next);
    await setSpeakerphoneEnabled(next);
  };

  const isCallActive =
    phase === 'connecting' ||
    phase === 'speaking' ||
    phase === 'listening' ||
    phase === 'processing' ||
    phase === 'ending';

  const topPad =
    insets.top > 0
      ? insets.top + 10
      : Platform.OS === 'android'
        ? (StatusBar.currentHeight ?? 24) + 10
        : 18;
  const bottomPad = Math.max(insets.bottom, 18) + 18;
  const voiceAccent = isDark ? colors.voiceCallAccent : colors.primaryAccent;
  const voiceInk = isDark ? colors.textPrimary : colors.white;
  const voiceOnFill = isDark ? colors.ctaText : colors.black;
  const voiceOrbTop = isDark ? '#5894C9' : '#6FB0EC';
  const voiceOrbMid = isDark ? colors.voiceCallAccent : colors.primaryAccent;
  const voiceOrbSoft = isDark ? '#C3DDF4' : '#DCECFB';
  const voiceOrbHighlight = isDark ? '#E6E8EB' : colors.white;

  return (
    <View style={styles.root}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle="light-content"
      />

      {/* Top minimal controls echoing ChatGPT Voice Mode */}
      <View style={[styles.topBar, {paddingTop: topPad}]}>
        <TouchableOpacity
          onPress={() => endCallImmediately(true)}
          style={styles.topCircleBtn}
          accessibilityRole="button"
          accessibilityLabel="Back"
          testID="voice-back-btn">
          <ArrowLeft size={20} color={voiceInk} strokeWidth={2} />
        </TouchableOpacity>

        <View style={styles.topCenter}>
          <Text style={styles.topTitle}>Aerion Voice</Text>
          {isCallActive ? (
            <Text style={styles.topTimer}>
              {formatCallDuration(elapsedSeconds)}
              {activeLanguage
                ? ` • ${activeLanguage === 'hi' ? 'Hindi' : 'English'}`
                : ''}
            </Text>
          ) : dailyRemaining !== null ? (
            <Text style={styles.topTimer} testID="voice-quota-text">
              {dailyRemaining}/2 left today
            </Text>
          ) : null}
        </View>

        <View style={{width: 44, height: 44}} />
      </View>

      {/* Center Opaque Light-Blue Bubble (ChatGPT Voice Mode inspired) */}
      <View style={styles.centerStage}>
        <Animated.View style={[styles.orbWrap, orbAnimatedStyle]}>
          <Svg width={ORB_SIZE} height={ORB_SIZE} viewBox="0 0 228 228">
            <Defs>
              <SvgLinearGradient
                id="aerionVoiceBlue"
                x1="50%"
                y1="0%"
                x2="50%"
                y2="100%">
                <Stop offset="0%" stopColor={voiceOrbTop} stopOpacity="1" />
                <Stop offset="48%" stopColor={voiceOrbMid} stopOpacity="1" />
                <Stop offset="78%" stopColor={voiceOrbSoft} stopOpacity="1" />
                <Stop offset="100%" stopColor={voiceOrbHighlight} stopOpacity="1" />
              </SvgLinearGradient>
              <RadialGradient
                id="aerionCloudMist"
                cx="50%"
                cy="74%"
                rx="54%"
                ry="42%">
                <Stop offset="0%" stopColor={voiceOrbHighlight} stopOpacity="0.94" />
                <Stop offset="58%" stopColor={voiceOrbSoft} stopOpacity="0.62" />
                <Stop offset="100%" stopColor={voiceAccent} stopOpacity="0" />
              </RadialGradient>
            </Defs>
            {/* Solid opaque light-blue bubble */}
            <Circle
              cx="114"
              cy="114"
              r="114"
              fill="url(#aerionVoiceBlue)"
            />
            <Circle
              cx="114"
              cy="114"
              r="114"
              fill="url(#aerionCloudMist)"
            />
          </Svg>
        </Animated.View>

        <Text style={styles.statusLabel} testID="voice-status-text">
          {statusText}
        </Text>

        {captionText ? (
          <Text style={styles.captionText} numberOfLines={4}>
            {captionText}
          </Text>
        ) : null}

        {errorMessage ? (
          <Text style={styles.errorText}>{errorMessage}</Text>
        ) : null}

        {endCountdown !== null ? (
          <View style={styles.countdownPill}>
            <Text style={styles.countdownText}>
              Ending automatically in {endCountdown}s
            </Text>
          </View>
        ) : null}

        {phase === 'listening' ? (
          <TouchableOpacity
            onPress={() => stopActiveRecording()}
            style={styles.doneSpeakingPill}>
            <Text style={styles.doneSpeakingText}>Tap when finished speaking</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Bottom control dock echoing ChatGPT Voice Mode */}
      <View style={[styles.bottomBar, {paddingBottom: bottomPad}]}>
        {isCallActive ? (
          <>
            <TouchableOpacity
              onPress={handleToggleSpeaker}
              style={styles.speakerPill}
              accessibilityRole="button"
              accessibilityLabel="Toggle speaker"
              testID="voice-speaker-toggle">
              {isSpeakerOn ? (
                <Volume2 size={20} color={voiceInk} strokeWidth={2} />
              ) : (
                <VolumeX size={20} color={colors.neutral} strokeWidth={2} />
              )}
              <Text style={styles.speakerPillText}>
                {isSpeakerOn ? 'Speaker On' : 'Speaker Off'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleToggleMute}
              style={[styles.circleControl, isMuted && styles.circleControlMuted]}
              accessibilityRole="button"
              accessibilityLabel={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              testID="voice-mute-toggle">
              {isMuted ? (
                <MicOff size={22} color={isDark ? colors.ctaText : colors.white} strokeWidth={2} />
              ) : (
                <Mic size={22} color={voiceInk} strokeWidth={2} />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => endCallImmediately(true)}
              style={styles.endCallCircle}
              accessibilityRole="button"
              accessibilityLabel="End call"
              testID="voice-end-call-btn">
              <X size={25} color={voiceOnFill} strokeWidth={2.4} />
            </TouchableOpacity>
          </>
        ) : (
          <View style={styles.idleActionsRow}>
            <TouchableOpacity
              onPress={startCall}
              style={[
                styles.startCallPill,
                dailyRemaining === 0 && styles.startCallPillDisabled,
              ]}
              disabled={dailyRemaining === 0}
              accessibilityRole="button"
              accessibilityLabel="Start AI Voice Call"
              testID="voice-start-call-btn">
              <PhoneCall size={20} color={voiceOnFill} strokeWidth={2.2} />
              <Text style={styles.startCallText}>
                {dailyRemaining === 0
                  ? 'Daily Limit Reached (2/2)'
                  : phase === 'error' || phase === 'ended'
                    ? 'Start Call Again'
                    : 'Start Call'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => navigation.goBack()}
              style={styles.endCallCircle}
              accessibilityRole="button"
              accessibilityLabel="Close">
              <X size={25} color={voiceOnFill} strokeWidth={2.4} />
            </TouchableOpacity>
          </View>
        )}
      </View>

    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) => {
  const voiceInk = isDark ? colors.textPrimary : colors.white;
  const voiceAccent = isDark ? colors.voiceCallAccent : colors.primaryAccent;
  const voiceSurface = isDark ? colors.voiceCallSurface : colors.black;
  const voiceSurfaceAlt = isDark ? '#1F2E3D' : 'rgba(255, 255, 255, 0.14)';
  const voiceOnFill = isDark ? colors.ctaText : colors.black;
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: voiceSurface,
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
      backgroundColor: voiceSurfaceAlt,
      borderWidth: isDark ? 1 : 0,
      borderColor: isDark ? 'rgba(134, 188, 232, 0.20)' : 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
    topCenter: {
      alignItems: 'center',
    },
    topTitle: {
      fontFamily: FONT_FAMILIES.title,
      fontSize: 17,
      color: voiceInk,
    },
    topTimer: {
      fontFamily: FONT_FAMILIES.body,
      fontSize: 12,
      color: voiceAccent,
      marginTop: 2,
    },
    centerStage: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: SPACING.xl,
      gap: SPACING.lg,
    },
    orbWrap: {
      width: ORB_SIZE,
      height: ORB_SIZE,
      borderRadius: ORB_SIZE / 2,
      overflow: 'hidden',
      backgroundColor: voiceAccent,
      marginBottom: SPACING.md,
    },
    statusLabel: {
      fontFamily: FONT_FAMILIES.title,
      fontSize: 18,
      color: voiceInk,
      textAlign: 'center',
    },
    captionText: {
      fontFamily: FONT_FAMILIES.body,
      fontSize: 14.5,
      lineHeight: 21,
      color: isDark ? colors.textSecondary : 'rgba(255, 255, 255, 0.82)',
      textAlign: 'center',
      maxWidth: 320,
    },
    errorText: {
      fontFamily: FONT_FAMILIES.body,
      fontSize: 13.5,
      color: isDark ? colors.emergencyRed : colors.warmAlert,
      textAlign: 'center',
      maxWidth: 300,
    },
    countdownPill: {
      backgroundColor: isDark
        ? 'rgba(134, 188, 232, 0.16)'
        : 'rgba(168, 207, 240, 0.22)',
      borderRadius: RADII.full,
      paddingHorizontal: SPACING.lg,
      paddingVertical: 8,
    },
    countdownText: {
      fontFamily: FONT_FAMILIES.title,
      fontSize: 13,
      color: voiceAccent,
    },
    doneSpeakingPill: {
      backgroundColor: voiceSurfaceAlt,
      borderRadius: RADII.full,
      paddingHorizontal: SPACING.lg,
      paddingVertical: 9,
    },
    doneSpeakingText: {
      fontFamily: FONT_FAMILIES.body,
      fontSize: 13,
      color: voiceInk,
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
    startCallPill: {
      flex: 1,
      height: 56,
      borderRadius: 28,
      backgroundColor: voiceAccent,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.sm,
    },
    startCallPillDisabled: {
      opacity: 0.55,
    },
    startCallText: {
      fontFamily: FONT_FAMILIES.title,
      fontSize: 16,
      color: voiceOnFill,
    },
    speakerPill: {
      flex: 1,
      height: 56,
      borderRadius: 28,
      backgroundColor: voiceSurfaceAlt,
      borderWidth: isDark ? 1 : 0,
      borderColor: isDark ? 'rgba(134, 188, 232, 0.18)' : 'transparent',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.sm,
      paddingHorizontal: SPACING.md,
    },
    speakerPillText: {
      fontFamily: FONT_FAMILIES.body,
      fontSize: 15,
      color: voiceInk,
    },
    circleControl: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: voiceSurfaceAlt,
      borderWidth: isDark ? 1 : 0,
      borderColor: isDark ? 'rgba(134, 188, 232, 0.18)' : 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
    circleControlMuted: {
      backgroundColor: colors.errorRed,
      borderColor: 'transparent',
    },
    endCallCircle: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: isDark ? colors.ctaBg : colors.white,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modalCard: {
      backgroundColor: colors.surface3,
      borderRadius: RADII.xl,
      padding: SPACING.xl,
      gap: SPACING.md,
      ...(isDark
        ? {borderWidth: 1, borderColor: 'rgba(155, 194, 229, 0.22)'}
        : SHADOWS.elevated),
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    modalTitle: {
      ...TYPOGRAPHY.screenHeader,
      fontFamily: FONT_FAMILIES.title,
      fontSize: 20,
      color: colors.textPrimary,
    },
    modalCloseBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: colors.tonalNeutral,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modalHint: {
      ...TYPOGRAPHY.caption,
      fontFamily: FONT_FAMILIES.body,
      color: colors.textSecondary,
      lineHeight: 18,
    },
    urlInput: {
      borderWidth: 1,
      borderColor: colors.hairlineStrong,
      borderRadius: RADII.md,
      paddingHorizontal: SPACING.md,
      paddingVertical: 10,
      fontFamily: FONT_FAMILIES.body,
      fontSize: 14,
      color: colors.textPrimary,
    },
    urlError: {
      ...TYPOGRAPHY.caption,
      color: colors.errorRed,
    },
    saveUrlBtn: {
      backgroundColor: voiceAccent,
      borderRadius: RADII.full,
      paddingVertical: SPACING.md,
      alignItems: 'center',
    },
    saveUrlBtnText: {
      ...TYPOGRAPHY.primaryButton,
      fontFamily: FONT_FAMILIES.title,
      color: voiceOnFill,
    },
  });
};

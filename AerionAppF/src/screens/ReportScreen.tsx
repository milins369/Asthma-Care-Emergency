import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {Clock, Sparkles} from 'lucide-react-native';
import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {AmbientCanvasBackground} from '../components/AmbientCanvasBackground';
import {AmbientSurface} from '../components/AmbientSurface';
import {PrimaryButton} from '../components/PrimaryButton';
import {ScreenTransitionEntry} from '../components/ReusableSplashScreen';
import {StackHeader, useHeaderMetrics} from '../components/ScreenHeaderBar';
import {useApp} from '../context/AppContext';
import type {RootStackParamList} from '../navigation/types';
import {loadAdherenceLogs} from '../services/adherenceService';
import {
  ensureHindiReportApi,
  generateReportApi,
  getLatestReportApi,
  type AiReportApiResponse,
  type AiReportContent,
} from '../services/aiService';
import {
  cacheLatestReportLocally,
  ensureAndGetInstallTimestampMs,
  hasBreathworkToday,
  isFirst24HoursSinceInstall,
  loadAqiHistory24h,
  loadBreathworkHistory,
  loadCachedReportLocally,
} from '../services/reportHistoryService';
import {loadPersistedWearableState} from '../services/wearableService';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import {
  FONT_FAMILIES,
  RADII,
  SPACING,
  TYPOGRAPHY,
} from '../theme/theme';
import {resolveFirstName} from '../utils/validation';

type Props = NativeStackScreenProps<RootStackParamList, 'Report'>;

function formatCooldown(remainingSec: number): string {
  const safe = Math.max(0, Math.floor(remainingSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hrs > 0) {
    return `${hrs}h ${mins}m`;
  }
  if (mins > 0) {
    return `${mins}m`;
  }
  return `${safe}s`;
}

function formatGeneratedAt(iso: string | null): string {
  if (!iso) {
    return '';
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return '';
  }
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${min} on ${dd}/${mm}/${yyyy}`;
}

export function ReportScreen({navigation}: Props) {
  const {colors, isDark} = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const {patient, session, currentAqi} = useApp();
  const isCaretaker = session?.role === 'caretaker';
  const patientUid = patient?.patientUid ?? session?.patientUid ?? '';
  const profileName = resolveFirstName(patient) || '';
  const {contentTopPadding} = useHeaderMetrics();

  // Default language is always English; user can freely switch EN <-> HI after generation
  const [viewLang, setViewLang] = useState<'en' | 'hi'>('en');
  const [reportState, setReportState] = useState<AiReportApiResponse | null>(
    null,
  );
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [remainingSec, setRemainingSec] = useState(0);
  const [isFirst24h, setIsFirst24h] = useState(false);

  const syncCooldownFromResponse = useCallback((resp: AiReportApiResponse) => {
    setReportState(resp);
    setRemainingSec(Math.max(0, resp.remaining_seconds || 0));
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const installedAt = await ensureAndGetInstallTimestampMs();
      if (mounted) {
        setIsFirst24h(isFirst24HoursSinceInstall(installedAt));
      }
      if (!patientUid) {
        setLoadingInitial(false);
        return;
      }
      const cached =
        await loadCachedReportLocally<AiReportApiResponse>(patientUid);
      if (cached && mounted) {
        if (cached.next_available_at) {
          const left = Math.max(
            0,
            Math.floor(
              (Date.parse(cached.next_available_at) - Date.now()) / 1000,
            ),
          );
          syncCooldownFromResponse({
            ...cached,
            cooldown_active: left > 0,
            remaining_seconds: left,
          });
        } else {
          syncCooldownFromResponse(cached);
        }
      }
      try {
        const fresh = await getLatestReportApi(patientUid);
        if (mounted) {
          syncCooldownFromResponse(fresh);
          if (fresh.has_report) {
            cacheLatestReportLocally(patientUid, fresh).catch(() => {});
          }
        }
      } catch {
        // Keep cached report visible if briefly offline
      } finally {
        if (mounted) {
          setLoadingInitial(false);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, [patientUid, syncCooldownFromResponse]);

  useEffect(() => {
    if (remainingSec <= 0) {
      return;
    }
    const timer = setInterval(() => {
      setRemainingSec(prev => {
        if (prev <= 1) {
          setReportState(curr =>
            curr ? {...curr, cooldown_active: false, remaining_seconds: 0} : curr,
          );
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [remainingSec > 0]);

  const handleGetReport = async () => {
    if (generating || remainingSec > 0) {
      return;
    }
    if (!patientUid) {
      setErrorMsg('Profile is still syncing. Please try again shortly.');
      return;
    }
    setGenerating(true);
    setErrorMsg(null);
    try {
      const [adherenceLogs, breathworkLogs, aqiHistory, wearableState] =
        await Promise.all([
          loadAdherenceLogs(),
          loadBreathworkHistory(),
          loadAqiHistory24h(),
          loadPersistedWearableState().catch(() => null),
        ]);

      const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
      const latestWatchTs = Math.max(
        ...(wearableState?.hrHistory ?? []).map(h => h.timestamp),
        wearableState?.latestSpo2At ?? 0,
        0,
      );
      const wearableConnectedIn24h = latestWatchTs >= cutoff24h;

      const combinedAqi = [...aqiHistory];
      if (currentAqi && Number.isFinite(currentAqi.aqi)) {
        combinedAqi.unshift({
          timestamp: new Date().toISOString(),
          aqi: Math.round(currentAqi.aqi),
          category: currentAqi.advisory?.category ?? '',
          city: currentAqi.location?.city ?? '',
          state: currentAqi.location?.state ?? '',
        });
      }
      const breath24h = breathworkLogs.filter(b => {
        const ts = Date.parse(b.completedAt);
        return Number.isFinite(ts) && ts >= cutoff24h;
      });

      const resp = await generateReportApi({
        patientId: patientUid,
        language: 'en',
        patientName: profileName,
        isCaregiver: isCaretaker,
        wearableConnectedIn24h,
        triggers: (patient?.triggers ?? []).map(t =>
          t === 'Other' && patient?.otherTrigger
            ? `Other (${patient.otherTrigger})`
            : t,
        ),
        medications: (patient?.medications ?? []).map(m => ({
          id: m.id,
          name: m.name,
          dosageType: m.dosageType,
          time: m.time,
          isEnabled: m.isEnabled,
        })),
        localAdherence: adherenceLogs.map(a => ({
          medicationName: a.medicationName,
          dosageType: a.dosageType,
          scheduledTime: a.scheduledTime,
          action: a.action,
          onTime: a.onTime,
          completedAt: a.completedAt,
        })),
        breathworkCompletedToday: hasBreathworkToday(breathworkLogs),
        breathworkSessions24h: breath24h.map(b => ({
          completedAt: b.completedAt,
          durationMinutes: b.durationMinutes,
          language: b.language,
          mode: b.mode,
        })),
        aqiReadings: combinedAqi.slice(0, 20),
      });
      syncCooldownFromResponse(resp);
      await cacheLatestReportLocally(patientUid, resp);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to prepare the wellness report right now.',
      );
    } finally {
      setGenerating(false);
    }
  };

  // Verify EVERY non-empty report field & bullet is translated to Hindi (not just 3 fields!)
  const hasCompleteDevanagari = (
    rep: AiReportContent | null | undefined,
  ): boolean => {
    if (!rep) {
      return false;
    }
    const checkStr = (val: unknown): boolean => {
      if (typeof val !== 'string') {
        return true;
      }
      const trimmed = val.trim();
      if (!trimmed) {
        return true;
      }
      const asciiWords = (trimmed.match(/[A-Za-z]{3,}/g) ?? []).length;
      if (asciiWords < 2) {
        return true;
      }
      return /[\u0900-\u097F]/.test(trimmed);
    };
    const scalarKeys: Array<keyof AiReportContent> = [
      'greeting_and_celebration',
      'overall_summary',
      'triggers_snapshot',
      'medication_adherence',
      'breathwork_activity',
      'chatbot_questions_summary',
      'voice_checkin_summary',
      'vitals_and_thresholds',
      'aqi_exposure',
      'motivation_message',
    ];
    for (const k of scalarKeys) {
      if (!checkStr(rep[k])) {
        return false;
      }
    }
    const listKeys: Array<keyof AiReportContent> = [
      'positive_achievements',
      'gentle_opportunities',
      'lifestyle_suggestions',
    ];
    for (const k of listKeys) {
      const arr = rep[k];
      if (Array.isArray(arr)) {
        for (const item of arr) {
          if (!checkStr(item)) {
            return false;
          }
        }
      }
    }
    return /[\u0900-\u097F]/.test(
      `${rep.greeting_and_celebration || ''} ${rep.overall_summary || ''}`,
    );
  };

  const [translatingHi, setTranslatingHi] = useState(false);

  const handleSelectHindi = useCallback(async () => {
    setViewLang('hi');
    if (!reportState?.has_report || !patientUid) {
      return;
    }
    const hiCandidate = reportState.reports?.hi;
    if (hasCompleteDevanagari(hiCandidate)) {
      return;
    }
    setTranslatingHi(true);
    setErrorMsg(null);
    try {
      const upgraded = await ensureHindiReportApi({
        patientId: patientUid,
        patientName: profileName,
        isCaregiver: isCaretaker,
      });
      if (upgraded.has_report) {
        syncCooldownFromResponse(upgraded);
        await cacheLatestReportLocally(patientUid, upgraded);
      }
    } catch {
      // Keep visible state cleanly without crashing
    } finally {
      setTranslatingHi(false);
    }
  }, [reportState, patientUid, profileName, isCaretaker, syncCooldownFromResponse]);

  const activeReport: AiReportContent | null = useMemo(() => {
    if (!reportState?.report) {
      return null;
    }
    if (reportState.reports) {
      return viewLang === 'hi'
        ? reportState.reports.hi || reportState.report
        : reportState.reports.en || reportState.report;
    }
    return reportState.report;
  }, [reportState, viewLang]);

  const cooldownActive = remainingSec > 0;
  const isHi = viewLang === 'hi';
  const showWatchSection =
    Boolean(activeReport?.vitals_and_thresholds?.trim()) &&
    activeReport?.recorded_stats?.include_watch_section !== false;

  const renderDivider = () => <View style={styles.hairlineDivider} />;

  const renderSection = (heading: string, body?: string) => {
    if (!body || !body.trim()) {
      return null;
    }
    return (
      <View style={styles.flowSection}>
        <Text style={styles.sectionEyebrow}>{heading}</Text>
        <Text style={styles.sectionBody}>{body.trim()}</Text>
      </View>
    );
  };

  const renderBullets = (heading: string, items?: string[]) => {
    if (!items || items.length === 0) {
      return null;
    }
    return (
      <View style={styles.flowSection}>
        <Text style={styles.sectionEyebrow}>{heading}</Text>
        {items.map((line, i) => (
          <View key={i} style={styles.bulletRow}>
            <View style={styles.bulletDot} />
            <Text style={styles.sectionBodyFlex}>{line}</Text>
          </View>
        ))}
      </View>
    );
  };

  const greetingText = useMemo(() => {
    if (!activeReport) {
      return '';
    }
    if (isCaretaker && profileName) {
      // Address the patient directly by name in Caregiver interface (no "Hello ...")
      return profileName;
    }
    return activeReport.greeting_and_celebration;
  }, [activeReport, isCaretaker, profileName]);

  return (
    <View style={styles.safeArea}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle={isDark ? 'light-content' : 'dark-content'}
      />
      <AmbientCanvasBackground />

      <ScreenTransitionEntry
        duration={145}
        translateYStart={6}
        scaleStart={0.985}>
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            {paddingTop: contentTopPadding},
          ]}
          showsVerticalScrollIndicator={false}>
          {/* Single unified glowing frosted-blue card matching the reference link-code card */}
          <AmbientSurface
            backgroundColor={isDark ? colors.surface1 : colors.tonalBlue}
            glowColor={colors.tonalBlueGlow}
            borderRadius={RADII.squircle}
            style={styles.unifiedCard}>
            <View style={styles.headerRow}>
              <View style={styles.titleCol}>
                <Text style={styles.eyebrow}>
                  {isCaretaker && profileName
                    ? profileName.toUpperCase()
                    : isHi
                      ? 'एरिऑन स्वास्थ्य रिपोर्ट'
                      : 'AERION WELLNESS REPORT'}
                </Text>
                <Text style={styles.mainTitle}>
                  {isCaretaker && profileName
                    ? profileName
                    : isHi
                      ? 'स्वास्थ्य सारांश'
                      : '24-Hour Summary'}
                </Text>
              </View>
              <View style={styles.langToggleRow}>
                <TouchableOpacity
                  onPress={() => setViewLang('en')}
                  style={[
                    styles.langChip,
                    viewLang === 'en' && styles.langChipActive,
                  ]}
                  testID="report-lang-en">
                  <Text
                    style={[
                      styles.langChipText,
                      viewLang === 'en' && styles.langChipTextActive,
                    ]}>
                    EN
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleSelectHindi}
                  style={[
                    styles.langChip,
                    viewLang === 'hi' && styles.langChipActive,
                  ]}
                  testID="report-lang-hi">
                  <Text
                    style={[
                      styles.langChipText,
                      viewLang === 'hi' && styles.langChipTextActive,
                    ]}>
                    हिंदी
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            <PrimaryButton
              title={
                generating
                  ? isHi
                    ? 'रिपोर्ट तैयार हो रही है...'
                    : 'Preparing Report...'
                  : cooldownActive
                    ? isHi
                      ? `अगली रिपोर्ट ${formatCooldown(remainingSec)} में`
                      : `Next Report in ${formatCooldown(remainingSec)}`
                    : isHi
                      ? 'रिपोर्ट पाएं'
                      : 'Get Report'
              }
              variant={cooldownActive ? 'secondary' : 'primary'}
              disabled={generating || cooldownActive}
              onPress={handleGetReport}
              style={styles.getReportBtn}
              testID="get-report-button"
            />

            {translatingHi ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color={colors.textPrimary} />
                <Text style={styles.loadingText}>हिंदी में रिपोर्ट तैयार हो रही है...</Text>
              </View>
            ) : null}

            {cooldownActive && reportState?.generated_at ? (
              <View style={styles.cooldownRow} testID="report-cooldown-note">
                <Clock size={12} color={colors.textMuted} />
                <Text style={styles.cooldownText}>
                  {isHi
                    ? `तैयार: ${formatGeneratedAt(reportState.generated_at)} • हर 24 घंटे`
                    : `Generated ${formatGeneratedAt(reportState.generated_at)} • Every 24h`}
                </Text>
              </View>
            ) : null}

            {errorMsg ? (
              <Text style={styles.errorText}>{errorMsg}</Text>
            ) : null}

            {loadingInitial ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color={colors.textPrimary} />
                <Text style={styles.loadingText}>
                  {isHi ? 'रिपोर्ट लोड हो रही है...' : 'Loading report...'}
                </Text>
              </View>
            ) : null}

            {/* First 24h after download rule */}
            {isFirst24h && !activeReport ? (
              <View style={styles.flowBody} testID="report-first-24h-note">
                {renderDivider()}
                <Text style={styles.noReportHeading}>
                  {isHi
                    ? 'अभी तक कोई रिपोर्ट नहीं है'
                    : 'No reports till now'}
                </Text>
                <Text style={styles.sectionBody}>
                  {isHi
                    ? 'आपके पहले 24 घंटे पूरे होने के बाद पूरी गतिविधि रिपोर्ट उपलब्ध होगी। अभी आपके लिए कुछ शांत और उपयोगी सुझाव:'
                    : 'Your full 24-hour activity report unlocks once your first day completes. In the meantime, here is a supportive snapshot based on your profile:'}
                </Text>
                {patient?.triggers && patient.triggers.length > 0
                  ? renderSection(
                      isHi ? 'आपके ट्रिगर' : 'TRIGGERS',
                      patient.triggers.join(', '),
                    )
                  : null}
                {currentAqi && Number.isFinite(currentAqi.aqi)
                  ? renderSection(
                      isHi ? 'स्थानीय वायु गुणवत्ता' : 'AIR QUALITY (AQI)',
                      `${Math.round(currentAqi.aqi)} (${currentAqi.advisory?.category ?? ''})${currentAqi.location?.city ? ` • ${currentAqi.location.city}` : ''}`,
                    )
                  : null}
                {renderBullets(
                  isHi
                    ? 'सकारात्मक सुझाव (AI)'
                    : 'LIFESTYLE SUGGESTIONS (AI)',
                  isHi
                    ? [
                        'बाहर निकलने से पहले स्थानीय AQI देख लेना आरामदायक दिन में मदद करता है।',
                        'शांत माहौल में धीमी सांस लेना रोज़ की सुविधा बढ़ा सकता है।',
                      ]
                    : [
                        'Glancing at your local AQI before stepping outside can help you stay comfortable around triggers.',
                        'Taking a few calm, unhurried breaths during the day supports steady wellness.',
                      ],
                )}
                {renderSection(
                  isHi ? 'प्रेरणा' : 'ENCOURAGEMENT',
                  isHi
                    ? 'हर छोटा कदम मायने रखता है। Aerion हर दिन आपके साथ है।'
                    : 'Small, steady steps matter far more than perfection. Aerion is right here with you.',
                )}
              </View>
            ) : null}

            {/* Unified flowing single-card report content (no separate boxes!) */}
            {activeReport ? (
              <View style={styles.flowBody} testID="report-content">
                {renderDivider()}
                {isFirst24h ? (
                  <Text style={styles.noReportHeading}>
                    {isHi
                      ? 'अभी तक कोई पूरी रिपोर्ट नहीं है'
                      : 'No reports till now'}
                  </Text>
                ) : null}

                {isCaretaker && profileName ? (
                  <View style={styles.flowSection}>
                    <Text style={styles.directPatientName}>{profileName}</Text>
                    <Text style={styles.sectionBody}>
                      {activeReport.greeting_and_celebration.replace(
                        /^(?:hello|hi|hey|dear|नमस्ते)\s+[^,!.:]+[,!.:]?\s*/i,
                        '',
                      )}
                    </Text>
                  </View>
                ) : (
                  renderSection(
                    isHi ? 'सकारात्मक शुरुआत' : 'CELEBRATING YOUR CARE',
                    greetingText,
                  )
                )}

                {!isFirst24h ? (
                  <>
                    {renderSection(
                      isHi ? '24 घंटे का सारांश' : '24-HOUR SUMMARY',
                      activeReport.overall_summary,
                    )}
                    {renderSection(
                      isHi ? 'दवाएं और इनहेलर' : 'MEDICATIONS & INHALERS',
                      activeReport.medication_adherence,
                    )}
                    {renderSection(
                      isHi
                        ? 'ब्रीथवर्क (12 AM – 12 AM)'
                        : 'BREATHWORK (12 AM – 12 AM)',
                      activeReport.breathwork_activity,
                    )}
                    {renderSection(
                      isHi ? 'पूछे गए प्रश्न' : 'QUESTIONS YOU ASKED',
                      activeReport.chatbot_questions_summary,
                    )}
                    {renderSection(
                      isHi ? 'वॉइस चेक-इन उत्तर' : 'VOICE CHECK-IN NOTES',
                      activeReport.voice_checkin_summary,
                    )}
                    {showWatchSection
                      ? renderSection(
                          isHi ? 'हृदय गति और SpO₂' : 'HEART RATE & SPO₂',
                          activeReport.vitals_and_thresholds,
                        )
                      : null}
                  </>
                ) : null}

                {renderSection(
                  isHi ? 'ट्रिगर और AQI' : 'TRIGGERS & AQI',
                  `${activeReport.triggers_snapshot}\n\n${activeReport.aqi_exposure}`,
                )}
                {renderBullets(
                  isHi ? 'आपकी उपलब्धियां' : 'POSITIVE ACHIEVEMENTS',
                  activeReport.positive_achievements,
                )}
                {renderBullets(
                  isHi ? 'आगे बढ़ने के अवसर' : 'GENTLE OPPORTUNITIES',
                  activeReport.gentle_opportunities,
                )}
                {renderBullets(
                  isHi
                    ? 'जीवनशैली सुझाव (AI द्वारा)'
                    : 'LIFESTYLE SUGGESTIONS (AI-GENERATED)',
                  activeReport.lifestyle_suggestions,
                )}
                {renderSection(
                  isHi ? 'आपके लिए प्रेरणा' : 'ENCOURAGEMENT',
                  activeReport.motivation_message,
                )}

                {renderDivider()}
                <Text style={styles.disclaimerText}>
                  {isHi
                    ? 'यह सारांश केवल जागरूकता के लिए है। यह कोई चिकित्सकीय निदान नहीं है और दवा बदलने की सलाह नहीं देता।'
                    : 'Recorded facts are separated from AI-generated suggestions. This report does not diagnose conditions or recommend changing prescribed medication.'}
                </Text>
              </View>
            ) : !loadingInitial && !isFirst24h ? (
              <View style={styles.emptyInline}>
                <Sparkles size={18} color={colors.textSecondary} />
                <Text style={styles.emptyText}>
                  Tap Get Report above to create a warm, dual-language (English
                  & Hindi) 24-hour wellness summary.
                </Text>
              </View>
            ) : null}
          </AmbientSurface>

          <PrimaryButton
            title="Back to Dashboard"
            variant="dark"
            onPress={() => navigation.goBack()}
          />
        </ScrollView>

        <StackHeader title="Health Report" onBack={() => navigation.goBack()} />
      </ScreenTransitionEntry>
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.canvas,
    },
    scrollContent: {
      paddingHorizontal: SPACING.xl,
      paddingBottom: SPACING.xxxl,
      gap: SPACING.lg,
    },
    unifiedCard: {
      padding: SPACING.xl,
      borderWidth: isDark ? 1 : 0,
      borderColor: isDark ? colors.cardBorderSubtle : 'transparent',
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: SPACING.md,
      marginBottom: SPACING.lg,
    },
    titleCol: {
      flex: 1,
    },
    eyebrow: {
      ...TYPOGRAPHY.caption,
      fontFamily: FONT_FAMILIES.title,
      fontSize: 11,
      letterSpacing: 1.1,
      color: colors.textSecondary,
      marginBottom: 4,
    },
    mainTitle: {
      ...TYPOGRAPHY.screenHeader,
      color: colors.textPrimary,
      fontSize: 26,
      lineHeight: 31,
    },
    langToggleRow: {
      flexDirection: 'row',
      gap: 6,
      marginTop: 2,
    },
    langChip: {
      paddingHorizontal: SPACING.md,
      paddingVertical: 6,
      borderRadius: RADII.full,
      backgroundColor: isDark
        ? colors.surface2
        : 'rgba(255, 255, 255, 0.72)',
      borderWidth: isDark ? 1 : 0,
      borderColor: colors.cardBorderSubtle,
    },
    langChipActive: {
      backgroundColor: isDark ? colors.primaryAccent : '#000000',
    },
    langChipText: {
      ...TYPOGRAPHY.caption,
      fontFamily: FONT_FAMILIES.title,
      fontSize: 12,
      color: colors.textPrimary,
    },
    langChipTextActive: {
      color: isDark ? colors.ctaText : '#FFFFFF',
    },
    getReportBtn: {
      width: '100%',
    },
    cooldownRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      marginTop: SPACING.sm,
    },
    cooldownText: {
      ...TYPOGRAPHY.caption,
      fontSize: 12,
      color: colors.textMuted,
    },
    errorText: {
      ...TYPOGRAPHY.caption,
      color: colors.errorRed,
      textAlign: 'center',
      marginTop: SPACING.sm,
    },
    loadingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.sm,
      paddingTop: SPACING.lg,
    },
    loadingText: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    hairlineDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.hairlineStrong,
      marginVertical: SPACING.lg,
    },
    flowBody: {
      gap: SPACING.md + 2,
    },
    noReportHeading: {
      ...TYPOGRAPHY.sectionTitle,
      color: colors.textPrimary,
      fontSize: 18,
    },
    flowSection: {
      gap: 5,
    },
    sectionEyebrow: {
      ...TYPOGRAPHY.caption,
      fontFamily: FONT_FAMILIES.title,
      fontSize: 11,
      letterSpacing: 0.9,
      color: colors.textSecondary,
    },
    directPatientName: {
      fontFamily: FONT_FAMILIES.heading,
      fontSize: 22,
      color: colors.textPrimary,
      marginBottom: 2,
    },
    sectionBody: {
      ...TYPOGRAPHY.body,
      color: colors.textPrimary,
      lineHeight: 22,
    },
    sectionBodyFlex: {
      ...TYPOGRAPHY.body,
      color: colors.textPrimary,
      flex: 1,
      lineHeight: 22,
    },
    bulletRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: SPACING.sm,
    },
    bulletDot: {
      width: 5,
      height: 5,
      borderRadius: 2.5,
      backgroundColor: colors.textSecondary,
      marginTop: 9,
    },
    disclaimerText: {
      ...TYPOGRAPHY.caption,
      color: colors.textMuted,
      textAlign: 'center',
      lineHeight: 18,
    },
    emptyInline: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      paddingTop: SPACING.lg,
    },
    emptyText: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      flex: 1,
      lineHeight: 19,
    },
  });

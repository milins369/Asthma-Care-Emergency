import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {
  AlarmClock,
  ArrowLeft,
  BellRing,
  CheckCircle2,
  Plus,
  Repeat,
  Trash2,
  X,
} from 'lucide-react-native';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AppState,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  HeroFloatDepth,
  ValidationShakeView,
} from '../components/MotionPrimitives';
import Animated from 'react-native-reanimated';
import {AerionAlertModal} from '../components/AerionAlertModal';
import {
  WheelTimePicker,
  dateToWheelTime,
  wheelTimeToDate,
  type WheelTimeValue,
} from '../components/WheelTimePicker';
import {
  AmbientSurface,
  DrawerScaleContainer,
} from '../components/AmbientSurface';
import {AnimatedPressable} from '../components/AnimatedPressable';
import {
  CaretakerBottomBar,
  type CaretakerTabKey,
} from '../components/CaretakerBottomBar';
import {
  CustomBottomBar,
  type BottomTabKey,
} from '../components/CustomBottomBar';
import {FormInput} from '../components/FormInput';
import {PrimaryButton} from '../components/PrimaryButton';
import {ScreenTransitionEntry} from '../components/ReusableSplashScreen';
import {
  DashboardTopBar,
  useHeaderMetrics,
} from '../components/ScreenHeaderBar';
import {SideDrawer, type DrawerDestination} from '../components/SideDrawer';
import {AnimatedPopupModal} from '../components/TransitionModal';
import {useApp} from '../context/AppContext';
import {MEDICATION_DOSAGE_TYPES} from '../data/constants';
import {useKeyboardHeight} from '../hooks/useKeyboardInset';
import type {RootStackParamList} from '../navigation/types';
import {saveDailyActivityStatusApi} from '../services/aiService';
import {getLocalYmd} from '../services/reportHistoryService';
import {
  logManualDoseTaken,
  summarizeTodayAdherence,
  syncPendingAdherenceToBackend,
  type AdherenceLogEntry,
} from '../services/adherenceService';
import {
  checkAlarmPermissions,
  openExactAlarmSettings,
  requestAlarmPermissions,
  type AlarmPermissionStatus,
} from '../services/alarmService';
import {
  FONT_FAMILIES,
  RADII,
  SHADOWS,
  SPACING,
  TYPOGRAPHY,
  bannerEnter,
  bannerExit,
  fluidLayout,
  smoothFadeIn,
  staggeredEntry,
} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import type {
  MedicationItem,
  MedicationRepeatMode,
} from '../types/models';
import {
  WEEKDAY_INITIALS,
  formatDateToTime24,
  formatRepeatScheduleLabel,
  formatTime24To12,
  generateId,
  parseTime24ToDate,
  resolveFirstName,
} from '../utils/validation';

type Props = NativeStackScreenProps<RootStackParamList, 'Medications'>;

export function MedicationsScreen({navigation}: Props) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const {patient, session, updateMedications, signOut} = useApp();
  const {contentTopPadding} = useHeaderMetrics();
  const {height: windowHeight} = useWindowDimensions();
  const scrollViewRef = useRef<ScrollView>(null);
  const isCaretaker = session?.role === 'caretaker';
  const homeRoute = isCaretaker ? 'CaretakerHome' : 'Home';
  const medications = patient?.medications ?? [];
  const patientFirstName = resolveFirstName(patient) || 'Patient';
  const patientUid = patient?.patientUid ?? session?.patientUid ?? '';
  const [adherenceLogs, setAdherenceLogs] = useState<AdherenceLogEntry[]>([]);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [medName, setMedName] = useState('');
  const [dosageType, setDosageType] = useState<string>(
    MEDICATION_DOSAGE_TYPES[0],
  );
  const [repeatMode, setRepeatMode] = useState<MedicationRepeatMode>('daily');
  const [repeatDays, setRepeatDays] = useState<number[]>(() => [
    new Date().getDay(),
  ]);
  const [timeDate, setTimeDate] = useState<Date>(() =>
    parseTime24ToDate('08:00'),
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const keyboardHeight = useKeyboardHeight(modalVisible);
  const needsCompactScrollFallback = true;
  const [permStatus, setPermStatus] = useState<AlarmPermissionStatus | null>(
    null,
  );
  const [alertState, setAlertState] = useState<{
    title: string;
    message: string;
    destructive?: boolean;
    confirmLabel?: string;
    onConfirm?: () => void;
  } | null>(null);

  useEffect(() => {
    if (isCaretaker) {
      return;
    }
    requestAlarmPermissions()
      .then(setPermStatus)
      .catch(() => {});

    syncPendingAdherenceToBackend(patientUid)
      .then(setAdherenceLogs)
      .catch(() => {});

    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        checkAlarmPermissions()
          .then(setPermStatus)
          .catch(() => {});
        syncPendingAdherenceToBackend(patientUid)
          .then(setAdherenceLogs)
          .catch(() => {});
      }
    });
    return () => {
      sub.remove();
    };
  }, [isCaretaker, patientUid]);

  const adherenceSummary = useMemo(
    () => summarizeTodayAdherence(adherenceLogs),
    [adherenceLogs],
  );

  const handleMarkTakenNow = async (item: MedicationItem) => {
    try {
      const updated = await logManualDoseTaken({
        patientId: patientUid,
        medicationId: item.id,
        medicationName: item.name,
        dosageType: item.dosageType,
        scheduledTime: item.time,
      });
      setAdherenceLogs(updated);
      if (patientUid) {
        saveDailyActivityStatusApi({
          patientId: patientUid,
          activityType: 'MEDICATION_DAILY_STATUS',
          date: getLocalYmd(),
          completed: true,
        }).catch(() => {});
      }
    } catch {
      // Non-fatal
    }
  };

  const latestTimeRef = useRef<Date>(timeDate);

  const openAddModal = () => {
    const initial = parseTime24ToDate('08:00');
    latestTimeRef.current = initial;
    setEditingId(null);
    setMedName('');
    setDosageType(MEDICATION_DOSAGE_TYPES[0]);
    setRepeatMode('daily');
    setRepeatDays([new Date().getDay()]);
    setTimeDate(initial);
    setFormError(null);
    setScheduleError(null);
    setModalVisible(true);
  };

  const openEditModal = (item: MedicationItem) => {
    const parsed = parseTime24ToDate(item.time);
    latestTimeRef.current = parsed;
    setEditingId(item.id);
    setMedName(item.name);
    setDosageType(item.dosageType);
    setRepeatMode(item.repeatMode ?? 'daily');
    setRepeatDays(
      item.repeatDays && item.repeatDays.length > 0
        ? [...item.repeatDays]
        : [new Date().getDay()],
    );
    setTimeDate(parsed);
    setFormError(null);
    setScheduleError(null);
    setModalVisible(true);
  };

  const toggleRepeatDay = (dayIdx: number) => {
    setScheduleError(null);
    setRepeatDays(prev =>
      prev.includes(dayIdx)
        ? prev.filter(d => d !== dayIdx)
        : [...prev, dayIdx].sort((a, b) => a - b),
    );
  };

  const wheelTime = useMemo(() => dateToWheelTime(timeDate), [timeDate]);

  const handleWheelTimeChange = useCallback((nextWheel: WheelTimeValue) => {
    const nextDate = wheelTimeToDate(nextWheel, latestTimeRef.current);
    latestTimeRef.current = nextDate;
    setTimeDate(nextDate);
  }, []);

  const handleSaveMedication = async () => {
    if (saving) {
      return;
    }
    setFormError(null);
    setScheduleError(null);
    if (!medName.trim()) {
      setFormError('Please enter the inhaler or medication name.');
      return;
    }
    if (repeatMode === 'weekly' && repeatDays.length === 0) {
      setScheduleError('Select at least one day of the week.');
      return;
    }

    setSaving(true);
    try {
      const time24 = formatDateToTime24(latestTimeRef.current);
      const cleanDays =
        repeatMode === 'weekly'
          ? Array.from(new Set(repeatDays)).sort((a, b) => a - b)
          : undefined;
      let nextList: MedicationItem[];
      if (editingId) {
        nextList = medications.map(m =>
          m.id === editingId
            ? {
                ...m,
                name: medName.trim(),
                dosageType,
                time: time24,
                reminderType: 'alarm',
                repeatMode,
                ...(cleanDays ? {repeatDays: cleanDays} : {repeatDays: undefined}),
              }
            : m,
        );
      } else {
        const created: MedicationItem = {
          id: generateId('med'),
          name: medName.trim(),
          dosageType,
          time: time24,
          isEnabled: true,
          reminderType: 'alarm',
          repeatMode,
          ...(cleanDays ? {repeatDays: cleanDays} : {}),
        };
        nextList = [...medications, created];
      }

      await updateMedications(nextList);
      setModalVisible(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save reminder.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAlarm = async (id: string, nextValue: boolean) => {
    const nextList = medications.map(m =>
      m.id === id ? {...m, isEnabled: nextValue} : m,
    );
    try {
      await updateMedications(nextList);
    } catch (err) {
      setAlertState({
        title: 'Update Failed',
        message:
          err instanceof Error ? err.message : 'Could not update alarm state.',
        confirmLabel: 'OK',
      });
    }
  };

  const handleDeleteMedication = (item: MedicationItem) => {
    setAlertState({
      title: 'Remove Reminder',
      message: `Remove "${item.name}" (${formatTime24To12(item.time)})?`,
      destructive: true,
      confirmLabel: 'Delete',
      onConfirm: () => {
        const nextList = medications.filter(m => m.id !== item.id);
        updateMedications(nextList).catch(() => {});
      },
    });
  };

  const handleBottomTab = (tab: BottomTabKey) => {
    if (tab === 'Medications') {
      navigation.navigate('Home');
    } else if (tab === 'Tab2') {
      navigation.navigate('Wearable');
    } else if (tab === 'Tab3') {
      navigation.navigate('Breathwork');
    } else {
      navigation.navigate('FaqChat');
    }
  };

  const handleCaretakerTab = (tab: CaretakerTabKey) => {
    if (tab === 'Dashboard') {
      navigation.navigate('CaretakerHome');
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

  const needsPermissionBanner =
    !isCaretaker && permStatus && !permStatus.exactAlarmEnabled;

  return (
    <View style={styles.root}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle={isDark ? 'light-content' : 'dark-content'}
      />
      <DrawerScaleContainer isDrawerOpen={drawerOpen}>
        <ScreenTransitionEntry duration={280} translateYStart={6}>
          <View style={styles.safeArea}>
            <ScrollView
              ref={scrollViewRef}
              style={styles.scroll}
              contentContainerStyle={[
                styles.scrollContent,
                {paddingTop: contentTopPadding},
              ]}
              showsVerticalScrollIndicator={false}>
              <AnimatedPressable
                captureOrigin={false}
                onPress={() =>
                  navigation.navigate(homeRoute, {scrollToTopAt: Date.now()})
                }
                style={styles.backToDashPill}>
                <ArrowLeft size={16} color={colors.black} strokeWidth={2.3} />
                <Text style={styles.backToDashText}>Dashboard</Text>
              </AnimatedPressable>

              <Animated.View
                entering={staggeredEntry(0)}
                style={styles.titleBlock}>
                <Text style={styles.pageTitle}>Medication Alarms</Text>
                {isCaretaker ? (
                  <Text style={styles.pageSubtitle}>
                    Alarms you set here sync automatically to {patientFirstName}'s
                    device.
                  </Text>
                ) : null}
              </Animated.View>

              {needsPermissionBanner ? (
                <Animated.View entering={bannerEnter} exiting={bannerExit}>
                  <AmbientSurface
                    backgroundColor={colors.warmAlert}
                    borderRadius={RADII.lg}
                    style={styles.permissionBanner}>
                    <BellRing size={18} color={colors.black} />
                    <View style={styles.permissionTextWrap}>
                      <Text style={styles.permissionTitle}>
                        Alarm Permission Needed
                      </Text>
                      <Text style={styles.permissionBody}>
                        Allow exact alarms so medication & inhaler alarms ring strictly on time.
                      </Text>
                    </View>
                    <AnimatedPressable
                      onPress={() => {
                        openExactAlarmSettings('alarm').catch(() => {});
                      }}
                      scaleTo={0.94}
                      style={styles.permissionAction}>
                      <Text style={styles.permissionActionText}>Settings</Text>
                    </AnimatedPressable>
                  </AmbientSurface>
                </Animated.View>
              ) : null}

              <Animated.View entering={staggeredEntry(1)}>
                <AnimatedPressable
                  onPress={openAddModal}
                  style={styles.heroAddBtn}
                  testID="add-medication-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Add Medication Alarm">
                  <View style={styles.heroAddIconOrb}>
                    <Plus size={18} color={colors.black} strokeWidth={2.5} />
                  </View>
                  <View style={styles.heroAddTextWrap}>
                    <Text style={styles.heroAddTitle}>
                      Add Medication Alarm
                    </Text>
                    <Text style={styles.heroAddSub}>
                      Single, Daily, or Weekly • Rings Even When Muted
                    </Text>
                  </View>
                </AnimatedPressable>
              </Animated.View>

              {!isCaretaker ? (
                <AmbientSurface
                  backgroundColor={colors.tonalNeutral}
                  borderRadius={RADII.lg}
                  style={styles.adherenceBar}>
                  <View style={styles.adherenceStat}>
                    <Text style={styles.adherenceNum}>
                      {adherenceSummary.takenOnTime}
                    </Text>
                    <Text style={styles.adherenceLbl}>On time</Text>
                  </View>
                  <View style={styles.adherenceStat}>
                    <Text style={styles.adherenceNum}>
                      {adherenceSummary.takenLate}
                    </Text>
                    <Text style={styles.adherenceLbl}>Late</Text>
                  </View>
                  <View style={styles.adherenceStat}>
                    <Text style={styles.adherenceNum}>
                      {adherenceSummary.snoozed}
                    </Text>
                    <Text style={styles.adherenceLbl}>Snoozed</Text>
                  </View>
                  <View style={styles.adherenceStat}>
                    <Text style={styles.adherenceNum}>
                      {adherenceSummary.missed}
                    </Text>
                    <Text style={styles.adherenceLbl}>Missed</Text>
                  </View>
                </AmbientSurface>
              ) : null}

              {medications.length === 0 ? (
                <Animated.View entering={staggeredEntry(2)}>
                  <AmbientSurface
                    backgroundColor={colors.tonalNeutral}
                    borderRadius={RADII.squircle}
                    style={styles.emptySurface}>
                    <HeroFloatDepth amplitude={4} durationMs={3200}>
                      <AlarmClock
                        size={34}
                        color={colors.textMuted}
                        strokeWidth={1.6}
                      />
                    </HeroFloatDepth>
                    <Text style={styles.emptyTitle}>No medication alarms yet</Text>
                    <Text style={styles.emptyBody}>
                      Schedule your controller or rescue inhaler alarms above.
                    </Text>
                  </AmbientSurface>
                </Animated.View>
              ) : (
                <View style={styles.listContainer}>
                  {medications.map((med, idx) => (
                    <Animated.View
                      key={med.id}
                      entering={staggeredEntry(idx + 2)}
                      layout={fluidLayout}
                      testID={`medication-card-${med.id}`}>
                      <AmbientSurface
                        backgroundColor={
                          med.isEnabled
                            ? colors.tonalBlue
                            : colors.tonalNeutral
                        }
                        borderRadius={RADII.squircle}
                        style={[
                          styles.medRowSurface,
                          !med.isEnabled && styles.medDisabled,
                        ]}>
                        <AnimatedPressable
                          onPress={() => openEditModal(med)}
                          style={styles.medMain}>
                          <View style={styles.medTimeRow}>
                            <AlarmClock
                              size={17}
                              color={colors.black}
                              strokeWidth={2.1}
                            />
                            <Text style={styles.medTimeText}>
                              {formatTime24To12(med.time)}
                            </Text>
                            <View style={styles.dosageBadge}>
                              <Text style={styles.dosageBadgeText}>Alarm</Text>
                            </View>
                          </View>
                          <Text style={styles.medName}>{med.name}</Text>
                          <View style={styles.medMetaRow}>
                            <Text style={styles.medMetaText}>
                              {med.dosageType}
                            </Text>
                            <Text style={styles.medMetaDot}>•</Text>
                            <Text style={styles.medMetaSchedule}>
                              {formatRepeatScheduleLabel(
                                med.repeatMode,
                                med.repeatDays,
                              )}
                            </Text>
                          </View>
                          {!isCaretaker &&
                          adherenceSummary.takenMedIdsToday.has(med.id) ? (
                            <View
                              style={[
                                styles.markTakenPill,
                                styles.markTakenPillDone,
                              ]}
                              testID={`medication-taken-${med.id}`}>
                              <CheckCircle2
                                size={13}
                                color={colors.medicationsAccent}
                              />
                              <Text style={styles.markTakenText}>
                                Taken today
                              </Text>
                            </View>
                          ) : null}
                        </AnimatedPressable>

                      <View style={styles.medControls}>
                        <Switch
                          value={med.isEnabled}
                          onValueChange={val => handleToggleAlarm(med.id, val)}
                          trackColor={{
                            false: colors.neutral,
                            true: colors.black,
                          }}
                          thumbColor={colors.white}
                          testID={`medication-toggle-${med.id}`}
                        />
                        <AnimatedPressable
                          onPress={() => handleDeleteMedication(med)}
                          style={styles.deleteBtn}
                          hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
                          testID={`medication-delete-${med.id}`}>
                          <Trash2 size={15} color={isDark ? '#1A1D21' : colors.black} />
                        </AnimatedPressable>
                      </View>
                    </AmbientSurface>
                  </Animated.View>
                ))}
              </View>
            )}
          </ScrollView>

          {isCaretaker ? (
            <CaretakerBottomBar
              activeTab="Medications"
              onSelectTab={handleCaretakerTab}
            />
          ) : (
            <CustomBottomBar
              activeTab="Medications"
              onSelectTab={handleBottomTab}
              caretakers={patient?.caretakers ?? []}
              patientName={patientFirstName}
            />
          )}

          <DashboardTopBar
            onMenuPress={() => setDrawerOpen(true)}
            onBrandPress={() =>
              navigation.navigate(homeRoute, {scrollToTopAt: Date.now()})
            }
          />
          </View>
        </ScreenTransitionEntry>
      </DrawerScaleContainer>

      {/* Glass-Backed Single-Screen Add / Edit Alarm Modal (scrolls automatically when compact or keyboard active) */}
      <AnimatedPopupModal
        visible={modalVisible}
        containerStyle={styles.modalContainerCompact}
        onRequestClose={() => setModalVisible(false)}
        onBackdropPress={() => setModalVisible(false)}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>
              {editingId ? 'Edit Alarm' : 'New Medication Alarm'}
            </Text>
            <AnimatedPressable
              onPress={() => setModalVisible(false)}
              style={styles.modalCloseBtn}
              hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
              accessibilityRole="button"
              accessibilityLabel="Close medication modal">
              <X size={18} color={colors.black} />
            </AnimatedPressable>
          </View>

          {(() => {
            const modalBodyContent = (
              <>
                <FormInput
                  compact
                  boldLabel
                  label="Inhaler / Medication Name"
                  placeholder="e.g. Budesonide Controller"
                  value={medName}
                  onChangeText={v => {
                    setMedName(v);
                    setFormError(null);
                  }}
                  error={formError ?? undefined}
                  testID="med-name-input"
                />

                <Text style={styles.fieldLabel}>Medication Type</Text>
                <View style={styles.dosageGrid}>
                  {MEDICATION_DOSAGE_TYPES.map(type => {
                    const selected = dosageType === type;
                    return (
                      <AnimatedPressable
                        key={type}
                        onPress={() => setDosageType(type)}
                        style={[
                          styles.dosageChip,
                          selected && styles.dosageChipSelected,
                        ]}>
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.88}
                          style={[
                            styles.dosageChipText,
                            selected && styles.dosageChipTextSelected,
                          ]}>
                          {type}
                        </Text>
                      </AnimatedPressable>
                    );
                  })}
                </View>

                <Text style={styles.fieldLabel}>Repeat Schedule</Text>
                <View style={styles.repeatSegmentedRow}>
                  {(
                    [
                      {key: 'once', label: 'Single'},
                      {key: 'daily', label: 'Daily'},
                      {key: 'weekly', label: 'Weekly'},
                    ] as const
                  ).map(option => {
                    const selected = repeatMode === option.key;
                    return (
                      <AnimatedPressable
                        key={option.key}
                        onPress={() => {
                          setRepeatMode(option.key);
                          setScheduleError(null);
                          if (
                            option.key === 'weekly' &&
                            repeatDays.length === 0
                          ) {
                            setRepeatDays([new Date().getDay()]);
                          }
                        }}
                        style={[
                          styles.repeatChip,
                          selected && styles.repeatChipSelected,
                        ]}
                        testID={`repeat-mode-${option.key}`}>
                        <Repeat
                          size={13}
                          color={selected ? colors.black : colors.textSecondary}
                          strokeWidth={selected ? 2.2 : 1.75}
                        />
                        <Text
                          style={[
                            styles.repeatChipText,
                            selected && styles.repeatChipTextSelected,
                          ]}>
                          {option.label}
                        </Text>
                      </AnimatedPressable>
                    );
                  })}
                </View>

                {repeatMode === 'weekly' ? (
                  <Animated.View
                    entering={smoothFadeIn}
                    layout={fluidLayout}
                    style={styles.weekdayPickerWrap}>
                    <View style={styles.weekdayRow}>
                      {WEEKDAY_INITIALS.map((initial, dayIdx) => {
                        const active = repeatDays.includes(dayIdx);
                        return (
                          <AnimatedPressable
                            key={`day-${dayIdx}`}
                            onPress={() => toggleRepeatDay(dayIdx)}
                            style={[
                              styles.weekdayCircle,
                              active && styles.weekdayCircleActive,
                            ]}
                            testID={`weekday-pill-${dayIdx}`}>
                            <Text
                              style={[
                                styles.weekdayText,
                                active && styles.weekdayTextActive,
                              ]}>
                              {initial}
                            </Text>
                          </AnimatedPressable>
                        );
                      })}
                    </View>
                    <ValidationShakeView triggerKey={scheduleError}>
                      {scheduleError ? (
                        <Text style={styles.scheduleErrorText}>
                          {scheduleError}
                        </Text>
                      ) : null}
                    </ValidationShakeView>
                  </Animated.View>
                ) : null}

                <Text style={styles.fieldLabel}>Alarm Time</Text>
                <WheelTimePicker
                  key={editingId ?? 'new'}
                  value={wheelTime}
                  onTimeChange={handleWheelTimeChange}
                  rowHeight={38}
                  style={styles.wheelTimeWrap}
                  testID="med-time-wheel-picker"
                />

                <PrimaryButton
                  compact
                  title={editingId ? 'Update Alarm' : 'Save & Set Alarm'}
                  variant="primary"
                  loading={saving}
                  onPress={handleSaveMedication}
                  style={styles.saveModalBtn}
                  testID="save-medication-btn"
                />
              </>
            );

            if (needsCompactScrollFallback) {
              return (
                <ScrollView
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  nestedScrollEnabled
                  contentContainerStyle={styles.modalScrollContent}>
                  {modalBodyContent}
                </ScrollView>
              );
            }

            return (
              <View style={styles.modalScrollContent}>{modalBodyContent}</View>
            );
          })()}
        </View>
      </AnimatedPopupModal>

      <AerionAlertModal
        visible={Boolean(alertState)}
        title={alertState?.title ?? ''}
        message={alertState?.message ?? ''}
        destructive={alertState?.destructive}
        confirmLabel={alertState?.confirmLabel ?? 'OK'}
        cancelLabel={alertState?.onConfirm ? 'Cancel' : undefined}
        onCancel={
          alertState?.onConfirm ? () => setAlertState(null) : undefined
        }
        onConfirm={() => {
          const cb = alertState?.onConfirm;
          setAlertState(null);
          cb?.();
        }}
      />

      <SideDrawer
        visible={drawerOpen}
        role={isCaretaker ? 'caretaker' : 'patient'}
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
    paddingTop: SPACING.sm,
    paddingBottom: 126,
  },
  backToDashPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: colors.tonalNeutral,
    marginBottom: SPACING.lg,
  },
  backToDashText: {
    ...TYPOGRAPHY.label,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 15,
    color: colors.black,
  },
  titleBlock: {
    marginBottom: SPACING.xl,
    gap: 6,
  },
  pageTitle: {
    ...TYPOGRAPHY.heroTitle,
    color: colors.textPrimary,
    fontSize: 30,
    lineHeight: 36,
  },
  pageSubtitle: {
    ...TYPOGRAPHY.body,
    fontSize: 15.5,
    color: colors.textSecondary,
  },
  permissionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.lg,
    marginBottom: SPACING.lg,
  },
  permissionTextWrap: {
    flex: 1,
  },
  permissionTitle: {
    ...TYPOGRAPHY.label,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 15.5,
    color: colors.black,
  },
  permissionBody: {
    ...TYPOGRAPHY.caption,
    fontSize: 13.5,
    lineHeight: 19,
    color: colors.black,
    marginTop: 2,
  },
  permissionAction: {
    backgroundColor: colors.white,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md + 2,
    paddingVertical: 8,
  },
  permissionActionText: {
    ...TYPOGRAPHY.caption,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 14,
    color: colors.black,
  },
  heroAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    backgroundColor: colors.primaryAccent,
    borderRadius: RADII.squircle,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md + 4,
    marginBottom: SPACING.xl,
    borderWidth: 1,
    borderColor: isDark ? colors.cardBorderSubtle : 'rgba(255, 255, 255, 0.85)',
    ...(isDark ? {} : SHADOWS.subtle),
  },
  heroAddIconOrb: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroAddTextWrap: {
    flex: 1,
  },
  heroAddTitle: {
    ...TYPOGRAPHY.primaryButton,
    fontSize: 17.5,
    lineHeight: 22,
    color: isDark ? '#1A1D21' : colors.black,
  },
  heroAddSub: {
    ...TYPOGRAPHY.caption,
    fontSize: 14,
    lineHeight: 19,
    color: isDark ? '#1A1D21' : colors.black,
    opacity: 0.78,
    marginTop: 3,
  },
  emptySurface: {
    padding: SPACING.xxl,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  emptyTitle: {
    ...TYPOGRAPHY.sectionTitle,
    color: colors.textPrimary,
    fontSize: 20,
  },
  emptyBody: {
    ...TYPOGRAPHY.body,
    fontSize: 15.5,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  listContainer: {
    gap: SPACING.md,
  },
  adherenceBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  adherenceStat: {
    alignItems: 'center',
  },
  adherenceNum: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 20,
    color: colors.black,
  },
  adherenceLbl: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  markTakenPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    marginTop: 10,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: RADII.full,
    backgroundColor: colors.white,
  },
  markTakenPillDone: {
    backgroundColor: isDark ? colors.medicationsSurface : '#DFF4E8',
    borderWidth: isDark ? 1 : 0,
    borderColor: isDark ? 'rgba(124, 201, 153, 0.28)' : 'transparent',
  },
  markTakenText: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 11.5,
    color: colors.black,
  },
  medRowSurface: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.lg,
    paddingHorizontal: SPACING.lg,
  },
  medDisabled: {
    opacity: 0.62,
  },
  medMain: {
    flex: 1,
    paddingRight: SPACING.md,
  },
  medTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginBottom: 6,
  },
  medTimeText: {
    ...TYPOGRAPHY.sectionTitle,
    color: colors.textPrimary,
    fontSize: 24,
    lineHeight: 28,
  },
  dosageBadge: {
    backgroundColor: colors.white,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: 4,
  },
  dosageBadgeText: {
    ...TYPOGRAPHY.caption,
    fontFamily: FONT_FAMILIES.title,
    color: colors.black,
    fontSize: 13,
  },
  medName: {
    ...TYPOGRAPHY.cardTitle,
    fontSize: 18.5,
    lineHeight: 24,
    color: colors.black,
  },
  medMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  medMetaText: {
    ...TYPOGRAPHY.caption,
    fontSize: 14.5,
    lineHeight: 19,
    color: colors.textSecondary,
  },
  medMetaSchedule: {
    ...TYPOGRAPHY.caption,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 14.5,
    lineHeight: 19,
    color: colors.black,
  },
  medMetaDot: {
    ...TYPOGRAPHY.caption,
    fontSize: 14,
    color: colors.textMuted,
  },
  medControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  deleteBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.warmAlert,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalContainerCompact: {
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  modalCard: {
    backgroundColor: isDark ? colors.surface3 : 'rgba(255, 255, 255, 0.98)',
    borderWidth: 1,
    borderColor: isDark ? colors.modalBorderSubtle : 'rgba(168, 207, 240, 0.45)',
    borderRadius: RADII.xl,
    paddingHorizontal: SPACING.lg + 2,
    paddingTop: SPACING.md + 2,
    paddingBottom: SPACING.lg + 2,
    overflow: 'hidden',
    maxHeight: '95%',
    ...(isDark ? {} : SHADOWS.elevated),
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
  },
  modalTitle: {
    ...TYPOGRAPHY.sectionTitle,
    color: colors.textPrimary,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 21,
    lineHeight: 26,
  },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.tonalNeutral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldLabel: {
    ...TYPOGRAPHY.label,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 14.5,
    lineHeight: 19,
    color: colors.black,
    marginBottom: 5,
    marginLeft: 4,
  },
  dosageGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -3,
    marginBottom: SPACING.sm,
  },
  dosageChip: {
    width: '48.2%',
    minHeight: 36,
    margin: '0.9%',
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.tonalNeutral,
  },
  dosageChipSelected: {
    backgroundColor: colors.primaryAccent,
  },
  dosageChipText: {
    ...TYPOGRAPHY.caption,
    fontSize: 13.5,
    lineHeight: 17,
    includeFontPadding: false,
    textAlign: 'center',
    textAlignVertical: 'center',
    color: colors.textSecondary,
  },
  dosageChipTextSelected: {
    fontFamily: FONT_FAMILIES.title,
    color: isDark ? '#1A1D21' : colors.black,
  },
  modalScrollContent: {
    paddingBottom: SPACING.sm + 4,
  },
  repeatSegmentedRow: {
    flexDirection: 'row',
    gap: SPACING.xs + 2,
    marginBottom: SPACING.sm,
  },
  repeatChip: {
    flex: 1,
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: RADII.full,
    backgroundColor: colors.tonalNeutral,
    paddingHorizontal: SPACING.sm,
  },
  repeatChipSelected: {
    backgroundColor: colors.primaryAccent,
  },
  repeatChipText: {
    ...TYPOGRAPHY.caption,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 14,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  repeatChipTextSelected: {
    fontFamily: FONT_FAMILIES.title,
    color: isDark ? '#1A1D21' : colors.black,
  },
  weekdayPickerWrap: {
    marginTop: 2,
    marginBottom: SPACING.sm,
  },
  weekdayRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 4,
  },
  weekdayCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.tonalNeutral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekdayCircleActive: {
    backgroundColor: colors.primaryAccent,
  },
  weekdayText: {
    ...TYPOGRAPHY.caption,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 14,
    color: colors.textSecondary,
  },
  weekdayTextActive: {
    color: isDark ? '#1A1D21' : colors.black,
  },
  scheduleErrorText: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    color: colors.errorRed,
    marginTop: 4,
    marginLeft: 4,
  },
  wheelTimeWrap: {
    marginTop: 2,
    marginBottom: SPACING.sm + 2,
  },
  saveModalBtn: {
    marginTop: SPACING.sm,
    marginBottom: 4,
    ...(isDark ? {} : SHADOWS.subtle),
  },
});

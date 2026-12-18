import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {
  AlarmClock,
  ArrowLeft,
  Bell,
  BellRing,
  Clock,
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
  TouchableOpacity,
  View,
} from 'react-native';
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
import {
  DashboardTopBar,
  useHeaderMetrics,
} from '../components/ScreenHeaderBar';
import {SideDrawer, type DrawerDestination} from '../components/SideDrawer';
import {AnimatedPopupModal} from '../components/TransitionModal';
import {
  ScreenTransitionStage,
  useScreenTransition,
} from '../components/TransitionStage';
import {useApp} from '../context/AppContext';
import {MEDICATION_DOSAGE_TYPES} from '../data/constants';
import type {RootStackParamList} from '../navigation/types';
import {
  checkAlarmPermissions,
  openExactAlarmSettings,
  requestAlarmPermissions,
  type AlarmPermissionStatus,
} from '../services/alarmService';
import {
  COLORS,
  FONT_FAMILIES,
  RADII,
  SHADOWS,
  SPACING,
  TYPOGRAPHY,
  fluidLayout,
  smoothFadeIn,
  staggeredEntry,
} from '../theme/theme';
import type {
  MedicationItem,
  MedicationReminderType,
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
  const {patient, session, updateMedications, signOut} = useApp();
  const {contentTopPadding} = useHeaderMetrics();
  const scrollViewRef = useRef<ScrollView>(null);
  const {stageStyle, isTransitioning, triggerExitThen} = useScreenTransition({
    scrollRef: scrollViewRef,
  });
  const isCaretaker = session?.role === 'caretaker';
  const homeRoute = isCaretaker ? 'CaretakerHome' : 'Home';
  const medications = patient?.medications ?? [];
  const patientFirstName = resolveFirstName(patient) || 'Patient';

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [medName, setMedName] = useState('');
  const [dosageType, setDosageType] = useState<string>(
    MEDICATION_DOSAGE_TYPES[0],
  );
  const [reminderType, setReminderType] =
    useState<MedicationReminderType>('alarm');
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

    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        checkAlarmPermissions()
          .then(setPermStatus)
          .catch(() => {});
      }
    });
    return () => {
      sub.remove();
    };
  }, [isCaretaker]);

  const latestTimeRef = useRef<Date>(timeDate);

  const openAddModal = () => {
    const initial = parseTime24ToDate('08:00');
    latestTimeRef.current = initial;
    setEditingId(null);
    setMedName('');
    setDosageType(MEDICATION_DOSAGE_TYPES[0]);
    setReminderType('alarm');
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
    setReminderType(item.reminderType ?? 'alarm');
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
                reminderType,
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
          reminderType,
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
      triggerExitThen(() => navigation.navigate('Home'));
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

  const handleCaretakerTab = (tab: CaretakerTabKey) => {
    if (tab === 'Dashboard') {
      triggerExitThen(() => navigation.navigate('CaretakerHome'));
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

  const needsPermissionBanner =
    !isCaretaker &&
    permStatus &&
    (!permStatus.notificationsGranted || !permStatus.exactAlarmEnabled);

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
            <ScrollView
              ref={scrollViewRef}
              style={styles.scroll}
              contentContainerStyle={[
                styles.scrollContent,
                {paddingTop: contentTopPadding},
              ]}
              showsVerticalScrollIndicator={false}>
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

            <Animated.View
              entering={staggeredEntry(0)}
              style={styles.titleBlock}>
              <Text style={styles.pageTitle}>Inhaler & Medication Alerts</Text>
              {isCaretaker ? (
                <Text style={styles.pageSubtitle}>
                  Alarms you set here sync automatically to {patientFirstName}'s
                  device.
                </Text>
              ) : null}
            </Animated.View>

            {needsPermissionBanner ? (
              <Animated.View entering={staggeredEntry(1)}>
                <AmbientSurface
                  backgroundColor={COLORS.warmAlert}
                  borderRadius={RADII.lg}
                  style={styles.permissionBanner}>
                  <BellRing size={18} color={COLORS.black} />
                  <View style={styles.permissionTextWrap}>
                    <Text style={styles.permissionTitle}>
                      {!permStatus?.notificationsGranted
                        ? 'Notification Permission Needed'
                        : 'Exact Alarm Permission Needed'}
                    </Text>
                    <Text style={styles.permissionBody}>
                      {!permStatus?.notificationsGranted
                        ? 'Enable notifications so inhaler alarms & reminders appear reliably.'
                        : 'Allow exact alarms so inhaler reminders ring strictly on time.'}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => {
                      const target = !permStatus?.notificationsGranted
                        ? 'notification'
                        : 'alarm';
                      openExactAlarmSettings(target).catch(() => {});
                    }}
                    style={styles.permissionAction}>
                    <Text style={styles.permissionActionText}>Settings</Text>
                  </TouchableOpacity>
                </AmbientSurface>
              </Animated.View>
            ) : null}

            <Animated.View entering={staggeredEntry(1)}>
              <AnimatedPressable
                transitionRole="popup"
                onPress={openAddModal}
                style={styles.heroAddBtn}
                testID="add-medication-btn"
                accessibilityRole="button"
                accessibilityLabel="Add Inhaler or Medication">
                <View style={styles.heroAddIconOrb}>
                  <Plus size={18} color={COLORS.black} strokeWidth={2.5} />
                </View>
                <View style={styles.heroAddTextWrap}>
                  <Text style={styles.heroAddTitle}>
                    Add Inhaler or Medication
                  </Text>
                  <Text style={styles.heroAddSub}>
                    Set Alarm or Notification • Single, Daily, or Weekly
                  </Text>
                </View>
              </AnimatedPressable>
            </Animated.View>

            {medications.length === 0 ? (
              <Animated.View entering={staggeredEntry(2)}>
                <AmbientSurface
                  backgroundColor={COLORS.tonalNeutral}
                  borderRadius={RADII.squircle}
                  style={styles.emptySurface}>
                  <AlarmClock
                    size={34}
                    color={COLORS.textMuted}
                    strokeWidth={1.6}
                  />
                  <Text style={styles.emptyTitle}>No medication alarms yet</Text>
                  <Text style={styles.emptyBody}>
                    Schedule your controller or rescue inhaler reminders above.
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
                          ? COLORS.tonalBlue
                          : COLORS.tonalNeutral
                      }
                      borderRadius={RADII.squircle}
                      style={[
                        styles.medRowSurface,
                        !med.isEnabled && styles.medDisabled,
                      ]}>
                      <AnimatedPressable
                        onPress={() => openEditModal(med)}
                        transitionRole="popup"
                        style={styles.medMain}>
                        <View style={styles.medTimeRow}>
                          {(med.reminderType ?? 'alarm') === 'notification' ? (
                            <Bell size={16} color={COLORS.black} />
                          ) : (
                            <Clock size={16} color={COLORS.black} />
                          )}
                          <Text style={styles.medTimeText}>
                            {formatTime24To12(med.time)}
                          </Text>
                          <View style={styles.dosageBadge}>
                            <Text style={styles.dosageBadgeText}>
                              {(med.reminderType ?? 'alarm') === 'notification'
                                ? 'Notification'
                                : 'Alarm'}
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.medName}>{med.name}</Text>
                        <View style={styles.medMetaRow}>
                          <Text style={styles.medMetaText}>
                            {med.dosageType}
                          </Text>
                          <Text style={styles.medMetaDot}>•</Text>
                          <Text style={styles.medMetaText}>
                            {formatRepeatScheduleLabel(
                              med.repeatMode,
                              med.repeatDays,
                            )}
                          </Text>
                        </View>
                      </AnimatedPressable>

                      <View style={styles.medControls}>
                        <Switch
                          value={med.isEnabled}
                          onValueChange={val => handleToggleAlarm(med.id, val)}
                          trackColor={{
                            false: COLORS.neutral,
                            true: COLORS.black,
                          }}
                          thumbColor={COLORS.white}
                          testID={`medication-toggle-${med.id}`}
                        />
                        <AnimatedPressable
                          onPress={() => handleDeleteMedication(med)}
                          transitionRole="popup"
                          style={styles.deleteBtn}
                          hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
                          testID={`medication-delete-${med.id}`}>
                          <Trash2 size={15} color={COLORS.black} />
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

      {/* Glass-Backed Add / Edit Reminder Modal */}
      <AnimatedPopupModal
        visible={modalVisible}
        onRequestClose={() => setModalVisible(false)}
        onBackdropPress={() => setModalVisible(false)}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>
              {editingId ? 'Edit Reminder' : 'New Medication Reminder'}
            </Text>
            <AnimatedPressable
              onPress={() => setModalVisible(false)}
              transitionRole="popup"
              style={styles.modalCloseBtn}
              hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
              accessibilityRole="button"
              accessibilityLabel="Close medication modal">
              <X size={18} color={COLORS.black} />
            </AnimatedPressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
            contentContainerStyle={styles.modalScrollContent}>
            <FormInput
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

            <Text style={styles.fieldLabel}>Alert Style</Text>
            <View style={styles.typeSegmentedRow}>
              <AnimatedPressable
                onPress={() => setReminderType('alarm')}
                style={[
                  styles.typeOptionPill,
                  reminderType === 'alarm' && styles.typeOptionSelected,
                ]}
                testID="reminder-type-alarm">
                <AlarmClock
                  size={16}
                  color={
                    reminderType === 'alarm'
                      ? COLORS.black
                      : COLORS.textSecondary
                  }
                />
                <Text
                  style={[
                    styles.typeOptionText,
                    reminderType === 'alarm' && styles.typeOptionTextSelected,
                  ]}>
                  Alarm
                </Text>
              </AnimatedPressable>

              <AnimatedPressable
                onPress={() => setReminderType('notification')}
                style={[
                  styles.typeOptionPill,
                  reminderType === 'notification' && styles.typeOptionSelected,
                ]}
                testID="reminder-type-notification">
                <Bell
                  size={16}
                  color={
                    reminderType === 'notification'
                      ? COLORS.black
                      : COLORS.textSecondary
                  }
                />
                <Text
                  style={[
                    styles.typeOptionText,
                    reminderType === 'notification' &&
                      styles.typeOptionTextSelected,
                  ]}>
                  Notification
                </Text>
              </AnimatedPressable>
            </View>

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
                      if (option.key === 'weekly' && repeatDays.length === 0) {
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
                      color={selected ? COLORS.black : COLORS.textSecondary}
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
                {scheduleError ? (
                  <Text style={styles.scheduleErrorText}>{scheduleError}</Text>
                ) : null}
              </Animated.View>
            ) : null}

            <Text style={styles.fieldLabel}>Reminder Time</Text>
            <WheelTimePicker
              key={editingId ?? 'new'}
              value={wheelTime}
              onTimeChange={handleWheelTimeChange}
              style={styles.wheelTimeWrap}
              testID="med-time-wheel-picker"
            />

            <PrimaryButton
              title={
                editingId
                  ? reminderType === 'notification'
                    ? 'Update Notification'
                    : 'Update Alarm'
                  : reminderType === 'notification'
                    ? 'Save & Set Notification'
                    : 'Save & Set Alarm'
              }
              variant="primary"
              loading={saving}
              onPress={handleSaveMedication}
              style={styles.saveModalBtn}
              testID="save-medication-btn"
            />
          </ScrollView>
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

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.white,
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
    backgroundColor: COLORS.tonalNeutral,
    marginBottom: SPACING.lg,
  },
  backToDashText: {
    ...TYPOGRAPHY.label,
    color: COLORS.black,
  },
  titleBlock: {
    marginBottom: SPACING.xl,
    gap: 6,
  },
  pageTitle: {
    ...TYPOGRAPHY.heroTitle,
    fontSize: 28,
    lineHeight: 34,
  },
  pageSubtitle: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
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
    color: COLORS.black,
  },
  permissionBody: {
    ...TYPOGRAPHY.caption,
    color: COLORS.black,
    marginTop: 2,
  },
  permissionAction: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
  },
  permissionActionText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.black,
  },
  heroAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    backgroundColor: COLORS.primaryAccent,
    borderRadius: RADII.squircle,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md + 2,
    marginBottom: SPACING.xl,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.85)',
    ...SHADOWS.subtle,
  },
  heroAddIconOrb: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroAddTextWrap: {
    flex: 1,
  },
  heroAddTitle: {
    ...TYPOGRAPHY.primaryButton,
    color: COLORS.black,
  },
  heroAddSub: {
    ...TYPOGRAPHY.caption,
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  emptySurface: {
    padding: SPACING.xxl,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  emptyTitle: {
    ...TYPOGRAPHY.sectionTitle,
    fontSize: 18,
  },
  emptyBody: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  listContainer: {
    gap: SPACING.md,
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
    fontSize: 19,
  },
  dosageBadge: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 3,
  },
  dosageBadgeText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.black,
    fontSize: 11,
  },
  medName: {
    ...TYPOGRAPHY.cardTitle,
    color: COLORS.black,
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
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  medMetaDot: {
    ...TYPOGRAPHY.caption,
    fontSize: 12,
    color: COLORS.textMuted,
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
    backgroundColor: COLORS.warmAlert,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(168, 207, 240, 0.45)',
    borderRadius: RADII.xl,
    padding: SPACING.xl,
    maxHeight: '86%',
    ...SHADOWS.elevated,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.lg,
  },
  modalTitle: {
    ...TYPOGRAPHY.sectionTitle,
    fontSize: 20,
  },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.tonalNeutral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldLabel: {
    ...TYPOGRAPHY.label,
    color: COLORS.textSecondary,
    marginBottom: 8,
    marginLeft: 4,
  },
  dosageGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -4,
    marginBottom: SPACING.md,
  },
  dosageChip: {
    width: '47.5%',
    minHeight: 38,
    margin: '1.25%',
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.tonalNeutral,
  },
  dosageChipSelected: {
    backgroundColor: COLORS.primaryAccent,
  },
  dosageChipText: {
    ...TYPOGRAPHY.caption,
    lineHeight: 15,
    includeFontPadding: false,
    textAlign: 'center',
    textAlignVertical: 'center',
    color: COLORS.textSecondary,
  },
  dosageChipTextSelected: {
    color: COLORS.black,
  },
  modalScrollContent: {
    paddingBottom: SPACING.xs,
  },
  typeSegmentedRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  typeOptionPill: {
    flex: 1,
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: RADII.full,
    backgroundColor: COLORS.tonalNeutral,
    paddingHorizontal: SPACING.md,
  },
  typeOptionSelected: {
    backgroundColor: COLORS.primaryAccent,
  },
  typeOptionText: {
    ...TYPOGRAPHY.label,
    fontSize: 13.5,
    color: COLORS.textSecondary,
  },
  typeOptionTextSelected: {
    fontFamily: FONT_FAMILIES.title,
    color: COLORS.black,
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
    backgroundColor: COLORS.tonalNeutral,
    paddingHorizontal: SPACING.sm,
  },
  repeatChipSelected: {
    backgroundColor: COLORS.primaryAccent,
  },
  repeatChipText: {
    ...TYPOGRAPHY.caption,
    fontSize: 12.5,
    color: COLORS.textSecondary,
  },
  repeatChipTextSelected: {
    fontFamily: FONT_FAMILIES.title,
    color: COLORS.black,
  },
  weekdayPickerWrap: {
    marginTop: SPACING.xs,
    marginBottom: SPACING.md,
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
    backgroundColor: COLORS.tonalNeutral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekdayCircleActive: {
    backgroundColor: COLORS.primaryAccent,
  },
  weekdayText: {
    ...TYPOGRAPHY.caption,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 12.5,
    color: COLORS.textSecondary,
  },
  weekdayTextActive: {
    color: COLORS.black,
  },
  scheduleErrorText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.errorRed,
    marginTop: 6,
    marginLeft: 4,
  },
  wheelTimeWrap: {
    marginTop: SPACING.xs,
    marginBottom: SPACING.lg,
  },
  saveModalBtn: {
    marginTop: SPACING.xs,
    ...SHADOWS.subtle,
  },
});
